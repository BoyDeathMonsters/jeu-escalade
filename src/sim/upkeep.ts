import data from '../data/upkeep.json';
import { addToStock, holdModel, stockOf, type HoldStock } from './holds';
import type { Game, System } from './game';
import { notify } from './inbox';
import { cannotAfford, changeMoney } from './money';
import { chance, nextInt } from './rng';
import type { Bloc } from './setting';
import type { GameState } from './state';
import { DAYS_PER_WEEK, weekOf } from './time';
import { COLOR_INFO } from './grades';

/**
 * Cycle des blocs (phase 6) : ancienneté des secteurs (6.1), fermeture et lavage (6.2),
 * usure et incidents (6.3). Un « secteur » est un pan.
 */
export const UPKEEP = data;

// ---------------------------------------------------------------- Ancienneté (6.1)

export function blocAgeDays(day: number, b: Bloc): number {
  return Math.max(0, day - b.setDay);
}

function openOnWall(state: GameState, wallId?: number): Bloc[] {
  return state.gym.blocs.filter((b) => b.status === 'open' && b.gradeIdx !== null && (wallId === undefined || b.wallId === wallId));
}

/** Âge moyen (jours) des blocs ouverts d'un pan, ou de toute la salle. */
export function meanAgeDays(state: GameState, wallId?: number): number | null {
  const bs = openOnWall(state, wallId);
  if (!bs.length) return null;
  return bs.reduce((a, b) => a + blocAgeDays(state.time.day, b), 0) / bs.length;
}

/** Semaines au-delà de la fraîcheur conseillée (0 si la salle est bien renouvelée). */
export function staleness(state: GameState): number {
  const age = meanAgeDays(state);
  return age === null ? 0 : Math.max(0, age / 7 - data.age.freshWeeks);
}

/** Effet de l'ancienneté sur la venue des clients à l'unité. */
export function freshnessDemand(state: GameState): number {
  return Math.max(data.age.minDemand, 1 - data.age.demandLossPerWeek * staleness(state));
}

/** Humeur perdue en arrivant dans une salle qui ne change pas (surtout les habitués). */
export function stalenessMoodLoss(state: GameState, regular: boolean): number {
  return Math.min(data.age.maxMoodLoss, data.age.moodLossPerWeek * staleness(state)) * (regular ? 1 : 0.4);
}

/** Le pan à changer en priorité : celui dont les blocs sont les plus vieux. */
export function oldestWall(state: GameState): { wallId: number; name: string; ageDays: number } | null {
  let best: { wallId: number; name: string; ageDays: number } | null = null;
  for (const w of state.gym.walls) {
    if (w.closed) continue;
    const age = meanAgeDays(state, w.id);
    if (age !== null && (!best || age > best.ageDays)) best = { wallId: w.id, name: w.name, ageDays: age };
  }
  return best;
}

// ---------------------------------------------------------------- Usure et incidents (6.3)

/** Difficulté ajoutée par le gommage des prises (une prise très utilisée perd en adhérence). */
export function wearGrade(b: Pick<Bloc, 'wear'>): number {
  return (b.wear ?? 0) * data.wear.gradePerFullWear;
}

function wearFactor(state: GameState): number {
  const brushes = state.gym.decor.some((d) => d.type === 'brosses') ? data.wear.brushesFactor : 1;
  const cleaner = state.staff?.employees.some((e) => e.role === 'entretien') ? data.wear.cleanerFactor : 1;
  return brushes * cleaner;
}

export type IncidentKind = 'spun' | 'broken';

/**
 * Un essai use les prises de main touchées (jusqu'à la hauteur atteinte) et peut faire tourner
 * ou casser une prise : le bloc ferme alors jusqu'à réparation. Renvoie l'incident éventuel.
 */
export function wearAfterAttempt(game: Game, bloc: Bloc, reached: number): IncidentKind | null {
  const s = game.state;
  const hands = s.gym.holds.filter((h) => h.blocId === bloc.id && h.role !== 'foot').sort((a, b) => a.seg - b.seg || a.iy - b.iy);
  if (!hands.length) return null;
  const touched = hands.slice(0, Math.max(1, Math.ceil(hands.length * Math.max(0, Math.min(1, reached)))));
  const add = data.wear.perAttempt * wearFactor(s);
  for (const h of touched) h.wear = Math.min(1, (h.wear ?? 0) + add);
  bloc.wear = hands.reduce((a, h) => a + (h.wear ?? 0), 0) / hands.length;
  if (bloc.incident) return null;
  const roll = (p: number) => chance(s.rng, p);
  let kind: IncidentKind | null = null;
  if (roll(data.incidents.brokenPerAttempt)) kind = 'broken';
  else if (roll(data.incidents.spunPerAttempt)) kind = 'spun';
  if (!kind) return null;
  const h = touched[nextInt(s.rng, 0, touched.length - 1)]!;
  if (kind === 'broken') h.broken = true;
  else h.spun = true;
  bloc.incident = { kind, holdId: h.id, day: s.time.day };
  const wall = s.gym.walls.find((w) => w.id === bloc.wallId);
  notify(
    game,
    kind === 'broken' ? 'danger' : 'warn',
    kind === 'broken'
      ? `Incident : une prise a cassé sur ${bloc.name} (${wall?.name ?? 'pan'}). Le bloc est fermé jusqu'au remplacement.`
      : `Une prise a tourné sur ${bloc.name} (${wall?.name ?? 'pan'}) : bloc fermé, à resserrer.`,
  );
  game.bus.emit('setting:changed', { wallId: bloc.wallId });
  return kind;
}

/** Prises de pied comprises : part des prises gommées d'un pan (affichage). */
export function wallWear(state: GameState, wallId: number): number {
  const hs = state.gym.holds.filter((h) => h.wallId === wallId);
  return hs.length ? hs.reduce((a, h) => a + (h.wear ?? 0), 0) / hs.length : 0;
}

// ---------------------------------------------------------------- Lavage (6.2)

export function stockCount(stock: HoldStock): number {
  return Object.values(stock).reduce((a, b) => a + b, 0);
}

/** Les prises d'un bloc démonté partent au lavage (sauf un bloc jamais ouvert, encore propre). */
export function returnHolds(state: GameState, bloc: Bloc): void {
  const used = bloc.gradeIdx !== null;
  for (const h of state.gym.holds.filter((x) => x.blocId === bloc.id)) {
    if (h.broken) continue; // une prise cassée part à la poubelle
    addToStock(used ? state.gym.dirtyStock : state.gym.holdStock, h.model, h.color, 1);
  }
}

function moveAll(from: HoldStock, to: HoldStock, max = Infinity): number {
  let n = 0;
  for (const [k, q] of Object.entries(from)) {
    const take = Math.min(q, max - n);
    if (take <= 0) break;
    to[k] = (to[k] ?? 0) + take;
    from[k] = q - take;
    if (!from[k]) delete from[k];
    n += take;
  }
  return n;
}

// ---------------------------------------------------------------- Système

export class UpkeepSystem implements System {
  readonly name = 'upkeep';

  tick(game: Game): void {
    const s = game.state;
    const t = s.time;
    // Lundi 00:00 : rappel de rotation
    if (t.minute === 0 && t.day % DAYS_PER_WEEK === 0 && t.day > 0) this.weeklyReminder(game);
    if (t.minute === data.washing.readyMinute) this.finishWashing(game);
  }

  private weeklyReminder(game: Game): void {
    const s = game.state;
    const w = oldestWall(s);
    if (!w) return;
    const weeks = w.ageDays / 7;
    const stale = staleness(s);
    notify(
      game,
      weeks >= data.age.freshWeeks + 1 ? 'warn' : 'info',
      `Semaine ${weekOf(s.time.day) + 1} : secteur à changer, ${w.name} (blocs de ${weeks.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} sem.).` +
        (stale > 0 ? ` La salle vieillit : ${Math.round((1 - freshnessDemand(s)) * 100)} % de visiteurs en moins.` : ''),
    );
  }

  private finishWashing(game: Game): void {
    const s = game.state;
    const w = s.gym.washing;
    if (w && w.readyDay <= s.time.day) {
      const n = moveAll(w.stock, s.gym.holdStock);
      s.gym.washing = null;
      notify(game, 'info', `Lavage terminé : ${n} prises propres sont de retour en stock.`);
      game.bus.emit('stock:changed', {});
    }
    // L'agent d'entretien lave chaque matin ce qui traîne
    const cleaners = s.staff?.employees.filter((e) => e.role === 'entretien').length ?? 0;
    if (cleaners && stockCount(s.gym.dirtyStock)) {
      const n = moveAll(s.gym.dirtyStock, s.gym.holdStock, 300 * cleaners);
      notify(game, 'info', `L'entretien a lavé ${n} prises.`);
      game.bus.emit('stock:changed', {});
    }
  }
}

// ---------------------------------------------------------------- Commandes

export type UpkeepCommand =
  | { type: 'closeWall'; id: number }
  | { type: 'reopenWall'; id: number }
  | { type: 'fixBloc'; id: number }
  | { type: 'washHolds' };

type Result = { ok: true; id?: number } | { ok: false; reason: string };
const fail = (reason: string): Result => ({ ok: false, reason });

export const UPKEEP_HANDLERS = {
  closeWall(game: Game, { id }: { id: number }): Result {
    const w = game.state.gym.walls.find((x) => x.id === id);
    if (!w) return fail('Pan introuvable');
    w.closed = true;
    game.bus.emit('wall:updated', { id });
    return { ok: true };
  },
  reopenWall(game: Game, { id }: { id: number }): Result {
    const w = game.state.gym.walls.find((x) => x.id === id);
    if (!w) return fail('Pan introuvable');
    if (game.state.jobs?.some((j) => j.wallId === id)) return fail('Une ouverture est en cours sur ce pan');
    w.closed = false;
    game.bus.emit('wall:updated', { id });
    return { ok: true };
  },
  /** Resserre une prise tournée, ou remplace une prise cassée par la même du stock. */
  fixBloc(game: Game, { id }: { id: number }): Result {
    const s = game.state;
    const b = s.gym.blocs.find((x) => x.id === id);
    if (!b?.incident) return fail('Rien à réparer sur ce bloc');
    const h = s.gym.holds.find((x) => x.id === b.incident!.holdId);
    if (h && b.incident.kind === 'broken') {
      if (stockOf(s.gym.holdStock, h.model, h.color) < 1)
        return fail(`Plus de « ${holdModel(h.model).name} » ${COLOR_INFO[h.color].label.toLowerCase()} en stock : achètes-en ou démonte le bloc`);
      addToStock(s.gym.holdStock, h.model, h.color, -1);
      h.broken = false;
      h.wear = 0;
      game.bus.emit('stock:changed', {});
    }
    if (h) h.spun = false;
    b.incident = null;
    game.bus.emit('setting:changed', { wallId: b.wallId });
    return { ok: true };
  },
  /** Lave les prises sales : elles reviennent propres le lendemain matin. */
  washHolds(game: Game): Result {
    const s = game.state;
    const n = stockCount(s.gym.dirtyStock);
    if (!n) return fail('Aucune prise à laver');
    const cost = n * data.washing.costPerHoldCents;
    const broke = cannotAfford(game, cost);
    if (broke) return broke as Result;
    const batch = s.gym.washing ?? { readyDay: s.time.day + (s.time.minute < data.washing.readyMinute ? 0 : 1), stock: {} };
    moveAll(s.gym.dirtyStock, batch.stock);
    s.gym.washing = batch;
    changeMoney(game, -cost, `Lavage de ${n} prises`, 'entretien');
    game.bus.emit('stock:changed', {});
    return { ok: true };
  },
};
