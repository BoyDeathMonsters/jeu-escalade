import { defaultGradeScale } from '../sim/grades';
import { initialReputation } from '../sim/clients';
import { starterStock } from '../sim/holds';
import { initialFinance } from '../sim/economy';
import { emptyStaff } from '../sim/staff';
import { emptyInbox } from '../sim/inbox';
import { emptyAgenda } from '../sim/agenda';
import { emptyCareer } from '../sim/career';
import { emptyPros } from '../sim/pros';
import { defaultBuilding, type GameState } from '../sim/state';

export const SAVE_FORMAT = 'crux-save';
/** Incrémenter à chaque changement de structure de GameState, et ajouter une migration. */
export const SAVE_VERSION = 11;

export interface SaveFile {
  format: typeof SAVE_FORMAT;
  version: number;
  /** Instant réel de la sauvegarde : sert à calculer le temps écoulé pendant l'absence. */
  savedAt: string;
  state: GameState;
}

/** Migration d'une version N vers N+1 (indexée par la version de départ). */
export type Migration = (state: Record<string, unknown>) => Record<string, unknown>;
export const MIGRATIONS: Record<number, Migration> = {
  // v1 → v2 : ×1 devient le temps réel, ajout du reliquat de temps.
  1: (s) => ({ ...s, clock: { ...(s.clock as object), carryMs: 0 } }),
  // v2 → v3 : construction (bâtiment, pans, zones).
  2: (s) => ({
    ...s,
    building: defaultBuilding(),
    gym: { ...(s.gym as object), walls: [], zones: [], nextId: 1 },
  }),
  // v3 → v4 : prises, blocs, échelle de couleurs (le pack de départ est offert).
  3: (s) => ({
    ...s,
    gym: { ...(s.gym as object), holdStock: starterStock(), holds: [], blocs: [], gradeScale: defaultGradeScale() },
  }),
  // v4 → v5 : clients, statistiques, réputation ; difficulté réelle des blocs = estimation.
  4: (s) => {
    const gym = s.gym as { blocs: { gradeIdx: number | null }[] };
    return {
      ...s,
      gym: { ...gym, reputation: initialReputation(), blocs: gym.blocs.map((b) => ({ ...b, trueIdx: b.gradeIdx })) },
      clients: [],
      stats: { days: [] },
    };
  },
  // v5 → v6 : décor posé par le joueur (brosses…).
  5: (s) => ({ ...s, gym: { ...(s.gym as object), decor: [] } }),
  // v6 → v7 : économie (tarifs, abonnés, carnets, emprunts, découvert) et bilans hebdomadaires.
  6: (s) => ({ ...s, finance: initialFinance('normal'), stats: { ...(s.stats as object), weeks: [] } }),
  // v7 → v8 : personnel, chantiers, messages, prises à laver.
  7: (s) => ({ ...s, gym: { ...(s.gym as object), dirtyStock: {}, washing: null }, staff: emptyStaff(), jobs: [], inbox: emptyInbox() }),
  // v8 → v9 : annexes (tarif combo), agrandissement du bâtiment.
  8: (s) => {
    const fin = s.finance as { pricing: Record<string, number> };
    return {
      ...s,
      finance: { ...fin, pricing: { ...fin.pricing, combo: 7500 } },
      building: { ...(s.building as object), extension: null, extensionsDone: [] },
    };
  },
  // v9 → v10 : agenda (événements, réservations, cours, compétitions).
  9: (s) => ({ ...s, agenda: emptyAgenda((s.time as { day?: number } | undefined)?.day ?? 0) }),
  // v10 → v11 : mode de jeu (les anciennes parties passent en mode libre), pros et packs (un pack offert).
  10: (s) => ({ ...s, career: emptyCareer('libre'), pros: emptyPros({ standard: 1 }) }),
};

export class SaveError extends Error {}

export interface LoadedSave {
  state: GameState;
  savedAtMs: number;
}

export function serialize(state: GameState, now: Date = new Date()): string {
  const file: SaveFile = { format: SAVE_FORMAT, version: SAVE_VERSION, savedAt: now.toISOString(), state };
  return JSON.stringify(file);
}

export interface DeserializeOptions {
  migrations?: Record<number, Migration>;
  currentVersion?: number;
}

export function readSave(json: string, opts: DeserializeOptions = {}): LoadedSave {
  const migrations = opts.migrations ?? MIGRATIONS;
  const current = opts.currentVersion ?? SAVE_VERSION;
  let file: unknown;
  try {
    file = JSON.parse(json);
  } catch {
    throw new SaveError('Sauvegarde illisible (JSON invalide)');
  }
  if (!isObject(file) || file.format !== SAVE_FORMAT) throw new SaveError("Ce fichier n'est pas une sauvegarde du jeu");
  if (typeof file.version !== 'number' || !isObject(file.state)) throw new SaveError('Sauvegarde corrompue');
  if (file.version > current) throw new SaveError(`Sauvegarde trop récente (v${file.version}, le jeu gère v${current})`);

  let state = file.state;
  for (let v = file.version; v < current; v++) {
    const migrate = migrations[v];
    if (!migrate) throw new SaveError(`Aucune migration de v${v} vers v${v + 1}`);
    state = migrate(state);
  }
  assertGameState(state);
  const savedAtMs = typeof file.savedAt === 'string' ? Date.parse(file.savedAt) : NaN;
  return { state, savedAtMs: Number.isFinite(savedAtMs) ? savedAtMs : Date.now() };
}

export function deserialize(json: string, opts: DeserializeOptions = {}): GameState {
  return readSave(json, opts).state;
}

function isObject(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

function assertGameState(s: Record<string, unknown>): asserts s is Record<string, unknown> & GameState {
  const ok =
    typeof s.seed === 'number' &&
    isObject(s.rng) && typeof s.rng.s === 'number' &&
    isObject(s.time) && typeof s.time.tick === 'number' && typeof s.time.day === 'number' && typeof s.time.minute === 'number' &&
    isObject(s.clock) && typeof s.clock.speed === 'number' && typeof s.clock.paused === 'boolean' && typeof s.clock.carryMs === 'number' &&
    isObject(s.building) && typeof s.building.widthM === 'number' && isObject(s.building.entrance) &&
    isObject(s.gym) && typeof s.gym.name === 'string' && typeof s.gym.money === 'number' &&
    Array.isArray(s.gym.walls) && Array.isArray(s.gym.zones) && Array.isArray(s.gym.decor) && isObject(s.finance) && isObject(s.staff) && Array.isArray(s.jobs) && isObject(s.inbox) && isObject(s.agenda) && isObject(s.career) && isObject(s.pros) && isObject(s.gym.dirtyStock) && Array.isArray((s.finance as { members?: unknown }).members) && isObject(s.stats) && Array.isArray((s.stats as { weeks?: unknown }).weeks) && typeof s.gym.nextId === 'number' &&
    isObject(s.gym.holdStock) && Array.isArray(s.gym.holds) && Array.isArray(s.gym.blocs) && isObject(s.gym.gradeScale) &&
    isObject(s.gym.reputation) && Array.isArray(s.clients) && isObject(s.stats);
  if (!ok) throw new SaveError('Sauvegarde incomplète');
}

/** Emplacement de sauvegarde unique (MVP), dans le stockage du navigateur. */
export class SaveSlot {
  constructor(
    private readonly storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>,
    private readonly key = 'crux-save-slot-1',
  ) {}

  save(state: GameState, now: Date = new Date()): void {
    this.storage.setItem(this.key, serialize(state, now));
  }

  load(): LoadedSave | null {
    const json = this.storage.getItem(this.key);
    return json === null ? null : readSave(json);
  }

  has(): boolean {
    return this.storage.getItem(this.key) !== null;
  }

  clear(): void {
    this.storage.removeItem(this.key);
  }
}
