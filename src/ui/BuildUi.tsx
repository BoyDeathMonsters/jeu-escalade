import { L, tr } from './i18n';
import {
  ALLOWED_ANGLES,
  ANGLE_LABELS,
  CONSTRUCTION,
  computeNav,
  describeProfile,
  gymStatus,
  profileMetrics,
  refundOf,
  wallCosts,
  wallIssues,
  wallSurfaceM2,
  DECOR_DEFS,
  ZONE_TYPES,
  type ZoneType, zoneDef,
} from '../sim/building';
import type { Game } from '../sim/game';
import { expectedVisitorsPerDay, openBlocs, REFERENCE_BLOCS } from '../sim/clients';
import { COLOR_INFO, gradeLabel } from '../sim/grades';
import { stockTotal } from '../sim/holds';
import { checkBloc, estimatedColorOf, gradeColorOf } from '../sim/setting';
import { Shop } from './Shop';
import { StatsModal, useModal } from './StatsUi';
import { FinanceModal } from './FinanceUi';
import { InboxModal, StaffModal } from './StaffUi';
import { AdviceModal, urgentAdvice } from './AdviceUi';
import { zoneEffect } from './effects';
import { ANNEXES, ANNEX_IDS, isAnnex } from '../sim/annexes';
import { availableExtensions } from '../sim/extension';
import { ExtensionModal } from './ExtensionUi';
import { pendingQuestions, unreadCount } from '../sim/inbox';
import { AgendaModal } from './AgendaUi';
import { ProgressModal } from './ProgressUi';
import { Tutorial } from './Tutorial';
import { settings } from './settings';
import { LANGS, t } from './i18n';
import { sound } from '../audio';
import { isUnlocked, lockReason } from '../sim/career';
import { blocAgeDays, meanAgeDays, wallWear } from '../sim/upkeep';
import { jobEstimateDays } from '../sim/staff';
import { carnetVisitsPerDay, demandFactor, memberVisitsPerDay } from '../sim/economy';
import { WallEditor } from './WallEditor';
import { formatMoney } from './format';
import { useStore } from './store';
import { WALL_PRESETS, type ToolController, type ToolKind } from './tools';
import { useEffect, useRef, useState } from 'preact/hooks';

const fmtM = (x: number) => `${(Math.round(x * 100) / 100).toLocaleString('fr-FR')} m`;
const BASE_ICONS: Record<string, string> = { accueil: '🛎️', vestiaire: '🚿', repos: '🛋️', escalier: '🪜' };
const zoneIcon = (t: ZoneType) => BASE_ICONS[t] ?? ANNEXES[t]?.icon ?? '▫️';

export function BuildUi({ game, tools }: { game: Game; tools: ToolController }) {
  const ui = useStore(tools.ui);
  return (
    <>
      <Toolbar game={game} tools={tools} />
      <aside class="side-panel">
        {ui.tool === 'wall' && <WallPanel game={game} tools={tools} />}
        {ui.tool === 'zone' && <ZonePanel tools={tools} />}
        {ui.tool === 'decor' && (
          <section class="panel">
            <h3>{tr("🧹 Brosses à long manche")}</h3>
            <p class="muted">
              {tr("Un râtelier de 3 brosses, accroché au mur de la salle le plus proche du pointeur. Pratique pour brosser les prises hautes : purement décoratif pour l'instant.")}</p>
          </section>
        )}
        {ui.tool === 'demolish' && (
          <section class="panel">
            <h3>{tr("🔨 Démolir")}</h3>
            <p class="muted">{tr("Clique sur un pan, une zone ou un décor. ")}{Math.round(CONSTRUCTION.demolitionRefund * 100)} {tr(" % du prix est remboursé.")}</p>
          </section>
        )}
        {ui.tool === 'select' && ui.selection && <SelectionPanel game={game} tools={tools} />}
        {ui.hover && ui.tool !== 'select' && (
          <section class="panel hover">
            <div>{tr(ui.hover.label)}</div>
            {ui.hover.effect && <div class="hover-effect">✨ {ui.hover.effect}</div>}
            {ui.hover.errors.map((e) => (
              <div class="error" key={e}>⚠ {tr(e)}</div>
            ))}
          </section>
        )}
        {ui.message && <section class="panel error-box">⚠ {tr(ui.message)}</section>}
      </aside>
      {ui.editor && <WallEditor game={game} tools={tools} />}
      {ui.shopOpen && <Shop game={game} tools={tools} />}
      {ui.statsOpen && <StatsModal game={game} tools={tools} />}
      {ui.financeOpen && <FinanceModal game={game} tools={tools} />}
      {ui.staffOpen && <StaffModal game={game} tools={tools} />}
      {ui.inboxOpen && <InboxModal game={game} tools={tools} />}
      {ui.adviceOpen && <AdviceModal game={game} tools={tools} />}
      {ui.agendaOpen && <AgendaModal game={game} tools={tools} />}
      {ui.settingsOpen && <SettingsModal game={game} tools={tools} />}
      <Tutorial game={game} tools={tools} />
      <LevelSwitch game={game} tools={tools} />
      {ui.progressOpen && <ProgressModal game={game} tools={tools} />}
      {ui.extensionOpen && <ExtensionModal game={game} tools={tools} />}
    </>
  );
}

interface MenuEntry {
  /** Titre de section dans le menu (pas un outil). */
  section?: string;
  tool: ToolKind;
  zone?: ZoneType;
  icon: string;
  label: string;
  key?: string;
}

const BUILD_MENU: MenuEntry[] = [
  { tool: 'wall', icon: '🧗', label: 'Pan de bloc', key: 'M' },
  ...ZONE_TYPES.map((z): MenuEntry => ({ tool: 'zone', zone: z, icon: zoneIcon(z), label: tr(zoneDef(z).label) })),
  { tool: 'zone', zone: 'escalier', icon: '🪜', label: 'Escalier' },
  { tool: 'decor', icon: '🧹', label: 'Brosses', key: 'B' },
  { tool: 'demolish', icon: '🔨', label: 'Démolir', key: 'X' },
  { section: 'Annexes', tool: 'select', icon: '', label: 'Annexes' },
  ...ANNEX_IDS.map((id): MenuEntry => ({ tool: 'zone', zone: id, icon: ANNEXES[id]!.icon, label: tr(ANNEXES[id]!.label) })),
];

/**
 * Petit dock en bas à droite : statistiques, boutique de prises et menu « Construire » déroulant.
 * Sans outil actif, on est en sélection ; l'outil en cours s'annule avec ✕ ou Échap.
 */
function Toolbar({ game, tools }: { game: Game; tools: ToolController }) {
  const ui = useStore(tools.ui);
  const unread = unreadCount(game.state.inbox);
  const questions = pendingQuestions(game.state.inbox).length;
  const packs = game.state.pros.packs.standard + game.state.pros.packs.premium;
  const advice = urgentAdvice(game);
  const locked = (m: MenuEntry) => (m.zone && isAnnex(m.zone) && !isUnlocked(game.state, `annex:${m.zone}`) ? lockReason(`annex:${m.zone}`) : null);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [open]);
  const current = BUILD_MENU.find((m) => !m.section && m.tool === ui.tool && (!m.zone || m.zone === ui.zoneType));
  const choose = (m: MenuEntry) => {
    tools.setTool(m.tool, m.zone);
    setOpen(false);
  };
  return (
    <nav class="dock" aria-label={tr("Outils")} ref={ref}>
      {open && (
        <ul class="dock-menu" role="menu">
          {BUILD_MENU.filter((m) => m.zone !== 'escalier' || (game.state.building.floors?.length ?? 0) > 0).map((m) =>
            m.section ? (
              <li key={tr(m.label)} class="menu-section">{tr(m.section)}</li>
            ) : (
            <li key={tr(m.label)}>
              <button role="menuitem" data-tuto={`menu-${m.zone ?? m.tool}`} class={current === m ? 'active' : ''} disabled={!!locked(m)} title={locked(m) ?? undefined} onClick={() => choose(m)}>
                <span class="ico">{locked(m) ? '🔒' : m.icon}</span>
                {tr(m.label)}
                {m.key && <kbd>{m.key}</kbd>}
              </button>
            </li>
            ),
          )}
        </ul>
      )}
      <button class="dock-btn" title={t('dock.messages')} onClick={() => tools.ui.set({ inboxOpen: true })}>
        🔔{unread > 0 && <i class="badge">{unread > 9 ? '9+' : unread}</i>}
      </button>
      <button class="dock-btn" title={t('dock.progress')} onClick={() => tools.ui.set({ progressOpen: packs > 0 ? 'packs' : 'carriere' })}>
        ⭐{packs > 0 && <i class="badge">{packs}</i>}
      </button>
      <button class="dock-btn" data-tuto="advice" title={L('Conseils : ce qui améliorerait ta salle', 'Tips: what would improve your gym')} onClick={() => tools.ui.set({ adviceOpen: true })}>
        💡
        {advice > 0 && <i class="badge">{advice}</i>}
      </button>
      <button class="dock-btn" title={t('dock.settings')} onClick={() => tools.ui.set({ settingsOpen: true })}>⚙️</button>
      <button class="dock-btn" title={t('dock.agenda')} onClick={() => tools.ui.set({ agendaOpen: 'competitions' })}>
        📅{questions > 0 && <i class="badge">{questions}</i>}
      </button>
      <button class="dock-btn" data-tuto="staff" title={t('dock.staff')} onClick={() => tools.ui.set({ staffOpen: 'equipe' })}>👷</button>
      <button class="dock-btn" title={t('dock.finance')} onClick={() => tools.ui.set({ financeOpen: true })}>💶</button>
      <button class="dock-btn" title={t('dock.stats')} onClick={() => tools.ui.set({ statsOpen: true })}>📊</button>
      <button class="dock-btn" title={t('dock.shop')} onClick={() => tools.setShop(true)}>🛒</button>
      {current ? (
        <button class="dock-btn main active" title={`${current.label} : cliquer pour arrêter (Échap)`} onClick={() => tools.setTool('select')}>
          {current.icon}
          <i class="close">✕</i>
        </button>
      ) : (
        <button class={`dock-btn main ${open ? 'open' : ''}`} data-tuto="build" title={t('dock.build')} aria-expanded={open} onClick={() => setOpen(!open)}>
          🏗️
        </button>
      )}
    </nav>
  );
}

function WallPanel({ game, tools }: { game: Game; tools: ToolController }) {
  const { wall } = useStore(tools.ui);
  const metrics = profileMetrics(wall.segments);
  const cost = wallCosts(wall);
  const total = cost.wall + (wall.mats ? cost.mats : 0);
  const tooHigh = metrics.height > CONSTRUCTION.maxBoulderHeightM + 1e-6;
  const setSeg = (i: number, patch: Partial<{ length: number; angle: number }>) =>
    tools.updateWall({ presetId: 'custom', segments: wall.segments.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const [custom, setCustom] = useState(false);

  return (
    <section class="panel">
      <h3>{tr("🧗 Nouveau pan")}</h3>
      <div class="presets">
        {WALL_PRESETS.map((p) => (
          <button key={p.id} class={wall.presetId === p.id ? 'active' : ''} onClick={() => tools.applyPreset(p.id)}>
            {tr(p.label)}
          </button>
        ))}
      </div>

      <label class="row">
        {tr("Largeur")}<span class="stepper">
          <button onClick={() => tools.updateWall({ width: Math.max(CONSTRUCTION.minWallWidthM, wall.width - 0.5) })}>−</button>
          <b>{fmtM(wall.width)}</b>
          <button onClick={() => tools.updateWall({ width: Math.min(CONSTRUCTION.maxWallWidthM, wall.width + 0.5) })}>+</button>
        </span>
      </label>

      <button class="link" onClick={() => setCustom(!custom)}>{custom ? '▾' : '▸'} {L('Profil sur mesure', 'Custom profile')}</button>
      {(custom || wall.presetId === 'custom') && (
      <div class="segments">
        <div class="muted small">{tr("Profil, de bas en haut")}</div>
        {wall.segments.map((s, i) => (
          <div class="segment" key={i}>
            <select value={s.angle} onChange={(e) => setSeg(i, { angle: Number((e.target as HTMLSelectElement).value) })}>
              {ALLOWED_ANGLES.filter((a) => i > 0 || a !== 90).map((a) => (
                <option value={a} key={a}>{ANGLE_LABELS[a]}</option>
              ))}
            </select>
            <span class="stepper">
              <button onClick={() => setSeg(i, { length: Math.max(CONSTRUCTION.minSegmentM, Math.round((s.length - 0.1) * 10) / 10) })}>−</button>
              <b>{fmtM(s.length)}</b>
              <button onClick={() => setSeg(i, { length: Math.min(CONSTRUCTION.maxSegmentM, Math.round((s.length + 0.1) * 10) / 10) })}>+</button>
            </span>
            {wall.segments.length > 1 && (
              <button class="icon" title={tr("Retirer ce segment")} onClick={() => tools.updateWall({ presetId: 'custom', segments: wall.segments.filter((_, j) => j !== i) })}>
                ✕
              </button>
            )}
          </div>
        ))}
        {wall.segments.length < CONSTRUCTION.maxSegments && (
          <button class="link" onClick={() => tools.updateWall({ presetId: 'custom', segments: [...wall.segments, { length: 1, angle: 30 }] })}>
            {tr("+ Ajouter un segment")}</button>
        )}
      </div>
      )}

      <label class="row check">
        <input type="checkbox" checked={wall.mats} onChange={(e) => tools.updateWall({ mats: (e.target as HTMLInputElement).checked })} />
        {tr("Poser les tapis (")}{formatMoney(cost.mats)})
      </label>
      <div class="summary-line" title={L(`Pan ${formatMoney(cost.wall)} · tapis ${formatMoney(cost.mats)} · dévers ${fmtM(metrics.vMax)}`, `Wall ${formatMoney(cost.wall)} · mats ${formatMoney(cost.mats)} · overhang ${fmtM(metrics.vMax)}`)}>
        <span class={tooHigh ? 'bad' : ''}>{fmtM(metrics.height)} {L('de haut', 'high')}{tooHigh && ` (max ${fmtM(CONSTRUCTION.maxBoulderHeightM)})`}</span>
        <span>{(Math.round(wallSurfaceM2(wall) * 10) / 10).toLocaleString('fr-FR')} m²</span>
        <b class={total > game.state.gym.money ? 'bad' : ''}>{formatMoney(total)}</b>
      </div>
      <button class="wide" onClick={() => tools.rotate()}>{tr("↻ Tourner (R)")}</button>
    </section>
  );
}

function ZonePanel({ tools }: { tools: ToolController }) {
  const { zoneType } = useStore(tools.ui);
  const def = zoneDef(zoneType);
  const hint: Record<string, string> = {
    accueil: "Obligatoire pour ouvrir : caisse, badges, location de chaussons.",
    vestiaire: 'Casiers et bancs. Les clients les apprécient (effet sur la satisfaction en phase 4).',
    repos: 'Bancs pour souffler entre deux essais.',
  };
  return (
    <section class="panel">
      <h3 title={tr(hint[zoneType] ?? ANNEXES[zoneType]?.description ?? '')}>{zoneIcon(zoneType)} {tr(def.label)}</h3>
      {zoneEffect(zoneType) && <div class="hover-effect">✨ {zoneEffect(zoneType)}</div>}
      <div class="summary-line">
        <span>{formatMoney(def.costPerM2Cents)} / m²</span>
        <span>{def.minAreaM2} m² min.</span>
        {ANNEXES[zoneType] && <span>{L('entretien', 'upkeep')} {formatMoney(ANNEXES[zoneType]!.upkeepDayCents)}{L('/j', '/d')}</span>}
      </div>
      <p class="muted small">{L('Clique-glisse sur le sol', 'Click and drag on the floor')}</p>
    </section>
  );
}

function SelectionPanel({ game, tools }: { game: Game; tools: ToolController }) {
  const { selection } = useStore(tools.ui);
  if (!selection) return null;
  const state = game.state;
  const refund = tools.refundFor(selection) ?? 0;

  if (selection.kind === 'wall') {
    const w = state.gym.walls.find((x) => x.id === selection.id);
    if (!w) return null;
    const m = profileMetrics(w.segments);
    const issues = wallIssues(state, w, computeNav(state));
    return (
      <section class="panel">
        <h3 title={describeProfile(w.segments)}>🧗 {w.name}</h3>
        <div class="summary-line">
          <span>{fmtM(w.width)} × {fmtM(m.height)}</span>
          <span>{(Math.round(wallSurfaceM2(w) * 10) / 10).toLocaleString('fr-FR')} m²</span>
          {m.vMax > 0.05 && <span>{L('dévers', 'overhang')} {fmtM(m.vMax)}</span>}
        </div>
        {issues.length === 0 ? (
          <div class="ok">{tr("✅ Conforme, ouvert au public")}</div>
        ) : (
          <div class="error">
            {tr("⚠ Non conforme, fermé au public :")}<ul>{issues.map((i) => <li key={i}>{i}</li>)}</ul>
          </div>
        )}
        {!w.mats && (
          <button class="wide primary" onClick={() => tools.run({ type: 'installMats', id: w.id })}>
            {tr("Poser les tapis (")}{formatMoney(wallCosts(w).mats)})
          </button>
        )}
        <WallUpkeep game={game} tools={tools} wallId={w.id} />
        <WallBlocs game={game} tools={tools} wallId={w.id} />
        <button class="wide primary" data-tuto="open-editor" onClick={() => tools.openEditor(w.id)}>{tr("🧗 Ouvrir des blocs")}</button>
        <div class="move-row">
          <button onClick={() => tools.startMove(selection)} title={L('Déplacer ou tourner le pan, avec ses blocs (10 % du prix du pan)', 'Move or rotate the wall, with its problems (10 % of the wall’s price)')}>
            ✥ {L('Déplacer', 'Move')}
          </button>
        </div>
        <button class="wide danger" onClick={() => tools.demolish(selection)}>{tr("Démolir (+")}{formatMoney(refund)})</button>
      </section>
    );
  }

  if (selection.kind === 'decor') {
    const d = state.gym.decor.find((x) => x.id === selection.id);
    if (!d) return null;
    return (
      <section class="panel">
        <h3>🧹 {DECOR_DEFS[d.type].label}</h3>
        <p class="muted small">{tr("Râtelier de 3 brosses à long manche.")}</p>
        <div class="move-row">
          <button onClick={() => tools.startMove(selection)}>✥ {L('Déplacer', 'Move')}</button>
        </div>
        <button class="wide danger" onClick={() => tools.demolish(selection)}>{tr("Retirer (+")}{formatMoney(refundOf(d.costCents))})</button>
      </section>
    );
  }

  const z = state.gym.zones.find((x) => x.id === selection.id);
  if (!z) return null;
  return (
    <section class="panel">
      <h3>{zoneIcon(z.type)} {tr(zoneDef(z.type).label)}</h3>
      {ANNEXES[z.type] && <p class="muted small">{tr(ANNEXES[z.type]!.description)}</p>}
      <dl class="stats">
        <dt>{tr("Taille")}</dt>
        <dd>{z.w} × {z.d} m</dd>
        <dt>{tr("Surface")}</dt>
        <dd>{z.w * z.d} m²</dd>
        {ANNEXES[z.type] && (() => {
          const st = state.stats.days.slice(-7).reduce((a, d) => ({ v: a.v + (d.annex?.[z.type]?.visits ?? 0), r: a.r + (d.annex?.[z.type]?.revenue ?? 0) }), { v: 0, r: 0 });
          return (
            <>
              <dt>{tr("Visites (7 j)")}</dt>
              <dd>{st.v}</dd>
              <dt>{tr("Recettes (7 j)")}</dt>
              <dd>{formatMoney(st.r)}</dd>
              <dt>{tr("Entretien")}</dt>
              <dd>{formatMoney(ANNEXES[z.type]!.upkeepDayCents)} {tr(" / jour")}</dd>
            </>
          );
        })()}
      </dl>
      <div class="move-row">
        <button onClick={() => tools.startMove(selection)} title={L('Déplacer sans démonter (10 % du prix)', 'Move without dismantling (10 % of the price)')}>✥ {L('Déplacer', 'Move')}</button>
        <button onClick={() => tools.startMove(selection, 'resize')} title={L('Retracer la zone : tu paies la surface en plus', 'Redraw the area: you pay for the extra surface')}>↔ {L('Agrandir / réduire', 'Resize')}</button>
      </div>
      <button class="wide danger" onClick={() => tools.demolish(selection)}>{tr("Démonter (+")}{formatMoney(refundOf(z.costCents))})</button>
    </section>
  );
}

const RADIOS = [
  { label: 'FIP', url: 'https://icecast.radiofrance.fr/fip-midfi.mp3' },
  { label: 'FIP Groove', url: 'https://icecast.radiofrance.fr/fipgroove-midfi.mp3' },
  { label: 'FIP Rock', url: 'https://icecast.radiofrance.fr/fiprock-midfi.mp3' },
  { label: 'FIP Electro', url: 'https://icecast.radiofrance.fr/fipelectro-midfi.mp3' },
  { label: 'France Inter', url: 'https://icecast.radiofrance.fr/franceinter-midfi.mp3' },
];

/** Musique : celle du jeu, tes fichiers audio, une radio en ligne, ou rien. */
function MusicSource() {
  const st = useStore(settings);
  const [error, setError] = useState(false);
  const [, setFiles] = useState(0);
  useEffect(() => {
    sound.onError = () => setError(true);
    return () => void (sound.onError = null);
  }, []);
  const src = st.musicSource;
  return (
    <div class="music-source">
      <span class="tabs">
        {(['generee', 'fichiers', 'radio', 'aucune'] as const).map((k) => (
          <button key={k} class={src === k ? 'active' : ''} onClick={() => { setError(false); settings.set({ musicSource: k }); }}>{t(`set.music.${k}`)}</button>
        ))}
      </span>
      {src === 'fichiers' && (
        <label class="file">
          <input
            type="file"
            accept="audio/*"
            multiple
            onChange={(e) => {
              setError(false);
              sound.unlock();
              sound.setFiles([...(e.currentTarget.files ?? [])]);
              setFiles(sound.fileCount);
            }}
          />
          <span class="muted small">{sound.fileCount ? t('set.music.files', { n: sound.fileCount }) : t('set.music.pick')}</span>
        </label>
      )}
      {src === 'radio' && (
        <>
          <span class="tabs wrap">
            {RADIOS.map((r) => (
              <button key={r.url} class={st.radioUrl === r.url ? 'active' : ''} onClick={() => { setError(false); settings.set({ radioUrl: r.url }); }}>📻 {r.label}</button>
            ))}
          </span>
          <label class="radio-url">
            <span class="muted small">{t('set.music.radioUrl')}</span>
            <input type="url" value={st.radioUrl} onChange={(e) => { setError(false); settings.set({ radioUrl: e.currentTarget.value.trim() }); }} />
          </label>
        </>
      )}
      {error && <p class="error small">⚠ {t('set.music.error')}</p>}
    </div>
  );
}

/** Paramètres : la salle, le son, l'affichage, la langue, le tutoriel et les commandes. */
function SettingsModal({ game, tools }: { game: Game; tools: ToolController }) {
  useModal();
  const st = useStore(settings);
  const close = () => tools.ui.set({ settingsOpen: false });
  const [name, setName] = useState(game.state.gym.name);
  const slider = (key: 'master' | 'sfx' | 'ambience' | 'music', label: string) => (
    <label class="row">
      {tr(label)}
      <span class="slider">
        <input type="range" min={0} max={1} step={0.05} value={st[key]} onInput={(e) => settings.set({ [key]: Number(e.currentTarget.value) })} />
        <i>{Math.round(st[key] * 100)} %</i>
      </span>
    </label>
  );
  return (
    <div class="modal-backdrop" onClick={(e) => e.target === e.currentTarget && close()}>
      <div class="modal finance-modal settings">
        <header>
          <h3>⚙️ {t('set.title')}</h3>
          <button class="icon" title={tr("Fermer (Échap)")} onClick={close}>✕</button>
        </header>
        <div class="settings-grid">
          <section>
            <h4>{t('set.gym')}</h4>
            <label class="row">
              {t('set.name')}
              <span>
                <input type="text" maxLength={30} value={name} onInput={(e) => setName(e.currentTarget.value)} />{' '}
                <button disabled={name.trim() === game.state.gym.name} onClick={() => tools.run({ type: 'renameGym', name })}>{t('set.rename')}</button>
              </span>
            </label>
            <BuildingCard game={game} tools={tools} />
            <h4>{t('set.controls')}</h4>
            <ul class="plain small">
              {(['set.controls.1', 'set.controls.2', 'set.controls.3', 'set.controls.4', 'set.controls.5'] as const).map((k) => (
                <li key={k} dangerouslySetInnerHTML={{ __html: t(k) }} />
              ))}
            </ul>
          </section>
          <section>
            <h4>🔊 {t('set.sound')}</h4>
            {slider('master', t('set.master'))}
            {slider('sfx', t('set.sfx'))}
            {slider('ambience', t('set.ambience'))}
            {slider('music', t('set.music'))}
            <MusicSource />
            <h4>🖥️ {t('set.display')}</h4>
            <label class="row">
              {t('set.quality')}
              <span class="tabs">
                {(['haute', 'basse'] as const).map((q) => (
                  <button key={q} class={st.quality === q ? 'active' : ''} onClick={() => settings.set({ quality: q })}>{t(`set.quality.${q}`)}</button>
                ))}
              </span>
            </label>
            <label class="row">
              {t('set.uiScale')}
              <span class="tabs">
                {[0.85, 1, 1.15, 1.3].map((k) => (
                  <button key={k} class={st.uiScale === k ? 'active' : ''} onClick={() => settings.set({ uiScale: k })}>{Math.round(k * 100)} %</button>
                ))}
              </span>
            </label>
            <label class="row check">
              <input type="checkbox" checked={st.colorblind} onChange={() => settings.set({ colorblind: !st.colorblind })} /> {t('set.colorblind')}
            </label>
            <h4>🌍 {t('set.lang')}</h4>
            <span class="tabs">
              {LANGS.map((l) => (
                <button key={l.id} class={st.lang === l.id ? 'active' : ''} onClick={() => settings.set({ lang: l.id })}>{l.label}</button>
              ))}
            </span>
            <h4>🎓 {t('set.tutorial')}</h4>
            <label class="row check">
              <input type="checkbox" checked={st.tutorial} onChange={() => settings.set({ tutorial: !st.tutorial })} /> {t('set.tutorial.show')}
            </label>
          </section>
        </div>
      </div>
    </div>
  );
}

function BuildingCard({ game, tools }: { game: Game; tools: ToolController }) {
  const b = game.state.building;
  const status = gymStatus(game.state);
  return (
    <section class="building-card">
      {b.widthM * b.depthM} m² · {fmtM(b.ceilingM)} {tr(" sous plafond · loyer ")}{formatMoney(b.rentPerMonthCents)}{tr("/mois")}{' '}
      {b.extension ? (
        <span class="muted">{tr("· 🚧 travaux : encore ")}{Math.max(0, b.extension.readyDay - game.state.time.day)} j</span>
      ) : (
        availableExtensions(b.extensionsDone).length > 0 && <button class="link" onClick={() => tools.ui.set({ settingsOpen: false, extensionOpen: true })}>{tr("🏗️ Agrandir…")}</button>
      )}
      <div class={status.canOpen ? 'ok' : 'error'}>
        {status.canOpen ? tr('✅ Prête à ouvrir') : `${tr('⚠ Ouverture impossible :')} ${status.reasons.map(tr).join(' · ')}`}
      </div>
      {status.canOpen && <ExpectedAttendance game={game} />}
    </section>
  );
}

/** Âge des blocs, usure, fermeture et chantier d'un pan (phase 6). */
function WallUpkeep({ game, tools, wallId }: { game: Game; tools: ToolController; wallId: number }) {
  const s = game.state;
  const w = s.gym.walls.find((x) => x.id === wallId)!;
  const age = meanAgeDays(s, wallId);
  const wear = wallWear(s, wallId);
  const job = s.jobs.find((j) => j.wallId === wallId);
  const est = job ? jobEstimateDays(s, job) : null;
  return (
    <div class="upkeep">
      <dl class="stats">
        <dt>{tr("Âge des blocs")}</dt>
        <dd class={age !== null && age > 35 ? 'bad' : ''}>{age === null ? '—' : `${(age / 7).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} sem.`}</dd>
        <dt>{tr("Prises gommées")}</dt>
        <dd class={wear > 0.4 ? 'bad' : ''}>{Math.round(wear * 100)} %</dd>
      </dl>
      {job ? (
        <div class="muted small">
          {tr("🚧 Ouverture : ")}{job.stripLeftMin > 0 ? L('démontage', 'stripping') : L(`ouverture (${job.done} faits, ${job.blocs.length} à faire)`, `setting (${job.done} done, ${job.blocs.length} to go)`)}
          {est !== null && ` · ~${Math.max(1, Math.ceil(est))} j`}{' '}
          <button class="link" onClick={() => tools.ui.set({ staffOpen: 'chantiers' })}>{tr("voir")}</button>
        </div>
      ) : (
        <div class="row">
          <button onClick={() => tools.ui.set({ staffOpen: 'chantiers', jobWallId: wallId })}>{tr("🧗 Ouverture…")}</button>
          {w.closed ? (
            <button onClick={() => tools.run({ type: 'reopenWall', id: wallId })}>{tr("🔓 Rouvrir")}</button>
          ) : (
            <button onClick={() => tools.run({ type: 'closeWall', id: wallId })}>{tr("🔒 Fermer")}</button>
          )}
        </div>
      )}
    </div>
  );
}

function WallBlocs({ game, tools, wallId }: { game: Game; tools: ToolController; wallId: number }) {
  const blocs = game.state.gym.blocs.filter((b) => b.wallId === wallId);
  if (!blocs.length) return <p class="muted small">{tr("Aucun bloc sur ce pan. Stock : ")}{stockTotal(game.state.gym.holdStock)} {tr(" prises.")}</p>;
  return (
    <ul class="wall-blocs">
      {blocs.map((b) => {
        const errors = b.status === 'draft' ? checkBloc(game.state, b).errors.length : 0;
        const label = b.status === 'open' ? (b.gradeIdx !== null ? gradeLabel(b.gradeIdx) : 'ouvert') : errors ? 'brouillon ⚠' : 'brouillon';
        return (
          <li key={b.id}>
            <i class="dot" style={{ background: COLOR_INFO[gradeColorOf(b)].hex }} /> {b.name}
            <span class="muted">{label}{b.status === 'open' && ` · ${Math.floor(blocAgeDays(game.state.time.day, b) / 7)} sem.`}</span>
            {b.incident && (
              <button class="relabel" title={tr(b.incident.kind === 'broken' ? 'Remplacer la prise cassée (même prise prise dans le stock)' : 'Resserrer la prise tournée')} onClick={() => tools.run({ type: 'fixBloc', id: b.id })}>
                ⚠ {b.incident.kind === 'broken' ? 'remplacer' : 'resserrer'}
              </button>
            )}
            {b.status === 'open' && (() => {
              const est = estimatedColorOf(game.state.gym.gradeScale, b);
              return est && est !== gradeColorOf(b) ? (
                <button class="relabel" title={tr("Changer l'étiquette de cotation, sans démonter le bloc")} onClick={() => tools.run({ type: 'setBlocLabel', id: b.id, color: est })}>
                  {tr("🏷️ coter ")}<i class="dot" style={{ background: COLOR_INFO[est].hex }} />
                </button>
              ) : null;
            })()}
          </li>
        );
      })}
    </ul>
  );
}

/** Pourquoi il y a (ou non) du monde : fréquentation attendue selon les blocs ouverts et la réputation. */
function ExpectedAttendance({ game }: { game: Game }) {
  const s = game.state;
  const n = openBlocs(s).length;
  const f = s.finance;
  const perDay = expectedVisitorsPerDay(s.time.day, n, s.gym.reputation.stars) * demandFactor(f.pricing) + memberVisitsPerDay(f.members) + carnetVisitsPerDay(f);
  return (
    <div class="expect">
      {tr("👥 Fréquentation attendue : ~")}{Math.round(perDay)} {tr(" clients aujourd'hui · ")}{n} {tr(" bloc")}{n > 1 ? 's' : ''} {tr(" ouvert")}{n > 1 ? 's' : ''} ({REFERENCE_BLOCS} {tr(" conseillés) · réputation")}{' '}
      {s.gym.reputation.stars.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} ★
      {n < 10 && <b> {tr(" · Ouvre plus de blocs pour attirer du monde")}</b>}
    </div>
  );
}

/** Étages (11.4) : choisir le niveau regardé et construit (aussi avec Page préc. / Page suiv.). */
function LevelSwitch({ game, tools }: { game: Game; tools: ToolController }) {
  const ui = useStore(tools.ui);
  const floors = game.state.building.floors ?? [];
  if (!floors.length || ui.editor) return null;
  const levels = [...floors.map((_, i) => i + 1).reverse(), 0];
  return (
    <nav class="level-switch" aria-label={L('Niveau', 'Level')}>
      {levels.map((l) => (
        <button key={l} class={ui.viewLevel === l ? 'active' : ''} onClick={() => tools.setViewLevel(l)} title={L('Page préc. / Page suiv. pour changer de niveau', 'Page Up / Page Down to switch level')}>
          {l === 0 ? L('RDC', 'Ground') : L(`Étage ${l}`, `Floor ${l}`)}
        </button>
      ))}
    </nav>
  );
}
