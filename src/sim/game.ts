import { COMMAND_HANDLERS, type Command, type CommandResult } from './commands';
import type { AbsenceReport } from './clientSystem';
import { EventBus, type GameEvents } from './events';
import { createInitialState, type GameState, type NewGameOptions, type StartTime } from './state';
import type { Difficulty } from './economy';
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
  /**
   * Sous-pas à l'intérieur d'une minute (toutes les SUBSTEP_MS de temps de jeu), pour les actions
   * courtes (fin d'un essai, arrivée d'une marche) : sans lui, tout attendrait la minute suivante.
   */
  subTick?(game: Game, offsetMs: number): void;
  simulateAbsence?(game: Game, minutes: number): void;
}

/** Pas des sous-ticks, en ms de temps de jeu (déterministe : grille fixe dans chaque minute). */
export const SUBSTEP_MS = 5000;

export function emptyAbsenceReport(): AbsenceReport {
  return { minutes: 0, visitors: 0, revenueCents: 0, expensesCents: 0, joins: 0, cancels: 0, attempts: 0, sends: 0, reviews: 0, starsSum: 0, complaints: [], quotes: [] };
}

export class Game {
  readonly bus = new EventBus<GameEvents>();
  private systems: System[] = [];
  /** Vrai pendant le rattrapage d'une absence : les systèmes utilisent leur calcul rapide. */
  absent = false;
  /** Bilan de la dernière absence, en attente d'être affiché. */
  absenceReport: AbsenceReport | null = null;

  constructor(public state: GameState) {}

  static create(seed: number, start?: StartTime, difficulty?: Difficulty, opts?: NewGameOptions): Game {
    return new Game(createInitialState(seed, start, difficulty, opts));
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

  /** Sous-pas à offsetMs ms après le début de la minute en cours (jamais pendant une absence agrégée). */
  subTick(offsetMs: number): void {
    if (this.absent) return;
    for (const s of this.systems) s.subTick?.(this, offsetMs);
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

  /** Exécute fn en mode « absence » (rattrapage rapide) et cumule le bilan. */
  runAbsent<T>(fn: () => T): T {
    const was = this.absent;
    this.absent = true;
    this.absenceReport ??= emptyAbsenceReport();
    try {
      return fn();
    } finally {
      this.absent = was;
    }
  }

  /** Récupère (et efface) le bilan de l'absence. */
  takeAbsenceReport(): AbsenceReport | null {
    const r = this.absenceReport;
    this.absenceReport = null;
    return r;
  }

  /** Remplace l'état (chargement d'une sauvegarde). */
  load(state: GameState): void {
    this.state = state;
    this.bus.emit('game:loaded', {});
  }
}
