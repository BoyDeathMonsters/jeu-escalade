import { describe, expect, it } from 'vitest';
import { computeNav, gymStatus, isRectReachable, wallFootprint, wallIssues } from '../src/sim/building';
import { installSystems } from '../src/sim/clientSystem';
import { TimeDriver } from '../src/sim/driver';
import { floorOptions } from '../src/sim/extension';
import { Game } from '../src/sim/game';
import { LEVEL_STRIDE, levelOfZ } from '../src/sim/levels';
import { NavGrid, pathLength } from '../src/sim/nav';

const S = LEVEL_STRIDE;
const V = [{ length: 4.2, angle: 0 }];

/** Une salle de 40 m (deux agrandissements faits), un accueil et un pan au rez-de-chaussée. */
function bigGym() {
  const g = installSystems(Game.create(21, { day: 0, minute: 7 * 60 }, 'normal', { mode: 'libre', budgetCents: 100_000_000 }));
  const s = g.state;
  s.gym.money = 100_000_000;
  s.building.widthM = 40;
  s.building.extensionsDone = ['est', 'est2'];
  expect(g.dispatch({ type: 'buildZone', spec: { type: 'accueil', x: 14, z: 10, w: 3, d: 2 } }).ok).toBe(true);
  expect(g.dispatch({ type: 'buildWall', spec: { x: 30, z: 0.5, rot: 0, width: 8, segments: V, mats: true } }).ok).toBe(true);
  return g;
}

const finishWorks = (g: Game) => {
  const d = new TimeDriver(g, 60_000);
  while (g.state.building.floorWork) d.update(24 * 3600_000);
};

describe('Étages (11.2 à 11.5)', () => {
  it("l'étage n'est proposé qu'après deux agrandissements, et se construit en plusieurs jours", () => {
    const g = installSystems(Game.create(22, { day: 0, minute: 8 * 60 }, 'normal', { mode: 'libre', budgetCents: 100_000_000 }));
    expect(floorOptions(g.state)).toEqual([]);
    g.state.building.widthM = 40;
    g.state.building.extensionsDone = ['est', 'est2'];
    expect(floorOptions(g.state).map((o) => o.kind)).toEqual(['new']);
    expect(g.dispatch({ type: 'buildFloor', level: 1 }).ok).toBe(true);
    expect(g.state.building.floors ?? []).toEqual([]);
    finishWorks(g);
    expect(g.state.building.floors).toEqual([{ widthM: 20 }]);
    // l'étage s'agrandit ensuite au-dessus des agrandissements, jamais plus large que le dessous
    expect(floorOptions(g.state).map((o) => [o.kind, o.widthM])).toEqual([['extend', 30]]);
  });

  it("à l'étage, on construit ; sans escalier c'est inaccessible, avec, les clients montent", () => {
    const g = bigGym();
    const s = g.state;
    g.dispatch({ type: 'buildFloor', level: 1 });
    finishWorks(g);
    // Un pan à l'étage (coordonnées du niveau 1 : z + 100)
    expect(g.dispatch({ type: 'buildWall', spec: { x: 6, z: S + 0.5, rot: 0, width: 6, segments: V, mats: true } }).ok).toBe(true);
    const up = s.gym.walls.find((w) => levelOfZ(w.z) === 1)!;
    expect(wallIssues(s, up)).toContain("Inaccessible depuis l'entrée");
    // L'escalier au rez-de-chaussée, sous l'étage
    const res = g.dispatch({ type: 'buildZone', spec: { type: 'escalier', x: 16, z: 3, w: 2, d: 5 } });
    expect(res.ok).toBe(true);
    expect(wallIssues(s, up)).not.toContain("Inaccessible depuis l'entrée");
    expect(isRectReachable(computeNav(s), wallFootprint(up))).toBe(false); // la structure elle-même reste bloquée
    expect(gymStatus(s).canOpen).toBe(true);
    // Un chemin de l'entrée jusqu'au pan de l'étage passe par l'escalier
    const nav = new NavGrid(s);
    const path = nav.path([17, 12], [6, S + 3])!;
    expect(path).not.toBeNull();
    expect(path.some((p) => levelOfZ(p[1]) === 1)).toBe(true);
    expect(pathLength([17, 12], path)).toBeLessThan(40); // l'escalier ne compte pas pour 100 m
    // La trémie au-dessus de l'escalier ne se construit pas
    expect(g.dispatch({ type: 'buildZone', spec: { type: 'repos', x: 16, z: S + 3, w: 2, d: 2 } }).ok).toBe(false);
  });

  it("les clients vont grimper à l'étage", () => {
    const g = bigGym();
    const s = g.state;
    g.dispatch({ type: 'buildFloor', level: 1 });
    finishWorks(g);
    g.dispatch({ type: 'buildZone', spec: { type: 'escalier', x: 16, z: 3, w: 2, d: 5 } });
    g.dispatch({ type: 'buildWall', spec: { x: 6, z: S + 0.5, rot: 0, width: 8, segments: V, mats: true } });
    const up = s.gym.walls.find((w) => levelOfZ(w.z) === 1)!;
    for (const c of ['jaune', 'vert', 'bleu', 'rouge'] as const) for (let i = 0; i < 2; i++) g.dispatch({ type: 'quickSetBloc', wallId: up.id, color: c });
    expect(s.gym.blocs.filter((b) => b.wallId === up.id && b.status === 'open').length).toBeGreaterThan(3);
    // Rien au rez-de-chaussée : les grimpeurs doivent monter
    for (const b of s.gym.blocs) if (b.wallId !== up.id) b.status = 'draft';
    const d = new TimeDriver(g, 60_000);
    let seenUp = false;
    s.time.minute = 17 * 60;
    for (let i = 0; i < 120 && !seenUp; i++) {
      d.update(60_000);
      seenUp = s.clients.some((c) => levelOfZ(c.z) === 1);
    }
    expect(seenUp).toBe(true);
  });
});
