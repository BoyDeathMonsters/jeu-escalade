import { describe, expect, it } from 'vitest';
import { TimeDriver } from '../src/sim/driver';
import { installSystems } from '../src/sim/clientSystem';
import { furnitureRects, itemRect, zoneLayout } from '../src/sim/furniture';
import { Game } from '../src/sim/game';
import { rectsOverlap, zoneRect, type ZoneSpec } from '../src/sim/building';

function gym() {
  const game = installSystems(Game.create(4, { day: 5, minute: 17 * 60 }));
  game.state.gym.money = 1e9;
  const ok = (r: { ok: boolean; reason?: string }) => {
    if (!r.ok) throw new Error(r.reason);
  };
  ok(game.dispatch({ type: 'buildWall', spec: { x: 6, z: 0.5, rot: 0, width: 10, segments: [{ length: 4.2, angle: 0 }], mats: true } }));
  ok(game.dispatch({ type: 'buildZone', spec: { type: 'accueil', x: 14, z: 9, w: 4, d: 1.5 } }));
  ok(game.dispatch({ type: 'buildZone', spec: { type: 'vestiaire', x: 16, z: 0, w: 3.5, d: 4.5 } }));
  return game;
}

describe('Mobilier des zones', () => {
  it('coin repos : banc à casiers collé aux tapis, banc + plante contre un mur, îlot au milieu', () => {
    const game = gym();
    const s = game.state;
    const at = (x: number, z: number, w = 3, d = 2): ZoneSpec => ({ type: 'repos', x, z, w, d });
    // Tapis du pan : z 0,5 → 2,5 ; zone juste devant
    const mats = zoneLayout(s, at(3, 2.5));
    expect(mats.kind).toBe('mats');
    expect(mats.items[0]).toMatchObject({ kind: 'bench', cubbies: true, facing: Math.PI }); // regarde les blocs (−z)
    expect(zoneLayout(s, at(0, 9)).kind).toBe('wall');
    const island = zoneLayout(s, at(7, 6));
    expect(island.kind).toBe('island');
    expect(island.items.map((i) => i.kind).sort()).toEqual(['bench', 'bench', 'planter']);
    expect(island.seats.length).toBeGreaterThanOrEqual(4);
    // Tout le mobilier reste dans la zone (à 15 cm près)
    for (const z of [at(3, 2.5), at(0, 9), at(7, 6)]) {
      const r = zoneRect(z);
      for (const it of zoneLayout(s, z).items) {
        const ir = itemRect(it);
        expect(ir.minX).toBeGreaterThanOrEqual(r.minX - 0.15);
        expect(ir.maxZ).toBeLessThanOrEqual(r.maxZ + 0.15);
      }
    }
  });

  it('les clients ne se posent jamais dans un meuble ; assis seulement sur les places des bancs', () => {
    const game = gym();
    expect(game.dispatch({ type: 'buildZone', spec: { type: 'repos', x: 7, z: 6, w: 3, d: 2 } }).ok).toBe(true);
    // 25 blocs ouverts injectés pour avoir du monde
    const wallId = game.state.gym.walls[0]!.id;
    for (let i = 0; i < 25; i++)
      game.state.gym.blocs.push({ id: game.state.gym.nextId++, wallId, color: 'vert', name: `B${i}`, status: 'open', setDay: 0, gradeIdx: 3 + (i % 6), trueIdx: 3 + (i % 6) });
    game.bus.emit('setting:changed', { wallId });
    const layoutSeats = zoneLayout(game.state, game.state.gym.zones.find((z) => z.type === 'repos')!).seats;
    const furniture = furnitureRects(game.state);
    const d = new TimeDriver(game);
    let benchSits = 0;
    let stops = 0;
    for (let i = 0; i < 4 * 60 * 6; i++) {
      d.update(10_000);
      for (const c of game.state.clients) {
        if (c.state === 'walking' || c.state === 'arriving' || c.state === 'leaving' || c.state === 'climbing') continue;
        const [x, z] = c.path[c.path.length - 1] ?? [c.x, c.z];
        if (c.pose === 'bench' && c.state === 'resting') {
          benchSits++;
          expect(layoutSeats.some((q) => Math.hypot(q.x - x, q.z - z) < 1e-6)).toBe(true);
          continue;
        }
        stops++;
        const p = { minX: x - 0.05, maxX: x + 0.05, minZ: z - 0.05, maxZ: z + 0.05 };
        expect(furniture.some((r) => rectsOverlap(p, r))).toBe(false);
      }
      // Deux personnes assises ne partagent pas la même place
      const seats = game.state.clients.filter((c) => c.state === 'resting' && c.pose === 'bench').map((c) => `${c.seat!.x},${c.seat!.z}`);
      expect(new Set(seats).size).toBe(seats.length);
    }
    expect(benchSits).toBeGreaterThan(0);
    expect(stops).toBeGreaterThan(0);
  });
});

describe('Rendu du mobilier', () => {
  it('chaque disposition de coin repos se construit en 3D sans erreur', async () => {
    const { buildItem } = await import('../src/render/zoneMesh');
    const game = gym();
    for (const spec of [
      { type: 'repos', x: 3, z: 2.5, w: 3, d: 2 },
      { type: 'repos', x: 0, z: 9, w: 3, d: 2 },
      { type: 'repos', x: 7, z: 6, w: 3, d: 2 },
      { type: 'vestiaire', x: 16, z: 0, w: 3.5, d: 4.5 },
    ] as ZoneSpec[]) {
      const layout = zoneLayout(game.state, spec);
      // (le kakémono de l'accueil dessine sur un canvas : testé dans le navigateur)
      for (const it of layout.items.filter((i) => i.kind !== 'banner')) expect(() => buildItem(it)).not.toThrow();
    }
  }, 20_000);
});
