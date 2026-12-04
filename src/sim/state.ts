import balance from '../data/balance.json';
import type { Building, Decor, Wall, Zone } from './building';
import { initialReputation, type Client, type DayStats, type Reputation } from './clients';
import { defaultGradeScale, type GradeScale } from './grades';
import { starterStock, type HoldStock } from './holds';
import type { Bloc, PlacedHold } from './setting';
import { createRng, type RngState } from './rng';
import { DIFFICULTIES, initialFinance, type Difficulty, type Finance } from './economy';
import type { WeekStats } from './money';
import { emptyInbox, type Inbox } from './inbox';
import { emptyStaff, type Job, type Staff } from './staff';
import { emptyAgenda, type Agenda } from './agenda';

/** Multiplicateur de temps : ×1 = temps réel. Boutons rapides ×1, ×3, ×10, ou un multiple libre (×56, ×100…). */
export type Speed = number;
export const SPEEDS: readonly Speed[] = balance.time.speeds;
export const MIN_SPEED = 1;
export const MAX_SPEED: number = balance.time.maxSpeed;
/** Une vitesse valide est un entier de MIN_SPEED à MAX_SPEED. */
export function isValidSpeed(v: unknown): v is Speed {
  return typeof v === 'number' && Number.isInteger(v) && v >= MIN_SPEED && v <= MAX_SPEED;
}

/**
 * État complet d'une partie. Uniquement des données JSON (pas de classes, pas de fonctions)
 * pour que la sauvegarde soit un simple JSON.stringify.
 */
export interface GameState {
  seed: number;
  rng: RngState;
  time: {
    /** Nombre total de ticks (1 tick = 1 minute de jeu). */
    tick: number;
    /** Jour de jeu, à partir de 0 (dayOfWeek(0) = lundi). */
    day: number;
    /** Minute de la journée, 0..1439 (600 = 10:00). */
    minute: number;
  };
  clock: {
    speed: Speed;
    paused: boolean;
    /** Temps de jeu (ms) accumulé vers la prochaine minute : rien n'est perdu entre deux sessions. */
    carryMs: number;
  };
  building: Building;
  gym: {
    name: string;
    /** Trésorerie en centimes (entiers : pas d'erreur d'arrondi). */
    money: number;
    walls: Wall[];
    zones: Zone[];
    /** Décor posé par le joueur (brosses…). */
    decor: Decor[];
    /** Prises propres en stock, par « modèle:couleur ». */
    holdStock: HoldStock;
    /** Prises démontées, à laver avant de resservir. */
    dirtyStock: HoldStock;
    /** Lavage en cours : prêt le matin du jour indiqué. */
    washing: { readyDay: number; stock: HoldStock } | null;
    holds: PlacedHold[];
    blocs: Bloc[];
    gradeScale: GradeScale;
    reputation: Reputation;
    /** Prochain identifiant d'objet (pans, zones, prises, blocs). */
    nextId: number;
  };
  /** Tarifs, abonnés, carnets, emprunts, découvert (phase 5). */
  finance: Finance;
  /** Employés et candidats (phase 6). */
  staff: Staff;
  /** Chantiers en cours (démontage, ouverture déléguée). */
  jobs: Job[];
  /** Messages au gérant. */
  inbox: Inbox;
  /** Événements, réservations, cours, compétitions (phase 8). */
  agenda: Agenda;
  /** Clients présents dans la salle. */
  clients: Client[];
  stats: { days: DayStats[]; weeks: WeekStats[] };
}

export interface StartTime {
  day: number;
  minute: number;
}

export function defaultBuilding(): Building {
  const b = balance.building;
  return { ...b, entrance: { ...b.entrance } };
}

export function createInitialState(
  seed: number,
  start: StartTime = { day: 0, minute: balance.time.openMinute },
  difficulty: Difficulty = 'normal',
): GameState {
  return {
    seed,
    rng: createRng(seed),
    time: { tick: 0, day: start.day, minute: start.minute },
    clock: { speed: 1, paused: false, carryMs: 0 },
    building: defaultBuilding(),
    gym: { name: balance.start.gymName, money: DIFFICULTIES[difficulty].startMoneyCents, walls: [], zones: [], decor: [], holdStock: starterStock(), dirtyStock: {}, washing: null, holds: [], blocs: [], gradeScale: defaultGradeScale(), reputation: initialReputation(), nextId: 1 },
    finance: initialFinance(difficulty),
    staff: emptyStaff(),
    jobs: [],
    inbox: emptyInbox(),
    agenda: emptyAgenda(start.day),
    clients: [],
    stats: { days: [], weeks: [] },
  };
}
