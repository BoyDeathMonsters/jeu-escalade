import { ANNEXES, type AnnexDef } from '../sim/annexes';
import { L } from './i18n';

/** Ce qu'apporte une annexe, en quelques mots (12.11 : affiché avant de la poser, et dans 📊). */
export function annexEffects(def: AnnexDef): string[] {
  return [
    def.demand ? L(`+${Math.round(def.demand * 100)} % de visiteurs`, `+${Math.round(def.demand * 100)} % visitors`) : '',
    def.arrivals ? L(`~${def.arrivals.perDay} sportifs / jour`, `~${def.arrivals.perDay} athletes / day`) : '',
    def.churnReduction ? L('abonnés plus fidèles', 'more loyal members') : '',
    def.profileBoost ? L('plus de familles et de découvertes', 'more families and first-timers') : '',
    def.visit.mood ? L(`humeur +${Math.round(def.visit.mood * 100)}`, `mood +${Math.round(def.visit.mood * 100)}`) : '',
  ].filter(Boolean);
}

/** Effet d'une zone (accueil, vestiaires, coin repos) ou d'une annexe, en une ligne. */
export function zoneEffect(type: string): string {
  const annex = ANNEXES[type];
  if (annex) return annexEffects(annex).join(' · ');
  if (type === 'accueil') return L('obligatoire pour ouvrir · les clients paient ici', 'required to open · customers pay here');
  if (type === 'vestiaire' || type === 'repos') return L('humeur + (confort) · avis meilleurs', 'mood + (comfort) · better reviews');
  if (type === 'escalier') return L('relie ce niveau à l’étage du dessus', 'links this level to the floor above');
  return '';
}
