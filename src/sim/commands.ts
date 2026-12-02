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
  | { type: 'skipToOpening' };

export type CommandResult = { ok: true } | { ok: false; reason: string };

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
};
