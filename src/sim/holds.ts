import catalog from '../data/holds.json';
import { profilePoints, type Wall } from './building';
import type { GradeColor } from './grades';

/** Prises, inserts et stock. Toutes les distances sont en mètres. */

export type HoldType = 'bac' | 'reglette' | 'pince' | 'plat' | 'bidoigt' | 'mono' | 'inversee' | 'laterale' | 'macro' | 'pied';
export const HOLD_TYPES = Object.keys(catalog.types) as HoldType[];

export interface HoldModel {
  id: string;
  name: string;
  type: HoldType;
  size: 'XS' | 'S' | 'M' | 'L' | 'XL';
  widthCm: number;
  /** Difficulté propre de la prise, en crans de cotation (0 = bac franc). */
  grip: number;
  usage: 'both' | 'foot';
  priceCents: number;
}
export interface PackItem {
  model: string;
  qty: number;
}
export interface Pack {
  id: string;
  name: string;
  items: PackItem[];
  priceCents: number;
}

export const HOLD_TYPE_INFO = catalog.types as Record<HoldType, { label: string; en: string; description: string }>;
export const HOLD_MODELS = catalog.models as HoldModel[];
export const PACKS = catalog.packs as Pack[];
export const STARTER = catalog.starter as Partial<Record<GradeColor, PackItem[]>>;
const BY_ID = new Map(HOLD_MODELS.map((m) => [m.id, m]));

export function holdModel(id: string): HoldModel {
  const m = BY_ID.get(id);
  if (!m) throw new Error(`Modèle de prise inconnu : ${id}`);
  return m;
}

export function packValueCents(pack: Pack): number {
  return pack.items.reduce((s, it) => s + holdModel(it.model).priceCents * it.qty, 0);
}

// ---------------------------------------------------------------- Stock

/** Stock de prises propres, par modèle et couleur : clé « modèle:couleur ». */
export type HoldStock = Record<string, number>;
export const stockKey = (model: string, color: GradeColor) => `${model}:${color}`;

export function addToStock(stock: HoldStock, model: string, color: GradeColor, qty: number): void {
  const k = stockKey(model, color);
  const n = (stock[k] ?? 0) + qty;
  if (n > 0) stock[k] = n;
  else delete stock[k];
}

export function stockOf(stock: HoldStock, model: string, color: GradeColor): number {
  return stock[stockKey(model, color)] ?? 0;
}

export function starterStock(): HoldStock {
  const stock: HoldStock = {};
  for (const [color, items] of Object.entries(STARTER) as [GradeColor, PackItem[]][])
    for (const it of items) addToStock(stock, it.model, color, it.qty);
  return stock;
}

export function stockTotal(stock: HoldStock): number {
  return Object.values(stock).reduce((a, b) => a + b, 0);
}

// ---------------------------------------------------------------- Inserts

/** Grille d'inserts (écrous en T) : pas de 20 cm, rangées décalées. */
export const INSERT_STEP = 0.2;

export interface InsertRef {
  seg: number;
  ix: number;
  iy: number;
}

export function insertGrid(width: number, length: number): { nx: number; ny: number } {
  return { nx: Math.max(1, Math.floor(width / INSERT_STEP)), ny: Math.max(1, Math.floor(length / INSERT_STEP)) };
}

/** Position d'un insert dans son segment : u le long de la largeur (centré), s depuis le bas du segment. */
export function insertLocal(width: number, ix: number, iy: number): { u: number; s: number } {
  return {
    u: -width / 2 + INSERT_STEP / 2 + ix * INSERT_STEP + ((iy % 2) - 0.5) * (INSERT_STEP / 4),
    s: INSERT_STEP / 2 + iy * INSERT_STEP,
  };
}

export function isValidInsert(wall: Pick<Wall, 'width' | 'segments'>, ref: InsertRef): boolean {
  const seg = wall.segments[ref.seg];
  if (!seg || !Number.isInteger(ref.ix) || !Number.isInteger(ref.iy)) return false;
  const { nx, ny } = insertGrid(wall.width, seg.length);
  return ref.ix >= 0 && ref.ix < nx && ref.iy >= 0 && ref.iy < ny;
}

export interface WallPoint {
  /** Position sur la largeur (centrée). */
  u: number;
  /** Abscisse développée depuis le pied du pan (somme des segments). */
  s: number;
  /** Hauteur réelle au-dessus du sol. */
  y: number;
  /** Angle du segment (degrés). */
  angle: number;
}

export function insertPoint(wall: Pick<Wall, 'width' | 'segments'>, ref: InsertRef): WallPoint {
  const pts = profilePoints(wall.segments);
  const seg = wall.segments[ref.seg];
  if (!seg) throw new Error('Segment inexistant');
  const { u, s } = insertLocal(wall.width, ref.ix, ref.iy);
  const s0 = wall.segments.slice(0, ref.seg).reduce((a, x) => a + x.length, 0);
  const base = pts[ref.seg] as { y: number };
  return { u, s: s0 + s, y: base.y + s * Math.cos((seg.angle * Math.PI) / 180), angle: seg.angle };
}

/** Rayon d'encombrement d'une prise sur le mur. */
export function holdRadius(model: HoldModel): number {
  return model.widthCm / 200;
}
