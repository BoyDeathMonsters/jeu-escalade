import balance from '../data/balance.json';
import { SUBSTEP_MS, type Game } from './game';

/**
 * Fait avancer la simulation au rythme du temps réel.
 *
 * - Joueur présent : vitesse choisie (×1 = temps réel, ×3, ×10 ou un multiple libre jusqu'à ×1000) ; la pause arrête le temps.
 * - Joueur absent (jeu fermé, onglet caché, PC en veille) : le monde continue **à ×1**,
 *   même en pause. Les vitesses rapides ne servent que quand on est là.
 *
 * Le reliquat de moins d'une minute est stocké dans l'état (clock.carryMs) :
 * rien n'est perdu entre deux images ni entre deux sessions.
 */
export class TimeDriver {
  constructor(
    private readonly game: Game,
    private readonly msPerMinute: number = balance.time.realMsPerGameMinuteAtX1,
    private readonly absenceThresholdMs: number = balance.time.absenceThresholdMs,
  ) {}

  /**
   * Temps réel écoulé depuis le dernier appel. Un trou de plus de quelques secondes
   * (onglet en arrière-plan, veille) est compté comme une absence.
   */
  update(dtMs: number): number {
    if (dtMs > this.absenceThresholdMs) return this.catchUp(dtMs);
    const { speed, paused } = this.game.state.clock;
    return paused ? 0 : this.advance(dtMs * speed);
  }

  /**
   * Rattrape une absence : toujours à ×1, que le jeu soit en pause ou non.
   * Au-delà de quelques dizaines de minutes, les systèmes passent en calcul rapide (agrégé).
   */
  catchUp(elapsedMs: number): number {
    const ms = Math.max(0, elapsedMs);
    if (ms < balance.time.absenceModeMinutes * 60_000) return this.advance(ms);
    return this.game.runAbsent(() => {
      const n = this.advance(ms);
      if (this.game.absenceReport) this.game.absenceReport.minutes += n;
      return n;
    });
  }

  /**
   * Avance le temps de jeu : une minute pleine = un tick ; entre deux, des sous-pas sur une grille fixe
   * (SUBSTEP_MS), quel que soit le découpage en images : le résultat reste déterministe.
   */
  private advance(gameMs: number): number {
    if (!(gameMs > 0)) return 0;
    const clock = this.game.state.clock;
    const sub = Math.min(SUBSTEP_MS, this.msPerMinute);
    let remaining = gameMs;
    let n = 0;
    while (remaining > 1e-9) {
      const next = Math.min(this.msPerMinute, (Math.floor(clock.carryMs / sub + 1e-9) + 1) * sub);
      const step = next - clock.carryMs;
      if (remaining < step - 1e-9) {
        clock.carryMs += remaining;
        break;
      }
      remaining -= step;
      if (next >= this.msPerMinute - 1e-9) {
        clock.carryMs = 0;
        this.game.tick();
        n++;
      } else {
        clock.carryMs = next;
        this.game.subTick(next);
      }
    }
    return n;
  }
}
