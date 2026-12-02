import {
  nextWallName,
  refundOf,
  validateWallSpec,
  validateZone,
  wallCosts,
  zoneCost,
  type WallSpec,
  type ZoneSpec,
} from './building';
import type { Game } from './game';
import { SPEEDS, type Speed } from './state';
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
  | { type: 'removeZone'; id: number };

export type CommandResult = { ok: true; id?: number } | { ok: false; reason: string };

type Handlers = {
  [K in Command['type']]: (game: Game, cmd: Extract<Command, { type: K }>) => CommandResult;
};

const OK: CommandResult = { ok: true };
const fail = (reason: string): CommandResult => ({ ok: false, reason });
const euros = (cents: number) => `${Math.round(cents / 100).toLocaleString('fr-FR')} €`;

const setPaused = (game: Game, paused: boolean): CommandResult => {
  if (game.state.clock.paused === paused) return OK;
  game.state.clock.paused = paused;
  game.bus.emit('clock:pause', { paused });
  return OK;
};

/** Débit (delta < 0) ou crédit (delta > 0) de la trésorerie. */
function changeMoney(game: Game, delta: number, reason: string): void {
  game.state.gym.money += delta;
  game.bus.emit('money:changed', { money: game.state.gym.money, delta, reason });
}

function canAfford(game: Game, cents: number): CommandResult | null {
  const missing = cents - game.state.gym.money;
  return missing > 0 ? fail(`Pas assez d'argent : il manque ${euros(missing)}`) : null;
}

export const COMMAND_HANDLERS: Handlers = {
  setSpeed(game, { speed }) {
    if (!SPEEDS.includes(speed)) return fail(`Vitesse inconnue : ${String(speed)}`);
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
    const broke = canAfford(game, total);
    if (broke) return broke;
    const gym = game.state.gym;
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
    changeMoney(game, -total, `Construction de ${name}`);
    game.bus.emit('wall:built', { id });
    return { ok: true, id };
  },
  demolishWall(game, { id }) {
    const gym = game.state.gym;
    const i = gym.walls.findIndex((w) => w.id === id);
    const wall = gym.walls[i];
    if (!wall) return fail('Pan introuvable');
    gym.walls.splice(i, 1);
    changeMoney(game, refundOf(wall.wallCostCents + wall.matsCostCents), `Démolition de ${wall.name}`);
    game.bus.emit('wall:removed', { id });
    return OK;
  },
  installMats(game, { id }) {
    const wall = game.state.gym.walls.find((w) => w.id === id);
    if (!wall) return fail('Pan introuvable');
    if (wall.mats) return fail('Les tapis sont déjà posés');
    const cost = wallCosts(wall).mats;
    const broke = canAfford(game, cost);
    if (broke) return broke;
    wall.mats = true;
    wall.matsCostCents = cost;
    changeMoney(game, -cost, `Tapis de ${wall.name}`);
    game.bus.emit('wall:updated', { id });
    return OK;
  },
  buildZone(game, { spec }) {
    const s: ZoneSpec = { ...spec };
    const errors = validateZone(game.state, s);
    if (errors.length) return fail(errors[0] as string);
    const cost = zoneCost(s);
    const broke = canAfford(game, cost);
    if (broke) return broke;
    const id = game.state.gym.nextId++;
    game.state.gym.zones.push({ ...s, id, costCents: cost });
    changeMoney(game, -cost, `Aménagement : ${s.type}`);
    game.bus.emit('zone:built', { id });
    return { ok: true, id };
  },
  removeZone(game, { id }) {
    const zones = game.state.gym.zones;
    const i = zones.findIndex((z) => z.id === id);
    const zone = zones[i];
    if (!zone) return fail('Zone introuvable');
    zones.splice(i, 1);
    changeMoney(game, refundOf(zone.costCents), `Démontage : ${zone.type}`);
    game.bus.emit('zone:removed', { id });
    return OK;
  },
};
