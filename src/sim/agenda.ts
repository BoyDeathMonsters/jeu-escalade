import ALEAS from '../data/aleas.json';
import { prestigeBonus } from './prestige';
import DATA from '../data/agenda.json';
import STAFF_DATA from '../data/staff.json';
import { gymStatus, zoneRect } from './building';
import { addReview, openBlocs, rollLevel, type ProfileId, type VisitPass } from './clients';
import type { Game, System } from './game';
import { ask, notify } from './inbox';
import { isUnlocked, lockReason } from './career';
import { proBonus } from './pros';
import { cannotAfford, changeMoney, euros, moneyFx } from './money';
import { chance, nextFloat, nextInt, nextPoisson, type RngState } from './rng';
import type { GameState } from './state';
import { dayName, dayOfWeek, DAYS_PER_WEEK, formatClock, isOpen } from './time';

/**
 * Agenda (phase 8) : événements aléatoires avec choix (8.4), réservations de groupes (8.3),
 * cours avec entraîneur (8.2) et compétitions (8.1).
 * Les annonces et les questions passent par les messages (boutons de choix) ; les visiteurs prévus
 * (groupes, élèves, compétiteurs) sont mis en file et c'est le système « clients » qui les fait venir.
 */

const MORNING = 8 * 60;
const COMP = DATA.competition;
const COURSES = DATA.courses;
const GROUPS = DATA.groups;

// ---------------------------------------------------------------- Types

export type ModifierKind = 'arrivals' | 'mood' | 'holdsPrice';
export interface Modifier {
  kind: ModifierKind;
  /** arrivals, holdsPrice : multiplicateur ; mood : ajout à l'humeur d'arrivée. */
  value: number;
  untilDay: number;
  label: string;
}

export interface Effects {
  moneyCents?: number;
  reviews?: { count: number; stars: number; text: string };
  modifiers?: { kind: string; value: number; days: number }[];
  risk?: { chance: number; perIncident?: number; text: string; effects: Effects };
}

export interface AleaChoice {
  id: string;
  label: string;
  effects: Effects;
}

export interface AleaDef {
  id: string;
  icon: string;
  title: string;
  text: string;
  weight: number;
  minStars?: number;
  default: string;
  choices: AleaChoice[];
}

export const ALEA_DEFS = ALEAS.events as AleaDef[];

export type GroupType = keyof typeof GROUPS.types;
export const GROUP_TYPES = Object.keys(GROUPS.types) as GroupType[];
export interface Booking {
  id: number;
  type: GroupType;
  day: number;
  start: number;
  duration: number;
  size: number;
  priceCents: number;
  status: 'demande' | 'confirmee' | 'refusee' | 'venue' | 'annulee';
}

export type CourseLevel = keyof typeof COURSES.levels;
export const COURSE_LEVELS = Object.keys(COURSES.levels) as CourseLevel[];
export interface Course {
  id: number;
  level: CourseLevel;
  weekday: number;
  start: number;
  duration: number;
  wallId: number;
  coachId: number;
  capacity: number;
  priceCents: number;
  enrolled: number;
  /** Dernier jour où le cours a eu lieu (le pan est réservé pendant le créneau). */
  ranDay?: number;
  sessions: number;
  revenueCents: number;
}

export interface Entrant {
  name: string;
  profile: ProfileId;
  level: number;
  tries: number;
  tops: number;
  points: number;
  topped: number[];
}

export interface CompetitionReport {
  entrants: number;
  top: { name: string; points: number; tops: number }[];
  feesCents: number;
  prizesCents: number;
  orgCents: number;
  starsBefore: number;
  starsAfter: number;
  satisfaction: number;
}

export interface Competition {
  id: number;
  name: string;
  day: number;
  feeCents: number;
  prizeCents: number;
  status: 'annoncee' | 'en cours' | 'terminee' | 'annulee';
  entrants: Entrant[];
  feesCents: number;
  report?: CompetitionReport;
}

/** Visiteurs prévus, que le système « clients » fait entrer à la minute suivante. */
export interface ScheduledVisit {
  pass: VisitPass;
  profile: ProfileId;
  count: number;
  leaveTick: number;
  level?: number;
  /** Élèves : ne grimpent que sur ce pan. */
  wallId?: number;
  comp?: { id: number; entrant: number };
  /** Grimpeur pro en visite (identifiant). */
  pro?: string;
  /** Enfants (anniversaire, scolaire, cours enfants). */
  kid?: boolean;
}

export interface Pending {
  messageId: number;
  kind: 'alea' | 'booking';
  key: string;
  expiresDay: number;
}

export interface Agenda {
  nextId: number;
  nextAleaDay: number;
  lastAlea: string | null;
  pending: Pending[];
  modifiers: Modifier[];
  bookings: Booking[];
  courses: Course[];
  competitions: Competition[];
  queue: ScheduledVisit[];
}

export function emptyAgenda(day = 0): Agenda {
  return { nextId: 1, nextAleaDay: day + 3, lastAlea: null, pending: [], modifiers: [], bookings: [], courses: [], competitions: [], queue: [] };
}

type Result = { ok: true; id?: number } | { ok: false; reason: string };
const fail = (reason: string): Result => ({ ok: false, reason });
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

// ---------------------------------------------------------------- Effets temporaires

/** arrivals, holdsPrice : produit des multiplicateurs actifs ; mood : somme. */
export function modifierValue(state: GameState, kind: ModifierKind): number {
  const mods = (state.agenda?.modifiers ?? []).filter((m) => m.kind === kind && m.untilDay > state.time.day);
  return kind === 'mood' ? mods.reduce((a, m) => a + m.value, 0) : mods.reduce((a, m) => a * m.value, 1);
}

/** Prix des prises avec la promo éventuelle d'un fournisseur. */
export function holdsPrice(state: GameState, cents: number): number {
  return Math.round(cents * modifierValue(state, 'holdsPrice') * (1 - prestigeBonus(state, 'holdsPrice')));
}

function moneyEffect(game: Game, cents: number, label: string): void {
  if (!cents) return;
  changeMoney(game, cents, label, cents > 0 ? 'groupes' : 'evenements');
  moneyFx(game, cents);
}

function postReviews(game: Game, r: { count: number; stars: number; text: string }): void {
  const s = game.state;
  for (let i = 0; i < r.count; i++) addReview(s.gym.reputation, { day: s.time.day, minute: s.time.minute, stars: r.stars, text: r.text, profile: 'habitue' });
}

/** Applique les conséquences d'un choix ; renvoie un résumé lisible. */
export function applyEffects(game: Game, e: Effects, label: string): string[] {
  const s = game.state;
  const out: string[] = [];
  if (e.moneyCents) {
    moneyEffect(game, e.moneyCents, label);
    out.push(`${e.moneyCents > 0 ? '+' : '−'}${euros(Math.abs(e.moneyCents))}`);
  }
  for (const m of e.modifiers ?? []) {
    s.agenda.modifiers.push({ kind: m.kind as ModifierKind, value: m.value, untilDay: s.time.day + m.days, label });
    if (m.kind === 'arrivals') out.push(`fréquentation ${m.value > 1 ? '+' : '−'}${Math.round(Math.abs(m.value - 1) * 100)} % pendant ${m.days} j`);
    else if (m.kind === 'mood') out.push(`humeur ${m.value > 0 ? 'en hausse' : 'en baisse'} pendant ${m.days} j`);
    else out.push(`prises −${Math.round((1 - m.value) * 100)} % pendant ${m.days} j`);
  }
  if (e.reviews) {
    postReviews(game, e.reviews);
    out.push(`${e.reviews.count} avis à ${e.reviews.stars} ★`);
  }
  if (e.risk) {
    const incidents = s.gym.blocs.filter((b) => b.incident).length;
    const p = clamp(e.risk.chance + (e.risk.perIncident ?? 0) * incidents, 0, 0.95);
    if (chance(s.rng, p)) {
      const sub = applyEffects(game, e.risk.effects, e.risk.text);
      notify(game, 'warn', `${e.risk.text}${sub.length ? ` (${sub.join(', ')})` : ''}.`);
      out.push(e.risk.text.toLowerCase());
    }
  }
  game.bus.emit('agenda:changed', {});
  return out;
}

// ---------------------------------------------------------------- Événements aléatoires (8.4)

function gymReady(state: GameState): boolean {
  return state.gym.zones.some((z) => z.type === 'accueil') && state.gym.walls.length > 0;
}

function pickAlea(state: GameState, r: RngState): AleaDef | null {
  const ok = ALEA_DEFS.filter((d) => d.id !== state.agenda.lastAlea && (!d.minStars || state.gym.reputation.stars >= d.minStars));
  const total = ok.reduce((a, d) => a + d.weight, 0);
  let x = nextFloat(r) * total;
  for (const d of ok) if ((x -= d.weight) <= 0) return d;
  return ok[ok.length - 1] ?? null;
}

/** Déclenche un événement : une question dans les messages, avec ses choix. */
export function triggerAlea(game: Game, def: AleaDef): void {
  const s = game.state;
  const id = ask(game, 'warn', `${def.icon} ${def.title}. ${def.text}`, def.choices.map((c) => ({ id: c.id, label: c.label + costHint(c.effects) })), def.default);
  s.agenda.pending.push({ messageId: id, kind: 'alea', key: def.id, expiresDay: s.time.day + ALEAS.answerDays });
  s.agenda.lastAlea = def.id;
}

function costHint(e: Effects): string {
  return e.moneyCents ? ` (${e.moneyCents > 0 ? '+' : '−'}${euros(Math.abs(e.moneyCents))})` : '';
}

// ---------------------------------------------------------------- Réponses aux messages

function resolve(game: Game, p: Pending, choiceId: string, auto: boolean): Result {
  const s = game.state;
  const msg = s.inbox.items.find((m) => m.id === p.messageId);
  let outcome: string;
  if (p.kind === 'alea') {
    const def = ALEA_DEFS.find((d) => d.id === p.key);
    const choice = def?.choices.find((c) => c.id === choiceId);
    if (!def || !choice) return fail('Choix inconnu');
    if (choice.effects.moneyCents && choice.effects.moneyCents < 0 && !auto) {
      const broke = cannotAfford(game, -choice.effects.moneyCents);
      if (broke) return broke as Result;
    }
    const sub = applyEffects(game, choice.effects, `${def.title} : ${choice.label.toLowerCase()}`);
    outcome = `${choice.label}${sub.length ? ` → ${sub.join(', ')}` : ''}`;
  } else {
    const b = s.agenda.bookings.find((x) => x.id === Number(p.key));
    if (!b) return fail('Réservation introuvable');
    b.status = choiceId === 'accepter' ? 'confirmee' : 'refusee';
    outcome = b.status === 'confirmee' ? `Réservation confirmée (${euros(b.priceCents)} le ${dayName(b.day).toLowerCase()} à ${formatClock(b.start)})` : 'Réservation refusée';
  }
  if (msg) {
    msg.answered = choiceId;
    msg.outcome = auto ? `Sans réponse : ${outcome}` : outcome;
  }
  s.agenda.pending = s.agenda.pending.filter((x) => x !== p);
  game.bus.emit('agenda:changed', {});
  game.bus.emit('inbox:new', { id: p.messageId });
  return { ok: true };
}

// ---------------------------------------------------------------- Réservations de groupes (8.3)

export function groupPrice(state: GameState, type: GroupType, size: number): number {
  const t = GROUPS.types[type];
  const kids = state.gym.zones.some((z) => z.type === 'kids') ? 1 + t.kidsBonus : 1;
  return Math.round(((t.flatCents + t.perHeadCents * size) * kids) / 100) * 100;
}

function requestBooking(game: Game, type: GroupType): void {
  const s = game.state;
  const r = s.rng;
  const t = GROUPS.types[type];
  let day = s.time.day + nextInt(r, GROUPS.aheadDays[0]!, GROUPS.aheadDays[1]!);
  while (!t.weekdays.includes(dayOfWeek(day))) day++;
  const size = nextInt(r, t.size[0]!, t.size[1]!);
  const b: Booking = { id: s.agenda.nextId++, type, day, start: t.starts[nextInt(r, 0, t.starts.length - 1)]!, duration: t.duration, size, priceCents: groupPrice(s, type, size), status: 'demande' };
  s.agenda.bookings.push(b);
  const when = `${dayName(day).toLowerCase()} (dans ${day - s.time.day} j) de ${formatClock(b.start)} à ${formatClock(b.start + b.duration)}`;
  const id = ask(game, 'info', `${t.icon} Demande de réservation : ${t.label.toLowerCase()}, ${size} personnes, ${when}. Forfait : ${euros(b.priceCents)}.`, [
    { id: 'accepter', label: `Accepter (${euros(b.priceCents)})` },
    { id: 'refuser', label: 'Refuser' },
  ], 'refuser');
  s.agenda.pending.push({ messageId: id, kind: 'booking', key: String(b.id), expiresDay: Math.min(day - 1, s.time.day + GROUPS.answerDays) });
}

function accueilPoint(state: GameState): { x: number; z: number } | undefined {
  const a = state.gym.zones.find((z) => z.type === 'accueil');
  if (!a) return undefined;
  const r = zoneRect(a);
  return { x: (r.minX + r.maxX) / 2, z: (r.minZ + r.maxZ) / 2 };
}

// ---------------------------------------------------------------- Cours (8.2)

export function courseTarget(state: GameState, c: Pick<Course, 'level' | 'priceCents' | 'capacity'>): number {
  const L = COURSES.levels[c.level];
  const rep = Math.pow(Math.max(0.5, state.gym.reputation.stars) / 3, 1.2);
  const price = Math.pow(L.refPriceCents / Math.max(100, c.priceCents), 1.5);
  const kids = c.level === 'enfants' && state.gym.zones.some((z) => z.type === 'kids') ? 1.3 : 1;
  return clamp(L.demand * rep * price * kids * (1 + proBonus(state, 'courses')), 0, c.capacity);
}

/** Pans réservés à un cours en ce moment (fermés au public). */
export function reservedWalls(state: GameState): Set<number> {
  const out = new Set<number>();
  for (const c of state.agenda?.courses ?? [])
    if (c.ranDay === state.time.day && state.time.minute >= c.start && state.time.minute < c.start + c.duration) out.add(c.wallId);
  return out;
}

function coachMinutes(state: GameState, coachId: number, except?: number): number {
  return state.agenda.courses.filter((c) => c.coachId === coachId && c.id !== except).reduce((a, c) => a + c.duration, 0);
}

const overlaps = (a: { weekday: number; start: number; duration: number }, b: { weekday: number; start: number; duration: number }) =>
  a.weekday === b.weekday && a.start < b.start + b.duration && b.start < a.start + a.duration;

export interface CourseSpec {
  level: CourseLevel;
  weekday: number;
  start: number;
  duration: number;
  wallId: number;
  coachId: number;
  priceCents: number;
  capacity?: number;
}

export function validateCourse(state: GameState, spec: CourseSpec): string[] {
  const errors: string[] = [];
  if (!COURSES.levels[spec.level]) errors.push('Type de cours inconnu');
  const coach = state.staff.employees.find((e) => e.id === spec.coachId);
  if (!coach || coach.role !== 'entraineur') errors.push('Il faut un entraîneur (onglet Personnel)');
  if (!state.gym.walls.some((w) => w.id === spec.wallId)) errors.push('Pan introuvable');
  if (!Number.isInteger(spec.weekday) || spec.weekday < 0 || spec.weekday > 6) errors.push('Jour invalide');
  if (!COURSES.durations.includes(spec.duration)) errors.push('Durée : 1 h, 1 h 30 ou 2 h');
  if (!isOpen(spec.start) || !isOpen(spec.start + spec.duration - 1)) errors.push("Le cours doit avoir lieu pendant l'ouverture");
  if (spec.priceCents < 500 || spec.priceCents > 10000) errors.push('Prix par séance : 5 à 100 €');
  for (const c of state.agenda.courses) {
    if (c.wallId === spec.wallId && overlaps(c, spec)) errors.push('Ce pan est déjà réservé à ce moment');
    else if (c.coachId === spec.coachId && overlaps(c, spec)) errors.push("L'entraîneur a déjà un cours à ce moment");
  }
  if (coach && coachMinutes(state, coach.id) + spec.duration > COURSES.maxCoachMinutesWeek)
    errors.push(`Un entraîneur donne au plus ${COURSES.maxCoachMinutesWeek / 60} h de cours par semaine`);
  return errors;
}

// ---------------------------------------------------------------- Compétitions (8.1)

/** Blocs ouverts récemment (« dédiés » à la compétition). */
export function freshBlocs(state: GameState): number {
  return state.gym.blocs.filter((b) => b.status === 'open' && b.setDay >= state.time.day - COMP.freshDays).length;
}

export function compCapacity(state: GameState): number {
  return Math.min(COMP.maxEntrants, Math.floor(openBlocs(state).length * COMP.entrantsPerBloc));
}

/** Inscrits attendus : réputation, frais, prix, blocs neufs, abonnés. */
export function compTarget(state: GameState, c: Pick<Competition, 'feeCents' | 'prizeCents'>): number {
  const rep = Math.pow(Math.max(0.5, state.gym.reputation.stars) / 3, 1.5);
  const fee = Math.pow(COMP.refFeeCents / Math.max(300, c.feeCents), 1.2);
  const prize = Math.sqrt(1 + c.prizeCents / 50000);
  const fresh = 0.6 + 0.4 * Math.min(1, freshBlocs(state) / COMP.freshBlocsWanted);
  const n = (COMP.baseEntrants * rep * fee * prize * fresh + state.finance.members.length * 0.05) * (1 + proBonus(state, 'comp'));
  return clamp(n, 0, compCapacity(state));
}

export interface CompetitionSpec {
  day: number;
  feeCents: number;
  prizeCents: number;
  name?: string;
}

export function validateCompetition(state: GameState, spec: CompetitionSpec): string[] {
  const errors: string[] = [];
  if (spec.day < state.time.day + COMP.minDaysAhead) errors.push(`À programmer au moins ${COMP.minDaysAhead} jours à l'avance`);
  if (spec.day > state.time.day + 60) errors.push('Pas plus de 60 jours à l\'avance');
  if (spec.feeCents < 0 || spec.feeCents > 10000) errors.push("Frais d'inscription : 0 à 100 €");
  if (spec.prizeCents < 0 || spec.prizeCents > 1000000) errors.push('Prix : 0 à 10 000 €');
  if (state.agenda.competitions.some((c) => c.status === 'annoncee' || c.status === 'en cours')) errors.push('Une compétition est déjà programmée');
  return errors;
}

function randomName(r: RngState): string {
  const first = STAFF_DATA.firstNames[nextInt(r, 0, STAFF_DATA.firstNames.length - 1)]!;
  const initial = STAFF_DATA.lastInitials[nextInt(r, 0, STAFF_DATA.lastInitials.length - 1)]!;
  return `${first} ${initial}.`;
}

function signups(game: Game, c: Competition): void {
  const s = game.state;
  const missing = compTarget(s, c) - c.entrants.length;
  if (missing <= 0) return;
  for (let n = nextPoisson(s.rng, missing * COMP.signupPerDay); n > 0 && c.entrants.length < compCapacity(s); n--) {
    const profile: ProfileId = chance(s.rng, 0.5) ? 'fort' : 'habitue';
    c.entrants.push({ name: randomName(s.rng), profile, level: rollLevel(s.rng, profile), tries: 0, tops: 0, points: 0, topped: [] });
    if (c.feeCents) {
      changeMoney(game, c.feeCents, `Inscription : ${c.name}`, 'competitions');
      c.feesCents += c.feeCents;
    }
  }
}

export function activeCompetition(state: GameState): Competition | undefined {
  return state.agenda?.competitions.find((c) => c.status === 'en cours' && c.day === state.time.day);
}

/** Jour de compétition : la salle est réservée aux compétiteurs pendant l'épreuve. */
export function publicClosed(state: GameState): boolean {
  const c = activeCompetition(state);
  return !!c && state.time.minute < COMP.endMinute;
}

/** Un essai d'un compétiteur : points au premier top de chaque bloc (plus le bloc est dur, plus il rapporte). */
export function recordCompAttempt(state: GameState, ref: { id: number; entrant: number }, blocId: number, grade: number, success: boolean): void {
  const c = state.agenda.competitions.find((x) => x.id === ref.id);
  const e = c?.entrants[ref.entrant];
  if (!c || !e || c.status !== 'en cours') return;
  e.tries++;
  if (success && !e.topped.includes(blocId)) {
    e.topped.push(blocId);
    e.tops++;
    e.points += Math.round(10 * (grade + 1));
  }
}

export function ranking(c: Competition): Entrant[] {
  return [...c.entrants].sort((a, b) => b.points - a.points || a.tries - b.tries);
}

function cancelCompetition(game: Game, c: Competition, why: string): void {
  if (c.feesCents) changeMoney(game, -c.feesCents, `Remboursement des inscriptions : ${c.name}`, 'competitions');
  c.status = 'annulee';
  postReviews(game, { count: Math.min(3, c.entrants.length), stars: 2, text: 'Compétition annulée au dernier moment…' });
  notify(game, 'danger', `🏆 ${c.name} annulée : ${why}. Les ${c.entrants.length} inscrits sont remboursés (${euros(c.feesCents)}).`);
  game.bus.emit('agenda:changed', {});
}

function startCompetition(game: Game, c: Competition): void {
  const s = game.state;
  if (!gymStatus(s).canOpen) return cancelCompetition(game, c, "la salle ne peut pas ouvrir");
  if (!c.entrants.length) {
    c.status = 'annulee';
    notify(game, 'warn', `🏆 ${c.name} : personne ne s'est inscrit, la compétition est annulée.`);
    return;
  }
  c.status = 'en cours';
  const leave = s.time.tick + (COMP.endMinute - COMP.startMinute);
  c.entrants.forEach((e, i) => s.agenda.queue.push({ pass: 'comp', profile: e.profile, count: 1, level: e.level, leaveTick: leave, comp: { id: c.id, entrant: i } }));
  notify(game, 'info', `🏆 ${c.name} commence : ${c.entrants.length} grimpeurs. La salle est réservée aux compétiteurs jusqu'à ${formatClock(COMP.endMinute)}.`);
  game.bus.emit('agenda:changed', {});
}

/** Satisfaction des compétiteurs : des blocs ni trop durs ni trop faciles, pas trop de monde, des blocs neufs. */
function compSatisfaction(state: GameState, c: Competition): number {
  const blocs = Math.max(1, openBlocs(state).length);
  const ratio = c.entrants.reduce((a, e) => a + e.tops, 0) / c.entrants.length / blocs;
  const shape = clamp(1 - Math.abs(ratio - 0.5) * 1.6, 0, 1);
  const crowd = clamp(1 - Math.max(0, c.entrants.length / blocs - 2) * 0.4, 0, 1);
  const fresh = Math.min(1, freshBlocs(state) / COMP.freshBlocsWanted);
  return clamp(0.4 * shape + 0.3 * crowd + 0.3 * fresh, 0, 1);
}

function finishCompetition(game: Game, c: Competition): void {
  const s = game.state;
  for (const cl of s.clients) if (cl.comp?.id === c.id) cl.leaveTick = s.time.tick;
  const ranked = ranking(c);
  const starsBefore = s.gym.reputation.stars;
  let prizes = 0;
  COMP.prizeShares.forEach((share, i) => {
    const e = ranked[i];
    if (!e || !c.prizeCents) return;
    const p = Math.round((c.prizeCents * share) / 100) * 100;
    prizes += p;
    changeMoney(game, -p, `Prix (${i + 1}ᵉ) : ${c.name}`, 'evenements');
  });
  if (prizes) moneyFx(game, -prizes, accueilPoint(s));
  const sat = compSatisfaction(s, c);
  const n = Math.min(COMP.reviews, c.entrants.length);
  const texts = sat > 0.65 ? ['Super compét, blocs au top !', 'Ambiance de folie à la compét', 'Belle orga, je reviens l’an prochain'] : sat > 0.4 ? ['Compét sympa mais un peu de monde', 'Blocs corrects pour la compét'] : ['Compét décevante : blocs mal dosés', 'Trop de monde à la compét'];
  for (let i = 0; i < n; i++) {
    const stars = clamp(Math.round(1.5 + 3.5 * sat + (nextFloat(s.rng) - 0.5) * 1.2), 1, 5);
    addReview(s.gym.reputation, { day: s.time.day, minute: s.time.minute, stars, text: texts[i % texts.length]!, profile: 'fort' });
  }
  const buzz = 1 + COMP.buzz.value * sat * Math.min(1, c.entrants.length / 30);
  if (buzz > 1.005) s.agenda.modifiers.push({ kind: 'arrivals', value: buzz, untilDay: s.time.day + COMP.buzz.days, label: `Bouche à oreille : ${c.name}` });
  c.status = 'terminee';
  if (s.career) s.career.totals.competitions++;
  c.report = {
    entrants: c.entrants.length,
    top: ranked.slice(0, 10).map((e) => ({ name: e.name, points: e.points, tops: e.tops })),
    feesCents: c.feesCents,
    prizesCents: prizes,
    orgCents: COMP.orgCostCents,
    starsBefore,
    starsAfter: s.gym.reputation.stars,
    satisfaction: sat,
  };
  const net = c.feesCents - prizes - COMP.orgCostCents;
  const podium = ranked.slice(0, 3).map((e, i) => `${['🥇', '🥈', '🥉'][i]} ${e.name} (${e.points} pts)`).join(' · ');
  notify(
    game,
    'info',
    `🏆 ${c.name} terminée : ${c.entrants.length} grimpeurs. ${podium}. Bilan : inscriptions +${euros(c.feesCents)}, prix −${euros(prizes)}, organisation −${euros(COMP.orgCostCents)} → ${net >= 0 ? '+' : '−'}${euros(Math.abs(net))}. Réputation ${starsBefore.toFixed(2)} → ${s.gym.reputation.stars.toFixed(2)} ★.`,
  );
  game.bus.emit('agenda:changed', {});
}

// ---------------------------------------------------------------- Commandes

export type AgendaCommand =
  | { type: 'answerMessage'; id: number; choice: string }
  | { type: 'createCourse'; spec: CourseSpec }
  | { type: 'removeCourse'; id: number }
  | { type: 'planCompetition'; spec: CompetitionSpec }
  | { type: 'cancelCompetition'; id: number };

export const AGENDA_HANDLERS = {
  answerMessage(game: Game, { id, choice }: { id: number; choice: string }): Result {
    const p = game.state.agenda.pending.find((x) => x.messageId === id);
    if (!p) return fail('Ce message ne demande plus de réponse');
    return resolve(game, p, choice, false);
  },
  createCourse(game: Game, { spec }: { spec: CourseSpec }): Result {
    const s = game.state;
    if (!isUnlocked(s, 'courses')) return fail(lockReason('courses'));
    const errors = validateCourse(s, spec);
    if (errors.length) return fail(errors[0]!);
    const capacity = clamp(Math.round(spec.capacity ?? COURSES.capacityMax), 1, COURSES.capacityMax);
    const c: Course = { ...spec, capacity, id: s.agenda.nextId++, enrolled: 0, sessions: 0, revenueCents: 0 };
    c.enrolled = Math.round(courseTarget(s, c) * 0.5);
    s.agenda.courses.push(c);
    game.bus.emit('agenda:changed', {});
    return { ok: true, id: c.id };
  },
  removeCourse(game: Game, { id }: { id: number }): Result {
    const s = game.state;
    if (!s.agenda.courses.some((c) => c.id === id)) return fail('Cours introuvable');
    s.agenda.courses = s.agenda.courses.filter((c) => c.id !== id);
    game.bus.emit('agenda:changed', {});
    return { ok: true };
  },
  planCompetition(game: Game, { spec }: { spec: CompetitionSpec }): Result {
    const s = game.state;
    if (!isUnlocked(s, 'competitions')) return fail(lockReason('competitions'));
    const errors = validateCompetition(s, spec);
    if (errors.length) return fail(errors[0]!);
    const broke = cannotAfford(game, COMP.orgCostCents);
    if (broke) return broke as Result;
    const name = spec.name?.trim().slice(0, 40) || `Contest de ${s.gym.name}`;
    const c: Competition = { id: s.agenda.nextId++, name, day: spec.day, feeCents: spec.feeCents, prizeCents: spec.prizeCents, status: 'annoncee', entrants: [], feesCents: 0 };
    s.agenda.competitions.push(c);
    changeMoney(game, -COMP.orgCostCents, `Organisation : ${name}`, 'evenements');
    moneyFx(game, -COMP.orgCostCents);
    notify(game, 'info', `🏆 ${name} programmée le ${dayName(spec.day).toLowerCase()} (dans ${spec.day - s.time.day} j) de ${formatClock(COMP.startMinute)} à ${formatClock(COMP.endMinute)}. Ouvre des blocs neufs d'ici là : ils attirent les compétiteurs.`);
    game.bus.emit('agenda:changed', {});
    return { ok: true, id: c.id };
  },
  cancelCompetition(game: Game, { id }: { id: number }): Result {
    const c = game.state.agenda.competitions.find((x) => x.id === id);
    if (!c || c.status !== 'annoncee') return fail('Aucune compétition à annuler');
    cancelCompetition(game, c, 'annulée par la salle');
    return { ok: true };
  },
};

// ---------------------------------------------------------------- Système

export class AgendaSystem implements System {
  readonly name = 'agenda';

  tick(game: Game): void {
    const s = game.state;
    const a = s.agenda;
    const t = s.time;
    if (t.minute === MORNING) this.morning(game);

    // Réservations de groupes : arrivée à l'heure prévue
    for (const b of a.bookings) {
      if (b.status !== 'confirmee' || b.day !== t.day || b.start !== t.minute) continue;
      if (!gymStatus(s).canOpen) {
        b.status = 'annulee';
        notify(game, 'danger', `${GROUPS.types[b.type].icon} Le groupe (${GROUPS.types[b.type].label.toLowerCase()}) n'a pas pu venir : la salle ne peut pas ouvrir.`);
        continue;
      }
      b.status = 'venue';
      changeMoney(game, b.priceCents, `${GROUPS.types[b.type].label} (${b.size} pers.)`, 'groupes');
      moneyFx(game, b.priceCents, accueilPoint(s));
      a.queue.push({ pass: 'group', profile: GROUPS.types[b.type].profile as ProfileId, count: b.size, leaveTick: t.tick + b.duration, ...(b.type !== 'entreprise' ? { kid: true } : {}) });
      game.bus.emit('agenda:changed', {});
    }

    // Cours : début du créneau
    for (const c of a.courses) {
      if (dayOfWeek(t.day) !== c.weekday || t.minute !== c.start || c.ranDay === t.day) continue;
      const coach = s.staff.employees.find((e) => e.id === c.coachId);
      const L = COURSES.levels[c.level];
      if (!coach) {
        notify(game, 'warn', `🎓 ${L.label} annulé : l'entraîneur n'est plus là.`);
        continue;
      }
      if (!gymStatus(s).canOpen || publicClosed(s) || c.enrolled <= 0) continue;
      c.ranDay = t.day;
      c.sessions++;
      const revenue = c.enrolled * c.priceCents;
      c.revenueCents += revenue;
      changeMoney(game, revenue, `${L.label} (${c.enrolled} élèves)`, 'cours');
      moneyFx(game, revenue, accueilPoint(s));
      coach.weekMinutes += c.duration;
      a.queue.push({ pass: 'course', profile: L.profile as ProfileId, count: c.enrolled, leaveTick: t.tick + c.duration, wallId: c.wallId, ...(c.level === 'enfants' ? { kid: true } : {}) });
      game.bus.emit('agenda:changed', {});
    }

    // Compétition du jour
    for (const c of a.competitions) {
      if (c.day !== t.day) continue;
      if (c.status === 'annoncee' && t.minute === COMP.startMinute) startCompetition(game, c);
      else if (c.status === 'en cours' && t.minute === COMP.endMinute) finishCompetition(game, c);
    }
  }

  /** Le matin : questions sans réponse, effets expirés, inscriptions, demandes de groupes, imprévus. */
  private morning(game: Game): void {
    const s = game.state;
    const a = s.agenda;
    const day = s.time.day;
    for (const p of [...a.pending]) {
      if (p.expiresDay > day) continue;
      const def = p.kind === 'alea' ? ALEA_DEFS.find((d) => d.id === p.key)?.default : 'refuser';
      resolve(game, p, def ?? '', true);
    }
    a.modifiers = a.modifiers.filter((m) => m.untilDay > day);
    a.bookings = a.bookings.filter((b) => b.day >= day - 14);
    a.competitions = a.competitions.filter((c) => c.day >= day - 60);
    if (!gymReady(s)) return;

    for (const c of a.competitions) if (c.status === 'annoncee' && c.day > day) signups(game, c);

    // Inscriptions aux cours : chaque lundi, on se rapproche de la demande
    if (dayOfWeek(day) === 0)
      for (const c of a.courses) {
        const target = courseTarget(s, c);
        c.enrolled = clamp(Math.round(c.enrolled + (target - c.enrolled) * 0.5 + (nextFloat(s.rng) - 0.5)), 0, c.capacity);
      }

    const rep = Math.pow(Math.max(0.5, s.gym.reputation.stars) / 3, 1.5);
    if (isUnlocked(s, 'groups')) for (const type of GROUP_TYPES) if (chance(s.rng, Math.min(0.9, (GROUPS.types[type].perWeek / DAYS_PER_WEEK) * rep))) requestBooking(game, type);

    if (day >= a.nextAleaDay) {
      const def = pickAlea(s, s.rng);
      if (def) triggerAlea(game, def);
      a.nextAleaDay = day + nextInt(s.rng, ALEAS.everyDays[0]!, ALEAS.everyDays[1]!);
    }
  }
}

export const AGENDA_DATA = DATA;
