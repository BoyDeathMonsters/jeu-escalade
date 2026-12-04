import { describe, expect, it } from 'vitest';
import {
  ALEA_DEFS,
  AGENDA_DATA,
  compTarget,
  courseTarget,
  modifierValue,
  reservedWalls,
  triggerAlea,
  type Booking,
} from '../src/sim/agenda';
import { autoSetBloc } from '../src/sim/autoSetter';
import { installSystems } from '../src/sim/clientSystem';
import { openBlocs } from '../src/sim/clients';
import { TimeDriver } from '../src/sim/driver';
import { Game } from '../src/sim/game';
import type { GradeColor } from '../src/sim/grades';
import { pendingQuestions } from '../src/sim/inbox';
import type { LedgerCat } from '../src/sim/money';
import { dayOfWeek } from '../src/sim/time';

const COLORS: GradeColor[] = ['jaune', 'vert', 'vert', 'bleu', 'bleu', 'rouge', 'rouge', 'noir'];

/** Une salle qui tourne : accueil, deux pans pleins de blocs, pas d'imprévus sauf ceux qu'on déclenche. */
function gym(seed = 8, start = { day: 0, minute: 8 * 60 }) {
  const game = installSystems(Game.create(seed, start, 'normal'));
  const s = game.state;
  s.gym.money = 30_000_000;
  s.agenda.nextAleaDay = 1e9;
  game.dispatch({ type: 'buildZone', spec: { type: 'accueil', x: 15.5, z: 10.5, w: 4, d: 1.5 } });
  game.dispatch({ type: 'buildWall', spec: { x: 4.5, z: 0.5, rot: 0, width: 8, segments: [{ length: 4.2, angle: 0 }], mats: true } });
  game.dispatch({ type: 'buildWall', spec: { x: 14, z: 0.5, rot: 0, width: 8, segments: [{ length: 1.8, angle: 0 }, { length: 2.8, angle: 30 }], mats: true } });
  for (const c of new Set(COLORS)) {
    game.dispatch({ type: 'buyPack', pack: 'pack-mixte', color: c });
    game.dispatch({ type: 'buyPack', pack: 'pack-bacs', color: c });
    game.dispatch({ type: 'buyPack', pack: 'pack-pieds', color: c });
  }
  for (const w of s.gym.walls) for (let i = 0; i < 9; i++) autoSetBloc(game, w.id, COLORS[i % COLORS.length]!, 0.7, 'varie');
  const driver = new TimeDriver(game, 60_000, 5000);
  const play = (minutes: number) => {
    for (let i = 0; i < minutes; i++) driver.update(60_000);
  };
  const until = (day: number, minute: number) => play((day - s.time.day) * 1440 + (minute - s.time.minute));
  const ledger = (cat: LedgerCat) => s.stats.weeks.reduce((a, w) => a + (w.ledger[cat] ?? 0), 0);
  return { game, s, play, until, ledger, driver };
}

function hireCoach(game: Game): number {
  const s = game.state;
  const id = s.gym.nextId++;
  s.staff.candidates.push({ id, name: 'Camille R.', role: 'entraineur', skill: 0.8, speed: 0, style: 'varie', salaryMonthCents: 190000 });
  expect(game.dispatch({ type: 'hire', candidateId: id }).ok).toBe(true);
  return id;
}

describe('Événements aléatoires (8.4)', () => {
  it('au moins 10 événements, chacun avec au moins deux choix et une vraie conséquence', () => {
    expect(ALEA_DEFS.length).toBeGreaterThanOrEqual(10);
    for (const d of ALEA_DEFS) {
      expect(d.choices.length, d.id).toBeGreaterThanOrEqual(2);
      expect(d.choices.some((c) => c.id === d.default), d.id).toBe(true);
      expect(d.choices.some((c) => Object.keys(c.effects).length > 0), d.id).toBe(true);
    }
  });

  it('chaque choix de chaque événement a sa conséquence (argent, réputation, fréquentation, humeur ou prix)', () => {
    for (const d of ALEA_DEFS)
      for (const choice of d.choices) {
        const { game, s } = gym(3);
        const before = { money: s.gym.money, reviews: s.gym.reputation.reviews.length, mods: s.agenda.modifiers.length };
        triggerAlea(game, d);
        const q = pendingQuestions(s.inbox)[0]!;
        expect(q.choices!.map((c) => c.id)).toContain(choice.id);
        expect(game.dispatch({ type: 'answerMessage', id: q.id, choice: choice.id })).toEqual({ ok: true });
        expect(q.answered).toBe(choice.id);
        const changed = s.gym.money !== before.money || s.gym.reputation.reviews.length !== before.reviews || s.agenda.modifiers.length !== before.mods;
        const sure = Object.keys(choice.effects).some((k) => k !== 'risk');
        if (sure) expect(changed, `${d.id} / ${choice.id}`).toBe(true);
        expect(game.dispatch({ type: 'answerMessage', id: q.id, choice: choice.id }).ok).toBe(false);
      }
  });

  it('sans réponse avant l’échéance, le choix par défaut s’applique', () => {
    const { game, s, until } = gym(4);
    const def = ALEA_DEFS.find((d) => d.id === 'canicule')!;
    triggerAlea(game, def);
    const q = pendingQuestions(s.inbox)[0]!;
    until(s.time.day + 3, 9 * 60);
    expect(q.answered).toBe('rien');
    expect(q.outcome).toMatch(/^Sans réponse/);
    expect(modifierValue(s, 'arrivals')).toBeCloseTo(0.85, 6);
    expect(modifierValue(s, 'mood')).toBeCloseTo(-0.1, 6);
    until(s.time.day + 6, 9 * 60);
    expect(modifierValue(s, 'arrivals')).toBe(1);
  });

  it('une promo fournisseur baisse vraiment le prix des prises ; une fréquentation en hausse amène plus de monde', () => {
    const { game, s } = gym(5);
    triggerAlea(game, ALEA_DEFS.find((d) => d.id === 'promo-prises')!);
    game.dispatch({ type: 'answerMessage', id: pendingQuestions(s.inbox)[0]!.id, choice: 'oui' });
    const m0 = s.gym.money;
    game.dispatch({ type: 'buyPack', pack: 'pack-pieds', color: 'jaune' });
    const pack = m0 - s.gym.money;
    const full = gym(5);
    const m1 = full.s.gym.money;
    full.game.dispatch({ type: 'buyPack', pack: 'pack-pieds', color: 'jaune' });
    expect(pack).toBe(Math.round((m1 - full.s.gym.money) * 0.7));

    const visitors = (boost: boolean) => {
      const g = gym(11);
      if (boost) g.s.agenda.modifiers.push({ kind: 'arrivals', value: 1.25, untilDay: 99, label: 'test' });
      g.s.finance.pricing.monthly = 12_000; // presque pas d'abonnés : l'effet porte sur les visiteurs à l'unité
      g.s.finance.pricing.annual = 120_000;
      g.play(3 * 1440);
      return g.s.stats.days.reduce((a, d) => a + d.entries, 0);
    };
    expect(visitors(true) / visitors(false)).toBeGreaterThan(1.1);
  });

  it('des événements arrivent tout seuls tous les quelques jours, une fois la salle ouverte', () => {
    const { s, until } = gym(6);
    s.agenda.nextAleaDay = 1;
    until(20, 9 * 60);
    const asked = s.inbox.items.filter((m) => m.choices && ALEA_DEFS.some((d) => m.text.includes(d.title)));
    expect(asked.length).toBeGreaterThanOrEqual(3);
    expect(asked.every((m) => m.answered)).toBe(true);
  });
});

describe('Groupes : anniversaires, scolaires, entreprises (8.3)', () => {
  it('des demandes arrivent ; acceptée, le groupe vient aux heures creuses, paie et remplit la salle', () => {
    const { game, s, until, ledger } = gym(12);
    let booking: Booking | undefined;
    for (let d = 1; d < 40 && !booking; d++) {
      until(d, 8 * 60 + 1);
      const q = pendingQuestions(s.inbox).find((m) => m.text.includes('réservation'));
      if (q) {
        expect(game.dispatch({ type: 'answerMessage', id: q.id, choice: 'accepter' })).toEqual({ ok: true });
        booking = s.agenda.bookings.find((b) => b.status === 'confirmee');
      }
    }
    expect(booking).toBeDefined();
    const b = booking!;
    // Heures creuses : jamais pendant le pic du soir (18 h - 21 h)
    expect(b.start + b.duration).toBeLessThanOrEqual(17 * 60);
    expect(AGENDA_DATA.groups.types[b.type].weekdays).toContain(dayOfWeek(b.day));
    until(b.day, b.start + 2);
    expect(b.status).toBe('venue');
    expect(s.clients.filter((c) => c.pass === 'group').length).toBe(b.size);
    const hour = Math.floor(b.start / 60) - 10;
    const day = s.stats.days[s.stats.days.length - 1]!;
    expect(day.visitorsByHour[hour]).toBeGreaterThanOrEqual(b.size);
    expect(ledger('groupes')).toBe(b.priceCents);
    until(b.day, b.start + b.duration + 30);
    expect(s.clients.filter((c) => c.pass === 'group').length).toBe(0);
  });

  it('refusée ou sans réponse : personne ne vient', () => {
    const { s, until } = gym(12);
    until(40, 9 * 60);
    expect(s.agenda.bookings.some((b) => b.status === 'venue')).toBe(false);
    expect(s.inbox.items.filter((m) => m.text.includes('réservation')).every((m) => m.answered === 'refuser')).toBe(true);
  });
});

describe('Cours et stages (8.2)', () => {
  it('il faut un entraîneur ; le créneau réserve un pan pendant le cours et rapporte des revenus', () => {
    const { game, s, until, ledger } = gym(14);
    const wall = s.gym.walls[0]!;
    const spec = { level: 'initiation' as const, weekday: 2, start: 14 * 60, duration: 120, wallId: wall.id, coachId: 999, priceCents: 2000 };
    expect(game.dispatch({ type: 'createCourse', spec })).toMatchObject({ ok: false, reason: expect.stringMatching(/entraîneur/) });
    const coach = hireCoach(game);
    const res = game.dispatch({ type: 'createCourse', spec: { ...spec, coachId: coach } });
    expect(res.ok).toBe(true);
    expect(game.dispatch({ type: 'createCourse', spec: { ...spec, coachId: coach, level: 'perf' } }).ok).toBe(false); // même pan, même heure
    const course = s.agenda.courses[0]!;
    expect(course.enrolled).toBeGreaterThan(0);

    until(2, 14 * 60 + 30); // mercredi pendant le cours
    expect(reservedWalls(s).has(wall.id)).toBe(true);
    const students = s.clients.filter((c) => c.pass === 'course');
    expect(students.length).toBe(course.enrolled);
    expect(students.every((c) => c.only === wall.id)).toBe(true);
    // Le public ne vise aucun bloc du pan réservé
    const publicOnWall = () =>
      s.clients.filter((c) => c.pass !== 'course' && c.goal.kind === 'bloc' && s.gym.blocs.find((b) => b.id === (c.goal as { blocId: number }).blocId)?.wallId === wall.id && c.arrivedTick > s.time.tick - 20);
    for (let i = 0; i < 60; i++) {
      game.tick();
      expect(publicOnWall()).toEqual([]);
    }
    expect(ledger('cours')).toBe(course.enrolled * course.priceCents);

    until(2, 16 * 60 + 30);
    expect(reservedWalls(s).size).toBe(0);
    expect(s.clients.filter((c) => c.pass === 'course').length).toBe(0);
    until(9, 17 * 60);
    expect(course.sessions).toBe(2);
  });

  it('les inscriptions suivent la demande : prix, réputation', () => {
    const { s } = gym(1);
    const base = { level: 'initiation' as const, capacity: 12 };
    expect(courseTarget(s, { ...base, priceCents: 1500 })).toBeGreaterThan(courseTarget(s, { ...base, priceCents: 3000 }));
    const low = courseTarget(s, { ...base, priceCents: 2000 });
    s.gym.reputation.stars = 4.5;
    expect(courseTarget(s, { ...base, priceCents: 2000 })).toBeGreaterThan(low);
  });
});

describe('Compétition locale (8.1)', () => {
  it('du début à la fin : inscriptions, salle réservée, classement, prix, bilan financier et de réputation', () => {
    const { game, s, until, ledger } = gym(21);
    expect(game.dispatch({ type: 'planCompetition', spec: { day: 3, feeCents: 1500, prizeCents: 30000 } }).ok).toBe(false); // trop tôt
    const res = game.dispatch({ type: 'planCompetition', spec: { day: 12, feeCents: 1500, prizeCents: 30000, name: 'Contest de Noël' } });
    expect(res.ok).toBe(true);
    const comp = s.agenda.competitions[0]!;
    expect(ledger('evenements')).toBe(-AGENDA_DATA.competition.orgCostCents);
    expect(compTarget(s, comp)).toBeGreaterThan(5);

    until(11, 20 * 60);
    expect(comp.entrants.length).toBeGreaterThan(5);
    expect(ledger('competitions')).toBe(comp.entrants.length * 1500);

    until(12, 11 * 60); // en pleine compétition
    expect(comp.status).toBe('en cours');
    expect(s.clients.filter((c) => c.comp).length).toBeGreaterThan(0);
    expect(s.clients.filter((c) => !c.comp).length).toBe(0); // salle réservée aux compétiteurs

    until(12, 17 * 60 + 5);
    expect(comp.status).toBe('terminee');
    const r = comp.report!;
    expect(r.entrants).toBe(comp.entrants.length);
    expect(r.top[0]!.points).toBeGreaterThanOrEqual(r.top[1]!.points);
    expect(r.top[0]!.points).toBeGreaterThan(0);
    expect(r.prizesCents).toBe(30000);
    expect(ledger('evenements')).toBe(-AGENDA_DATA.competition.orgCostCents - 30000);
    expect(r.starsAfter).not.toBe(r.starsBefore);
    expect(s.inbox.items[0]!.text).toMatch(/Contest de Noël terminée.*🥇.*Bilan.*Réputation/);
    // Ensuite, la salle rouvre au public
    until(12, 18 * 60 + 30);
    expect(s.clients.some((c) => !c.comp)).toBe(true);
  });

  it('jouée pendant l’absence du joueur : même déroulé, avec un classement', () => {
    const { game, s, driver } = gym(22);
    game.dispatch({ type: 'planCompetition', spec: { day: 9, feeCents: 1000, prizeCents: 0 } });
    driver.catchUp((10 * 1440 - s.time.minute) * 60_000);
    const comp = s.agenda.competitions[0]!;
    expect(comp.status).toBe('terminee');
    expect(comp.report!.top[0]!.points).toBeGreaterThan(0);
  });

  it('plus de blocs neufs et une meilleure réputation attirent plus d’inscrits', () => {
    const { s } = gym(1);
    const c = { feeCents: 1500, prizeCents: 20000 };
    const fresh = compTarget(s, c);
    s.time.day += 30; // les blocs ne sont plus neufs
    expect(compTarget(s, c)).toBeLessThan(fresh);
    s.gym.reputation.stars = 4.5;
    expect(compTarget(s, c)).toBeGreaterThan(compTarget({ ...s, gym: { ...s.gym, reputation: { ...s.gym.reputation, stars: 3 } } }, c));
    expect(openBlocs(s).length).toBeGreaterThan(10);
  });
});

describe('Enfants, board, salle de sport, pauses debout', () => {
  it('avec un espace kids : des enfants viennent (un peu), ils vont d’abord à l’espace kids ; personne ne s’assoit par terre', () => {
    const { game, s, until } = gym(17, { day: 2, minute: 8 * 60 });
    game.dispatch({ type: 'buildZone', spec: { type: 'kids', x: 0, z: 9, w: 3, d: 3.5 } });
    let kids = 0;
    let all = 0;
    let inKids = 0;
    const seen = new Set<number>();
    for (let m = 0; m < 9 * 60; m++) {
      until(2, 13 * 60 + m);
      for (const c of s.clients) {
        if (c.state === 'resting' && c.goal.kind === 'rest') expect(c.pose).not.toBe('sit');
        if (seen.has(c.id)) continue;
        seen.add(c.id);
        all++;
        if (c.kid) kids++;
      }
      inKids = Math.max(inKids, s.clients.filter((c) => c.kid && c.goal.kind === 'annex' && c.goal.type === 'kids').length);
    }
    expect(kids).toBeGreaterThan(0);
    expect(kids / all).toBeLessThan(0.25);
    expect(inKids).toBeGreaterThan(0);
  });

  it('au plus 5 personnes à la fois sur la board LED', () => {
    const { game, s, until } = gym(18);
    s.gym.reputation.stars = 4.5;
    s.building.widthM = 40;
    game.dispatch({ type: 'buildZone', spec: { type: 'board', x: 24, z: 6, w: 4.5, d: 5 } });
    let max = 0;
    for (let m = 0; m < 8 * 60; m += 2) {
      until(1, 14 * 60 + m);
      max = Math.max(max, s.clients.filter((c) => c.goal.kind === 'annex' && c.goal.type === 'board').length);
    }
    expect(max).toBeGreaterThan(0);
    expect(max).toBeLessThanOrEqual(5);
  });
});
