import data from '../data/clients.json';
import UPKEEP_DATA from '../data/upkeep.json';
import { isWallOpenToPublic, profileMetrics, wallFrame, type NavMap, type Wall } from './building';
import { COLOR_INFO, colorRange, MAX_GRADE, type GradeScale } from './grades';
import { insertPoint } from './holds';
import type { Point } from './nav';
import { nextFloat, nextNormal, pick, type RngState } from './rng';
import { gradeColorOf, type Bloc } from './setting';
import type { GameState } from './state';
import { dayOfWeek, OPEN_MINUTE } from './time';

/** Clients : profils, arrivées, choix des blocs, essais, ressenti, avis. Fonctions pures et testables. */

export type ProfileId = 'crossfit' | 'decouverte' | 'debutant' | 'habitue' | 'fort';
export interface Profile {
  label: string;
  share: number;
  levelMean: number;
  levelSd: number;
  sessionMin: [number, number];
  stamina: number;
  steepLike: number;
}
export const PROFILES = data.profiles as Record<ProfileId, Profile>;
export const PROFILE_IDS = Object.keys(PROFILES) as ProfileId[];
export const BEHAVIOUR = data.behaviour;

/** walkin, carnet, member : public ; group, course, comp : visiteurs prévus par l'agenda (déjà payé). */
export type VisitPass = 'walkin' | 'carnet' | 'member' | 'group' | 'course' | 'comp' | 'pro';
export type ClientState = 'arriving' | 'checkin' | 'walking' | 'waiting' | 'climbing' | 'resting' | 'leaving';
export type Mood = 'content' | 'bof' | 'frustre';

export interface Attempt {
  blocId: number;
  /** Essai sur la board LED (identifiant de la zone) au lieu d'un bloc. */
  board?: number;
  success: boolean;
  /** Fraction du bloc atteinte avant la chute (1 si réussi). */
  reached: number;
  startMs: number;
  endMs: number;
}

export interface Client {
  id: number;
  profile: ProfileId;
  /** Niveau réel en indice Font (0 = « 3 »). */
  level: number;
  stamina: number;
  /** 0 (dégoûté) à 1 (ravi). */
  mood: number;
  /** 0 (frais) à 1 (épuisé). */
  fatigue: number;
  arrivedTick: number;
  leaveTick: number;
  state: ClientState;
  /** Payé en arrivant (entrée, chaussons…) : les billets s'envolent quand il atteint le comptoir. */
  paid?: number;
  /** Position au début du déplacement en cours (ou position fixe), en mètres. */
  x: number;
  z: number;
  path: Point[];
  moveStartMs: number;
  /** Fin du déplacement, de l'essai ou de la pause en cours (temps de jeu en ms). */
  untilMs: number;
  /**
   * Où il va : bloc visé (ready = il quitte le sol pour monter sur les tapis), pause, sortie, accueil,
   * vestiaires (en arrivant ou avant de partir).
   */
  goal:
    | { kind: 'bloc'; blocId: number; ready?: boolean }
    | { kind: 'rest' }
    | { kind: 'exit' }
    | { kind: 'desk' }
    | { kind: 'locker'; then: 'climb' | 'exit' }
    | { kind: 'annex'; zoneId: number; type: string; then: 'climb' | 'exit' };
  /** Attitude pendant une pause : assis par terre ou debout (jamais assis sur les tapis). */
  pose?: 'sit' | 'stand' | 'bench';
  /** Board : fin de la séance d'entraînement. */
  boardUntil?: number;
  /** Annexes déjà visitées pendant la séance, et premier passage aux annexes « à l'arrivée » fait. */
  annexes?: string[];
  annexChecked?: boolean;
  /** Comment il est entré : à l'unité, avec un carnet, ou abonné (memberId). */
  pass?: VisitPass;
  memberId?: number;
  /** Grimpeur pro (9.5) : identifiant du pro (nom et lueur de rareté au-dessus de lui). */
  pro?: string;
  /** Enfant : affiché en plus petit, il va d'abord à l'espace kids. */
  kid?: boolean;
  /** Élève d'un cours : ne grimpe que sur ce pan. */
  only?: number;
  /** Compétiteur : compétition et numéro de dossard. */
  comp?: { id: number; entrant: number };
  /** Place assise sur un banc du coin repos (pose 'bench'). */
  seat?: { x: number; z: number; facing: number };
  attempt: Attempt | null;
  sends: number[];
  tries: Record<string, number>;
  complaints: string[];
  bubble: { mood: Mood; text: string; untilMs: number } | null;
  /** Graine d'apparence (couleurs du bonhomme). */
  look: number;
}

export interface Review {
  day: number;
  minute: number;
  stars: number;
  text: string;
  profile: ProfileId;
}

export interface DayStats {
  day: number;
  /** Arrivées par heure d'ouverture (10 h → 22 h). */
  visitorsByHour: number[];
  entries: number;
  revenueCents: number;
  attempts: number;
  sends: number;
  reviews: number;
  starsSum: number;
  complaints: number;
  /** Grand livre du jour (5.3). */
  ledger?: import('./money').Ledger;
  /** Fréquentation et recettes par annexe (7.4). */
  annex?: Record<string, { visits: number; revenue: number }>;
}

export interface Reputation {
  stars: number;
  /** Notes récentes (fenêtre glissante). */
  recent: number[];
  /** Derniers avis avec texte, pour l'affichage. */
  reviews: Review[];
}

export function initialReputation(): Reputation {
  const recent = Array.from({ length: 10 }, () => BEHAVIOUR.startStars);
  return { stars: BEHAVIOUR.startStars, recent, reviews: [] };
}

// ---------------------------------------------------------------- Génération (4.1)

/** Tire un profil de visiteur ; boost : part relative en plus (ex. espace kids → +35 % de découvertes). */
export function pickProfile(r: RngState, boost: (p: ProfileId) => number = () => 0): ProfileId {
  const ids = PROFILE_IDS.filter((id) => PROFILES[id].share > 0);
  const w = ids.map((id) => PROFILES[id].share * (1 + boost(id)));
  let x = nextFloat(r) * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < ids.length; i++) {
    x -= w[i]!;
    if (x <= 0) return ids[i]!;
  }
  return ids[ids.length - 1]!;
}

export function rollLevel(r: RngState, profile: ProfileId): number {
  const p = PROFILES[profile];
  return Math.max(0, Math.min(MAX_GRADE, nextNormal(r, p.levelMean, p.levelSd)));
}

// ---------------------------------------------------------------- Arrivées (4.2)

export function hourIndex(minute: number): number {
  return Math.floor((minute - OPEN_MINUTE) / 60);
}

/** Arrivées par heure attendues pour une salle de référence, selon le jour et l'heure. */
export function baseRate(day: number, minute: number): number {
  const table = dayOfWeek(day) >= 5 ? data.arrivals.weekend : data.arrivals.weekday;
  return table[hourIndex(minute)] ?? 0;
}

/** Somme des arrivées de référence sur une journée (semaine ou week-end). */
export function dayRateTotal(day: number): number {
  const table = dayOfWeek(day) >= 5 ? data.arrivals.weekend : data.arrivals.weekday;
  return table.reduce((a, b) => a + b, 0);
}

/** Attractivité : nombre de blocs ouverts et réputation. */
export function attractiveness(openBlocs: number, stars: number): number {
  if (openBlocs <= 0) return 0;
  const blocs = Math.pow(Math.min(1.3, openBlocs / data.arrivals.referenceBlocs), 0.5);
  return blocs * (0.4 + 0.2 * stars);
}

/** Blocs ouverts au public : terminés et sur un pan conforme. */
export function openBlocs(state: GameState, nav?: NavMap): Bloc[] {
  const ok = new Map<number, boolean>();
  return state.gym.blocs.filter((b) => {
    if (b.status !== 'open' || b.gradeIdx === null || b.incident) return false;
    if (!ok.has(b.wallId)) {
      const w = state.gym.walls.find((x) => x.id === b.wallId);
      ok.set(b.wallId, !!w && isWallOpenToPublic(state, w, nav));
    }
    return ok.get(b.wallId) as boolean;
  });
}

/** Clients attendus sur une journée d'ouverture complète. */
export function expectedVisitorsPerDay(day: number, openBlocsCount: number, stars: number): number {
  const table = dayOfWeek(day) >= 5 ? data.arrivals.weekend : data.arrivals.weekday;
  return table.reduce((a, b) => a + b, 0) * attractiveness(openBlocsCount, stars);
}

export const REFERENCE_BLOCS = data.arrivals.referenceBlocs;

// ---------------------------------------------------------------- Choix du bloc (4.4)

/** Difficulté ressentie : réelle (cachée) + gommage des prises. */
export function trueGrade(b: Bloc): number {
  return (b.trueIdx ?? b.gradeIdx ?? 0) + (b.wear ?? 0) * WEAR_GRADE;
}
const WEAR_GRADE = UPKEEP_DATA.wear.gradePerFullWear;

export interface ChoiceContext {
  scale: GradeScale;
  day: number;
  walls: Map<number, Wall>;
  /** Nombre de grimpeurs sur ou en attente devant chaque bloc. */
  busy: Map<number, number>;
}

/** Note d'envie d'un client pour un bloc (0 = jamais). */
export function blocAppeal(c: Pick<Client, 'level' | 'profile' | 'sends' | 'tries'>, b: Bloc, ctx: ChoiceContext, warmup: boolean): number {
  const [lo, hi] = colorRange(ctx.scale, gradeColorOf(b));
  if (lo > c.level + 1.5) return 0; // la couleur annonce un bloc trop dur : il ne s'y risque pas
  const expected = (lo + Math.min(hi, MAX_GRADE)) / 2;
  const target = c.level - (warmup ? 2 : 0.5);
  const fit = Math.exp(-((expected - target) ** 2) / (2 * 1.5 ** 2));
  const age = Math.max(0, ctx.day - b.setDay);
  const novelty = 0.4 + 0.6 * Math.exp(-age / 10);
  const done = c.sends.includes(b.id) ? 0.15 : 1;
  const tries = c.tries[b.id] ?? 0;
  const stubborn = tries >= 3 ? 0.3 : 1;
  const queue = 1 / (1 + 0.8 * (ctx.busy.get(b.id) ?? 0));
  const wall = ctx.walls.get(b.wallId);
  const steep = wall ? Math.min(1, Math.max(0, ...wall.segments.map((s) => s.angle)) / 45) : 0;
  const style = Math.max(0.2, 1 + PROFILES[c.profile].steepLike * steep);
  return fit * novelty * done * stubborn * queue * style;
}

export function chooseBloc(r: RngState, c: Pick<Client, 'level' | 'profile' | 'sends' | 'tries'>, blocs: Bloc[], ctx: ChoiceContext, warmup: boolean): Bloc | null {
  const scored = blocs.map((b) => ({ b, s: blocAppeal(c, b, ctx, warmup) })).filter((x) => x.s > 0.02);
  const total = scored.reduce((a, x) => a + x.s, 0);
  if (total <= 0) return null;
  let x = nextFloat(r) * total;
  for (const it of scored) {
    x -= it.s;
    if (x <= 0) return it.b;
  }
  return (scored[scored.length - 1] as { b: Bloc }).b;
}

// ---------------------------------------------------------------- Essai (4.5)

export function successProbability(level: number, fatigue: number, grade: number): number {
  const eff = level - BEHAVIOUR.fatigueLevelLoss * fatigue;
  return 1 / (1 + Math.exp(-BEHAVIOUR.successSlope * (eff - grade)));
}

export function attemptFatigue(level: number, grade: number, stamina: number): number {
  return (0.05 + 0.04 * Math.max(0, Math.min(1, (grade - level + 2) / 4))) / stamina;
}

/** Durée d'un essai : environ 15 s par mouvement de main + 30 s pour se lancer. */
/** Durée d'un essai : quelques secondes par mouvement (un bloc de 8 mains ≈ 20 s, comme en vrai). */
export function attemptDurationMs(handMoves: number): number {
  return 4_000 + Math.max(2, handMoves) * 2_000;
}

// ---------------------------------------------------------------- Ressenti de la cotation (4.8)

/**
 * Le grimpeur estime la difficulté réelle (avec une incertitude d'autant plus faible qu'il est fort
 * et qu'il s'en approche). Si elle sort nettement de la tranche de la couleur, il râle.
 */
export function gradeComplaint(r: RngState, scale: GradeScale, b: Bloc, level: number): string | null {
  const felt = trueGrade(b) + nextNormal(r, 0, 0.3 + 0.05 * Math.abs(trueGrade(b) - level));
  const [lo, hi] = colorRange(scale, gradeColorOf(b));
  const color = COLOR_INFO[gradeColorOf(b)].label.toLowerCase();
  if (felt > hi + BEHAVIOUR.complaintThreshold) return pick(r, [`Trop dur pour un ${color} !`, `Ce ${color} est sous-coté…`, `${b.name} : vraiment pas un ${color}`]);
  if (felt < lo - BEHAVIOUR.complaintThreshold) return pick(r, [`Trop facile pour un ${color}`, `${b.name} : surcoté`, `Un ${color} ? C'est un échauffement…`]);
  return null;
}

// ---------------------------------------------------------------- Humeur et avis (4.6)

export function moodOf(value: number): Mood {
  return value >= 0.62 ? 'content' : value >= 0.38 ? 'bof' : 'frustre';
}

export function starsFor(mood: number): number {
  return Math.max(1, Math.min(5, Math.round(1.2 + 4 * mood)));
}

export function reviewText(r: RngState, c: Pick<Client, 'mood' | 'sends' | 'complaints'>, noBloc: boolean): string {
  // Une plainte de cotation ne fait le texte de l'avis que si la séance a déçu
  if (c.complaints.length && starsFor(c.mood) <= 3) return c.complaints[0] as string;
  if (noBloc) return 'Pas assez de blocs à mon niveau';
  if (c.mood >= 0.75) return pick(r, ['Super ouverture, on revient !', 'Blocs variés, très bonne ambiance', 'Top, des blocs pour tout le monde']);
  if (c.mood >= 0.5) return c.sends.length ? pick(r, ['Sympa, quelques bons blocs', 'Bonne session']) : 'Correct, mais rien enchaîné';
  return pick(r, ['Trop de monde, trop d’attente', 'Déçu par les blocs', 'Bof, je ne reviendrai pas tout de suite']);
}

export function addReview(rep: Reputation, review: Review): void {
  rep.recent.push(review.stars);
  if (rep.recent.length > BEHAVIOUR.reputationWindow) rep.recent.splice(0, rep.recent.length - BEHAVIOUR.reputationWindow);
  rep.stars = rep.recent.reduce((a, b) => a + b, 0) / rep.recent.length;
  rep.reviews.unshift(review);
  if (rep.reviews.length > 30) rep.reviews.length = 30;
}

// ---------------------------------------------------------------- Statistiques

export function emptyDay(day: number): DayStats {
  return { day, visitorsByHour: Array(13).fill(0), entries: 0, revenueCents: 0, attempts: 0, sends: 0, reviews: 0, starsSum: 0, complaints: 0 };
}

export function dayStats(state: GameState): DayStats {
  const days = state.stats.days;
  let d = days[days.length - 1];
  if (!d || d.day !== state.time.day) {
    d = emptyDay(state.time.day);
    days.push(d);
    if (days.length > 28) days.splice(0, days.length - 28);
  }
  return d;
}

// ---------------------------------------------------------------- Lieux

/** Point au sol devant un bloc (sur les tapis), axes du pan et nombre de mouvements de main. */
export function blocSpot(state: GameState, b: Bloc): { at: Point; along: Point; out: Point; handMoves: number } | null {
  const wall = state.gym.walls.find((w) => w.id === b.wallId);
  if (!wall) return null;
  const hands = state.gym.holds.filter((h) => h.blocId === b.id && h.role !== 'foot');
  const u = hands.length ? hands.reduce((a, h) => a + insertPoint(wall, h).u, 0) / hands.length : 0;
  const { vMax } = profileMetrics(wall.segments);
  const v = vMax + 1;
  const f = wallFrame(wall.rot);
  return { at: [wall.x + f.tx * u + f.nx * v, wall.z + f.tz * u + f.nz * v], along: [f.tx, f.tz], out: [f.nx, f.nz], handMoves: Math.max(1, hands.length - 1) };
}
