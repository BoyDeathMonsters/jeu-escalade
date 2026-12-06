import data from '../data/economy.json';
import { gymStatus, wallMatsAreaM2, wallSurfaceM2 } from './building';
import { baseRate, dayRateTotal, type ProfileId } from './clients';
import type { Game, System } from './game';
import { cannotAfford, changeMoney, euros, LEDGER_INFO, ledgerTotal, weekStats } from './money';
import { chance } from './rng';
import { notify } from './inbox';
import { buildingArea } from './levels';
import { annexUpkeep, churnReduction, comboAvailable } from './annexes';
import { proBonus } from './pros';
import { dailySalaryCost, interimDayCost } from './staff';
import type { GameState } from './state';
import { CLOSE_MINUTE, OPEN_MINUTE } from './time';

/**
 * Économie (phase 5) : tarifs et élasticité, abonnés, carnets, charges, banque (emprunts, découvert),
 * faillite selon la difficulté. Tout passe par le grand livre (money.ts).
 */

export type Difficulty = 'facile' | 'normal' | 'difficile';
/** Difficulté (9.4) : budget, découvert, faillite, loyer, exigence des clients (humeur à l'arrivée). */
export const DIFFICULTIES = data.difficulties as Record<
  Difficulty,
  { label: string; startMoneyCents: number; overdraftLimitCents: number; bankruptcy: boolean; rentFactor: number; moodOffset: number }
>;
export const DIFFICULTY_IDS = Object.keys(DIFFICULTIES) as Difficulty[];

export type PriceKey = 'entry' | 'carnet10' | 'monthly' | 'annual' | 'shoes' | 'combo';
export type Pricing = Record<PriceKey, number>;
export const PRICE_KEYS: PriceKey[] = ['entry', 'carnet10', 'monthly', 'annual', 'combo', 'shoes'];
export const PRICE_LABELS: Record<PriceKey, string> = {
  entry: 'Entrée',
  carnet10: 'Carnet de 10 entrées',
  monthly: 'Abonnement mensuel',
  annual: 'Abonnement annuel',
  shoes: 'Location de chaussons',
  combo: 'Abonnement combo (escalade + muscu)',
};
export const PRICE_REF = data.pricing.reference as Pricing;
export const PRICE_MIN = data.pricing.min as Pricing;
export const PRICE_MAX = data.pricing.max as Pricing;
export const BANK = data.bank;
export const CHARGES = data.charges;
const M = data.members;

export interface Member {
  id: number;
  profile: ProfileId;
  level: number;
  plan: 'monthly' | 'annual' | 'combo';
  joinedDay: number;
  /** Jour du prochain prélèvement (et de la décision de renouveler). */
  nextBillDay: number;
  /** Satisfaction 0..1 (moyenne glissante de l'humeur en fin de séance). */
  sat: number;
  visits: number;
}

export interface Loan {
  id: number;
  principal: number;
  remaining: number;
  /** Mensualité (tous les 30 jours). */
  payment: number;
  rateYear: number;
  months: number;
  nextDay: number;
}

export interface Finance {
  difficulty: Difficulty;
  pricing: Pricing;
  members: Member[];
  /** Entrées de carnets vendues et pas encore utilisées. */
  carnetEntries: number;
  loans: Loan[];
  /** Jours consécutifs au-delà du découvert autorisé. */
  overdraftDays: number;
  bankrupt: boolean;
  /** Dernier jour où l'alerte de trésorerie a été envoyée dans les messages (une tous les 3 jours au plus). */
  lastAlertDay?: number;
}

export function initialFinance(difficulty: Difficulty = 'normal'): Finance {
  return { difficulty, pricing: { ...PRICE_REF }, members: [], carnetEntries: 0, loans: [], overdraftDays: 0, bankrupt: false };
}

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

// ---------------------------------------------------------------- Élasticité des prix (5.1)

/** Effet du prix d'entrée sur les visiteurs « à l'unité » (1 au prix de référence). */
export function demandFactor(p: Pricing): number {
  const d = data.demand;
  return clamp(Math.pow(PRICE_REF.entry / Math.max(1, p.entry), d.entryElasticity), d.minFactor, d.maxFactor);
}

export function shoeChance(profile: ProfileId, p: Pricing): number {
  const base = data.shoes.rentChance[profile];
  const f = p.shoes <= 0 ? 1.3 : Math.pow(PRICE_REF.shoes / p.shoes, data.shoes.elasticity);
  return clamp(base * clamp(f, 0, 1.5), 0, 0.98);
}

/** Un client à l'unité achète un carnet : seulement s'il fait gagner de l'argent par rapport à 10 entrées. */
export function carnetChance(profile: ProfileId, p: Pricing): number {
  const discount = 1 - p.carnet10 / (10 * p.entry);
  const refDiscount = 1 - PRICE_REF.carnet10 / (10 * PRICE_REF.entry);
  if (discount <= 0) return 0;
  return clamp(data.carnet.buyChance[profile] * clamp(discount / refDiscount, 0, 2.5), 0, 0.5);
}

/** S'abonner en fin de séance : selon le profil, l'humeur et le prix du mensuel. */
export function joinChance(profile: ProfileId, mood: number, p: Pricing): number {
  if (mood < 0.55) return 0;
  const moodF = clamp((mood - 0.5) * 2.5, 0, 1.25);
  const priceF = clamp(Math.pow(PRICE_REF.monthly / Math.max(1, p.monthly), M.priceElasticity), 0, 2.5);
  return clamp(M.joinChance[profile] * moodF * priceF, 0, 0.3);
}

/** Part d'annuels parmi les nouveaux abonnés : plus l'annuel est intéressant face à 12 mensuels, plus elle monte. */
export function annualChance(p: Pricing): number {
  const ratio = (12 * p.monthly) / Math.max(1, p.annual);
  const ref = (12 * PRICE_REF.monthly) / PRICE_REF.annual;
  return clamp(M.annualShare * Math.pow(ratio / ref, 3), 0, 0.8);
}

/** Probabilité de résilier à l'échéance (5.2). */
export function churnChance(sat: number, p: Pricing): number {
  const unhappy = Math.max(0, M.churnSatisfactionThreshold - sat) * M.churnSatisfaction;
  const pricey = Math.max(0, p.monthly / PRICE_REF.monthly - 1) * M.churnPrice;
  return clamp(M.churnBase + unhappy + pricey, 0, 0.9);
}

/** Visites d'abonnés par jour (un abonné content vient plus souvent). */
export function memberVisitsPerDay(members: readonly Member[]): number {
  return members.reduce((a, m) => a + (M.visitsPerWeek / 7) * (0.5 + m.sat), 0);
}

export function carnetVisitsPerDay(f: Finance): number {
  return f.carnetEntries * data.carnet.visitsPerEntryPerDay;
}

/** Part de la journée tombant sur cette minute (même profil horaire que les visiteurs à l'unité). */
export function minuteShare(day: number, minute: number): number {
  const total = dayRateTotal(day);
  return total > 0 ? baseRate(day, minute) / total / 60 : 0;
}

export const MEMBER = M;

// ---------------------------------------------------------------- Banque (5.5)

/** Mensualité d'un prêt à taux fixe (annuité constante). */
export function loanPayment(principal: number, rateYear: number, months: number): number {
  const r = rateYear / 12;
  return Math.round(r === 0 ? principal / months : (principal * r) / (1 - Math.pow(1 + r, -months)));
}

export function debtTotal(f: Finance): number {
  return f.loans.reduce((a, l) => a + l.remaining, 0);
}

export function overdraftLimit(f: Finance): number {
  return DIFFICULTIES[f.difficulty].overdraftLimitCents;
}

// ---------------------------------------------------------------- Charges (5.3)

export function wallAreaM2(state: GameState): number {
  return state.gym.walls.reduce((a, w) => a + wallSurfaceM2(w), 0);
}

/** Charges de la journée facturées à minuit (hors ouverture). */
export function midnightCharges(state: GameState): { cat: 'loyer' | 'assurance' | 'energie' | 'entretien' | 'frais'; cents: number; label: string }[] {
  const b = state.building;
  const area = buildingArea(b);
  const openH = (CLOSE_MINUTE - OPEN_MINUTE) / 60;
  const matsM2 = state.gym.walls.filter((w) => w.mats).reduce((a, w) => a + wallMatsAreaM2(w), 0);
  return [
    { cat: 'loyer', cents: Math.round((b.rentPerMonthCents * 12) / 365), label: 'Loyer (au jour)' },
    { cat: 'assurance', cents: Math.round((CHARGES.insuranceYearBaseCents + CHARGES.insuranceYearPerWallM2Cents * wallAreaM2(state)) / 365), label: 'Assurance (au jour)' },
    { cat: 'energie', cents: Math.round(area * CHARGES.energyClosedPerM2HourCents * (24 - openH)), label: 'Énergie (veille)' },
    { cat: 'entretien', cents: Math.round(matsM2 * CHARGES.matsCleaningPerM2DayCents), label: 'Nettoyage des tapis' },
    { cat: 'frais', cents: Math.round((CHARGES.overheadMonthCents * 12) / 365), label: 'Frais généraux (au jour)' },
  ];
}

/** Charges d'une journée d'ouverture (personnel d'accueil, éclairage et chauffage), facturées à l'ouverture. */
export function openingCharges(state: GameState): { cat: 'salaires' | 'energie'; cents: number; label: string }[] {
  const b = state.building;
  const openH = (CLOSE_MINUTE - OPEN_MINUTE) / 60;
  return [
    { cat: 'salaires', cents: interimDayCost(state), label: 'Intérim à l’accueil (heures non couvertes)' },
    { cat: 'energie', cents: Math.round(buildingArea(b) * CHARGES.energyOpenPerM2HourCents * openH), label: 'Énergie (ouverture)' },
  ];
}

/** Estimation des charges courantes sur 30 jours (affichage). */
export function monthlyRunningCosts(state: GameState): number {
  const day = midnightCharges(state).reduce((a, c) => a + c.cents, 0) + openingCharges(state).reduce((a, c) => a + c.cents, 0);
  const loans = state.finance.loans.reduce((a, l) => a + l.payment, 0);
  const salaries = state.staff.employees.reduce((a, e) => a + dailySalaryCost(e), 0);
  return day * 30 + salaries * 30 + annexUpkeep(state) * 30 + loans;
}

// ---------------------------------------------------------------- Alertes

export interface FinanceAlert {
  level: 'warn' | 'danger';
  text: string;
}

/** Résultat net moyen par jour (hors investissements et emprunts) sur les 7 derniers jours complets. */
export function averageDailyNet(state: GameState): number | null {
  const days = state.stats.days.filter((d) => d.day < state.time.day && d.ledger).slice(-7);
  if (days.length < 3) return null;
  const net = days.reduce((a, d) => a + ledgerTotal(d.ledger!, 'recettes') + ledgerTotal(d.ledger!, 'charges') + (d.ledger!.interets ?? 0) + (d.ledger!.agios ?? 0) + (d.ledger!.remboursement ?? 0), 0);
  return net / days.length;
}

export function financialAlerts(state: GameState): FinanceAlert[] {
  const f = state.finance;
  const money = state.gym.money;
  const limit = overdraftLimit(f);
  const hard = DIFFICULTIES[f.difficulty].bankruptcy;
  const out: FinanceAlert[] = [];
  if (f.bankrupt) return [{ level: 'danger', text: 'Faillite : la banque a fermé la salle' }];
  if (money < -limit) {
    out.push(
      hard
        ? { level: 'danger', text: `Découvert dépassé depuis ${f.overdraftDays} j : faillite dans ${Math.max(0, BANK.bankruptcyDays - f.overdraftDays)} j` }
        : { level: 'danger', text: 'Découvert dépassé : agios et achats bloqués' },
    );
  } else if (money < 0) out.push({ level: 'warn', text: `À découvert (${euros(money)}) : agios ${Math.round(BANK.overdraftRateYear * 100)} %/an, achats bloqués` });
  const net = averageDailyNet(state);
  if (net !== null && net < 0) {
    const days = Math.floor((money + limit) / -net);
    if (days < BANK.warnRunwayDays && money >= -limit)
      out.push({ level: 'warn', text: `Au rythme actuel, ${hard ? 'faillite possible' : 'découvert dépassé'} dans ~${Math.max(0, days)} j` });
  }
  return out;
}

// ---------------------------------------------------------------- Système

export class EconomySystem implements System {
  readonly name = 'economy';

  tick(game: Game): void {
    const s = game.state;
    if (s.finance.bankrupt) return;
    if (s.time.minute === 0) this.midnight(game);
    else if (s.time.minute === OPEN_MINUTE && gymStatus(s).canOpen) for (const c of openingCharges(s)) changeMoney(game, -c.cents, c.label, c.cat);
  }

  private midnight(game: Game): void {
    const s = game.state;
    const f = s.finance;
    weekStats(s);
    for (const c of midnightCharges(s)) changeMoney(game, -c.cents, c.label, c.cat);
    const annexes = annexUpkeep(s);
    if (annexes) changeMoney(game, -annexes, 'Annexes : entretien et personnel', 'annexesFrais');
    this.renewMembers(game);
    this.payLoans(game);
    // Découvert : agios, puis compte des jours au-delà de la limite
    if (s.gym.money < 0) changeMoney(game, -Math.round((-s.gym.money * BANK.overdraftRateYear) / 365), 'Agios', 'agios');
    f.overdraftDays = s.gym.money < -overdraftLimit(f) ? f.overdraftDays + 1 : 0;
    if (DIFFICULTIES[f.difficulty].bankruptcy && f.overdraftDays >= BANK.bankruptcyDays) {
      f.bankrupt = true;
      game.bus.emit('gym:bankrupt', { day: s.time.day });
    }
    // Trésorerie qui baisse : un message (et sa notification), pas une alerte permanente
    const warns = financialAlerts(s).filter((a) => a.level === 'warn');
    if (warns.length && (f.lastAlertDay === undefined || s.time.day - f.lastAlertDay >= 3)) {
      f.lastAlertDay = s.time.day;
      notify(game, 'warn', `💸 ${warns.map((a) => a.text).join(' · ')}`);
    }
  }

  /** Échéances : l'abonné renouvelle (et paie) ou résilie selon sa satisfaction et le prix. */
  private renewMembers(game: Game): void {
    const s = game.state;
    const f = s.finance;
    const week = weekStats(s);
    const kept = [];
    for (const m of f.members) {
      if (m.nextBillDay > s.time.day) {
        kept.push(m);
        continue;
      }
      if (chance(s.rng, churnChance(m.sat, f.pricing) * (1 - churnReduction(s, m.profile)) * (1 - proBonus(s, 'churn')))) {
        week.cancels++;
        continue;
      }
      if (m.plan === 'combo' && !comboAvailable(s)) m.plan = 'monthly'; // l'espace muscu a disparu
      const price = m.plan === 'annual' ? f.pricing.annual : m.plan === 'combo' ? f.pricing.combo : f.pricing.monthly;
      changeMoney(game, price, 'Renouvellement d’abonnement', 'abonnements');
      m.nextBillDay += m.plan === 'annual' ? M.yearDays : M.monthDays;
      kept.push(m);
    }
    f.members = kept;
  }

  private payLoans(game: Game): void {
    const s = game.state;
    const f = s.finance;
    for (const l of f.loans) {
      if (l.nextDay > s.time.day) continue;
      const interest = Math.round((l.remaining * l.rateYear) / 12);
      const principal = Math.min(l.remaining, Math.max(0, l.payment - interest));
      changeMoney(game, -interest, 'Intérêts d’emprunt', 'interets');
      changeMoney(game, -principal, 'Remboursement d’emprunt', 'remboursement');
      l.remaining -= principal;
      l.nextDay += M.monthDays;
    }
    f.loans = f.loans.filter((l) => l.remaining > 0);
  }
}

// ---------------------------------------------------------------- Commandes

export type EconomyCommand =
  | { type: 'setPrice'; key: PriceKey; cents: number }
  | { type: 'takeLoan'; amountCents: number; months: number }
  | { type: 'repayLoan'; id: number };

type Result = { ok: true; id?: number } | { ok: false; reason: string };
const fail = (reason: string): Result => ({ ok: false, reason });

export const ECONOMY_HANDLERS = {
  setPrice(game: Game, { key, cents }: { key: PriceKey; cents: number }): Result {
    if (!PRICE_KEYS.includes(key)) return fail('Tarif inconnu');
    if (!Number.isInteger(cents) || cents < PRICE_MIN[key] || cents > PRICE_MAX[key])
      return fail(`${PRICE_LABELS[key]} : entre ${euros(PRICE_MIN[key])} et ${euros(PRICE_MAX[key])}`);
    game.state.finance.pricing[key] = cents;
    game.bus.emit('finance:changed', {});
    return { ok: true };
  },
  takeLoan(game: Game, { amountCents, months }: { amountCents: number; months: number }): Result {
    const f = game.state.finance;
    if (f.bankrupt) return fail('La salle est en faillite');
    if (!BANK.loanMonths.includes(months)) return fail('Durée non proposée');
    const room = BANK.loanMaxTotalCents - debtTotal(f);
    if (!Number.isInteger(amountCents) || amountCents < BANK.loanMinCents) return fail(`Emprunt minimum : ${euros(BANK.loanMinCents)}`);
    if (amountCents > room) return fail(`La banque ne prête pas plus : ${euros(Math.max(0, room))} encore possibles`);
    const id = game.state.gym.nextId++;
    f.loans.push({
      id,
      principal: amountCents,
      remaining: amountCents,
      payment: loanPayment(amountCents, BANK.loanRateYear, months),
      rateYear: BANK.loanRateYear,
      months,
      nextDay: game.state.time.day + M.monthDays,
    });
    changeMoney(game, amountCents, `Emprunt sur ${months} mois`, 'emprunt');
    game.bus.emit('finance:changed', {});
    return { ok: true, id };
  },
  repayLoan(game: Game, { id }: { id: number }): Result {
    const f = game.state.finance;
    const l = f.loans.find((x) => x.id === id);
    if (!l) return fail('Emprunt introuvable');
    const broke = cannotAfford(game, l.remaining);
    if (broke) return broke as Result;
    changeMoney(game, -l.remaining, 'Remboursement anticipé', 'remboursement');
    f.loans = f.loans.filter((x) => x !== l);
    game.bus.emit('finance:changed', {});
    return { ok: true };
  },
};

/** Un poste est-il une recette ? (pour l'affichage) */
export const isRevenue = (cat: keyof typeof LEDGER_INFO) => LEDGER_INFO[cat].group === 'recettes';
