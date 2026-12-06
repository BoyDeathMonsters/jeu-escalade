import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { BuildUi } from './ui/BuildUi';
import { ToolController } from './ui/tools';
import balance from './data/balance.json';
import { GymScene } from './render/gymScene';
import { SaveSlot, type LoadedSave } from './save/save';
import { TabLock } from './save/tabLock';
import { installSystems } from './sim/clientSystem';
import { TimeDriver } from './sim/driver';
import { Game } from './sim/game';
import { DIFFICULTIES, financialAlerts, type Difficulty } from './sim/economy';
import { formatDuration, isOpen, realStart } from './sim/time';
import { Hud, type NewGameChoice } from './ui/Hud';
import { sound } from './audio';
import { settings } from './ui/settings';
import { AbsenceModal } from './ui/StatsUi';
import type { AbsenceReport } from './sim/clientSystem';
import './style.css';

const slot = new SaveSlot(window.localStorage);
const tabId = sessionStorage.getItem('crux-tab-id') ?? Math.random().toString(36).slice(2);
sessionStorage.setItem('crux-tab-id', tabId);
const tabLock = new TabLock(window.localStorage, tabId);

// ---------- Reprise de la partie : le monde a continué à ×1 pendant l'absence ----------
let saved: LoadedSave | null = null;
let welcome: string | null = null;
try {
  saved = slot.load();
} catch (err) {
  welcome = `Sauvegarde illisible, nouvelle partie : ${(err as Error).message}`;
}
const NEW_GAME_KEY = 'crux-new-game';
const NEW_DIFFICULTY_KEY = 'crux-new-difficulty';
let chosen: NewGameChoice = { difficulty: 'normal', mode: 'carriere' };
try {
  const raw = localStorage.getItem(NEW_GAME_KEY);
  if (raw) chosen = { ...chosen, ...(JSON.parse(raw) as NewGameChoice) };
  else if (localStorage.getItem(NEW_DIFFICULTY_KEY)) chosen.difficulty = localStorage.getItem(NEW_DIFFICULTY_KEY) as Difficulty;
} catch {
  /* choix illisible : valeurs par défaut */
}
// Première visite (12.8) : la page d'accueil s'affiche ; rien n'est sauvegardé avant le choix du joueur
const awaitingStart = !saved && !localStorage.getItem(NEW_GAME_KEY);
localStorage.removeItem(NEW_GAME_KEY);
localStorage.removeItem(NEW_DIFFICULTY_KEY);
const game = installSystems(
  saved
    ? new Game(saved.state)
    : Game.create(Date.now() >>> 0, realStart(new Date()), DIFFICULTIES[chosen.difficulty] ? chosen.difficulty : 'normal', {
        mode: chosen.mode,
        budgetCents: chosen.budgetCents,
        gymName: chosen.gymName,
        pseudo: chosen.pseudo,
        prestige: chosen.prestige,
      }),
);
const driver = new TimeDriver(game);
if (saved && tabLock.active) {
  const missed = driver.catchUp(Date.now() - saved.savedAtMs);
  game.dispatch({ type: 'setSpeed', speed: 1 }); // de retour : temps réel, pas de pause
  if (missed > 0 && !game.absenceReport) welcome = `Pendant ton absence, ${formatDuration(missed)} se sont écoulées dans ta salle.`;
}

// ---------- Horloge réelle ----------
// On mesure avec Date.now() (horloge murale) : un onglet caché ou un PC en veille
// produit un « trou » que le driver compte comme une absence (×1).
let lastWall = Date.now();
function pump(): void {
  const now = Date.now();
  if (tabLock.active) driver.update(now - lastWall);
  lastWall = now;
}

let resetting = false;
function save(): void {
  if (resetting || awaitingStart || !tabLock.active) return;
  pump();
  slot.save(game.state);
}
setInterval(save, balance.time.autosaveEveryMs);
document.addEventListener('visibilitychange', () => document.hidden && save());
window.addEventListener('pagehide', save);

function newGame(choice: NewGameChoice): void {
  localStorage.setItem(NEW_GAME_KEY, JSON.stringify(choice));
  resetting = true;
  slot.clear();
  location.reload();
}

// ---------- Boucle d'affichage ----------
const scene = new GymScene(document.getElementById('viewport') as HTMLElement, game.state);
const tools = new ToolController(game, scene);
tools.newGameHandler = (c) => newGame(c);
game.bus.on('fx:money', ({ cents, x, z }) => {
  if (x !== undefined && z !== undefined) scene.moneyFx(x, z, cents);
  if (cents > 0) sound.cash();
  else sound.spend();
});

// ---------- Sons (10.2) et réglages (10.4) ----------
const unlockAudio = () => sound.unlock();
window.addEventListener('pointerdown', unlockAudio);
window.addEventListener('keydown', unlockAudio);
for (const ev of ['wall:built', 'zone:built', 'decor:built'] as const) game.bus.on(ev, () => sound.build());
game.bus.on('climb:end', ({ success }) => (success ? sound.send() : sound.fall()));
game.bus.on('inbox:new', () => sound.bell());
const applySettings = () => {
  const st = settings.get();
  document.documentElement.style.setProperty('zoom', String(st.uiScale));
  scene.setQuality(st.quality);
  scene.setColorblind(st.colorblind);
  scene.setLang(st.lang);
  uiDirty = true;
};

const frameListeners = new Set<() => void>();
let uiDirty = true;
game.bus.onAny(() => (uiDirty = true));
applySettings();
settings.subscribe(applySettings);
const subscribeFrame = (fn: () => void) => {
  frameListeners.add(fn);
  return () => frameListeners.delete(fn);
};

let fps = 0;
let lastFrame = performance.now();
let fpsAcc = 0;
let fpsFrames = 0;

function frame(now: number) {
  const dt = Math.min(now - lastFrame, 100);
  lastFrame = now;
  pump();
  scene.render(dt, game.state);
  sound.updateCrowd(game.state.clients.length, isOpen(game.state.time.minute), dt);

  fpsAcc += dt;
  fpsFrames++;
  if (fpsAcc >= 500) {
    fps = (fpsFrames * 1000) / fpsAcc;
    fpsAcc = fpsFrames = 0;
    uiDirty = true;
  }
  if (uiDirty) {
    uiDirty = false;
    frameListeners.forEach((fn) => fn());
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

function App() {
  const [, setFrame] = useState(0);
  const [report, setReport] = useState<AbsenceReport | null>(() => game.takeAbsenceReport());
  useEffect(
    () =>
      subscribeFrame(() => {
        setFrame((n) => n + 1);
        // Retour après un onglet caché ou une mise en veille : bilan de l'absence
        if (game.absenceReport && !game.absent) setReport(game.takeAbsenceReport());
      }),
    [],
  );
  if (!tabLock.active) return <OtherTab />;
  return (
    <>
      {report && <AbsenceModal report={report} alerts={financialAlerts(game.state)} onClose={() => setReport(null)} />}
      <Hud game={game} onSave={() => save()} onNewGame={newGame} welcome={welcome} getFps={() => fps} firstRun={awaitingStart} />
      <BuildUi game={game} tools={tools} />
    </>
  );
}

/** Cet onglet n'est pas celui qui joue : on évite que deux onglets s'écrasent la sauvegarde. */
function OtherTab() {
  const [taking, setTaking] = useState(false);
  return (
    <div class="modal-backdrop">
      <div class="modal report">
        <header>
          <h3>🧗 Le jeu est ouvert dans un autre onglet</h3>
        </header>
        <p class="muted">Ta salle tourne déjà ailleurs. Pour ne pas abîmer la sauvegarde, un seul onglet joue à la fois.</p>
        <button
          class="wide primary"
          disabled={taking}
          onClick={() => {
            tabLock.claim();
            setTaking(true);
            // Laisse à l'autre onglet le temps de s'arrêter, puis recharge la sauvegarde la plus récente
            setTimeout(() => location.reload(), 3500);
          }}
        >
          {taking ? 'Reprise de la partie…' : 'Jouer ici'}
        </button>
      </div>
    </div>
  );
}

render(<App />, document.getElementById('app') as HTMLElement);

// Appli installable et hors ligne (PWA) : seulement dans la version publiée
if (import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register('./sw.js').catch(() => undefined);

// Accès console pour le debug (window.__game.state, window.__driver…)
Object.assign(window, { __game: game, __driver: driver, __tools: tools, __scene: scene, __sound: sound, __settings: settings });
