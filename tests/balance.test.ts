import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DIFFICULTIES, DIFFICULTY_IDS } from '../src/sim/economy';
import { play } from './bot';

/**
 * Équilibrage (9.3) : le joueur automatique joue 52 semaines dans chaque difficulté.
 * Lancer avec « npm run balance » (long) ; le rapport est écrit dans docs/equilibrage.md.
 */
const DAYS = Number(process.env.BALANCE_DAYS ?? 364);
const eur = (c: number) => `${Math.round(c / 100).toLocaleString('fr-FR')} €`;

describe('Équilibrage sur 52 semaines (9.3, 9.4)', () => {
  it('un joueur moyen dans chaque difficulté : rentabilité, trésorerie, abonnés, jalons', () => {
    const rows: string[] = [];
    const details: string[] = [];
    const result: Record<string, { payback: number | null; final: number; members: number; bankrupt: boolean }> = {};
    for (const d of DIFFICULTY_IDS) {
      const start = DIFFICULTIES[d].startMoneyCents;
      const { milestones, weekly, game } = play(DAYS, 2026, d);
      // Rentable : la trésorerie repasse au-dessus du budget de départ, une fois les premiers travaux payés
      const payback = weekly.find((w, i) => i > 0 && w.money >= start)?.week ?? null;
      const s = game.state;
      result[d] = { payback, final: s.gym.money, members: s.finance.members.length, bankrupt: s.finance.bankrupt };
      const at = (t: string) => milestones.find((m) => m.text === t)?.day;
      const w26 = weekly[25];
      rows.push(
        `| ${DIFFICULTIES[d].label} | ${eur(start)} | ${payback ?? '—'} | ${w26 ? eur(w26.money) : '—'} | ${eur(s.gym.money)} | ${w26?.members ?? '—'} → ${s.finance.members.length} | ${at('Agrandissement (+10 m)') ?? '—'} | ${at('Toutes les annexes') ?? '—'} | ${s.gym.reputation.stars.toFixed(2)} | ${s.finance.bankrupt ? 'oui' : 'non'} |`,
      );
      details.push(`### ${DIFFICULTIES[d].label}`, '', '| Semaine | Trésorerie | Entrées / sem. | Abonnés |', '|---|---|---|---|', ...weekly.filter((w) => w.week % 4 === 0 || w.week === 1).map((w) => `| ${w.week} | ${eur(w.money)} | ${w.visitors} | ${w.members} |`), '');
    }
    writeFileSync(
      'docs/equilibrage.md',
      [
        `# Équilibrage : ${Math.round(DAYS / 7)} semaines par difficulté (joueur automatique)`,
        '',
        'Rentable = semaine où la trésorerie repasse au-dessus du budget de départ, une fois les premiers travaux payés. Régénérer : `npm run balance`.',
        '',
        '| Difficulté | Budget | Rentable (semaine) | Trésorerie S26 | Trésorerie finale | Abonnés S26 → fin | 1er agrandissement (jour) | Toutes les annexes (jour) | Réputation | Faillite |',
        '|---|---|---|---|---|---|---|---|---|---|',
        ...rows,
        '',
        ...details,
      ].join('\n'),
    );
    // Les difficultés se distinguent (le « rentable » dépend du budget de départ, plus petit en difficile : on compare les fins de partie)
    expect(result.facile!.members).toBeGreaterThan(result.difficile!.members);
    expect(result.facile!.final).toBeGreaterThan(result.difficile!.final);
    expect(result.normal!.bankrupt).toBe(false);
  }, 600_000);
});
