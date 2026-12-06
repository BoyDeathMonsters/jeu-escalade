import { describe, expect, it } from 'vitest';
import { ANNEXES, ANNEX_IDS, annexDemand, churnReduction, profileBoost } from '../src/sim/annexes';
import { validateWallSpec, zoneDef, type ZoneSpec } from '../src/sim/building';
import { installSystems } from '../src/sim/clientSystem';
import { pickProfile } from '../src/sim/clients';
import { TimeDriver } from '../src/sim/driver';
import { availableExtensions, EXTENSIONS } from '../src/sim/extension';
import { PREFABS, zoneLayout } from '../src/sim/furniture';
import { Game } from '../src/sim/game';
import { colorForGrade, defaultGradeScale } from '../src/sim/grades';
import { createRng } from '../src/sim/rng';
import type { Bloc } from '../src/sim/setting';

const scale = defaultGradeScale();
const GRADES = [0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6, 7, 7, 8, 8, 9, 10, 11, 12, 13];

function ok(r: { ok: boolean; id?: number; reason?: string }): number {
  if (!r.ok) throw new Error(r.reason);
  return r.id as number;
}

/** Salle ouverte, et des annexes posées sur la bande libre du fond de la salle (z 7 → 12,5). */
function gym(annexes: string[] = [], seed = 9, minute = 0) {
  const game = installSystems(Game.create(seed, { day: 0, minute }));
  const s = game.state;
  s.gym.money = 1e10;
  ok(game.dispatch({ type: 'buildZone', spec: { type: 'accueil', x: 15.5, z: 10.5, w: 4, d: 1.5 } }));
  const walls = [
    ok(game.dispatch({ type: 'buildWall', spec: { x: 4.5, z: 0.5, rot: 0, width: 8, segments: [{ length: 4.2, angle: 0 }], mats: true } })),
    ok(game.dispatch({ type: 'buildWall', spec: { x: 14, z: 0.5, rot: 0, width: 8, segments: [{ length: 4.8, angle: 30 }], mats: true } })),
  ];
  GRADES.forEach((g, i) => {
    const b: Bloc = { id: s.gym.nextId++, wallId: walls[i % 2]!, color: colorForGrade(scale, g), name: `B${i}`, status: 'open', setDay: 0, gradeIdx: g, trueIdx: g };
    s.gym.blocs.push(b);
  });
  let x = 0;
  for (const id of annexes) {
    const def = ANNEXES[id]!;
    const d = 4;
    const w = Math.max(3, Math.ceil(def.minAreaM2 / d / 0.5) * 0.5);
    ok(game.dispatch({ type: 'buildZone', spec: { type: id, x, z: 6, w, d } }));
    x += w;
  }
  game.bus.emit('setting:changed', { wallId: walls[0]! });
  s.gym.money = 12_000_000;
  s.stats.days = [];
  s.stats.weeks = [];
  return game;
}

function play(game: Game, days: number) {
  new TimeDriver(game, 60_000).catchUp(days * 1440 * 60_000);
  game.takeAbsenceReport();
}

const annexStats = (g: Game, id: string) =>
  g.state.stats.days.reduce((a, d) => ({ visits: a.visits + (d.annex?.[id]?.visits ?? 0), revenue: a.revenue + (d.annex?.[id]?.revenue ?? 0) }), { visits: 0, revenue: 0 });

describe('Annexes génériques (7.1)', () => {
  it('chaque fichier JSON du dossier annexes donne une annexe constructible, meublée et utilisable', () => {
    expect(ANNEX_IDS.length).toBeGreaterThanOrEqual(7);
    for (const id of ANNEX_IDS) {
      const def = ANNEXES[id]!;
      expect(zoneDef(id).label).toBe(def.label);
      for (const f of def.furniture) expect(PREFABS[f.prefab], `${id} : objet ${f.prefab}`).toBeDefined();
      const game = gym([id]);
      const zone = game.state.gym.zones.find((z) => z.type === id)!;
      const layout = zoneLayout(game.state, zone as ZoneSpec);
      expect(layout.items.length, id).toBeGreaterThan(0);
      expect(layout.spots.length, id).toBeGreaterThan(0);
    }
  });
});

describe('Café (7.2)', () => {
  it('des recettes, de meilleure humeur, et des clients qui restent plus longtemps', () => {
    const stay = (annexes: string[]) => {
      const g = gym(annexes, 21, 17 * 60);
      let clientMinutes = 0;
      const seen = new Set<number>();
      const last = new Map<number, { mood: number; cafe: boolean }>();
      for (let i = 0; i < 6 * 60; i++) {
        g.tick();
        for (const c of g.state.clients) {
          clientMinutes++;
          seen.add(c.id);
          last.set(c.id, { mood: c.mood, cafe: !!c.annexes?.includes('cafe') && c.goal.kind !== 'annex' }); // humeur au dernier moment vu
        }
      }
      const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
      const all = [...last.values()];
      return {
        stay: clientMinutes / seen.size,
        cafeMood: avg(all.filter((x) => x.cafe).map((x) => x.mood)),
        otherMood: avg(all.filter((x) => !x.cafe).map((x) => x.mood)),
        cafe: annexStats(g, 'cafe'),
      };
    };
    const without = stay([]);
    const withCafe = stay(['cafe']);
    expect(withCafe.cafe.visits).toBeGreaterThan(10);
    expect(withCafe.cafe.revenue).toBeGreaterThan(withCafe.cafe.visits * 300);
    expect(withCafe.stay).toBeGreaterThan(without.stay * 1.05);
    // Même journée : ceux qui sont passés au café repartent plus contents que les autres
    expect(withCafe.cafeMood).toBeGreaterThan(withCafe.otherMood + 0.015); // l'humeur plafonne à 1
  });
});

describe('Crossfit (7.3)', () => {
  it('attire des sportifs qui ne grimpaient pas, et des abonnements combo', () => {
    const g = gym(['crossfit'], 5);
    play(g, 21);
    expect(annexStats(g, 'crossfit').visits).toBeGreaterThan(200);
    const combos = g.state.finance.members.filter((m) => m.plan === 'combo');
    expect(combos.length).toBeGreaterThan(3);
    expect(combos.every((m) => m.profile === 'crossfit')).toBe(true);
    const none = gym([], 5);
    play(none, 7);
    expect(annexStats(none, 'crossfit').visits).toBe(0);
  });
});

describe('Boutique, kids, board, yoga, sauna (7.4)', () => {
  it('chaque annexe a un effet mesurable dans les statistiques', () => {
    const ids = ['boutique', 'kids', 'board', 'yoga', 'sauna', 'cafe'];
    const g = gym(ids, 7);
    play(g, 7);
    for (const id of ids) expect(annexStats(g, id).visits, id).toBeGreaterThan(5);
    for (const id of ['boutique', 'yoga', 'sauna', 'cafe']) expect(annexStats(g, id).revenue, id).toBeGreaterThan(0);
    // Espace kids : plus de découvertes ; board : les forts résilient moins ; café + kids : plus de visiteurs
    expect(profileBoost(g.state, 'decouverte')).toBeGreaterThan(0);
    const r1 = createRng(1);
    const r2 = createRng(1);
    const share = (r: ReturnType<typeof createRng>, boost: boolean) =>
      Array.from({ length: 4000 }, () => pickProfile(r, boost ? (p) => profileBoost(g.state, p) : undefined)).filter((p) => p === 'decouverte').length / 4000;
    expect(share(r2, true)).toBeGreaterThan(share(r1, false) + 0.04);
    expect(churnReduction(g.state, 'fort')).toBeGreaterThan(0.2);
    expect(annexDemand(g.state)).toBeGreaterThan(1.05);
    const ledger = g.state.stats.weeks.reduce((a, w) => a + (w.ledger.annexes ?? 0), 0);
    expect(ledger).toBeGreaterThan(0);
  });
});

describe('Extension du bâtiment (7.5)', () => {
  it('coût élevé, une à deux semaines de travaux, puis une surface jouable en plus', () => {
    const g = gym([], 3, 60);
    const s = g.state;
    s.gym.money = 30_000_000;
    const def = EXTENSIONS[0]!;
    const rent0 = s.building.rentPerMonthCents;
    const wallThere = { x: 25, z: 0.5, rot: 0 as const, width: 6, segments: [{ length: 4.2, angle: 0 }], mats: true };
    expect(validateWallSpec(s, wallThere)).toContain('Le pan dépasse du bâtiment');
    ok(g.dispatch({ type: 'extendBuilding', id: def.id }));
    expect(s.gym.money).toBe(30_000_000 - def.costCents);
    expect(g.dispatch({ type: 'extendBuilding', id: def.id })).toMatchObject({ ok: false });
    expect(def.days).toBeGreaterThanOrEqual(10);
    play(g, def.days - 1);
    expect(s.building.widthM).toBe(20);
    play(g, 1.1);
    expect(s.building.widthM).toBe(30);
    expect(s.building.rentPerMonthCents).toBe(rent0 + def.rentAddCents);
    s.gym.money = 30_000_000;
    expect(validateWallSpec(s, wallThere)).toEqual([]);
    ok(g.dispatch({ type: 'buildWall', spec: wallThere }));
  });
});

describe('Board LED en taille réelle', () => {
  it('au boîtier on règle l’angle et on tire un bloc ; un seul grimpeur à la fois sur le panneau', async () => {
    const { boardWall, boardProblem, boardDef } = await import('../src/sim/board');
    const g = gym(['board'], 13, 18 * 60);
    const zone = g.state.gym.zones.find((z) => z.type === 'board')!;
    const wall = boardWall(g.state, zone)!;
    expect(wall.width).toBeCloseTo(3.6);
    expect(wall.segments[1]!.length).toBeCloseTo(3.6);
    const angles = new Set<number>();
    const problems = new Set<number>();
    let maxClimbers = 0;
    let boardAttempts = 0;
    for (let i = 0; i < 4 * 60; i++) {
      g.tick();
      for (let k = 1; k < 12; k++) (g as unknown as { subTick(o: number): void }).subTick(k * 5000);
      if (zone.board) {
        angles.add(zone.board.angle);
        problems.add(zone.board.problem);
      }
      const on = g.state.clients.filter((c) => c.attempt?.board === zone.id).length;
      maxClimbers = Math.max(maxClimbers, on);
      boardAttempts += on;
    }
    expect(boardAttempts).toBeGreaterThan(0);
    expect(maxClimbers).toBe(1);
    expect(problems.size).toBeGreaterThan(2);
    for (const a of angles) expect(a).toBeGreaterThanOrEqual(20);
    const pb = boardProblem(boardDef('board')!, 42);
    expect(pb.start.length).toBeGreaterThan(0);
    expect(pb.hands.length).toBeGreaterThan(3);
  });
});

describe('Agrandissements en série (11.1)', () => {
  it('après les deux premiers, d’autres agrandissements sont proposés, de plus en plus chers', () => {
    expect(availableExtensions(['est', 'est2']).map((e) => e.id)).toEqual(['est3']);
    expect(availableExtensions(['est', 'est2', 'est3']).map((e) => e.id)).toEqual(['est4']);
    const costs = EXTENSIONS.map((e) => e.costCents);
    expect([...costs].sort((a, b) => a - b)).toEqual(costs);
  });
});
