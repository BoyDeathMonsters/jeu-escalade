import { useEffect, useState } from 'preact/hooks';
import type { Game } from '../sim/game';
import { SPEEDS } from '../sim/state';
import { gymStatus } from '../sim/building';
import { dayName, formatClock, isOpen, weekOf } from '../sim/time';
import { formatMoney } from './format';
import { Stars } from './StatsUi';

export interface HudProps {
  game: Game;
  onSave: () => void;
  onNewGame: () => void;
  /** Message d'accueil (temps écoulé pendant l'absence…). */
  welcome: string | null;
  getFps: () => number;
}

const SPEED_HINT: Record<number, string> = { 1: 'temps réel', 3: '3 fois plus vite', 10: '10 fois plus vite' };

export function Hud({ game, onSave, onNewGame, welcome, getFps }: HudProps) {
  const [toast, setToast] = useState<{ text: string; ms: number } | null>(welcome ? { text: welcome, ms: 6000 } : null);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), toast.ms);
    return () => clearTimeout(id);
  }, [toast]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.code === 'Space') {
        e.preventDefault();
        game.dispatch({ type: 'togglePause' });
      }
      const speed = SPEEDS[['Digit1', 'Digit2', 'Digit3'].indexOf(e.code)];
      if (speed) game.dispatch({ type: 'setSpeed', speed });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [game]);

  const { time, clock, gym } = game.state;
  const hours = isOpen(time.minute);
  const status = gymStatus(game.state);
  const open = hours && status.canOpen;
  const statusTitle = !hours ? 'La salle ouvre de 10:00 à 23:00' : status.canOpen ? 'Les clients peuvent venir' : status.reasons.join(' · ');
  const [hh, mm] = formatClock(time.minute).split(':');

  const save = () => {
    onSave();
    setToast({ text: 'Partie sauvegardée', ms: 2000 });
  };
  const reset = () => {
    if (confirm('Effacer la partie en cours et recommencer à zéro ?')) onNewGame();
  };

  return (
    <>
      <header class="hud">
        <div class="hud-block hud-name" title="Nom de la salle">{gym.name}</div>
        <div class="hud-block hud-money" data-testid="money">{formatMoney(gym.money)}</div>
        <div class="hud-block hud-rep" title={`Réputation : ${gym.reputation.stars.toFixed(2)} / 5 · clients présents`}>
          <Stars value={gym.reputation.stars} />
          <span data-testid="clients">👥 {game.state.clients.length}</span>
        </div>
        <div class="hud-block hud-time">
          <span data-testid="day">{dayName(time.day)} · Semaine {weekOf(time.day) + 1}</span>
          <strong data-testid="clock" class={clock.paused ? '' : 'running'}>
            {hh}<span class="colon">:</span>{mm}
          </strong>
          <em class={open ? 'open' : hours ? 'blocked' : 'closed'} data-testid="status" title={statusTitle}>
            {open ? 'Ouvert' : hours ? 'Fermé ⚠' : 'Fermé'}
          </em>
          {!hours && (
            <button class="skip" onClick={() => game.dispatch({ type: 'skipToOpening' })} title="Saute la nuit jusqu'à 10:00">
              Passer à l'ouverture ⏭
            </button>
          )}
        </div>
        <div class="hud-block hud-speed" role="group" aria-label="Vitesse">
          <button
            class={clock.paused ? 'active' : ''}
            onClick={() => game.dispatch({ type: 'setPaused', paused: true })}
            title="Pause (Espace). Quand tu quittes le jeu, ta salle continue quand même en temps réel."
          >
            ❚❚
          </button>
          {SPEEDS.map((s, i) => (
            <button
              key={s}
              class={!clock.paused && clock.speed === s ? 'active' : ''}
              onClick={() => game.dispatch({ type: 'setSpeed', speed: s })}
              title={`×${s} : ${SPEED_HINT[s]} (touche ${i + 1})`}
            >
              ×{s}
            </button>
          ))}
        </div>
        <div class="hud-block hud-actions">
          <button onClick={save} title="La partie est aussi sauvegardée automatiquement toutes les 30 s et quand tu quittes">
            Sauvegarder
          </button>
          <button onClick={reset}>Nouvelle partie</button>
        </div>
      </header>
      <div class="hud-help">
        Clic : sélectionner · Clic gauche glissé : déplacer · 🏗️ (en bas à droite) : construire · Molette enfoncée glissée : tourner · Molette : zoom · ZQSD/flèches : déplacer · A/E : pivoter
      </div>
      <div class="hud-fps" data-testid="fps">{getFps().toFixed(0)} fps</div>
      {toast && <div class="toast">{toast.text}</div>}
    </>
  );
}
