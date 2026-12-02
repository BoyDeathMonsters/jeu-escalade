import type { CommandResult } from './commands';
import type { Game } from './game';

export const euros = (cents: number) => `${Math.round(cents / 100).toLocaleString('fr-FR')} €`;

/** Débit (delta < 0) ou crédit (delta > 0) de la trésorerie. */
export function changeMoney(game: Game, delta: number, reason: string): void {
  game.state.gym.money += delta;
  game.bus.emit('money:changed', { money: game.state.gym.money, delta, reason });
}

/** Renvoie un refus si la trésorerie ne couvre pas la dépense, sinon null. */
export function cannotAfford(game: Game, cents: number): CommandResult | null {
  const missing = cents - game.state.gym.money;
  return missing > 0 ? { ok: false, reason: `Pas assez d'argent : il manque ${euros(missing)}` } : null;
}
