/**
 * Banc d'essai (dev uniquement) : un grimpeur par profil de pan, à progression réglable,
 * pour vérifier que le corps suit la pente et que mains et pieds ne traversent pas la face.
 * Ouvrir http://localhost:5173/dev/pose.html
 */
import presets from '../data/wallPresets.json';
import { insertGrid } from '../sim/holds';
import { Game } from '../sim/game';
import type { Client } from '../sim/clients';
import { GymScene } from '../render/gymScene';
import type { Segment } from '../sim/building';

const game = Game.create(1);
const s = game.state;
s.gym.money = 1e9;
const clients: Client[] = [];
const list = presets as { id: string; segments: Segment[] }[];
list.forEach((p, i) => {
  const x = 1.5 + i * 3;
  const built = game.dispatch({ type: 'buildWall', spec: { x, z: 1.5, rot: 0, width: 2.5, segments: p.segments, mats: true } });
  if (!built.ok) return;
  const wall = s.gym.walls[s.gym.walls.length - 1]!;
  game.dispatch({ type: 'buyHolds', model: 'bac-m', color: 'jaune', qty: 20 });
  game.dispatch({ type: 'createBloc', wallId: wall.id, color: 'jaune' });
  const bloc = s.gym.blocs[s.gym.blocs.length - 1]!;
  let k = 0;
  wall.segments.forEach((seg, si) => {
    const { nx, ny } = insertGrid(wall.width, seg.length);
    for (let iy = si === 0 ? 4 : 1; iy < ny; iy += 3) {
      const ix = Math.floor(nx / 2) + (k++ % 2 ? 2 : -2);
      game.dispatch({ type: 'placeHold', blocId: bloc.id, model: 'bac-m', seg: si, ix, iy });
    }
  });
  clients.push({
    id: 1000 + i, profile: 'regulier', level: 5, stamina: 1, mood: 0.8, fatigue: 0, arrivedTick: 0, leaveTick: 999,
    state: 'climbing', x, z: 2, path: [], moveStartMs: 0, untilMs: 60_000,
    goal: { kind: 'bloc', blocId: bloc.id },
    attempt: { blocId: bloc.id, startMs: 0, endMs: 60_000, reached: 1, success: true },
    sends: [], tries: {}, complaints: [], bubble: null, look: i * 977,
  } as unknown as Client);
});
s.clients = clients;
s.time.tick = 0;

const scene = new GymScene(document.getElementById('viewport') as HTMLElement, s);
const rig = scene.rig;
rig.controls.target.set(10, 0, 2);
rig.camera.position.set(22, 6, 12);
rig.camera.zoom = 1.6;
rig.camera.updateProjectionMatrix();

const kInput = document.getElementById('k') as HTMLInputElement;
const anim = document.getElementById('anim') as HTMLInputElement;
const fail = document.getElementById('fail') as HTMLInputElement;
let last = performance.now();
let k = Number(new URLSearchParams(location.search).get('k') ?? 0.5);
if (new URLSearchParams(location.search).has('k')) anim.checked = false;
kInput.value = String(k);
function frame(now: number) {
  const dt = now - last;
  last = now;
  if (anim.checked) {
    k = (k + dt / 12_000) % 1;
    kInput.value = String(k);
  } else k = Number(kInput.value);
  for (const c of clients) if (c.attempt) c.attempt.success = !fail.checked;
  s.clock.carryMs = k * 60_000;
  scene.render(dt, s);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
Object.assign(window, { __scene: scene, __game: game });
