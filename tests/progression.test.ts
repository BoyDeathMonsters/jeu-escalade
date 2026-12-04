import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { play } from './bot';

const eur = (c: number) => `${Math.round(c / 100).toLocaleString('fr-FR')} €`;

describe('Rythme de progression (prix réalistes)', () => {
  it('un joueur raisonnable développe sa salle : jalons et trésorerie notés dans docs/progression.md', () => {
    const DAYS = Number(process.env.PROGRESSION_DAYS ?? 120);
    const { milestones, weekly } = play(DAYS);
    const lines = [
      `# Rythme de progression (joueur automatique, difficulté normale, ${DAYS} jours)`,
      '',
      '1 jour de jeu = 1 jour réel à ×1. Le joueur garde une réserve de trésorerie (≈ 3 semaines de charges) avant chaque dépense, remplit ses pans, répare les prises, lave, embauche un ouvreur et renouvelle un secteur par semaine.',
      '',
      'Régénérer : `npx vitest run tests/progression.test.ts` (PROGRESSION_DAYS=200 pour aller plus loin).',
      '',
      '| Jour | Étape | Trésorerie |',
      '|---|---|---|',
      ...milestones.map((m) => `| ${m.day} | ${m.text} | ${eur(m.money)} |`),
      '',
      '| Semaine | Trésorerie | Entrées / sem. | Abonnés | Blocs ouverts | Âge moyen des blocs |',
      '|---|---|---|---|---|---|',
      ...weekly.map((w) => `| ${w.week} | ${eur(w.money)} | ${w.visitors} | ${w.members} | ${w.blocs} | ${(w.age / 7).toFixed(1)} sem. |`),
      '',
    ];
    writeFileSync('docs/progression.md', lines.join('\n'));
    // Garde-fous de rythme (réglage de décembre 2026) : la salle se développe en semaines, pas en mois
    const day = (t: string) => milestones.find((m) => m.text === t)?.day ?? Infinity;
    expect(day('Salle ouverte (accueil, 1 pan)')).toBe(0);
    expect(day('Café')).toBeLessThanOrEqual(14);
    expect(day('Agrandissement (+10 m)')).toBeLessThanOrEqual(30);
    expect(day('2e agrandissement terminé')).toBeLessThanOrEqual(100);
  }, 120_000);
});

