import { L, tr } from './i18n';
import { useState } from 'preact/hooks';
import {
  annualChance,
  averageDailyNet,
  BANK,
  carnetChance,
  debtTotal,
  demandFactor,
  DIFFICULTIES,
  financialAlerts,
  loanPayment,
  monthlyRunningCosts,
  overdraftLimit,
  PRICE_KEYS,
  PRICE_LABELS,
  PRICE_MAX,
  PRICE_MIN,
  PRICE_REF,
  shoeChance,
  type PriceKey,
} from '../sim/economy';
import type { Game } from '../sim/game';
import { comboAvailable } from '../sim/annexes';
import { LEDGER_CATS, LEDGER_INFO, ledgerTotal, type Ledger, type LedgerGroup, type WeekStats } from '../sim/money';
import { dayName } from '../sim/time';
import { formatMoney, formatPrice } from './format';
import { useModal } from './StatsUi';
import type { ToolController } from './tools';

type Tab = 'bilan' | 'graphiques' | 'tarifs' | 'abonnes' | 'banque';
const TABS: [Tab, string][] = [
  ['bilan', 'Bilan'],
  ['graphiques', 'Graphiques'],
  ['tarifs', 'Tarifs'],
  ['abonnes', 'Abonnés'],
  ['banque', 'Banque'],
];
const GROUPS: [LedgerGroup, string][] = [
  ['recettes', 'Recettes'],
  ['charges', 'Charges'],
  ['investissements', 'Investissements'],
  ['banque', 'Banque'],
];
const pct = (x: number) => `${Math.round(x * 100)} %`;
const signed = (c: number) => (c > 0 ? '+' : '') + formatMoney(c);

/** Écran compta (5.4) : bilan par poste, graphiques, tarifs (5.1), abonnés (5.2), banque (5.5). */
export function FinanceModal({ game, tools }: { game: Game; tools: ToolController }) {
  useModal();
  const [tab, setTab] = useState<Tab>('bilan');
  const close = () => tools.ui.set({ financeOpen: false });
  const s = game.state;
  const alerts = financialAlerts(s);
  return (
    <div class="modal-backdrop" onClick={(e) => e.target === e.currentTarget && close()}>
      <div class="modal finance-modal">
        <header>
          <h3>{tr("💶 Compta")}</h3>
          <span class={s.gym.money < 0 ? 'money neg' : 'money'}>{tr("Trésorerie : ")}<b>{formatMoney(s.gym.money)}</b></span>
          <nav class="tabs">
            {TABS.map(([id, label]) => (
              <button key={id} class={tab === id ? 'active' : ''} onClick={() => setTab(id)}>{tr(label)}</button>
            ))}
          </nav>
          <button class="icon" title={tr("Fermer (Échap)")} onClick={close}>✕</button>
        </header>
        {alerts.map((a) => (
          <div key={a.text} class={`alert ${a.level}`}>⚠ {tr(a.text)}</div>
        ))}
        {tab === 'bilan' && <Bilan game={game} />}
        {tab === 'graphiques' && <Charts game={game} />}
        {tab === 'tarifs' && <Prices game={game} tools={tools} />}
        {tab === 'abonnes' && <Members game={game} />}
        {tab === 'banque' && <Bank game={game} tools={tools} />}
      </div>
    </div>
  );
}

function LedgerTable({ ledger, moneyStart, moneyEnd }: { ledger: Ledger; moneyStart: number; moneyEnd: number }) {
  return (
    <table class="ledger">
      <tbody>
        {GROUPS.map(([g, label]) => {
          const cats = LEDGER_CATS.filter((c) => LEDGER_INFO[c].group === g && ledger[c]);
          if (!cats.length) return null;
          return [
            <tr key={g} class="group">
              <th>{label}</th>
              <td class={ledgerTotal(ledger, g) < 0 ? 'neg' : 'pos'}>{signed(ledgerTotal(ledger, g))}</td>
            </tr>,
            ...cats.map((c) => (
              <tr key={c}>
                <td class="cat">{tr(LEDGER_INFO[c].label)}</td>
                <td class={ledger[c]! < 0 ? 'neg' : 'pos'}>{signed(ledger[c]!)}</td>
              </tr>
            )),
          ];
        })}
        <tr class="total">
          <th>{tr("Variation de trésorerie")}</th>
          <td class={ledgerTotal(ledger) < 0 ? 'neg' : 'pos'}>{signed(ledgerTotal(ledger))}</td>
        </tr>
        <tr>
          <td class="cat muted">{tr("Trésorerie : début → fin")}</td>
          <td class="muted">{formatMoney(moneyStart)} → {formatMoney(moneyEnd)}</td>
        </tr>
      </tbody>
    </table>
  );
}

function Bilan({ game }: { game: Game }) {
  const s = game.state;
  const weeks = s.stats.weeks;
  const [sel, setI] = useState<number | null>(null); // null : la semaine en cours
  const i = Math.max(0, Math.min(weeks.length - 1, sel ?? weeks.length - 1));
  const w: WeekStats | undefined = weeks[i];
  const today = s.stats.days[s.stats.days.length - 1];
  const operating = (l: Ledger) => ledgerTotal(l, 'recettes') + ledgerTotal(l, 'charges');
  const net = averageDailyNet(s);
  if (!w) return <p class="muted">{tr("Pas encore de mouvement d'argent cette semaine : le bilan se remplit avec les entrées et les charges (loyer à minuit, accueil à l'ouverture).")}</p>;
  const end = weeks[i + 1]?.moneyStart ?? s.gym.money;
  return (
    <div class="finance-grid">
      <section>
        <div class="row">
          <button disabled={i <= 0} onClick={() => setI(i - 1)}>◀</button>
          <b>{tr("Semaine ")}{w.week + 1}{i === weeks.length - 1 ? L(' (en cours)', ' (current)') : ''}</b>
          <button disabled={i >= weeks.length - 1} onClick={() => setI(i + 1)}>▶</button>
        </div>
        <LedgerTable ledger={w.ledger} moneyStart={w.moneyStart} moneyEnd={end} />
      </section>
      <section class="kpis col">
        <div><b class={operating(w.ledger) < 0 ? 'neg' : ''}>{signed(operating(w.ledger))}</b><span>{tr("résultat d'exploitation de la semaine")}</span><em>{tr("recettes − charges, hors investissements et banque")}</em></div>
        <div><b>{w.visitors}</b><span>{tr("entrées cette semaine")}</span><em>{w.joins} {tr(" nouveaux abonnés · ")}{w.cancels} {tr(" résiliations")}</em></div>
        <div><b>{formatMoney(monthlyRunningCosts(s))}</b><span>{tr("charges courantes / mois")}</span><em>{tr("loyer, accueil, énergie, assurance, entretien, frais généraux, mensualités")}</em></div>
        <div><b class={net !== null && net < 0 ? 'neg' : ''}>{net === null ? '—' : signed(Math.round(net))}</b><span>{tr("net moyen par jour")}</span><em>{tr("7 derniers jours")}{today?.ledger ? ` · ${L("aujourd'hui", 'today')} ${signed(operating(today.ledger))}` : ''}</em></div>
      </section>
    </div>
  );
}

/** Barres par jour (28 jours) ou par semaine (12 semaines) : recettes au-dessus, charges en dessous. */
function Charts({ game }: { game: Game }) {
  const s = game.state;
  const [mode, setMode] = useState<'jours' | 'semaines'>('jours');
  const rows =
    mode === 'jours'
      ? s.stats.days.filter((d) => d.ledger).map((d) => ({ key: d.day, label: `${tr(dayName(d.day)).slice(0, 2)} ${d.day + 1}`, l: d.ledger! }))
      : s.stats.weeks.slice(-12).map((w) => ({ key: w.week, label: `S${w.week + 1}`, l: w.ledger }));
  const up = (l: Ledger) => ledgerTotal(l, 'recettes');
  const down = (l: Ledger) => -(ledgerTotal(l, 'charges') + (l.interets ?? 0) + (l.agios ?? 0));
  const max = Math.max(1, ...rows.flatMap((r) => [up(r.l), down(r.l)]));
  const W = 780;
  const H = 220;
  const mid = H / 2;
  const bw = Math.min(40, (W - 40) / Math.max(1, rows.length) - 4);
  const x = (i: number) => 30 + i * (bw + 4);
  const h = (v: number) => (v / max) * (mid - 18);
  return (
    <section>
      <div class="row">
        <b>{tr("Recettes et charges d'exploitation")}</b>
        <span class="tabs">
          <button class={mode === 'jours' ? 'active' : ''} onClick={() => setMode('jours')}>{tr("28 jours")}</button>
          <button class={mode === 'semaines' ? 'active' : ''} onClick={() => setMode('semaines')}>{tr("12 semaines")}</button>
        </span>
      </div>
      {rows.length === 0 ? (
        <p class="muted">{tr("Pas encore de données.")}</p>
      ) : (
        <svg class="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={tr("Recettes et charges")}>
          <line x1={24} x2={W} y1={mid} y2={mid} stroke="#a9a294" />
          {rows.map((r, i) => {
            const net = up(r.l) - down(r.l);
            return (
              <g key={r.key}>
                <title>{`${r.label} : recettes ${formatMoney(up(r.l))}, charges ${formatMoney(down(r.l))}, net ${signed(net)}`}</title>
                <rect x={x(i)} y={mid - h(up(r.l))} width={bw} height={h(up(r.l))} fill="#3fae5a" rx={2} />
                <rect x={x(i)} y={mid} width={bw} height={h(down(r.l))} fill="#d6453d" rx={2} />
                <circle cx={x(i) + bw / 2} cy={mid - h(net)} r={3} fill={net < 0 ? '#b8382f' : '#1f2430'} />
                {(rows.length <= 14 || i % 2 === 0) && (
                  <text x={x(i) + bw / 2} y={H - 2} text-anchor="middle" font-size="10" fill="#6b6658">{r.label}</text>
                )}
              </g>
            );
          })}
          <text x={2} y={12} font-size="10" fill="#6b6658">{formatMoney(max)}</text>
        </svg>
      )}
      <p class="muted small">{tr("Vert : recettes · rouge : charges (avec intérêts et agios) · point : résultat net. Les investissements (pans, prises) sont dans le bilan.")}</p>
    </section>
  );
}

function Prices({ game, tools }: { game: Game; tools: ToolController }) {
  const p = game.state.finance.pricing;
  const set = (key: PriceKey, cents: number) => tools.run({ type: 'setPrice', key, cents: Math.max(PRICE_MIN[key], Math.min(PRICE_MAX[key], Math.round(cents))) });
  const step = (k: PriceKey) => (k === 'annual' ? 1000 : k === 'monthly' || k === 'carnet10' ? 500 : 50);
  const hint: Record<PriceKey, string> = {
    entry: L(`Visiteurs à l'unité : ${pct(demandFactor(p))} de la normale`, `Single-entry visitors: ${pct(demandFactor(p))} of normal`),
    carnet10:
      p.carnet10 >= 10 * p.entry
        ? L('Plus cher que 10 entrées : personne ne l’achète', 'Dearer than 10 entries: nobody buys it')
        : L(`${pct(1 - p.carnet10 / (10 * p.entry))} d'économie · achat par un habitué : ${pct(carnetChance('habitue', p))} des visites`, `${pct(1 - p.carnet10 / (10 * p.entry))} saving · bought by regulars on ${pct(carnetChance('habitue', p))} of visits`),
    monthly: L(`${(p.monthly / p.entry).toFixed(1)} entrées par mois`, `${(p.monthly / p.entry).toFixed(1)} entries per month`),
    annual: L(`${(p.annual / p.monthly).toFixed(1)} mois de mensuel · ${pct(annualChance(p))} des nouveaux abonnés le prennent`, `${(p.annual / p.monthly).toFixed(1)} months of monthly · ${pct(annualChance(p))} of new members take it`),
    combo: comboAvailable(game.state)
      ? L(`${(p.combo / p.monthly).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} × le mensuel · pour les sportifs du crossfit`, `${(p.combo / p.monthly).toFixed(2)} × monthly · for the CrossFit crowd`)
      : L('Il faut un espace crossfit / muscu pour le proposer', 'Needs a CrossFit / gym area'),
    shoes: L(`Louées par ${pct(shoeChance('decouverte', p))} des découvertes, ${pct(shoeChance('debutant', p))} des débutants`, `Rented by ${pct(shoeChance('decouverte', p))} of first-timers, ${pct(shoeChance('debutant', p))} of beginners`),
  };
  return (
    <section>
      <table class="prices">
        <tbody>
          {PRICE_KEYS.map((k) => (
            <tr key={k}>
              <th>{tr(PRICE_LABELS[k])}</th>
              <td class="stepper">
                <button onClick={() => set(k, p[k] - step(k))}>−</button>
                <b>{formatPrice(p[k])}</b>
                <button onClick={() => set(k, p[k] + step(k))}>+</button>
              </td>
              <td class="muted small">{tr("réf. ")}{formatPrice(PRICE_REF[k])}</td>
              <td class="small">{hint[k]}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p class="muted small">
        {tr("Plus l'entrée est chère, moins de visiteurs à l'unité ; un mensuel cher fait moins d'abonnés et plus de résiliations. Les abonnés paient à l'avance et reviennent souvent, surtout s'ils sont contents.")}</p>
    </section>
  );
}

function Members({ game }: { game: Game }) {
  const s = game.state;
  const f = s.finance;
  const ms = f.members;
  const monthly = ms.filter((m) => m.plan === 'monthly').length;
  const annual = ms.length - monthly;
  const sat = ms.length ? ms.reduce((a, m) => a + m.sat, 0) / ms.length : 0;
  const mrr = monthly * f.pricing.monthly + Math.round((annual * f.pricing.annual) / 12);
  const soon = ms.filter((m) => m.nextBillDay - s.time.day <= 7).length;
  return (
    <section>
      <div class="kpis">
        <div><b>{ms.length}</b><span>{tr("abonnés")}</span><em>{monthly} {tr(" mensuels · ")}{annual} {tr(" annuels")}</em></div>
        <div><b>{formatMoney(mrr)}</b><span>{tr("par mois (équivalent)")}</span><em>{f.carnetEntries} {tr(" entrées de carnets en circulation")}</em></div>
        <div><b class={sat < 0.6 ? 'neg' : ''}>{ms.length ? pct(sat) : '—'}</b><span>{tr("satisfaction moyenne")}</span><em>{tr("sous 65 %, les résiliations montent")}</em></div>
        <div><b>{soon}</b><span>{tr("échéances sous 7 jours")}</span><em>{tr("renouvellement ou résiliation")}</em></div>
      </div>
      <table class="ledger">
        <thead>
          <tr><th>{tr("Semaine")}</th><td>{tr("Entrées")}</td><td>{tr("Nouveaux")}</td><td>{tr("Résiliations")}</td><td>{tr("Abonnements encaissés")}</td></tr>
        </thead>
        <tbody>
          {s.stats.weeks.slice(-8).reverse().map((w) => (
            <tr key={w.week}>
              <th>S{w.week + 1}</th>
              <td>{w.visitors}</td>
              <td class="pos">{w.joins}</td>
              <td class={w.cancels ? 'neg' : ''}>{w.cancels}</td>
              <td>{formatMoney(w.ledger.abonnements ?? 0)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Bank({ game, tools }: { game: Game; tools: ToolController }) {
  const s = game.state;
  const f = s.finance;
  const d = DIFFICULTIES[f.difficulty];
  const room = Math.max(0, BANK.loanMaxTotalCents - debtTotal(f));
  const [amount, setAmount] = useState(Math.min(room, 3_000_000));
  const [months, setMonths] = useState(36);
  const pay = loanPayment(amount, BANK.loanRateYear, months);
  return (
    <div class="finance-grid">
      <section>
        <b>{tr("Emprunts en cours")}</b>
        {f.loans.length === 0 ? (
          <p class="muted">{tr("Aucun emprunt.")}</p>
        ) : (
          <table class="ledger">
            <thead>
              <tr><th>{tr("Montant")}</th><td>{tr("Reste dû")}</td><td>{tr("Mensualité")}</td><td>{tr("Prochaine")}</td><td /></tr>
            </thead>
            <tbody>
              {f.loans.map((l) => (
                <tr key={l.id}>
                  <th>{formatMoney(l.principal)} · {l.months} {tr(" mois")}</th>
                  <td>{formatMoney(l.remaining)}</td>
                  <td>{formatMoney(l.payment)}</td>
                  <td>{tr("dans ")}{Math.max(0, l.nextDay - s.time.day)} j</td>
                  <td><button onClick={() => tools.run({ type: 'repayLoan', id: l.id })}>{tr("Rembourser")}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <b>{tr("Nouvel emprunt")}</b>
        <div class="row">
          <input type="range" min={BANK.loanMinCents} max={Math.max(BANK.loanMinCents, room)} step={500_000} value={amount} disabled={room < BANK.loanMinCents} onInput={(e) => setAmount(Number((e.target as HTMLInputElement).value))} />
          <b>{formatMoney(amount)}</b>
        </div>
        <div class="row">
          <span class="tabs">
            {BANK.loanMonths.map((m) => (
              <button key={m} class={months === m ? 'active' : ''} onClick={() => setMonths(m)}>{m} {tr(" mois")}</button>
            ))}
          </span>
        </div>
        <p class="muted small">
          {tr("Taux ")}{(BANK.loanRateYear * 100).toLocaleString('fr-FR')} {tr(" % · mensualité ")}{formatMoney(pay)} {tr(" · coût total du crédit ")}{formatMoney(pay * months - amount)} {tr(" · encore")}{' '}
          {formatMoney(room)} {tr(" empruntables")}</p>
        <button class="primary" disabled={room < BANK.loanMinCents} onClick={() => tools.run({ type: 'takeLoan', amountCents: Math.min(amount, room), months })}>
          {tr("Emprunter ")}{formatMoney(Math.min(amount, room))}
        </button>
      </section>
      <section class="kpis col">
        <div><b>{tr(d.label)}</b><span>{tr("difficulté")}</span><em>{d.bankruptcy ? L(`faillite après ${BANK.bankruptcyDays} jours au-delà du découvert`, `bankruptcy after ${BANK.bankruptcyDays} days over the overdraft limit`) : L('pas de faillite, mais agios et achats bloqués', 'no bankruptcy, but interest and blocked purchases')}</em></div>
        <div><b>{formatMoney(-overdraftLimit(f))}</b><span>{tr("découvert autorisé")}</span><em>{tr("agios ")}{Math.round(BANK.overdraftRateYear * 100)} {tr(" %/an sous zéro")}</em></div>
        <div><b class={f.overdraftDays ? 'neg' : ''}>{f.overdraftDays} j</b><span>{tr("au-delà du découvert")}</span><em>{tr("le compteur repart à zéro dès que tu remontes")}</em></div>
        <div><b>{formatMoney(debtTotal(f))}</b><span>{tr("dette bancaire")}</span><em>{tr("plafond ")}{formatMoney(BANK.loanMaxTotalCents)}</em></div>
      </section>
    </div>
  );
}
