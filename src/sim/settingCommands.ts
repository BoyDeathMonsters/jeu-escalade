import type { CommandResult } from './commands';
import type { Game } from './game';
import { COLOR_INFO, GRADE_COLORS, MAX_GRADE, validateScale, type GradeColor, type GradeScale } from './grades';
import { addToStock, holdModel, PACKS, stockOf } from './holds';
import { nextNormal } from './rng';
import { cannotAfford, changeMoney, moneyFx } from './money';
import { holdsPrice } from './agenda';
import { blocHolds, canPlaceHold, checkBloc, nextBlocName, type HoldRole } from './setting';
import { returnHolds } from './upkeep';

import CLIENT_DATA from '../data/clients.json';
import STAFF_DATA from '../data/staff.json';
import { autoSetBloc, planBloc } from './autoSetter';

/** Commandes d'achat de prises et d'ouverture de blocs. */
export type SettingCommand =
  | { type: 'buyHolds'; model: string; color: GradeColor; qty: number }
  | { type: 'buyPack'; pack: string; color: GradeColor }
  | { type: 'createBloc'; wallId: number; color: GradeColor }
  | { type: 'placeHold'; blocId: number; model: string; seg: number; ix: number; iy: number; rot?: number; role?: HoldRole }
  | { type: 'removeHold'; id: number }
  | { type: 'setHoldRole'; id: number; role: HoldRole }
  | { type: 'rotateHold'; id: number; rot: number }
  | { type: 'finishBloc'; id: number }
  | { type: 'reopenBloc'; id: number }
  | { type: 'removeBloc'; id: number }
  | { type: 'setGradeScale'; scale: GradeScale }
  | { type: 'setBlocLabel'; id: number; color: GradeColor }
  | { type: 'quickSetBloc'; wallId: number; color: GradeColor }
  | { type: 'startGuidedBloc'; wallId: number; color: GradeColor };

type Handlers = {
  [K in SettingCommand['type']]: (game: Game, cmd: Extract<SettingCommand, { type: K }>) => CommandResult;
};

const OK: CommandResult = { ok: true };
const fail = (reason: string): CommandResult => ({ ok: false, reason });
const isColor = (c: string): c is GradeColor => (GRADE_COLORS as readonly string[]).includes(c);

function draftBloc(game: Game, blocId: number) {
  const bloc = game.state.gym.blocs.find((b) => b.id === blocId);
  if (!bloc) return { error: fail('Bloc introuvable') };
  if (bloc.status !== 'draft') return { error: fail('Rouvre le bloc pour le modifier') };
  return { bloc };
}

function holdInDraft(game: Game, id: number) {
  const hold = game.state.gym.holds.find((h) => h.id === id);
  if (!hold) return { error: fail('Prise introuvable') };
  const { error } = draftBloc(game, hold.blocId);
  return error ? { error } : { hold };
}

const changed = (game: Game, wallId: number) => game.bus.emit('setting:changed', { wallId });

export const SETTING_HANDLERS: Handlers = {
  buyHolds(game, { model, color, qty }) {
    if (!isColor(color)) return fail('Couleur inconnue');
    if (!Number.isInteger(qty) || qty < 1 || qty > 200) return fail('Quantité entre 1 et 200');
    let m;
    try {
      m = holdModel(model);
    } catch {
      return fail('Prise inconnue');
    }
    const cost = holdsPrice(game.state, m.priceCents * qty);
    const broke = cannotAfford(game, cost);
    if (broke) return broke;
    addToStock(game.state.gym.holdStock, model, color, qty);
    changeMoney(game, -cost, `Achat : ${qty} × ${m.name} ${COLOR_INFO[color].label.toLowerCase()}`, 'prises');
    moneyFx(game, -cost);
    game.bus.emit('stock:changed', {});
    return OK;
  },
  buyPack(game, { pack, color }) {
    const p = PACKS.find((x) => x.id === pack);
    if (!p) return fail('Pack inconnu');
    if (!isColor(color)) return fail('Couleur inconnue');
    const price = holdsPrice(game.state, p.priceCents);
    const broke = cannotAfford(game, price);
    if (broke) return broke;
    for (const it of p.items) addToStock(game.state.gym.holdStock, it.model, color, it.qty);
    changeMoney(game, -price, `Achat : ${p.name} ${COLOR_INFO[color].label.toLowerCase()}`, 'prises');
    moneyFx(game, -price);
    game.bus.emit('stock:changed', {});
    return OK;
  },

  createBloc(game, { wallId, color }) {
    if (!isColor(color)) return fail('Couleur inconnue');
    if (!game.state.gym.walls.some((w) => w.id === wallId)) return fail('Pan introuvable');
    const gym = game.state.gym;
    const id = gym.nextId++;
    gym.blocs.push({ id, wallId, color, name: nextBlocName(game.state, color), status: 'draft', setDay: game.state.time.day, gradeIdx: null });
    changed(game, wallId);
    return { ok: true, id };
  },
  placeHold(game, { blocId, model, seg, ix, iy, rot = 0, role }) {
    const { bloc, error } = draftBloc(game, blocId);
    if (error) return error;
    const wall = game.state.gym.walls.find((w) => w.id === bloc.wallId);
    if (!wall) return fail('Pan introuvable');
    let m;
    try {
      m = holdModel(model);
    } catch {
      return fail('Prise inconnue');
    }
    if (stockOf(game.state.gym.holdStock, model, bloc.color) < 1)
      return fail(`Plus de « ${m.name} » ${COLOR_INFO[bloc.color].label.toLowerCase()} en stock`);
    const blocked = canPlaceHold(game.state, wall, { seg, ix, iy }, model);
    if (blocked) return fail(blocked);
    const gym = game.state.gym;
    const id = gym.nextId++;
    gym.holds.push({ id, model, color: bloc.color, wallId: wall.id, blocId, seg, ix, iy, rot: normRot(rot), role: role ?? (m.usage === 'foot' ? 'foot' : 'hand') });
    addToStock(gym.holdStock, model, bloc.color, -1);
    if (bloc.guide) bloc.guide = bloc.guide.filter((g) => !(g.seg === seg && g.ix === ix && g.iy === iy));
    game.bus.emit('stock:changed', {});
    changed(game, wall.id);
    return { ok: true, id };
  },
  removeHold(game, { id }) {
    const { hold, error } = holdInDraft(game, id);
    if (error) return error;
    const gym = game.state.gym;
    gym.holds = gym.holds.filter((h) => h.id !== id);
    addToStock(gym.holdStock, hold.model, hold.color, 1);
    game.bus.emit('stock:changed', {});
    changed(game, hold.wallId);
    return OK;
  },
  setHoldRole(game, { id, role }) {
    const { hold, error } = holdInDraft(game, id);
    if (error) return error;
    if (!['start', 'hand', 'foot', 'top'].includes(role)) return fail('Rôle inconnu');
    if (role === 'top') for (const h of blocHolds(game.state, hold.blocId)) if (h.role === 'top') h.role = 'hand';
    hold.role = role;
    changed(game, hold.wallId);
    return OK;
  },
  rotateHold(game, { id, rot }) {
    const { hold, error } = holdInDraft(game, id);
    if (error) return error;
    hold.rot = normRot(rot);
    changed(game, hold.wallId);
    return OK;
  },
  finishBloc(game, { id }) {
    const { bloc, error } = draftBloc(game, id);
    if (error) return error;
    const check = checkBloc(game.state, bloc);
    if (check.errors.length) return fail(check.errors[0] as string);
    bloc.status = 'open';
    bloc.incident = null;
    delete bloc.guide;
    bloc.gradeIdx = check.estimate?.index ?? null;
    bloc.trueIdx =
      bloc.gradeIdx === null ? null : Math.max(0, Math.min(MAX_GRADE, bloc.gradeIdx + nextNormal(game.state.rng, 0, CLIENT_DATA.behaviour.settingNoiseSd)));
    bloc.setDay = game.state.time.day;
    changed(game, bloc.wallId);
    return OK;
  },
  reopenBloc(game, { id }) {
    const bloc = game.state.gym.blocs.find((b) => b.id === id);
    if (!bloc) return fail('Bloc introuvable');
    if (bloc.status === 'draft') return OK;
    bloc.status = 'draft';
    changed(game, bloc.wallId);
    return OK;
  },
  /** Démonte le bloc : ses prises retournent au stock. */
  removeBloc(game, { id }) {
    const gym = game.state.gym;
    const bloc = gym.blocs.find((b) => b.id === id);
    if (!bloc) return fail('Bloc introuvable');
    returnHolds(game.state, bloc);
    gym.holds = gym.holds.filter((h) => h.blocId !== id);
    gym.blocs = gym.blocs.filter((b) => b.id !== id);
    game.bus.emit('stock:changed', {});
    changed(game, bloc.wallId);
    return OK;
  },
  /** Ouverture rapide (12.7) : le gérant ouvre un bloc tout seul (bouton maintenu 10 s). */
  quickSetBloc(game, { wallId, color }) {
    if (!isColor(color)) return fail('Couleur inconnue');
    if (game.state.gym.walls.find((w) => w.id === wallId)?.closed) return fail('Fermé (ouverture)');
    const res = autoSetBloc(game, wallId, color, STAFF_DATA.setting.playerSkill, 'varie', true);
    return res.ok ? { ok: true, id: res.id } : fail(res.reason);
  },
  /** Ouverture guidée (12.7) : un brouillon avec les prises prévues en transparence ; on clique pour les poser. */
  startGuidedBloc(game, { wallId, color }) {
    if (!isColor(color)) return fail('Couleur inconnue');
    const plan = planBloc(game, wallId, color, STAFF_DATA.setting.playerSkill, 'varie', true);
    if (!plan.ok) return fail(plan.reason);
    const res = SETTING_HANDLERS.createBloc(game, { type: 'createBloc', wallId, color });
    if (!res.ok) return res;
    const bloc = game.state.gym.blocs.find((b) => b.id === res.id)!;
    bloc.guide = plan.holds.map((h) => ({ model: h.model, seg: h.seg, ix: h.ix, iy: h.iy, role: h.role }));
    changed(game, wallId);
    return res;
  },
  /** Change la cotation affichée (étiquette) sans démonter ni rouvrir le bloc. */
  setBlocLabel(game, { id, color }) {
    const bloc = game.state.gym.blocs.find((b) => b.id === id);
    if (!bloc) return fail('Bloc introuvable');
    if (!isColor(color)) return fail('Couleur inconnue');
    bloc.label = color === bloc.color ? null : color;
    changed(game, bloc.wallId);
    return OK;
  },
  setGradeScale(game, { scale }) {
    const s = { ...scale };
    const err = validateScale(s);
    if (err) return fail(err);
    game.state.gym.gradeScale = s;
    game.bus.emit('scale:changed', {});
    return OK;
  },
};

function normRot(rot: number): number {
  return ((Math.round(rot / 15) * 15) % 360 + 360) % 360;
}

/** Démonte tous les blocs d'un pan (avant sa démolition). */
export function stripWall(game: Game, wallId: number): void {
  for (const b of game.state.gym.blocs.filter((x) => x.wallId === wallId)) SETTING_HANDLERS.removeBloc(game, { type: 'removeBloc', id: b.id });
}
