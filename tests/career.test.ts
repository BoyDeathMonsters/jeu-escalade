import { describe, expect, it } from 'vitest';
import { autoSetBloc } from '../src/sim/autoSetter';
import { CAREER, checkCareer, goalsStatus, isUnlocked, TIERS, unlockTier } from '../src/sim/career';
import { installSystems } from '../src/sim/clientSystem';
import { TimeDriver } from '../src/sim/driver';
import { DIFFICULTIES } from '../src/sim/economy';
import { Game } from '../src/sim/game';
import type { GradeColor } from '../src/sim/grades';
import { createRng } from '../src/sim/rng';
import { drawRarity, managerXpFor, proBonus, PROS, PRO_DEFS, proSlots, RARITIES } from '../src/sim/pros';
import type { Member } from '../src/sim/economy';

const COLORS: GradeColor[] = ['jaune', 'vert', 'vert', 'bleu', 'bleu', 'rouge', 'rouge', 'noir'];

function gym(mode: 'carriere' | 'libre' = 'carriere', seed = 5) {
  const game = installSystems(Game.create(seed, { day: 0, minute: 8 * 60 }, 'normal', { mode }));
  const s = game.state;
  s.gym.money = 30_000_000;
  s.agenda.nextAleaDay = 1e9;
  game.dispatch({ type: 'buildZone', spec: { type: 'accueil', x: 15.5, z: 10.5, w: 4, d: 1.5 } });
  game.dispatch({ type: 'buildWall', spec: { x: 4.5, z: 0.5, rot: 0, width: 8, segments: [{ length: 4.2, angle: 0 }], mats: true } });
  for (const c of new Set(COLORS)) {
    game.dispatch({ type: 'buyPack', pack: 'pack-mixte', color: c });
    game.dispatch({ type: 'buyPack', pack: 'pack-pieds', color: c });
  }
  for (let i = 0; i < 9; i++) autoSetBloc(game, s.gym.walls[0]!.id, COLORS[i % COLORS.length]!, 0.7, 'varie');
  const driver = new TimeDriver(game, 60_000, 5000);
  const play = (minutes: number) => {
    for (let i = 0; i < minutes; i++) driver.update(60_000);
  };
  return { game, s, play };
}

const member = (id: number): Member => ({ id, profile: 'habitue', level: 8, plan: 'monthly', joinedDay: 0, nextBillDay: 30, sat: 0.9, visits: 1 });

describe('Mode carrière et mode libre (9.1)', () => {
  it('5 paliers avec des objectifs clairs ; un palier atteint donne ses récompenses', () => {
    expect(TIERS.length).toBe(5);
    for (const t of TIERS) expect(t.goals.length).toBeGreaterThanOrEqual(2);
    const { game, s } = gym();
    expect(s.career.mode).toBe('carriere');
    expect(goalsStatus(s, TIERS[0]!).find((g) => g.label.includes('visiteurs'))!.done).toBe(false);
    s.career.totals.visitors = 30;
    for (const c of COLORS) autoSetBloc(game, s.gym.walls[0]!.id, c, 0.7, 'varie');
    const money = s.gym.money;
    const packs = s.pros.packs.standard;
    expect(checkCareer(game)).toBe(true);
    expect(s.career.tier).toBe(1);
    expect(s.gym.money).toBe(money + TIERS[0]!.reward.moneyCents);
    expect(s.pros.packs.standard).toBe(packs + 1);
    expect(isUnlocked(s, 'courses')).toBe(true);
    expect(s.inbox.items.some((m) => /Palier 1 atteint/.test(m.text))).toBe(true);
    expect(s.inbox.items[0]!.text).toMatch(/^🔓 Débloqué/);
  });

  it('après le dernier palier, la partie continue sans fin', () => {
    const { game, s, play } = gym();
    s.career.totals.visitors = 1000;
    s.career.totals.competitions = 3;
    s.gym.reputation.stars = 4.5;
    for (let i = 0; i < 320; i++) s.finance.members.push(member(10_000 + i));
    s.staff.employees.push({ id: 999, name: 'Test', role: 'accueil', skill: 0.5, speed: 0, style: 'varie', salaryMonthCents: 180000, hiredDay: 0, morale: 0.8, fatigue: 0, weekMinutes: 0, overtimeWeeks: 0 });
    s.building.extensionsDone = ['est', 'est2'];
    s.building.widthM = 40;
    game.dispatch({ type: 'buildWall', spec: { x: 14, z: 0.5, rot: 0, width: 8, segments: [{ length: 4.2, angle: 0 }], mats: true } });
    s.stats.weeks.push({ week: 0, moneyStart: 0, visitors: 0, joins: 0, cancels: 0, ledger: { entrees: 2_000_000 } } as never);
    game.dispatch({ type: 'buildWall', spec: { x: 25, z: 0.5, rot: 0, width: 8, segments: [{ length: 4.2, angle: 0 }], mats: true } });
    game.dispatch({ type: 'buildWall', spec: { x: 35, z: 0.5, rot: 0, width: 8, segments: [{ length: 4.2, angle: 0 }], mats: true } });
    for (const w of s.gym.walls.slice(1)) for (const c of COLORS.concat(COLORS)) autoSetBloc(game, w.id, c, 0.7, 'varie');
    // Les annexes se débloquent au fil des paliers : on les construit dès qu'elles sont disponibles
    const annexes: [string, number, number, number, number][] = [['boutique', 21, 8, 3, 2.5], ['kids', 25, 8.5, 3, 3.5], ['cafe', 30, 7, 4.5, 4.5], ['crossfit', 35, 7, 4, 4.5], ['yoga', 5, 8, 4, 3]];
    for (let round = 0; round < 6; round++) {
      for (const [type, x, z, w, d] of annexes) game.dispatch({ type: 'buildZone', spec: { type, x, z, w, d } });
      while (checkCareer(game));
    }
    expect(s.career.tier).toBe(TIERS.length);
    expect(s.inbox.items.some((m) => /Dernier palier/.test(m.text))).toBe(true);
    play(18 * 60); // la partie continue normalement
    expect(s.time.day).toBe(1);
    expect(s.career.tier).toBe(TIERS.length);
  }, 30_000);

  it('mode libre : budget au choix, tout est débloqué', () => {
    const g = Game.create(1, undefined, 'normal', { mode: 'libre', budgetCents: 40_000_000 });
    expect(g.state.gym.money).toBe(40_000_000);
    for (const f of Object.keys(CAREER.features)) expect(isUnlocked(g.state, f)).toBe(true);
    expect(g.state.pros.packs.standard).toBe(CAREER.free.startPacks.standard);
  });
});

describe('Déblocages (9.2)', () => {
  it('chaque déblocage est rattaché à un palier, et chaque palier (sauf le dernier) débloque quelque chose', () => {
    for (const f of Object.keys(CAREER.features)) expect(unlockTier(f), f).toBeGreaterThanOrEqual(0);
    TIERS.slice(0, -1).forEach((t) => expect(t.reward.unlocks.length).toBeGreaterThan(0));
  });

  it('en carrière, une annexe, un cours, une compétition ou un agrandissement verrouillés sont refusés', () => {
    const { game, s } = gym();
    expect(game.dispatch({ type: 'buildZone', spec: { type: 'cafe', x: 0, z: 8, w: 4.5, d: 4.5 } })).toMatchObject({ ok: false, reason: expect.stringMatching(/🔒.*palier 2/) });
    expect(game.dispatch({ type: 'planCompetition', spec: { day: 20, feeCents: 1500, prizeCents: 0 } })).toMatchObject({ ok: false, reason: expect.stringMatching(/🔒/) });
    expect(game.dispatch({ type: 'extendBuilding', id: 'est' })).toMatchObject({ ok: false, reason: expect.stringMatching(/🔒/) });
    s.career.unlocked.push('annex:cafe');
    expect(game.dispatch({ type: 'buildZone', spec: { type: 'cafe', x: 0, z: 8, w: 4.5, d: 4.5 } }).ok).toBe(true);
  });
});

describe('Grimpeurs pros (9.5)', () => {
  it('vrais noms, rareté liée au niveau, chaque rareté représentée', () => {
    for (const r of RARITIES) expect(PRO_DEFS.some((p) => p.rarity === r), r).toBe(true);
    expect(PRO_DEFS.some((p) => p.name === 'Adam Ondra')).toBe(true);
    const order = ['commun', 'rare', 'epique', 'legendaire'];
    const rank = (g: string) => ['7A', '7A+', '7B', '7B+', '7C', '7C+', '8A', '8A+', '8B', '8B+', '8C', '8C+', '9A'].indexOf(g);
    for (const a of PRO_DEFS) for (const b of PRO_DEFS) if (order.indexOf(a.rarity) > order.indexOf(b.rarity)) expect(rank(a.grade), `${a.name} / ${b.name}`).toBeGreaterThanOrEqual(rank(b.grade));
  });

  it('un pro actif a un effet mesurable, plus fort selon sa rareté ; les places sont limitées', () => {
    const visitors = (id: string | null) => {
      const { s, play } = gym('libre', 31);
      s.finance.pricing.monthly = 12_000;
      s.finance.pricing.annual = 120_000;
      if (id) {
        s.pros.owned.push({ id, level: 1, copies: 1 });
        s.pros.active.push(id);
      }
      play(3 * 1440);
      return s.stats.days.reduce((a, d) => a + d.entries, 0);
    };
    const none = visitors(null);
    expect(visitors('hukkataival') / none).toBeGreaterThan(1.08); // légendaire « fréquentation »
    const { game, s } = gym('carriere');
    s.pros.owned.push({ id: 'ondra', level: 1, copies: 1 }, { id: 'megos', level: 1, copies: 1 });
    expect(proSlots(s)).toBe(1);
    expect(game.dispatch({ type: 'setProActive', id: 'ondra', active: true }).ok).toBe(true);
    expect(game.dispatch({ type: 'setProActive', id: 'megos', active: true })).toMatchObject({ ok: false });
    expect(proBonus(s, 'arrivals')).toBeCloseTo(PROS.rarities.epique.bonus, 6);
    s.pros.owned[0]!.level = 3;
    expect(proBonus(s, 'arrivals')).toBeCloseTo(PROS.rarities.epique.bonus * (1 + 2 * PROS.levelStep), 6);
  });

  it('les pros « dans la salle » y sont pendant toute l’ouverture, même si les blocs sont faciles pour eux', () => {
    const { s, play } = gym('libre');
    s.pros.owned.push({ id: 'garnbret', level: 1, copies: 1 });
    s.pros.active.push('garnbret');
    play(10 * 60 + 5 - s.time.minute);
    expect(s.clients.find((c) => c.pro)?.pro).toBe('garnbret');
    for (const h of [13, 17, 22]) {
      play(h * 60 - s.time.minute);
      expect(s.clients.filter((c) => c.pro === 'garnbret').length, `à ${h} h`).toBe(1);
    }
    play(23 * 60 + 30 - s.time.minute);
    expect(s.clients.some((c) => c.pro)).toBe(false); // parti à la fermeture
  });

  it('un pro retiré de la salle s’en va', () => {
    const { game, s, play } = gym('libre');
    s.pros.owned.push({ id: 'garnbret', level: 1, copies: 1 });
    s.pros.active.push('garnbret');
    play(12 * 60 - s.time.minute);
    expect(s.clients.some((c) => c.pro === 'garnbret')).toBe(true);
    game.dispatch({ type: 'setProActive', id: 'garnbret', active: false });
    play(30);
    expect(s.clients.some((c) => c.pro === 'garnbret')).toBe(false);
  });
});

describe('Ouverture de packs (9.6)', () => {
  it('sur 10 000 tirages, les fréquences suivent les chances affichées (±2 %)', () => {
    for (const pack of ['standard', 'premium'] as const) {
      const r = createRng(42);
      const n = 10_000;
      const count: Record<string, number> = {};
      for (let i = 0; i < n; i++) {
        const k = drawRarity(r, pack);
        count[k] = (count[k] ?? 0) + 1;
      }
      for (const k of RARITIES) expect(Math.abs((count[k] ?? 0) / n - PROS.packs[pack].odds[k]), `${pack} ${k}`).toBeLessThan(0.02);
    }
  });

  it('ouvrir un pack : 3 cartes, nouveaux pros dans la collection, un doublon fait monter de niveau', () => {
    const { game, s } = gym('libre');
    s.pros.packs.standard = 30;
    for (let i = 0; i < 30; i++) expect(game.dispatch({ type: 'openProPack', pack: 'standard' }).ok).toBe(true);
    expect(s.pros.lastOpening!.cards.length).toBe(3);
    expect(s.pros.owned.reduce((a, o) => a + o.copies, 0)).toBe(90);
    expect(s.pros.owned.some((o) => o.level > 1)).toBe(true);
    expect(s.pros.owned.every((o) => o.level === Math.min(PROS.maxLevel, o.copies))).toBe(true);
    expect(game.dispatch({ type: 'openProPack', pack: 'standard' })).toMatchObject({ ok: false });
  });
});

describe('Obtenir des packs (9.7)', () => {
  it('le niveau du gérant monte avec les recettes et donne un pack ; on peut aussi acheter des packs', () => {
    const { game, s, play } = gym('libre');
    const before = s.pros.packs.standard;
    s.pros.xpCents = managerXpFor(2) - 1;
    play(10 * 60); // une journée d'ouverture : des recettes
    expect(s.pros.managerLevel).toBeGreaterThanOrEqual(2);
    expect(s.pros.packs.standard).toBeGreaterThan(before);
    const money = s.gym.money;
    expect(game.dispatch({ type: 'buyProPack', pack: 'premium' }).ok).toBe(true);
    expect(s.gym.money).toBe(money - PROS.packs.premium.priceCents);
    expect(s.pros.packs.premium).toBe(1);
  });
});

describe('Difficulté (9.4)', () => {
  it('budget, loyer et exigence des clients changent avec la difficulté', () => {
    const rent = (d: 'facile' | 'normal' | 'difficile') => Game.create(1, undefined, d).state.building.rentPerMonthCents;
    expect(rent('facile')).toBeLessThan(rent('normal'));
    expect(rent('difficile')).toBeGreaterThan(rent('normal'));
    expect(DIFFICULTIES.facile.moodOffset).toBeGreaterThan(DIFFICULTIES.difficile.moodOffset);
    expect(DIFFICULTIES.facile.startMoneyCents).toBeGreaterThan(DIFFICULTIES.difficile.startMoneyCents);
  });
});
