import {
  DECOR_DEFS,
  validateDecor,
  type DecorSpec,
  nextWallName,
  refundOf,
  validateWallSpec,
  validateZone,
  wallCosts,
  wallFootprint,
  wallMatsRect,
  zoneCost,
  zoneRect,
  mergeCandidate,
  type Rect,
  type Rot,
  type WallSpec,
  type ZoneSpec,
} from './building';
import type { Game } from './game';
import { cannotAfford, changeMoney, moneyFx } from './money';
import { ECONOMY_HANDLERS, type EconomyCommand } from './economy';
import { STAFF_HANDLERS, type StaffCommand } from './staff';
import { EXTENSION_HANDLERS, type ExtensionCommand } from './extension';
import { AGENDA_HANDLERS, type AgendaCommand } from './agenda';
import { PROS_HANDLERS, type ProsCommand } from './pros';
import { PRESTIGE_HANDLERS, type PrestigeCommand } from './prestige';
import { isUnlocked, lockReason } from './career';
import { isAnnex } from './annexes';
import { UPKEEP_HANDLERS, type UpkeepCommand } from './upkeep';
import { SETTING_HANDLERS, stripWall, type SettingCommand } from './settingCommands';
import { isValidSpeed, MAX_SPEED, type Speed } from './state';
import { isOpen, OPEN_MINUTE } from './time';

/**
 * Toutes les actions du joueur passent par une commande.
 * L'UI ne modifie jamais l'état directement : on peut ainsi valider, tester et plus tard rejouer.
 */
export type Command =
  | { type: 'setSpeed'; speed: Speed }
  | { type: 'setPaused'; paused: boolean }
  | { type: 'togglePause' }
  | { type: 'renameGym'; name: string }
  | { type: 'skipToOpening' }
  | { type: 'buildWall'; spec: WallSpec }
  | { type: 'demolishWall'; id: number }
  | { type: 'installMats'; id: number }
  | { type: 'buildZone'; spec: ZoneSpec }
  | { type: 'removeZone'; id: number }
  | { type: 'placeDecor'; spec: DecorSpec }
  | { type: 'removeDecor'; id: number }
  | { type: 'moveWall'; id: number; x: number; z: number; rot: Rot }
  | { type: 'moveZone'; id: number; spec: ZoneSpec }
  | { type: 'moveDecor'; id: number; spec: DecorSpec }
  | SettingCommand
  | EconomyCommand
  | UpkeepCommand
  | StaffCommand
  | ExtensionCommand
  | AgendaCommand
  | ProsCommand
  | PrestigeCommand;

/** Frais de déplacement d'un pan ou d'une zone (part de son prix). */
const MOVE_FEE = 0.1;

export type CommandResult = { ok: true; id?: number } | { ok: false; reason: string };

type Handlers = {
  [K in Command['type']]: (game: Game, cmd: Extract<Command, { type: K }>) => CommandResult;
};

const OK: CommandResult = { ok: true };
const fail = (reason: string): CommandResult => ({ ok: false, reason });

const setPaused = (game: Game, paused: boolean): CommandResult => {
  if (game.state.clock.paused === paused) return OK;
  game.state.clock.paused = paused;
  game.bus.emit('clock:pause', { paused });
  return OK;
};

const mid = (r: Rect) => ({ x: (r.minX + r.maxX) / 2, z: (r.minZ + r.maxZ) / 2 });

export const COMMAND_HANDLERS: Handlers = {
  ...SETTING_HANDLERS,
  ...ECONOMY_HANDLERS,
  ...UPKEEP_HANDLERS,
  ...STAFF_HANDLERS,
  ...EXTENSION_HANDLERS,
  ...AGENDA_HANDLERS,
  ...PROS_HANDLERS,
  ...PRESTIGE_HANDLERS,
  setSpeed(game, { speed }) {
    if (!isValidSpeed(speed)) return fail(`Vitesse : un nombre entier de ×1 à ×${MAX_SPEED}`);
    if (game.state.clock.speed !== speed) {
      game.state.clock.speed = speed;
      game.bus.emit('clock:speed', { speed });
    }
    return setPaused(game, false);
  },
  setPaused(game, { paused }) {
    return setPaused(game, paused);
  },
  togglePause(game) {
    return setPaused(game, !game.state.clock.paused);
  },
  renameGym(game, { name }) {
    const clean = name.trim();
    if (clean.length === 0) return fail('Le nom ne peut pas être vide');
    if (clean.length > 40) return fail('Le nom fait plus de 40 caractères');
    game.state.gym.name = clean;
    game.bus.emit('gym:renamed', { name: clean });
    return OK;
  },
  /**
   * Saute la nuit jusqu'à 10:00. La nuit est simulée minute par minute (les systèmes
   * nocturnes comme le nettoyage tourneront normalement) : le temps de jeu prend de l'avance sur le réel.
   */
  skipToOpening(game) {
    if (isOpen(game.state.time.minute)) return fail('La salle est déjà ouverte');
    let minutes = 0;
    while (game.state.time.minute !== OPEN_MINUTE) {
      game.tick();
      minutes++;
    }
    game.bus.emit('time:skipped', { minutes });
    return OK;
  },

  // ------------------------------------------------------------ Construction
  buildWall(game, { spec }) {
    const s: WallSpec = structuredClone(spec);
    const errors = validateWallSpec(game.state, s);
    if (errors.length) return fail(errors[0] as string);
    const cost = wallCosts(s);
    const total = cost.wall + (s.mats ? cost.mats : 0);
    const broke = cannotAfford(game, total);
    if (broke) return broke;
    const gym = game.state.gym;
    // Deux pans identiques côte à côte n'en font qu'un (12.12)
    const merge = mergeCandidate(game.state, s);
    if (merge) {
      const w = merge.wall;
      w.width += s.width;
      w.x = merge.x;
      w.z = merge.z;
      w.wallCostCents += cost.wall;
      w.matsCostCents += s.mats ? cost.mats : 0;
      if (merge.shift) for (const h of gym.holds) if (h.wallId === w.id) h.ix += merge.shift;
      changeMoney(game, -total, `Agrandissement de ${w.name}`, 'construction');
      moneyFx(game, -total, mid(wallFootprint(s)));
      game.bus.emit('wall:built', { id: w.id });
      game.bus.emit('setting:changed', { wallId: w.id });
      return { ok: true, id: w.id };
    }
    const id = gym.nextId++;
    const name = nextWallName(game.state);
    gym.walls.push({
      ...s,
      id,
      name,
      builtDay: game.state.time.day,
      wallCostCents: cost.wall,
      matsCostCents: s.mats ? cost.mats : 0,
    });
    changeMoney(game, -total, `Construction de ${name}`, 'construction');
    moneyFx(game, -total, mid(wallFootprint(s)));
    game.bus.emit('wall:built', { id });
    return { ok: true, id };
  },
  demolishWall(game, { id }) {
    const gym = game.state.gym;
    const i = gym.walls.findIndex((w) => w.id === id);
    const wall = gym.walls[i];
    if (!wall) return fail('Pan introuvable');
    stripWall(game, id); // les prises retournent au stock
    gym.walls.splice(gym.walls.indexOf(wall), 1);
    changeMoney(game, refundOf(wall.wallCostCents + wall.matsCostCents), `Démolition de ${wall.name}`, 'construction');
    game.bus.emit('wall:removed', { id });
    return OK;
  },
  installMats(game, { id }) {
    const wall = game.state.gym.walls.find((w) => w.id === id);
    if (!wall) return fail('Pan introuvable');
    if (wall.mats) return fail('Les tapis sont déjà posés');
    const cost = wallCosts(wall).mats;
    const broke = cannotAfford(game, cost);
    if (broke) return broke;
    wall.mats = true;
    wall.matsCostCents = cost;
    changeMoney(game, -cost, `Tapis de ${wall.name}`, 'construction');
    moneyFx(game, -cost, mid(wallMatsRect(wall)));
    game.bus.emit('wall:updated', { id });
    return OK;
  },
  buildZone(game, { spec }) {
    const s: ZoneSpec = { ...spec };
    if (isAnnex(s.type) && !isUnlocked(game.state, `annex:${s.type}`)) return fail(lockReason(`annex:${s.type}`));
    const errors = validateZone(game.state, s);
    if (errors.length) return fail(errors[0] as string);
    const cost = zoneCost(s);
    const broke = cannotAfford(game, cost);
    if (broke) return broke;
    const id = game.state.gym.nextId++;
    game.state.gym.zones.push({ ...s, id, costCents: cost });
    changeMoney(game, -cost, `Aménagement : ${s.type}`, 'construction');
    moneyFx(game, -cost, mid(zoneRect(s)));
    game.bus.emit('zone:built', { id });
    return { ok: true, id };
  },
  removeZone(game, { id }) {
    const zones = game.state.gym.zones;
    const i = zones.findIndex((z) => z.id === id);
    const zone = zones[i];
    if (!zone) return fail('Zone introuvable');
    zones.splice(i, 1);
    changeMoney(game, refundOf(zone.costCents), `Démontage : ${zone.type}`, 'construction');
    game.bus.emit('zone:removed', { id });
    return OK;
  },
  placeDecor(game, { spec }) {
    const s: DecorSpec = { ...spec };
    const errors = validateDecor(game.state, s);
    if (errors.length) return fail(errors[0] as string);
    const cost = DECOR_DEFS[s.type].costCents;
    const broke = cannotAfford(game, cost);
    if (broke) return broke;
    const id = game.state.gym.nextId++;
    game.state.gym.decor.push({ ...s, id, costCents: cost });
    changeMoney(game, -cost, `Décor : ${DECOR_DEFS[s.type].label}`, 'construction');
    moneyFx(game, -cost, { x: s.x, z: s.z });
    game.bus.emit('decor:built', { id });
    return { ok: true, id };
  },
  // ------------------------------------------------ Déplacer, tourner, redimensionner (12.13)
  /** Un pan déplacé ou tourné garde ses prises et ses blocs ; les travaux coûtent 10 % du pan. */
  moveWall(game, { id, x, z, rot }) {
    const w = game.state.gym.walls.find((x) => x.id === id);
    if (!w) return fail('Pan introuvable');
    const spec: WallSpec = { x, z, rot, width: w.width, segments: w.segments, mats: w.mats };
    const errors = validateWallSpec(game.state, spec, id);
    if (errors.length) return fail(errors[0] as string);
    const fee = Math.round((w.wallCostCents + w.matsCostCents) * MOVE_FEE / 100) * 100;
    const broke = cannotAfford(game, fee);
    if (broke) return broke;
    Object.assign(w, { x, z, rot });
    if (fee) changeMoney(game, -fee, `Déplacement de ${w.name}`, 'construction');
    game.bus.emit('wall:built', { id });
    return { ok: true, id };
  },
  /** Une zone ou une annexe déplacée ou redimensionnée : 10 % de travaux, plus (ou moins) la surface en plus. */
  moveZone(game, { id, spec }) {
    const z = game.state.gym.zones.find((x) => x.id === id);
    if (!z) return fail('Zone introuvable');
    const s: ZoneSpec = { type: z.type, x: spec.x, z: spec.z, w: spec.w, d: spec.d };
    const errors = validateZone(game.state, s, id);
    if (errors.length) return fail(errors[0] as string);
    const newCost = zoneCost(s);
    const diff = newCost - z.costCents;
    const fee = Math.round((z.costCents * MOVE_FEE) / 100) * 100 + (diff > 0 ? diff : -refundOf(-diff));
    const broke = fee > 0 ? cannotAfford(game, fee) : null;
    if (broke) return broke;
    Object.assign(z, { x: s.x, z: s.z, w: s.w, d: s.d, costCents: newCost });
    if (fee) changeMoney(game, -fee, `Travaux : ${s.type}`, 'construction');
    game.bus.emit('zone:built', { id });
    return { ok: true, id };
  },
  moveDecor(game, { id, spec }) {
    const d = game.state.gym.decor.find((x) => x.id === id);
    if (!d) return fail('Décor introuvable');
    const s: DecorSpec = { type: d.type, x: spec.x, z: spec.z, rot: spec.rot };
    const errors = validateDecor(game.state, s, id);
    if (errors.length) return fail(errors[0] as string);
    Object.assign(d, { x: s.x, z: s.z, rot: s.rot });
    game.bus.emit('decor:built', { id });
    return { ok: true, id };
  },
  removeDecor(game, { id }) {
    const list = game.state.gym.decor;
    const i = list.findIndex((d) => d.id === id);
    const d = list[i];
    if (!d) return fail('Décor introuvable');
    list.splice(i, 1);
    changeMoney(game, refundOf(d.costCents), `Retrait : ${DECOR_DEFS[d.type].label}`, 'construction');
    game.bus.emit('decor:removed', { id });
    return OK;
  },
};
