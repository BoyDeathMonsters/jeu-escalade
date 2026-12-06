import { describe, expect, it } from 'vitest';
import { deserialize, serialize } from '../src/save/save';
import type { Segment } from '../src/sim/building';
import { Game } from '../src/sim/game';
import { colorForGrade, defaultGradeScale, type GradeColor } from '../src/sim/grades';
import { INSERT_STEP, stockOf } from '../src/sim/holds';
import { checkBloc, estimatedColorOf, type HoldRole } from '../src/sim/setting';

const W = 4;

/** Insert le plus proche d'un point (u centré, s depuis le bas du segment). */
function insertAt(u: number, s: number) {
  const iy = Math.round((s - INSERT_STEP / 2) / INSERT_STEP);
  const ix = Math.round((u + W / 2 - INSERT_STEP / 2 - ((iy % 2) - 0.5) * (INSERT_STEP / 4)) / INSERT_STEP);
  return { ix, iy };
}

function setup(segments: Segment[] = [{ length: 4, angle: 0 }]) {
  const game = Game.create(1, { day: 0, minute: 600 });
  const res = game.dispatch({ type: 'buildWall', spec: { x: 4, z: 0.5, rot: 0, width: W, segments, mats: true } });
  if (!res.ok) throw new Error(res.reason);
  return { game, wallId: res.id as number };
}

function bloc(game: Game, wallId: number, color: GradeColor) {
  const res = game.dispatch({ type: 'createBloc', wallId, color });
  if (!res.ok) throw new Error(res.reason);
  return res.id as number;
}

function place(game: Game, blocId: number, model: string, u: number, s: number, role?: HoldRole, seg = 0) {
  const res = game.dispatch({ type: 'placeHold', blocId, model, seg, ...insertAt(u, s), role });
  if (!res.ok) throw new Error(`${model} @ ${u},${s} : ${res.reason}`);
  return res.id as number;
}

const blocOf = (game: Game, id: number) => game.state.gym.blocs.find((b) => b.id === id)!;

/** Bloc de bacs bien espacés, avec des pieds, sur le pan vertical. */
function jugBloc(game: Game, wallId: number, color: GradeColor = 'jaune') {
  const id = bloc(game, wallId, color);
  place(game, id, 'bac-l', 0, 1.1, 'start');
  place(game, id, 'bac-l', 0.6, 1.7);
  place(game, id, 'bac-l', 0, 2.3);
  place(game, id, 'bac-m', 0.6, 2.9);
  place(game, id, 'bac-xl', 0, 3.5, 'top');
  for (const s of [0.5, 1.1, 1.7, 2.3]) place(game, id, 'pied-m', s === 1.1 ? 1.2 : -0.6, s);
  return id;
}

describe('Créer un bloc (3.4, 3.5)', () => {
  it('chaque prise posée sort du stock, prend la couleur du bloc et s’accroche à un insert', () => {
    const { game, wallId } = setup();
    const id = bloc(game, wallId, 'jaune');
    expect(blocOf(game, id)).toMatchObject({ name: 'Jaune 1', status: 'draft', color: 'jaune' });
    const before = stockOf(game.state.gym.holdStock, 'bac-l', 'jaune');
    const h = place(game, id, 'bac-l', 0, 1.1);
    const p = place(game, id, 'pied-m', -0.6, 0.5);
    expect(stockOf(game.state.gym.holdStock, 'bac-l', 'jaune')).toBe(before - 1);
    const holds = game.state.gym.holds;
    expect(holds.find((x) => x.id === h)).toMatchObject({ color: 'jaune', role: 'hand', seg: 0 });
    expect(holds.find((x) => x.id === p)?.role).toBe('foot'); // une prise de pied est un pied par défaut
    expect(game.dispatch({ type: 'removeHold', id: h }).ok).toBe(true);
    expect(stockOf(game.state.gym.holdStock, 'bac-l', 'jaune')).toBe(before);
  });

  it('placements refusés : insert occupé, trop proche, hors du pan, plus de stock', () => {
    const { game, wallId } = setup();
    game.dispatch({ type: 'buyHolds', model: 'macro-bac', color: 'jaune', qty: 1 });
    const id = bloc(game, wallId, 'jaune');
    place(game, id, 'macro-bac', 0, 2);
    const at = (u: number, s: number, model = 'bac-l') => game.dispatch({ type: 'placeHold', blocId: id, model, seg: 0, ...insertAt(u, s) });
    expect(at(0, 2)).toEqual({ ok: false, reason: 'Insert déjà occupé' });
    const close = at(0.2, 2);
    expect(close.ok).toBe(false);
    expect(!close.ok && close.reason).toBe('Trop proche de « Macro à bac » (20 cm)');
    expect(game.dispatch({ type: 'placeHold', blocId: id, model: 'bac-l', seg: 0, ix: 25, iy: 0 })).toEqual({ ok: false, reason: "Pas d'insert à cet endroit" });
    expect(at(0, 3, 'macro-dual')).toEqual({ ok: false, reason: 'Plus de « Macro dual-tex » jaune en stock' });
  });

  it('terminer le bloc l’ouvre et fige sa cotation ; on ne modifie plus un bloc ouvert sans le rouvrir', () => {
    const { game, wallId } = setup();
    const id = jugBloc(game, wallId);
    expect(game.dispatch({ type: 'finishBloc', id })).toEqual({ ok: true });
    expect(blocOf(game, id).status).toBe('open');
    expect(blocOf(game, id).gradeIdx).not.toBeNull();
    const res = game.dispatch({ type: 'placeHold', blocId: id, model: 'bac-m', seg: 0, ...insertAt(-1, 3) });
    expect(res).toEqual({ ok: false, reason: 'Rouvre le bloc pour le modifier' });
    game.dispatch({ type: 'reopenBloc', id });
    expect(blocOf(game, id).status).toBe('draft');
  });

  it('un seul top : marquer un nouveau top rétrograde l’ancien en prise de main', () => {
    const { game, wallId } = setup();
    const id = jugBloc(game, wallId);
    const other = game.state.gym.holds.find((h) => h.blocId === id && h.model === 'bac-m')!;
    game.dispatch({ type: 'setHoldRole', id: other.id, role: 'top' });
    const tops = game.state.gym.holds.filter((h) => h.blocId === id && h.role === 'top');
    expect(tops.map((t) => t.id)).toEqual([other.id]);
  });

  it('démonter un bloc ou démolir le pan rend toutes les prises au stock', () => {
    const { game, wallId } = setup();
    const total = () => Object.values(game.state.gym.holdStock).reduce((a, b) => a + b, 0);
    const start = total();
    const a = jugBloc(game, wallId);
    expect(total()).toBe(start - 9);
    game.dispatch({ type: 'removeBloc', id: a });
    expect(total()).toBe(start);
    jugBloc(game, wallId);
    game.dispatch({ type: 'demolishWall', id: wallId });
    expect(total()).toBe(start);
    expect(game.state.gym.blocs).toEqual([]);
    expect(game.state.gym.holds).toEqual([]);
  });
});

describe('Cotation (3.6)', () => {
  it('un bloc de bacs sur mur vertical est estimé jaune ou vert', () => {
    const { game, wallId } = setup();
    const check = checkBloc(game.state, blocOf(game, jugBloc(game, wallId)));
    expect(check.errors).toEqual([]);
    expect(['jaune', 'vert']).toContain(check.estimatedColor);
  });

  it('un bloc de réglettes en dévers à 30° est estimé noir ou violet', () => {
    const { game, wallId } = setup([{ length: 4.6, angle: 30 }]);
    game.dispatch({ type: 'buyPack', pack: 'pack-reglettes', color: 'noir' });
    const id = bloc(game, wallId, 'noir');
    place(game, id, 'reg-m', 0, 1.1, 'start');
    place(game, id, 'reg-m', 0.3, 1.7);
    place(game, id, 'reg-s', 0, 2.3);
    place(game, id, 'reg-s', 0.3, 2.9);
    place(game, id, 'reg-s', 0, 3.5);
    place(game, id, 'reg-l', 0.3, 4.1, 'top');
    for (const s of [0.5, 1.1, 1.7, 2.3, 2.9]) place(game, id, 'pied-xs', s === 1.1 || s === 2.3 ? -0.7 : 0.9, s);
    const check = checkBloc(game.state, blocOf(game, id));
    expect(check.errors).toEqual([]);
    expect(['noir', 'violet']).toContain(check.estimatedColor);
  });

  it('l’éditeur avertit si la couleur choisie ne correspond pas à l’estimation', () => {
    const { game, wallId } = setup();
    game.dispatch({ type: 'buyPack', pack: 'pack-bacs', color: 'noir' });
    game.dispatch({ type: 'buyPack', pack: 'pack-pieds', color: 'noir' });
    const id = bloc(game, wallId, 'noir');
    place(game, id, 'bac-l', 0, 1.1, 'start');
    place(game, id, 'bac-l', 0.6, 1.7);
    place(game, id, 'bac-m', 0, 2.3);
    place(game, id, 'bac-xl', 0.6, 2.9, 'top');
    place(game, id, 'pied-m', -0.6, 0.9);
    const { warnings } = checkBloc(game.state, blocOf(game, id));
    expect(warnings.some((w) => /plus facile qu'un noir/.test(w))).toBe(true);
  });
});

describe('Validations (3.7)', () => {
  it('départ et top obligatoires, au moins 3 prises', () => {
    const { game, wallId } = setup();
    const id = bloc(game, wallId, 'jaune');
    place(game, id, 'bac-l', 0, 1.1);
    expect(checkBloc(game.state, blocOf(game, id)).errors).toEqual([
      'Un bloc a au moins 3 prises',
      'Marque au moins une prise de départ (D)',
      'Marque la prise de top (T)',
    ]);
    expect(game.dispatch({ type: 'finishBloc', id }).ok).toBe(false);
  });

  it('top inatteignable, top qui n’est pas le plus haut, départ trop haut', () => {
    const { game, wallId } = setup();
    const id = bloc(game, wallId, 'jaune');
    place(game, id, 'bac-l', 0, 1.1, 'start');
    place(game, id, 'bac-l', 0.4, 1.5);
    place(game, id, 'bac-xl', 0, 3.7, 'top');
    const errs = checkBloc(game.state, blocOf(game, id)).errors;
    expect(errs).toHaveLength(1);
    expect(errs[0]).toMatch(/^Top inatteignable : 2,\d+ m depuis la prise précédente$/);

    const id2 = bloc(game, wallId, 'jaune');
    place(game, id2, 'bac-m', -1.4, 2.5, 'start');
    place(game, id2, 'bac-m', -1.4, 3.1, 'top');
    place(game, id2, 'bac-l', -1, 3.7);
    expect(checkBloc(game.state, blocOf(game, id2)).errors).toEqual([
      'Départ trop haut (2,5 m) : un départ se prend depuis le sol',
      'Le top doit être la prise de main la plus haute',
    ]);
  });

  it('un grand jeté en haut du pan est signalé comme chute dangereuse', () => {
    const { game, wallId } = setup();
    const id = bloc(game, wallId, 'jaune');
    place(game, id, 'bac-l', 0, 1.1, 'start');
    place(game, id, 'bac-l', 0.4, 1.7);
    place(game, id, 'bac-m', 0, 2.3);
    place(game, id, 'bac-xl', 0, 3.7, 'top');
    place(game, id, 'pied-m', -0.6, 0.7);
    const { errors, warnings } = checkBloc(game.state, blocOf(game, id));
    expect(errors).toEqual([]);
    expect(warnings).toContain('Jeté à 3,7 m de haut : chute dangereuse');
  });
});

describe('Échelle de couleurs (3.8)', () => {
  it('modifier une tranche reclasse les blocs existants, et la sauvegarde conserve l’échelle', () => {
    const { game, wallId } = setup();
    const id = jugBloc(game, wallId, 'jaune');
    game.dispatch({ type: 'finishBloc', id });
    const b = blocOf(game, id);
    const scale = game.state.gym.gradeScale;
    expect(estimatedColorOf(scale, b)).toBe(colorForGrade(defaultGradeScale(), b.gradeIdx!));

    const harsh = { ...scale, jaune: b.gradeIdx! }; // le jaune monte jusqu'à la cotation du bloc
    expect(game.dispatch({ type: 'setGradeScale', scale: harsh })).toEqual({ ok: true });
    expect(estimatedColorOf(game.state.gym.gradeScale, b)).toBe('jaune');

    const loaded = deserialize(serialize(game.state));
    expect(loaded.gym.gradeScale).toEqual(harsh);
  });

  it('une échelle incohérente est refusée', () => {
    const { game } = setup();
    const bad = { ...game.state.gym.gradeScale, vert: 0 };
    expect(game.dispatch({ type: 'setGradeScale', scale: bad }).ok).toBe(false);
  });
});

describe('Ouverture simplifiée (12.7)', () => {
  const setup = () => {
    const g = Game.create(3, { day: 0, minute: 8 * 60 }, 'normal', { mode: 'libre', budgetCents: 100_000_000 });
    const w = g.dispatch({ type: 'buildWall', spec: { x: 5, z: 0.5, rot: 0, width: 6, segments: [{ length: 4.2, angle: 0 }], mats: true } });
    expect(w.ok).toBe(true);
    for (const p of ['pack-mixte', 'pack-pieds']) for (const c of ['vert', 'rouge'] as const) g.dispatch({ type: 'buyPack', pack: p, color: c });
    return { g, wallId: g.state.gym.walls[0]!.id };
  };

  it('mode rapide : un bloc ouvert de la couleur demandée, prises prises dans le stock', () => {
    const { g, wallId } = setup();
    const before = Object.values(g.state.gym.holdStock).reduce((a, b) => a + b, 0);
    const res = g.dispatch({ type: 'quickSetBloc', wallId, color: 'vert' });
    expect(res.ok).toBe(true);
    const b = g.state.gym.blocs.find((x) => x.id === (res as { id: number }).id)!;
    expect(b.status).toBe('open');
    expect(b.color).toBe('vert');
    const used = g.state.gym.holds.filter((h) => h.blocId === b.id).length;
    expect(Object.values(g.state.gym.holdStock).reduce((a, b) => a + b, 0)).toBe(before - used);
  });

  it('mode guidé : les prises prévues se posent d’un clic chacune, puis le bloc s’ouvre', () => {
    const { g, wallId } = setup();
    const res = g.dispatch({ type: 'startGuidedBloc', wallId, color: 'rouge' });
    expect(res.ok).toBe(true);
    const b = g.state.gym.blocs.find((x) => x.id === (res as { id: number }).id)!;
    expect(b.status).toBe('draft');
    expect(b.guide!.length).toBeGreaterThanOrEqual(3);
    for (const p of [...b.guide!]) expect(g.dispatch({ type: 'placeHold', blocId: b.id, ...p }).ok).toBe(true);
    expect(b.guide).toEqual([]);
    expect(g.dispatch({ type: 'finishBloc', id: b.id }).ok).toBe(true);
    expect(b.status).toBe('open');
    expect(b.guide).toBeUndefined();
  });
});
