import { L, tr } from './i18n';
import { useEffect, useState } from 'preact/hooks';
import type { Game } from '../sim/game';
import { MAX_SPEED, SPEEDS } from '../sim/state';
import { activeCompetition, AGENDA_DATA, publicClosed } from '../sim/agenda';
import { CAREER, type GameMode } from '../sim/career';
import { t } from './i18n';
import { gymStatus } from '../sim/building';
import { dayName, formatClock, isOpen, weekOf } from '../sim/time';
import { formatMoney } from './format';
import { Stars } from './StatsUi';
import { DIFFICULTIES, DIFFICULTY_IDS, financialAlerts, type Difficulty } from '../sim/economy';

/** Nouvelle partie : difficulté, mode (carrière ou libre) et, en libre, budget de départ. */
export interface NewGameChoice {
  difficulty: Difficulty;
  mode: GameMode;
  budgetCents?: number;
}

export interface HudProps {
  game: Game;
  onSave: () => void;
  onNewGame: (choice: NewGameChoice) => void;
  /** Message d'accueil (temps écoulé pendant l'absence…). */
  welcome: string | null;
  getFps: () => number;
}

const SPEED_HINT: Record<number, string> = { 1: 'temps réel', 3: '3 fois plus vite', 10: '10 fois plus vite' };

/** Multiple de temps libre (×56, ×100…) : on tape le nombre puis Entrée. */
function CustomSpeed({ game, onError }: { game: Game; onError: (text: string) => void }) {
  const { speed, paused } = game.state.clock;
  const custom = !SPEEDS.includes(speed);
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? (custom ? String(speed) : '');
  const apply = () => {
    if (draft === null) return;
    setDraft(null);
    if (draft.trim() === '') return;
    const res = game.dispatch({ type: 'setSpeed', speed: Number(draft.replace(',', '.')) });
    if (!res.ok) onError(tr(res.reason));
  };
  return (
    <label
      class={`speed-custom${!paused && custom ? ' active' : ''}`}
      title={t('hud.speedCustom', { max: MAX_SPEED })}
    >
      ×
      <input
        type="number"
        min={1}
        max={MAX_SPEED}
        step={1}
        placeholder="…"
        value={shown}
        onInput={(e) => setDraft(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            apply();
            e.currentTarget.blur();
          }
          if (e.key === 'Escape') {
            setDraft(null);
            e.currentTarget.blur();
          }
        }}
        onBlur={apply}
        data-testid="speed-custom"
      />
    </label>
  );
}

/** Billets qui s'envolent du compteur d'argent : achats sans endroit dans la salle (prises, packs). */
function MoneyFly({ game }: { game: Game }) {
  const [flights, setFlights] = useState<{ id: number; cents: number }[]>([]);
  useEffect(() => {
    let next = 0;
    return game.bus.on('fx:money', ({ cents, x }) => {
      if (x !== undefined) return;
      const id = next++;
      setFlights((l) => [...l.slice(-5), { id, cents }]);
      setTimeout(() => setFlights((l) => l.filter((f) => f.id !== id)), 1500);
    });
  }, [game]);
  return (
    <>
      {flights.map((f) => (
        <div key={f.id} class={`money-fly ${f.cents > 0 ? 'in' : 'out'}`} aria-hidden="true">
          {[0, 1, 2, 3, 4].map((i) => (
            <span key={i} class="bill" style={{ '--i': i } as Record<string, number>}>💵</span>
          ))}
          <b>{f.cents > 0 ? '+' : '−'}{formatMoney(Math.abs(f.cents))}</b>
        </div>
      ))}
    </>
  );
}

interface Toast {
  key: number;
  text: string;
  level: 'info' | 'warn' | 'danger';
  until: number;
  ask?: boolean;
}

export function Hud({ game, onSave, onNewGame, welcome, getFps }: HudProps) {
  // Notifications (12.3) : chaque nouveau message s'affiche quelques secondes en haut, au centre
  const [toasts, setToasts] = useState<Toast[]>(welcome ? [{ key: -1, text: welcome, level: 'info', until: Date.now() + 6000 }] : []);
  useEffect(() => {
    const shown = new Set<number>();
    const off = game.bus.on('inbox:new', ({ id }) => {
      if (shown.has(id)) return;
      shown.add(id);
      const m = game.state.inbox.items.find((x) => x.id === id);
      if (!m) return;
      const ms = m.choices ? 9000 : m.level === 'info' ? 5000 : 7000;
      setToasts((list) => [...list.filter((x) => x.until > Date.now()), { key: id, text: m.text, level: m.level, until: Date.now() + ms, ask: !!m.choices }].slice(-3));
    });
    const timer = setInterval(() => setToasts((list) => (list.some((x) => x.until <= Date.now()) ? list.filter((x) => x.until > Date.now()) : list)), 500);
    return () => {
      off();
      clearInterval(timer);
    };
  }, [game]);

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
  const statusTitle = !hours ? 'La salle ouvre de 10:00 à 23:00' : status.canOpen ? 'Les clients peuvent venir' : status.reasons.map(tr).join(' · ');
  const [hh, mm] = formatClock(time.minute).split(':');

  const flash = (text: string, ms: number, level: Toast['level'] = 'info') =>
    setToasts((list) => [...list, { key: Date.now(), text, level, until: Date.now() + ms }].slice(-3));
  const save = () => {
    onSave();
    flash(t('hud.saved'), 2000);
  };
  const [choosing, setChoosing] = useState(false);
  const alerts = financialAlerts(game.state);
  const comp = activeCompetition(game.state);

  return (
    <>
      <header class="hud">
        <div class="hud-block hud-name" title={tr("Nom de la salle")}>{gym.name}</div>
        <div class="hud-block hud-money" data-testid="money">
          {formatMoney(gym.money)}
          <MoneyFly game={game} />
        </div>
        <div class="hud-block hud-rep" title={`Réputation : ${gym.reputation.stars.toFixed(2)} / 5 · clients présents`}>
          <Stars value={gym.reputation.stars} />
          <span data-testid="clients">👥 {game.state.clients.length}</span>
        </div>
        <div class="hud-block hud-time">
          <span data-testid="day">{tr(dayName(time.day))} · {t('hud.week')} {weekOf(time.day) + 1}</span>
          <strong data-testid="clock" class={clock.paused ? '' : 'running'}>
            {hh}<span class="colon">:</span>{mm}
          </strong>
          <em class={open ? 'open' : hours ? 'blocked' : 'closed'} data-testid="status" title={tr(statusTitle)}>
            {open ? t('hud.open') : hours ? t('hud.blocked') : t('hud.closed')}
          </em>
          {!hours && (
            <button class="skip" onClick={() => game.dispatch({ type: 'skipToOpening' })} title={tr("Saute la nuit jusqu'à 10:00")}>
              {t('hud.skip')}
            </button>
          )}
        </div>
        <div class="hud-block hud-speed" role="group" aria-label={tr("Vitesse")}>
          <button
            class={clock.paused ? 'active' : ''}
            onClick={() => game.dispatch({ type: 'setPaused', paused: true })}
            title={tr("Pause (Espace). Quand tu quittes le jeu, ta salle continue quand même en temps réel.")}
          >
            ❚❚
          </button>
          {SPEEDS.map((s, i) => (
            <button
              key={s}
              class={!clock.paused && clock.speed === s ? 'active' : ''}
              onClick={() => game.dispatch({ type: 'setSpeed', speed: s })}
              title={L(`×${s} : ${SPEED_HINT[s]} (touche ${i + 1})`, `×${s}: ${tr(SPEED_HINT[s] ?? '')} (key ${i + 1})`)}
            >
              ×{s}
            </button>
          ))}
          <CustomSpeed game={game} onError={(text) => flash(text, 3000, 'warn')} />
        </div>
        <div class="hud-block hud-actions">
          <button onClick={save} title={tr("La partie est aussi sauvegardée automatiquement toutes les 30 s et quand tu quittes")}>
            {t('hud.save')}
          </button>
          <button onClick={() => setChoosing(true)}>{t('hud.newGame')}</button>
        </div>
      </header>
      {comp && publicClosed(game.state) && (
        <div class="hud-event" data-testid="comp-banner">
          🏆 {comp.name} {tr(" en cours : salle réservée aux ")}{comp.entrants.length} {tr(" compétiteurs jusqu'à ")}{formatClock(AGENDA_DATA.competition.endMinute)}
        </div>
      )}
      <div class="hud-fps" data-testid="fps">{getFps().toFixed(0)} {tr(" fps")}</div>
      <div class="toasts">
        {toasts.map((x) => (
          <div key={x.key} class={`toast ${x.level}`} onClick={() => setToasts((list) => list.filter((y) => y !== x))}>
            {tr(x.text)}
            {x.ask && <span class="toast-ask">{L(' · réponds dans 🔔 Messages', ' · answer in 🔔 Messages')}</span>}
          </div>
        ))}
      </div>
      {alerts[0]?.level === 'danger' && !game.state.finance.bankrupt && <div class={`hud-alert ${alerts[0].level}`}>⚠ {tr(alerts[0].text)}</div>}
      {(choosing || game.state.finance.bankrupt) && (
        <NewGameModal game={game} bankrupt={game.state.finance.bankrupt} onCancel={() => setChoosing(false)} onStart={onNewGame} />
      )}
    </>
  );
}

/** Nouvelle partie : choix de la difficulté (et écran de faillite en mode difficile). */
function NewGameModal({ game, bankrupt, onCancel, onStart }: { game: Game; bankrupt: boolean; onCancel: () => void; onStart: (c: NewGameChoice) => void }) {
  const [d, setD] = useState<Difficulty>(game.state.finance.difficulty);
  const [mode, setMode] = useState<GameMode>('carriere');
  const [budget, setBudget] = useState(String(DIFFICULTIES[game.state.finance.difficulty].startMoneyCents / 100));
  const budgetCents = Math.round(Number(budget) * 100) || 0;
  const free = CAREER.free;
  return (
    <div class="modal-backdrop">
      <div class="modal report">
        <header>
          <h3>{bankrupt ? L('💥 Faillite', '💥 Bankrupt') : L('🆕 Nouvelle partie', '🆕 New game')}</h3>
        </header>
        {bankrupt ? (
          <p>
            {tr("Ta salle est restée ")}{game.state.finance.overdraftDays} {tr(" jours au-delà du découvert autorisé : la banque a fermé ")}<b>{game.state.gym.name}</b>{tr(". Tu peux recommencer, dans la difficulté de ton choix.")}</p>
        ) : (
          <p class="muted">{tr("La partie en cours sera effacée.")}</p>
        )}
        <div class="difficulties modes">
          <button class={mode === 'carriere' ? 'active' : ''} onClick={() => setMode('carriere')}>
            <b>{tr("🎯 Carrière")}</b>
            <span>{CAREER.tiers.length} {tr(" paliers d'objectifs, des déblocages et des packs de pros à gagner, puis jeu sans fin")}</span>
          </button>
          <button class={mode === 'libre' ? 'active' : ''} onClick={() => setMode('libre')}>
            <b>{tr("🆓 Libre")}</b>
            <span>{tr("Tout est débloqué, budget de départ au choix, ")}{free.startPacks.standard} {tr(" packs offerts")}</span>
          </button>
        </div>
        <div class="difficulties">
          {DIFFICULTY_IDS.map((id) => {
            const x = DIFFICULTIES[id];
            return (
              <button key={id} class={d === id ? 'active' : ''} onClick={() => setD(id)}>
                <b>{tr(x.label)}</b>
                <span>{mode === 'libre' ? L('budget au choix', 'any budget') : L(`${formatMoney(x.startMoneyCents)} au départ`, `${formatMoney(x.startMoneyCents)} to start`)}</span>
                <span>{tr("loyer ")}{x.rentFactor === 1 ? 'normal' : `${x.rentFactor < 1 ? '−' : '+'}${Math.round(Math.abs(1 - x.rentFactor) * 100)} %`} {tr(" · clients ")}{x.moodOffset > 0 ? 'indulgents' : x.moodOffset < 0 ? 'exigeants' : 'normaux'}</span>
                <span>{tr("découvert autorisé ")}{formatMoney(x.overdraftLimitCents)}</span>
                <span>{x.bankruptcy ? L('faillite possible', 'bankruptcy possible') : L('pas de faillite', 'no bankruptcy')}</span>
              </button>
            );
          })}
        </div>
        {mode === 'libre' && (
          <label class="row">
            {tr("Budget de départ (€)")}<input type="number" min={free.minBudgetCents / 100} max={free.maxBudgetCents / 100} step={10000} value={budget} onInput={(e) => setBudget(e.currentTarget.value)} />
          </label>
        )}
        <div class="row">
          {!bankrupt && <button onClick={onCancel}>{tr("Annuler")}</button>}
          <button
            class="primary"
            disabled={mode === 'libre' && (budgetCents < free.minBudgetCents || budgetCents > free.maxBudgetCents)}
            onClick={() => onStart({ difficulty: d, mode, ...(mode === 'libre' ? { budgetCents } : {}) })}
          >
            {tr("Commencer : ")}{tr(mode === 'carriere' ? 'carrière' : 'libre')}, {tr(DIFFICULTIES[d].label).toLowerCase()}
          </button>
        </div>
      </div>
    </div>
  );
}
