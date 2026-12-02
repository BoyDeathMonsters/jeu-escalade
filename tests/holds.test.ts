import { describe, expect, it } from 'vitest';
import { Game } from '../src/sim/game';
import {
  HOLD_MODELS,
  HOLD_TYPES,
  insertPoint,
  isValidInsert,
  PACKS,
  packValueCents,
  starterStock,
  stockOf,
  stockTotal,
} from '../src/sim/holds';

describe('Catalogue de prises (3.1)', () => {
  it('au moins 30 prises sur 10 types', () => {
    expect(HOLD_MODELS.length).toBeGreaterThanOrEqual(30);
    expect(HOLD_TYPES).toHaveLength(10);
    for (const t of HOLD_TYPES) expect(HOLD_MODELS.some((m) => m.type === t)).toBe(true);
  });

  it('chaque entrée respecte le schéma', () => {
    const ids = new Set<string>();
    for (const m of HOLD_MODELS) {
      expect(m.id, m.id).toMatch(/^[a-z0-9-]+$/);
      expect(ids.has(m.id), `doublon ${m.id}`).toBe(false);
      ids.add(m.id);
      expect(m.name.length, m.id).toBeGreaterThan(1);
      expect(HOLD_TYPES, m.id).toContain(m.type);
      expect(['XS', 'S', 'M', 'L', 'XL'], m.id).toContain(m.size);
      expect(m.widthCm, m.id).toBeGreaterThanOrEqual(3);
      expect(m.widthCm, m.id).toBeLessThanOrEqual(60);
      expect(m.grip, m.id).toBeGreaterThanOrEqual(-1);
      expect(m.grip, m.id).toBeLessThanOrEqual(10);
      expect(['both', 'foot'], m.id).toContain(m.usage);
      expect(Number.isInteger(m.priceCents), m.id).toBe(true);
    }
  });

  it('prix réalistes : pieds 3–8 €, prises de main 10–150 €, macros 150–400 €', () => {
    for (const m of HOLD_MODELS) {
      const [lo, hi] = m.type === 'pied' ? [300, 800] : m.type === 'macro' ? [15_000, 40_000] : [1_000, 15_000];
      expect(m.priceCents, m.id).toBeGreaterThanOrEqual(lo);
      expect(m.priceCents, m.id).toBeLessThanOrEqual(hi);
    }
  });

  it('les packs utilisent des prises existantes et sont moins chers qu’à l’unité', () => {
    for (const p of PACKS) {
      expect(packValueCents(p), p.id).toBeGreaterThan(p.priceCents);
      for (const it of p.items) expect(HOLD_MODELS.some((m) => m.id === it.model), it.model).toBe(true);
    }
  });

  it('le pack de départ offert contient 80 prises', () => {
    expect(stockTotal(starterStock())).toBe(80);
    expect(stockTotal(Game.create(1).state.gym.holdStock)).toBe(80);
  });
});

describe('Achat de prises et stock (3.3)', () => {
  it('acheter débite l’argent et ajoute au stock', () => {
    const game = Game.create(1);
    const before = game.state.gym.money;
    expect(game.dispatch({ type: 'buyHolds', model: 'bac-l', color: 'violet', qty: 5 }).ok).toBe(true);
    expect(stockOf(game.state.gym.holdStock, 'bac-l', 'violet')).toBe(5);
    expect(game.state.gym.money).toBe(before - 5 * 3800);
    expect(game.dispatch({ type: 'buyPack', pack: 'pack-pieds', color: 'violet' }).ok).toBe(true);
    expect(stockOf(game.state.gym.holdStock, 'pied-xs', 'violet')).toBe(15);
    expect(game.state.gym.money).toBe(before - 5 * 3800 - 9900);
  });

  it('impossible sans fonds, et quantités ou modèles invalides refusés', () => {
    const game = Game.create(1);
    game.state.gym.money = 5000;
    const res = game.dispatch({ type: 'buyHolds', model: 'macro-dual', color: 'bleu', qty: 1 });
    expect(res.ok).toBe(false);
    expect(stockOf(game.state.gym.holdStock, 'macro-dual', 'bleu')).toBe(0);
    expect(game.dispatch({ type: 'buyPack', pack: 'pack-mixte', color: 'bleu' }).ok).toBe(false);
    expect(game.dispatch({ type: 'buyHolds', model: 'bac-l', color: 'bleu', qty: 0 }).ok).toBe(false);
    expect(game.dispatch({ type: 'buyHolds', model: 'inconnue', color: 'bleu', qty: 1 }).ok).toBe(false);
    expect(game.state.gym.money).toBe(5000);
  });
});

describe('Inserts', () => {
  const vertical = { width: 4, segments: [{ length: 4, angle: 0 }] };
  const devers = { width: 4, segments: [{ length: 1.8, angle: 0 }, { length: 2.8, angle: 30 }] };

  it('grille de 20 cm, rangées décalées, bornée par le segment', () => {
    const p0 = insertPoint(vertical, { seg: 0, ix: 0, iy: 0 });
    expect(p0.u).toBeCloseTo(-1.925, 9);
    expect(p0.s).toBeCloseTo(0.1, 9);
    expect(p0.y).toBeCloseTo(0.1, 9);
    expect(isValidInsert(vertical, { seg: 0, ix: 19, iy: 19 })).toBe(true);
    expect(isValidInsert(vertical, { seg: 0, ix: 20, iy: 0 })).toBe(false);
    expect(isValidInsert(vertical, { seg: 1, ix: 0, iy: 0 })).toBe(false);
  });

  it('sur un dévers, la hauteur réelle tient compte de l’angle', () => {
    const p = insertPoint(devers, { seg: 1, ix: 5, iy: 10 });
    expect(p.s).toBeCloseTo(1.8 + 2.1, 6);
    expect(p.y).toBeCloseTo(1.8 + 2.1 * Math.cos(Math.PI / 6), 6);
    expect(p.angle).toBe(30);
  });
});
