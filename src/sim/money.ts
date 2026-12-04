import type { CommandResult } from './commands';
import type { Game } from './game';
import type { GameState } from './state';
import { weekOf } from './time';

export const euros = (cents: number) => `${Math.round(cents / 100).toLocaleString('fr-FR')} €`;

/**
 * Grand livre (5.3) : chaque mouvement de trésorerie est rangé dans un poste.
 * La somme des postes d'une semaine est exactement la variation de trésorerie de la semaine.
 */
export type LedgerCat =
  | 'entrees'
  | 'carnets'
  | 'abonnements'
  | 'chaussons'
  | 'annexes'
  | 'cours'
  | 'groupes'
  | 'competitions'
  | 'primes'
  | 'loyer'
  | 'salaires'
  | 'energie'
  | 'assurance'
  | 'entretien'
  | 'frais'
  | 'annexesFrais'
  | 'evenements'
  | 'pros'
  | 'construction'
  | 'prises'
  | 'emprunt'
  | 'remboursement'
  | 'interets'
  | 'agios';

export type LedgerGroup = 'recettes' | 'charges' | 'investissements' | 'banque';

export const LEDGER_INFO: Record<LedgerCat, { label: string; group: LedgerGroup }> = {
  entrees: { label: 'Entrées', group: 'recettes' },
  carnets: { label: 'Carnets de 10', group: 'recettes' },
  abonnements: { label: 'Abonnements', group: 'recettes' },
  chaussons: { label: 'Location de chaussons', group: 'recettes' },
  annexes: { label: 'Annexes (café, boutique, sauna…)', group: 'recettes' },
  cours: { label: 'Cours et stages', group: 'recettes' },
  groupes: { label: 'Groupes et anniversaires', group: 'recettes' },
  competitions: { label: 'Compétitions (inscriptions)', group: 'recettes' },
  primes: { label: 'Primes de palier (carrière)', group: 'recettes' },
  loyer: { label: 'Loyer', group: 'charges' },
  salaires: { label: 'Salaires (accueil)', group: 'charges' },
  energie: { label: 'Énergie', group: 'charges' },
  assurance: { label: 'Assurance', group: 'charges' },
  entretien: { label: 'Entretien et consommables', group: 'charges' },
  frais: { label: 'Frais généraux (compta, caisse, internet)', group: 'charges' },
  annexesFrais: { label: 'Annexes : achats et entretien', group: 'charges' },
  evenements: { label: 'Événements (prix, organisation, imprévus)', group: 'charges' },
  pros: { label: 'Packs de pros', group: 'charges' },
  construction: { label: 'Construction et aménagement', group: 'investissements' },
  prises: { label: 'Achat de prises', group: 'investissements' },
  emprunt: { label: 'Emprunts reçus', group: 'banque' },
  remboursement: { label: 'Remboursement des emprunts', group: 'banque' },
  interets: { label: "Intérêts d'emprunt", group: 'banque' },
  agios: { label: 'Agios (découvert)', group: 'banque' },
};
export const LEDGER_CATS = Object.keys(LEDGER_INFO) as LedgerCat[];

export type Ledger = Partial<Record<LedgerCat, number>>;

export interface WeekStats {
  week: number;
  /** Trésorerie au début de la semaine. */
  moneyStart: number;
  ledger: Ledger;
  visitors: number;
  /** Nouveaux abonnés / résiliations. */
  joins: number;
  cancels: number;
}

const KEEP_WEEKS = 52;

export function weekStats(state: GameState): WeekStats {
  const weeks = state.stats.weeks;
  const week = weekOf(state.time.day);
  let w = weeks[weeks.length - 1];
  if (!w || w.week !== week) {
    w = { week, moneyStart: state.gym.money, ledger: {}, visitors: 0, joins: 0, cancels: 0 };
    weeks.push(w);
    if (weeks.length > KEEP_WEEKS) weeks.splice(0, weeks.length - KEEP_WEEKS);
  }
  return w;
}

export function ledgerTotal(l: Ledger, group?: LedgerGroup): number {
  return LEDGER_CATS.reduce((a, c) => a + (!group || LEDGER_INFO[c].group === group ? (l[c] ?? 0) : 0), 0);
}

/** Débit (delta < 0) ou crédit (delta > 0) de la trésorerie, rangé dans un poste du grand livre. */
export function changeMoney(game: Game, delta: number, reason: string, cat: LedgerCat): void {
  if (!delta) return;
  const s = game.state;
  const week = weekStats(s); // créée avant le mouvement : moneyStart = trésorerie d'avant
  s.gym.money += delta;
  week.ledger[cat] = (week.ledger[cat] ?? 0) + delta;
  // Les recettes font monter le niveau du gérant (9.7)
  if (delta > 0 && s.pros && LEDGER_INFO[cat].group === 'recettes' && cat !== 'primes') s.pros.xpCents += delta;
  const days = s.stats.days;
  const day = days[days.length - 1];
  if (day && day.day === s.time.day) {
    day.ledger ??= {};
    day.ledger[cat] = (day.ledger[cat] ?? 0) + delta;
    if (LEDGER_INFO[cat].group === 'recettes') day.revenueCents += delta;
  } else {
    // Le jour n'a pas encore de statistiques : on les crée (le grand livre doit rester complet).
    s.stats.days.push({
      day: s.time.day,
      visitorsByHour: Array(13).fill(0),
      entries: 0,
      revenueCents: LEDGER_INFO[cat].group === 'recettes' ? delta : 0,
      attempts: 0,
      sends: 0,
      reviews: 0,
      starsSum: 0,
      complaints: 0,
      ledger: { [cat]: delta },
    });
    if (s.stats.days.length > 28) s.stats.days.splice(0, s.stats.days.length - 28);
  }
  const rep = game.absent ? game.absenceReport : null;
  if (rep) {
    const g = LEDGER_INFO[cat].group;
    if (g === 'recettes') rep.revenueCents += delta;
    else if (g === 'charges' || cat === 'interets' || cat === 'agios' || cat === 'remboursement') rep.expensesCents -= delta;
  }
  game.bus.emit('money:changed', { money: s.gym.money, delta, reason });
}

/**
 * Billets qui volent (effet visuel uniquement, rien ne change dans la simulation).
 * Sans position : l'effet part du compteur d'argent du HUD. Rien pendant le calcul d'absence.
 */
export function moneyFx(game: Game, cents: number, at?: { x: number; z: number }): void {
  if (game.absent || !cents) return;
  game.bus.emit('fx:money', at ? { cents, x: at.x, z: at.z } : { cents });
}

/** Renvoie un refus si la trésorerie ne couvre pas la dépense, sinon null (découvert : achats bloqués). */
export function cannotAfford(game: Game, cents: number): CommandResult | null {
  const money = game.state.gym.money;
  if (money < 0) return { ok: false, reason: `Achats bloqués : tu es à découvert (${euros(money)})` };
  const missing = cents - money;
  return missing > 0 ? { ok: false, reason: `Pas assez d'argent : il manque ${euros(missing)}` } : null;
}
