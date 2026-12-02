/**
 * Générateur pseudo-aléatoire à graine (mulberry32).
 * L'état est un simple objet JSON : il est stocké dans GameState et donc sauvegardé,
 * ce qui rend toute la simulation reproductible (même graine = même partie).
 */
export interface RngState {
  s: number;
}

export function createRng(seed: number): RngState {
  return { s: seed >>> 0 };
}

/** Flottant dans [0, 1). Fait avancer l'état. */
export function nextFloat(r: RngState): number {
  r.s = (r.s + 0x6d2b79f5) >>> 0;
  let t = r.s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Entier dans [min, max] (bornes incluses). */
export function nextInt(r: RngState, min: number, max: number): number {
  if (max < min) throw new RangeError(`nextInt: max (${max}) < min (${min})`);
  return min + Math.floor(nextFloat(r) * (max - min + 1));
}

/** Vrai avec une probabilité p (0..1). */
export function chance(r: RngState, p: number): boolean {
  return nextFloat(r) < p;
}

export function pick<T>(r: RngState, items: readonly T[]): T {
  if (items.length === 0) throw new RangeError('pick: liste vide');
  return items[nextInt(r, 0, items.length - 1)] as T;
}

/** Tirage gaussien (Box-Muller). */
export function nextNormal(r: RngState, mean = 0, sd = 1): number {
  const u = Math.max(nextFloat(r), 1e-12);
  const v = nextFloat(r);
  return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** Tirage de Poisson (petites moyennes, méthode de Knuth). */
export function nextPoisson(r: RngState, lambda: number): number {
  if (lambda <= 0) return 0;
  const L = Math.exp(-lambda);
  let k = 0;
  let p = 1;
  do {
    k++;
    p *= nextFloat(r);
  } while (p > L);
  return k - 1;
}
