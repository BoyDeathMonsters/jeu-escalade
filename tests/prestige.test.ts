import { describe, expect, it } from 'vitest';
import { installSystems } from '../src/sim/clientSystem';
import { DIFFICULTIES } from '../src/sim/economy';
import { Game } from '../src/sim/game';
import { holdsPrice } from '../src/sim/agenda';
import { canPrestige, emptyPrestige, nextPrestige, prestigeBonus, PRESTIGE_NODES, prestigeMaxed, prestigePointsFor } from '../src/sim/prestige';
import { proBonus } from '../src/sim/pros';
import CAREER from '../src/data/career.json';

const career = (prestige?: ReturnType<typeof emptyPrestige>) => installSystems(Game.create(11, { day: 0, minute: 8 * 60 }, 'normal', { mode: 'carriere', prestige }));

describe('Prestige et arbre de compétences (12.18)', () => {
  it('le prestige n’est possible qu’après le dernier palier, et rapporte des points', () => {
    const g = career();
    expect(canPrestige(g.state)).toBe(false);
    g.state.career.tier = CAREER.tiers.length;
    expect(canPrestige(g.state)).toBe(true);
    expect(prestigePointsFor(g.state)).toBeGreaterThanOrEqual(5);
  });

  it('on dépense ses points dans l’arbre ; chaque compétence a un effet mesuré', () => {
    const g = career({ level: 1, points: 10, earned: 10, tree: {} });
    const s = g.state;
    expect(g.dispatch({ type: 'buyPrestige', node: 'fidelite' }).ok).toBe(false); // il faut d'abord « Fréquentation »
    expect(g.dispatch({ type: 'buyPrestige', node: 'frequentation' }).ok).toBe(true);
    expect(g.dispatch({ type: 'buyPrestige', node: 'frequentation' }).ok).toBe(true); // niveau 2 : 2 points
    expect(s.prestige!.points).toBe(7);
    expect(proBonus(s, 'arrivals')).toBeCloseTo(0.1, 6);
    expect(g.dispatch({ type: 'buyPrestige', node: 'prises' }).ok).toBe(true);
    expect(holdsPrice(s, 10_000)).toBe(9_400);
  });

  it('une nouvelle salle repart de zéro mais garde l’arbre, ses bonus de départ, et les points gagnés', () => {
    const tree = { capital: 2, loyer: 1, reputation: 2, humeur: 1, packs: 1, prises: 1 };
    const g = career({ level: 2, points: 3, earned: 20, tree });
    const s = g.state;
    expect(s.gym.money).toBe(Math.round(DIFFICULTIES.normal.startMoneyCents * 1.4));
    expect(s.gym.reputation.stars).toBeCloseTo(3.4, 6);
    expect(s.pros.packs.standard).toBeGreaterThanOrEqual(2);
    s.career.tier = CAREER.tiers.length;
    const next = nextPrestige(s);
    expect(next.level).toBe(3);
    expect(next.tree).toEqual(tree);
    expect(next.points).toBe(3 + prestigePointsFor(s));
  });

  it('l’arbre a un maximum', () => {
    const tree = Object.fromEntries(PRESTIGE_NODES.map((n) => [n.id, n.max]));
    expect(prestigeMaxed({ level: 9, points: 0, earned: 0, tree })).toBe(true);
    expect(prestigeBonus({ prestige: { level: 9, points: 0, earned: 0, tree } }, 'quickSet')).toBeLessThan(10);
  });
});
