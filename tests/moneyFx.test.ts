import { describe, expect, it } from 'vitest';
import { installSystems } from '../src/sim/clientSystem';
import { TimeDriver } from '../src/sim/driver';
import { Game } from '../src/sim/game';
import { autoSetBloc } from '../src/sim/autoSetter';

/** Une petite salle ouverte : accueil, un pan, quelques blocs. */
function smallGym() {
  const game = installSystems(Game.create(5, { day: 2, minute: 9 * 60 + 50 }, 'normal'));
  const fx: { cents: number; x?: number; z?: number }[] = [];
  game.bus.on('fx:money', (e) => fx.push(e));
  game.dispatch({ type: 'buildZone', spec: { type: 'accueil', x: 15.5, z: 10.5, w: 4, d: 1.5 } });
  game.dispatch({ type: 'buildWall', spec: { x: 4.5, z: 0.5, rot: 0, width: 8, segments: [{ length: 4.2, angle: 0 }], mats: true } });
  for (const c of ['jaune', 'vert', 'bleu'] as const) game.dispatch({ type: 'buyPack', pack: 'pack-mixte', color: c });
  for (let i = 0; i < 6; i++) autoSetBloc(game, game.state.gym.walls[0]!.id, (['jaune', 'vert', 'bleu'] as const)[i % 3]!, 0.6, 'varie');
  return { game, fx, driver: new TimeDriver(game, 60_000, 5000) };
}

describe('Billets qui volent (effet visuel)', () => {
  it('construire montre la dépense sur place ; acheter des prises la montre depuis le compteur', () => {
    const { fx } = smallGym();
    const accueil = fx[0]!;
    expect(accueil.cents).toBeLessThan(0);
    expect(accueil).toMatchObject({ x: 17.5, z: 11.25 });
    const wall = fx[1]!;
    expect(wall.cents).toBeLessThan(0);
    expect(wall.x).toBe(4.5);
    expect(fx.slice(2, 5).every((e) => e.cents < 0 && e.x === undefined)).toBe(true);
  });

  it('un client paie : les billets s’envolent quand il arrive au comptoir de l’accueil', () => {
    const { game, fx, driver } = smallGym();
    fx.length = 0;
    const pay = () => fx.filter((e) => e.cents > 0);
    for (let i = 0; i < 6 * 60 && !pay().length; i++) driver.update(60_000);
    const first = pay()[0]!;
    expect(first).toBeDefined();
    // Près de l'accueil (15,5 à 19,5 × 10,5 à 12)
    expect(first.x!).toBeGreaterThan(14);
    expect(first.x!).toBeLessThan(21);
    expect(first.z!).toBeGreaterThan(8.5);
    expect(game.state.clients.some((c) => c.state === 'checkin')).toBe(true);
  });

  it('rien pendant le calcul d’absence', () => {
    const { fx, driver } = smallGym();
    fx.length = 0;
    driver.catchUp(8 * 60 * 60_000);
    expect(fx).toEqual([]);
  });
});
