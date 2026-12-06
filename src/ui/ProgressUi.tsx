import { L, tr } from './i18n';
import { useState } from 'preact/hooks';
import { CAREER, careerMetrics, goalsStatus, isUnlocked, TIERS, unlockTier, type PackType } from '../sim/career';
import type { Game } from '../sim/game';
import { countryCode, managerXpFor, PACK_TYPES, proBonusValue, proDef, PRO_DEFS, PROS, proSlots, RARITIES, type Opening, type ProDef } from '../sim/pros';
import { formatMoney } from './format';
import { canPrestige, emptyPrestige, nextPrestige, nodeCost, nodeLocked, PRESTIGE, PRESTIGE_NODES, prestigeMaxed, prestigePointsFor, type PrestigeNode } from '../sim/prestige';
import { sound } from '../audio';
import { useModal } from './StatsUi';
import { useStore } from './store';
import type { ToolController } from './tools';

export type ProgressTab = 'carriere' | 'pros' | 'packs' | 'prestige';
const TABS: [ProgressTab, string][] = [
  ['carriere', '🎯 Carrière'],
  ['pros', '⭐ Pros'],
  ['packs', '🎴 Packs'],
  ['prestige', '🏆 Prestige'],
];
const pct = (x: number) => `${Math.round(x * 100)} %`;

/** Progression (phase 9) : paliers et déblocages, collection de pros, packs. */
export function ProgressModal({ game, tools }: { game: Game; tools: ToolController }) {
  useModal();
  const ui = useStore(tools.ui);
  const tab = ui.progressOpen || 'carriere';
  const close = () => tools.ui.set({ progressOpen: null, message: null });
  const packs = game.state.pros.packs.standard + game.state.pros.packs.premium;
  const [opening, setOpening] = useState<Opening | null>(null);
  return (
    <div class="modal-backdrop" onClick={(e) => e.target === e.currentTarget && close()}>
      <div class="modal finance-modal agenda progress">
        <header>
          <h3>{tr("🏆 Progression")}</h3>
          <nav class="tabs">
            {TABS.map(([id, label]) => (
              <button key={id} class={tab === id ? 'active' : ''} onClick={() => tools.ui.set({ progressOpen: id, message: null })}>
                {tr(label)}
                {id === 'packs' && packs > 0 && <i class="badge">{packs}</i>}
              </button>
            ))}
          </nav>
          <button class="icon" title={tr("Fermer (Échap)")} onClick={close}>✕</button>
        </header>
        {ui.message && <p class="error-box">⚠ {ui.message}</p>}
        {tab === 'carriere' && <CareerTab game={game} />}
        {tab === 'pros' && <ProsTab game={game} tools={tools} />}
        {tab === 'prestige' && <PrestigeTab game={game} tools={tools} />}
        {tab === 'packs' && (
          <PacksTab
            game={game}
            tools={tools}
            onOpen={(p) => {
              if (tools.run({ type: 'openProPack', pack: p })) setOpening(game.state.pros.lastOpening);
            }}
          />
        )}
        {opening && <PackOpening opening={opening} onClose={() => setOpening(null)} />}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Carrière et déblocages

function CareerTab({ game }: { game: Game }) {
  const s = game.state;
  const c = s.career;
  const m = careerMetrics(s);
  if (c.mode === 'libre')
    return (
      <section>
        <p class="card">🆓 <b>{tr("Mode libre")}</b> {tr(" : tout est débloqué dès le départ, sans objectifs. Les pros et les packs fonctionnent comme en carrière.")}</p>
      </section>
    );
  return (
    <section>
      <p class="muted">
        {c.tier < TIERS.length
          ? L(`Palier ${c.tier + 1} sur ${TIERS.length} en cours.`, `Tier ${c.tier + 1} of ${TIERS.length} in progress.`)
          : L('Tous les paliers sont atteints : la salle continue à grandir sans fin.', 'All tiers reached: the gym keeps growing forever.')} {tr(" Chaque palier atteint débloque de nouvelles possibilités et rapporte des packs de pros.")}</p>
      <ol class="tiers">
        {TIERS.map((t, i) => {
          const done = i < c.tier;
          const current = i === c.tier;
          return (
            <li key={t.name} class={`card ${done ? 'done' : current ? 'highlight' : 'muted'}`}>
              <b>
                {t.icon} {tr(" Palier ")}{i + 1} : {t.name} {done && <span class="pos">{tr("✔ atteint le jour ")}{(c.tierDays[i] ?? 0) + 1}</span>}
              </b>
              <ul class="plain">
                {goalsStatus(s, t).map((g) => (
                  <li key={g.label} class={g.done ? 'pos' : ''}>
                    {g.done ? '✅' : '⬜'} {tr(g.label)}{' '}
                    {!g.done && current && (
                      <span class="muted small">
                        ({g.label.includes('€') ? formatMoney(g.value) : g.label.includes('★') ? g.value.toFixed(2) : Math.floor(g.value)} / {g.label.includes('€') ? formatMoney(g.target) : g.target})
                      </span>
                    )}
                  </li>
                ))}
              </ul>
              <span class="small">
                🎁{' '}
                {[
                  t.reward.unlocks.map((u) => CAREER.features[u as keyof typeof CAREER.features]).join(', '),
                  Object.entries(t.reward.packs).map(([k, n]) => `${n} pack${(n ?? 0) > 1 ? 's' : ''} ${k}`).join(', '),
                  t.reward.moneyCents ? `prime ${formatMoney(t.reward.moneyCents)}` : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </li>
          );
        })}
      </ol>
      <h4>{tr("Arbre des déblocages")}</h4>
      <div class="unlocks">
        {Object.entries(CAREER.features).map(([f, label]) => (
          <span key={f} class={`chip ${isUnlocked(s, f) ? 'on' : ''}`} title={`Palier ${unlockTier(f) + 1}`}>
            {isUnlocked(s, f) ? '🔓' : '🔒'} {label} <i>P{unlockTier(f) + 1}</i>
          </span>
        ))}
      </div>
      <p class="muted small">{tr("Visiteurs accueillis depuis le début : ")}{m.visitors} {tr(" · compétitions organisées : ")}{m.competitions}</p>
    </section>
  );
}

// ---------------------------------------------------------------- Pros

function bonusText(def: ProDef, level: number): string {
  const b = PROS.bonuses[def.bonus];
  const v = proBonusValue(def, level);
  return `${b.icon} ${tr(b.label)} ${def.bonus === 'mood' ? `+${Math.round(v * 100)} pts` : `+${pct(v)}`}`;
}

export function ProCard({ def, level, active, onToggle, flip }: { def: ProDef; level: number; active?: boolean; onToggle?: () => void; flip?: boolean }) {
  const r = PROS.rarities[def.rarity];
  return (
    <article class={`pro-card ${def.rarity} ${active ? 'active' : ''} ${flip ? 'flip-in' : ''}`} style={{ '--rarity': r.color } as Record<string, string>}>
      <span class="rarity">{tr(r.label)}</span>
      <span class="flag">{countryCode(def.flag) ? <i class="country">{countryCode(def.flag)}</i> : '📍'}</span>
      <b>{def.name}</b>
      <span class="grade">{def.grade}</span>
      <span class="small">{bonusText(def, level)}</span>
      <span class="level">{'★'.repeat(level)}<i>{'★'.repeat(PROS.maxLevel - level)}</i></span>
      {onToggle && <button class={active ? 'primary' : ''} onClick={onToggle}>{active ? L('Dans la salle', 'In the gym') : L('Faire venir', 'Bring in')}</button>}
    </article>
  );
}

function ProsTab({ game, tools }: { game: Game; tools: ToolController }) {
  const s = game.state;
  const p = s.pros;
  const slots = proSlots(s);
  const owned = [...p.owned].sort((a, b) => RARITIES.indexOf(proDef(b.id)!.rarity) - RARITIES.indexOf(proDef(a.id)!.rarity) || b.level - a.level);
  return (
    <section>
      <p class="muted">
        {tr("Les pros « dans la salle » donnent leur bonus et viennent grimper chaque fin d'après-midi (leur nom s'affiche au-dessus d'eux). Places : ")}<b>{p.active.length} / {slots}</b>
        {s.career.mode === 'carriere' && ' (une place de plus à chaque palier)'}{tr(". Collection : ")}{p.owned.length} / {PRO_DEFS.length} {tr(" pros.")}</p>
      {owned.length === 0 && <p class="card">{tr("Aucun pro pour l'instant : ouvre un pack (onglet 🎴 Packs).")}</p>}
      <div class="pro-grid">
        {owned.map((o) => {
          const def = proDef(o.id)!;
          const active = p.active.includes(o.id);
          return <ProCard key={o.id} def={def} level={o.level} active={active} onToggle={() => tools.run({ type: 'setProActive', id: o.id, active: !active })} />;
        })}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- Packs

function PacksTab({ game, tools, onOpen }: { game: Game; tools: ToolController; onOpen: (p: PackType) => void }) {
  const s = game.state;
  const p = s.pros;
  const next = managerXpFor(p.managerLevel + 1);
  const prev = managerXpFor(p.managerLevel);
  return (
    <section>
      <div class="card">
        <b>{tr("⭐ Niveau de gérant ")}{p.managerLevel}</b>
        <span class="xp"><i style={{ width: `${Math.round(Math.min(1, (p.xpCents - prev) / Math.max(1, next - prev)) * 100)}%` }} /></span>
        <span class="muted small">
          {formatMoney(p.xpCents)} {tr(" de recettes cumulées · niveau suivant à ")}{formatMoney(next)} {tr(" : un pack standard (premium tous les ")}{PROS.manager.premiumEvery} {tr(" niveaux)")}</span>
      </div>
      <div class="pack-grid">
        {PACK_TYPES.map((t) => {
          const d = PROS.packs[t];
          return (
            <article key={t} class={`pack ${t}`}>
              <span class="pack-icon">{d.icon}</span>
              <b>{tr(d.label)}</b>
              <span class="small">{d.cards} {tr(" cartes")}</span>
              <ul class="plain small odds">
                {RARITIES.map((r) => (
                  <li key={r} style={{ color: PROS.rarities[r].color }}>{tr(PROS.rarities[r].label)} : {pct(d.odds[r])}</li>
                ))}
              </ul>
              <b>{p.packs[t]} {tr(" à ouvrir")}</b>
              <button class="primary" disabled={p.packs[t] <= 0} onClick={() => onOpen(t)}>{tr("Ouvrir")}</button>
              <button disabled={d.priceCents > s.gym.money} onClick={() => tools.run({ type: 'buyProPack', pack: t })}>{tr("Acheter (")}{formatMoney(d.priceCents)})</button>
            </article>
          );
        })}
      </div>
      <p class="muted small">{tr("Un doublon fait monter le pro d'un niveau (bonus +")}{pct(PROS.levelStep)} {tr(" par niveau, jusqu'à ")}{PROS.maxLevel} {tr(" ★). Les packs s'achètent avec l'argent du jeu.")}</p>
    </section>
  );
}

/** Ouverture d'un pack : les cartes se retournent une à une, effet selon la rareté. */
function PackOpening({ opening, onClose }: { opening: Opening; onClose: () => void }) {
  const [shown, setShown] = useState(0);
  const all = shown >= opening.cards.length;
  return (
    <div
      class="pack-opening"
      onClick={() => {
        if (all) return onClose();
        sound.card(RARITIES.indexOf(proDef(opening.cards[shown]!.id)!.rarity));
        setShown(shown + 1);
      }}
    >
      <h3>{PROS.packs[opening.pack].icon} {PROS.packs[opening.pack].label}</h3>
      <div class="cards">
        {opening.cards.map((c, i) => {
          const def = proDef(c.id)!;
          return i < shown ? (
            <div key={i} class={`reveal ${def.rarity}`}>
              <ProCard def={def} level={c.level} flip />
              <span class="tag">{c.isNew ? 'Nouveau !' : `Doublon : niveau ${c.level}`}</span>
            </div>
          ) : (
            <div key={i} class="card-back">?</div>
          );
        })}
      </div>
      <div class="row">
        {!all && <button onClick={(e) => { e.stopPropagation(); setShown(opening.cards.length); }}>{tr("Tout révéler")}</button>}
        <span class="muted">{all ? L('Clique pour fermer', 'Click to close') : L('Clique pour retourner la carte suivante', 'Click to flip the next card')}</span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Prestige (12.18)

function effectText(n: PrestigeNode, level: number): string {
  const v = n.perLevel * Math.max(1, level);
  const nb = (x: number) => (Math.round(x * 10) / 10).toLocaleString('fr-FR');
  switch (n.unit) {
    case 'pct':
      return `+${Math.round(v * 100)} %`;
    case 'pctLess':
      return `−${Math.round(v * 100)} %`;
    case 'pts':
      return L(`humeur +${Math.round(v * 100)}`, `mood +${Math.round(v * 100)}`);
    case 'stars':
      return L(`+${nb(v)} ★ au départ`, `+${nb(v)} ★ at start`);
    case 'secondsLess':
      return `−${nb(v)} s`;
    case 'blocs':
      return L(`+${nb(v)} bloc/j`, `+${nb(v)} problem/day`);
    case 'packs':
      return L(`+${nb(v)} pack`, `+${nb(v)} pack`);
  }
}

function PrestigeTab({ game, tools }: { game: Game; tools: ToolController }) {
  const s = game.state;
  const p = s.prestige ?? emptyPrestige();
  const ready = canPrestige(s);
  const gain = prestigePointsFor(s);
  const doPrestige = () => {
    if (!tools.newGameHandler) return;
    const ok = confirm(
      L(
        `Prestige : ta salle repart de zéro (argent, murs, clients), tu gardes tes compétences et gagnes ${gain} points. Continuer ?`,
        `Prestige: your gym restarts from scratch (money, walls, customers); you keep your skills and earn ${gain} points. Continue?`,
      ),
    );
    if (ok) tools.newGameHandler({ difficulty: s.finance.difficulty, mode: 'carriere', gymName: s.gym.name, pseudo: s.player?.pseudo, prestige: nextPrestige(s) });
  };
  return (
    <section class="prestige">
      <div class="prestige-head">
        <div>
          <b>🏆 {L('Prestige', 'Prestige')} {p.level}</b>
          <span class="muted"> · {p.points} {L('point(s) à dépenser', 'point(s) to spend')}</span>
        </div>
        {prestigeMaxed(p) && <span class="pos">✨ {L('Arbre au maximum', 'Tree maxed out')}</span>}
      </div>
      {s.career?.mode !== 'carriere' ? (
        <p class="card muted">{L('Le prestige se joue en mode carrière.', 'Prestige is played in career mode.')}</p>
      ) : ready ? (
        <div class="card prestige-ready">
          <span>{L(`Carrière finie ! Recommence une salle avec tes bonus : +${gain} points.`, `Career done! Start a new gym with your bonuses: +${gain} points.`)}</span>
          <button class="primary" onClick={doPrestige}>🏆 {L('Faire un prestige', 'Prestige now')}</button>
        </div>
      ) : (
        <p class="card muted">
          {L(`Termine les ${TIERS.length} paliers de la carrière pour faire un prestige (palier ${s.career.tier} / ${TIERS.length}).`, `Finish the ${TIERS.length} career tiers to prestige (tier ${s.career.tier} / ${TIERS.length}).`)}
        </p>
      )}
      <div class="prestige-tree">
        {PRESTIGE.branches.map((b) => (
          <div key={b.id} class="branch">
            <h4>{b.icon} {tr(b.label)}</h4>
            {PRESTIGE_NODES.filter((n) => n.branch === b.id).map((n) => {
              const lvl = p.tree[n.id] ?? 0;
              const cost = nodeCost(p, n);
              const locked = nodeLocked(p, n);
              return (
                <div key={n.id} class={`node ${lvl ? 'has' : ''} ${locked ? 'locked' : ''}`} title={n.start ? L('S’applique à la prochaine salle', 'Applies to the next gym') : undefined}>
                  <span class="ico">{locked ? '🔒' : n.icon}</span>
                  <span class="name">
                    <b>{tr(n.label)}</b>
                    <em>{lvl ? effectText(n, lvl) : effectText(n, 1)} {lvl ? '' : L('(niv. 1)', '(lvl 1)')}{n.start ? ' ⏭' : ''}</em>
                  </span>
                  <span class="lvl">{lvl}/{n.max}</span>
                  {cost !== null && (
                    <button disabled={locked || p.points < cost} onClick={() => tools.run({ type: 'buyPrestige', node: n.id })}>
                      +{cost}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </section>
  );
}
