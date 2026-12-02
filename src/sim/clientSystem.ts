import { computeNav, gymStatus, type Wall } from './building';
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
  ENTRY_CENTS,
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
} from './clients';
import type { Game, System } from './game';
import { changeMoney } from './money';
import { NavGrid, pathLength, type Point } from './nav';
import { chance, nextFloat, nextInt, nextPoisson } from './rng';
import type { Bloc } from './setting';
import type { GameState } from './state';
import { CLOSE_MINUTE, isOpen } from './time';

export interface AbsenceReport {
  minutes: number;
  visitors: number;
  revenueCents: number;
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
  desk: Point;
  rest: Point[];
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
    for (const ev of ['wall:built', 'wall:updated', 'wall:removed', 'zone:built', 'zone:removed', 'setting:changed', 'scale:changed', 'game:loaded'] as const)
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
      desk: accueil ? [accueil.x + accueil.w / 2, Math.min(b.depthM - 0.3, accueil.z + accueil.d + 0.4)] : [b.entrance.x, b.depthM - 1],
      rest,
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

    if (open) {
      const lambda = (baseRate(s.time.day, s.time.minute) / 60) * attractiveness(w.blocs.length, s.gym.reputation.stars);
      for (let n = nextPoisson(s.rng, lambda); n > 0; n--) this.spawn(game, now);
    }

    const crowded = s.clients.length > 1.3 * Math.max(1, w.blocs.length);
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

  // ------------------------------------------------------------ Agents

  private spawn(game: Game, now: number): void {
    const s = game.state;
    const w = this.world(s);
    const profile = pickProfile(s.rng);
    const p = PROFILES[profile];
    const session = nextInt(s.rng, p.sessionMin[0], p.sessionMin[1]);
    const c: Client = {
      id: s.gym.nextId++,
      profile,
      level: rollLevel(s.rng, profile),
      stamina: p.stamina * (0.85 + 0.3 * nextFloat(s.rng)),
      mood: 0.65 + 0.1 * nextFloat(s.rng),
      fatigue: 0,
      arrivedTick: s.time.tick,
      leaveTick: s.time.tick + session,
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
    this.walkTo(game, c, w.desk, now, 'arriving');
    s.clients.push(c);
    this.recordEntry(game);
  }

  private recordEntry(game: Game): void {
    const st = dayStats(game.state);
    const h = hourIndex(game.state.time.minute);
    if (h >= 0 && h < st.visitorsByHour.length) st.visitorsByHour[h] = (st.visitorsByHour[h] ?? 0) + 1;
    st.entries++;
    st.revenueCents += ENTRY_CENTS;
    changeMoney(game, ENTRY_CENTS, 'Entrées');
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

  private step(game: Game, c: Client, now: number): void {
    const s = game.state;
    switch (c.state) {
      case 'arriving':
      case 'walking':
      case 'leaving':
        if (now < c.untilMs) return;
        this.arrive(c);
        if (c.state === 'leaving') return this.finish(game, c);
        if (c.goal.kind === 'desk') {
          c.state = 'checkin';
          c.untilMs = now + MIN;
        } else if (c.goal.kind === 'bloc') this.tryBloc(game, c, now);
        else {
          c.state = 'resting';
          c.untilMs = now + nextInt(s.rng, 3, 6) * MIN;
        }
        return;
      case 'checkin':
        if (now >= c.untilMs) this.decide(game, c, now);
        return;
      case 'waiting':
        c.mood -= 0.01;
        if (now >= c.untilMs) return this.decide(game, c, now);
        if (c.goal.kind === 'bloc') this.tryBloc(game, c, now, true);
        return;
      case 'climbing':
        if (now >= c.untilMs) this.endAttempt(game, c, now);
        return;
      case 'resting':
        c.fatigue = Math.max(0, c.fatigue - 0.04);
        if (now >= c.untilMs) this.decide(game, c, now);
        return;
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
    if (s.time.minute >= CLOSE_MINUTE - 5 || s.time.tick >= c.leaveTick || c.fatigue > BEHAVIOUR.leaveFatigue || c.mood < BEHAVIOUR.leaveMood)
      return this.leave(game, c, now);
    if (c.fatigue > 0.5 && chance(s.rng, 0.5)) return this.rest(game, c, now);
    const attempts = Object.values(c.tries).reduce((a, b) => a + b, 0);
    const bloc = chooseBloc(s.rng, c, w.blocs, this.context(game), attempts < 2);
    if (!bloc) {
      c.mood -= 0.15;
      this.say(c, 'frustre', 'Pas de bloc à mon niveau', now);
      return c.mood < BEHAVIOUR.leaveMood ? this.leave(game, c, now) : this.rest(game, c, now);
    }
    const spot = blocSpot(s, bloc);
    if (!spot) return this.rest(game, c, now);
    c.goal = { kind: 'bloc', blocId: bloc.id };
    // Chacun se place un peu à côté, le long du pan, pour ne pas se marcher dessus.
    const side = (nextFloat(s.rng) - 0.5) * 2.2;
    const back = nextFloat(s.rng) * 0.8;
    this.walkTo(game, c, [spot.at[0] + spot.along[0] * side + spot.out[0] * back, spot.at[1] + spot.along[1] * side + spot.out[1] * back], now);
  }

  private rest(game: Game, c: Client, now: number): void {
    const s = game.state;
    const w = this.world(s);
    c.goal = { kind: 'rest' };
    const base = w.rest.length ? w.rest[nextInt(s.rng, 0, w.rest.length - 1)] : null;
    const to: Point = base ? [base[0] + (nextFloat(s.rng) - 0.5) * 1.5, base[1] + (nextFloat(s.rng) - 0.5) * 1] : [c.x + (nextFloat(s.rng) - 0.5), c.z + 0.8];
    this.walkTo(game, c, to, now);
  }

  private leave(game: Game, c: Client, now: number): void {
    c.goal = { kind: 'exit' };
    c.attempt = null;
    this.walkTo(game, c, this.world(game.state).exit, now, 'leaving');
  }

  private tryBloc(game: Game, c: Client, now: number, alreadyWaiting = false): void {
    const s = game.state;
    const bloc = c.goal.kind === 'bloc' ? this.world(s).blocs.find((b) => b.id === (c.goal as { blocId: number }).blocId) : undefined;
    if (!bloc) return this.decide(game, c, now);
    const taken = s.clients.some((o) => o !== c && o.state === 'climbing' && o.attempt?.blocId === bloc.id);
    if (taken) {
      if (!alreadyWaiting) {
        c.state = 'waiting';
        c.untilMs = now + 5 * MIN;
      }
      return;
    }
    const spot = blocSpot(s, bloc);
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
    const bloc = a ? s.gym.blocs.find((b) => b.id === a.blocId) : undefined;
    c.attempt = null;
    if (!a || !bloc) return this.decide(game, c, now);
    const st = dayStats(s);
    st.attempts++;
    c.tries[bloc.id] = (c.tries[bloc.id] ?? 0) + 1;
    const grade = trueGrade(bloc);
    c.fatigue += attemptFatigue(c.level, grade, c.stamina);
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
    c.state = 'resting';
    c.untilMs = now + nextInt(s.rng, 1, 3) * MIN;
  }

  private finish(game: Game, c: Client): void {
    const s = game.state;
    if (chance(s.rng, BEHAVIOUR.reviewChance)) {
      const noBloc = c.sends.length === 0 && Object.keys(c.tries).length === 0;
      this.postReview(game, { day: s.time.day, minute: s.time.minute, stars: starsFor(c.mood), text: reviewText(s.rng, c, noBloc), profile: c.profile });
    }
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
    if (!isOpen(s.time.minute) || !w.canOpen) return;
    const lambda = (baseRate(s.time.day, s.time.minute) / 60) * attractiveness(w.blocs.length, s.gym.reputation.stars);
    for (let n = nextPoisson(s.rng, lambda); n > 0; n--) this.quickVisit(game);
  }

  /** Une visite entière résumée : mêmes règles que les agents, sans déplacements ni files d'attente. */
  private quickVisit(game: Game): void {
    const s = game.state;
    const w = this.world(s);
    const rep = game.absenceReport;
    const profile = pickProfile(s.rng);
    const p = PROFILES[profile];
    const c = {
      profile,
      level: rollLevel(s.rng, profile),
      stamina: p.stamina * (0.85 + 0.3 * nextFloat(s.rng)),
      mood: 0.65 + 0.1 * nextFloat(s.rng),
      fatigue: 0,
      sends: [] as number[],
      tries: {} as Record<string, number>,
      complaints: [] as string[],
    };
    this.recordEntry(game);
    const st = dayStats(s);
    const ctx: ChoiceContext = { scale: s.gym.gradeScale, day: s.time.day, walls: w.walls, busy: new Map() };
    const cycles = Math.round(nextInt(s.rng, p.sessionMin[0], p.sessionMin[1]) / 6.5);
    let noBloc = false;
    for (let i = 0; i < cycles; i++) {
      const bloc = chooseBloc(s.rng, c, w.blocs, ctx, i < 2);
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
    if (rep) {
      rep.visitors++;
      rep.revenueCents += ENTRY_CENTS;
    }
    if (chance(s.rng, BEHAVIOUR.reviewChance))
      this.postReview(game, { day: s.time.day, minute: s.time.minute, stars: starsFor(c.mood), text: reviewText(s.rng, c, noBloc && !c.sends.length), profile });
  }
}

/** Branche tous les systèmes de simulation sur une partie. */
export function installSystems(game: Game): Game {
  game.addSystem(new ClientSystem(game));
  return game;
}

export { moodOf };
