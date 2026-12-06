import { describe, expect, it } from 'vitest';
import { starsFor } from '../src/sim/clients';
import { Game } from '../src/sim/game';
import { qualityBonus, qualityFactors } from '../src/sim/quality';

describe('Avis : des leviers dans la main du joueur (12.5)', () => {
  it('vestiaires, coin repos, brosses et entretien font monter le bonus d’humeur à l’arrivée', () => {
    const g = Game.create(1, { day: 0, minute: 8 * 60 }, 'normal', { mode: 'libre', budgetCents: 100_000_000 });
    const before = qualityBonus(g.state);
    expect(g.dispatch({ type: 'buildZone', spec: { type: 'vestiaire', x: 0, z: 9, w: 3.5, d: 3 } }).ok).toBe(true);
    expect(g.dispatch({ type: 'buildZone', spec: { type: 'repos', x: 6, z: 9, w: 3, d: 2 } }).ok).toBe(true);
    expect(g.dispatch({ type: 'placeDecor', spec: { type: 'brosses', x: 4, z: 0, rot: 0 } }).ok).toBe(true);
    const after = qualityBonus(g.state);
    expect(after - before).toBeGreaterThan(0.05);
    const byId = Object.fromEntries(qualityFactors(g.state).map((f) => [f.id, f]));
    expect(byId.confort!.value).toBeCloseTo(byId.confort!.max, 5);
  });

  it('une séance réussie donne 4 ou 5 étoiles, une séance ratée 2', () => {
    expect(starsFor(0.75)).toBeGreaterThanOrEqual(4);
    expect(starsFor(0.95)).toBe(5);
    expect(starsFor(0.2)).toBe(2);
  });
});
