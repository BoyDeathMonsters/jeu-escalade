import { blockedGrid, NAV_CELL } from './building';
import { furnitureRects } from './furniture';
import { LEVEL_STRIDE, levelOfZ } from './levels';
import type { GameState } from './state';

/** Longueur de marche d'un escalier (une volée, en mètres « à plat »). */
export const STAIRS_COST = 6;

/** Déplacements à pied : A* sur la grille de 0,5 m (8 directions, sans couper les coins). */

export type Point = [number, number];

export class NavGrid {
  readonly nx: number;
  readonly nz: number;
  private readonly blocked: Uint8Array;
  /** Escaliers (11.3) : passages d'une case à une autre (d'un niveau à l'autre), dans les deux sens. */
  private readonly links = new Map<number, number[]>();

  constructor(state: GameState) {
    const g = blockedGrid(state);
    this.nx = g.nx;
    this.nz = g.nz;
    this.blocked = g.blocked;
    // Les meubles (comptoir, casiers, bancs…) se contournent : case bloquée si son centre est dessous.
    for (const r of furnitureRects(state)) {
      const iz0 = Math.max(0, Math.floor(r.minZ / NAV_CELL - 0.5));
      const iz1 = Math.min(this.nz - 1, Math.ceil(r.maxZ / NAV_CELL));
      const ix0 = Math.max(0, Math.floor(r.minX / NAV_CELL - 0.5));
      const ix1 = Math.min(this.nx - 1, Math.ceil(r.maxX / NAV_CELL));
      for (let iz = iz0; iz <= iz1; iz++)
        for (let ix = ix0; ix <= ix1; ix++) {
          const x = (ix + 0.5) * NAV_CELL;
          const z = (iz + 0.5) * NAV_CELL;
          if (x > r.minX && x < r.maxX && z > r.minZ && z < r.maxZ) this.blocked[iz * this.nx + ix] = 1;
        }
    }
    for (const [a, c] of g.portals) {
      this.links.set(a, [...(this.links.get(a) ?? []), c]);
      this.links.set(c, [...(this.links.get(c) ?? []), a]);
    }
  }

  cellOf(x: number, z: number): number {
    const ix = Math.max(0, Math.min(this.nx - 1, Math.floor(x / NAV_CELL)));
    const iz = Math.max(0, Math.min(this.nz - 1, Math.floor(z / NAV_CELL)));
    return iz * this.nx + ix;
  }

  center(c: number): Point {
    const ix = c % this.nx;
    return [(ix + 0.5) * NAV_CELL, ((c - ix) / this.nx + 0.5) * NAV_CELL];
  }

  isFree(c: number): boolean {
    return c >= 0 && c < this.nx * this.nz && !this.blocked[c];
  }

  /** Case libre la plus proche (recherche en anneaux). */
  nearestFree(x: number, z: number): number {
    const c0 = this.cellOf(x, z);
    if (this.isFree(c0)) return c0;
    const ix0 = c0 % this.nx;
    const iz0 = (c0 - ix0) / this.nx;
    for (let r = 1; r < Math.max(this.nx, this.nz); r++)
      for (let dz = -r; dz <= r; dz++)
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          const ix = ix0 + dx;
          const iz = iz0 + dz;
          if (ix < 0 || iz < 0 || ix >= this.nx || iz >= this.nz) continue;
          const c = iz * this.nx + ix;
          if (this.isFree(c)) return c;
        }
    return c0;
  }

  /**
   * Chemin de (from) à (to) : liste de points en mètres, du départ exclu à l'arrivée exacte incluse.
   * Renvoie null si l'arrivée est inaccessible.
   */
  path(from: Point, to: Point): Point[] | null {
    const start = this.nearestFree(from[0], from[1]);
    const goal = this.nearestFree(to[0], to[1]);
    if (start === goal) return [to];
    const n = this.nx * this.nz;
    const g = new Float64Array(n).fill(Infinity);
    const came = new Int32Array(n).fill(-1);
    const closed = new Uint8Array(n);
    const [gx, gz] = this.center(goal);
    const h = (c: number) => {
      const [x, z] = this.center(c);
      const dx = Math.abs(x - gx);
      const dz = Math.abs((z % LEVEL_STRIDE) - (gz % LEVEL_STRIDE));
      return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz);
    };
    // File de priorité simple (tas binaire)
    const heap: [number, number][] = [];
    const push = (f: number, c: number) => {
      heap.push([f, c]);
      let i = heap.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if ((heap[p] as [number, number])[0] <= f) break;
        [heap[i], heap[p]] = [heap[p] as [number, number], heap[i] as [number, number]];
        i = p;
      }
    };
    const pop = (): number => {
      const top = heap[0] as [number, number];
      const last = heap.pop() as [number, number];
      if (heap.length) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          const l = 2 * i + 1;
          const r = l + 1;
          let m = i;
          if (l < heap.length && (heap[l] as [number, number])[0] < (heap[m] as [number, number])[0]) m = l;
          if (r < heap.length && (heap[r] as [number, number])[0] < (heap[m] as [number, number])[0]) m = r;
          if (m === i) break;
          [heap[i], heap[m]] = [heap[m] as [number, number], heap[i] as [number, number]];
          i = m;
        }
      }
      return top[1];
    };
    g[start] = 0;
    push(h(start), start);
    while (heap.length) {
      const c = pop();
      if (closed[c]) continue;
      if (c === goal) break;
      closed[c] = 1;
      const ix = c % this.nx;
      const iz = (c - ix) / this.nx;
      for (let dz = -1; dz <= 1; dz++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dz) continue;
          const jx = ix + dx;
          const jz = iz + dz;
          if (jx < 0 || jz < 0 || jx >= this.nx || jz >= this.nz) continue;
          const nb = jz * this.nx + jx;
          if (!this.isFree(nb) || closed[nb]) continue;
          if (dx && dz && (!this.isFree(iz * this.nx + jx) || !this.isFree(jz * this.nx + ix))) continue;
          const cost = (g[c] as number) + (dx && dz ? Math.SQRT2 : 1) * NAV_CELL;
          if (cost < (g[nb] as number)) {
            g[nb] = cost;
            came[nb] = c;
            push(cost + h(nb), nb);
          }
        }
      // Escalier : on passe d'un niveau à l'autre
      for (const nb of this.links.get(c) ?? []) {
        if (closed[nb] || !this.isFree(nb)) continue;
        const cost = (g[c] as number) + STAIRS_COST;
        if (cost < (g[nb] as number)) {
          g[nb] = cost;
          came[nb] = c;
          push(cost + h(nb), nb);
        }
      }
    }
    if (g[goal] === Infinity) return null;
    const cells: number[] = [];
    for (let c = goal; c !== start && c !== -1; c = came[c] as number) cells.push(c);
    cells.reverse();
    // Ne garder que les changements de direction
    const pts: Point[] = [];
    for (let i = 0; i < cells.length - 1; i++) {
      const a = this.center(cells[i - 1] ?? start);
      const b = this.center(cells[i] as number);
      const c = this.center(cells[i + 1] as number);
      const jump = (p: Point, q: Point) => Math.abs(q[1] - p[1]) > 2 * NAV_CELL || Math.abs(q[0] - p[0]) > 2 * NAV_CELL;
      if (jump(a, b) || jump(b, c) || Math.sign(b[0] - a[0]) !== Math.sign(c[0] - b[0]) || Math.sign(b[1] - a[1]) !== Math.sign(c[1] - b[1])) pts.push(b);
    }
    pts.push(to);
    return pts;
  }
}

/** Longueur d'un morceau de chemin : un escalier compte pour sa volée, pas pour l'écart entre les niveaux. */
function segLength(a: Point, b: Point): number {
  return levelOfZ(a[1]) !== levelOfZ(b[1]) ? STAIRS_COST : Math.hypot(b[0] - a[0], b[1] - a[1]);
}

export function pathLength(from: Point, path: Point[]): number {
  let len = 0;
  let prev = from;
  for (const p of path) {
    len += segLength(prev, p);
    prev = p;
  }
  return len;
}

/**
 * Position le long d'un chemin après une distance parcourue. Dans un escalier, le point reste dans le plan
 * du niveau de départ et `lift` dit de combien d'étages on est monté (fraction, négative en descendant).
 */
export function pointAlong(from: Point, path: Point[], dist: number): { p: Point; heading: number; lift?: number } {
  let prev = from;
  let left = Math.max(0, dist);
  for (const p of path) {
    const seg = segLength(prev, p);
    if (left <= seg && seg > 0) {
      const k = left / seg;
      const dl = levelOfZ(p[1]) - levelOfZ(prev[1]);
      if (dl) {
        const q: Point = [p[0], p[1] - dl * LEVEL_STRIDE];
        return { p: [prev[0] + (q[0] - prev[0]) * k, prev[1] + (q[1] - prev[1]) * k], heading: Math.atan2(q[0] - prev[0], q[1] - prev[1]), lift: dl * k };
      }
      return { p: [prev[0] + (p[0] - prev[0]) * k, prev[1] + (p[1] - prev[1]) * k], heading: Math.atan2(p[0] - prev[0], p[1] - prev[1]) };
    }
    left -= seg;
    prev = p;
  }
  const last = path[path.length - 1] ?? from;
  const before = path[path.length - 2] ?? from;
  return { p: last, heading: Math.atan2(last[0] - before[0], last[1] - before[1]) };
}
