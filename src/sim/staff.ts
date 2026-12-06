import data from '../data/staff.json';
import type { Game, System } from './game';
import { GRADE_COLORS, type GradeColor } from './grades';
import { notify } from './inbox';
import { cannotAfford, changeMoney, euros } from './money';
import { chance, nextFloat, nextInt } from './rng';
import { autoSetBloc } from './autoSetter';
import { isUnlocked, lockReason } from './career';
import { prestigeBonus } from './prestige';
import type { GameState } from './state';
import { CLOSE_MINUTE, dayOfWeek, DAYS_PER_WEEK, OPEN_MINUTE } from './time';
import { returnHolds, stockCount } from './upkeep';

/**
 * Personnel (phase 6) : recrutement sur CV (6.4), chantiers d'ouverture délégués (6.5),
 * heures, moral, fatigue et démissions (6.6).
 */
export const STAFF = data;
export type Role = 'accueil' | 'ouvreur' | 'entretien' | 'entraineur';
export const ROLES = Object.keys(data.roles) as Role[];
export type SetStyle = 'varie' | 'technique' | 'force' | 'dalle';
export const SET_STYLES = Object.keys(data.styles) as SetStyle[];

export interface Person {
  id: number;
  name: string;
  role: Role;
  /** Compétence 0..1 (ouvreur : justesse de la cotation ; accueil : amabilité). */
  skill: number;
  /** Ouvreur : blocs par journée de 7 h. */
  speed: number;
  style: SetStyle;
  salaryMonthCents: number;
}

export interface Employee extends Person {
  hiredDay: number;
  morale: number;
  fatigue: number;
  /** Minutes travaillées cette semaine. */
  weekMinutes: number;
  /** Semaines de suite avec des heures sup. */
  overtimeWeeks: number;
  /** Formation en cours (12.14) : l'employé progresse le jour venu. */
  training?: { untilDay: number } | null;
}

export interface Job {
  id: number;
  wallId: number;
  /** Démontage restant, en minutes de travail d'une personne. */
  stripLeftMin: number;
  /** Blocs encore à ouvrir (couleurs du brief). */
  blocs: GradeColor[];
  done: number;
  setterIds: number[];
  rush: boolean;
  style: SetStyle;
  /** Avancement du bloc en cours (0..1). */
  progress: number;
  createdDay: number;
}

export interface Staff {
  employees: Employee[];
  candidates: Person[];
  nextCandidatesDay: number;
}

export function emptyStaff(): Staff {
  return { employees: [], candidates: [], nextCandidatesDay: 0 };
}

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

// ---------------------------------------------------------------- Coûts

export function employerMonthCost(p: Pick<Person, 'salaryMonthCents'>): number {
  return Math.round(p.salaryMonthCents * (1 + data.employerChargeRate));
}

export function dailySalaryCost(p: Pick<Person, 'salaryMonthCents'>): number {
  return Math.round((employerMonthCost(p) * 12) / 365);
}

/** Salaire de marché (milieu de fourchette) d'un poste. */
export function marketSalary(role: Role): number {
  const [lo, hi] = data.roles[role].salary as [number, number];
  return (lo + hi) / 2;
}

/** Part des heures d'accueil couvertes par les salariés (le reste est assuré en intérim, plus cher). */
export function accueilCoverage(state: GameState): number {
  const n = state.staff.employees.filter((e) => e.role === 'accueil').length;
  const openHoursWeek = ((CLOSE_MINUTE - OPEN_MINUTE) / 60) * DAYS_PER_WEEK;
  return clamp((n * data.hoursWeek) / (openHoursWeek * data.staffOnDutyNeeded), 0, 1);
}

/** Coût d'intérim d'une journée d'ouverture pour les heures d'accueil non couvertes. */
export function interimDayCost(state: GameState): number {
  const openH = (CLOSE_MINUTE - OPEN_MINUTE) / 60;
  return Math.round((1 - accueilCoverage(state)) * openH * data.staffOnDutyNeeded * data.interimHourlyCents);
}

/** Bonus d'humeur à l'accueil selon l'amabilité de l'équipe. */
export function welcomeBonus(state: GameState): number {
  const team = state.staff.employees.filter((e) => e.role === 'accueil');
  if (!team.length) return 0;
  return 0.05 * (team.reduce((a, e) => a + e.skill, 0) / team.length) * accueilCoverage(state);
}

// ---------------------------------------------------------------- CV

function makeCandidate(game: Game): Person {
  const s = game.state;
  const r = s.rng;
  const role = ROLES[nextInt(r, 0, ROLES.length - 1)]!;
  const skill = Math.round(clamp(0.15 + 0.85 * (nextFloat(r) * 0.6 + nextFloat(r) * 0.4), 0, 1) * 100) / 100;
  const [lo, hi] = data.roles[role].salary as [number, number];
  // Les meilleurs demandent plus, avec des surprises dans les deux sens
  const salary = Math.round((lo + (hi - lo) * clamp(0.65 * skill + 0.35 * nextFloat(r), 0, 1)) / 1000) * 1000;
  const sp = (data.roles.ouvreur.speed as [number, number]);
  const speed = role === 'ouvreur' ? Math.round(sp[0] + (sp[1] - sp[0]) * clamp(0.5 * skill + 0.5 * nextFloat(r), 0, 1)) : 0;
  const first = data.firstNames[nextInt(r, 0, data.firstNames.length - 1)]!;
  const initial = data.lastInitials[nextInt(r, 0, data.lastInitials.length - 1)]!;
  return { id: s.gym.nextId++, name: `${first} ${initial}.`, role, skill, speed, style: SET_STYLES[nextInt(r, 0, SET_STYLES.length - 1)]!, salaryMonthCents: salary };
}

export function refreshCandidates(game: Game): void {
  const st = game.state.staff;
  const n = nextInt(game.state.rng, data.candidates.perWeek[0]!, data.candidates.perWeek[1]!);
  const fresh = Array.from({ length: n }, () => makeCandidate(game));
  st.candidates = [...fresh, ...st.candidates].slice(0, data.candidates.keep);
  st.nextCandidatesDay = game.state.time.day + DAYS_PER_WEEK - dayOfWeek(game.state.time.day);
}

// ---------------------------------------------------------------- Horaires

/** L'ouvreur est-il au travail à cette minute ? (rush : tard le soir et le samedi). */
export function onShift(day: number, minute: number, rush: boolean): boolean {
  const dow = dayOfWeek(day);
  const sh = data.setterShift;
  const end = rush ? sh.rushEnd : sh.end;
  if (dow < 5) return minute >= sh.start && minute < end;
  if (dow === 5 && rush && sh.rushSaturday) return minute >= sh.start && minute < sh.end;
  return false;
}

/** Où en est l'ouvreur : au travail maintenant, ou prochaine prise de poste (jour, heure). */
export function shiftStatus(day: number, minute: number, rush: boolean): { working: boolean; day: number; minute: number } {
  const sh = data.setterShift;
  if (onShift(day, minute, rush)) return { working: true, day, minute: rush ? sh.rushEnd : sh.end };
  for (let d = day; d < day + 8; d++) if ((d > day || minute < sh.start) && onShift(d, sh.start, rush)) return { working: false, day: d, minute: sh.start };
  return { working: false, day, minute: sh.start };
}

/** Nombre de blocs qu'un pan peut accueillir à peu près (place entre les lignes de prises). */
export function wallBlocCapacity(width: number): number {
  return Math.max(1, Math.floor(width * 1.15));
}

/** Écart de cotation d'un ouvreur (écart-type, en niveaux) : plus il est compétent, plus il est juste. */
export function gradingSd(skill: number): number {
  return data.grading.baseSd + data.grading.skillSd * (1 - skill);
}

/** Probabilité de démission sur une semaine (6.6). */
export function resignChance(e: Pick<Employee, 'morale' | 'fatigue'>): number {
  const m = data.morale;
  return clamp(m.resignBase + Math.max(0, m.resignMoraleThreshold - e.morale) * m.resignLowMorale + e.fatigue * m.resignFatigue, 0, 0.9);
}

/** Durée estimée d'un chantier (heures de travail par jour ouvré). */
export function jobEstimateDays(state: GameState, job: Pick<Job, 'stripLeftMin' | 'blocs' | 'setterIds' | 'rush'>): number | null {
  const setters = state.staff.employees.filter((e) => job.setterIds.includes(e.id));
  const sh = data.setterShift;
  const dayMin = (job.rush ? sh.rushEnd : sh.end) - sh.start;
  const crew = setters.length;
  const speed = setters.reduce((a, e) => a + e.speed, 0);
  if (!crew) return job.blocs.length ? null : job.stripLeftMin / ((data.setterShift.end - data.setterShift.start) * 1.5);
  const minutes = job.stripLeftMin / crew + (job.blocs.length * data.setting.minutesPerBlocAtSpeed1) / speed;
  return minutes / dayMin;
}

// ---------------------------------------------------------------- Formation (12.14)

const TRAINING = data.training;

export function canTrain(e: Person): boolean {
  const maxSpeed = (data.roles.ouvreur.speed as [number, number])[1];
  return e.skill < 0.99 || (e.role === 'ouvreur' && e.speed < maxSpeed);
}

/** Plus l'employé est déjà bon, plus la formation coûte cher. */
export function trainingCost(e: Person): number {
  return Math.round((TRAINING.costCents * (1 + e.skill * 2)) / 1000) * 1000;
}

function finishTraining(game: Game, e: Employee): void {
  const maxSpeed = (data.roles.ouvreur.speed as [number, number])[1];
  e.training = null;
  e.skill = Math.round(Math.min(1, e.skill + TRAINING.skillGain) * 100) / 100;
  if (e.role === 'ouvreur') e.speed = Math.min(maxSpeed, e.speed + TRAINING.speedGain);
  e.salaryMonthCents = Math.round((e.salaryMonthCents * (1 + TRAINING.salaryRaise)) / 1000) * 1000;
  e.morale = Math.min(1, e.morale + 0.1);
  notify(game, 'info', `📈 ${e.name} a fini sa formation : compétence ${Math.round(e.skill * 100)} %${e.role === 'ouvreur' ? `, ${e.speed} blocs/j` : ''}.`);
  game.bus.emit('staff:changed', {});
}

// ---------------------------------------------------------------- Système

export class StaffSystem implements System {
  readonly name = 'staff';

  tick(game: Game): void {
    const s = game.state;
    const t = s.time;
    if (t.minute === 0) {
      if (dayOfWeek(t.day) === 0 && t.day > 0) this.weekEnd(game);
      this.paySalaries(game);
      for (const e of s.staff.employees) if (e.training && t.day >= e.training.untilDay) finishTraining(game, e);
    }
    if (s.staff.nextCandidatesDay <= t.day && t.minute === 0) refreshCandidates(game);
    else if (!s.staff.candidates.length && !s.staff.employees.length) refreshCandidates(game);
    this.work(game);
  }

  private paySalaries(game: Game): void {
    const total = Math.round(game.state.staff.employees.reduce((a, e) => a + dailySalaryCost(e), 0) * (1 - prestigeBonus(game.state, 'salaries')));
    if (total) changeMoney(game, -total, 'Salaires (au jour)', 'salaires');
  }

  /** Une minute de travail : chantiers (démontage puis ouverture), sinon brossage et lavage. */
  private work(game: Game): void {
    const s = game.state;
    const { day, minute } = s.time;
    const jobs = s.jobs;
    const busy = new Set(jobs.flatMap((j) => j.setterIds));
    for (const e of s.staff.employees) {
      if (e.role !== 'ouvreur') continue;
      const job = jobs.find((j) => j.setterIds.includes(e.id));
      if (!onShift(day, minute, !!job?.rush)) continue;
      e.weekMinutes++;
      if (!busy.has(e.id) && stockCount(s.gym.dirtyStock) && minute % 3 === 0) washOne(s);
    }
    for (const job of [...jobs]) this.advance(game, job);
  }

  private advance(game: Game, job: Job): void {
    const s = game.state;
    const { day, minute } = s.time;
    const crew = s.staff.employees.filter((e) => job.setterIds.includes(e.id) && onShift(day, minute, job.rush));
    // Sans ouvreur, le gérant démonte lui-même (8 h → 20 h), mais il n'ouvre pas de blocs à la chaîne
    const owner = !job.setterIds.length && minute >= 480 && minute < 1200 ? 1 : 0;
    if (!crew.length && !owner) return;
    if (job.stripLeftMin > 0) {
      job.stripLeftMin = Math.max(0, job.stripLeftMin - (crew.length + owner));
      if (job.stripLeftMin === 0) this.stripDone(game, job);
      return;
    }
    if (job.blocs.length && crew.length) {
      job.progress += crew.reduce((a, e) => a + e.speed + prestigeBonus(s, 'setterSpeed'), 0) / data.setting.minutesPerBlocAtSpeed1;
      while (job.progress >= 1 && job.blocs.length) {
        job.progress -= 1;
        const color = job.blocs.shift()!;
        const setter = crew[job.done % crew.length]!;
        const res = autoSetBloc(game, job.wallId, color, setter.skill, job.style);
        if (res.ok) job.done++;
        else if (/place/.test(res.reason)) {
          // Pan plein : on arrête là, un seul message
          const left = job.blocs.length + 1;
          job.blocs = [];
          notify(game, 'warn', `Pan plein : ${setter.name} a ouvert ${job.done} blocs, les ${left} autres du brief sont abandonnés.`);
        } else notify(game, 'warn', `${setter.name} n'a pas pu ouvrir un bloc ${color} : ${res.reason}`);
      }
    }
    if (job.stripLeftMin === 0 && !job.blocs.length) this.finish(game, job);
  }

  private stripDone(game: Game, job: Job): void {
    const s = game.state;
    const wall = s.gym.walls.find((w) => w.id === job.wallId);
    const blocs = s.gym.blocs.filter((b) => b.wallId === job.wallId);
    for (const b of blocs) returnHolds(s, b);
    s.gym.holds = s.gym.holds.filter((h) => h.wallId !== job.wallId);
    s.gym.blocs = s.gym.blocs.filter((b) => b.wallId !== job.wallId);
    notify(game, 'info', `${wall?.name ?? 'Pan'} démonté : ${blocs.length} blocs retirés, les prises sont à laver.`);
    game.bus.emit('stock:changed', {});
    game.bus.emit('setting:changed', { wallId: job.wallId });
  }

  private finish(game: Game, job: Job): void {
    const s = game.state;
    s.jobs = s.jobs.filter((j) => j !== job);
    const wall = s.gym.walls.find((w) => w.id === job.wallId);
    if (wall && job.done > 0) {
      wall.closed = false;
      notify(game, 'info', `${wall.name} rouvert : ${job.done} blocs neufs.`);
      game.bus.emit('wall:updated', { id: wall.id });
    } else if (wall) notify(game, 'info', `Ouverture terminée sur ${wall.name} : le pan reste fermé, à toi de le rouvrir.`);
  }

  /** Fin de semaine : heures sup payées, fatigue et moral, démissions éventuelles. */
  private weekEnd(game: Game): void {
    const s = game.state;
    const m = data.morale;
    for (const e of [...s.staff.employees]) {
      const worked = e.role === 'ouvreur' ? e.weekMinutes / 60 : data.hoursWeek;
      const over = Math.max(0, worked - data.hoursWeek);
      if (over > 0) {
        const hourly = e.salaryMonthCents / 151.67;
        changeMoney(game, -Math.round(over * hourly * (1 + data.employerChargeRate) * data.overtimeRate), `Heures sup : ${e.name}`, 'salaires');
        e.overtimeWeeks++;
      } else e.overtimeWeeks = 0;
      e.fatigue = clamp(e.fatigue * m.fatigueDecay + over * m.fatiguePerOvertimeHour, 0, 1);
      let delta = over > 0 ? -over * m.lossPerOvertimeHour : m.recover * Math.sign(m.target - e.morale);
      if (e.salaryMonthCents < marketSalary(e.role) * 0.9) delta -= m.lowPayLoss;
      e.morale = clamp(e.morale + delta, 0, 1);
      e.weekMinutes = 0;
      if (chance(s.rng, resignChance(e))) {
        leave(s, e.id);
        notify(game, 'danger', `${e.name} (${data.roles[e.role].label.toLowerCase()}) a démissionné${e.fatigue > 0.5 ? ', épuisé par les heures sup' : ''}.`);
      } else if (e.morale < 0.45) notify(game, 'warn', `${e.name} a le moral en berne (${Math.round(e.morale * 100)} %) : risque de démission.`);
    }
  }
}

function washOne(s: GameState): void {
  const k = Object.keys(s.gym.dirtyStock)[0];
  if (!k) return;
  s.gym.dirtyStock[k]! -= 1;
  if (!s.gym.dirtyStock[k]) delete s.gym.dirtyStock[k];
  s.gym.holdStock[k] = (s.gym.holdStock[k] ?? 0) + 1;
}

function leave(s: GameState, id: number): void {
  s.staff.employees = s.staff.employees.filter((e) => e.id !== id);
  for (const j of s.jobs) j.setterIds = j.setterIds.filter((x) => x !== id);
}

// ---------------------------------------------------------------- Commandes

export type StaffCommand =
  | { type: 'hire'; candidateId: number }
  | { type: 'fire'; employeeId: number }
  | { type: 'trainEmployee'; employeeId: number }
  | { type: 'startJob'; wallId: number; colors: GradeColor[]; setterIds: number[]; rush: boolean; style: SetStyle; strip: boolean }
  | { type: 'updateJob'; id: number; setterIds?: number[]; rush?: boolean }
  | { type: 'cancelJob'; id: number };

type Result = { ok: true; id?: number } | { ok: false; reason: string };
const fail = (reason: string): Result => ({ ok: false, reason });

export const STAFF_HANDLERS = {
  hire(game: Game, { candidateId }: { candidateId: number }): Result {
    const st = game.state.staff;
    const c = st.candidates.find((x) => x.id === candidateId);
    if (!c) return fail('Candidat introuvable');
    if (game.state.gym.money < 0) return fail('Embauche impossible à découvert');
    if (c.role === 'ouvreur' && !isUnlocked(game.state, 'staff:ouvreur')) return fail(lockReason('staff:ouvreur'));
    st.candidates = st.candidates.filter((x) => x !== c);
    st.employees.push({ ...c, hiredDay: game.state.time.day, morale: data.morale.start, fatigue: 0, weekMinutes: 0, overtimeWeeks: 0 });
    notify(game, 'info', `${c.name} rejoint l'équipe (${data.roles[c.role].label.toLowerCase()}, ${euros(c.salaryMonthCents)} brut/mois).`);
    game.bus.emit('staff:changed', {});
    return { ok: true, id: c.id };
  },
  /** Formation (12.14) : on paie, et quelques jours plus tard l'employé est meilleur (et un peu mieux payé). */
  trainEmployee(game: Game, { employeeId }: { employeeId: number }): Result {
    const s = game.state;
    const e = s.staff.employees.find((x) => x.id === employeeId);
    if (!e) return fail('Employé introuvable');
    if (e.training) return fail('Déjà en formation');
    if (!canTrain(e)) return fail('Déjà au maximum');
    const cost = trainingCost(e);
    const broke = cannotAfford(game, cost);
    if (broke) return broke as Result;
    changeMoney(game, -cost, `Formation : ${e.name}`, 'salaires');
    e.training = { untilDay: s.time.day + data.training.days };
    game.bus.emit('staff:changed', {});
    return { ok: true };
  },
  /** Licenciement : un demi-mois de salaire en indemnité. */
  fire(game: Game, { employeeId }: { employeeId: number }): Result {
    const s = game.state;
    const e = s.staff.employees.find((x) => x.id === employeeId);
    if (!e) return fail('Employé introuvable');
    const cost = Math.round(employerMonthCost(e) / 2);
    const broke = cannotAfford(game, cost);
    if (broke) return broke as Result;
    leave(s, e.id);
    changeMoney(game, -cost, `Indemnité : ${e.name}`, 'salaires');
    game.bus.emit('staff:changed', {});
    return { ok: true };
  },
  /** Chantier sur un pan : il ferme, est démonté (si demandé) puis les ouvreurs suivent le brief. */
  startJob(game: Game, cmd: { wallId: number; colors: GradeColor[]; setterIds: number[]; rush: boolean; style: SetStyle; strip: boolean }): Result {
    const s = game.state;
    const wall = s.gym.walls.find((w) => w.id === cmd.wallId);
    if (!wall) return fail('Pan introuvable');
    if (s.jobs.some((j) => j.wallId === wall.id)) return fail('Une ouverture est déjà en cours sur ce pan');
    if (cmd.colors.some((c) => !(GRADE_COLORS as readonly string[]).includes(c))) return fail('Couleur inconnue');
    if (cmd.colors.length > 40) return fail('40 blocs maximum par ouverture');
    const setters = cmd.setterIds.map((id) => s.staff.employees.find((e) => e.id === id && e.role === 'ouvreur'));
    if (setters.some((e) => !e)) return fail('Seuls des ouvreurs peuvent être affectés');
    if (cmd.setterIds.some((id) => s.jobs.some((j) => j.setterIds.includes(id)))) return fail('Un ouvreur est déjà sur une autre ouverture');
    if (cmd.colors.length && !cmd.setterIds.length) return fail('Il faut au moins un ouvreur pour ouvrir des blocs');
    const holds = cmd.strip ? s.gym.holds.filter((h) => h.wallId === wall.id).length : 0;
    if (!cmd.strip && !cmd.colors.length) return fail('Rien à faire : démontage ou blocs à ouvrir');
    const id = s.gym.nextId++;
    s.jobs.push({
      id,
      wallId: wall.id,
      stripLeftMin: Math.round(holds * data.setting.stripMinutesPerHold),
      blocs: [...cmd.colors],
      done: 0,
      setterIds: [...cmd.setterIds],
      rush: cmd.rush,
      style: cmd.style,
      progress: 0,
      createdDay: s.time.day,
    });
    if (cmd.strip && !holds) {
      // Rien à démonter : on passe directement à l'ouverture
      s.jobs[s.jobs.length - 1]!.stripLeftMin = 0;
    }
    wall.closed = true;
    game.bus.emit('wall:updated', { id: wall.id });
    game.bus.emit('staff:changed', {});
    return { ok: true, id };
  },
  updateJob(game: Game, { id, setterIds, rush }: { id: number; setterIds?: number[]; rush?: boolean }): Result {
    const s = game.state;
    const job = s.jobs.find((j) => j.id === id);
    if (!job) return fail('Ouverture introuvable');
    if (setterIds) {
      if (setterIds.some((sid) => !s.staff.employees.some((e) => e.id === sid && e.role === 'ouvreur'))) return fail('Seuls des ouvreurs peuvent être affectés');
      if (setterIds.some((sid) => s.jobs.some((j) => j !== job && j.setterIds.includes(sid)))) return fail('Un ouvreur est déjà sur une autre ouverture');
      job.setterIds = [...setterIds];
    }
    if (rush !== undefined) job.rush = rush;
    game.bus.emit('staff:changed', {});
    return { ok: true };
  },
  cancelJob(game: Game, { id }: { id: number }): Result {
    const s = game.state;
    const job = s.jobs.find((j) => j.id === id);
    if (!job) return fail('Ouverture introuvable');
    s.jobs = s.jobs.filter((j) => j !== job);
    notify(game, 'info', 'Ouverture annulée : le pan reste fermé, rouvre-le quand tu veux.');
    game.bus.emit('staff:changed', {});
    return { ok: true };
  },
};
