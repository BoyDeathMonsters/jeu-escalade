import { useState } from 'preact/hooks';
import { CAREER } from '../sim/career';
import { DIFFICULTIES, DIFFICULTY_IDS, type Difficulty } from '../sim/economy';
import type { Game } from '../sim/game';
import type { GameMode } from '../sim/career';
import { formatMoney } from './format';
import { L, tr } from './i18n';
import type { PrestigeState } from '../sim/prestige';

export interface NewGameChoice {
  difficulty: Difficulty;
  mode: GameMode;
  budgetCents?: number;
  gymName?: string;
  pseudo?: string;
  /** Prestige gardé de la salle précédente (12.18). */
  prestige?: PrestigeState;
}

const PSEUDO_KEY = 'crux-pseudo';

/**
 * Page d'accueil (12.8) : nom de la salle, pseudo, mode et difficulté. S'affiche à la première visite,
 * après une faillite et pour une nouvelle partie. Peu de texte : l'essentiel de chaque choix en une ligne.
 */
export function StartScreen({ game, kind, onCancel, onStart }: { game: Game; kind: 'first' | 'new' | 'bankrupt'; onCancel: () => void; onStart: (c: NewGameChoice) => void }) {
  const [name, setName] = useState(kind === 'first' ? '' : game.state.gym.name);
  const [pseudo, setPseudo] = useState(() => {
    try {
      return localStorage.getItem(PSEUDO_KEY) ?? game.state.player?.pseudo ?? '';
    } catch {
      return '';
    }
  });
  const [mode, setMode] = useState<GameMode>('carriere');
  const [d, setD] = useState<Difficulty>('normal');
  const [budget, setBudget] = useState(String(DIFFICULTIES.normal.startMoneyCents / 100));
  const free = CAREER.free;
  const budgetCents = Math.round(Number(budget) * 100) || 0;
  const budgetOk = mode !== 'libre' || (budgetCents >= free.minBudgetCents && budgetCents <= free.maxBudgetCents);
  const start = () => {
    try {
      if (pseudo.trim()) localStorage.setItem(PSEUDO_KEY, pseudo.trim());
    } catch {
      /* stockage indisponible : le pseudo reste dans la partie */
    }
    onStart({ difficulty: d, mode, gymName: name.trim() || undefined, pseudo: pseudo.trim() || undefined, ...(mode === 'libre' ? { budgetCents } : {}) });
  };
  return (
    <div class="start-screen">
      <div class="start-card">
        <img class="start-logo" src="./icon.svg" alt="Boulders Tycoon" width={120} height={120} />
        {kind === 'bankrupt' && (
          <p class="start-alert">
            💥 {L(`Faillite : la banque a fermé ${game.state.gym.name}.`, `Bankrupt: the bank closed ${game.state.gym.name}.`)}
          </p>
        )}
        {kind === 'new' && <p class="muted small">{tr('La partie en cours sera effacée.')}</p>}
        <div class="start-fields">
          <label>
            <span>{L('Nom de ta salle', 'Your gym’s name')}</span>
            <input value={name} maxLength={40} placeholder={L('Le Hangar', 'The Warehouse')} onInput={(e) => setName(e.currentTarget.value)} />
          </label>
          <label>
            <span>{L('Ton pseudo', 'Your nickname')}</span>
            <input value={pseudo} maxLength={24} placeholder={L('pour le classement entre amis', 'for the leaderboard with friends')} onInput={(e) => setPseudo(e.currentTarget.value)} />
          </label>
        </div>
        <div class="start-modes">
          <button class={mode === 'carriere' ? 'active' : ''} onClick={() => setMode('carriere')}>
            <b>🎯 {L('Carrière', 'Career')}</b>
            <span>{L(`${CAREER.tiers.length} paliers à franchir, des déblocages à gagner`, `${CAREER.tiers.length} tiers to climb, unlocks to earn`)}</span>
          </button>
          <button class={mode === 'libre' ? 'active' : ''} onClick={() => setMode('libre')}>
            <b>🆓 {L('Libre', 'Sandbox')}</b>
            <span>{L('Tout est débloqué, budget au choix', 'Everything unlocked, any budget')}</span>
          </button>
        </div>
        <div class="start-diff">
          {DIFFICULTY_IDS.map((id) => {
            const x = DIFFICULTIES[id];
            return (
              <button
                key={id}
                class={d === id ? 'active' : ''}
                onClick={() => {
                  setD(id);
                  setBudget(String(x.startMoneyCents / 100));
                }}
                title={x.bankruptcy ? L('faillite possible', 'bankruptcy possible') : L('pas de faillite', 'no bankruptcy')}
              >
                <b>{tr(x.label)}</b>
                <span>{mode === 'libre' ? (x.bankruptcy ? L('faillite possible', 'bankruptcy') : L('sans faillite', 'no bankruptcy')) : formatMoney(x.startMoneyCents)}</span>
              </button>
            );
          })}
        </div>
        {mode === 'libre' && (
          <label class="start-budget">
            <span>{L('Budget de départ (€)', 'Starting budget (€)')}</span>
            <input type="number" min={free.minBudgetCents / 100} max={free.maxBudgetCents / 100} step={10000} value={budget} onInput={(e) => setBudget(e.currentTarget.value)} />
          </label>
        )}
        <div class="start-actions">
          {kind === 'new' && <button onClick={onCancel}>{tr('Annuler')}</button>}
          <button class="primary big" disabled={!budgetOk} onClick={start}>
            ▶ {L('Jouer', 'Play')}
          </button>
        </div>
      </div>
    </div>
  );
}
