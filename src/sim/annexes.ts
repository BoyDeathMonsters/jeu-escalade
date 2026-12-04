import type { ProfileId } from './clients';
import type { GameState } from './state';

/**
 * Annexes (phase 7) : café, crossfit, boutique… Chaque annexe est un simple fichier JSON
 * dans src/data/annexes/ (7.1) : coût, emprise, entretien, revenus, effets et mobilier.
 * Une annexe se pose comme une zone (outil Construire).
 */

export type VisitWhen = 'arrivee' | 'pause' | 'fin';

export interface FurniturePlacement {
  /** Objet de la bibliothèque (voir PREFABS dans furniture.ts). */
  prefab: string;
  /** Position relative dans la zone (0..1 en largeur et en profondeur). */
  at: [number, number];
  /** Répétition (m) vers la droite et vers le fond, tant que ça rentre. */
  repeat?: [number, number];
  /** Orientation en degrés (0 = face vers +z). */
  rot?: number;
  /** Les clients viennent l'utiliser (place devant l'objet). */
  use?: boolean;
}

export interface AnnexDef {
  id: string;
  label: string;
  icon: string;
  color: string;
  description: string;
  costPerM2Cents: number;
  minAreaM2: number;
  max: number;
  /** Entretien, énergie et personnel, par jour. */
  upkeepDayCents: number;
  /** Bonus de visiteurs à l'unité (0,03 = +3 %). */
  demand?: number;
  /** Profils attirés en plus (part relative). */
  profileBoost?: Partial<Record<ProfileId, number>>;
  /** Nouveau flux de clients (ex. sportifs du crossfit). */
  arrivals?: { profile: ProfileId; perDay: number };
  /** Résiliations en moins pour ces profils d'abonnés (0,3 = −30 %). */
  churnReduction?: Partial<Record<ProfileId, number>>;
  /** Débloque l'abonnement combo. */
  combo?: boolean;
  /** Nombre maximum de personnes en même temps (board LED, salle de sport). */
  maxPeople?: number;
  visit: {
    when: VisitWhen;
    chance: Partial<Record<ProfileId, number>>;
    minutes: [number, number];
    spendCents: [number, number];
    /** Part du prix qui part en achats (marchandises, consommables). */
    costRatio: number;
    mood: number;
    pose: 'sit' | 'stand';
  };
  furniture: FurniturePlacement[];
}

const files = import.meta.glob<AnnexDef>('../data/annexes/*.json', { eager: true, import: 'default' });
export const ANNEXES: Record<string, AnnexDef> = Object.fromEntries(Object.values(files).map((d) => [d.id, d]));
export const ANNEX_IDS = Object.keys(ANNEXES).sort((a, b) => ANNEXES[a]!.costPerM2Cents * ANNEXES[a]!.minAreaM2 - ANNEXES[b]!.costPerM2Cents * ANNEXES[b]!.minAreaM2);

export function isAnnex(type: string): boolean {
  return type in ANNEXES;
}

/** Annexes construites (définitions, une par zone posée). */
export function builtAnnexes(state: GameState): { id: number; def: AnnexDef }[] {
  return state.gym.zones.filter((z) => isAnnex(z.type)).map((z) => ({ id: z.id, def: ANNEXES[z.type]! }));
}

export function hasAnnex(state: GameState, type: string): boolean {
  return state.gym.zones.some((z) => z.type === type);
}

/** Effet des annexes sur les visiteurs à l'unité. */
export function annexDemand(state: GameState): number {
  return 1 + builtAnnexes(state).reduce((a, x) => a + (x.def.demand ?? 0), 0);
}

/** Bonus de part d'un profil (espace kids → plus de découvertes). */
export function profileBoost(state: GameState, profile: ProfileId): number {
  return builtAnnexes(state).reduce((a, x) => a + (x.def.profileBoost?.[profile] ?? 0), 0);
}

/** Résiliations évitées pour un profil (board LED → les forts restent). */
export function churnReduction(state: GameState, profile: ProfileId): number {
  return Math.min(0.8, builtAnnexes(state).reduce((a, x) => a + (x.def.churnReduction?.[profile] ?? 0), 0));
}

export function comboAvailable(state: GameState): boolean {
  return builtAnnexes(state).some((x) => x.def.combo);
}

export function annexUpkeep(state: GameState): number {
  return builtAnnexes(state).reduce((a, x) => a + x.def.upkeepDayCents, 0);
}
