import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { BuildUi } from './ui/BuildUi';
import { ToolController } from './ui/tools';
import balance from './data/balance.json';
import { GymScene } from './render/gymScene';
import { SaveSlot, type LoadedSave } from './save/save';
import { TimeDriver } from './sim/driver';
import { Game } from './sim/game';
import { formatDuration, realStart } from './sim/time';
import { Hud } from './ui/Hud';
import './style.css';

const slot = new SaveSlot(window.localStorage);

// ---------- Reprise de la partie : le monde a continué à ×1 pendant l'absence ----------
let saved: LoadedSave | null = null;
let welcome: string | null = null;
try {
  saved = slot.load();
} catch (err) {
  welcome = `Sauvegarde illisible, nouvelle partie : ${(err as Error).message}`;
}
const game = saved ? new Game(saved.state) : Game.create(Date.now() >>> 0, realStart(new Date()));
const driver = new TimeDriver(game);
if (saved) {
  const missed = driver.catchUp(Date.now() - saved.savedAtMs);
  game.dispatch({ type: 'setSpeed', speed: 1 }); // de retour : temps réel, pas de pause
  if (missed > 0) welcome = `Pendant ton absence, ${formatDuration(missed)} se sont écoulées dans ta salle.`;
}

// ---------- Horloge réelle ----------
// On mesure avec Date.now() (horloge murale) : un onglet caché ou un PC en veille
// produit un « trou » que le driver compte comme une absence (×1).
let lastWall = Date.now();
function pump(): void {
  const now = Date.now();
  driver.update(now - lastWall);
  lastWall = now;
}

let resetting = false;
function save(): void {
  if (resetting) return;
  pump();
  slot.save(game.state);
}
setInterval(save, balance.time.autosaveEveryMs);
document.addEventListener('visibilitychange', () => document.hidden && save());
window.addEventListener('pagehide', save);

function newGame(): void {
  resetting = true;
  slot.clear();
  location.reload();
}

// ---------- Boucle d'affichage ----------
const scene = new GymScene(document.getElementById('viewport') as HTMLElement, game.state);
const tools = new ToolController(game, scene);
const frameListeners = new Set<() => void>();
let uiDirty = true;
game.bus.onAny(() => (uiDirty = true));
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
  scene.render(dt);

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
  useEffect(() => subscribeFrame(() => setFrame((n) => n + 1)), []);
  return (
    <>
      <Hud game={game} onSave={() => save()} onNewGame={newGame} welcome={welcome} getFps={() => fps} />
      <BuildUi game={game} tools={tools} />
    </>
  );
}

render(<App />, document.getElementById('app') as HTMLElement);

// Accès console pour le debug (window.__game.state, window.__driver…)
Object.assign(window, { __game: game, __driver: driver, __tools: tools, __scene: scene });
