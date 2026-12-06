import type { Game } from './game';
import { colorForGrade, colorRange, MAX_GRADE, type GradeColor } from './grades';
import { holdModel, insertGrid, insertLocal, stockKey, type HoldModel } from './holds';
import { nextFloat, nextNormal } from './rng';
import { canPlaceHold, estimateGrade, nextBlocName, type PlacedHold } from './setting';
import type { SetStyle } from './staff';
import { gradingSd } from './staff';

/**
 * L'ouvreur ouvre un bloc tout seul (6.5) : il cherche une place libre sur le pan, choisit des prises
 * du stock dans la couleur demandée et vise le milieu de la tranche de cotation. Un ouvreur compétent
 * vérifie et ajuste son bloc plusieurs fois, et le cote juste ; un débutant se trompe plus souvent.
 */

const STYLE_TYPES: Record<SetStyle, string[]> = {
  varie: [],
  technique: ['reglette', 'laterale', 'inversee', 'bidoigt'],
  force: ['pince', 'plat', 'macro'],
  dalle: ['bac', 'plat', 'reglette'],
};

type Result = { ok: true; id: number } | { ok: false; reason: string };

export interface Planned {
  model: string;
  seg: number;
  ix: number;
  iy: number;
  role: PlacedHold['role'];
}

/** Ce que ferait l'ouvreur : prises (du stock), inserts libres et rôles, sans rien poser (12.7, mode guidé). */
export function planBloc(game: Game, wallId: number, color: GradeColor, skill: number, style: SetStyle, strict = false): { ok: true; holds: Planned[] } | { ok: false; reason: string } {
  const s = game.state;
  const wall = s.gym.walls.find((w) => w.id === wallId);
  if (!wall) return { ok: false, reason: 'pan introuvable' };
  const W = wall.width;
  const total = wall.segments.reduce((a, x) => a + x.length, 0);

  // Couloir libre : là où les prises déjà posées sont le plus loin
  const placed = s.gym.holds.filter((h) => h.wallId === wall.id).map((h) => insertLocal(W, h.ix, h.iy).u);
  let lane = 0;
  let clearance = -1;
  for (let u = -W / 2 + 0.4; u <= W / 2 - 0.4 + 1e-6; u += 0.2) {
    const c = placed.length ? Math.min(...placed.map((p) => Math.abs(p - u))) : 9;
    const jitter = nextFloat(s.rng) * 0.01;
    if (c + jitter > clearance) {
      clearance = c + jitter;
      lane = u;
    }
  }
  if (clearance < 0.3) return { ok: false, reason: 'plus de place libre sur le pan' };

  // Prises disponibles dans la couleur
  const stock = { ...s.gym.holdStock };
  const avail = (usage: 'hand' | 'foot') =>
    Object.keys(stock)
      .filter((k) => k.endsWith(`:${color}`) && (stock[k] ?? 0) > 0)
      .map((k) => holdModel(k.slice(0, k.lastIndexOf(':'))))
      .filter((m) => (usage === 'foot' ? m.usage === 'foot' : m.usage !== 'foot'));
  if (avail('hand').length === 0) return { ok: false, reason: `plus de prises de main ${color} en stock` };

  const [lo, hi] = colorRange(s.gym.gradeScale, color);
  const target = (lo + Math.min(hi, MAX_GRADE)) / 2;
  const liked = STYLE_TYPES[style];

  const toRef = (sG: number, u: number) => {
    let seg = 0;
    let rest = sG;
    while (seg < wall.segments.length - 1 && rest > wall.segments[seg]!.length) {
      rest -= wall.segments[seg]!.length;
      seg++;
    }
    const L = wall.segments[seg]!.length;
    const { nx, ny } = insertGrid(W, L);
    const iy = Math.max(0, Math.min(ny - 1, Math.round((rest - 0.1) / 0.2)));
    const stag = ((iy % 2) - 0.5) * 0.05;
    const ix = Math.max(0, Math.min(nx - 1, Math.round((u + W / 2 - 0.1 - stag) / 0.2)));
    return { seg, ix, iy };
  };

  /** Un bloc pour une adhérence visée : prises du stock les plus proches de cette difficulté. */
  const plan = (grip: number, height: number): Planned[] | null => {
    const left = { ...stock };
    const take = (usage: 'hand' | 'foot', want: number): HoldModel | null => {
      const ms = avail(usage).filter((m) => (left[stockKey(m.id, color)] ?? 0) > 0);
      if (!ms.length) return null;
      const score = (m: HoldModel) => Math.abs(m.grip - want) - (liked.includes(m.type) ? 0.8 : 0) + nextFloat(s.rng) * 0.3;
      const m = ms.sort((a, b) => score(a) - score(b))[0]!;
      left[stockKey(m.id, color)]! -= 1;
      return m;
    };
    const step = Math.max(0.45, Math.min(1.05, 0.5 + 0.045 * target));
    const out: Planned[] = [];
    const hands: number[] = [];
    for (let sG = 0.9, i = 0; sG <= Math.min(height, total - 0.15) + 1e-6; sG += step * (0.9 + 0.2 * nextFloat(s.rng)), i++) hands.push(sG);
    if (hands.length < 3) return null;
    hands.forEach((sG, i) => {
      const m = take('hand', i === hands.length - 1 ? grip - 1.5 : grip);
      if (m) out.push({ model: m.id, role: i === 0 ? 'start' : i === hands.length - 1 ? 'top' : 'hand', ...toRef(sG, lane + (i % 2 ? 0.1 : -0.1)) });
    });
    if (out.filter((p) => p.role !== 'foot').length < 3) return null;
    if (!out.some((p) => p.role === 'top')) out[out.length - 1]!.role = 'top';
    for (let k = 0; k < Math.min(5, hands.length); k++) {
      const fs = hands[k]! - 1;
      if (fs < 0.2) continue;
      const m = take('foot', grip);
      if (m) out.push({ model: m.id, role: 'foot', ...toRef(fs, lane + (k % 2 ? 0.25 : -0.25)) });
    }
    const m = take('foot', grip);
    if (m) out.push({ model: m.id, role: 'foot', ...toRef(0.3, lane + 0.2) });
    return out;
  };

  const asHolds = (p: Planned[]): PlacedHold[] =>
    p.map((x, i) => ({ id: -1 - i, model: x.model, color, wallId: wall.id, blocId: -1, seg: x.seg, ix: x.ix, iy: x.iy, rot: 0, role: x.role }));

  // Essais successifs : un ouvreur compétent ajuste son bloc jusqu'à tomber dans la couleur
  const tries = skill >= 0.7 ? 6 : skill >= 0.4 ? 3 : 1;
  let grip = target - 2;
  let height = 4.2;
  let best: { p: Planned[]; est: number } | null = null;
  for (let t = 0; t < tries; t++) {
    const p = plan(grip, height);
    if (!p) break;
    const est = estimateGrade(wall, asHolds(p))?.index ?? target;
    if (!best || Math.abs(est - target) < Math.abs(best.est - target)) best = { p, est };
    if (est >= lo && est <= hi) break;
    grip += (target - est) * 0.8;
    if (est > hi && grip < -0.4) height = Math.max(2.2, height - 0.6); // trop dur même avec des bacs : bloc plus court
  }
  if (!best) return { ok: false, reason: 'pas assez de prises pour un bloc complet' };
  // Le gérant (modes rapide et guidé) refuse un bloc qui ne tomberait pas dans la couleur voulue
  if (strict && (best.est < lo - 1 || best.est > hi + 1)) return { ok: false, reason: `Pas les bonnes prises en stock pour un bloc ${color} : achète un pack (bacs, prises de pied)` };

  // Inserts réellement libres (les prises prévues se gênent aussi entre elles)
  const out: Planned[] = [];
  const temp: PlacedHold[] = [];
  for (const x of best.p) {
    for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]] as const) {
      const ref = { seg: x.seg, ix: x.ix + dx, iy: x.iy + dy };
      if (!canPlaceHold(s, wall, ref, x.model)) {
        const h: PlacedHold = { id: -1000 - out.length, model: x.model, color, wallId: wall.id, blocId: -1, ...ref, rot: 0, role: x.role };
        s.gym.holds.push(h);
        temp.push(h);
        out.push({ ...x, ...ref });
        break;
      }
    }
  }
  s.gym.holds = s.gym.holds.filter((h) => !temp.includes(h));
  if (out.filter((h) => h.role !== 'foot').length < 3) return { ok: false, reason: 'pas assez de place pour poser les prises' };
  if (!out.some((h) => h.role === 'top')) out.filter((h) => h.role !== 'foot').sort((a, b) => b.seg - a.seg || b.iy - a.iy)[0]!.role = 'top';
  return { ok: true, holds: out };
}

export function autoSetBloc(game: Game, wallId: number, color: GradeColor, skill: number, style: SetStyle, strict = false): Result {
  const s = game.state;
  const wall = s.gym.walls.find((w) => w.id === wallId);
  if (!wall) return { ok: false, reason: 'pan introuvable' };
  const planned = planBloc(game, wallId, color, skill, style, strict);
  if (!planned.ok) return planned;
  const id = s.gym.nextId++;
  const holds: PlacedHold[] = planned.holds.map((x) => ({ id: s.gym.nextId++, model: x.model, color, wallId: wall.id, blocId: id, seg: x.seg, ix: x.ix, iy: x.iy, rot: 0, role: x.role }));
  for (const h of holds) {
    s.gym.holds.push(h);
    s.gym.holdStock[stockKey(h.model, color)]! -= 1;
  }
  const [lo, hi] = colorRange(s.gym.gradeScale, color);
  const target = (lo + Math.min(hi, MAX_GRADE)) / 2;
  const real = estimateGrade(wall, holds)?.index ?? target;
  const shown = Math.max(0, Math.min(MAX_GRADE, Math.round(real + nextNormal(s.rng, 0, gradingSd(skill)))));
  const shownColor = colorForGrade(s.gym.gradeScale, shown);
  s.gym.blocs.push({
    id,
    wallId: wall.id,
    color,
    name: nextBlocName(s, color),
    status: 'open',
    setDay: s.time.day,
    gradeIdx: shown,
    trueIdx: real,
    label: shownColor === color ? null : shownColor,
  });
  game.bus.emit('stock:changed', {});
  game.bus.emit('setting:changed', { wallId: wall.id });
  return { ok: true, id };
}
