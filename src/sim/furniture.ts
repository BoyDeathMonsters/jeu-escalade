import { rectsOverlap, wallMatsRect, zoneRect, type Rect, type ZoneSpec } from './building';
import { ANNEXES, isAnnex } from './annexes';
import type { GameState } from './state';

/**
 * Mobilier des zones, calculé à partir de leur position (partagé par le rendu et la simulation) :
 * les clients s'assoient sur les vraies places et contournent les meubles.
 *
 * Coin repos, selon l'endroit où on le pose :
 * - collé aux tapis : un banc face aux blocs, avec des casiers à chaussons sous l'assise ;
 * - contre un mur du bâtiment : banc le long du mur et une plante ;
 * - au milieu de la salle : un îlot (jardinière au centre, bancs dos à dos de chaque côté).
 */
export type RestLayoutKind = 'mats' | 'wall' | 'island';

export type ItemKind = 'desk' | 'chair' | 'borne' | 'tripods' | 'banner' | 'lockers' | 'bench' | 'planter' | 'plant' | 'prefab';

/**
 * Bibliothèque d'objets des annexes (7.1) : un fichier JSON d'annexe les place par leur nom.
 * w × d = emprise au sol ; solid = on le contourne ; spots = places des clients, en repère local.
 */
export const PREFABS: Record<string, { w: number; d: number; solid: boolean; spots: [number, number][] }> = {
  counter: { w: 2.2, d: 0.6, solid: true, spots: [[-0.6, 0.75], [0, 0.75], [0.6, 0.75]] },
  tableSet: { w: 1.2, d: 1.2, solid: true, spots: [[-0.6, 0], [0.6, 0], [0, 0.6]] },
  rack: { w: 1.6, d: 0.8, solid: true, spots: [[-0.4, 0.85], [0.4, 0.85]] },
  bike: { w: 0.6, d: 1.2, solid: true, spots: [[0, 0.05]] },
  mat: { w: 0.8, d: 1.9, solid: false, spots: [[0, 0]] },
  shelf: { w: 1.2, d: 0.45, solid: true, spots: [[0, 0.65]] },
  kidsWall: { w: 2.4, d: 0.5, solid: true, spots: [[-0.7, 0.8], [0, 0.8], [0.7, 0.8]] },
  toys: { w: 0.8, d: 0.8, solid: true, spots: [[0, 0.7]] },
  // Board LED : structure à l'arrière, panneau 3,6 m, tapis devant ; boîtier au bord des tapis (1re place)
  board: { w: 3.9, d: 4.6, solid: false, spots: [[1.55, 1.75], [-1.2, 1.6], [0, 1.6], [-0.4, 2.0]] },
  sauna: { w: 2.0, d: 2.0, solid: false, spots: [[-0.45, -0.55], [0.45, -0.55]] },
  plant: { w: 0.5, d: 0.5, solid: true, spots: [] },
};

/** Meuble posé au sol. Repère local : x = largeur, z = profondeur, tourné de `facing` (0 = face vers +z). */
export interface Item {
  kind: ItemKind;
  x: number;
  z: number;
  w: number;
  d: number;
  facing: number;
  /** Banc : casiers à chaussons sous l'assise. */
  cubbies?: boolean;
  /** Objet de la bibliothèque (annexes). */
  prefab?: string;
  /** On le contourne (false : tapis de yoga, intérieur du sauna…). */
  solid?: boolean;
}

/** Place (assise ou debout) avec le regard. */
export interface Seat {
  x: number;
  z: number;
  facing: number;
  /** Objet utilisé à cette place (vélo, rack, tapis…), pour la posture. */
  prefab?: string;
}

export interface ZoneLayout {
  kind?: RestLayoutKind;
  items: Item[];
  /** Places assises (bancs du coin repos). */
  seats: Seat[];
  /** Où se mettre debout pour utiliser la zone (devant le comptoir, devant les casiers). */
  spots: Seat[];
}

export const SEAT_HEIGHT = 0.45;
const SEAT_SPACING = 0.7;
const BENCH_DEPTH = 0.45;

type Side = 'minX' | 'maxX' | 'minZ' | 'maxZ';
/** Regard vers l'extérieur de la zone, pour chaque bord. */
const OUT: Record<Side, number> = { minX: -Math.PI / 2, maxX: Math.PI / 2, minZ: Math.PI, maxZ: 0 };

/** Direction (x, z) d'un regard. */
export function dirOf(facing: number): [number, number] {
  return [Math.round(Math.sin(facing) * 1e6) / 1e6, Math.round(Math.cos(facing) * 1e6) / 1e6];
}

/** Emprise au sol d'un meuble. */
export function itemRect(it: Item): Rect {
  const [fx] = dirOf(it.facing);
  const turned = Math.abs(fx) > 0.5;
  const hw = (turned ? it.d : it.w) / 2;
  const hd = (turned ? it.w : it.d) / 2;
  return { minX: it.x - hw, maxX: it.x + hw, minZ: it.z - hd, maxZ: it.z + hd };
}

/** Point du repère d'un meuble (u le long de la largeur, v vers l'avant) en monde. */
function local(cx: number, cz: number, facing: number, u: number, v: number): [number, number] {
  const [fx, fz] = dirOf(facing);
  // Axe de la largeur : perpendiculaire au regard (x local).
  return [cx + fz * u + fx * v, cz - fx * u + fz * v];
}

/** Bord de la zone collé (à moins de 0,5 m) à des tapis, le plus long contact d'abord. */
function matsSide(state: GameState, r: Rect): Side | null {
  let best: { side: Side; len: number } | null = null;
  for (const w of state.gym.walls) {
    if (!w.mats) continue;
    const m = wallMatsRect(w);
    const ox = Math.min(r.maxX, m.maxX) - Math.max(r.minX, m.minX);
    const oz = Math.min(r.maxZ, m.maxZ) - Math.max(r.minZ, m.minZ);
    const near = (a: number, b: number) => Math.abs(a - b) <= 0.5 + 1e-6;
    const cands: [Side, boolean, number][] = [
      ['minX', near(r.minX, m.maxX), oz],
      ['maxX', near(r.maxX, m.minX), oz],
      ['minZ', near(r.minZ, m.maxZ), ox],
      ['maxZ', near(r.maxZ, m.minZ), ox],
    ];
    for (const [side, ok, len] of cands) if (ok && len > 0.5 && (!best || len > best.len)) best = { side, len };
  }
  return best?.side ?? null;
}

function buildingSide(state: GameState, r: Rect): Side | null {
  const b = state.building;
  const e = 1e-6;
  const sides: [Side, boolean, number][] = [
    ['minZ', r.minZ <= e, r.maxX - r.minX],
    ['maxZ', r.maxZ >= b.depthM - e, r.maxX - r.minX],
    ['minX', r.minX <= e, r.maxZ - r.minZ],
    ['maxX', r.maxX >= b.widthM - e, r.maxZ - r.minZ],
  ];
  const ok = sides.filter((s) => s[1]).sort((a, c) => c[2] - a[2]);
  return ok[0]?.[0] ?? null;
}

/** Centre d'un meuble de profondeur `depth` collé au bord `side` (avec un retrait). */
function alongSide(r: Rect, side: Side, inset: number, depth: number): { x: number; z: number; len: number } {
  const alongX = side === 'minZ' || side === 'maxZ';
  const len = alongX ? r.maxX - r.minX : r.maxZ - r.minZ;
  const c = alongX ? (r.minX + r.maxX) / 2 : (r.minZ + r.maxZ) / 2;
  const off = inset + depth / 2;
  const pos = side === 'minX' ? r.minX + off : side === 'maxX' ? r.maxX - off : side === 'minZ' ? r.minZ + off : r.maxZ - off;
  return alongX ? { x: c, z: pos, len } : { x: pos, z: c, len };
}

function bench(x: number, z: number, len: number, facing: number, cubbies = false): Item {
  return { kind: 'bench', x, z, w: len, d: BENCH_DEPTH, facing, cubbies };
}

/** Places assises d'un banc. */
export function benchSeats(b: Item): Seat[] {
  const n = Math.max(1, Math.floor(b.w / SEAT_SPACING));
  return Array.from({ length: n }, (_, i) => {
    const [x, z] = local(b.x, b.z, b.facing, (i - (n - 1) / 2) * SEAT_SPACING, 0);
    return { x, z, facing: b.facing };
  });
}

function restItems(state: GameState, r: Rect): { kind: RestLayoutKind; items: Item[] } {
  const mats = matsSide(state, r);
  if (mats) {
    // Face aux blocs : le banc regarde les tapis.
    const p = alongSide(r, mats, 0.15, BENCH_DEPTH);
    return { kind: 'mats', items: [bench(p.x, p.z, Math.min(4, Math.max(0.8, p.len - 0.4)), OUT[mats], true)] };
  }
  const wall = buildingSide(state, r);
  if (wall) {
    const p = alongSide(r, wall, 0.1, BENCH_DEPTH);
    const len = Math.min(4, Math.max(0.8, p.len - 1.2));
    const facing = OUT[wall] + Math.PI;
    // Banc décalé d'un côté, plante de l'autre.
    const [bx, bz] = local(p.x, p.z, facing, -(p.len - len) / 2 + 0.2, 0);
    const [px, pz] = local(p.x, p.z, facing, p.len / 2 - 0.4, 0.1);
    return {
      kind: 'wall',
      items: [bench(bx, bz, len, facing), { kind: 'plant', x: px, z: pz, w: 0.5, d: 0.5, facing }],
    };
  }
  const w = r.maxX - r.minX;
  const d = r.maxZ - r.minZ;
  const alongX = w >= d;
  const cx = (r.minX + r.maxX) / 2;
  const cz = (r.minZ + r.maxZ) / 2;
  const len = Math.min(3.5, Math.max(0.8, (alongX ? w : d) - 0.6));
  const off = 0.25 + BENCH_DEPTH / 2 + 0.02;
  const items: Item[] = alongX
    ? [{ kind: 'planter', x: cx, z: cz, w: len, d: 0.5, facing: 0 }, bench(cx, cz - off, len, Math.PI), bench(cx, cz + off, len, 0)]
    : [{ kind: 'planter', x: cx, z: cz, w: len, d: 0.5, facing: Math.PI / 2 }, bench(cx - off, cz, len, -Math.PI / 2), bench(cx + off, cz, len, Math.PI / 2)];
  return { kind: 'island', items };
}

/** Accueil : comptoir face au côté de l'entrée, chaise derrière, borne, pot de trépieds, kakémono. */
function deskItems(state: GameState, zone: ZoneSpec): { items: Item[]; spots: Seat[] } {
  const r = zoneRect(zone);
  const alongX = zone.w >= zone.d;
  const L = alongX ? zone.w : zone.d;
  const cx = (r.minX + r.maxX) / 2;
  const cz = (r.minZ + r.maxZ) / 2;
  const e = state.building.entrance;
  // Le devant du comptoir (côté clients) regarde vers l'entrée.
  const facing = alongX ? (e.z >= cz ? 0 : Math.PI) : e.x >= cx ? Math.PI / 2 : -Math.PI / 2;
  const len = Math.min(2.4, L - 1.4);
  const at = (u: number, v: number) => local(cx, cz, facing, u, v);
  const it = (kind: ItemKind, u: number, v: number, w: number, d: number, f = facing): Item => {
    const [x, z] = at(u, v);
    return { kind, x, z, w, d, facing: f };
  };
  const items: Item[] = [
    it('desk', 0, 0, len, 0.65),
    it('chair', -len / 6, -0.62, 0.5, 0.5, facing),
    it('borne', len / 2 + 0.45, 0.1, 0.35, 0.35),
    it('tripods', -len / 2 - 0.35, 0.2, 0.45, 0.45),
    it('banner', len / 2 + 0.45, -0.45, 0.6, 0.3),
  ];
  const spots = [-len / 4, 0, len / 4].map((u) => {
    const [x, z] = at(u, 0.85);
    return { x, z, facing: facing + Math.PI };
  });
  return { items, spots };
}

/** Places du personnel d'accueil derrière le comptoir : une assise (chaise), une debout. */
export function deskStaffSpots(state: GameState, zone: ZoneSpec): Seat[] {
  const r = zoneRect(zone);
  const alongX = zone.w >= zone.d;
  const L = alongX ? zone.w : zone.d;
  const cx = (r.minX + r.maxX) / 2;
  const cz = (r.minZ + r.maxZ) / 2;
  const e = state.building.entrance;
  const facing = alongX ? (e.z >= cz ? 0 : Math.PI) : e.x >= cx ? Math.PI / 2 : -Math.PI / 2;
  const len = Math.min(2.4, L - 1.4);
  const [x1, z1] = local(cx, cz, facing, -len / 6, -0.62);
  const [x2, z2] = local(cx, cz, facing, len / 6, -0.55);
  return [
    { x: x1, z: z1, facing, prefab: 'chair' },
    { x: x2, z: z2, facing },
  ];
}

/** Vestiaires : rangée de casiers le long d'un grand côté (de préférence contre un mur), banc en face. */
function lockerItems(state: GameState, zone: ZoneSpec): { items: Item[]; spots: Seat[] } {
  const r = zoneRect(zone);
  const alongX = zone.w >= zone.d;
  const sides: Side[] = alongX ? ['minZ', 'maxZ'] : ['minX', 'maxX'];
  const wall = buildingSide(state, r);
  const side = wall && sides.includes(wall) ? wall : sides[0]!;
  const facing = OUT[side] + Math.PI; // les portes regardent l'intérieur de la zone
  const S = alongX ? zone.d : zone.w;
  const p = alongSide(r, side, 0.05, 0.5);
  const n = Math.max(2, Math.floor((p.len - 0.4) / 0.55));
  const items: Item[] = [{ kind: 'lockers', x: p.x, z: p.z, w: n * 0.55, d: 0.5, facing }];
  if (S >= 2) {
    const [bx, bz] = local(p.x, p.z, facing, 0, S - 0.55 - 0.25 - 0.3);
    items.push(bench(bx, bz, Math.min(2, p.len - 0.6), facing + Math.PI));
  }
  const reach = Math.min(0.75, S - 0.55 - 0.3);
  const spots = [-0.35, -0.1, 0.15, 0.4].map((k) => {
    const [x, z] = local(p.x, p.z, facing, k * n * 0.55, 0.25 + reach);
    return { x, z, facing: facing + Math.PI };
  });
  return { items, spots };
}

/** Annexe : objets du fichier JSON, placés en proportion de la zone et répétés tant qu'ils rentrent. */
function annexItems(zone: ZoneSpec): { items: Item[]; spots: Seat[] } {
  const def = ANNEXES[zone.type];
  const items: Item[] = [];
  const spots: Seat[] = [];
  if (!def) return { items, spots };
  const r = zoneRect(zone);
  for (const p of def.furniture) {
    const pf = PREFABS[p.prefab];
    if (!pf) continue;
    const facing = ((p.rot ?? 0) * Math.PI) / 180;
    const x0 = r.minX + p.at[0] * zone.w;
    const z0 = r.minZ + p.at[1] * zone.d;
    const [dx, dz] = p.repeat ?? [0, 0];
    for (let iz = 0; iz < (dz > 0 ? 20 : 1); iz++)
      for (let ix = 0; ix < (dx > 0 ? 20 : 1); ix++) {
        const it: Item = { kind: 'prefab', prefab: p.prefab, x: x0 + ix * dx, z: z0 + iz * dz, w: pf.w, d: pf.d, facing, solid: pf.solid };
        // Un objet qui ne rentre pas dans le sens prévu est tourné d'un quart de tour (zone en largeur)
        const inside = (x: Item) => {
          const q = itemRect(x);
          return q.minX >= r.minX - 1e-6 && q.maxX <= r.maxX + 1e-6 && q.minZ >= r.minZ - 1e-6 && q.maxZ <= r.maxZ + 1e-6;
        };
        if (ix === 0 && iz === 0 && !inside(it)) {
          const turned = { ...it, facing: facing + Math.PI / 2, x: (r.minX + r.maxX) / 2, z: (r.minZ + r.maxZ) / 2 };
          const centered = { ...it, x: (r.minX + r.maxX) / 2, z: (r.minZ + r.maxZ) / 2 };
          if (!inside(centered) && inside(turned)) Object.assign(it, turned);
        }
        const ir = itemRect(it);
        if (ir.minX < r.minX - 1e-6 || ir.maxX > r.maxX + 1e-6 || ir.minZ < r.minZ - 1e-6 || ir.maxZ > r.maxZ + 1e-6) {
          if (ix === 0 && iz === 0 && !items.some((x) => x.prefab === p.prefab)) {
            // Même un seul ne rentre pas : on le recentre dans la zone
            it.x = Math.min(Math.max(it.x, r.minX + (ir.maxX - ir.minX) / 2), r.maxX - (ir.maxX - ir.minX) / 2);
            it.z = Math.min(Math.max(it.z, r.minZ + (ir.maxZ - ir.minZ) / 2), r.maxZ - (ir.maxZ - ir.minZ) / 2);
          } else continue;
        }
        if (items.some((o) => rectsOverlap(itemRect(o), itemRect(it)))) continue;
        items.push(it);
        if (p.use)
          for (const [u, v] of pf.spots) {
            const [x, z] = local(it.x, it.z, it.facing, u, v);
            if (x < r.minX + 0.15 || x > r.maxX - 0.15 || z < r.minZ + 0.15 || z > r.maxZ - 0.15) continue;
            // On regarde l'objet (ou, sur un tapis, dans son sens)
            // On regarde l'objet ; dessus (vélo) ou sur un tapis, dans son sens
            const on = Math.hypot(u, v) < 0.2;
            const look = on ? it.facing + (p.prefab === 'bike' ? Math.PI : 0) : Math.atan2(it.x - x, it.z - z);
            spots.push({ x, z, facing: look, prefab: p.prefab });
          }
      }
  }
  return { items, spots };
}

export function zoneLayout(state: GameState, zone: ZoneSpec): ZoneLayout {
  if (isAnnex(zone.type)) return { ...annexItems(zone), seats: [] };
  if (zone.type === 'accueil') return { ...deskItems(state, zone), seats: [] };
  if (zone.type === 'vestiaire') return { ...lockerItems(state, zone), seats: [] };
  if (zone.type === 'escalier') return { items: [], seats: [], spots: [] }; // les marches sont dessinées à part
  const { kind, items } = restItems(state, zoneRect(zone));
  return { kind, items, seats: items.filter((i) => i.kind === 'bench').flatMap(benchSeats), spots: [] };
}

/** Disposition du coin repos (gardé pour l'affichage). */
export function restLayout(state: GameState, zone: ZoneSpec): ZoneLayout {
  return zoneLayout(state, zone);
}

export function restSeats(state: GameState): Seat[] {
  return state.gym.zones.filter((z) => z.type === 'repos').flatMap((z) => zoneLayout(state, z).seats);
}

/** Emprises de tous les meubles de la salle (pour les placer et marcher autour). */
export function furnitureRects(state: GameState): Rect[] {
  return state.gym.zones.flatMap((z) => zoneLayout(state, z).items.filter((i) => i.solid !== false).map(itemRect));
}
