import type { Wall } from './building';
import { COLOR_INFO, colorForGrade, gradeLabel, GRADE_COLORS, clampGrade, type GradeColor, type GradeScale } from './grades';
import { holdModel, holdRadius, insertPoint, isValidInsert, type InsertRef, type WallPoint } from './holds';
import type { GameState } from './state';

/** Ouverture : prises posées, blocs, estimation de cotation et validations. */

export type HoldRole = 'start' | 'hand' | 'foot' | 'top';
export const ROLE_LABELS: Record<HoldRole, string> = { start: 'Départ', hand: 'Main', foot: 'Pied', top: 'Top' };

export interface PlacedHold extends InsertRef {
  id: number;
  model: string;
  color: GradeColor;
  wallId: number;
  blocId: number;
  role: HoldRole;
  /** Rotation autour de la vis, en degrés (0 = bord vers le haut). */
  rot: number;
  /** Usure : 0 propre → 1 très gommée. */
  wear?: number;
  spun?: boolean;
  broken?: boolean;
}

export interface Bloc {
  id: number;
  wallId: number;
  color: GradeColor;
  name: string;
  /** draft = en cours d'ouverture (fermé au public), open = ouvert. */
  status: 'draft' | 'open';
  setDay: number;
  /** Cotation estimée (indice Font) au moment où le bloc a été terminé. */
  gradeIdx: number | null;
  /** Difficulté réelle, cachée (estimation ± erreur de l'ouvreur) : c'est elle que ressentent les clients. */
  trueIdx?: number | null;
  /**
   * Cotation affichée (étiquette au départ) quand elle diffère de la couleur des prises.
   * Changer l'étiquette ne demande pas de démonter le bloc, comme en salle.
   */
  label?: GradeColor | null;
  /** Gommage moyen des prises de main (0 propre → 1 très gommé) : le bloc devient plus dur. */
  wear?: number;
  /** Prise tournée ou cassée : le bloc est fermé jusqu'à la réparation. */
  incident?: { kind: 'spun' | 'broken'; holdId: number; day: number } | null;
  /** Ouverture guidée (12.7) : les prises prévues, montrées en transparence jusqu'à ce qu'on les pose. */
  guide?: { model: string; seg: number; ix: number; iy: number; role: HoldRole }[];
}

/** Couleur de cotation annoncée aux grimpeurs (étiquette, sinon couleur des prises). */
export function gradeColorOf(b: Pick<Bloc, 'color' | 'label'>): GradeColor {
  return b.label ?? b.color;
}

const m = (x: number) => `${(Math.round(x * 100) / 100).toLocaleString('fr-FR')} m`;

// ---------------------------------------------------------------- Placement

export function canPlaceHold(state: GameState, wall: Wall, ref: InsertRef, modelId: string, ignoreId?: number): string | null {
  if (!isValidInsert(wall, ref)) return "Pas d'insert à cet endroit";
  const model = holdModel(modelId);
  const p = insertPoint(wall, ref);
  const r = holdRadius(model);
  if (Math.abs(p.u) + r * 0.6 > wall.width / 2) return 'Dépasse du bord du pan';
  for (const h of state.gym.holds) {
    if (h.wallId !== wall.id || h.id === ignoreId) continue;
    if (h.seg === ref.seg && h.ix === ref.ix && h.iy === ref.iy) return 'Insert déjà occupé';
    const q = insertPoint(wall, h);
    const d = Math.hypot(p.u - q.u, p.s - q.s);
    const other = holdModel(h.model);
    if (d < (r + holdRadius(other)) * 0.75) return `Trop proche de « ${other.name} » (${Math.round(d * 100)} cm)`;
  }
  return null;
}

// ---------------------------------------------------------------- Cotation

/** Surcoût d'inclinaison, en crans : dalle −10° → −0,5 · vertical 0 · 30° → 3 · 45° → 4,5 · toit → 6. */
export function angleBonus(angle: number): number {
  if (angle <= 0) return angle * 0.05;
  if (angle <= 45) return angle / 10;
  return 4.5 + (angle - 45) / 30;
}

export interface Move {
  fromId: number;
  toId: number;
  distance: number;
  difficulty: number;
}

export interface GradeEstimate {
  index: number;
  label: string;
  moves: Move[];
}

interface Located {
  hold: PlacedHold;
  p: WallPoint;
}

function locate(wall: Wall, holds: PlacedHold[]): Located[] {
  return holds.map((hold) => ({ hold, p: insertPoint(wall, hold) }));
}

/** Prises de main dans l'ordre de la grimpe : départ le plus haut, puis les mains au-dessus, puis le top. */
function handSequence(located: Located[]): Located[] {
  const hands = located.filter((l) => l.hold.role !== 'foot').sort((a, b) => a.p.s - b.p.s);
  const starts = hands.filter((l) => l.hold.role === 'start');
  const from = starts.length ? starts[starts.length - 1]! : hands[0];
  if (!from) return [];
  const top = hands.find((l) => l.hold.role === 'top');
  const middle = hands.filter((l) => l.hold.role === 'hand' && l.p.s > from.p.s && (!top || l.p.s < top.p.s));
  return [from, ...middle, ...(top && top !== from ? [top] : [])];
}

/**
 * Heuristique de cotation (indice Font). Pour chaque mouvement de main :
 * difficulté de la prise visée + inclinaison (qui pénalise davantage les petites prises)
 * + allonge au-delà de 70 cm + absence de pieds utilisables. Bloc = mouvement le plus dur
 * + un bonus de continuité quand plusieurs mouvements sont proches du crux.
 */
export function estimateGrade(wall: Wall, holds: PlacedHold[]): GradeEstimate | null {
  const located = locate(wall, holds);
  const seq = handSequence(located);
  const first = seq[0];
  if (!first) return null;
  const firstModel = holdModel(first.hold.model);
  const moves: Move[] = [];
  for (let i = 1; i < seq.length; i++) {
    const a = seq[i - 1] as Located;
    const b = seq[i] as Located;
    const d = Math.hypot(a.p.u - b.p.u, a.p.s - b.p.s);
    const g = holdModel(b.hold.model).grip;
    const feetOk =
      b.p.y < 1.2 ||
      located.some((l) => l.hold.role !== 'top' && l.p.s >= b.p.s - 1.7 && l.p.s <= b.p.s - 0.45 && Math.abs(l.p.u - b.p.u) < 1);
    const reach = Math.max(0, d - 0.7) * 4 + (d < 0.2 ? 0.3 : 0);
    const diff = g + angleBonus(b.p.angle) * (0.6 + 0.12 * Math.max(g, 0)) + reach + (feetOk ? 0 : 1.5);
    moves.push({ fromId: a.hold.id, toId: b.hold.id, distance: d, difficulty: diff });
  }
  const base = firstModel.grip + angleBonus(first.p.angle) * 0.6;
  const crux = Math.max(base, ...moves.map((mv) => mv.difficulty));
  const near = moves.filter((mv) => mv.difficulty >= crux - 1).length;
  const index = clampGrade(crux + Math.min(1.5, 0.25 * Math.max(0, near - 1)));
  return { index, label: gradeLabel(index), moves };
}

// ---------------------------------------------------------------- Validation

export interface BlocCheck {
  errors: string[];
  warnings: string[];
  estimate: GradeEstimate | null;
  estimatedColor: GradeColor | null;
}

export function blocHolds(state: GameState, blocId: number): PlacedHold[] {
  return state.gym.holds.filter((h) => h.blocId === blocId);
}

export function checkBloc(state: GameState, bloc: Bloc): BlocCheck {
  const wall = state.gym.walls.find((w) => w.id === bloc.wallId);
  const res: BlocCheck = { errors: [], warnings: [], estimate: null, estimatedColor: null };
  if (!wall) return { ...res, errors: ['Pan introuvable'] };
  const holds = blocHolds(state, bloc.id);
  const located = locate(wall, holds);
  const starts = located.filter((l) => l.hold.role === 'start');
  const tops = located.filter((l) => l.hold.role === 'top');

  if (holds.length < 3) res.errors.push('Un bloc a au moins 3 prises');
  if (!starts.length) res.errors.push('Marque au moins une prise de départ (D)');
  if (starts.length > 2) res.errors.push('2 prises de départ maximum');
  if (!tops.length) res.errors.push('Marque la prise de top (T)');
  if (tops.length > 1) res.errors.push('Une seule prise de top');
  const highestStart = Math.max(...starts.map((l) => l.p.y));
  if (starts.length && highestStart > 2) res.errors.push(`Départ trop haut (${m(highestStart)}) : un départ se prend depuis le sol`);
  const top = tops[0];
  if (top && located.some((l) => l.hold.role !== 'foot' && l.p.s > top.p.s + 1e-6)) res.errors.push('Le top doit être la prise de main la plus haute');

  res.estimate = estimateGrade(wall, holds);
  for (const mv of res.estimate?.moves ?? []) {
    const to = located.find((l) => l.hold.id === mv.toId) as Located;
    if (mv.distance > 1.8)
      res.errors.push(
        to.hold.role === 'top' ? `Top inatteignable : ${m(mv.distance)} depuis la prise précédente` : `Mouvement impossible : ${m(mv.distance)} entre deux prises`,
      );
    else if (mv.distance > 1.1 && to.p.y > 3.2) res.warnings.push(`Jeté à ${m(to.p.y)} de haut : chute dangereuse`);
  }
  if (holds.length >= 3 && !located.some((l) => l.hold.role === 'foot')) res.warnings.push('Aucune prise de pied : bloc très physique');

  if (res.estimate) {
    const scale = state.gym.gradeScale;
    const est = colorForGrade(scale, res.estimate.index);
    res.estimatedColor = est;
    const shown = gradeColorOf(bloc);
    if (est !== shown) {
      const harder = GRADE_COLORS.indexOf(est) > GRADE_COLORS.indexOf(shown);
      res.warnings.push(
        `Estimation ${res.estimate.label} (${COLOR_INFO[est].label.toLowerCase()}) : plus ${harder ? 'dur' : 'facile'} qu'un ${COLOR_INFO[shown].label.toLowerCase()}`,
      );
    }
  }
  return res;
}

/** Couleur que mérite un bloc terminé selon l'échelle actuelle (change si on modifie l'échelle). */
export function estimatedColorOf(scale: GradeScale, bloc: Bloc): GradeColor | null {
  return bloc.gradeIdx === null ? null : colorForGrade(scale, bloc.gradeIdx);
}

export function nextBlocName(state: GameState, color: GradeColor): string {
  const label = COLOR_INFO[color].label;
  const used = new Set(state.gym.blocs.map((b) => b.name));
  let n = 1;
  while (used.has(`${label} ${n}`)) n++;
  return `${label} ${n}`;
}
