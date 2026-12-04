import { useState } from 'preact/hooks';
import {
  AGENDA_DATA,
  COURSE_LEVELS,
  compCapacity,
  compTarget,
  courseTarget,
  freshBlocs,
  GROUP_TYPES,
  groupPrice,
  ranking,
  validateCompetition,
  validateCourse,
  type Competition,
  type CourseLevel,
} from '../sim/agenda';
import type { Game } from '../sim/game';
import { isUnlocked, lockReason } from '../sim/career';
import { pendingQuestions, type Message } from '../sim/inbox';
import { STAFF } from '../sim/staff';
import { dayName, formatClock, OPEN_MINUTE, CLOSE_MINUTE } from '../sim/time';
import { formatMoney, formatPrice } from './format';
import { useModal } from './StatsUi';
import { useStore } from './store';
import type { ToolController } from './tools';

export type AgendaTab = 'competitions' | 'cours' | 'groupes' | 'effets';
const TABS: [AgendaTab, string][] = [
  ['competitions', '🏆 Compétitions'],
  ['cours', '🎓 Cours'],
  ['groupes', '🎂 Groupes'],
  ['effets', '⚡ Imprévus'],
];
const COMP = AGENDA_DATA.competition;
const WEEKDAYS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
const dayLabel = (d: number) => `${dayName(d)} ${d + 1}`;
const euroInput = (cents: number) => String(Math.round(cents / 100));
const toCents = (v: string) => Math.round(Number(v.replace(',', '.')) * 100) || 0;

/** Une question des messages : texte, boutons de choix, ou ce qui s'est passé. */
export function Question({ m, tools, compact = false }: { m: Message; tools: ToolController; compact?: boolean }) {
  return (
    <div class="question">
      {!compact && <span>{m.text}</span>}
      {m.choices && !m.answered && (
        <div class="choices">
          {m.choices.map((c) => (
            <button key={c.id} class={c.id === m.defaultChoice ? '' : 'primary'} onClick={() => tools.run({ type: 'answerMessage', id: m.id, choice: c.id })}>
              {c.label}
            </button>
          ))}
          <span class="muted small">Sans réponse : « {m.choices.find((c) => c.id === m.defaultChoice)?.label} »</span>
        </div>
      )}
      {m.outcome && <span class="outcome">✔ {m.outcome}</span>}
    </div>
  );
}

/** Agenda (phase 8) : compétitions, cours, groupes, imprévus en cours. */
export function AgendaModal({ game, tools }: { game: Game; tools: ToolController }) {
  useModal();
  const ui = useStore(tools.ui);
  const tab = ui.agendaOpen || 'competitions';
  const close = () => tools.ui.set({ agendaOpen: null, message: null });
  const waiting = pendingQuestions(game.state.inbox).length;
  return (
    <div class="modal-backdrop" onClick={(e) => e.target === e.currentTarget && close()}>
      <div class="modal finance-modal agenda">
        <header>
          <h3>📅 Agenda</h3>
          <nav class="tabs">
            {TABS.map(([id, label]) => (
              <button key={id} class={tab === id ? 'active' : ''} onClick={() => tools.ui.set({ agendaOpen: id, message: null })}>
                {label}
                {id === 'effets' && waiting > 0 && <i class="badge">{waiting}</i>}
              </button>
            ))}
          </nav>
          <button class="icon" title="Fermer (Échap)" onClick={close}>✕</button>
        </header>
        {ui.message && <p class="error-box">⚠ {ui.message}</p>}
        {tab === 'competitions' && <Competitions game={game} tools={tools} />}
        {tab === 'cours' && <Courses game={game} tools={tools} />}
        {tab === 'groupes' && <Groups game={game} tools={tools} />}
        {tab === 'effets' && <Effects game={game} tools={tools} />}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Compétitions

function Competitions({ game, tools }: { game: Game; tools: ToolController }) {
  const s = game.state;
  if (!isUnlocked(s, 'competitions')) return <p class="card">{lockReason('competitions')}</p>;
  const current = s.agenda.competitions.find((c) => c.status === 'annoncee' || c.status === 'en cours');
  const past = s.agenda.competitions.filter((c) => c.status === 'terminee' || c.status === 'annulee').reverse();
  return (
    <section>
      {current ? <CompCard game={game} tools={tools} c={current} /> : <CompForm game={game} tools={tools} />}
      {past.length > 0 && <h4>Compétitions passées</h4>}
      {past.map((c) => (
        <article key={c.id} class="card">
          <b>{c.name}</b> <span class="muted">· {dayLabel(c.day)}</span>
          {c.status === 'annulee' ? (
            <p class="muted">Annulée.</p>
          ) : (
            c.report && (
              <>
                <p>
                  {c.report.entrants} grimpeurs · inscriptions +{formatMoney(c.report.feesCents)} · prix −{formatMoney(c.report.prizesCents)} · organisation −{formatMoney(c.report.orgCents)} →{' '}
                  <b class={c.report.feesCents - c.report.prizesCents - c.report.orgCents < 0 ? 'neg' : 'pos'}>{formatMoney(c.report.feesCents - c.report.prizesCents - c.report.orgCents)}</b>
                </p>
                <p class="muted">
                  Satisfaction des compétiteurs {Math.round(c.report.satisfaction * 100)} % · réputation {c.report.starsBefore.toFixed(2)} → {c.report.starsAfter.toFixed(2)} ★
                </p>
                <Podium list={c.report.top} />
              </>
            )
          )}
        </article>
      ))}
    </section>
  );
}

function Podium({ list }: { list: { name: string; points: number; tops: number }[] }) {
  return (
    <ol class="ranking">
      {list.map((e, i) => (
        <li key={i}>
          <span>{['🥇', '🥈', '🥉'][i] ?? `${i + 1}.`}</span> {e.name} <span class="muted">· {e.tops} tops · {e.points} pts</span>
        </li>
      ))}
    </ol>
  );
}

function CompCard({ game, tools, c }: { game: Game; tools: ToolController; c: Competition }) {
  const s = game.state;
  const left = c.day - s.time.day;
  const target = Math.round(compTarget(s, c));
  return (
    <article class="card highlight">
      <b>🏆 {c.name}</b>
      <p>
        {dayLabel(c.day)} ({left > 0 ? `dans ${left} j` : "aujourd'hui"}) · {formatClock(COMP.startMinute)} – {formatClock(COMP.endMinute)} · inscription {formatPrice(c.feeCents)} · prix {formatMoney(c.prizeCents)}
      </p>
      {c.status === 'annoncee' ? (
        <>
          <div class="kpis">
            <div><b>{c.entrants.length}</b><span>inscrits</span><em>vers {target} attendus (max {compCapacity(s)})</em></div>
            <div><b>{freshBlocs(s)} / {COMP.freshBlocsWanted}</b><span>blocs neufs</span><em>ouverts ces {COMP.freshDays} derniers jours : ils attirent les compétiteurs</em></div>
            <div><b>{formatMoney(c.feesCents)}</b><span>d'inscriptions</span><em>encaissées</em></div>
            <div><b>{s.gym.reputation.stars.toFixed(2)} ★</b><span>réputation</span><em>plus elle est haute, plus il y a d'inscrits</em></div>
          </div>
          <p class="muted small">Le jour J, la salle est réservée aux compétiteurs (pas d'entrées publiques). Les prix sont versés aux 3 premiers ({COMP.prizeShares.map((x) => `${x * 100} %`).join(' / ')}).</p>
          <button onClick={() => confirm(`Annuler « ${c.name} » ? Les inscrits seront remboursés et ça fera mauvais effet.`) && tools.run({ type: 'cancelCompetition', id: c.id })}>Annuler la compétition</button>
        </>
      ) : (
        <>
          <p><b>En cours</b> : {c.entrants.length} grimpeurs. Classement provisoire :</p>
          <Podium list={ranking(c).slice(0, 10).map((e) => ({ name: e.name, points: e.points, tops: e.tops }))} />
        </>
      )}
    </article>
  );
}

function CompForm({ game, tools }: { game: Game; tools: ToolController }) {
  const s = game.state;
  const [name, setName] = useState('');
  const [ahead, setAhead] = useState(14);
  const [fee, setFee] = useState(euroInput(COMP.refFeeCents));
  const [prize, setPrize] = useState('300');
  const spec = { day: s.time.day + ahead, feeCents: toCents(fee), prizeCents: toCents(prize), name };
  const errors = validateCompetition(s, spec);
  const target = compTarget(s, spec);
  const fees = Math.round(target) * spec.feeCents;
  return (
    <article class="card">
      <b>Programmer une compétition</b>
      <p class="muted small">
        Les grimpeurs s'inscrivent chaque jour jusqu'au jour J, selon ta réputation, le montant des prix, les frais d'inscription et le nombre de blocs neufs. Ouvre une
        série de blocs la semaine d'avant !
      </p>
      <div class="form-grid">
        <label>Nom<input type="text" maxLength={40} placeholder={`Contest de ${s.gym.name}`} value={name} onInput={(e) => setName(e.currentTarget.value)} /></label>
        <label>
          Dans combien de jours
          <input type="number" min={COMP.minDaysAhead} max={60} value={ahead} onInput={(e) => setAhead(Math.max(0, Number(e.currentTarget.value) || 0))} />
          <span class="muted small">{dayLabel(spec.day)}</span>
        </label>
        <label>Inscription (€)<input type="number" min={0} max={100} value={fee} onInput={(e) => setFee(e.currentTarget.value)} /></label>
        <label>Prix à gagner (€)<input type="number" min={0} max={10000} step={50} value={prize} onInput={(e) => setPrize(e.currentTarget.value)} /></label>
      </div>
      <p>
        Estimation : <b>{Math.round(target)} inscrits</b> (max {compCapacity(s)} avec {freshBlocs(s)} blocs neufs) · inscriptions ≈ {formatMoney(fees)} · prix −{formatMoney(spec.prizeCents)} · organisation −
        {formatMoney(COMP.orgCostCents)}
      </p>
      {errors.map((e) => <p class="error" key={e}>⚠ {e}</p>)}
      <button class="primary" disabled={errors.length > 0} onClick={() => tools.run({ type: 'planCompetition', spec })}>
        Programmer ({formatMoney(COMP.orgCostCents)} d'organisation)
      </button>
    </article>
  );
}

// ---------------------------------------------------------------- Cours

function Courses({ game, tools }: { game: Game; tools: ToolController }) {
  const s = game.state;
  const coaches = s.staff.employees.filter((e) => e.role === 'entraineur');
  const levels = AGENDA_DATA.courses.levels;
  if (!isUnlocked(s, 'courses')) return <p class="card">{lockReason('courses')}</p>;
  return (
    <section>
      {s.agenda.courses.length > 0 && (
        <table class="ledger">
          <thead>
            <tr><th>Cours</th><td>Créneau</td><td>Pan</td><td>Entraîneur</td><td>Prix / séance</td><td>Élèves</td><td>Recettes</td><td /></tr>
          </thead>
          <tbody>
            {s.agenda.courses.map((c) => (
              <tr key={c.id}>
                <th>{levels[c.level].label}</th>
                <td>{WEEKDAYS[c.weekday]} {formatClock(c.start)} – {formatClock(c.start + c.duration)}</td>
                <td>{s.gym.walls.find((w) => w.id === c.wallId)?.name ?? '—'}</td>
                <td>{s.staff.employees.find((e) => e.id === c.coachId)?.name ?? <span class="neg">parti</span>}</td>
                <td>{formatPrice(c.priceCents)}</td>
                <td>{c.enrolled} / {c.capacity} <span class="muted small">(demande ≈ {Math.round(courseTarget(s, c))})</span></td>
                <td>{formatMoney(c.revenueCents)} <span class="muted small">({c.sessions} séances)</span></td>
                <td><button onClick={() => tools.run({ type: 'removeCourse', id: c.id })}>Supprimer</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {coaches.length === 0 ? (
        <p class="card">
          Pour donner des cours, il faut un <b>{STAFF.roles.entraineur.icon} entraîneur</b> : regarde les CV dans{' '}
          <button class="link" onClick={() => tools.ui.set({ agendaOpen: null, staffOpen: 'recrutement' })}>Personnel → Recrutement</button>.
        </p>
      ) : (
        <CourseForm game={game} tools={tools} />
      )}
      <p class="muted small">
        Pendant le cours, le pan est réservé aux élèves (fermé au public). Les inscriptions évoluent chaque lundi selon le prix et la réputation ; un entraîneur donne au plus{' '}
        {AGENDA_DATA.courses.maxCoachMinutesWeek / 60} h de cours par semaine.
      </p>
    </section>
  );
}

function CourseForm({ game, tools }: { game: Game; tools: ToolController }) {
  const s = game.state;
  const coaches = s.staff.employees.filter((e) => e.role === 'entraineur');
  const levels = AGENDA_DATA.courses.levels;
  const [level, setLevel] = useState<CourseLevel>('initiation');
  const [weekday, setWeekday] = useState(2);
  const [start, setStart] = useState(18 * 60);
  const [duration, setDuration] = useState(120);
  const [wallId, setWallId] = useState(s.gym.walls[0]?.id ?? 0);
  const [coachId, setCoachId] = useState(coaches[0]!.id);
  const [price, setPrice] = useState(euroInput(levels[level].refPriceCents));
  const spec = { level, weekday, start, duration, wallId, coachId, priceCents: toCents(price) };
  const errors = validateCourse(s, spec);
  const target = courseTarget(s, { ...spec, capacity: AGENDA_DATA.courses.capacityMax });
  const starts: number[] = [];
  for (let m = OPEN_MINUTE; m + 60 <= CLOSE_MINUTE; m += 30) starts.push(m);
  return (
    <article class="card">
      <b>Nouveau créneau</b>
      <div class="form-grid">
        <label>
          Cours
          <select value={level} onChange={(e) => { const l = e.currentTarget.value as CourseLevel; setLevel(l); setPrice(euroInput(levels[l].refPriceCents)); }}>
            {COURSE_LEVELS.map((l) => <option key={l} value={l}>{levels[l].label}</option>)}
          </select>
        </label>
        <label>
          Jour
          <select value={weekday} onChange={(e) => setWeekday(Number(e.currentTarget.value))}>
            {WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
          </select>
        </label>
        <label>
          Heure
          <select value={start} onChange={(e) => setStart(Number(e.currentTarget.value))}>
            {starts.map((m) => <option key={m} value={m}>{formatClock(m)}</option>)}
          </select>
        </label>
        <label>
          Durée
          <select value={duration} onChange={(e) => setDuration(Number(e.currentTarget.value))}>
            {AGENDA_DATA.courses.durations.map((d) => <option key={d} value={d}>{d === 60 ? '1 h' : d === 90 ? '1 h 30' : '2 h'}</option>)}
          </select>
        </label>
        <label>
          Pan réservé
          <select value={wallId} onChange={(e) => setWallId(Number(e.currentTarget.value))}>
            {s.gym.walls.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
        </label>
        <label>
          Entraîneur
          <select value={coachId} onChange={(e) => setCoachId(Number(e.currentTarget.value))}>
            {coaches.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label>Prix par séance (€)<input type="number" min={5} max={100} value={price} onInput={(e) => setPrice(e.currentTarget.value)} /></label>
      </div>
      <p>
        Estimation : <b>{Math.round(target)} élèves</b> (max {AGENDA_DATA.courses.capacityMax}) → ≈ {formatMoney(Math.round(target) * spec.priceCents)} par séance, {formatMoney(Math.round(target) * spec.priceCents * 4)} par mois
      </p>
      {errors.map((e) => <p class="error" key={e}>⚠ {e}</p>)}
      <button class="primary" disabled={errors.length > 0} onClick={() => tools.run({ type: 'createCourse', spec })}>Créer le créneau</button>
    </article>
  );
}

// ---------------------------------------------------------------- Groupes

function Groups({ game, tools }: { game: Game; tools: ToolController }) {
  const s = game.state;
  const types = AGENDA_DATA.groups.types;
  if (!isUnlocked(s, 'groups')) return <p class="card">{lockReason('groups')}</p>;
  const questions = pendingQuestions(s.inbox).filter((m) => s.agenda.pending.some((p) => p.messageId === m.id && p.kind === 'booking'));
  const upcoming = s.agenda.bookings.filter((b) => b.status === 'confirmee').sort((a, b) => a.day - b.day || a.start - b.start);
  const past = s.agenda.bookings.filter((b) => b.status === 'venue' || b.status === 'annulee').slice(-6).reverse();
  return (
    <section>
      <h4>Demandes en attente</h4>
      {questions.length === 0 && <p class="muted">Aucune demande pour l'instant : elles arrivent dans les messages, plus souvent quand ta réputation est bonne.</p>}
      {questions.map((m) => <article key={m.id} class="card"><Question m={m} tools={tools} /></article>)}
      <h4>À venir</h4>
      {upcoming.length === 0 && <p class="muted">Aucun groupe prévu.</p>}
      <ul class="plain">
        {upcoming.map((b) => (
          <li key={b.id}>
            {types[b.type].icon} <b>{types[b.type].label}</b> · {b.size} pers. · {dayLabel(b.day)} {formatClock(b.start)} – {formatClock(b.start + b.duration)} · {formatMoney(b.priceCents)}
          </li>
        ))}
      </ul>
      {past.length > 0 && <h4>Derniers groupes</h4>}
      <ul class="plain muted">
        {past.map((b) => (
          <li key={b.id}>{types[b.type].icon} {types[b.type].label} · {dayLabel(b.day)} · {b.status === 'venue' ? `${b.size} pers., ${formatMoney(b.priceCents)}` : 'annulé'}</li>
        ))}
      </ul>
      <h4>Tarifs</h4>
      <ul class="plain small">
        {GROUP_TYPES.map((t) => (
          <li key={t}>
            {types[t].icon} {types[t].label} : {types[t].weekdays.map((d) => WEEKDAYS[d]!.toLowerCase()).join(', ')} · {types[t].size[0]} à {types[t].size[1]} pers. · ≈ {formatMoney(groupPrice(s, t, Math.round((types[t].size[0]! + types[t].size[1]!) / 2)))}
            {types[t].kidsBonus > 0 && <span class="muted"> (+{types[t].kidsBonus * 100} % avec un espace kids)</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

// ---------------------------------------------------------------- Imprévus et effets en cours

function Effects({ game, tools }: { game: Game; tools: ToolController }) {
  const s = game.state;
  const questions = pendingQuestions(s.inbox).filter((m) => s.agenda.pending.some((p) => p.messageId === m.id && p.kind === 'alea'));
  const mods = s.agenda.modifiers.filter((m) => m.untilDay > s.time.day);
  const recent = s.inbox.items.filter((m) => m.choices && m.answered && s.agenda.pending.every((p) => p.messageId !== m.id)).slice(0, 6);
  const effect = (m: (typeof mods)[number]) =>
    m.kind === 'arrivals' ? `fréquentation ${m.value >= 1 ? '+' : '−'}${Math.round(Math.abs(m.value - 1) * 100)} %` : m.kind === 'mood' ? `humeur ${m.value >= 0 ? '+' : '−'}${Math.round(Math.abs(m.value) * 100)} pts` : `prises −${Math.round((1 - m.value) * 100)} %`;
  return (
    <section>
      <h4>À décider</h4>
      {questions.length === 0 && <p class="muted">Rien à décider. Un imprévu arrive tous les {ALEA_EVERY} jours environ.</p>}
      {questions.map((m) => <article key={m.id} class="card"><Question m={m} tools={tools} /></article>)}
      <h4>Effets en cours</h4>
      {mods.length === 0 && <p class="muted">Aucun.</p>}
      <ul class="plain">
        {mods.map((m, i) => (
          <li key={i}>
            <b class={(m.kind === 'holdsPrice' ? m.value < 1 : m.kind === 'mood' ? m.value > 0 : m.value > 1) ? 'pos' : 'neg'}>{effect(m)}</b> · {m.label} <span class="muted">· encore {m.untilDay - s.time.day} j</span>
          </li>
        ))}
      </ul>
      {recent.length > 0 && <h4>Dernières décisions</h4>}
      {recent.map((m) => <article key={m.id} class="card muted"><Question m={m} tools={tools} /></article>)}
    </section>
  );
}

const ALEA_EVERY = '3 à 6';
