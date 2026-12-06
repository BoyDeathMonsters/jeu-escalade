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
import { CAREER, emptyCareer, type Career, type GameMode } from './career';
import { prestigeBonus, type PrestigeState } from './prestige';
import { emptyPros, type ProsState } from './pros';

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
  /** Ouvertures en cours (démontage, ouverture déléguée). */
  jobs: Job[];
  /** Messages au gérant. */
  inbox: Inbox;
  /** Événements, réservations, cours, compétitions (phase 8). */
  agenda: Agenda;
  /** Mode de jeu, paliers de carrière, déblocages (9.1, 9.2). */
  career: Career;
  /** Grimpeurs pros, packs, niveau du gérant (9.5 à 9.7). */
  pros: ProsState;
  /** Clients présents dans la salle. */
  clients: Client[];
  stats: { days: DayStats[]; weeks: WeekStats[] };
  /** Le joueur (12.8) : pseudo pour un futur classement entre amis. */
  player?: { pseudo: string };
  /** Prestige (12.18) : gardé d'une salle à l'autre. */
  prestige?: PrestigeState;
}

/** Nouvelle partie : mode carrière ou libre ; en libre, budget de départ au choix. */
export interface NewGameOptions {
  mode?: GameMode;
  budgetCents?: number;
  /** Page d'accueil (12.8) : nom de la salle et pseudo du joueur. */
  gymName?: string;
  pseudo?: string;
  /** Prestige gardé de la salle précédente. */
  prestige?: PrestigeState;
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
  opts: NewGameOptions = {},
): GameState {
  const mode = opts.mode ?? 'libre';
  const D = DIFFICULTIES[difficulty];
  const budget = mode === 'libre' && opts.budgetCents ? Math.max(CAREER.free.minBudgetCents, Math.min(CAREER.free.maxBudgetCents, opts.budgetCents)) : D.startMoneyCents;
  const building = defaultBuilding();
  const pr = { prestige: opts.prestige };
  building.rentPerMonthCents = Math.round((building.rentPerMonthCents * D.rentFactor * (1 - prestigeBonus(pr, 'rent'))) / 100) * 100;
  const reputation = initialReputation();
  if (opts.prestige) {
    reputation.recent = reputation.recent.map((x) => Math.min(5, x + prestigeBonus(pr, 'startStars')));
    reputation.stars = reputation.recent.reduce((a, b) => a + b, 0) / reputation.recent.length;
  }
  const pros = emptyPros(mode === 'libre' ? CAREER.free.startPacks : CAREER.careerStartPacks);
  pros.packs.standard += prestigeBonus(pr, 'startPacks');
  return {
    seed,
    rng: createRng(seed),
    time: { tick: 0, day: start.day, minute: start.minute },
    clock: { speed: 1, paused: false, carryMs: 0 },
    building,
    gym: { name: opts.gymName?.trim().slice(0, 40) || balance.start.gymName, money: Math.round(budget * (1 + prestigeBonus(pr, 'startMoney'))), walls: [], zones: [], decor: [], holdStock: starterStock(), dirtyStock: {}, washing: null, holds: [], blocs: [], gradeScale: defaultGradeScale(), reputation, nextId: 1 },
    finance: initialFinance(difficulty),
    staff: emptyStaff(),
    jobs: [],
    inbox: emptyInbox(),
    agenda: emptyAgenda(start.day),
    career: emptyCareer(mode),
    pros,
    clients: [],
    stats: { days: [], weeks: [] },
    ...(opts.pseudo?.trim() ? { player: { pseudo: opts.pseudo.trim().slice(0, 24) } } : {}),
    ...(opts.prestige ? { prestige: structuredClone(opts.prestige) } : {}),
  };
}
