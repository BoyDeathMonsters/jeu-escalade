import DATA from '../data/career.json';
import type { Game, System } from './game';
import { notify } from './inbox';
import { changeMoney, euros, LEDGER_INFO, moneyFx } from './money';
import type { GameState } from './state';

/**
 * Mode carrière (9.1) : 5 paliers d'objectifs, chacun récompensé (déblocages, packs de pros, prime),
 * puis la partie continue sans fin. Mode libre : tout est débloqué, budget au choix.
 * Déblocages (9.2) : annexes, cours, groupes, compétitions, agrandissements.
 */
export const CAREER = DATA;
export type GameMode = 'carriere' | 'libre';
export type PackType = 'standard' | 'premium';

export interface CareerTier {
  name: string;
  icon: string;
  goals: { metric: string; value: number; label: string }[];
  reward: { unlocks: string[]; packs: Partial<Record<PackType, number>>; moneyCents: number };
}
export const TIERS = DATA.tiers as CareerTier[];

export interface Career {
  mode: GameMode;
  /** Nombre de paliers atteints (0 à TIERS.length). */
  tier: number;
  /** Jour où chaque palier a été atteint. */
  tierDays: number[];
  unlocked: string[];
  /** Compteurs cumulés pour les objectifs. */
  totals: { visitors: number; competitions: number };
}

export function emptyCareer(mode: GameMode = 'libre'): Career {
  return { mode, tier: 0, tierDays: [], unlocked: [], totals: { visitors: 0, competitions: 0 } };
}

// ---------------------------------------------------------------- Déblocages

/** Ce qui n'est pas dans la liste des déblocages est toujours disponible. */
export function isUnlocked(state: GameState, feature: string): boolean {
  const c = state.career;
  if (!c || c.mode === 'libre') return true;
  if (!(feature in DATA.features)) return true;
  return c.unlocked.includes(feature);
}

/** Palier qui débloque une fonction (index), ou -1. */
export function unlockTier(feature: string): number {
  return TIERS.findIndex((t) => t.reward.unlocks.includes(feature));
}

export function lockReason(feature: string): string {
  const i = unlockTier(feature);
  return i < 0 ? 'Pas encore disponible' : `🔒 Débloqué au palier ${i + 1} « ${TIERS[i]!.name} » (mode carrière)`;
}

// ---------------------------------------------------------------- Objectifs

export function careerMetrics(state: GameState): Record<string, number> {
  const s = state;
  const recettes = (w: { ledger: Record<string, number | undefined> }) =>
    Object.entries(w.ledger).reduce((a, [k, v]) => a + (LEDGER_INFO[k as keyof typeof LEDGER_INFO]?.group === 'recettes' && k !== 'primes' ? (v ?? 0) : 0), 0);
  return {
    openBlocs: s.gym.blocs.filter((b) => b.status === 'open' && b.gradeIdx !== null && !b.incident).length,
    visitors: s.career?.totals.visitors ?? 0,
    members: s.finance.members.length,
    walls: s.gym.walls.length,
    stars: s.gym.reputation.stars,
    employees: s.staff.employees.length,
    annexes: s.gym.zones.filter((z) => !['accueil', 'vestiaire', 'repos'].includes(z.type)).length,
    competitions: s.career?.totals.competitions ?? 0,
    extensions: (s.building.extensionsDone ?? []).length,
    weekRevenue: Math.max(0, ...s.stats.weeks.map((w) => recettes(w as never))),
  };
}

export function goalsStatus(state: GameState, tier: CareerTier): { label: string; value: number; target: number; done: boolean }[] {
  const m = careerMetrics(state);
  return tier.goals.map((g) => ({ label: g.label, value: m[g.metric] ?? 0, target: g.value, done: (m[g.metric] ?? 0) >= g.value - 1e-9 }));
}

export function currentTier(state: GameState): CareerTier | null {
  const c = state.career;
  return c && c.mode === 'carriere' && c.tier < TIERS.length ? TIERS[c.tier]! : null;
}

/** Atteint le palier en cours si tous ses objectifs sont remplis : récompenses et message. */
export function checkCareer(game: Game): boolean {
  const s = game.state;
  const tier = currentTier(s);
  if (!tier || !goalsStatus(s, tier).every((g) => g.done)) return false;
  const c = s.career;
  c.tier++;
  c.tierDays.push(s.time.day);
  c.unlocked.push(...tier.reward.unlocks.filter((u) => !c.unlocked.includes(u)));
  for (const [k, n] of Object.entries(tier.reward.packs)) s.pros.packs[k as PackType] = (s.pros.packs[k as PackType] ?? 0) + (n ?? 0);
  if (tier.reward.moneyCents) {
    changeMoney(game, tier.reward.moneyCents, `Prime : palier ${c.tier}`, 'primes');
    moneyFx(game, tier.reward.moneyCents);
  }
  const unlocks = tier.reward.unlocks.map((u) => DATA.features[u as keyof typeof DATA.features]).join(', ');
  const packs = Object.entries(tier.reward.packs).map(([k, n]) => `${n} pack${n! > 1 ? 's' : ''} ${k}`).join(', ');
  notify(
    game,
    'info',
    `${tier.icon} Palier ${c.tier} atteint : « ${tier.name} » ! Récompenses : ${[unlocks && `débloqué ${unlocks}`, packs, tier.reward.moneyCents && `prime de ${euros(tier.reward.moneyCents)}`].filter(Boolean).join(' · ')}.${
      c.tier === TIERS.length ? ' Dernier palier : la salle continue à grandir sans fin.' : ''
    }`,
  );
  if (unlocks) notify(game, 'info', `🔓 Débloqué : ${unlocks}`);
  game.bus.emit('career:changed', {});
  return true;
}

export class CareerSystem implements System {
  readonly name = 'career';
  tick(game: Game): void {
    if (game.state.time.minute % 30 === 0) while (checkCareer(game));
  }
}
