import { describe, expect, it } from 'vitest';
import { adviceFor } from '../src/sim/advice';
import { Game } from '../src/sim/game';

describe('Conseils (12.15)', () => {
  it('chaque conseil vient de l’état réel de la salle et disparaît quand c’est réglé', () => {
    const g = Game.create(4, { day: 0, minute: 8 * 60 }, 'normal', { mode: 'libre', budgetCents: 100_000_000 });
    const ids = () => adviceFor(g.state).map((a) => a.id);
    expect(ids()).toContain('no-desk');
    expect(adviceFor(g.state)[0]!.impact).toBe('fort'); // les plus importants d'abord
    g.dispatch({ type: 'buildZone', spec: { type: 'accueil', x: 8, z: 10, w: 3, d: 2 } });
    expect(ids()).not.toContain('no-desk');
    expect(ids()).toContain('comfort');
    g.dispatch({ type: 'buildZone', spec: { type: 'vestiaire', x: 0, z: 9, w: 3.5, d: 3 } });
    g.dispatch({ type: 'buildZone', spec: { type: 'repos', x: 13, z: 9, w: 3, d: 2 } });
    expect(ids()).not.toContain('comfort');
    g.dispatch({ type: 'buildWall', spec: { x: 6, z: 0.5, rot: 0, width: 8, segments: [{ length: 4.2, angle: 0 }], mats: true } });
    g.dispatch({ type: 'quickSetBloc', wallId: g.state.gym.walls[0]!.id, color: 'vert' });
    const colors = adviceFor(g.state).find((a) => a.id === 'colors');
    expect(colors && 'colors' in colors ? colors.colors : []).toContain('jaune');
    expect(colors && 'colors' in colors ? colors.colors : []).not.toContain('vert');
  });
});
