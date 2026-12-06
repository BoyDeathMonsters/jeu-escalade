import balance from '../data/balance.json';
import { decorRect, refundOf } from './building';
import type { Game, System } from './game';
import { notify } from './inbox';
import { cannotAfford, changeMoney, euros, moneyFx } from './money';
import { isUnlocked, lockReason } from './career';
import { DIFFICULTIES } from './economy';
import { FLOORS } from './levels';
import type { GameState } from './state';

/**
 * Extension du bâtiment (7.5) : on loue la cellule voisine et on abat la cloison.
 * Grands travaux de plusieurs semaines, puis la surface s'ajoute à la salle (à l'est).
 */
export interface ExtensionDef {
  id: string;
  label: string;
  addWidthM: number;
  costCents: number;
  rentAddCents: number;
  days: number;
  requires?: string;
}
export const EXTENSIONS = balance.extensions as ExtensionDef[];

export function availableExtensions(done: readonly string[] = []): ExtensionDef[] {
  return EXTENSIONS.filter((e) => !done.includes(e.id) && (!e.requires || done.includes(e.requires)));
}

// ---------------------------------------------------------------- Étages (11.2)

export interface FloorOption {
  kind: 'new' | 'extend';
  level: number;
  /** Largeur de l'étage une fois les travaux finis. */
  widthM: number;
  costCents: number;
  days: number;
  rentAddCents: number;
}

/** Nombre d'agrandissements d'un niveau (le rez-de-chaussée compte ses cellules ajoutées). */
function levelExtensions(b: GameState['building'], level: number): number {
  const width = level === 0 ? b.widthM : (b.floors?.[level - 1]?.widthM ?? 0);
  return Math.round((width - balance.building.widthM) / FLOORS.extendStepM);
}

/** Ce qu'on peut construire en hauteur maintenant : un étage de plus, ou agrandir un étage. */
export function floorOptions(s: GameState): FloorOption[] {
  const b = s.building;
  const floors = b.floors ?? [];
  const out: FloorOption[] = [];
  const rent = (m2: number) => Math.round((m2 * FLOORS.rentPerM2Cents * DIFFICULTIES[s.finance.difficulty].rentFactor) / 100) * 100;
  // Agrandir un étage, jusqu'à la largeur du niveau du dessous
  floors.forEach((f, i) => {
    const below = i === 0 ? b.widthM : floors[i - 1]!.widthM;
    if (f.widthM + FLOORS.extendStepM <= below + 1e-6)
      out.push({ kind: 'extend', level: i + 1, widthM: f.widthM + FLOORS.extendStepM, costCents: FLOORS.extendCostCents, days: FLOORS.extendDays, rentAddCents: rent(FLOORS.extendStepM * b.depthM) });
  });
  // Un étage de plus, quand le niveau du dessous a assez d'agrandissements
  const top = floors.length;
  if (top < FLOORS.maxFloors && levelExtensions(b, top) >= FLOORS.requiresExtensions) {
    const w = balance.building.widthM;
    out.push({ kind: 'new', level: top + 1, widthM: w, costCents: FLOORS.newCostCents, days: FLOORS.newDays, rentAddCents: rent(w * b.depthM) });
  }
  return out;
}

function finishFloorWork(game: Game): void {
  const s = game.state;
  const work = s.building.floorWork;
  if (!work || s.time.minute !== 0 || s.time.day < work.readyDay) return;
  const o = { level: work.level, widthM: work.widthM };
  const floors = (s.building.floors ??= []);
  const fresh = o.level > floors.length;
  const added = fresh ? o.widthM : o.widthM - floors[o.level - 1]!.widthM;
  if (fresh) floors.push({ widthM: o.widthM });
  else floors[o.level - 1]!.widthM = o.widthM;
  s.building.floorWork = null;
  const rentAdd = Math.round((added * s.building.depthM * FLOORS.rentPerM2Cents * DIFFICULTIES[s.finance.difficulty].rentFactor) / 100) * 100;
  s.building.rentPerMonthCents += rentAdd;
  notify(
    game,
    'info',
    fresh
      ? `🏢 L'étage ${o.level} est prêt (${o.widthM} × ${s.building.depthM} m) ! Pose un escalier au rez-de-chaussée pour que les clients y montent. Loyer +${euros(rentAdd)} par mois.`
      : `🏢 L'étage ${o.level} passe à ${o.widthM} × ${s.building.depthM} m. Loyer +${euros(rentAdd)} par mois.`,
  );
  game.bus.emit('building:changed', {});
}

export class ExtensionSystem implements System {
  readonly name = 'extension';

  tick(game: Game): void {
    const s = game.state;
    finishFloorWork(game);
    const ext = s.building.extension;
    if (!ext || s.time.minute !== 0 || s.time.day < ext.readyDay) return;
    const def = EXTENSIONS.find((e) => e.id === ext.id);
    s.building.extension = null;
    if (!def) return;
    const oldW = s.building.widthM;
    // Les décors accrochés à l'ancienne cloison sont décrochés (et remboursés en partie)
    for (const d of s.gym.decor.filter((x) => x.rot === 3 && Math.abs(decorRect(x).maxX - oldW) < 1e-6)) {
      s.gym.decor = s.gym.decor.filter((x) => x !== d);
      changeMoney(game, refundOf(d.costCents), 'Décor décroché (ancienne cloison)', 'construction');
    }
    s.building.widthM = oldW + def.addWidthM;
    const rentAdd = Math.round((def.rentAddCents * DIFFICULTIES[s.finance.difficulty].rentFactor) / 100) * 100;
    s.building.rentPerMonthCents += rentAdd;
    s.building.extensionsDone = [...(s.building.extensionsDone ?? []), def.id];
    notify(game, 'info', `Travaux terminés : la salle passe à ${s.building.widthM} × ${s.building.depthM} m. Le loyer augmente de ${euros(rentAdd)} par mois.`);
    const next = availableExtensions(s.building.extensionsDone).find((e) => isUnlocked(s, `extension:${e.id}`));
    if (next) notify(game, 'info', `🏗️ Nouvel agrandissement possible : ${next.label}`);
    if (floorOptions(s).some((o) => o.kind === 'new')) notify(game, 'info', '🏢 Tu peux construire un étage (🏗️ Agrandir)');
    game.bus.emit('building:changed', {});
  }
}

export type ExtensionCommand = { type: 'extendBuilding'; id: string } | { type: 'buildFloor'; level: number };

type Result = { ok: true } | { ok: false; reason: string };

export const EXTENSION_HANDLERS = {
  /** Étage (11.2) : un nouvel étage, ou l'agrandissement d'un étage existant. */
  buildFloor(game: Game, { level }: { level: number }): Result {
    const s = game.state;
    if (s.building.floorWork || s.building.extension) return { ok: false, reason: 'Des travaux sont déjà en cours' };
    const o = floorOptions(s).find((x) => x.level === level);
    if (!o) return { ok: false, reason: 'Étage indisponible' };
    const broke = cannotAfford(game, o.costCents);
    if (broke) return broke as Result;
    changeMoney(game, -o.costCents, o.kind === 'new' ? `Construction de l'étage ${level}` : `Agrandissement de l'étage ${level}`, 'construction');
    moneyFx(game, -o.costCents);
    s.building.floorWork = { level, widthM: o.widthM, readyDay: s.time.day + o.days };
    notify(game, 'info', `🏢 Travaux lancés : ${o.kind === 'new' ? `étage ${level}` : `agrandissement de l'étage ${level}`}. Fin prévue dans ${o.days} jours.`);
    game.bus.emit('building:changed', {});
    return { ok: true };
  },
  extendBuilding(game: Game, { id }: { id: string }): Result {
    const s = game.state;
    if (s.building.extension) return { ok: false, reason: 'Des travaux sont déjà en cours' };
    const def = availableExtensions(s.building.extensionsDone).find((e) => e.id === id);
    if (!def) return { ok: false, reason: 'Agrandissement indisponible' };
    if (!isUnlocked(s, `extension:${id}`)) return { ok: false, reason: lockReason(`extension:${id}`) };
    const broke = cannotAfford(game, def.costCents);
    if (broke) return broke as Result;
    changeMoney(game, -def.costCents, `Agrandissement : ${def.label}`, 'construction');
    moneyFx(game, -def.costCents, { x: s.building.widthM - 1, z: s.building.depthM / 2 });
    s.building.extension = { id: def.id, startDay: s.time.day, readyDay: s.time.day + def.days };
    notify(game, 'info', `Grands travaux lancés : ${def.label}. Fin prévue dans ${def.days} jours.`);
    game.bus.emit('building:changed', {});
    return { ok: true };
  },
};
