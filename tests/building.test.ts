import { describe, expect, it } from 'vitest';
import {
  decorRect,
  gymStatus,
  snapDecor,
  isWallOpenToPublic,
  profileMetrics,
  validateWallSpec,
  wallCosts,
  wallFootprint,
  wallIssues,
  wallMatsRect,
  type Segment,
  type WallSpec,
} from '../src/sim/building';
import { Game } from '../src/sim/game';
import { insertPoint } from '../src/sim/holds';

const V4: Segment[] = [{ length: 4, angle: 0 }];
const spec = (over: Partial<WallSpec> = {}): WallSpec => ({ x: 4, z: 0.5, rot: 0, width: 4, segments: V4, mats: true, ...over });
const START = 9_000_000;

function newGame() {
  return Game.create(1, { day: 0, minute: 600 });
}
function build(game: Game, over: Partial<WallSpec> = {}) {
  const res = game.dispatch({ type: 'buildWall', spec: spec(over) });
  if (!res.ok) throw new Error(res.reason);
  return res.id as number;
}

describe('Bâtiment de départ (2.1)', () => {
  it('le jeu démarre avec le hangar et le budget de départ', () => {
    const { state } = newGame();
    expect(state.building).toMatchObject({ widthM: 20, depthM: 12.5, ceilingM: 4.5, rentPerMonthCents: 180_000 });
    expect(state.building.widthM * state.building.depthM).toBe(250);
    expect(state.gym).toMatchObject({ money: START, walls: [], zones: [] });
  });
});

describe('Profils de pan (2.3)', () => {
  it('vertical 4 m', () => {
    expect(profileMetrics(V4)).toEqual({ height: 4, length: 4, vMin: 0, vMax: 0 });
  });

  it('vertical 1,8 m puis dévers 30° 2,8 m', () => {
    const p = profileMetrics([{ length: 1.8, angle: 0 }, { length: 2.8, angle: 30 }]);
    expect(p.height).toBeCloseTo(1.8 + 2.8 * Math.cos(Math.PI / 6), 6);
    expect(p.vMax).toBeCloseTo(1.4, 6);
    expect(p.length).toBeCloseTo(4.6, 6);
  });

  it('dalle à −10° : la face part vers l’arrière', () => {
    const p = profileMetrics([{ length: 4.2, angle: -10 }]);
    expect(p.vMin).toBeCloseTo(-4.2 * Math.sin(Math.PI / 18), 6);
    expect(p.vMax).toBe(0);
  });

  it('toit : la hauteur ne change plus, le dévers s’allonge', () => {
    const p = profileMetrics([{ length: 1.5, angle: 0 }, { length: 2.5, angle: 45 }, { length: 1.2, angle: 90 }]);
    expect(p.height).toBeCloseTo(1.5 + 2.5 * Math.SQRT1_2, 6);
    expect(p.vMax).toBeCloseTo(2.5 * Math.SQRT1_2 + 1.2, 6);
  });
});

describe('Coût de construction (2.4)', () => {
  it('un pan vertical de 4 × 4 m coûte 16 m² × prix au m²', () => {
    expect(wallCosts(spec())).toEqual({ wall: 16 * 35_000, mats: 4 * 2 * 14_000 });
  });

  it('construire débite la trésorerie (pan + tapis)', () => {
    const game = newGame();
    const deltas: number[] = [];
    game.bus.on('money:changed', ({ delta }) => deltas.push(delta));
    build(game);
    expect(game.state.gym.money).toBe(START - 560_000 - 112_000);
    expect(deltas).toEqual([-672_000]);
  });

  it('pas assez d’argent : refusé, rien ne change', () => {
    const game = newGame();
    game.state.gym.money = 100_000;
    const res = game.dispatch({ type: 'buildWall', spec: spec() });
    expect(res.ok).toBe(false);
    expect(!res.ok && res.reason).toMatch(/^Pas assez d'argent : il manque 5\s720\s€$/);
    expect(game.state.gym.walls).toEqual([]);
  });

  it('démolir rembourse 30 %', () => {
    const game = newGame();
    const id = build(game);
    game.dispatch({ type: 'demolishWall', id });
    expect(game.state.gym.money).toBe(START - 672_000 + 201_600);
    expect(game.state.gym.walls).toEqual([]);
  });
});

describe('Placer des pans (2.2)', () => {
  it('pose, puis nom automatique et identifiants uniques', () => {
    const game = newGame();
    build(game);
    build(game, { x: 10 });
    expect(game.state.gym.walls.map((w) => [w.id, w.name])).toEqual([[1, 'Pan 1'], [2, 'Pan 2']]);
  });

  it('rotation : un pan tourné face à +x le long du mur de gauche', () => {
    const s = spec({ x: 0.5, z: 5, rot: 1 });
    expect(wallFootprint(s)).toEqual({ minX: 0, maxX: 0.5, minZ: 3, maxZ: 7 });
    expect(wallMatsRect(s)).toEqual({ minX: 0.5, maxX: 2.5, minZ: 3, maxZ: 7 });
    expect(validateWallSpec(newGame().state, s)).toEqual([]);
  });

  it('collisions refusées : autre pan, ses tapis, hors du bâtiment, place pour les tapis', () => {
    const game = newGame();
    build(game);
    const v = (over: Partial<WallSpec>) => validateWallSpec(game.state, spec(over));
    expect(v({})).toContain('Chevauche Pan 1');
    expect(v({ x: 2.5, z: 4, rot: 1 })).toContain('Empiète sur les tapis de Pan 1');
    expect(v({ x: 1 })).toContain('Le pan dépasse du bâtiment');
    expect(v({ x: 10, z: 11.5 })).toContain('Pas assez de place devant le pan pour les tapis (2 m)');
    expect(v({ x: 17, z: 12, rot: 2 })).toContain("Bloque l'entrée");
  });

  it('règles de forme : hauteur, segments, angles, largeur', () => {
    const s = newGame().state;
    expect(validateWallSpec(s, spec({ segments: [{ length: 4.6, angle: 0 }] }))).toEqual(['Trop haut : 4,6 m (max 4,5 m en bloc)']);
    expect(validateWallSpec(s, spec({ segments: [{ length: 2, angle: 90 }] }))).toContain('Un pan ne peut pas commencer par un toit');
    expect(validateWallSpec(s, spec({ segments: [{ length: 4, angle: 20 }] }))).toContain('Angle non disponible : 20°');
    const four = Array.from({ length: 4 }, () => ({ length: 1, angle: 0 }));
    expect(validateWallSpec(s, spec({ segments: four }))).toContain('Un pan a de 1 à 3 segments');
    expect(validateWallSpec(s, spec({ width: 0.5 }))[0]).toMatch(/Largeur/);
    expect(validateWallSpec(s, spec({ x: 4.2 }))).toContain('Position hors de la grille');
  });
});

describe('Tapis et sécurité (2.5)', () => {
  it('un pan sans tapis est non conforme et fermé au public, jusqu’à la pose des tapis', () => {
    const game = newGame();
    const id = build(game, { mats: false });
    const wall = () => game.state.gym.walls[0]!;
    expect(game.state.gym.money).toBe(START - 560_000);
    expect(wallIssues(game.state, wall())).toEqual(['Pas de tapis']);
    expect(isWallOpenToPublic(game.state, wall())).toBe(false);

    expect(game.dispatch({ type: 'installMats', id }).ok).toBe(true);
    expect(game.state.gym.money).toBe(START - 672_000);
    expect(isWallOpenToPublic(game.state, wall())).toBe(true);
    expect(game.dispatch({ type: 'installMats', id })).toEqual({ ok: false, reason: 'Les tapis sont déjà posés' });
  });
});

describe('Zones et ouverture (2.6)', () => {
  it('un accueil coûte sa surface × prix, un seul accueil possible, surface minimale', () => {
    const game = newGame();
    const res = game.dispatch({ type: 'buildZone', spec: { type: 'accueil', x: 14, z: 9, w: 3, d: 2 } });
    expect(res.ok).toBe(true);
    expect(game.state.gym.money).toBe(START - 6 * 28_000);
    const again = game.dispatch({ type: 'buildZone', spec: { type: 'accueil', x: 2, z: 9, w: 3, d: 2 } });
    expect(again).toEqual({ ok: false, reason: 'Il y a déjà un accueil' });
    const small = game.dispatch({ type: 'buildZone', spec: { type: 'vestiaire', x: 2, z: 9, w: 2, d: 2 } });
    expect(small).toEqual({ ok: false, reason: 'Vestiaires : 6 m² minimum' });
  });

  it('une zone ne peut pas chevaucher un pan ni ses tapis (et inversement)', () => {
    const game = newGame();
    build(game);
    const z = game.dispatch({ type: 'buildZone', spec: { type: 'repos', x: 3, z: 1, w: 2, d: 2 } });
    expect(z).toEqual({ ok: false, reason: 'Chevauche Pan 1' });
    game.dispatch({ type: 'buildZone', spec: { type: 'repos', x: 10, z: 1, w: 2, d: 2 } });
    expect(validateWallSpec(game.state, spec({ x: 11 }))).toContain('Chevauche la zone Coin repos');
  });

  it('ouverture impossible sans accueil ni pan conforme', () => {
    const game = newGame();
    expect(gymStatus(game.state)).toEqual({ canOpen: false, reasons: ['Il manque un accueil', 'Aucun pan conforme (tapis, accès)'] });
    game.dispatch({ type: 'buildZone', spec: { type: 'accueil', x: 14, z: 9, w: 3, d: 2 } });
    const id = build(game, { mats: false });
    expect(gymStatus(game.state).reasons).toEqual(['Aucun pan conforme (tapis, accès)']);
    game.dispatch({ type: 'installMats', id });
    expect(gymStatus(game.state)).toEqual({ canOpen: true, reasons: [] });
  });

  it('circulation : un mur continu coupe la salle en deux, le fond devient inaccessible', () => {
    const game = newGame();
    game.dispatch({ type: 'buildZone', spec: { type: 'accueil', x: 2, z: 1, w: 3, d: 2 } });
    build(game, { x: 6, z: 6, rot: 2, width: 12 });
    const second = build(game, { x: 16, z: 6, rot: 2, width: 8, segments: [{ length: 3, angle: 0 }] }); // un profil différent : pas de fusion
    expect(wallIssues(game.state, game.state.gym.walls[0]!)).toEqual(["Inaccessible depuis l'entrée"]);
    expect(gymStatus(game.state).reasons).toEqual([
      "L'accueil n'est pas accessible depuis l'entrée",
      'Aucun pan conforme (tapis, accès)',
    ]);
    game.dispatch({ type: 'demolishWall', id: second });
    expect(gymStatus(game.state).canOpen).toBe(true);
  });
});

describe('Décor : brosses à long manche', () => {
  it("s'accroche au mur du bâtiment le plus proche, sur la grille", () => {
    const b = newGame().state.building;
    expect(snapDecor(b, 'brosses', { x: 6.3, z: 0.4 })).toEqual({ type: 'brosses', x: 6.5, z: 0, rot: 0 });
    expect(snapDecor(b, 'brosses', { x: 0.2, z: 7.1 })).toEqual({ type: 'brosses', x: 0, z: 7, rot: 1 });
    expect(snapDecor(b, 'brosses', { x: 19.8, z: 0.1 })).toMatchObject({ rot: 0, x: 19.5 }); // reste dans le bâtiment
    expect(decorRect({ type: 'brosses', x: 0, z: 7, rot: 1 })).toEqual({ minX: 0, maxX: 0.4, minZ: 6.5, maxZ: 7.5 });
  });

  it('pose payante, refusée sur les tapis ou devant l’entrée, remboursée en partie au retrait', () => {
    const game = newGame();
    expect(game.dispatch({ type: 'buildWall', spec: spec() }).ok).toBe(true);
    const before = game.state.gym.money;
    expect(game.dispatch({ type: 'placeDecor', spec: { type: 'brosses', x: 4, z: 0, rot: 0 } })).toMatchObject({ ok: false });
    const b = game.state.building;
    expect(game.dispatch({ type: 'placeDecor', spec: snapDecor(b, 'brosses', { x: b.entrance.x, z: b.depthM }) })).toMatchObject({ ok: false });
    const r = game.dispatch({ type: 'placeDecor', spec: { type: 'brosses', x: 12, z: 0, rot: 0 } });
    expect(r.ok).toBe(true);
    expect(game.state.gym.money).toBe(before - 9000);
    // Un pan ne peut plus être construit par-dessus
    expect(validateWallSpec(game.state, spec({ x: 12 }))).toContain('Chevauche des brosses');
    expect(game.dispatch({ type: 'removeDecor', id: (r as { id: number }).id }).ok).toBe(true);
    expect(game.state.gym.decor).toEqual([]);
    expect(game.state.gym.money).toBe(before - 9000 + 2700);
  });
});

describe('Fusion de pans identiques (12.12)', () => {
  const v = [{ length: 4.2, angle: 0 }];
  const mk = () => Game.create(5, { day: 0, minute: 8 * 60 }, 'normal', { mode: 'libre', budgetCents: 100_000_000 });

  it('un pan identique posé bout à bout prolonge le premier (à droite comme à gauche), sans déplacer ses prises', () => {
    const g = mk();
    const s = g.state;
    expect(g.dispatch({ type: 'buildWall', spec: { x: 6, z: 0.5, rot: 0, width: 4, segments: v, mats: true } }).ok).toBe(true);
    const w = s.gym.walls[0]!;
    const b = g.dispatch({ type: 'createBloc', wallId: w.id, color: 'vert' });
    const model = Object.keys(s.gym.holdStock).find((k) => k.endsWith(':vert'))!.split(':')[0]!;
    expect(g.dispatch({ type: 'placeHold', blocId: (b as { id: number }).id, model, seg: 0, ix: 3, iy: 4 }).ok).toBe(true);
    const where = () => insertPoint(s.gym.walls[0]!, s.gym.holds[0]!);
    const before = where();
    const worldX = (p: { u: number }) => s.gym.walls[0]!.x + p.u;

    // à droite
    expect(g.dispatch({ type: 'buildWall', spec: { x: 10, z: 0.5, rot: 0, width: 4, segments: v, mats: true } }).ok).toBe(true);
    expect(s.gym.walls.length).toBe(1);
    expect(s.gym.walls[0]!.width).toBe(8);
    expect(worldX(where())).toBeCloseTo(6 + before.u, 6);
    // à gauche
    expect(g.dispatch({ type: 'buildWall', spec: { x: 2, z: 0.5, rot: 0, width: 4, segments: v, mats: true } }).ok).toBe(true);
    expect(s.gym.walls.length).toBe(1);
    expect(s.gym.walls[0]!.width).toBe(12);
    expect(worldX(where())).toBeCloseTo(6 + before.u, 6);
  });

  it('un profil différent reste un pan à part', () => {
    const g = mk();
    g.dispatch({ type: 'buildWall', spec: { x: 6, z: 0.5, rot: 0, width: 4, segments: v, mats: true } });
    g.dispatch({ type: 'buildWall', spec: { x: 10, z: 0.5, rot: 0, width: 4, segments: [{ length: 1.8, angle: 0 }, { length: 2.4, angle: 30 }], mats: true } });
    expect(g.state.gym.walls.length).toBe(2);
  });
});

describe('Déplacer et redimensionner sans démolir (12.13)', () => {
  it('un pan déplacé et tourné garde ses prises ; une zone agrandie coûte la surface en plus', () => {
    const g = Game.create(6, { day: 0, minute: 8 * 60 }, 'normal', { mode: 'libre', budgetCents: 100_000_000 });
    const s = g.state;
    g.dispatch({ type: 'buildWall', spec: { x: 6, z: 0.5, rot: 0, width: 4, segments: [{ length: 4.2, angle: 0 }], mats: true } });
    const w = s.gym.walls[0]!;
    const b = g.dispatch({ type: 'createBloc', wallId: w.id, color: 'vert' }) as { id: number };
    const model = Object.keys(s.gym.holdStock).find((k) => k.endsWith(':vert'))!.split(':')[0]!;
    g.dispatch({ type: 'placeHold', blocId: b.id, model, seg: 0, ix: 3, iy: 4 });
    const money = s.gym.money;
    const res = g.dispatch({ type: 'moveWall', id: w.id, x: 0.5, z: 6, rot: 1 });
    expect(res.ok).toBe(true);
    expect([w.x, w.z, w.rot]).toEqual([0.5, 6, 1]);
    expect(s.gym.holds.filter((h) => h.wallId === w.id).length).toBe(1);
    expect(s.gym.money).toBeLessThan(money); // 10 % de travaux
    expect(s.gym.walls.length).toBe(1);

    expect(g.dispatch({ type: 'buildZone', spec: { type: 'repos', x: 8, z: 8, w: 3, d: 2 } }).ok).toBe(true);
    const z = s.gym.zones[0]!;
    const before = s.gym.money;
    const cost = z.costCents;
    expect(g.dispatch({ type: 'moveZone', id: z.id, spec: { type: 'repos', x: 8, z: 8, w: 4, d: 2 } }).ok).toBe(true);
    expect(z.w).toBe(4);
    expect(z.costCents).toBeGreaterThan(cost);
    expect(before - s.gym.money).toBeGreaterThanOrEqual(z.costCents - cost);
    // se déplacer sur soi-même n'est pas un chevauchement
    expect(g.dispatch({ type: 'moveZone', id: z.id, spec: { type: 'repos', x: 8.5, z: 8, w: 4, d: 2 } }).ok).toBe(true);
  });
});
