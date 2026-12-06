import data from '../data/prestige.json';
import CAREER_DATA from '../data/career.json';
import type { Game } from './game';
import { notify } from './inbox';
import type { GameState } from './state';

/**
 * Prestige (12.18) : une fois la carrière terminée, on recommence une salle de zéro avec des points
 * à dépenser dans un arbre de compétences. Les bonus s'ajoutent à chaque nouvelle salle, jusqu'au maximum.
 */
export type PrestigeKind =
  | 'arrivals'
  | 'churn'
  | 'join'
  | 'mood'
  | 'startStars'
  | 'annexes'
  | 'startMoney'
  | 'rent'
  | 'salaries'
  | 'holdsPrice'
  | 'quickSet'
  | 'setterSpeed'
  | 'startPacks';

export interface PrestigeNode {
  id: string;
  branch: string;
  icon: string;
  label: string;
  kind: PrestigeKind;
  perLevel: number;
  max: number;
  unit: 'pct' | 'pctLess' | 'pts' | 'stars' | 'secondsLess' | 'blocs' | 'packs';
  requires?: string;
  start?: boolean;
}

export interface PrestigeState {
  /** Nombre de prestiges faits. */
  level: number;
  /** Points à dépenser. */
  points: number;
  /** Points gagnés en tout. */
  earned: number;
  tree: Record<string, number>;
}

export const PRESTIGE = data;
export const PRESTIGE_NODES = data.nodes as PrestigeNode[];

export function emptyPrestige(): PrestigeState {
  return { level: 0, points: 0, earned: 0, tree: {} };
}

/** Somme d'un bonus de prestige (0 sans prestige). */
export function prestigeBonus(state: Pick<GameState, 'prestige'>, kind: PrestigeKind): number {
  const p = state.prestige;
  if (!p) return 0;
  let sum = 0;
  for (const n of PRESTIGE_NODES) if (n.kind === kind) sum += (p.tree[n.id] ?? 0) * n.perLevel;
  return sum;
}

/** Coût du prochain niveau d'une compétence (le niveau n coûte n points). */
export function nodeCost(p: PrestigeState, node: PrestigeNode): number | null {
  const lvl = p.tree[node.id] ?? 0;
  return lvl >= node.max ? null : lvl + 1;
}

export function nodeLocked(p: PrestigeState, node: PrestigeNode): boolean {
  return !!node.requires && !(p.tree[node.requires] ?? 0);
}

/** Tout l'arbre est au maximum. */
export function prestigeMaxed(p: PrestigeState | undefined): boolean {
  return !!p && PRESTIGE_NODES.every((n) => (p.tree[n.id] ?? 0) >= n.max);
}

/** La carrière est finie : on peut faire un prestige. */
export function canPrestige(state: GameState): boolean {
  return state.career?.mode === 'carriere' && state.career.tier >= CAREER_DATA.tiers.length;
}

/** Points gagnés en faisant un prestige maintenant : selon la taille et la qualité de la salle. */
export function prestigePointsFor(state: GameState): number {
  const P = data.points;
  const members = Math.floor(state.finance.members.length / P.perMembers);
  const stars = Math.max(0, Math.floor((state.gym.reputation.stars - P.perHalfStarAbove) * 2));
  const revenue = Math.floor((state.pros?.xpCents ?? 0) / P.perRevenueCents);
  return Math.min(P.maxPerRun, P.base + members + stars + revenue);
}

/** Ce que la prochaine salle garde : niveau + 1, points gagnés ajoutés, arbre intact. */
export function nextPrestige(state: GameState): PrestigeState {
  const p = state.prestige ?? emptyPrestige();
  const gain = prestigePointsFor(state);
  return { level: p.level + 1, points: p.points + gain, earned: p.earned + gain, tree: { ...p.tree } };
}

export type PrestigeCommand = { type: 'buyPrestige'; node: string };

type Result = { ok: true } | { ok: false; reason: string };

export const PRESTIGE_HANDLERS = {
  buyPrestige(game: Game, { node }: { node: string }): Result {
    const s = game.state;
    const p = (s.prestige ??= emptyPrestige());
    const n = PRESTIGE_NODES.find((x) => x.id === node);
    if (!n) return { ok: false, reason: 'Compétence inconnue' };
    if (nodeLocked(p, n)) return { ok: false, reason: 'Débloque d’abord la compétence précédente' };
    const cost = nodeCost(p, n);
    if (cost === null) return { ok: false, reason: 'Déjà au maximum' };
    if (p.points < cost) return { ok: false, reason: 'Pas assez de points de prestige' };
    p.points -= cost;
    p.tree[n.id] = (p.tree[n.id] ?? 0) + 1;
    if (prestigeMaxed(p)) notify(game, 'info', '🏆 Prestige au maximum : toutes les compétences sont au plus haut niveau !');
    game.bus.emit('career:changed', {});
    return { ok: true };
  },
};
