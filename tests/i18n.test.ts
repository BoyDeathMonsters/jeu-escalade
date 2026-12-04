import { describe, expect, it } from 'vitest';
import { translateFr } from '../src/ui/i18n-dyn';

describe('traduction des textes de la simulation (10.4)', () => {
  it('traduit les phrases fixes et les modèles', () => {
    expect(translateFr('Enchaîné !')).toBe('Sent it!');
    expect(translateFr('Trop dur pour un jaune !')).toBe('Too hard for a yellow!');
    expect(translateFr('Lavage terminé : 12 prises propres sont de retour en stock.')).toBe('Washing done: 12 clean holds are back in stock.');
    expect(translateFr('Inès B. rejoint l\'équipe (ouvreur, 2 300 € brut/mois).')).toBe('Inès B. joins the team (setter, 2 300 € gross/month).');
  });

  it("traduit un imprévu, ses choix et la réponse", () => {
    expect(translateFr('🥶 Le chauffage est en panne. Il fait froid dans la salle, les grimpeurs gardent leur doudoune entre deux essais.')).toMatch(/^🥶 The heating is broken\. It’s cold/);
    expect(translateFr('Réparation express (−1 200 €)')).toBe('Express repair (−1 200 €)');
    expect(translateFr('Sans réponse : Attendre le technicien (5 jours) → humeur en baisse pendant 5 j, fréquentation −10 % pendant 5 j')).toBe(
      'No answer: Wait for the technician (5 days) → mood down for 5 days, attendance −10 % for 5 days',
    );
    expect(translateFr('Amende du contrôle de sécurité (−1 500 €, 1 avis à 2 ★).')).toBe('Safety inspection fine (−1 500 €, 1 review at 2 ★).');
  });

  it('laisse un texte inconnu', () => {
    expect(translateFr('Bloc mystère')).toBeUndefined();
  });
});
