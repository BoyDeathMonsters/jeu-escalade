import DATA from '../data/pros.json';
import CAREER_DATA from '../data/career.json';
import type { PackType } from './career';
import type { Game, System } from './game';
import { notify } from './inbox';
import { cannotAfford, changeMoney, moneyFx } from './money';
import { nextFloat, nextInt, type RngState } from './rng';
import type { GameState } from './state';
import { CLOSE_MINUTE, isOpen, OPEN_MINUTE } from './time';
import { prestigeBonus, type PrestigeKind } from './prestige';

/**
 * Grimpeurs pros (9.5) : une collection de pros (vrais noms), chacun avec une rareté liée à son niveau
 * et un bonus. Les pros « actifs » (places limitées) donnent leur bonus et viennent grimper chaque jour.
 * Packs (9.6) : tirage selon des chances affichées ; un doublon fait monter le pro de niveau.
 * Niveau du gérant (9.7) : il monte avec les recettes cumulées et donne des packs.
 */
export const PROS = DATA;
export type Rarity = keyof typeof DATA.rarities;
export const RARITIES = Object.keys(DATA.rarities) as Rarity[];
export type BonusKind = keyof typeof DATA.bonuses;
export const PACK_TYPES = Object.keys(DATA.packs) as PackType[];

export interface ProDef {
  id: string;
  name: string;
  flag: string;
  grade: string;
  rarity: Rarity;
  bonus: BonusKind;
}
export const PRO_DEFS = DATA.pros as ProDef[];

export interface OwnedPro {
  id: string;
  level: number;
  copies: number;
}

export interface Opening {
  pack: PackType;
  cards: { id: string; isNew: boolean; level: number }[];
}

export interface ProsState {
  owned: OwnedPro[];
  active: string[];
  packs: Record<PackType, number>;
  /** Recettes cumulées (centimes) : l'expérience du gérant. */
  xpCents: number;
  managerLevel: number;
  lastOpening: Opening | null;
}

export function emptyPros(packs: Partial<Record<PackType, number>> = {}): ProsState {
  return { owned: [], active: [], packs: { standard: packs.standard ?? 0, premium: packs.premium ?? 0 }, xpCents: 0, managerLevel: 1, lastOpening: null };
}

type Result = { ok: true; id?: number } | { ok: false; reason: string };
const fail = (reason: string): Result => ({ ok: false, reason });

/** Drapeau emoji → code pays (« FR ») : Windows n'affiche pas les drapeaux emoji. Null pour les grimpeurs locaux. */
export function countryCode(flag: string): string | null {
  const cps = [...flag].map((c) => c.codePointAt(0)!);
  if (cps.length !== 2 || cps.some((c) => c < 0x1f1e6 || c > 0x1f1ff)) return null;
  return String.fromCharCode(...cps.map((c) => c - 0x1f1e6 + 65));
}

export function proDef(id: string): ProDef | undefined {
  return PRO_DEFS.find((p) => p.id === id);
}

// ---------------------------------------------------------------- Bonus

/** Valeur du bonus d'un pro : rareté × échelle du bonus × niveau. */
export function proBonusValue(def: ProDef, level: number): number {
  return DATA.rarities[def.rarity].bonus * DATA.bonuses[def.bonus].scale * (1 + DATA.levelStep * (level - 1));
}

/** Somme des bonus des pros actifs pour un type de bonus. */
export function proBonus(state: GameState, kind: BonusKind): number {
  const p = state.pros;
  if (!p) return 0;
  let sum = 0;
  for (const id of p.active) {
    const def = proDef(id);
    const own = p.owned.find((o) => o.id === id);
    if (def && own && def.bonus === kind) sum += proBonusValue(def, own.level);
  }
  // Prestige (12.18) : ses bonus s'ajoutent à ceux des pros
  if (kind === 'arrivals' || kind === 'churn' || kind === 'join' || kind === 'mood' || kind === 'annexes') sum += prestigeBonus(state, kind as PrestigeKind);
  return kind === 'churn' ? Math.min(0.8, sum) : sum;
}

/** Places de pros actifs : selon le palier en carrière, fixe en mode libre. */
export function proSlots(state: GameState): number {
  const c = state.career;
  if (!c || c.mode === 'libre') return CAREER_DATA.slots.free;
  const t = CAREER_DATA.slots.career;
  return t[Math.min(c.tier, t.length - 1)]!;
}

// ---------------------------------------------------------------- Packs

export function drawRarity(r: RngState, pack: PackType): Rarity {
  const odds = DATA.packs[pack].odds as Record<Rarity, number>;
  let x = nextFloat(r);
  for (const k of RARITIES) if ((x -= odds[k]) < 0) return k;
  return 'commun';
}

export function drawPro(r: RngState, pack: PackType): ProDef {
  const rarity = drawRarity(r, pack);
  const pool = PRO_DEFS.filter((p) => p.rarity === rarity);
  return pool[nextInt(r, 0, pool.length - 1)]!;
}

/** Ouvre un pack : nouvelles cartes dans la collection, doublons → niveau +1 (max 5). */
export function openPack(game: Game, pack: PackType): Opening | null {
  const s = game.state;
  const p = s.pros;
  if ((p.packs[pack] ?? 0) <= 0) return null;
  p.packs[pack]--;
  const cards: Opening['cards'] = [];
  for (let i = 0; i < DATA.packs[pack].cards; i++) {
    const def = drawPro(s.rng, pack);
    let own = p.owned.find((o) => o.id === def.id);
    const isNew = !own;
    if (!own) {
      own = { id: def.id, level: 1, copies: 1 };
      p.owned.push(own);
      if (p.active.length < proSlots(s)) p.active.push(def.id);
    } else {
      own.copies++;
      own.level = Math.min(DATA.maxLevel, own.level + 1);
    }
    cards.push({ id: def.id, isNew, level: own.level });
  }
  p.lastOpening = { pack, cards };
  game.bus.emit('pros:changed', {});
  return p.lastOpening;
}

// ---------------------------------------------------------------- Niveau du gérant

/** Recettes cumulées nécessaires pour atteindre ce niveau. */
export function managerXpFor(level: number): number {
  return Math.round(DATA.manager.baseCents * Math.pow(Math.max(0, level - 1), DATA.manager.exponent));
}

function levelUps(game: Game): void {
  const p = game.state.pros;
  while (p.xpCents >= managerXpFor(p.managerLevel + 1)) {
    p.managerLevel++;
    const premium = p.managerLevel % DATA.manager.premiumEvery === 0;
    const pack: PackType = premium ? 'premium' : 'standard';
    p.packs[pack]++;
    notify(game, 'info', `⭐ Niveau de gérant ${p.managerLevel} ! Tu gagnes un ${DATA.packs[pack].label.toLowerCase()} ${DATA.packs[pack].icon} (onglet Pros).`);
    game.bus.emit('pros:changed', {});
  }
}

// ---------------------------------------------------------------- Commandes et système

export type ProsCommand =
  | { type: 'openProPack'; pack: PackType }
  | { type: 'buyProPack'; pack: PackType }
  | { type: 'setProActive'; id: string; active: boolean };

export const PROS_HANDLERS = {
  openProPack(game: Game, { pack }: { pack: PackType }): Result {
    if (!DATA.packs[pack]) return fail('Pack inconnu');
    return openPack(game, pack) ? { ok: true } : fail('Aucun pack de ce type à ouvrir');
  },
  buyProPack(game: Game, { pack }: { pack: PackType }): Result {
    const def = DATA.packs[pack];
    if (!def) return fail('Pack inconnu');
    const broke = cannotAfford(game, def.priceCents);
    if (broke) return broke as Result;
    changeMoney(game, -def.priceCents, `Achat : ${def.label}`, 'pros');
    moneyFx(game, -def.priceCents);
    game.state.pros.packs[pack]++;
    game.bus.emit('pros:changed', {});
    return { ok: true };
  },
  setProActive(game: Game, { id, active }: { id: string; active: boolean }): Result {
    const s = game.state;
    const p = s.pros;
    if (!p.owned.some((o) => o.id === id)) return fail('Tu n’as pas encore ce pro');
    if (!active) p.active = p.active.filter((x) => x !== id);
    else if (!p.active.includes(id)) {
      if (p.active.length >= proSlots(s)) return fail(`Toutes les places sont prises (${proSlots(s)}) : retire d'abord un pro`);
      p.active.push(id);
    }
    game.bus.emit('pros:changed', {});
    return { ok: true };
  },
};

export class ProsSystem implements System {
  readonly name = 'pros';
  tick(game: Game): void {
    const s = game.state;
    levelUps(game);
    // Anciennes parties : le pro était noté par son nom, on passe à son identifiant
    for (const c of s.clients) if (c.pro && !proDef(c.pro)) c.pro = PRO_DEFS.find((p) => p.name === c.pro)?.id ?? c.pro;
    // Un pro n'est jamais en double dans la salle, et seuls les pros « dans la salle » restent
    const seen = new Set<string>();
    for (const c of s.clients) {
      if (!c.pro) continue;
      // En double, ou retiré de la salle par le joueur : il s'en va
      if ((seen.has(c.pro) || !s.pros.active.includes(c.pro)) && c.state !== 'leaving') c.leaveTick = Math.min(c.leaveTick, s.time.tick);
      seen.add(c.pro);
    }
    // Les pros « dans la salle » y sont pendant toute l'ouverture (en absence : une visite par jour, à l'ouverture)
    const m = s.time.minute;
    if (!isOpen(m) || m >= CLOSE_MINUTE - 10 || !s.gym.walls.length || !s.gym.zones.some((z) => z.type === 'accueil')) return;
    if (game.absent && m !== OPEN_MINUTE) return;
    for (const id of s.pros.active) {
      if (!proDef(id) || s.clients.some((c) => c.pro === id) || s.agenda.queue.some((q) => q.pro === id)) continue;
      s.agenda.queue.push({ pass: 'pro', profile: 'fort', count: 1, level: 14, leaveTick: s.time.tick + (CLOSE_MINUTE - m), pro: id });
    }
  }
}
