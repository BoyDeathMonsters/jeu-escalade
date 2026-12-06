import balance from '../data/balance.json';
import { decorRect, refundOf } from './building';
import type { Game, System } from './game';
import { notify } from './inbox';
import { cannotAfford, changeMoney, euros, moneyFx } from './money';
import { isUnlocked, lockReason } from './career';
import { DIFFICULTIES } from './economy';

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

export class ExtensionSystem implements System {
  readonly name = 'extension';

  tick(game: Game): void {
    const s = game.state;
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
    game.bus.emit('building:changed', {});
  }
}

export type ExtensionCommand = { type: 'extendBuilding'; id: string };

type Result = { ok: true } | { ok: false; reason: string };

export const EXTENSION_HANDLERS = {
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
