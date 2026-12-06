import balance from '../data/balance.json';
import type { Building, Rect, Zone } from './building';
import type { GameState } from './state';

/**
 * Étages (11.2–11.5). Pour garder toute la simulation en 2D, chaque niveau a sa propre bande du plan :
 * le niveau L occupe z ∈ [L × LEVEL_STRIDE, L × LEVEL_STRIDE + profondeur]. Les pans, zones et clients
 * d'un étage ont donc des coordonnées « virtuelles » ; l'affichage les remonte à la bonne hauteur.
 * Un escalier relie deux niveaux par un « passage » (portail) dans la grille de déplacement.
 */
export const LEVEL_STRIDE = 100;
export const FLOORS = balance.floors;
const EPS = 1e-6;

export interface Floor {
  /** Largeur de l'étage, depuis x = 0 (il ne dépasse jamais le niveau du dessous). */
  widthM: number;
}

/** Chantier d'étage : un nouvel étage, ou l'agrandissement d'un étage existant. */
export interface FloorWork {
  level: number;
  widthM: number;
  readyDay: number;
}

export function levelOfZ(z: number): number {
  return z >= LEVEL_STRIDE - 1 ? Math.floor((z + 1) / LEVEL_STRIDE) : 0;
}

export function levelCount(b: Building): number {
  return 1 + (b.floors?.length ?? 0);
}

/** Surface totale de plancher (tous niveaux), pour l'énergie et le ménage. */
export function buildingArea(b: Building): number {
  return b.widthM * b.depthM + (b.floors ?? []).reduce((a, f) => a + f.widthM * b.depthM, 0);
}

/** Hauteur d'un niveau au-dessus du sol (plafond + dalle). */
export function floorHeight(b: Pick<Building, 'ceilingM'>): number {
  return b.ceilingM + FLOORS.slabM;
}

/** Emprise d'un niveau dans le plan virtuel. */
export function levelRect(b: Building, level: number): Rect | null {
  if (level === 0) return { minX: 0, maxX: b.widthM, minZ: 0, maxZ: b.depthM };
  const f = b.floors?.[level - 1];
  if (!f) return null;
  const z0 = level * LEVEL_STRIDE;
  return { minX: 0, maxX: f.widthM, minZ: z0, maxZ: z0 + b.depthM };
}

/** Un rectangle du plan virtuel tient-il entièrement dans un niveau ? */
export function insideLevels(b: Building, r: Rect): boolean {
  const L = levelOfZ(r.minZ + EPS);
  const lr = levelRect(b, L);
  return !!lr && r.minX >= lr.minX - EPS && r.minZ >= lr.minZ - EPS && r.maxX <= lr.maxX + EPS && r.maxZ <= lr.maxZ + EPS;
}

/** Position réelle (x, hauteur, z) d'un point du plan virtuel. */
export function toWorld(b: Pick<Building, 'ceilingM'>, x: number, z: number): { x: number; y: number; z: number; level: number } {
  const L = levelOfZ(z);
  return { x, y: L * floorHeight(b), z: z - L * LEVEL_STRIDE, level: L };
}

// ---------------------------------------------------------------- Escaliers

export interface Stairs {
  zoneId: number;
  level: number;
  /** Rectangle de l'escalier (niveau du bas) et sa trémie (niveau du haut). */
  rect: Rect;
  hole: Rect;
  /** Pied et haut de l'escalier, dans le plan virtuel. */
  bottom: [number, number];
  top: [number, number];
  /** Longueur de la volée (m). */
  length: number;
  /** Sens de la montée dans le plan : vers +x ou +z. */
  along: 'x' | 'z';
}

export function stairsOf(zone: Pick<Zone, 'id' | 'x' | 'z' | 'w' | 'd'>): Stairs {
  const level = levelOfZ(zone.z + EPS);
  const rect = { minX: zone.x, maxX: zone.x + zone.w, minZ: zone.z, maxZ: zone.z + zone.d };
  const hole = { ...rect, minZ: rect.minZ + LEVEL_STRIDE, maxZ: rect.maxZ + LEVEL_STRIDE };
  const along = zone.d >= zone.w ? 'z' : 'x';
  const cx = zone.x + zone.w / 2;
  const cz = zone.z + zone.d / 2;
  const off = 0.25;
  return along === 'z'
    ? { zoneId: zone.id, level, rect, hole, along, length: zone.d, bottom: [cx, rect.minZ - off], top: [cx, rect.maxZ + off + LEVEL_STRIDE] }
    : { zoneId: zone.id, level, rect, hole, along, length: zone.w, bottom: [rect.minX - off, cz], top: [rect.maxX + off, cz + LEVEL_STRIDE] };
}

export function allStairs(state: GameState): Stairs[] {
  return state.gym.zones.filter((z) => z.type === 'escalier').map(stairsOf);
}
