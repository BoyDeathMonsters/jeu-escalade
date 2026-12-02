import { COMMAND_HANDLERS, type Command, type CommandResult } from './commands';
import { EventBus, type GameEvents } from './events';
import { createInitialState, type GameState, type StartTime } from './state';
import { CLOSE_MINUTE, DAYS_PER_WEEK, MINUTES_PER_DAY, OPEN_MINUTE } from './time';

/**
 * Un système de simulation (clients, économie, usure…) appelé à chaque tick.
 *
 * Règle (plan 4.9) : tout ce qui dépend du temps (fréquentation, recettes, usure, loyer…)
 * doit aussi évoluer pendant l'absence du joueur. Le calcul est fait au retour. Un système
 * coûteux pourra fournir `simulateAbsence` : un calcul agrégé (statistique) sur toute la
 * durée, au lieu de minute par minute. Sans lui, l'absence est rejouée tick par tick.
 */
export interface System {
  readonly name: string;
  tick(game: Game): void;
  simulateAbsence?(game: Game, minutes: number): void;
}

export class Game {
  readonly bus = new EventBus<GameEvents>();
  private systems: System[] = [];

  constructor(public state: GameState) {}

  static create(seed: number, start?: StartTime): Game {
    return new Game(createInitialState(seed, start));
  }

  addSystem(system: System): void {
    this.systems.push(system);
  }

  dispatch(cmd: Command): CommandResult {
    const handler = COMMAND_HANDLERS[cmd.type] as (g: Game, c: Command) => CommandResult;
    return handler(this, cmd);
  }

  /** Avance la simulation d'une minute de jeu. */
  tick(): void {
    const t = this.state.time;
    t.tick++;
    t.minute++;
    if (t.minute >= MINUTES_PER_DAY) this.nextDay();
    if (t.minute === OPEN_MINUTE) this.bus.emit('gym:open', { day: t.day });
    if (t.minute === CLOSE_MINUTE) this.bus.emit('gym:close', { day: t.day });
    for (const s of this.systems) s.tick(this);
    this.bus.emit('tick', { tick: t.tick });
  }

  /** Minuit : changement de jour (et de semaine le lundi). */
  private nextDay(): void {
    const t = this.state.time;
    this.bus.emit('day:end', { day: t.day });
    t.day++;
    t.minute = 0;
    if (t.day % DAYS_PER_WEEK === 0) {
      const week = t.day / DAYS_PER_WEEK;
      this.bus.emit('week:end', { week: week - 1 });
      this.bus.emit('week:start', { week });
    }
    this.bus.emit('day:start', { day: t.day });
  }

  /** Remplace l'état (chargement d'une sauvegarde). */
  load(state: GameState): void {
    this.state = state;
    this.bus.emit('game:loaded', {});
  }
}
