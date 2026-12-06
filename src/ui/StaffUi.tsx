import { L, tr } from './i18n';
import { isUnlocked, lockReason } from '../sim/career';
import { ActiveEffects } from './AgendaUi';
import { useEffect, useState } from 'preact/hooks';
import type { Game } from '../sim/game';
import { COLOR_INFO, GRADE_COLORS, type GradeColor } from '../sim/grades';
import { holdModel } from '../sim/holds';
import {
  accueilCoverage,
  employerMonthCost,
  interimDayCost,
  jobEstimateDays,
  canTrain,
  trainingCost,
  shiftStatus,
  wallBlocCapacity,
  marketSalary,
  resignChance,
  SET_STYLES,
  STAFF,
  type Employee,
  type Person,
  type SetStyle,
} from '../sim/staff';
import { dayName, formatClock } from '../sim/time';
import { stockCount, UPKEEP } from '../sim/upkeep';
import { formatMoney } from './format';
import { useModal } from './StatsUi';
import type { ToolController } from './tools';
import { Question } from './AgendaUi';

export type StaffTab = 'equipe' | 'recrutement' | 'chantiers' | 'lavage';
const TABS: [StaffTab, string][] = [
  ['equipe', 'Équipe'],
  ['recrutement', 'Recrutement'],
  ['chantiers', 'Ouvertures'],
  ['lavage', 'Lavage'],
];
const pct = (x: number) => `${Math.round(x * 100)} %`;
const roleLabel = (p: Person) => `${STAFF.roles[p.role].icon} ${tr(STAFF.roles[p.role].label)}`;

function Bar({ value, bad = false }: { value: number; bad?: boolean }) {
  return (
    <span class={`bar ${bad ? 'bad' : ''}`} title={pct(value)}>
      <i style={{ width: `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%` }} />
    </span>
  );
}

/** Personnel (phase 6) : équipe, CV, chantiers d'ouverture et lavage des prises. */
export function StaffModal({ game, tools }: { game: Game; tools: ToolController }) {
  useModal();
  const ui = tools.ui.get();
  const tab = ui.staffOpen || 'equipe';
  const close = () => tools.ui.set({ staffOpen: null });
  return (
    <div class="modal-backdrop" onClick={(e) => e.target === e.currentTarget && close()}>
      <div class="modal finance-modal">
        <header>
          <h3>{tr("👷 Personnel")}</h3>
          <nav class="tabs">
            {TABS.map(([id, label]) => (
              <button key={id} data-tuto={`tab-${id}`} class={tab === id ? 'active' : ''} onClick={() => tools.ui.set({ staffOpen: id })}>{tr(label)}</button>
            ))}
          </nav>
          <button class="icon" title={tr("Fermer (Échap)")} onClick={close}>✕</button>
        </header>
        {tab === 'equipe' && <Team game={game} tools={tools} />}
        {tab === 'recrutement' && <Hiring game={game} tools={tools} />}
        {tab === 'chantiers' && <Jobs game={game} tools={tools} />}
        {tab === 'lavage' && <Washing game={game} tools={tools} />}
      </div>
    </div>
  );
}

function Team({ game, tools }: { game: Game; tools: ToolController }) {
  const s = game.state;
  const team = s.staff.employees;
  const jobOf = (e: Employee) => s.jobs.find((j) => j.setterIds.includes(e.id));
  return (
    <section>
      <div class="kpis">
        <div><b>{team.length}</b><span>{tr("employés")}</span><em>{formatMoney(team.reduce((a, e) => a + employerMonthCost(e), 0))} {tr(" / mois (coût employeur)")}</em></div>
        <div><b>{pct(accueilCoverage(s))}</b><span>{tr("de l'accueil couvert")}</span><em>{tr("le reste en intérim : ")}{formatMoney(interimDayCost(s))} {tr(" / jour d'ouverture")}</em></div>
        <div><b>{team.filter((e) => e.role === 'ouvreur').length}</b><span>{tr("ouvreurs")}</span><em>{tr("ils démontent et ouvrent les blocs (onglet Ouvertures)")}</em></div>
        <div><b>{team.filter((e) => e.role === 'entretien').length}</b><span>{tr("à l'entretien")}</span><em>{tr("lavage chaque matin, moins d'usure des prises")}</em></div>
      </div>
      {team.length === 0 ? (
        <p class="muted">{tr("Personne pour l'instant : l'accueil tourne en intérim. Va voir les CV dans l'onglet Recrutement.")}</p>
      ) : (
        <table class="ledger staff">
          <thead>
            <tr><th>{tr("Nom")}</th><td>{tr("Poste")}</td><td>{tr("Compétence")}</td><td>{tr("Salaire brut")}</td><td>{tr("Moral")}</td><td>{tr("Fatigue")}</td><td>{tr("Heures (sem.)")}</td><td>{tr("Démission")}</td><td /></tr>
          </thead>
          <tbody>
            {team.map((e) => {
              const job = jobOf(e);
              const wall = job && s.gym.walls.find((w) => w.id === job.wallId);
              return (
                <tr key={e.id}>
                  <th>
                    {e.name}
                    {e.role === 'ouvreur' && <span class="muted small"> · {e.speed} {tr(" blocs/j · ")}{tr(STAFF.styles[e.style])}{wall ? ` · ${L('sur', 'on')} ${wall.name}` : ''}</span>}
                  </th>
                  <td>{roleLabel(e)}</td>
                  <td><Bar value={e.skill} /></td>
                  <td class={e.salaryMonthCents < marketSalary(e.role) * 0.9 ? 'neg' : ''}>{formatMoney(e.salaryMonthCents)}</td>
                  <td><Bar value={e.morale} bad={e.morale < 0.5} /></td>
                  <td><Bar value={e.fatigue} bad={e.fatigue > 0.5} /></td>
                  <td>{e.role === 'ouvreur' ? `${Math.round(e.weekMinutes / 60)} h` : `${STAFF.hoursWeek} h`}</td>
                  <td class={resignChance(e) > 0.1 ? 'neg' : 'muted'}>{pct(resignChance(e))}{tr("/sem.")}</td>
                  <td class="row-actions">
                    {e.training ? (
                      <span class="muted small">📈 {L(`en formation (${Math.max(0, e.training.untilDay - s.time.day)} j)`, `training (${Math.max(0, e.training.untilDay - s.time.day)} d)`)}</span>
                    ) : (
                      canTrain(e) && (
                        <button
                          onClick={() => tools.run({ type: 'trainEmployee', employeeId: e.id })}
                          title={L(
                            `Formation de ${STAFF.training.days} jours : compétence +${Math.round(STAFF.training.skillGain * 100)}${e.role === 'ouvreur' ? `, +${STAFF.training.speedGain} blocs/j` : ''} (salaire +${Math.round(STAFF.training.salaryRaise * 100)} %)`,
                            `${STAFF.training.days}-day training: skill +${Math.round(STAFF.training.skillGain * 100)}${e.role === 'ouvreur' ? `, +${STAFF.training.speedGain} problems/day` : ''} (salary +${Math.round(STAFF.training.salaryRaise * 100)} %)`,
                          )}
                        >
                          📈 {L('Former', 'Train')} · {formatMoney(trainingCost(e))}
                        </button>
                      )
                    )}
                    <button onClick={() => confirm(`Licencier ${e.name} ? Indemnité : ${formatMoney(employerMonthCost(e) / 2)}`) && tools.run({ type: 'fire', employeeId: e.id })}>{tr("Licencier")}</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <p class="muted small">
        {tr("Au-delà de ")}{STAFF.hoursWeek} {tr(" h par semaine, les heures sup sont payées à ")}{Math.round(STAFF.overtimeRate * 100)} {tr(" % et fatiguent : le moral baisse et le risque de démission monte. Un salaire sous le marché pèse aussi sur le moral.")}</p>
    </section>
  );
}

function Hiring({ game, tools }: { game: Game; tools: ToolController }) {
  const s = game.state;
  const cs = s.staff.candidates;
  return (
    <section>
      <p class="muted">{tr("Nouveaux CV chaque lundi. Les meilleurs profils demandent souvent plus, mais il y a des surprises.")}</p>
      {cs.length === 0 && <p class="muted">{tr("Pas de candidature pour l'instant.")}</p>}
      <div class="cv-grid">
        {cs.map((c) => (
          <div key={c.id} class="cv">
            <b>{c.name}</b>
            <span>{roleLabel(c)}</span>
            <div class="row"><span class="muted">{c.role === 'ouvreur' ? 'Cotation' : c.role === 'accueil' ? 'Amabilité' : 'Soin'}</span><Bar value={c.skill} /></div>
            {c.role === 'ouvreur' && (
              <div class="row"><span class="muted">{tr("Vitesse")}</span><b>{c.speed} {tr(" blocs / jour")}</b></div>
            )}
            {c.role === 'ouvreur' && (
              <div class="row"><span class="muted">{tr("Style")}</span><b>{STAFF.styles[c.style]}</b></div>
            )}
            <div class="row">
              <span class="muted">{tr("Salaire")}</span>
              <b>{formatMoney(c.salaryMonthCents)} {tr(" brut")}</b>
            </div>
            <span class="muted small">{tr("soit ")}{formatMoney(employerMonthCost(c))} {tr(" / mois pour la salle")}</span>
            {c.role === 'ouvreur' && !isUnlocked(game.state, 'staff:ouvreur') ? (
              <button disabled title={lockReason('staff:ouvreur')}>🔒 {tr("Embaucher")}</button>
            ) : (
              <button class="primary" data-tuto="hire" onClick={() => tools.run({ type: 'hire', candidateId: c.id })}>{tr("Embaucher")}</button>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

const DEFAULT_BRIEF: Record<GradeColor, number> = { jaune: 0, vert: 0, bleu: 0, rouge: 0, noir: 0, violet: 0, blanc: 0 };

function Jobs({ game, tools }: { game: Game; tools: ToolController }) {
  const s = game.state;
  const ui = tools.ui.get();
  const setters = s.staff.employees.filter((e) => e.role === 'ouvreur');
  const busy = new Set(s.jobs.flatMap((j) => j.setterIds));
  const walls = s.gym.walls.filter((w) => !s.jobs.some((j) => j.wallId === w.id));
  const [wallId, setWallId] = useState<number | null>(ui.jobWallId ?? walls[0]?.id ?? null);
  const [brief, setBrief] = useState({ ...DEFAULT_BRIEF });
  const [style, setStyle] = useState<SetStyle>('varie');
  const [crew, setCrew] = useState<number[]>([]);
  const [strip, setStrip] = useState(true);
  const [rush, setRush] = useState(false);
  const colors = GRADE_COLORS.flatMap((c) => Array<GradeColor>(brief[c]).fill(c));
  const wall = s.gym.walls.find((w) => w.id === wallId);
  const holds = wall ? s.gym.holds.filter((h) => h.wallId === wall.id).length : 0;
  const est = wall ? jobEstimateDays(s, { stripLeftMin: strip ? holds * STAFF.setting.stripMinutesPerHold : 0, blocs: colors, setterIds: crew, rush }) : null;
  const launch = () => {
    if (wallId === null) return;
    if (tools.run({ type: 'startJob', wallId, colors, setterIds: crew, rush, style, strip })) {
      setCrew([]);
      tools.ui.set({ jobWallId: null });
    }
  };
  return (
    <div class="finance-grid">
      <section>
        <b>{tr("Ouvertures en cours")}</b>
        {s.jobs.length === 0 && <p class="muted">{tr("Aucune ouverture en cours.")}</p>}
        {s.jobs.map((j) => {
          const w = s.gym.walls.find((x) => x.id === j.wallId);
          const team = s.staff.employees.filter((e) => j.setterIds.includes(e.id));
          const d = jobEstimateDays(s, j);
          const st = shiftStatus(s.time.day, s.time.minute, j.rush);
          return (
            <div key={j.id} class="job">
              <div class="row">
                <b>🚧 {w?.name ?? 'Pan'}</b>
                <span class="muted small">{tr("depuis ")}{tr(dayName(j.createdDay)).toLowerCase()}</span>
              </div>
              <div class="muted small">
                {j.stripLeftMin > 0
                  ? L(`Démontage : encore ${Math.ceil(j.stripLeftMin / Math.max(1, team.length || 1))} min de travail`, `Stripping: ${Math.ceil(j.stripLeftMin / Math.max(1, team.length || 1))} min of work left`)
                  : L('Démontage terminé', 'Stripping done')} ·{' '}
                {j.done} {tr(" bloc")}{j.done > 1 ? 's' : ''} {tr(" ouvert")}{j.done > 1 ? 's' : ''}, {j.blocs.length} {tr(" à faire")}{j.blocs.length > 0 && (
                  <span> ({j.blocs.map((c, i) => <i key={i} class="dot" style={{ background: COLOR_INFO[c].hex }} />)})</span>
                )}
              </div>
              {team.length > 0 && (
                <div class={`small ${st.working ? 'pos' : 'muted'}`}>
                  {st.working
                    ? L(`🔨 Au travail jusqu'à ${formatClock(st.minute)}`, `🔨 Working until ${formatClock(st.minute)}`)
                    : L(`💤 Hors horaires : reprise ${st.day === s.time.day ? "aujourd'hui" : dayName(st.day).toLowerCase()} à ${formatClock(st.minute)}`, `💤 Off shift: back ${st.day === s.time.day ? 'today' : `on ${tr(dayName(st.day))}`} at ${formatClock(st.minute)}`)}
                  <span class="muted"> {tr(" (les ouvreurs travaillent du lundi au vendredi de ")}{formatClock(STAFF.setterShift.start)} {L('à', 'to')} {formatClock(STAFF.setterShift.end)}{tr(", avant l'ouverture ; rush : jusqu'à ")}{formatClock(STAFF.setterShift.rushEnd)} {tr(" et le samedi)")}</span>
                </div>
              )}
              <div class="muted small">
                {team.length
                  ? `${L('Équipe :', 'Team:')} ${team.map((e) => e.name).join(', ')}`
                  : j.blocs.length
                    ? L('⚠ Aucun ouvreur : l’ouverture est à l’arrêt', '⚠ No setter: the job is on hold')
                    : L('Le gérant démonte lui-même (8 h → 20 h)', 'The manager strips it alone (8:00 → 20:00)')}
                {d !== null && L(` · reste ~${d < 1 ? 'moins d’1' : Math.ceil(d)} jour${d > 1 ? 's' : ''} ouvré${d > 1 ? 's' : ''}`, ` · ~${d < 1 ? 'less than 1' : Math.ceil(d)} working day${d > 1 ? 's' : ''} left`)}
              </div>
              <div class="row">
                <label class="row check">
                  <input type="checkbox" checked={j.rush} onChange={() => tools.run({ type: 'updateJob', id: j.id, rush: !j.rush })} /> {tr(" Rush (heures sup, samedi)")}</label>
                <button class="danger" onClick={() => tools.run({ type: 'cancelJob', id: j.id })}>{tr("Annuler")}</button>
              </div>
            </div>
          );
        })}
      </section>
      <section>
        <b>{tr("Nouvelle ouverture")}</b>
        {walls.length === 0 ? (
          <p class="muted">{tr("Tous les pans ont déjà une ouverture en cours.")}</p>
        ) : (
          <>
            <label class="row">
              {tr("Pan")}<select value={wallId ?? ''} onChange={(e) => setWallId(Number((e.target as HTMLSelectElement).value))}>
                {walls.map((w) => (
                  <option key={w.id} value={w.id}>{w.name}{w.closed ? ' (fermé)' : ''}</option>
                ))}
              </select>
            </label>
            <label class="row check">
              <input type="checkbox" checked={strip} onChange={() => setStrip(!strip)} /> {tr(" Démonter d'abord (")}{holds} {tr(" prises, ~")}{Math.round((holds * STAFF.setting.stripMinutesPerHold) / 60 * 10) / 10} {tr(" h à une personne)")}</label>
            <div class="brief">
              {GRADE_COLORS.map((c) => (
                <span key={c} class="stepper" title={tr(COLOR_INFO[c].label)}>
                  <i class="dot" style={{ background: COLOR_INFO[c].hex }} />
                  <button onClick={() => setBrief({ ...brief, [c]: Math.max(0, brief[c] - 1) })}>−</button>
                  <input
                    type="number"
                    min={0}
                    max={15}
                    value={brief[c]}
                    onFocus={(e) => (e.target as HTMLInputElement).select()}
                    onInput={(e) => setBrief({ ...brief, [c]: Math.max(0, Math.min(15, Math.round(Number((e.target as HTMLInputElement).value) || 0))) })}
                  />
                  <button onClick={() => setBrief({ ...brief, [c]: Math.min(15, brief[c] + 1) })}>+</button>
                </span>
              ))}
            </div>
            <label class="row">
              {tr("Style")}<select value={style} onChange={(e) => setStyle((e.target as HTMLSelectElement).value as SetStyle)}>
                {SET_STYLES.map((st) => <option key={st} value={st}>{STAFF.styles[st]}</option>)}
              </select>
            </label>
            <div class="crew">
              {setters.length === 0 && <span class="muted small">{tr("Aucun ouvreur : embauche-en un pour ouvrir des blocs (le démontage seul reste possible).")}</span>}
              {setters.map((e) => (
                <label key={e.id} class={`row check ${busy.has(e.id) ? 'muted' : ''}`}>
                  <input
                    type="checkbox"
                    disabled={busy.has(e.id)}
                    checked={crew.includes(e.id)}
                    onChange={() => setCrew(crew.includes(e.id) ? crew.filter((x) => x !== e.id) : [...crew, e.id])}
                  />
                  {e.name} · {e.speed} {tr(" blocs/j · cotation ")}{pct(e.skill)}{busy.has(e.id) ? ' (occupé)' : ''}
                </label>
              ))}
            </div>
            <label class="row check">
              <input type="checkbox" checked={rush} onChange={() => setRush(!rush)} /> {tr(" Rush : jusqu'à 19 h et le samedi (heures sup)")}</label>
            <p class="muted small">
              {colors.length} {tr(" blocs · ")}{est === null
                ? L('il faut un ouvreur pour ouvrir des blocs', 'you need a setter to set problems')
                : L(`~${Math.max(1, Math.ceil(est))} jour${est > 1 ? 's' : ''} ouvré${est > 1 ? 's' : ''}`, `~${Math.max(1, Math.ceil(est))} working day${est > 1 ? 's' : ''}`)} {tr(" · le pan est fermé au public pendant l’ouverture et rouvre tout seul à la fin.")}</p>
            {wall && colors.length > wallBlocCapacity(wall.width) && (
              <p class="error small">{tr("⚠ Ce pan de ")}{wall.width} {tr(" m tient environ ")}{wallBlocCapacity(wall.width)} {tr(" blocs : au-delà, le reste du brief sera abandonné.")}</p>
            )}
            <button class="primary" disabled={wallId === null} onClick={launch}>{tr("Lancer l’ouverture")}</button>
          </>
        )}
      </section>
    </div>
  );
}

function Washing({ game, tools }: { game: Game; tools: ToolController }) {
  const s = game.state;
  const dirty = stockCount(s.gym.dirtyStock);
  const w = s.gym.washing;
  const top = Object.entries(s.gym.dirtyStock)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8);
  return (
    <section>
      <div class="kpis">
        <div><b>{dirty}</b><span>{tr("prises à laver")}</span><em>{tr("elles ne servent plus tant qu'elles sont sales")}</em></div>
        <div><b>{w ? stockCount(w.stock) : 0}</b><span>{tr("au lavage")}</span><em>{w
            ? L(`propres ${w.readyDay <= s.time.day ? 'ce' : 'demain'} matin à ${formatClock(UPKEEP.washing.readyMinute)}`, `clean ${w.readyDay <= s.time.day ? 'this' : 'tomorrow'} morning at ${formatClock(UPKEEP.washing.readyMinute)}`)
            : L('aucun lavage en cours', 'nothing being washed')}</em></div>
        <div><b>{formatMoney(dirty * UPKEEP.washing.costPerHoldCents)}</b><span>{tr("coût du lavage")}</span><em>{tr("eau, savon, temps")}</em></div>
        <div><b>{s.staff.employees.some((e) => e.role === 'entretien') ? 'oui' : 'non'}</b><span>{tr("agent d'entretien")}</span><em>{tr("lave tout seul chaque matin ; les ouvreurs libres lavent aussi")}</em></div>
      </div>
      {top.length > 0 && (
        <ul class="dirty">
          {top.map(([k, q]) => {
            const [model, color] = k.split(':') as [string, GradeColor];
            return (
              <li key={k}>
                <i class="dot" style={{ background: COLOR_INFO[color].hex }} /> {q} × {holdModel(model).name}
              </li>
            );
          })}
        </ul>
      )}
      <button class="primary" disabled={!dirty} onClick={() => tools.run({ type: 'washHolds' })}>
        {tr("Laver ")}{dirty} {tr(" prises (")}{formatMoney(dirty * UPKEEP.washing.costPerHoldCents)})
      </button>
    </section>
  );
}

/** Messagerie du gérant. */
export function InboxModal({ game, tools }: { game: Game; tools: ToolController }) {
  useModal();
  const box = game.state.inbox;
  // Les messages sont lus en ouvrant la fenêtre ; on garde la surbrillance des nouveaux pendant qu'elle est ouverte.
  const [seen] = useState(box.lastRead);
  useEffect(() => {
    box.lastRead = box.items[0]?.id ?? box.lastRead;
  }, [box]);
  const close = () => tools.ui.set({ inboxOpen: false });
  return (
    <div class="modal-backdrop" onClick={(e) => e.target === e.currentTarget && close()}>
      <div class="modal report">
        <header>
          <h3>{tr("🔔 Messages")}</h3>
          <span class="muted">{box.items.filter((m) => m.id > seen).length} {tr(" nouveaux")}</span>
          <button class="icon" title={tr("Fermer (Échap)")} onClick={close}>✕</button>
        </header>
        <ActiveEffects game={game} />
        {box.items.length === 0 && <p class="muted">{tr("Aucun message.")}</p>}
        <ul class="inbox">
          {box.items.map((m) => (
            <li key={m.id} class={`${m.level} ${m.id > seen ? 'unread' : ''} ${m.choices && !m.answered ? 'ask' : ''}`}>
              <span class="muted small">{tr(dayName(m.day))} {m.day + 1} · {formatClock(m.minute)}</span>
              {m.choices ? <Question m={m} tools={tools} /> : <span>{tr(m.text)}</span>}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
