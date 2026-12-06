import { ANNEXES, ANNEX_IDS } from './annexes';
import { gymStatus, zoneCost } from './building';
import { isUnlocked } from './career';
import { openBlocs } from './clients';
import { PRICE_REF } from './economy';
import { availableExtensions } from './extension';
import { GRADE_COLORS, type GradeColor } from './grades';
import { pendingQuestions } from './inbox';
import { qualityFactors } from './quality';
import { gradeColorOf } from './setting';
import type { GameState } from './state';
import { meanAgeDays, stockCount } from './upkeep';

/**
 * Conseils (12.15) : ce qui améliorerait la salle, tiré de son état réel, du plus important au moins
 * important. La simulation donne un identifiant et des valeurs ; l'interface écrit la phrase (FR / EN).
 */
export type Impact = 'fort' | 'moyen' | 'faible';

export type Advice =
  | { id: 'overdraft' | 'no-desk' | 'no-wall' | 'comfort' | 'clean' | 'desk-staff' | 'setter' | 'wash' | 'grading'; impact: Impact }
  | { id: 'colors'; impact: Impact; colors: GradeColor[] }
  | { id: 'few-blocs' | 'incidents' | 'questions'; impact: Impact; n: number }
  | { id: 'stale'; impact: Impact; weeks: number }
  | { id: 'crowded'; impact: Impact; perBloc: number }
  | { id: 'price-high' | 'price-low'; impact: Impact; pct: number }
  | { id: 'annex'; impact: Impact; annex: string }
  | { id: 'extension'; impact: Impact; label: string };

const ORDER: Record<Impact, number> = { fort: 0, moyen: 1, faible: 2 };

export function adviceFor(s: GameState): Advice[] {
  const out: Advice[] = [];
  const open = openBlocs(s);
  const zones = new Set(s.gym.zones.map((z) => z.type));
  const staff = s.staff.employees;

  if (s.gym.money < 0) out.push({ id: 'overdraft', impact: 'fort' });
  if (!zones.has('accueil')) out.push({ id: 'no-desk', impact: 'fort' });
  if (!gymStatus(s).canOpen && zones.has('accueil')) out.push({ id: 'no-wall', impact: 'fort' });

  const present = new Set(open.map((b) => gradeColorOf(b)));
  const missing = GRADE_COLORS.slice(0, 5).filter((c) => !present.has(c));
  if (open.length && missing.length) out.push({ id: 'colors', impact: 'fort', colors: missing });
  if (open.length && open.length < 15) out.push({ id: 'few-blocs', impact: 'moyen', n: open.length });

  const incidents = s.gym.blocs.filter((b) => b.incident).length;
  if (incidents) out.push({ id: 'incidents', impact: 'fort', n: incidents });

  const age = meanAgeDays(s);
  if (age !== null && age > 35) out.push({ id: 'stale', impact: age > 49 ? 'fort' : 'moyen', weeks: Math.round(age / 7) });

  const q = Object.fromEntries(qualityFactors(s).map((f) => [f.id, f]));
  if (open.length >= 5 && q.cotation!.value < 0) out.push({ id: 'grading', impact: 'moyen' });
  if (!zones.has('vestiaire') || !zones.has('repos')) out.push({ id: 'comfort', impact: 'moyen' });
  if (q.proprete!.value < q.proprete!.max * 0.6) out.push({ id: 'clean', impact: 'faible' });
  if (zones.has('accueil') && !staff.some((e) => e.role === 'accueil')) out.push({ id: 'desk-staff', impact: 'moyen' });
  if (isUnlocked(s, 'staff:ouvreur') && !staff.some((e) => e.role === 'ouvreur') && open.length >= 8) out.push({ id: 'setter', impact: 'faible' });

  // Affluence : au plus fort de la dernière journée, combien de grimpeurs par bloc ouvert
  const last = s.stats.days[s.stats.days.length - 2] ?? s.stats.days[s.stats.days.length - 1];
  const peak = last ? Math.max(0, ...last.visitorsByHour) : 0;
  if (open.length && peak / open.length > 2.5) out.push({ id: 'crowded', impact: 'moyen', perBloc: Math.round((peak / open.length) * 10) / 10 });

  if (stockCount(s.gym.dirtyStock) > 30 && !s.gym.washing) out.push({ id: 'wash', impact: 'faible' });
  const asks = pendingQuestions(s.inbox).length;
  if (asks) out.push({ id: 'questions', impact: 'moyen', n: asks });

  const entry = s.finance.pricing.entry / PRICE_REF.entry - 1;
  if (entry > 0.25) out.push({ id: 'price-high', impact: 'moyen', pct: Math.round(entry * 100) });
  else if (entry < -0.25) out.push({ id: 'price-low', impact: 'faible', pct: Math.round(-entry * 100) });

  // Prochaine annexe abordable et débloquée
  const annex = ANNEX_IDS.find((id) => !zones.has(id) && isUnlocked(s, `annex:${id}`));
  if (annex) {
    const d = ANNEXES[annex]!;
    const cost = zoneCost({ type: annex, w: Math.ceil(Math.sqrt(d.minAreaM2)), d: Math.ceil(Math.sqrt(d.minAreaM2)) });
    if (s.gym.money > cost * 2) out.push({ id: 'annex', impact: 'faible', annex });
  }
  const ext = availableExtensions(s.building.extensionsDone).find((e) => isUnlocked(s, `extension:${e.id}`));
  if (ext && !s.building.extension && s.gym.money > ext.costCents * 1.5) out.push({ id: 'extension', impact: 'faible', label: ext.label });

  return out.sort((a, b) => ORDER[a.impact] - ORDER[b.impact]);
}
