import { computeNav, gymStatus, wallMatsRect, type Rect, type Wall } from './building';
import {
  addReview,
  attemptDurationMs,
  attemptFatigue,
  attractiveness,
  baseRate,
  BEHAVIOUR,
  blocSpot,
  chooseBloc,
  dayStats,
  gradeComplaint,
  hourIndex,
  moodOf,
  openBlocs,
  pickProfile,
  PROFILES,
  reviewText,
  rollLevel,
  starsFor,
  successProbability,
  trueGrade,
  type ChoiceContext,
  type Client,
  type Mood,
  type Review,
  type VisitPass,
} from './clients';
import type { Game, System } from './game';
import { changeMoney, moneyFx, weekStats } from './money';
import {
  annualChance,
  CHARGES,
  carnetChance,
  carnetVisitsPerDay,
  demandFactor,
  DIFFICULTIES,
  EconomySystem,
  joinChance,
  MEMBER,
  memberVisitsPerDay,
  minuteShare,
  shoeChance,
  type Member,
} from './economy';
import { furnitureRects, restSeats, zoneLayout, type Seat } from './furniture';
import { annexDemand, ANNEXES, comboAvailable, isAnnex, profileBoost, type AnnexDef, type VisitWhen } from './annexes';
import { boardDef, boardGrade, boardPlacement, pickAngle } from './board';
import type { ProfileId } from './clients';
import { NavGrid, pathLength, type Point } from './nav';
import { freshnessDemand, stalenessMoodLoss, UPKEEP, UpkeepSystem, wearAfterAttempt } from './upkeep';
import { StaffSystem, welcomeBonus } from './staff';
import { ExtensionSystem } from './extension';
import { CareerSystem } from './career';
import { proBonus, ProsSystem } from './pros';
import { AgendaSystem, modifierValue, publicClosed, recordCompAttempt, reservedWalls, type ScheduledVisit } from './agenda';
import { chance, nextFloat, nextInt, nextPoisson } from './rng';
import type { Bloc } from './setting';
import type { GameState } from './state';
import { CLOSE_MINUTE, isOpen } from './time';

export interface AbsenceReport {
  minutes: number;
  visitors: number;
  /** Recettes (entrées, carnets, abonnements, chaussons) et charges courantes pendant l'absence. */
  revenueCents: number;
  expensesCents: number;
  joins: number;
  cancels: number;
  attempts: number;
  sends: number;
  reviews: number;
  starsSum: number;
  complaints: string[];
  quotes: Review[];
}

const MIN = 60_000;

interface Cache {
  canOpen: boolean;
  blocs: Bloc[];
  walls: Map<number, Wall>;
  desk: Point[];
  rest: Point[];
  lockers: Point[];
  /** Meubles : on ne s'arrête jamais dedans. */
  furniture: Rect[];
  /** Places assises sur les bancs des coins repos. */
  seats: Seat[];
  /** Annexes construites et places où les clients les utilisent. */
  annexes: { id: number; def: AnnexDef; spots: Seat[] }[];
  /** Tapis posés : on n'y fait pas de pause (on y marche seulement pour aller grimper). */
  mats: Rect[];
  exit: Point;
}

/**
 * Système « clients » : arrivées, déplacements, choix des blocs, essais, humeur, avis.
 * Joueur présent : chaque client est simulé (agent). Joueur absent : calcul agrégé, rapide (plan 4.9).
 */
export class ClientSystem implements System {
  readonly name = 'clients';
  private nav: NavGrid | null = null;
  private cache: Cache | null = null;

  constructor(game: Game) {
    const dirty = () => {
      this.nav = null;
      this.cache = null;
    };
    for (const ev of ['wall:built', 'wall:updated', 'wall:removed', 'zone:built', 'zone:removed', 'setting:changed', 'scale:changed', 'game:loaded', 'building:changed'] as const)
      game.bus.on(ev, dirty);
  }

  private grid(state: GameState): NavGrid {
    return (this.nav ??= new NavGrid(state));
  }

  private world(state: GameState): Cache {
    if (this.cache) return this.cache;
    const nav = computeNav(state);
    const b = state.building;
    const accueil = state.gym.zones.find((z) => z.type === 'accueil');
    const rest = state.gym.zones.filter((z) => z.type === 'repos').map((z): Point => [z.x + z.w / 2, z.z + z.d / 2]);
    this.cache = {
      canOpen: gymStatus(state).canOpen,
      blocs: openBlocs(state, nav),
      walls: new Map(state.gym.walls.map((w) => [w.id, w])),
      desk: accueil ? zoneLayout(state, accueil).spots.map((p): Point => [p.x, p.z]) : [[b.entrance.x, b.depthM - 1]],
      rest,
      seats: restSeats(state),
      annexes: state.gym.zones.filter((z) => isAnnex(z.type)).map((z) => ({ id: z.id, def: ANNEXES[z.type]!, spots: zoneLayout(state, z).spots })),
      lockers: state.gym.zones.filter((z) => z.type === 'vestiaire').flatMap((z) => zoneLayout(state, z).spots.map((p): Point => [p.x, p.z])),
      furniture: furnitureRects(state),
      mats: state.gym.walls.filter((w) => w.mats).map(wallMatsRect),
      exit: [b.entrance.x, b.depthM - 0.3],
    };
    return this.cache;
  }

  tick(game: Game): void {
    const s = game.state;
    if (game.absent) return this.absentTick(game);
    const now = s.time.tick * MIN;
    const w = this.world(s);
    const open = isOpen(s.time.minute) && w.canOpen;

    if (open) this.arrivals(game, (pass, member, profile) => this.spawn(game, now, pass, member, profile));
    for (const v of this.takeScheduled(s)) if (open) for (let i = 0; i < v.count; i++) this.spawn(game, now, v.pass, null, v.profile, v);

    // Affluence autour des blocs : seuls ceux qui vont grimper comptent (pas le café ni les vestiaires)
    const crowded = s.clients.filter((c) => c.goal.kind === 'bloc').length > 1.3 * Math.max(1, w.blocs.length);
    for (const c of [...s.clients]) {
      if (!open && c.state !== 'leaving') {
        this.leave(game, c, now);
        continue;
      }
      if (crowded) c.mood -= 0.004;
      this.step(game, c, now);
      c.mood = Math.max(0, Math.min(1, c.mood));
      if (c.bubble && c.bubble.untilMs <= now) c.bubble = null;
    }
  }

  /** Sous-pas : seules les transitions dues à l'heure (fin d'essai, d'une marche, d'une pause). */
  subTick(game: Game, offsetMs: number): void {
    const s = game.state;
    if (!s.clients.length) return;
    const now = s.time.tick * MIN + offsetMs;
    for (const c of [...s.clients]) {
      if (c.state !== 'waiting' && c.untilMs > now) continue;
      this.step(game, c, now, false);
      c.mood = Math.max(0, Math.min(1, c.mood));
    }
  }

  // ------------------------------------------------------------ Arrivées et caisse (5.1, 5.2)

  /** Visiteurs prévus par l'agenda (groupes, élèves, compétiteurs), à faire entrer maintenant. */
  private takeScheduled(s: GameState): ScheduledVisit[] {
    const q = s.agenda?.queue ?? [];
    if (!q.length) return q;
    s.agenda.queue = [];
    return q;
  }

  /** Blocs que ce client peut essayer : un élève reste sur le pan de son cours ; le public évite les pans réservés. */
  private candidates(s: GameState, c: { only?: number }, blocs: Bloc[]): Bloc[] {
    if (c.only !== undefined) return blocs.filter((b) => b.wallId === c.only);
    const reserved = reservedWalls(s);
    return reserved.size ? blocs.filter((b) => !reserved.has(b.wallId)) : blocs;
  }

  /**
   * Trois flux d'arrivées : les visiteurs à l'unité (selon les blocs, la réputation et le prix d'entrée),
   * les abonnés (selon leur nombre et leur satisfaction) et les détenteurs de carnet.
   */
  private arrivals(game: Game, visit: (pass: 'walkin' | 'carnet' | 'member', member: Member | null, profile?: ProfileId) => void): void {
    const s = game.state;
    if (publicClosed(s)) return; // compétition : la salle est réservée aux compétiteurs
    const w = this.world(s);
    const f = s.finance;
    const share = minuteShare(s.time.day, s.time.minute);
    const boost = modifierValue(s, 'arrivals') * (1 + proBonus(s, 'arrivals'));
    const walk =
      boost *
      (baseRate(s.time.day, s.time.minute) / 60) *
      attractiveness(w.blocs.length, s.gym.reputation.stars) *
      demandFactor(f.pricing) *
      freshnessDemand(s) *
      annexDemand(s);
    for (let n = nextPoisson(s.rng, walk); n > 0; n--) visit('walkin', null);
    // Annexes qui amènent leur propre public (sportifs du crossfit…)
    for (const a of w.annexes)
      if (a.def.arrivals) for (let n = nextPoisson(s.rng, a.def.arrivals.perDay * share * demandFactor(f.pricing)); n > 0; n--) visit('walkin', null, a.def.arrivals.profile);
    for (let n = nextPoisson(s.rng, carnetVisitsPerDay(f) * share * boost); n > 0 && f.carnetEntries > 0; n--) visit('carnet', null);
    if (f.members.length) {
      const inside = new Set(s.clients.map((c) => c.memberId));
      for (let n = nextPoisson(s.rng, memberVisitsPerDay(f.members) * share); n > 0; n--) {
        const m = f.members[nextInt(s.rng, 0, f.members.length - 1)]!;
        if (!inside.has(m.id)) {
          inside.add(m.id);
          visit('member', m);
        }
      }
    }
  }

  /** Passage en caisse : entrée, carnet ou abonnement ; location de chaussons ; consommables. */
  private admit(game: Game, profile: Client['profile'], pass: VisitPass): number {
    const s = game.state;
    const f = s.finance;
    const st = dayStats(s);
    const h = hourIndex(s.time.minute);
    if (h >= 0 && h < st.visitorsByHour.length) st.visitorsByHour[h] = (st.visitorsByHour[h] ?? 0) + 1;
    st.entries++;
    weekStats(s).visitors++;
    if (s.career) s.career.totals.visitors++;
    if (game.absent && game.absenceReport) game.absenceReport.visitors++;
    let paid = 0;
    if (pass === 'walkin') {
      if (chance(s.rng, carnetChance(profile, f.pricing))) {
        changeMoney(game, f.pricing.carnet10, 'Carnet de 10 entrées', 'carnets');
        f.carnetEntries += 9;
        paid += f.pricing.carnet10;
      } else {
        changeMoney(game, f.pricing.entry, 'Entrée', 'entrees');
        paid += f.pricing.entry;
      }
    } else if (pass === 'carnet') f.carnetEntries = Math.max(0, f.carnetEntries - 1);
    if (pass !== 'group' && pass !== 'comp' && pass !== 'pro' && chance(s.rng, shoeChance(profile, f.pricing))) {
      changeMoney(game, f.pricing.shoes, 'Location de chaussons', 'chaussons');
      paid += f.pricing.shoes;
    }
    changeMoney(game, -CHARGES.cleaningPerVisitorCents, 'Consommables (magnésie, nettoyage)', 'entretien');
    return paid;
  }

  /** En arrivant : une salle qui ne change pas déçoit les habitués ; un accueil aimable fait plaisir. */
  private arrivalMood(game: Game, c: { profile: Client['profile']; mood: number; memberId?: number; bubble?: Client['bubble'] }, now?: number): void {
    const s = game.state;
    const regular = c.memberId !== undefined || c.profile === 'habitue' || c.profile === 'fort';
    const loss = stalenessMoodLoss(s, regular);
    c.mood = Math.max(0, Math.min(1, c.mood - loss + welcomeBonus(s) + modifierValue(s, 'mood') + proBonus(s, 'mood') + DIFFICULTIES[s.finance.difficulty].moodOffset));
    if (now !== undefined && regular && loss >= UPKEEP.age.moodLossPerWeek * UPKEEP.age.complainAfterWeeks && 'bubble' in c)
      c.bubble = { mood: 'bof', text: 'Toujours les mêmes blocs…', untilMs: now + 2 * MIN };
  }

  /** Usure et incidents après un essai ; une prise qui casse fait tomber et fâche le grimpeur. */
  private afterAttempt(game: Game, c: { mood: number; profile: Client['profile'] }, bloc: Bloc, reached: number, agent?: Client, now?: number): void {
    const kind = wearAfterAttempt(game, bloc, reached);
    if (kind !== 'broken') return;
    const s = game.state;
    c.mood = Math.max(0, c.mood - 0.25);
    if (agent && now !== undefined) this.say(agent, 'frustre', 'Une prise a cassé !', now);
    if (chance(s.rng, 0.5)) this.postReview(game, { day: s.time.day, minute: s.time.minute, stars: 2, text: 'Une prise a cassé pendant mon essai', profile: c.profile });
  }

  /** Fin de séance : un abonné met à jour sa satisfaction ; un client content peut s'abonner. */
  private afterVisit(game: Game, c: { profile: Client['profile']; level: number; mood: number; memberId?: number }): number {
    const s = game.state;
    const f = s.finance;
    if (c.memberId !== undefined) {
      const m = f.members.find((x) => x.id === c.memberId);
      if (m) {
        m.sat = 0.75 * m.sat + 0.25 * c.mood;
        m.visits++;
      }
      return 0;
    }
    const combo = c.profile === 'crossfit' && comboAvailable(s);
    if (!chance(s.rng, joinChance(c.profile, c.mood, combo ? { ...f.pricing, monthly: f.pricing.combo * (5500 / 7500) } : f.pricing) * (1 + proBonus(s, 'join')))) return 0;
    const annual = !combo && chance(s.rng, annualChance(f.pricing));
    f.members.push({
      id: s.gym.nextId++,
      profile: c.profile,
      level: c.level,
      plan: combo ? 'combo' : annual ? 'annual' : 'monthly',
      joinedDay: s.time.day,
      nextBillDay: s.time.day + (annual ? MEMBER.yearDays : MEMBER.monthDays),
      sat: c.mood,
      visits: 1,
    });
    const price = combo ? f.pricing.combo : annual ? f.pricing.annual : f.pricing.monthly;
    changeMoney(
      game,
      price,
      combo ? 'Abonnement combo' : annual ? 'Abonnement annuel' : 'Abonnement mensuel',
      'abonnements',
    );
    weekStats(s).joins++;
    if (game.absent && game.absenceReport) game.absenceReport.joins++;
    return price;
  }

  // ------------------------------------------------------------ Annexes (7.2 à 7.4)

  /** Le client paie (consommation, cours…), prend de l'humeur ; la visite est comptée par annexe. */
  private payAnnex(game: Game, c: { mood: number }, def: AnnexDef): number {
    const s = game.state;
    const [lo, hi] = def.visit.spendCents;
    const spend = Math.round(((lo + (hi - lo) * nextFloat(s.rng)) * (1 + proBonus(s, 'annexes'))) / 10) * 10;
    if (spend > 0) {
      changeMoney(game, spend, def.label, 'annexes');
      if (def.visit.costRatio > 0) changeMoney(game, -Math.round(spend * def.visit.costRatio), `${def.label} : achats`, 'annexesFrais');
    }
    c.mood = Math.max(0, Math.min(1, c.mood + def.visit.mood));
    const st = dayStats(s);
    st.annex ??= {};
    const a = (st.annex[def.id] ??= { visits: 0, revenue: 0 });
    a.visits++;
    a.revenue += spend;
    return spend;
  }

  /** Va peut-être dans une annexe (une fois par séance chacune). Renvoie vrai s'il y va. */
  private tryAnnex(game: Game, c: Client, now: number, when: VisitWhen, then: 'climb' | 'exit'): boolean {
    const s = game.state;
    const w = this.world(s);
    for (const a of w.annexes) {
      const v = a.def.visit;
      if (v.when !== when || c.annexes?.includes(a.def.id)) continue;
      const p = a.def.id === 'kids' ? (c.kid ? 0.95 : v.chance[c.profile] ?? 0) : c.kid ? 0 : v.chance[c.profile] ?? 0;
      if (!chance(s.rng, p)) continue;
      if (a.def.maxPeople && s.clients.filter((o) => o.goal.kind === 'annex' && o.goal.zoneId === a.id).length >= a.def.maxPeople) continue;
      const taken = (p: Seat) => s.clients.some((o) => o !== c && o.goal.kind === 'annex' && o.seat && o.seat.x === p.x && o.seat.z === p.z);
      const free = a.spots.filter((p) => !taken(p));
      c.annexes = [...(c.annexes ?? []), a.def.id];
      if (!free.length) continue; // plein : tant pis
      // Board : on passe d'abord au boîtier (première place) s'il est libre
      const spot = boardDef(a.def.id) && free.includes(a.spots[0]!) ? a.spots[0]! : free[nextInt(s.rng, 0, free.length - 1)]!;
      c.goal = { kind: 'annex', zoneId: a.id, type: a.def.id, then };
      delete c.boardUntil;
      c.seat = { ...spot };
      c.pose = v.pose;
      this.walkTo(game, c, [spot.x, spot.z], now);
      return true;
    }
    return false;
  }

  /** Absence : les mêmes visites d'annexes, sans déplacement. */
  private quickAnnexes(game: Game, c: { profile: ProfileId; mood: number }, when: VisitWhen): void {
    const s = game.state;
    for (const a of this.world(s).annexes)
      if (a.def.visit.when === when && chance(s.rng, a.def.visit.chance[c.profile] ?? 0)) this.payAnnex(game, c, a.def);
  }

  // ------------------------------------------------------------ Board LED

  /** Au boîtier : il règle l'angle selon son niveau et tire un bloc au hasard. */
  private boardArrive(game: Game, c: Client, now: number): void {
    const s = game.state;
    const goal = c.goal as { zoneId: number };
    const zone = s.gym.zones.find((z) => z.id === goal.zoneId);
    const def = zone && boardDef(zone.type);
    if (!zone || !def) return;
    c.boardUntil = c.untilMs;
    const spots = this.world(s).annexes.find((a) => a.id === zone.id)?.spots ?? [];
    const atConsole = spots[0] && c.seat && c.seat.x === spots[0].x && c.seat.z === spots[0].z;
    if (atConsole) {
      const climbing = s.clients.some((o) => o.attempt?.board === zone.id);
      if (!climbing) zone.board = { angle: pickAngle(def, c.level, nextFloat(s.rng)), problem: nextInt(s.rng, 1, 1e6) };
      // Face au boîtier, dos à la board
      const at = boardPlacement(s, zone);
      if (at && c.seat) c.seat.facing = at.facing;
    }
    c.untilMs = now + 40_000;
  }

  /** Entre deux essais : à lui de grimper si la board est libre, sinon il attend sur les tapis. */
  private boardNext(game: Game, c: Client, now: number): void {
    const s = game.state;
    const goal = c.goal as { zoneId: number };
    const zone = s.gym.zones.find((z) => z.id === goal.zoneId);
    if (!zone?.board) {
      c.boardUntil = now;
      return this.decide(game, c, now);
    }
    if (s.clients.some((o) => o !== c && o.attempt?.board === zone.id)) {
      c.untilMs = now + 30_000;
      return;
    }
    if (chance(s.rng, 0.4)) zone.board.problem = nextInt(s.rng, 1, 1e6); // un autre bloc au hasard
    const grade = boardGrade(zone.board.angle, zone.board.problem);
    const success = chance(s.rng, successProbability(c.level, c.fatigue, grade));
    const reached = success ? 1 : 0.2 + 0.75 * nextFloat(s.rng);
    const duration = attemptDurationMs(7) * reached;
    c.attempt = { blocId: -1, board: zone.id, success, reached, startMs: now, endMs: now + duration };
    c.state = 'climbing';
    c.untilMs = now + duration;
  }

  /** Après un essai sur la board : repos debout sur les tapis, puis on recommence. */
  private boardEnd(game: Game, c: Client, now: number): void {
    const s = game.state;
    const a = c.attempt!;
    c.attempt = null;
    const zone = s.gym.zones.find((z) => z.id === a.board);
    const grade = zone?.board ? boardGrade(zone.board.angle, zone.board.problem) : 6;
    c.fatigue += attemptFatigue(c.level, grade, c.stamina) * 0.8;
    c.mood = Math.max(0, Math.min(1, c.mood + (a.success ? 0.03 : -0.01)));
    if (a.success) this.say(c, 'content', 'Bloc de board enchaîné !', now);
    const spots = (this.world(s).annexes.find((x) => x.id === a.board)?.spots ?? []).slice(1);
    const spot = spots.length ? spots[nextInt(s.rng, 0, spots.length - 1)]! : null;
    if (spot) {
      c.seat = { ...spot };
      c.x = spot.x;
      c.z = spot.z;
      c.path = [];
    }
    c.state = 'resting';
    c.pose = 'stand';
    c.untilMs = now + nextInt(s.rng, 40, 90) * 1000;
    if (c.fatigue > BEHAVIOUR.leaveFatigue * 0.9) c.boardUntil = now; // épuisé : il arrête
  }

  // ------------------------------------------------------------ Agents

  private spawn(game: Game, now: number, pass: VisitPass = 'walkin', member: Member | null = null, forced?: ProfileId, plan?: ScheduledVisit): void {
    const s = game.state;
    const w = this.world(s);
    // Enfants : les groupes et cours enfants, et quelques familles quand il y a un espace kids
    const kid = plan ? !!plan.kid : pass === 'walkin' && !forced && this.world(s).annexes.some((a) => a.def.id === 'kids') && chance(s.rng, kidShare(s.time.day, s.time.minute));
    const profile = kid && !plan ? 'decouverte' : member?.profile ?? forced ?? pickProfile(s.rng, (p) => profileBoost(s, p));
    const p = PROFILES[profile];
    const session = nextInt(s.rng, p.sessionMin[0], p.sessionMin[1]);
    const c: Client = {
      id: s.gym.nextId++,
      profile,
      pass,
      ...(member ? { memberId: member.id } : {}),
      level: plan?.level ?? member?.level ?? (kid ? Math.min(2, rollLevel(s.rng, profile)) : rollLevel(s.rng, profile)),
      stamina: p.stamina * (0.85 + 0.3 * nextFloat(s.rng)),
      mood: 0.65 + 0.1 * nextFloat(s.rng),
      fatigue: 0,
      arrivedTick: s.time.tick,
      leaveTick: plan ? plan.leaveTick : s.time.tick + session,
      ...(plan?.wallId !== undefined ? { only: plan.wallId } : {}),
      ...(plan?.comp ? { comp: { ...plan.comp } } : {}),
      ...(plan?.pro ? { pro: plan.pro } : {}),
      ...(kid ? { kid: true } : {}),
      state: 'arriving',
      x: w.exit[0],
      z: w.exit[1],
      path: [],
      moveStartMs: now,
      untilMs: now,
      goal: { kind: 'desk' },
      attempt: null,
      sends: [],
      tries: {},
      complaints: [],
      bubble: null,
      look: Math.floor(nextFloat(s.rng) * 1e6),
    };
    this.walkTo(game, c, this.floorPoint(game, w.desk[nextInt(s.rng, 0, w.desk.length - 1)]!), now, 'arriving');
    this.arrivalMood(game, c, now);
    s.clients.push(c);
    const paid = this.admit(game, profile, pass);
    if (paid) c.paid = paid;
  }

  private walkTo(game: Game, c: Client, to: Point, now: number, state: Client['state'] = 'walking'): void {
    const from: Point = [c.x, c.z];
    const path = this.grid(game.state).path(from, to) ?? [to];
    c.path = path;
    c.moveStartMs = now;
    c.untilMs = now + Math.max(1000, (pathLength(from, path) / BEHAVIOUR.walkSpeed) * 1000);
    c.state = state;
  }

  private arrive(c: Client): void {
    const last = c.path[c.path.length - 1];
    if (last) [c.x, c.z] = last;
    c.path = [];
  }

  private say(c: Client, mood: Mood, text: string, now: number): void {
    c.bubble = { mood, text, untilMs: now + 2 * MIN };
  }

  /** perMinute : effets « par minute » (attente qui agace, récupération en pause), seulement au tick. */
  private step(game: Game, c: Client, now: number, perMinute = true): void {
    const s = game.state;
    switch (c.state) {
      case 'arriving':
      case 'walking':
      case 'leaving':
        if (now < c.untilMs) return;
        this.arrive(c);
        if (c.state === 'leaving') return this.finish(game, c);
        if (c.goal.kind !== 'rest' && c.goal.kind !== 'annex') {
          delete c.pose;
          delete c.seat;
        }
        if (c.goal.kind === 'desk') {
          c.state = 'checkin';
          c.untilMs = now + MIN;
          if (c.paid) moneyFx(game, c.paid, { x: c.x, z: c.z });
          delete c.paid;
        } else if (c.goal.kind === 'bloc') {
          if (c.goal.ready) this.tryBloc(game, c, now);
          else this.approach(game, c, now);
        } else if (c.goal.kind === 'locker') {
          c.state = 'resting';
          c.pose = 'stand';
          c.untilMs = now + nextInt(s.rng, 2, 4) * MIN;
        } else if (c.goal.kind === 'annex') {
          const def = ANNEXES[c.goal.type];
          c.state = 'resting';
          if (def) {
            moneyFx(game, this.payAnnex(game, c, def), { x: c.x, z: c.z });
            c.pose = def.visit.pose;
            c.untilMs = now + nextInt(s.rng, def.visit.minutes[0], def.visit.minutes[1]) * MIN;
            if (boardDef(def.id)) this.boardArrive(game, c, now);
          } else c.untilMs = now + MIN;
        } else {
          c.state = 'resting';
          c.untilMs = now + (c.pose === 'stand' ? nextInt(s.rng, 1, 2) : nextInt(s.rng, 3, 6)) * MIN;
        }
        return;
      case 'checkin':
        if (now < c.untilMs) return;
        // Un passage aux vestiaires pour se changer, souvent.
        if (this.world(s).lockers.length && chance(s.rng, 0.7)) return this.toLocker(game, c, now, 'climb');
        return this.decide(game, c, now);
      case 'waiting':
        if (perMinute) c.mood -= 0.01;
        if (now >= c.untilMs) return this.decide(game, c, now);
        if (c.goal.kind === 'bloc') this.approach(game, c, now, true);
        return;
      case 'climbing':
        if (now >= c.untilMs) this.endAttempt(game, c, now);
        return;
      case 'resting':
        if (perMinute) c.fatigue = Math.max(0, c.fatigue - 0.04);
        if (now < c.untilMs) return;
        if (c.goal.kind === 'locker' && c.goal.then === 'exit') return this.leave(game, c, now, false);
        if (c.goal.kind === 'annex' && c.boardUntil !== undefined && now < c.boardUntil) return this.boardNext(game, c, now);
        if (c.goal.kind === 'annex' && c.goal.then === 'exit') return this.leave(game, c, now);
        return this.decide(game, c, now);
    }
  }

  private context(game: Game): ChoiceContext {
    const s = game.state;
    const busy = new Map<number, number>();
    for (const o of s.clients)
      if (o.goal.kind === 'bloc' && (o.state === 'walking' || o.state === 'waiting' || o.state === 'climbing'))
        busy.set(o.goal.blocId, (busy.get(o.goal.blocId) ?? 0) + 1);
    return { scale: s.gym.gradeScale, day: s.time.day, walls: this.world(s).walls, busy };
  }

  private decide(game: Game, c: Client, now: number): void {
    const s = game.state;
    const w = this.world(s);
    if (c.pro) {
      // Un pro reste toute la journée : il récupère entre deux blocs et ne part qu'à la fermeture
      c.fatigue = Math.min(c.fatigue, 0.45);
      c.mood = Math.max(c.mood, 0.7);
    }
    if (s.time.minute >= CLOSE_MINUTE - 5 || s.time.tick >= c.leaveTick || c.fatigue > BEHAVIOUR.leaveFatigue || c.mood < BEHAVIOUR.leaveMood)
      return this.leave(game, c, now);
    if (!c.annexChecked) {
      c.annexChecked = true;
      if (this.tryAnnex(game, c, now, 'arrivee', 'climb')) return;
    }
    if (c.fatigue > 0.5 && chance(s.rng, 0.5)) return this.rest(game, c, now);
    const attempts = Object.values(c.tries).reduce((a, b) => a + b, 0);
    const options = this.candidates(s, c, w.blocs);
    // Un pro trouve toujours de quoi s'entraîner : à défaut de bloc à son niveau, il enchaîne les plus durs
    const bloc = chooseBloc(s.rng, c, options, this.context(game), attempts < 2) ?? (c.pro ? hardest(options, s.rng) : null);
    if (!bloc) {
      c.mood -= 0.15;
      this.say(c, 'frustre', 'Pas de bloc à mon niveau', now);
      return c.mood < BEHAVIOUR.leaveMood ? this.leave(game, c, now) : this.rest(game, c, now);
    }
    const spot = blocSpot(s, bloc);
    if (!spot) return this.rest(game, c, now);
    c.goal = { kind: 'bloc', blocId: bloc.id };
    // On regarde le bloc depuis le sol, au bord des tapis, avant d'y monter.
    this.walkTo(game, c, this.watchPoint(game, spot), now);
  }

  /** Point au sol, juste au-delà des tapis, face au bloc (un peu décalé pour ne pas se marcher dessus). */
  private watchPoint(game: Game, spot: { at: Point; along: Point; out: Point }): Point {
    const s = game.state;
    const side = (nextFloat(s.rng) - 0.5) * 2.4;
    const back = 1.6 + nextFloat(s.rng) * 0.7;
    return this.floorPoint(game, [spot.at[0] + spot.along[0] * side + spot.out[0] * back, spot.at[1] + spot.along[1] * side + spot.out[1] * back]);
  }

  /** Case libre la plus proche hors des tapis (les pauses se font par terre, jamais sur les tapis). */
  private floorPoint(game: Game, p: Point): Point {
    const s = game.state;
    const grid = this.grid(s);
    const { mats, furniture } = this.world(s);
    const inRects = (rs: Rect[], q: Point, m: number) => rs.some((r) => q[0] > r.minX - m && q[0] < r.maxX + m && q[1] > r.minZ - m && q[1] < r.maxZ + m);
    const onMats = (q: Point) => inRects(mats, q, 0.25) || inRects(furniture, q, 0.3);
    const inside = (q: Point) => q[0] > 0.3 && q[1] > 0.3 && q[0] < s.building.widthM - 0.3 && q[1] < s.building.depthM - 0.3;
    for (let r = 0; r <= 10; r += 0.5)
      for (let k = 0, n = r ? Math.max(12, Math.round(r * 8)) : 1; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        const q: Point = [p[0] + Math.cos(a) * r, p[1] + Math.sin(a) * r];
        if (inside(q) && !onMats(q) && grid.isFree(grid.cellOf(q[0], q[1]))) return q;
      }
    return grid.center(grid.nearestFree(p[0], p[1]));
  }

  /** Au bord des tapis : monte essayer le bloc s'il est libre, sinon attend debout par terre. */
  private approach(game: Game, c: Client, now: number, alreadyWaiting = false): void {
    const s = game.state;
    const goal = c.goal;
    if (goal.kind !== 'bloc') return this.decide(game, c, now);
    const bloc = this.world(s).blocs.find((b) => b.id === goal.blocId);
    const spot = bloc && blocSpot(s, bloc);
    if (!bloc || !spot) return this.decide(game, c, now);
    const taken = s.clients.some(
      (o) => o !== c && (o.attempt?.blocId === bloc.id || (o.goal.kind === 'bloc' && o.goal.blocId === bloc.id && o.goal.ready === true)),
    );
    if (taken) {
      if (!alreadyWaiting) {
        c.state = 'waiting';
        c.untilMs = now + 5 * MIN;
      }
      return;
    }
    goal.ready = true;
    const side = (nextFloat(s.rng) - 0.5) * 0.6;
    this.walkTo(game, c, [spot.at[0] + spot.along[0] * side, spot.at[1] + spot.along[1] * side], now);
  }

  /** Pause : coin repos, par terre près des blocs (assis ou debout), ou un petit tour dans la salle. */
  private rest(game: Game, c: Client, now: number, near?: { at: Point; along: Point; out: Point }): void {
    const s = game.state;
    const w = this.world(s);
    if (this.tryAnnex(game, c, now, 'pause', 'climb')) return;
    c.goal = { kind: 'rest' };
    delete c.seat;
    const r = nextFloat(s.rng);
    let to: Point;
    if (w.rest.length && (!near || r < 0.3)) {
      // Une place libre sur un banc ; sinon debout à côté du coin repos.
      const taken = (q: Seat) => s.clients.some((o) => o !== c && o.goal.kind === 'rest' && o.seat && o.seat.x === q.x && o.seat.z === q.z);
      const free = w.seats.filter((q) => !taken(q));
      const seat = free.length ? free[nextInt(s.rng, 0, free.length - 1)]! : null;
      if (seat) {
        c.seat = { ...seat };
        c.pose = 'bench';
        to = [seat.x, seat.z];
      } else {
        const base = w.rest[nextInt(s.rng, 0, w.rest.length - 1)]!;
        to = this.floorPoint(game, [base[0] + (nextFloat(s.rng) - 0.5) * 2, base[1] + (nextFloat(s.rng) - 0.5) * 2]);
        c.pose = 'stand';
      }
    } else if (near && r < 0.8) {
      to = this.watchPoint(game, near);
      c.pose = 'stand'; // jamais assis par terre : debout, ou sur les bancs des coins repos
    } else {
      // Petit tour : un point libre au hasard dans la salle.
      const b = s.building;
      to = this.floorPoint(game, [0.5 + nextFloat(s.rng) * (b.widthM - 1), 0.5 + nextFloat(s.rng) * (b.depthM - 1)]);
      c.pose = 'stand';
    }
    this.walkTo(game, c, to, now);
  }

  private toLocker(game: Game, c: Client, now: number, then: 'climb' | 'exit'): void {
    const s = game.state;
    const lockers = this.world(s).lockers;
    const base = lockers[nextInt(s.rng, 0, lockers.length - 1)]!;
    c.goal = { kind: 'locker', then };
    this.walkTo(game, c, this.floorPoint(game, [base[0] + (nextFloat(s.rng) - 0.5) * 0.3, base[1] + (nextFloat(s.rng) - 0.5) * 0.3]), now);
  }

  /** Départ : parfois par les vestiaires (si la salle est encore ouverte), puis la sortie. */
  private leave(game: Game, c: Client, now: number, viaLocker = true): void {
    const s = game.state;
    c.attempt = null;
    if (viaLocker && isOpen(s.time.minute) && s.time.minute < CLOSE_MINUTE - 30 && this.tryAnnex(game, c, now, 'fin', 'exit')) return;
    if (viaLocker && isOpen(s.time.minute) && s.time.minute < CLOSE_MINUTE - 10 && this.world(s).lockers.length && chance(s.rng, 0.5))
      return this.toLocker(game, c, now, 'exit');
    c.goal = { kind: 'exit' };
    this.walkTo(game, c, this.world(s).exit, now, 'leaving');
  }

  private tryBloc(game: Game, c: Client, now: number): void {
    const s = game.state;
    const bloc = c.goal.kind === 'bloc' ? this.world(s).blocs.find((b) => b.id === (c.goal as { blocId: number }).blocId) : undefined;
    if (!bloc) return this.decide(game, c, now);
    const spot = blocSpot(s, bloc);
    const taken = s.clients.some((o) => o !== c && o.state === 'climbing' && o.attempt?.blocId === bloc.id);
    if (taken || !spot) {
      // Quelqu'un est passé avant : on redescend des tapis pour attendre.
      c.goal = { kind: 'bloc', blocId: bloc.id };
      return spot ? this.walkTo(game, c, this.watchPoint(game, spot), now) : this.decide(game, c, now);
    }
    const grade = trueGrade(bloc);
    const success = chance(s.rng, successProbability(c.level, c.fatigue, grade));
    const reached = success ? 1 : 0.15 + 0.8 * nextFloat(s.rng);
    const duration = attemptDurationMs(spot?.handMoves ?? 4) * reached;
    c.attempt = { blocId: bloc.id, success, reached, startMs: now, endMs: now + duration };
    c.state = 'climbing';
    c.untilMs = now + duration;
  }

  private endAttempt(game: Game, c: Client, now: number): void {
    const s = game.state;
    const a = c.attempt;
    if (a?.board !== undefined) return this.boardEnd(game, c, now);
    const bloc = a ? s.gym.blocs.find((b) => b.id === a.blocId) : undefined;
    c.attempt = null;
    if (!a || !bloc) return this.decide(game, c, now);
    const st = dayStats(s);
    st.attempts++;
    c.tries[bloc.id] = (c.tries[bloc.id] ?? 0) + 1;
    const grade = trueGrade(bloc);
    c.fatigue += attemptFatigue(c.level, grade, c.stamina);
    if (c.comp) recordCompAttempt(s, c.comp, bloc.id, grade, a.success);
    game.bus.emit('climb:end', { success: a.success, x: c.x, z: c.z });
    this.afterAttempt(game, c, bloc, a.reached, c, now);
    if (a.success) {
      st.sends++;
      if (!c.sends.includes(bloc.id)) c.sends.push(bloc.id);
      c.mood += grade >= c.level - 1 ? 0.1 : 0.05;
      this.say(c, 'content', 'Enchaîné !', now);
    } else {
      c.mood -= 0.025;
    }
    // Ressenti de la cotation : une seule fois par bloc
    if ((c.tries[bloc.id] ?? 0) === 1) {
      const complaint = gradeComplaint(s.rng, s.gym.gradeScale, bloc, c.level);
      if (complaint) {
        c.complaints.push(complaint);
        c.mood -= 0.05;
        st.complaints++;
        this.say(c, 'frustre', complaint, now);
        if (chance(s.rng, 0.5)) this.postReview(game, { day: s.time.day, minute: s.time.minute, stars: 2, text: complaint, profile: c.profile });
      }
    }
    // On ne reste pas sur les tapis : pause par terre, au coin repos, ou on va voir un autre bloc.
    const spot = blocSpot(s, bloc);
    if (chance(s.rng, 0.35)) return this.decide(game, c, now);
    this.rest(game, c, now, spot ?? undefined);
  }

  private finish(game: Game, c: Client): void {
    const s = game.state;
    if (chance(s.rng, BEHAVIOUR.reviewChance)) {
      const noBloc = c.sends.length === 0 && Object.keys(c.tries).length === 0;
      this.postReview(game, { day: s.time.day, minute: s.time.minute, stars: starsFor(c.mood), text: reviewText(s.rng, c, noBloc), profile: c.profile });
    }
    const sub = this.afterVisit(game, c);
    if (sub) moneyFx(game, sub, { x: c.x, z: c.z });
    s.clients = s.clients.filter((x) => x !== c);
  }

  private postReview(game: Game, r: Review): void {
    const s = game.state;
    addReview(s.gym.reputation, r);
    const st = dayStats(s);
    st.reviews++;
    st.starsSum += r.stars;
    const rep = game.absenceReport;
    if (game.absent && rep) {
      rep.reviews++;
      rep.starsSum += r.stars;
      if (r.stars <= 2 && rep.complaints.length < 5 && !rep.complaints.includes(r.text)) rep.complaints.push(r.text);
      if (r.stars >= 4 && rep.quotes.length < 3) rep.quotes.push(r);
    }
  }

  // ------------------------------------------------------------ Absence : calcul agrégé

  private absentTick(game: Game): void {
    const s = game.state;
    // Les clients présents au départ finissent leur séance d'un coup.
    for (const c of [...s.clients]) this.finish(game, c);
    const w = this.world(s);
    if (!isOpen(s.time.minute) || !w.canOpen) {
      this.takeScheduled(s);
      return;
    }
    this.arrivals(game, (pass, member, profile) => this.quickVisit(game, pass, member, profile));
    for (const v of this.takeScheduled(s)) for (let i = 0; i < v.count; i++) this.quickVisit(game, v.pass, null, v.profile, v);
  }

  /** Une visite entière résumée : mêmes règles que les agents, sans déplacements ni files d'attente. */
  private quickVisit(game: Game, pass: VisitPass, member: Member | null, forced?: ProfileId, plan?: ScheduledVisit): void {
    const s = game.state;
    const w = this.world(s);
    const rep = game.absenceReport;
    const profile = member?.profile ?? forced ?? pickProfile(s.rng, (p) => profileBoost(s, p));
    const p = PROFILES[profile];
    const c = {
      profile,
      ...(member ? { memberId: member.id } : {}),
      level: plan?.level ?? member?.level ?? rollLevel(s.rng, profile),
      stamina: p.stamina * (0.85 + 0.3 * nextFloat(s.rng)),
      mood: 0.65 + 0.1 * nextFloat(s.rng),
      fatigue: 0,
      ...(plan?.wallId !== undefined ? { only: plan.wallId } : {}),
      sends: [] as number[],
      tries: {} as Record<string, number>,
      complaints: [] as string[],
    };
    this.admit(game, profile, pass);
    this.arrivalMood(game, c);
    this.quickAnnexes(game, c, 'arrivee');
    const st = dayStats(s);
    const ctx: ChoiceContext = { scale: s.gym.gradeScale, day: s.time.day, walls: w.walls, busy: new Map() };
    const minutes = plan ? plan.leaveTick - s.time.tick : nextInt(s.rng, p.sessionMin[0], p.sessionMin[1]);
    const cycles = Math.round(minutes / 6.5);
    const blocs = this.candidates(s, c, w.blocs);
    let noBloc = false;
    for (let i = 0; i < cycles; i++) {
      const bloc = chooseBloc(s.rng, c, blocs, ctx, i < 2);
      if (!bloc) {
        c.mood -= 0.15;
        noBloc = true;
        if (c.mood < BEHAVIOUR.leaveMood) break;
        continue;
      }
      const grade = trueGrade(bloc);
      const success = chance(s.rng, successProbability(c.level, c.fatigue, grade));
      st.attempts++;
      if (rep) rep.attempts++;
      c.tries[bloc.id] = (c.tries[bloc.id] ?? 0) + 1;
      c.fatigue += attemptFatigue(c.level, grade, c.stamina);
      if (plan?.comp) recordCompAttempt(s, plan.comp, bloc.id, grade, success);
      this.afterAttempt(game, c, bloc, success ? 1 : 0.15 + 0.8 * nextFloat(s.rng));
      if (success) {
        st.sends++;
        if (rep) rep.sends++;
        if (!c.sends.includes(bloc.id)) c.sends.push(bloc.id);
        c.mood += grade >= c.level - 1 ? 0.1 : 0.05;
      } else c.mood -= 0.025;
      if (c.tries[bloc.id] === 1) {
        const complaint = gradeComplaint(s.rng, s.gym.gradeScale, bloc, c.level);
        if (complaint) {
          c.complaints.push(complaint);
          c.mood -= 0.05;
          st.complaints++;
          if (chance(s.rng, 0.5)) this.postReview(game, { day: s.time.day, minute: s.time.minute, stars: 2, text: complaint, profile });
        }
      }
      c.fatigue = Math.max(0, c.fatigue - 0.1); // pause entre deux essais
      c.mood = Math.max(0, Math.min(1, c.mood));
      if (c.fatigue > BEHAVIOUR.leaveFatigue || c.mood < BEHAVIOUR.leaveMood) break;
    }
    this.quickAnnexes(game, c, 'pause');
    this.quickAnnexes(game, c, 'fin');
    if (chance(s.rng, BEHAVIOUR.reviewChance))
      this.postReview(game, { day: s.time.day, minute: s.time.minute, stars: starsFor(c.mood), text: reviewText(s.rng, c, noBloc && !c.sends.length), profile });
    this.afterVisit(game, c);
  }
}

/** Part d'enfants parmi les visiteurs à l'unité (familles) : un peu plus le mercredi et le week-end après-midi. */
function kidShare(day: number, minute: number): number {
  const dow = day % 7;
  return (dow === 2 || dow >= 5) && minute >= 13 * 60 && minute < 19 * 60 ? 0.12 : 0.04;
}

function hardest(blocs: Bloc[], r: GameState['rng']): Bloc | null {
  const top = [...blocs].sort((a, b) => trueGrade(b) - trueGrade(a)).slice(0, 4);
  return top.length ? top[nextInt(r, 0, top.length - 1)]! : null;
}

/** Branche tous les systèmes de simulation sur une partie. */
export function installSystems(game: Game): Game {
  game.addSystem(new EconomySystem());
  game.addSystem(new UpkeepSystem());
  game.addSystem(new StaffSystem());
  game.addSystem(new ExtensionSystem());
  game.addSystem(new CareerSystem());
  game.addSystem(new ProsSystem());
  game.addSystem(new AgendaSystem());
  game.addSystem(new ClientSystem(game));
  return game;
}

export { moodOf };
