import { describe, expect, it } from 'vitest';
import { installSystems } from '../src/sim/clientSystem';
import { attractiveness } from '../src/sim/clients';
import { TimeDriver } from '../src/sim/driver';
import {
  churnChance,
  demandFactor,
  EconomySystem,
  financialAlerts,
  loanPayment,
  PRICE_REF,
  type Difficulty,
  type Member,
} from '../src/sim/economy';
import { Game } from '../src/sim/game';
import type { Bloc } from '../src/sim/setting';
import { ledgerTotal, LEDGER_CATS } from '../src/sim/money';
import { colorForGrade, defaultGradeScale } from '../src/sim/grades';

const scale = defaultGradeScale();
const GRADES = [0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6, 7, 7, 8, 8, 9, 10, 11, 12, 13];

/** Salle complète (accueil, 2 pans, 30 blocs), à l'heure choisie. */
function gym({ seed = 11, difficulty = 'normal' as Difficulty, minute = 0, day = 0 } = {}) {
  const game = installSystems(Game.create(seed, { day, minute }, difficulty));
  const s = game.state;
  const money = s.gym.money;
  s.gym.money = 1e9;
  const ok = (r: { ok: boolean; id?: number; reason?: string }) => {
    if (!r.ok) throw new Error(r.reason);
    return r.id as number;
  };
  ok(game.dispatch({ type: 'buildZone', spec: { type: 'accueil', x: 14, z: 9, w: 3, d: 2 } }));
  const walls = [
    ok(game.dispatch({ type: 'buildWall', spec: { x: 4.5, z: 0.5, rot: 0, width: 8, segments: [{ length: 4.2, angle: 0 }], mats: true } })),
    ok(game.dispatch({ type: 'buildWall', spec: { x: 14, z: 0.5, rot: 0, width: 8, segments: [{ length: 4.8, angle: 30 }], mats: true } })),
  ];
  GRADES.forEach((g, i) => {
    const b: Bloc = { id: s.gym.nextId++, wallId: walls[i % 2]!, color: colorForGrade(scale, g), name: `B${i}`, status: 'open', setDay: 0, gradeIdx: g, trueIdx: g };
    s.gym.blocs.push(b);
  });
  game.bus.emit('setting:changed', { wallId: walls[0]! });
  s.gym.money = money;
  s.stats.weeks = [];
  s.stats.days = [];
  return game;
}

/** Joue `days` jours en calcul agrégé (absence), rapide. */
function playDays(game: Game, days: number) {
  new TimeDriver(game, 60_000).catchUp(days * 24 * 60 * 60_000);
  game.takeAbsenceReport();
}

const members = (n: number, sat: number, day = 0): Member[] =>
  Array.from({ length: n }, (_, i) => ({ id: 10_000 + i, profile: 'habitue', level: 6, plan: 'monthly', joinedDay: day, nextBillDay: day + 1 + (i % 30), sat, visits: 0 }));

describe('Tarifs et élasticité (5.1)', () => {
  it('un prix d’entrée plus haut fait venir moins de monde, mais chaque visite rapporte plus', () => {
    expect(demandFactor({ ...PRICE_REF })).toBeCloseTo(1, 6);
    expect(demandFactor({ ...PRICE_REF, entry: 2000 })).toBeLessThan(0.7);
    expect(demandFactor({ ...PRICE_REF, entry: 1000 })).toBeGreaterThan(1.4);
    const run = (entry: number) => {
      const g = gym({ seed: 5 });
      g.state.finance.pricing.entry = entry;
      playDays(g, 7);
      const w = g.state.stats.weeks.flatMap((x) => [x]);
      return { visitors: w.reduce((a, x) => a + x.visitors, 0), entries: w.reduce((a, x) => a + (x.ledger.entrees ?? 0), 0) };
    };
    const ref = run(1400);
    const dear = run(2000);
    expect(dear.visitors / ref.visitors).toBeGreaterThan(0.5);
    expect(dear.visitors / ref.visitors).toBeLessThan(0.8);
    expect(dear.entries / dear.visitors).toBeGreaterThan(ref.entries / ref.visitors);
  });

  it('les tarifs se changent par commande, dans des bornes', () => {
    const g = gym();
    expect(g.dispatch({ type: 'setPrice', key: 'entry', cents: 1600 }).ok).toBe(true);
    expect(g.state.finance.pricing.entry).toBe(1600);
    expect(g.dispatch({ type: 'setPrice', key: 'entry', cents: 100 })).toMatchObject({ ok: false });
    expect(g.dispatch({ type: 'setPrice', key: 'shoes', cents: 0 }).ok).toBe(true);
  });
});

describe('Abonnés (5.2)', () => {
  it('des clients contents s’abonnent ; les abonnés reviennent et paient à l’échéance', () => {
    const g = gym({ seed: 8 });
    playDays(g, 14);
    const f = g.state.finance;
    expect(f.members.length).toBeGreaterThan(5);
    expect(f.members.some((m) => m.visits > 1)).toBe(true);
    const ledger = g.state.stats.weeks.reduce((a, w) => a + (w.ledger.abonnements ?? 0), 0);
    expect(ledger).toBeGreaterThan(0);
  });

  it('une satisfaction basse pendant 4 semaines fait monter les résiliations', () => {
    expect(churnChance(0.3, PRICE_REF)).toBeGreaterThan(3 * churnChance(0.8, PRICE_REF));
    const cancels = (sat: number) => {
      // Économie seule (pas de visites) : la satisfaction reste fixée
      const g = new Game(Game.create(3).state);
      g.addSystem(new EconomySystem());
      g.state.finance.members = members(300, sat);
      for (let i = 0; i < 28 * 1440; i++) g.tick();
      return g.state.stats.weeks.reduce((a, w) => a + w.cancels, 0);
    };
    const happy = cancels(0.85);
    const unhappy = cancels(0.3);
    expect(unhappy).toBeGreaterThan(3 * happy);
    expect(unhappy).toBeGreaterThan(90);
  });
});

describe('Charges et bilan (5.3)', () => {
  it('chaque semaine : recettes − dépenses = variation de trésorerie, et tous les postes de charges apparaissent', () => {
    const g = gym({ seed: 21 });
    playDays(g, 15);
    const weeks = g.state.stats.weeks;
    expect(weeks.length).toBeGreaterThanOrEqual(3);
    weeks.forEach((w, i) => {
      const end = weeks[i + 1]?.moneyStart ?? g.state.gym.money;
      expect(ledgerTotal(w.ledger)).toBe(end - w.moneyStart);
    });
    const full = weeks[1]!.ledger;
    for (const c of ['loyer', 'salaires', 'energie', 'assurance', 'entretien', 'entrees'] as const) expect(Math.abs(full[c] ?? 0)).toBeGreaterThan(0);
    expect(full.loyer).toBe(-Math.round((180000 * 12) / 365) * 7);
    // Tous les postes connus
    for (const k of Object.keys(full)) expect(LEDGER_CATS).toContain(k);
  });
});

describe('Banque, découvert et faillite (5.5)', () => {
  it('emprunt : la somme arrive, puis une mensualité tous les 30 jours ; remboursement anticipé', () => {
    const g = gym({ minute: 60 });
    const m0 = g.state.gym.money;
    const r = g.dispatch({ type: 'takeLoan', amountCents: 3_000_000, months: 24 });
    expect(r.ok).toBe(true);
    expect(g.state.gym.money).toBe(m0 + 3_000_000);
    const loan = g.state.finance.loans[0]!;
    expect(loan.payment).toBe(loanPayment(3_000_000, 0.055, 24));
    playDays(g, 31);
    expect(loan.remaining).toBeLessThan(3_000_000);
    expect(g.dispatch({ type: 'takeLoan', amountCents: 50_000_000, months: 24 })).toMatchObject({ ok: false });
    g.state.gym.money = 1e9;
    expect(g.dispatch({ type: 'repayLoan', id: loan.id }).ok).toBe(true);
    expect(g.state.finance.loans).toEqual([]);
  });

  it('mode difficile : 3 semaines au-delà du découvert = faillite, avec une alerte dès le premier jour', () => {
    const g = new Game(Game.create(4, { day: 0, minute: 30 }, 'difficile').state);
    g.addSystem(new EconomySystem());
    g.state.gym.money = -1_500_000; // limite : 10 000 €
    for (let i = 0; i < 24 * 60; i++) g.tick();
    expect(g.state.finance.overdraftDays).toBe(1);
    expect(financialAlerts(g.state)[0]).toMatchObject({ level: 'danger' });
    expect(financialAlerts(g.state)[0]!.text).toMatch(/faillite dans 20 j/);
    for (let i = 0; i < 20 * 24 * 60; i++) g.tick();
    expect(g.state.finance.bankrupt).toBe(true);
  });

  it('mode normal : pas de faillite, mais des agios et des achats bloqués', () => {
    const g = new Game(Game.create(4, { day: 0, minute: 30 }, 'normal').state);
    g.addSystem(new EconomySystem());
    g.state.gym.money = -3_000_000;
    for (let i = 0; i < 30 * 24 * 60; i++) g.tick();
    expect(g.state.finance.bankrupt).toBe(false);
    expect(g.state.stats.weeks.reduce((a, w) => a + (w.ledger.agios ?? 0), 0)).toBeLessThan(0);
    expect(g.dispatch({ type: 'buyHolds', model: 'bac-m', color: 'jaune', qty: 1 })).toMatchObject({ ok: false, reason: expect.stringMatching(/découvert/) });
  });
});

describe('Réputation et fréquentation (5.6)', () => {
  it('+1 étoile ≈ +20 % de visiteurs à l’unité', () => {
    expect(attractiveness(30, 4) / attractiveness(30, 3)).toBeCloseTo(1.2, 6);
    const visitors = (stars: number) => {
      const g = gym({ seed: 77 });
      // Réputation figée (sinon les avis la font dériver en quelques jours)
      g.addSystem({ name: 'fixe', tick: (x) => void (x.state.gym.reputation.stars = stars) });
      g.state.gym.reputation.stars = stars;
      g.state.agenda.nextAleaDay = 1e9; // pas d'imprévus : on mesure la seule réputation
      g.state.finance.pricing.monthly = 12_000; // presque pas d'abonnés : on mesure le flux à l'unité
      playDays(g, 7);
      return g.state.stats.weeks.reduce((a, w) => a + w.visitors, 0);
    };
    const ratio = visitors(4) / visitors(3);
    expect(ratio).toBeGreaterThan(1.12);
    expect(ratio).toBeLessThan(1.3);
  });
});
