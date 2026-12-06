import balance from '../data/balance.json';
import type { GameState } from './state';
import { FLOORS, insideLevels, LEVEL_STRIDE, levelCount, levelOfZ, levelRect, stairsOf, type Floor, type FloorWork } from './levels';
import { ANNEXES } from './annexes';

/**
 * Construction de la salle : pans de mur (profils à segments), tapis, zones, accès.
 * Repère : x = largeur, z = profondeur du bâtiment, 1 unité = 1 m, origine au coin du fond à gauche.
 */

export type Rot = 0 | 1 | 2 | 3;
/** Un segment de pan, de bas en haut. angle / verticale : < 0 dalle, 0 vertical, > 0 dévers, 90 toit. */
export interface Segment {
  length: number;
  angle: number;
}
export interface WallSpec {
  /** Milieu du pied du pan (le bas de la face grimpable). */
  x: number;
  z: number;
  /** Orientation de la face grimpable : 0 → +z, 1 → +x, 2 → −z, 3 → −x. */
  rot: Rot;
  width: number;
  segments: Segment[];
  mats: boolean;
}
export interface Wall extends WallSpec {
  id: number;
  name: string;
  builtDay: number;
  wallCostCents: number;
  matsCostCents: number;
  /** Fermé au public (démontage, ouverture de nouveaux blocs). */
  closed?: boolean;
}

/** Décor posé contre un mur du bâtiment (brosses…) : purement esthétique. */
export type DecorType = 'brosses';
export const DECOR_TYPES: readonly DecorType[] = ['brosses'];
export interface DecorSpec {
  type: DecorType;
  /** Milieu du pied, contre le mur du bâtiment. */
  x: number;
  z: number;
  /** Face tournée vers la salle (même convention que les pans). */
  rot: Rot;
}
export interface Decor extends DecorSpec {
  id: number;
  costCents: number;
}
export const DECOR_DEFS = balance.decor as Record<DecorType, { label: string; costCents: number; widthM: number; depthM: number }>;

/** Définition d'une zone (base ou annexe). */
export function zoneDef(t: ZoneType): { label: string; costPerM2Cents: number; minAreaM2: number; max: number } {
  return ZONE_DEFS[t] ?? { label: t, costPerM2Cents: 0, minAreaM2: 1, max: 0 };
}

/** Zones de base, plus toutes les annexes décrites dans src/data/annexes/ (7.1). */
export type BaseZoneType = 'accueil' | 'vestiaire' | 'repos';
export type ZoneType = BaseZoneType | (string & {});
export const ZONE_TYPES: readonly BaseZoneType[] = ['accueil', 'vestiaire', 'repos'];
export interface ZoneSpec {
  type: ZoneType;
  /** Coin min (x, z) et dimensions, alignés sur les axes. */
  x: number;
  z: number;
  w: number;
  d: number;
}
export interface Zone extends ZoneSpec {
  id: number;
  costCents: number;
  /** Board LED : angle et bloc affiché. */
  board?: { angle: number; problem: number };
}

export interface Building {
  widthM: number;
  depthM: number;
  ceilingM: number;
  rentPerMonthCents: number;
  entrance: { x: number; z: number };
  /** Agrandissement en cours (7.5) : prêt au matin du jour indiqué. */
  extension?: { id: string; readyDay: number; startDay: number } | null;
  /** Agrandissements terminés. */
  extensionsDone?: string[];
  /** Étages (11.2), du 1er au dernier. */
  floors?: Floor[];
  /** Chantier d'étage en cours. */
  floorWork?: FloorWork | null;
}

export interface Rect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export const CONSTRUCTION = balance.construction;
export const ZONE_DEFS: Record<ZoneType, { label: string; costPerM2Cents: number; minAreaM2: number; max: number }> = {
  ...balance.zones,
  ...Object.fromEntries(Object.values(ANNEXES).map((a) => [a.id, { label: a.label, costPerM2Cents: a.costPerM2Cents, minAreaM2: a.minAreaM2, max: a.max }])),
};
export const ALLOWED_ANGLES: readonly number[] = CONSTRUCTION.angles;
export const ANGLE_LABELS: Record<number, string> = {
  [-10]: 'Dalle',
  0: 'Vertical',
  15: 'Dévers 15°',
  30: 'Dévers 30°',
  45: 'Dévers 45°',
  90: 'Toit',
};

const EPS = 1e-6;
const isMultiple = (x: number, step: number) => Math.abs(x / step - Math.round(x / step)) < 1e-6;
const m = (x: number) => `${(Math.round(x * 100) / 100).toLocaleString('fr-FR')} m`;

// ---------------------------------------------------------------- Profil

export interface ProfilePoint {
  /** Distance depuis le pied du pan, vers la salle (> 0) ou vers l'arrière (< 0). */
  v: number;
  y: number;
}

export function profilePoints(segments: readonly Segment[]): ProfilePoint[] {
  let v = 0;
  let y = 0;
  const pts: ProfilePoint[] = [{ v, y }];
  for (const s of segments) {
    const a = (s.angle * Math.PI) / 180;
    v += s.length * Math.sin(a);
    y += s.length * Math.cos(a);
    pts.push({ v: Math.abs(v) < EPS ? 0 : v, y: Math.abs(y) < EPS ? 0 : y });
  }
  return pts;
}

export interface ProfileMetrics {
  height: number;
  /** Longueur développée de la face (somme des segments). */
  length: number;
  vMin: number;
  vMax: number;
}

export function profileMetrics(segments: readonly Segment[]): ProfileMetrics {
  const pts = profilePoints(segments);
  return {
    height: Math.max(...pts.map((p) => p.y)),
    length: segments.reduce((s, x) => s + x.length, 0),
    vMin: Math.min(0, ...pts.map((p) => p.v)),
    vMax: Math.max(0, ...pts.map((p) => p.v)),
  };
}

export function describeProfile(segments: readonly Segment[]): string {
  return segments.map((s) => `${ANGLE_LABELS[s.angle] ?? `${s.angle}°`} ${m(s.length)}`).join(' → ');
}

// ---------------------------------------------------------------- Surfaces et coûts

export function wallSurfaceM2(spec: Pick<WallSpec, 'width' | 'segments'>): number {
  return spec.width * profileMetrics(spec.segments).length;
}

export function wallMatsAreaM2(spec: Pick<WallSpec, 'width' | 'segments'>): number {
  return spec.width * (profileMetrics(spec.segments).vMax + CONSTRUCTION.matMarginM);
}

export function wallCosts(spec: Pick<WallSpec, 'width' | 'segments'>): { wall: number; mats: number } {
  return {
    wall: Math.round(wallSurfaceM2(spec) * CONSTRUCTION.wallCostPerM2Cents),
    mats: Math.round(wallMatsAreaM2(spec) * CONSTRUCTION.matCostPerM2Cents),
  };
}

export function zoneCost(spec: Pick<ZoneSpec, 'type' | 'w' | 'd'>): number {
  return Math.round(spec.w * spec.d * zoneDef(spec.type).costPerM2Cents);
}

export function refundOf(cents: number): number {
  return Math.round(cents * CONSTRUCTION.demolitionRefund);
}

// ---------------------------------------------------------------- Géométrie au sol

/** Axes du pan : t le long de la largeur, n vers la salle (côté grimpeurs). */
export function wallFrame(rot: Rot): { tx: number; tz: number; nx: number; nz: number } {
  const a = (rot * Math.PI) / 2;
  const r = (x: number) => Math.round(x);
  return { tx: r(Math.cos(a)), tz: r(-Math.sin(a)), nx: r(Math.sin(a)), nz: r(Math.cos(a)) };
}

function localRect(spec: WallSpec, uMin: number, uMax: number, vMin: number, vMax: number): Rect {
  const f = wallFrame(spec.rot);
  const xs: number[] = [];
  const zs: number[] = [];
  for (const u of [uMin, uMax])
    for (const v of [vMin, vMax]) {
      xs.push(spec.x + f.tx * u + f.nx * v);
      zs.push(spec.z + f.tz * u + f.nz * v);
    }
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
}

/** Structure du pan (infranchissable). */
export function wallBlockedRect(spec: WallSpec): Rect {
  const { vMin } = profileMetrics(spec.segments);
  return localRect(spec, -spec.width / 2, spec.width / 2, vMin - CONSTRUCTION.structureDepthM, 0);
}

/** Volume total du pan : structure + espace sous le dévers. Aucun autre pan ne peut s'y trouver. */
export function wallFootprint(spec: WallSpec): Rect {
  const { vMin, vMax } = profileMetrics(spec.segments);
  return localRect(spec, -spec.width / 2, spec.width / 2, vMin - CONSTRUCTION.structureDepthM, vMax);
}

/** Zone de réception : sous le dévers + 2 m devant. */
export function wallMatsRect(spec: WallSpec): Rect {
  const { vMax } = profileMetrics(spec.segments);
  return localRect(spec, -spec.width / 2, spec.width / 2, 0, vMax + CONSTRUCTION.matMarginM);
}

export function zoneRect(z: ZoneSpec): Rect {
  return { minX: z.x, maxX: z.x + z.w, minZ: z.z, maxZ: z.z + z.d };
}

export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.minX < b.maxX - EPS && b.minX < a.maxX - EPS && a.minZ < b.maxZ - EPS && b.minZ < a.maxZ - EPS;
}

function rectInside(r: Rect, b: Building): boolean {
  return insideLevels(b, r);
}

/** Un escalier relie son niveau à l'étage du dessus : il faut l'étage, et la place pour arriver en haut. */
function stairsErrors(state: GameState, spec: ZoneSpec, ignoreId?: number): string[] {
  const out: string[] = [];
  const S = FLOORS.stairs;
  if (Math.min(spec.w, spec.d) < S.minWidthM - EPS || Math.max(spec.w, spec.d) < S.minLengthM - EPS)
    out.push(`Escalier : au moins ${S.minWidthM} m de large et ${S.minLengthM} m de long`);
  const L = levelOfZ(spec.z + EPS);
  const b = state.building;
  if (!b.floors?.[L]) return [...out, "Il faut un étage au-dessus pour poser un escalier"];
  const st = stairsOf({ ...spec, id: ignoreId ?? -1 });
  const up = levelRect(b, L + 1)!;
  const inside = (r: Rect, p: [number, number]) => p[0] > r.minX && p[0] < r.maxX && p[1] > r.minZ && p[1] < r.maxZ;
  if (!insideLevels(b, st.hole) || !inside(up, st.top)) out.push("L'escalier doit arriver sous l'étage");
  if (!inside(levelRect(b, L)!, st.bottom)) out.push("Il faut de la place au pied de l'escalier");
  for (const w of state.gym.walls) if (rectsOverlap(st.hole, wallFootprint(w)) || rectsOverlap(st.hole, wallMatsRect(w))) out.push(`La trémie gêne ${w.name}`);
  for (const z of state.gym.zones) if (z.id !== ignoreId && rectsOverlap(st.hole, zoneRect(z))) out.push(`La trémie gêne la zone ${zoneDef(z.type).label}`);
  return out;
}

/** Les trémies d'escalier (au-dessus de chaque escalier) ne se construisent pas. */
function overlapsStairwell(state: GameState, r: Rect, ignoreZoneId?: number): boolean {
  return state.gym.zones.some((z) => z.type === 'escalier' && z.id !== ignoreZoneId && rectsOverlap(r, stairsOf(z).hole));
}

function containsPoint(r: Rect, x: number, z: number): boolean {
  return x > r.minX + EPS && x < r.maxX - EPS && z > r.minZ + EPS && z < r.maxZ - EPS;
}

export function decorRect(d: DecorSpec): Rect {
  const def = DECOR_DEFS[d.type];
  return localRect({ x: d.x, z: d.z, rot: d.rot, width: def.widthM, segments: [], mats: false }, -def.widthM / 2, def.widthM / 2, 0, def.depthM);
}

/** Place un décor contre le mur du bâtiment le plus proche du point visé, sur la grille de 0,5 m. */
export function snapDecor(b: Building, type: DecorType, p: { x: number; z: number }): DecorSpec {
  const half = DECOR_DEFS[type].widthM / 2;
  const along = (v: number, max: number) => Math.max(half, Math.min(max - half, Math.round(v * 2) / 2));
  const d = [p.z, p.x, b.depthM - p.z, b.widthM - p.x];
  const rot = d.indexOf(Math.min(...d)) as Rot;
  if (rot === 0) return { type, x: along(p.x, b.widthM), z: 0, rot };
  if (rot === 1) return { type, x: 0, z: along(p.z, b.depthM), rot };
  if (rot === 2) return { type, x: along(p.x, b.widthM), z: b.depthM, rot };
  return { type, x: b.widthM, z: along(p.z, b.depthM), rot };
}

// ---------------------------------------------------------------- Fusion de pans (12.12)

/**
 * Un pan posé juste à côté d'un pan identique (même profil, même orientation, tapis pareils, bout à bout)
 * le prolonge au lieu d'en faire un deuxième. Renvoie le pan à agrandir et le décalage des inserts
 * (en colonnes) quand on l'agrandit par la gauche ; null si la fusion n'est pas possible.
 */
export function mergeCandidate(state: GameState, spec: WallSpec): { wall: Wall; shift: number; x: number; z: number } | null {
  const f = wallFrame(spec.rot);
  const same = (a: Segment[], b: Segment[]) => a.length === b.length && a.every((s, i) => s.angle === b[i]!.angle && Math.abs(s.length - b[i]!.length) < EPS);
  for (const w of state.gym.walls) {
    if (w.rot !== spec.rot || w.mats !== spec.mats || !same(w.segments, spec.segments) || w.closed) continue;
    const dx = spec.x - w.x;
    const dz = spec.z - w.z;
    const along = dx * f.tx + dz * f.tz;
    const across = dx * f.nx + dz * f.nz;
    if (Math.abs(across) > EPS || Math.abs(Math.abs(along) - (w.width + spec.width) / 2) > EPS) continue;
    if (w.width + spec.width > CONSTRUCTION.maxWallWidthM + EPS) continue;
    // Agrandi par la gauche : les prises gardent leur place si le décalage tombe sur la grille d'inserts
    const cols = along < 0 ? spec.width / 0.2 : 0;
    if (Math.abs(cols - Math.round(cols)) > 1e-6) continue;
    const half = (along > 0 ? spec.width : -spec.width) / 2;
    return { wall: w, shift: Math.round(cols), x: w.x + f.tx * half, z: w.z + f.tz * half };
  }
  return null;
}

// ---------------------------------------------------------------- Validation

export function validateWallSpec(state: GameState, spec: WallSpec, ignoreId?: number): string[] {
  const C = CONSTRUCTION;
  const errors: string[] = [];
  if (!isMultiple(spec.x, 0.5) || !isMultiple(spec.z, 0.5)) errors.push('Position hors de la grille');
  if (spec.width < C.minWallWidthM || spec.width > C.maxWallWidthM || !isMultiple(spec.width, 0.5))
    errors.push(`Largeur entre ${C.minWallWidthM} et ${C.maxWallWidthM} m (par pas de 0,5 m)`);
  if (spec.segments.length < 1 || spec.segments.length > C.maxSegments) errors.push(`Un pan a de 1 à ${C.maxSegments} segments`);
  for (const s of spec.segments) {
    if (!ALLOWED_ANGLES.includes(s.angle)) errors.push(`Angle non disponible : ${s.angle}°`);
    if (s.length < C.minSegmentM - EPS || s.length > C.maxSegmentM + EPS || !isMultiple(s.length, 0.1))
      errors.push(`Segment de ${C.minSegmentM} à ${C.maxSegmentM} m (par pas de 0,1 m)`);
  }
  if (spec.segments[0]?.angle === 90) errors.push('Un pan ne peut pas commencer par un toit');
  if (errors.length) return errors;

  const b = state.building;
  const { height } = profileMetrics(spec.segments);
  const maxH = Math.min(C.maxBoulderHeightM, b.ceilingM);
  if (height > maxH + EPS) errors.push(`Trop haut : ${m(height)} (max ${m(maxH)} en bloc)`);

  const fp = wallFootprint(spec);
  const mats = wallMatsRect(spec);
  if (!rectInside(fp, b)) errors.push('Le pan dépasse du bâtiment');
  else if (!rectInside(mats, b)) errors.push(`Pas assez de place devant le pan pour les tapis (${m(C.matMarginM)})`);

  for (const w of state.gym.walls) {
    if (w.id === ignoreId) continue;
    const wfp = wallFootprint(w);
    if (rectsOverlap(fp, wfp)) errors.push(`Chevauche ${w.name}`);
    else if (rectsOverlap(fp, wallMatsRect(w))) errors.push(`Empiète sur les tapis de ${w.name}`);
    else if (rectsOverlap(mats, wfp)) errors.push(`Les tapis empiètent sur ${w.name}`);
  }
  for (const z of state.gym.zones) {
    const zr = zoneRect(z);
    if (rectsOverlap(fp, zr) || rectsOverlap(mats, zr)) errors.push(`Chevauche la zone ${zoneDef(z.type).label}`);
  }
  for (const d of state.gym.decor)
    if (rectsOverlap(fp, decorRect(d)) || rectsOverlap(mats, decorRect(d))) errors.push(`Chevauche des ${DECOR_DEFS[d.type].label.toLowerCase()}`);
  if (overlapsStairwell(state, fp) || overlapsStairwell(state, mats)) errors.push("Au-dessus de la trémie d'un escalier");
  const e = entranceCell(b);
  if (containsPoint(wallBlockedRect(spec), e.x, e.z)) errors.push("Bloque l'entrée");
  return [...new Set(errors)];
}

export function validateDecor(state: GameState, spec: DecorSpec, ignoreId?: number): string[] {
  if (!DECOR_DEFS[spec.type]) return ['Décor inconnu'];
  const errors: string[] = [];
  const r = decorRect(spec);
  if (!rectInside(r, state.building)) errors.push('Hors du bâtiment');
  for (const w of state.gym.walls)
    if (rectsOverlap(r, wallFootprint(w)) || rectsOverlap(r, wallMatsRect(w))) errors.push(`Gêne ${w.name}`);
  for (const z of state.gym.zones) if (rectsOverlap(r, zoneRect(z))) errors.push(`Dans la zone ${zoneDef(z.type).label}`);
  for (const d of state.gym.decor) if (d.id !== ignoreId && rectsOverlap(r, decorRect(d))) errors.push('Il y a déjà quelque chose ici');
  if (overlapsStairwell(state, r)) errors.push("Au-dessus de la trémie d'un escalier");
  const e = state.building.entrance;
  if (rectsOverlap(r, { minX: e.x - 1.5, maxX: e.x + 1.5, minZ: e.z - 1.5, maxZ: e.z + 0.5 })) errors.push("Devant l'entrée");
  return [...new Set(errors)];
}

export function validateZone(state: GameState, spec: ZoneSpec, ignoreId?: number): string[] {
  const def = zoneDef(spec.type);
  if (!def) return ['Type de zone inconnu'];
  const errors: string[] = [];
  if (![spec.x, spec.z, spec.w, spec.d].every((v) => isMultiple(v, 0.5))) errors.push('Zone hors de la grille');
  else if (spec.w < 1 || spec.d < 1) errors.push('Trop petit : glisse sur au moins 1 × 1 m');
  const minSide = (ANNEXES[spec.type] as { minSideM?: number } | undefined)?.minSideM;
  if (minSide && Math.min(spec.w, spec.d) < minSide - EPS) errors.push(`${def.label} : ${minSide} m minimum de chaque côté`);
  if (spec.w * spec.d < def.minAreaM2 - EPS) errors.push(`${def.label} : ${def.minAreaM2} m² minimum`);
  if (state.gym.zones.filter((z) => z.type === spec.type && z.id !== ignoreId).length >= def.max)
    errors.push(def.max === 1 ? `Il y a déjà un ${def.label.toLowerCase()}` : `${def.max} ${def.label.toLowerCase()} maximum`);
  const r = zoneRect(spec);
  if (!rectInside(r, state.building)) errors.push('La zone dépasse du bâtiment');
  for (const w of state.gym.walls)
    if (rectsOverlap(r, wallFootprint(w)) || rectsOverlap(r, wallMatsRect(w))) errors.push(`Chevauche ${w.name}`);
  for (const z of state.gym.zones) if (z.id !== ignoreId && rectsOverlap(r, zoneRect(z))) errors.push(`Chevauche la zone ${zoneDef(z.type).label}`);
  if (overlapsStairwell(state, r, ignoreId)) errors.push("Au-dessus de la trémie d'un escalier");
  if (spec.type === 'escalier') errors.push(...stairsErrors(state, spec, ignoreId));
  for (const d of state.gym.decor) if (rectsOverlap(r, decorRect(d))) errors.push(`Chevauche des ${DECOR_DEFS[d.type].label.toLowerCase()}`);
  return [...new Set(errors)];
}

// ---------------------------------------------------------------- Accès (circulation)

export const NAV_CELL = 0.5;

export function entranceCell(b: Building): { x: number; z: number } {
  const ix = Math.min(Math.floor(b.entrance.x / NAV_CELL), Math.round(b.widthM / NAV_CELL) - 1);
  const iz = Math.min(Math.floor(b.entrance.z / NAV_CELL), Math.round(b.depthM / NAV_CELL) - 1);
  return { x: (ix + 0.5) * NAV_CELL, z: (iz + 0.5) * NAV_CELL };
}

export interface NavMap {
  nx: number;
  nz: number;
  reachable: Uint8Array;
}

/** Cases de 0,5 m atteignables à pied depuis l'entrée (les structures des pans bloquent). */
/** Grille de 0,5 m : 1 = case occupée par la structure d'un pan. */
export function blockedGrid(state: GameState): { nx: number; nz: number; blocked: Uint8Array; portals: [number, number][] } {
  const b = state.building;
  const levels = levelCount(b);
  const nx = Math.round(b.widthM / NAV_CELL);
  const nz = Math.round(((levels - 1) * LEVEL_STRIDE + b.depthM) / NAV_CELL);
  const blocked = new Uint8Array(nx * nz);
  const blocks = state.gym.walls.map(wallBlockedRect);
  const stairs = state.gym.zones.filter((z) => z.type === 'escalier').map(stairsOf);
  // Étages : hors des niveaux, sur les marches et dans les trémies, on ne marche pas
  for (const s of stairs) blocks.push(s.rect, s.hole);
  const lrects = Array.from({ length: levels }, (_, L) => levelRect(b, L)!);
  for (let iz = 0; iz < nz; iz++)
    for (let ix = 0; ix < nx; ix++) {
      const cx = (ix + 0.5) * NAV_CELL;
      const cz = (iz + 0.5) * NAV_CELL;
      const inLevel = levels === 1 || lrects.some((r) => cx > r.minX && cx < r.maxX && cz > r.minZ && cz < r.maxZ);
      if (!inLevel || blocks.some((r) => containsPoint(r, cx, cz))) blocked[iz * nx + ix] = 1;
    }
  const cellOf = (x: number, z: number) => Math.max(0, Math.min(nz - 1, Math.floor(z / NAV_CELL))) * nx + Math.max(0, Math.min(nx - 1, Math.floor(x / NAV_CELL)));
  const portals: [number, number][] = [];
  for (const s of stairs) {
    const a = cellOf(s.bottom[0], s.bottom[1]);
    const c = cellOf(s.top[0], s.top[1]);
    if (!blocked[a] && !blocked[c]) portals.push([a, c]);
  }
  return { nx, nz, blocked, portals };
}

export function computeNav(state: GameState): NavMap {
  const b = state.building;
  const { nx, nz, blocked, portals } = blockedGrid(state);
  const reachable = new Uint8Array(nx * nz);
  const links = new Map<number, number[]>();
  for (const [a, c] of portals) {
    links.set(a, [...(links.get(a) ?? []), c]);
    links.set(c, [...(links.get(c) ?? []), a]);
  }
  const e = entranceCell(b);
  const start = Math.floor(e.z / NAV_CELL) * nx + Math.floor(e.x / NAV_CELL);
  if (blocked[start]) return { nx, nz, reachable };
  const queue = [start];
  reachable[start] = 1;
  while (queue.length) {
    const c = queue.pop() as number;
    const ix = c % nx;
    const iz = (c - ix) / nx;
    const next = [ix > 0 && c - 1, ix < nx - 1 && c + 1, iz > 0 && c - nx, iz < nz - 1 && c + nx, ...(links.get(c) ?? [])];
    for (const n of next)
      if (n !== false && !blocked[n] && !reachable[n]) {
        reachable[n] = 1;
        queue.push(n);
      }
  }
  return { nx, nz, reachable };
}

export function isRectReachable(nav: NavMap, r: Rect): boolean {
  for (let iz = 0; iz < nav.nz; iz++)
    for (let ix = 0; ix < nav.nx; ix++) {
      if (!nav.reachable[iz * nav.nx + ix]) continue;
      if (containsPoint(r, (ix + 0.5) * NAV_CELL, (iz + 0.5) * NAV_CELL)) return true;
    }
  return false;
}

// ---------------------------------------------------------------- Conformité et ouverture

export function wallIssues(state: GameState, wall: Wall, nav: NavMap = computeNav(state)): string[] {
  const issues: string[] = [];
  if (wall.closed) issues.push('Fermé (ouverture)');
  if (!wall.mats) issues.push('Pas de tapis');
  if (profileMetrics(wall.segments).height > CONSTRUCTION.maxBoulderHeightM + EPS) issues.push('Trop haut pour du bloc');
  if (!isRectReachable(nav, wallMatsRect(wall))) issues.push("Inaccessible depuis l'entrée");
  return issues;
}

/** Un pan non conforme reste fermé au public (les clients ne pourront pas y grimper). */
export function isWallOpenToPublic(state: GameState, wall: Wall, nav?: NavMap): boolean {
  return wallIssues(state, wall, nav).length === 0;
}

export function gymStatus(state: GameState): { canOpen: boolean; reasons: string[] } {
  const nav = computeNav(state);
  const reasons: string[] = [];
  const accueil = state.gym.zones.find((z) => z.type === 'accueil');
  if (!accueil) reasons.push('Il manque un accueil');
  else if (!isRectReachable(nav, zoneRect(accueil))) reasons.push("L'accueil n'est pas accessible depuis l'entrée");
  if (!state.gym.walls.some((w) => isWallOpenToPublic(state, w, nav))) reasons.push('Aucun pan conforme (tapis, accès)');
  if (state.finance?.bankrupt) reasons.push('Faillite');
  return { canOpen: reasons.length === 0, reasons };
}

export function nextWallName(state: GameState): string {
  const used = new Set(state.gym.walls.map((w) => w.name));
  let n = 1;
  while (used.has(`Pan ${n}`)) n++;
  return `Pan ${n}`;
}
