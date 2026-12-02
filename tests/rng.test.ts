import { describe, expect, it } from 'vitest';
import { chance, createRng, nextFloat, nextInt, pick } from '../src/sim/rng';

const draws = (seed: number, n: number) => {
  const r = createRng(seed);
  return Array.from({ length: n }, () => nextFloat(r));
};

describe('RNG à graine (1.3)', () => {
  it('la même graine donne la même suite de 1 000 tirages', () => {
    expect(draws(1234, 1000)).toEqual(draws(1234, 1000));
  });

  it('deux graines différentes donnent des suites différentes', () => {
    expect(draws(1, 1000)).not.toEqual(draws(2, 1000));
  });

  it('les flottants sont dans [0, 1) et bien répartis', () => {
    const xs = draws(99, 10000);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...xs)).toBeLessThan(1);
    const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
    expect(mean).toBeGreaterThan(0.48);
    expect(mean).toBeLessThan(0.52);
  });

  it("l'état copié (sauvegarde) reprend exactement la même suite", () => {
    const r = createRng(7);
    for (let i = 0; i < 50; i++) nextFloat(r);
    const copy = JSON.parse(JSON.stringify(r));
    expect(Array.from({ length: 100 }, () => nextFloat(copy))).toEqual(Array.from({ length: 100 }, () => nextFloat(r)));
  });

  it('nextInt respecte ses bornes incluses et atteint chacune', () => {
    const r = createRng(5);
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i++) {
      const v = nextInt(r, 3, 8);
      expect(v).toBeGreaterThanOrEqual(3);
      expect(v).toBeLessThanOrEqual(8);
      seen.add(v);
    }
    expect([...seen].sort()).toEqual([3, 4, 5, 6, 7, 8]);
    expect(() => nextInt(r, 5, 1)).toThrow();
  });

  it('chance et pick', () => {
    const r = createRng(11);
    const hits = Array.from({ length: 10000 }, () => chance(r, 0.3)).filter(Boolean).length;
    expect(hits / 10000).toBeCloseTo(0.3, 1);
    expect(['a', 'b', 'c']).toContain(pick(r, ['a', 'b', 'c']));
    expect(() => pick(r, [])).toThrow();
  });
});
