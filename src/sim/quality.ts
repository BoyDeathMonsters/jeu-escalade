import { trueGrade, openBlocs } from './clients';
import { colorRange, GRADE_COLORS } from './grades';
import { gradeColorOf } from './setting';
import { welcomeBonus } from './staff';
import type { GameState } from './state';

/**
 * Qualité de la salle (12.5) : ce qui met les grimpeurs de bonne humeur dès l'arrivée, donc fait
 * monter les avis. Chaque levier est à la main du joueur ; la liste sert aussi aux 💡 Conseils.
 */
export interface QualityFactor {
  id: 'variete' | 'quantite' | 'cotation' | 'confort' | 'proprete' | 'accueil';
  label: string;
  /** Bonus d'humeur à l'arrivée (peut être négatif pour la cotation). */
  value: number;
  max: number;
  /** Ce qu'il faut faire pour gagner le reste. */
  tip: string;
}

const MAIN_COLORS = GRADE_COLORS.slice(0, 5); // jaune → noir : ce que la plupart des clients grimpent

export function qualityFactors(state: GameState): QualityFactor[] {
  const open = openBlocs(state);
  const colors = new Set(open.map((b) => gradeColorOf(b)));
  const variety = MAIN_COLORS.filter((c) => colors.has(c)).length / MAIN_COLORS.length;
  const quantity = Math.min(1, open.length / 20);
  // Cotation juste : part des blocs dont la difficulté réelle reste dans la tranche de leur couleur (½ cran de marge)
  const fair = open.length
    ? open.filter((b) => {
        const [lo, hi] = colorRange(state.gym.gradeScale, gradeColorOf(b));
        const g = trueGrade(b);
        return g >= lo - 0.5 && g <= hi + 0.5;
      }).length / open.length
    : 0.5;
  const zones = new Set(state.gym.zones.map((z) => z.type));
  const comfort = (zones.has('vestiaire') ? 0.5 : 0) + (zones.has('repos') ? 0.5 : 0);
  const clean = (state.gym.decor.some((d) => d.type === 'brosses') ? 0.4 : 0) + (state.staff.employees.some((e) => e.role === 'entretien') ? 0.6 : 0);
  return [
    { id: 'variete', label: 'Toutes les couleurs (jaune → noir)', value: 0.05 * variety, max: 0.05, tip: 'Ouvre au moins un bloc de chaque couleur, du jaune au noir' },
    { id: 'quantite', label: 'Assez de blocs (20 et plus)', value: 0.03 * quantity, max: 0.03, tip: 'Ouvre plus de blocs (20 ou plus)' },
    { id: 'cotation', label: 'Cotation juste', value: 0.1 * (fair - 0.5), max: 0.05, tip: 'Recote les blocs dont les clients se plaignent (🏷️ coter) ou prends un ouvreur plus précis' },
    { id: 'confort', label: 'Vestiaires et coin repos', value: 0.04 * comfort, max: 0.04, tip: 'Construis des vestiaires et un coin repos' },
    { id: 'proprete', label: 'Propreté (brosses, entretien)', value: 0.04 * clean, max: 0.04, tip: 'Pose des brosses et embauche quelqu’un à l’entretien' },
    { id: 'accueil', label: 'Accueil par un employé', value: welcomeBonus(state), max: 0.05, tip: 'Embauche un employé d’accueil compétent' },
  ];
}

/** Bonus d'humeur total à l'arrivée. */
export function qualityBonus(state: GameState): number {
  return qualityFactors(state).reduce((a, f) => a + f.value, 0);
}
