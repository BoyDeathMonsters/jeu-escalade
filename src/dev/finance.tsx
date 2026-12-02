/**
 * Banc d'essai (dev uniquement) : une salle type jouée 3 semaines (calcul agrégé), puis l'écran Compta.
 * Ouvrir http://localhost:5173/dev/finance.html
 */
import { render } from 'preact';
import { installSystems } from '../sim/clientSystem';
import { TimeDriver } from '../sim/driver';
import { Game } from '../sim/game';
import { colorForGrade, defaultGradeScale } from '../sim/grades';
import { FinanceModal } from '../ui/FinanceUi';
import { Store } from '../ui/store';
import type { ToolController } from '../ui/tools';
import '../style.css';

const game = installSystems(Game.create(11, { day: 0, minute: 0 }));
const s = game.state;
const money = s.gym.money;
s.gym.money = 1e9;
game.dispatch({ type: 'buildZone', spec: { type: 'accueil', x: 14, z: 9, w: 3, d: 2 } });
const walls = [4.5, 14].map((x, i) => (game.dispatch({ type: 'buildWall', spec: { x, z: 0.5, rot: 0, width: 8, segments: [{ length: 4.2 + i * 0.6, angle: i * 30 }], mats: true } }) as { id: number }).id);
for (let i = 0; i < 30; i++) {
  const g = [0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 8, 9, 10, 11, 12, 13][i % 20]!;
  s.gym.blocs.push({ id: s.gym.nextId++, wallId: walls[i % 2]!, color: colorForGrade(defaultGradeScale(), g), name: `B${i}`, status: 'open', setDay: 0, gradeIdx: g, trueIdx: g });
}
game.bus.emit('setting:changed', { wallId: walls[0]! });
s.gym.money = money - 6_000_000;
s.stats.days = [];
s.stats.weeks = [];
new TimeDriver(game, 60_000).catchUp(Number(new URLSearchParams(location.search).get('days') ?? 22) * 1440 * 60_000);
game.takeAbsenceReport();

const ui = new Store({ financeOpen: true });
const tools = {
  ui,
  run: (cmd: Parameters<Game['dispatch']>[0]) => {
    const r = game.dispatch(cmd);
    if (!r.ok) alert(r.reason);
    draw();
    return r.ok;
  },
} as unknown as ToolController;
function draw() {
  render(<FinanceModal game={game} tools={tools} />, document.getElementById('app')!);
}
draw();
Object.assign(window, { __game: game });
