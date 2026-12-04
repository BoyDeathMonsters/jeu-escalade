import { L, tr } from './i18n';
import { useEffect } from 'preact/hooks';
import type { AbsenceReport } from '../sim/clientSystem';
import type { FinanceAlert } from '../sim/economy';
import { PROFILES } from '../sim/clients';
import { builtAnnexes } from '../sim/annexes';
import type { Game } from '../sim/game';
import { dayName, formatClock, formatDuration } from '../sim/time';
import { formatMoney } from './format';
import type { ToolController } from './tools';

export function Stars({ value }: { value: number }) {
  // Remplissage exact : 2,56 → 2 étoiles pleines et un peu plus de la moitié de la 3ᵉ.
  const pct = (Math.max(0, Math.min(5, value)) / 5) * 100;
  return (
    <span class="stars" title={`${value.toFixed(2)} / 5`} aria-label={`${value.toFixed(1)} étoiles sur 5`}>
      <span class="off">★★★★★</span>
      <span class="on" style={{ width: `${pct}%` }}>★★★★★</span>
    </span>
  );
}

export function useModal() {
  useEffect(() => {
    document.body.classList.add('modal-open');
    return () => document.body.classList.remove('modal-open');
  }, []);
}

/** Bilan affiché au retour du joueur (plan 4.10). */
export function AbsenceModal({ report, onClose, alerts = [] }: { report: AbsenceReport; onClose: () => void; alerts?: FinanceAlert[] }) {
  useModal();
  const avg = report.reviews ? report.starsSum / report.reviews : null;
  return (
    <div class="modal-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div class="modal report">
        <header>
          <h3>{tr("🌙 Pendant ton absence")}</h3>
          <span class="muted">{formatDuration(report.minutes)} {tr(" se sont écoulées dans ta salle")}</span>
        </header>
        <div class="kpis">
          <div><b>{report.visitors}</b><span>{tr("clients")}</span></div>
          <div><b>{formatMoney(report.revenueCents)}</b><span>{tr("de recettes")}</span><em>{tr("charges ")}{formatMoney(report.expensesCents)} {tr(" · net ")}{formatMoney(report.revenueCents - report.expensesCents)}</em></div>
          <div><b>{report.sends}</b><span>{tr("blocs enchaînés")}</span><em>{tr("sur ")}{report.attempts} {tr(" essais")}</em></div>
          <div><b>{avg === null ? '—' : avg.toFixed(1)}</b><span>{tr("note moyenne")}</span><em>{report.reviews} {tr(" avis")}</em></div>
        </div>
        {(report.joins > 0 || report.cancels > 0) && (
          <p class="muted">{tr("Abonnés : +")}{report.joins} {tr(" nouveaux, ")}{report.cancels} {tr(" résiliations.")}</p>
        )}
        {alerts.map((a) => (
          <div key={a.text} class={`alert ${a.level}`}>⚠ {tr(a.text)}</div>
        ))}
        {report.visitors === 0 && <p class="muted">{tr("Personne n'est venu : la salle était fermée ou ne pouvait pas ouvrir (accueil, pans conformes, blocs ouverts).")}</p>}
        {report.complaints.length > 0 && (
          <section>
            <b>{tr("Ce qui a fait râler")}</b>
            <ul class="quotes bad">{report.complaints.map((c) => <li key={c}>« {c} »</li>)}</ul>
          </section>
        )}
        {report.quotes.length > 0 && (
          <section>
            <b>{tr("Ils ont aimé")}</b>
            <ul class="quotes">{report.quotes.map((q, i) => <li key={i}>« {tr(q.text)} » <span class="muted">— {tr(PROFILES[q.profile].label)}</span></li>)}</ul>
          </section>
        )}
        <button class="wide primary" onClick={onClose}>{tr("Retour à la salle")}</button>
      </div>
    </div>
  );
}

/** Fréquentation des 7 derniers jours (carte de chaleur heure × jour) et avis. */
export function StatsModal({ game, tools }: { game: Game; tools: ToolController }) {
  useModal();
  const s = game.state;
  const days = s.stats.days.slice(-7);
  const max = Math.max(1, ...days.flatMap((d) => d.visitorsByHour));
  const rep = s.gym.reputation;
  const close = () => tools.ui.set({ statsOpen: false });
  return (
    <div class="modal-backdrop" onClick={(e) => e.target === e.currentTarget && close()}>
      <div class="modal stats-modal">
        <header>
          <h3>{tr("📊 Fréquentation et avis")}</h3>
          <button class="icon" title={tr("Fermer (Échap)")} onClick={close}>✕</button>
        </header>
        <section>
          <b>{tr("Arrivées par heure, 7 derniers jours")}</b>
          {days.length === 0 ? (
            <p class="muted">{tr("Pas encore de données : ouvre la salle (accueil, pans conformes, blocs ouverts) et attends les clients.")}</p>
          ) : (
            <table class="heatmap">
              <thead>
                <tr>
                  <th />
                  {Array.from({ length: 13 }, (_, h) => <th key={h}>{h + 10}h</th>)}
                  <th>{tr("Total")}</th>
                  <th>{tr("Recettes")}</th>
                </tr>
              </thead>
              <tbody>
                {days.map((d) => (
                  <tr key={d.day}>
                    <th>{tr(dayName(d.day)).slice(0, 3)} {d.day + 1}</th>
                    {d.visitorsByHour.map((v, h) => (
                      <td key={h} style={{ background: `rgba(255,122,61,${(v / max) * 0.9 + (v ? 0.08 : 0)})`, color: v / max > 0.55 ? '#fff' : undefined }}>{v || ''}</td>
                    ))}
                    <td class="num"><b>{d.entries}</b></td>
                    <td class="num">{formatMoney(d.revenueCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {days.length > 0 && (
            <p class="muted small">
              {tr("Aujourd'hui : ")}{days[days.length - 1]!.entries} {tr(" entrées · ")}{days[days.length - 1]!.sends} {tr(" blocs enchaînés sur ")}{days[days.length - 1]!.attempts} {tr(" essais ·")}{' '}
              {days[days.length - 1]!.complaints} {tr(" plaintes de cotation")}</p>
          )}
        </section>
        <AnnexStats game={game} />
        <section>
          <div class="row">
            <b>{tr("Réputation")}</b>
            <span><Stars value={rep.stars} /> {rep.stars.toFixed(2)} / 5 <span class="muted">({rep.recent.length} {tr(" derniers avis)")}</span></span>
          </div>
          {rep.reviews.length === 0 ? (
            <p class="muted">{tr("Aucun avis pour l'instant.")}</p>
          ) : (
            <ul class="reviews">
              {rep.reviews.slice(0, 12).map((r, i) => (
                <li key={i} class={r.stars <= 2 ? 'bad' : r.stars >= 4 ? 'good' : ''}>
                  <Stars value={r.stars} /> « {tr(r.text)} »
                  <span class="muted"> — {PROFILES[r.profile].label}, {tr(dayName(r.day)).toLowerCase()} {formatClock(r.minute)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

/** Effet de chaque annexe sur les 7 derniers jours (7.4). */
function AnnexStats({ game }: { game: Game }) {
  const s = game.state;
  const built = builtAnnexes(s);
  if (!built.length) return null;
  const days = s.stats.days.slice(-7);
  return (
    <section>
      <b>{tr("Annexes, 7 derniers jours")}</b>
      <table class="ledger">
        <thead>
          <tr><th>{tr("Annexe")}</th><td>{tr("Visites")}</td><td>{tr("Recettes")}</td><td>{tr("Entretien")}</td><td>{tr("Effet")}</td></tr>
        </thead>
        <tbody>
          {built.map(({ id, def }) => {
            const v = days.reduce((a, d) => a + (d.annex?.[def.id]?.visits ?? 0), 0);
            const r = days.reduce((a, d) => a + (d.annex?.[def.id]?.revenue ?? 0), 0);
            const effects = [
              def.demand ? L(`+${Math.round(def.demand * 100)} % de visiteurs`, `+${Math.round(def.demand * 100)} % visitors`) : '',
              def.arrivals ? L(`~${def.arrivals.perDay} sportifs / jour`, `~${def.arrivals.perDay} athletes / day`) : '',
              def.churnReduction ? L('abonnés plus fidèles', 'more loyal members') : '',
              def.profileBoost ? L('plus de familles et de découvertes', 'more families and first-timers') : '',
              def.visit.mood ? L(`humeur +${Math.round(def.visit.mood * 100)}`, `mood +${Math.round(def.visit.mood * 100)}`) : '',
            ].filter(Boolean);
            return (
              <tr key={id}>
                <th>{def.icon} {def.label}</th>
                <td>{v}</td>
                <td class="pos">{formatMoney(r)}</td>
                <td class="neg">{formatMoney(def.upkeepDayCents * days.length)}</td>
                <td class="muted small">{effects.join(' · ')}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
