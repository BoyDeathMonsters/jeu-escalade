import { L as frEn, tr } from './i18n';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { ANGLE_LABELS, profilePoints, type Wall } from '../sim/building';
import type { Game } from '../sim/game';
import { COLOR_INFO, describeRange, gradeLabel, GRADE_COLORS, MAX_GRADE, type GradeColor } from '../sim/grades';
import { HOLD_MODELS, HOLD_TYPE_INFO, holdModel, holdRadius, insertGrid, insertLocal, insertPoint, INSERT_STEP, stockOf } from '../sim/holds';
import { canPlaceHold, checkBloc, gradeColorOf, ROLE_LABELS, type Bloc, type HoldRole, type PlacedHold } from '../sim/setting';

type Guide = NonNullable<Bloc['guide']>[number];
import { HoldIcon, HoldShape } from './HoldIcon';
import { WallEditorView, type EditorHandlers, type EditorSceneState, type WallHit } from '../render/wallEditorView';
import { useStore } from './store';
import STAFF_DATA from '../data/staff.json';
import { prestigeBonus } from '../sim/prestige';
import type { ToolController } from './tools';

const STAFF_SETTING = STAFF_DATA.setting;

/** Bouton à maintenir : un rond blanc se remplit, et le bloc s'ouvre tout seul à la fin (12.7). */
function HoldToSet({ seconds, onDone }: { seconds: number; onDone: () => void }) {
  const [p, setP] = useState(0);
  const raf = useRef(0);
  const start = useRef(0);
  const stop = () => {
    cancelAnimationFrame(raf.current);
    setP(0);
  };
  const begin = () => {
    start.current = performance.now();
    const loop = () => {
      const k = Math.min(1, (performance.now() - start.current) / (seconds * 1000));
      setP(k);
      if (k >= 1) {
        setP(0);
        onDone();
        return;
      }
      raf.current = requestAnimationFrame(loop);
    };
    raf.current = requestAnimationFrame(loop);
  };
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  const C = 2 * Math.PI * 15;
  return (
    <button class="hold-to-set primary" data-tuto="quick-set" onPointerDown={begin} onPointerUp={stop} onPointerLeave={stop} title={frEn(`Maintiens ${seconds} s : le bloc s'ouvre tout seul`, `Hold ${seconds} s: the problem sets itself`)}>
      <svg viewBox="0 0 36 36" width="34" height="34">
        <circle cx="18" cy="18" r="15" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="4" />
        <circle cx="18" cy="18" r="15" fill="none" stroke="#fff" stroke-width="4" stroke-dasharray={`${C * p} ${C}`} transform="rotate(-90 18 18)" />
        <circle cx="18" cy="18" r={4 + 7 * p} fill="#fff" />
      </svg>
      <span>
        <b>⚡ {frEn('Ouvrir en', 'Set in')} {seconds} s</b>
        <em>{p > 0 ? `${Math.ceil(seconds * (1 - p))} s…` : frEn('maintiens le bouton', 'hold the button')}</em>
      </span>
    </button>
  );
}

const NEXT_ROLE: Record<HoldRole, HoldRole> = { hand: 'foot', foot: 'start', start: 'top', top: 'hand' };
const ROLE_BADGE: Partial<Record<HoldRole, { t: string; c: string }>> = {
  start: { t: 'D', c: '#2c8a45' },
  top: { t: 'T', c: '#ff7a3d' },
  foot: { t: 'P', c: '#6b6f7a' },
};
const fmtM = (x: number) => `${(Math.round(x * 100) / 100).toLocaleString('fr-FR')} m`;

interface Hover {
  insert: { seg: number; ix: number; iy: number; u: number; s: number } | null;
  holdId: number | null;
}

/** Abscisse développée du bas de chaque segment. */
function segStarts(wall: Wall): number[] {
  const out: number[] = [];
  let s = 0;
  for (const seg of wall.segments) {
    out.push(s);
    s += seg.length;
  }
  return out;
}

function nearestInsert(wall: Wall, u: number, s: number): Hover['insert'] {
  const starts = segStarts(wall);
  let seg = wall.segments.length - 1;
  for (let i = 0; i < wall.segments.length; i++) if (s < (starts[i] as number) + (wall.segments[i] as { length: number }).length) {
    seg = i;
    break;
  }
  const len = (wall.segments[seg] as { length: number }).length;
  const { nx, ny } = insertGrid(wall.width, len);
  const sl = s - (starts[seg] as number);
  const iy = Math.max(0, Math.min(ny - 1, Math.round((sl - INSERT_STEP / 2) / INSERT_STEP)));
  const off = ((iy % 2) - 0.5) * (INSERT_STEP / 4);
  const ix = Math.max(0, Math.min(nx - 1, Math.round((u + wall.width / 2 - INSERT_STEP / 2 - off) / INSERT_STEP)));
  const p = insertLocal(wall.width, ix, iy);
  const gs = (starts[seg] as number) + p.s;
  return Math.hypot(p.u - u, gs - s) < 0.16 ? { seg, ix, iy, u: p.u, s: gs } : null;
}

/** Insert le plus proche d'un point donné dans le repère d'un segment (vue 3D). */
function insertFromSegment(wall: Wall, seg: number, u: number, sLocal: number): Hover['insert'] {
  const len = (wall.segments[seg] as { length: number }).length;
  return nearestInsert(wall, u, (segStarts(wall)[seg] as number) + Math.max(0, Math.min(sLocal, len - 1e-6)));
}

const NO_HOVER: Hover = { insert: null, holdId: null };

export function WallEditor({ game, tools }: { game: Game; tools: ToolController }) {
  const ui = useStore(tools.ui);
  const editor = ui.editor;
  const state = game.state;
  const wall = editor ? state.gym.walls.find((w) => w.id === editor.wallId) : undefined;
  const [hover, setHover] = useState<Hover>({ insert: null, holdId: null });
  const [newColor, setNewColor] = useState<GradeColor | null>(null);
  const pick: GradeColor = newColor ?? 'vert';
  const [showScale, setShowScale] = useState(false);
  const [mode, setMode] = useState<'3d' | 'flat'>('3d');
  const svgRef = useRef<SVGSVGElement>(null);
  const rotateRef = useRef<(delta: number) => void>(() => {});
  const viewHost = useRef<HTMLDivElement>(null);
  const view3d = useRef<WallEditorView | null>(null);
  const handlersRef = useRef<EditorHandlers | null>(null);
  const sceneRef = useRef<EditorSceneState | null>(null);

  // Vue 3D : créée à l'ouverture (ou au retour en mode 3D), libérée à la fermeture.
  useEffect(() => {
    if (mode !== '3d' || !viewHost.current) return;
    const v = new WallEditorView(viewHost.current, {
      onHover: (h) => handlersRef.current?.onHover(h),
      onClick: (h) => handlersRef.current?.onClick(h),
      onContext: (h) => handlersRef.current?.onContext(h),
      onRotate: (d, h) => handlersRef.current?.onRotate(d, h),
    });
    view3d.current = v;
    if (sceneRef.current) v.update(sceneRef.current);
    return () => {
      v.dispose();
      view3d.current = null;
    };
  }, [mode, editor?.wallId]);

  // Après chaque rendu : la vue 3D reflète l'état courant.
  useEffect(() => {
    if (sceneRef.current) view3d.current?.update(sceneRef.current);
  });

  useEffect(() => {
    document.body.classList.add('modal-open');
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'r') rotateRef.current(30);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.classList.remove('modal-open');
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const L = wall ? wall.segments.reduce((a, s) => a + s.length, 0) : 1;
  const W = wall?.width ?? 1;
  const PAD = 0.35;
  const viewBox = `${-W / 2 - PAD - 0.6} ${-PAD} ${W + 2 * PAD + 0.6} ${L + 2 * PAD}`;
  const toSvgY = (s: number) => L - s;

  // Couche statique (panneaux + inserts) : mémorisée, elle ne change qu'avec le pan.
  const panels = useMemo(() => {
    if (!wall) return null;
    const starts = segStarts(wall);
    const pts = profilePoints(wall.segments);
    return wall.segments.map((seg, i) => {
      const s0 = starts[i] as number;
      const { nx, ny } = insertGrid(wall.width, seg.length);
      const dots = [];
      for (let ix = 0; ix < nx; ix++)
        for (let iy = 0; iy < ny; iy++) {
          const p = insertLocal(wall.width, ix, iy);
          dots.push(<circle key={`${ix}-${iy}`} cx={p.u} cy={toSvgY(s0 + p.s)} r={0.012} fill="#3a332b" opacity={0.55} />);
        }
      return (
        <g key={i}>
          <rect x={-wall.width / 2} y={toSvgY(s0 + seg.length)} width={wall.width} height={seg.length} fill={i % 2 ? '#d2b080' : '#d8b98c'} stroke="#a08560" stroke-width={1} vector-effect="non-scaling-stroke" />
          {dots}
          <text x={-wall.width / 2 - 0.08} y={toSvgY(s0 + seg.length / 2)} font-size={0.13} text-anchor="end" fill="#6b6f7a">{ANGLE_LABELS[seg.angle]}</text>
          <text x={-wall.width / 2 - 0.08} y={toSvgY(s0) - 0.02} font-size={0.1} text-anchor="end" fill="#9a9488">{fmtM((pts[i] as { y: number }).y)}</text>
        </g>
      );
    });
  }, [wall?.id, wall?.width, JSON.stringify(wall?.segments)]);

  if (!editor || !wall) return null;

  const holds = state.gym.holds.filter((h) => h.wallId === wall.id);
  const blocs = state.gym.blocs.filter((b) => b.wallId === wall.id);
  const active = blocs.find((b) => b.id === editor.blocId) ?? null;
  const check = active ? checkBloc(state, active) : null;
  const pos = (h: PlacedHold) => insertPoint(wall, h);

  const pointerToWall = (e: MouseEvent): { u: number; s: number } | null => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    return { u: p.x, s: L - p.y };
  };

  /** Ce qui se trouve sous le pointeur (calculé depuis l'événement lui-même, pas depuis le dernier survol). */
  const hitTest = (e: MouseEvent): Hover => {
    const p = pointerToWall(e);
    if (!p) return { insert: null, holdId: null };
    // La prise la plus proche, avec une marge généreuse autour de sa forme.
    let hit: PlacedHold | undefined;
    let best = Infinity;
    for (const h of holds) {
      const q = pos(h);
      const d = Math.hypot(q.u - p.u, q.s - p.s);
      if (d < Math.max(holdRadius(holdModel(h.model)) + 0.05, 0.14) && d < best) {
        best = d;
        hit = h;
      }
    }
    return { insert: nearestInsert(wall, p.u, p.s), holdId: hit?.id ?? null };
  };

  const holdOf = (h: Hover) => holds.find((x) => x.id === h.holdId) ?? null;
  const hoveredHold = holdOf(hover);
  const run = (cmd: Parameters<Game['dispatch']>[0]) => tools.run(cmd);

  // Actions communes aux deux vues : elles reçoivent ce qui est visé au moment de l'événement.
  const doClick = (here: Hover) => {
    setHover(here);
    // Mode guidé : un clic près d'une prise en transparence la pose (la bonne prise, au bon endroit)
    if (active?.status === 'draft' && active.guide?.length && here.holdId === null && here.insert) {
      const g = nearestGuide(here.insert);
      if (g) return placeGuide(g);
    }
    const hh = holdOf(here);
    if (hh) {
      if (hh.blocId === active?.id) {
        if (active.status === 'draft') run({ type: 'setHoldRole', id: hh.id, role: NEXT_ROLE[hh.role] });
        else tools.ui.set({ message: 'Rouvre le bloc pour le modifier' });
      } else tools.updateEditor({ blocId: hh.blocId });
      return;
    }
    if (!here.insert) return;
    if (!active) return tools.ui.set({ message: "Crée ou choisis d'abord un bloc" });
    if (!editor.model) return tools.ui.set({ message: 'Choisis une prise dans la palette' });
    const { seg, ix, iy } = here.insert;
    run({ type: 'placeHold', blocId: active.id, model: editor.model, seg, ix, iy, rot: editor.rot });
  };

  function nearestGuide(at: { u: number; s: number }) {
    let best: Guide | null = null;
    let d = 0.45;
    for (const g of active?.guide ?? []) {
      const q = pos(g as unknown as PlacedHold);
      const dist = Math.hypot(q.u - at.u, q.s - at.s);
      if (dist < d) {
        d = dist;
        best = g;
      }
    }
    return best;
  }

  function placeGuide(g: Guide) {
    if (!active) return;
    if (!run({ type: 'placeHold', blocId: active.id, model: g.model, seg: g.seg, ix: g.ix, iy: g.iy, role: g.role })) return;
    const left = state.gym.blocs.find((b) => b.id === active.id)?.guide ?? [];
    if (left.length === 0 && run({ type: 'finishBloc', id: active.id })) tools.ui.set({ message: null });
    else if (left[0]) tools.updateEditor({ model: left[0].model });
  }

  const doContext = (here: Hover) => {
    setHover(here);
    const hh = holdOf(here);
    if (hh && hh.blocId === active?.id) run({ type: 'removeHold', id: hh.id });
  };

  const doRotate = (delta: number, here: Hover | null) => {
    const hh = here ? holdOf(here) : hoveredHold;
    if (hh && hh.blocId === active?.id && active.status === 'draft') run({ type: 'rotateHold', id: hh.id, rot: hh.rot + delta });
    else tools.updateEditor({ rot: (((editor.rot + delta) % 360) + 360) % 360 });
  };

  // Vue à plat (SVG)
  const onMove = (e: MouseEvent) => setHover(hitTest(e));
  const onClick = (e: MouseEvent) => doClick(hitTest(e));
  const onContext = (e: MouseEvent) => {
    e.preventDefault();
    doContext(hitTest(e));
  };
  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    doRotate(e.deltaY > 0 ? 15 : -15, hitTest(e));
  };

  // Vue 3D : le rayon donne une prise ou un point d'un segment
  const fromHit = (h: WallHit | null): Hover => {
    if (!h) return NO_HOVER;
    if (h.holdId !== null) return { insert: null, holdId: h.holdId };
    return h.seg === null ? NO_HOVER : { insert: insertFromSegment(wall, h.seg, h.u, h.sLocal), holdId: null };
  };
  handlersRef.current = {
    onHover: (h) => setHover(fromHit(h)),
    onClick: (h) => doClick(fromHit(h)),
    onContext: (h) => doContext(fromHit(h)),
    onRotate: (d, h) => doRotate(d, fromHit(h)),
  };
  rotateRef.current = (delta) => doRotate(delta, null);

  const guided = active?.status === 'draft' && !!active.guide?.length;
  // Aperçu de la prochaine prise sous le pointeur (pas en mode guidé : les prises prévues sont déjà affichées)
  let ghost = null;
  let ghost3d: EditorSceneState['ghost'] = null;
  if (hover.insert && !hoveredHold && active?.status === 'draft' && editor.model && !guided) {
    const m = holdModel(editor.model);
    const ref = { seg: hover.insert.seg, ix: hover.insert.ix, iy: hover.insert.iy };
    const err = canPlaceHold(state, wall, ref, m.id) ?? (stockOf(state.gym.holdStock, m.id, active.color) < 1 ? 'Plus en stock' : null);
    ghost3d = { ref, model: m.id, rot: editor.rot, color: active.color, valid: !err };
    ghost = (
      <g transform={`translate(${hover.insert.u} ${toSvgY(hover.insert.s)}) rotate(${editor.rot})`} pointer-events="none">
        <HoldShape type={m.type} w={m.widthCm / 100} color={active.color} opacity={0.55} />
        {err && <circle r={holdRadius(m) + 0.03} fill="none" stroke="#d6453d" stroke-width={2} vector-effect="non-scaling-stroke" />}
      </g>
    );
  }

  const colorStock = (c: GradeColor) => HOLD_MODELS.reduce((a, m) => a + stockOf(state.gym.holdStock, m.id, c), 0);

  const palette = active
    ? HOLD_MODELS.map((m) => ({ m, n: stockOf(state.gym.holdStock, m.id, active.color) })).filter((x) => x.n > 0)
    : [];
  const status = hoveredHold
    ? `${holdModel(hoveredHold.model).name} · ${tr(ROLE_LABELS[hoveredHold.role])} · ${fmtM(pos(hoveredHold).y)} ${frEn('du sol', 'off the ground')}`
    : hover.insert && active && editor.model && !guided
      ? canPlaceHold(state, wall, hover.insert, editor.model) ?? 'Clic : poser la prise'
      : '';

  sceneRef.current = {
    wall,
    holds,
    focusBlocId: active?.id ?? null,
    labels: new Map(blocs.filter((b) => b.label).map((b) => [b.id, COLOR_INFO[b.label!].hex])),
    hoverHoldId: hover.holdId,
    hoverInsert: hover.insert ? { seg: hover.insert.seg, ix: hover.insert.ix, iy: hover.insert.iy } : null,
    ghost: ghost3d,
    guides: active?.status === 'draft' ? (active.guide ?? []).map((g) => ({ ref: { seg: g.seg, ix: g.ix, iy: g.iy }, model: g.model, color: active.color })) : [],
  };

  return (
    <div class="modal-backdrop">
      <div class="modal editor">
        <aside class="editor-side">
          <header>
            <h3>🧗 {wall.name} {tr(" · ouverture")}</h3>
            <button class="icon" title={tr("Fermer (Échap)")} onClick={() => tools.closeEditor()}>✕</button>
          </header>

          <div class="block-list">
            {blocs.map((b) => {
              const c = b.id === active?.id ? check : null;
              return (
                <button key={b.id} class={`bloc-chip ${b.id === active?.id ? 'active' : ''}`} onClick={() => tools.updateEditor({ blocId: b.id })}>
                  <i style={{ background: COLOR_INFO[b.color].hex }} />
                  {b.label && <i class="tag" title={`Coté ${tr(COLOR_INFO[b.label].label).toLowerCase()}`} style={{ background: COLOR_INFO[b.label].hex }} />}
                  {b.name}
                  <span>{b.status === 'draft' ? 'brouillon' : b.gradeIdx !== null ? gradeLabel(b.gradeIdx) : 'ouvert'}</span>
                  {c && c.errors.length > 0 && <em>⚠</em>}
                </button>
              );
            })}
          </div>

          {!guided && (
          <section class="new-bloc">
            <b>{tr("Nouveau bloc")}</b>
            <div class="colors">
              {GRADE_COLORS.map((c) => (
                <button
                  key={c}
                  class={`swatch ${pick === c ? 'active' : ''}`}
                  title={`${tr(COLOR_INFO[c].label)} : ${describeRange(state.gym.gradeScale, c)} · ${colorStock(c)} ${frEn('prises en stock', 'holds in stock')}`}
                  style={{ background: COLOR_INFO[c].hex }}
                  onClick={() => setNewColor(c)}
                />
              ))}
            </div>
            <div class="muted small">
              {tr(COLOR_INFO[pick].label)} · {describeRange(state.gym.gradeScale, pick)} · {colorStock(pick)} {frEn('prises en stock', 'holds in stock')}
            </div>
            {colorStock(pick) < 6 ? (
              <button class="wide" onClick={() => tools.setShop(true)}>🛒 {frEn('Acheter des prises de cette couleur', 'Buy holds in this colour')}</button>
            ) : (
              <>
                <HoldToSet
                  seconds={Math.max(2, STAFF_SETTING.quickSetSeconds - prestigeBonus(state, 'quickSet'))}
                  onDone={() => {
                    const res = game.dispatch({ type: 'quickSetBloc', wallId: wall.id, color: pick });
                    if (res.ok) tools.updateEditor({ blocId: res.id ?? null, model: null });
                    else tools.ui.set({ message: res.reason });
                  }}
                />
                <div class="set-modes">
                  <button
                    onClick={() => {
                      const res = game.dispatch({ type: 'startGuidedBloc', wallId: wall.id, color: pick });
                      if (res.ok) tools.updateEditor({ blocId: res.id ?? null, model: state.gym.blocs.find((b) => b.id === res.id)?.guide?.[0]?.model ?? null });
                      else tools.ui.set({ message: res.reason });
                    }}
                    title={frEn('Les prises apparaissent en transparence : clique dessus pour les poser', 'Holds appear see-through: click them to place them')}
                  >
                    👆 {frEn('Guidé', 'Guided')}
                  </button>
                  <button
                    onClick={() => {
                      const res = game.dispatch({ type: 'createBloc', wallId: wall.id, color: pick });
                      if (res.ok) tools.updateEditor({ blocId: res.id ?? null, model: null });
                    }}
                    title={frEn('Tu poses chaque prise toi-même', 'You place every hold yourself')}
                  >
                    ✏️ {frEn('Libre', 'Free')}
                  </button>
                </div>
              </>
            )}
          </section>
          )}
          <div>
          </div>

          {active && check && !guided && (
            <section class="bloc-detail">
              <div class="row">
                <b>{active.name}</b>
                <span class="muted">{active.status === 'draft' ? frEn('en cours d’ouverture', 'being set') : frEn('ouvert au public', 'open to the public')}</span>
              </div>
              {check.estimate ? (
                <div class="estimate">
                  {tr("Estimation : ")}<b>{check.estimate.label}</b>{' '}
                  <i class="dot" style={{ background: COLOR_INFO[check.estimatedColor ?? 'blanc'].hex }} /> {tr(COLOR_INFO[check.estimatedColor ?? 'blanc'].label).toLowerCase()}
                  <span class="muted small"> · {tr(COLOR_INFO[gradeColorOf(active)].label)} = {describeRange(state.gym.gradeScale, gradeColorOf(active))}</span>
                </div>
              ) : (
                <div class="muted">{tr("Pose des prises pour obtenir une estimation.")}</div>
              )}
              <div class="label-row">
                <span class="muted small">{tr("Cotation affichée (étiquette) :")}</span>
                <div class="colors">
                  {GRADE_COLORS.map((c) => (
                    <button
                      key={c}
                      class={`swatch small ${gradeColorOf(active) === c ? 'active' : ''}`}
                      title={`Coter ${tr(COLOR_INFO[c].label).toLowerCase()} (${describeRange(state.gym.gradeScale, c)})`}
                      style={{ background: COLOR_INFO[c].hex }}
                      onClick={() => run({ type: 'setBlocLabel', id: active.id, color: c })}
                    />
                  ))}
                </div>
                {check.estimatedColor && check.estimatedColor !== gradeColorOf(active) && (
                  <button class="wide" onClick={() => run({ type: 'setBlocLabel', id: active.id, color: check.estimatedColor! })}>
                    {tr("🏷️ Coter ")}{tr(COLOR_INFO[check.estimatedColor].label).toLowerCase()}{tr(", comme l'estimation")}</button>
                )}
                {active.label && <div class="muted small">{tr("Prises ")}{tr(COLOR_INFO[active.color].label).toLowerCase()}{tr("s, étiquette ")}{tr(COLOR_INFO[active.label].label).toLowerCase()} {tr(" au départ.")}</div>}
              </div>
              {check.errors.map((e) => <div class="error" key={e}>⛔ {tr(e)}</div>)}
              {check.warnings.map((w) => <div class="warn" key={w}>⚠ {tr(w)}</div>)}
              {active.status === 'draft' ? (
                <button class="wide primary" disabled={check.errors.length > 0} onClick={() => run({ type: 'finishBloc', id: active.id })}>
                  {tr("✅ Terminer et ouvrir le bloc")}</button>
              ) : (
                <button class="wide" onClick={() => run({ type: 'reopenBloc', id: active.id })}>{tr("✏️ Rouvrir pour modifier")}</button>
              )}
              <button class="wide danger" onClick={() => confirm(`Démonter ${active.name} ? Ses prises retournent au stock.`) && run({ type: 'removeBloc', id: active.id })}>
                {tr("Démonter le bloc")}</button>
            </section>
          )}

          {guided && active && (
            <section class="guide-hint">
              👆 {frEn(`Clique sur les prises en transparence : encore ${active.guide!.length}.`, `Click the see-through holds: ${active.guide!.length} left.`)}
              <span class="muted small">{frEn('Le bloc s’ouvre tout seul à la dernière.', 'The problem opens by itself after the last one.')}</span>
              <button class="link" onClick={() => run({ type: 'removeBloc', id: active.id })}>{frEn('Annuler ce bloc', 'Cancel this problem')}</button>
            </section>
          )}
          {active?.status === 'draft' && !guided && (
            <section class="palette">
              <div class="row">
                <b>{tr("Prises ")}{tr(COLOR_INFO[active.color].label).toLowerCase()}{tr("s en stock")}</b>
                <button class="link" onClick={() => tools.setShop(true)}>{tr("🛒 Boutique")}</button>
              </div>
              {palette.length === 0 && <div class="muted">{tr("Aucune prise de cette couleur en stock.")}</div>}
              <div class="palette-grid">
                {palette.map(({ m, n }) => (
                  <button key={m.id} class={editor.model === m.id ? 'active' : ''} title={`${m.name} (${HOLD_TYPE_INFO[m.type].label}, ${m.size})`} onClick={() => tools.updateEditor({ model: m.id })}>
                    <HoldIcon type={m.type} color={active.color} size={26} />
                    <span>{m.name}</span>
                    <em>×{n}</em>
                  </button>
                ))}
              </div>
              <div class="muted small">{tr("Rotation des prochaines prises : ")}{editor.rot}{tr("° (R ou molette)")}</div>
            </section>
          )}

          <section class="scale">
            <button class="link" onClick={() => setShowScale(!showScale)}>{showScale ? '▾' : '▸'} {tr(" Échelle de couleurs")}</button>
            {showScale && <ScaleEditor game={game} tools={tools} />}
          </section>
          {ui.message && <div class="error-box">⚠ {ui.message}</div>}
        </aside>

        <div class="editor-canvas">
          <div class="view-toggle">
            <button class={mode === '3d' ? 'active' : ''} onClick={() => setMode('3d')}>{tr("Vue 3D")}</button>
            <button class={mode === 'flat' ? 'active' : ''} onClick={() => setMode('flat')}>{tr("Vue à plat")}</button>
            {mode === '3d' && <button onClick={() => view3d.current?.resetCamera()} title={tr("Revenir face au pan")}>{tr("⟲ Recentrer")}</button>}
          </div>
          {mode === '3d' ? (
            <div class="editor-3d" ref={viewHost} />
          ) : (
          <svg
            ref={svgRef}
            viewBox={viewBox}
            preserveAspectRatio="xMidYMid meet"
            onMouseMove={onMove}
            onMouseLeave={() => setHover({ insert: null, holdId: null })}
            onClick={onClick}
            onContextMenu={onContext}
            onWheel={onWheel}
          >
            {panels}
            {hover.insert && <circle cx={hover.insert.u} cy={toSvgY(hover.insert.s)} r={0.035} fill="none" stroke="#ff7a3d" stroke-width={2} vector-effect="non-scaling-stroke" />}
            {holds.map((h) => {
              const m = holdModel(h.model);
              const p = pos(h);
              const mine = h.blocId === active?.id;
              const badge = mine ? ROLE_BADGE[h.role] : undefined;
              const r = holdRadius(m);
              return (
                <g key={h.id} transform={`translate(${p.u} ${toSvgY(p.s)})`}>
                  <g transform={`rotate(${h.rot})`}>
                    <HoldShape type={m.type} w={m.widthCm / 100} color={h.color} opacity={mine || !active ? 1 : 0.35} />
                  </g>
                  {h.id === hover.holdId && <circle r={Math.max(r, 0.05) + 0.02} fill="none" stroke="#ffd23f" stroke-width={2.5} vector-effect="non-scaling-stroke" />}
                  {badge && (
                    <g transform={`translate(${r * 0.8 + 0.03} ${-r * 0.8 - 0.03})`}>
                      <circle r={0.045} fill={badge.c} />
                      <text y={0.016} font-size={0.05} text-anchor="middle" fill="#fff" font-weight="700">{badge.t}</text>
                    </g>
                  )}
                </g>
              );
            })}
            {active?.status === 'draft' &&
              (active.guide ?? []).map((g, i) => {
                const m = holdModel(g.model);
                const p = pos(g as unknown as PlacedHold);
                return (
                  <g key={`guide-${i}`} transform={`translate(${p.u} ${toSvgY(p.s)})`} pointer-events="none" class="guide-hold">
                    <HoldShape type={m.type} w={m.widthCm / 100} color={active.color} opacity={0.35} />
                    <circle r={holdRadius(m) + 0.04} fill="none" stroke="#fff" stroke-width={2} stroke-dasharray="4 3" vector-effect="non-scaling-stroke" />
                  </g>
                );
              })}
            {ghost}
          </svg>
          )}
          <div class="editor-status">
            <span>{tr(status)}</span>
            <span class="muted">
              {guided
                ? frEn('Clic sur une prise en transparence : la poser · Molette : zoom', 'Click a see-through hold: place it · Wheel: zoom')
                : mode === '3d'
                ? frEn(
                    'Clic : poser · Clic sur une prise : main → pied → départ → top · Clic droit : retirer · Molette enfoncée glissée : tourner la vue · Molette : zoom · R ou Maj + molette : tourner la prise',
                    'Click: place · Click a hold: hand → foot → start → top · Right click: remove · Middle drag: rotate view · Wheel: zoom · R or Shift + wheel: rotate hold',
                  )
                : frEn('Clic : poser · Clic sur une prise : main → pied → départ → top · Clic droit : retirer · R / molette : tourner', 'Click: place · Click a hold: hand → foot → start → top · Right click: remove · R / wheel: rotate')}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

function ScaleEditor({ game, tools }: { game: Game; tools: ToolController }) {
  const scale = game.state.gym.gradeScale;
  const set = (c: GradeColor, delta: number) => tools.run({ type: 'setGradeScale', scale: { ...scale, [c]: scale[c] + delta } });
  return (
    <div class="scale-editor">
      {GRADE_COLORS.map((c) => (
        <div class="row" key={c}>
          <span><i class="dot" style={{ background: COLOR_INFO[c].hex }} /> {tr(COLOR_INFO[c].label)}</span>
          <span class="muted">{describeRange(scale, c)}</span>
          {c !== 'blanc' && (
            <span class="stepper">
              <button onClick={() => set(c, -1)} disabled={scale[c] <= 0}>−</button>
              <button onClick={() => set(c, 1)} disabled={scale[c] >= MAX_GRADE - 1}>+</button>
            </span>
          )}
        </div>
      ))}
    </div>
  );
}
