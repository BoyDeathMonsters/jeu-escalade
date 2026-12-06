import presets from '../data/wallPresets.json';
import type { GymScene, Pick } from '../render/gymScene';
import {
  decorRect,
  DECOR_DEFS,
  snapDecor,
  validateDecor,
  refundOf,
  validateWallSpec,
  validateZone,
  wallCosts,
  wallFootprint,
  wallMatsRect,
  zoneCost,
  zoneRect,
  type Rot,
  type Segment,
  type WallSpec,
  type ZoneSpec,
  type ZoneType, zoneDef,
} from '../sim/building';
import type { Game } from '../sim/game';
import { formatMoney } from './format';
import { Store } from './store';
import type { StaffTab } from './StaffUi';
import type { AgendaTab } from './AgendaUi';
import { zoneEffect } from './effects';
import type { NewGameChoice } from './StartScreen';
import { L } from './i18n';
import type { ProgressTab } from './ProgressUi';

export type ToolKind = 'select' | 'wall' | 'zone' | 'decor' | 'demolish' | 'move' | 'resize';

export interface WallDraft {
  presetId: string;
  width: number;
  segments: Segment[];
  rot: Rot;
  mats: boolean;
}

export interface Hover {
  errors: string[];
  costCents: number;
  label: string;
  /** Ce que ça apporte (12.11). */
  effect?: string;
}

export interface EditorState {
  wallId: number;
  blocId: number | null;
  /** Modèle sélectionné dans la palette. */
  model: string | null;
  /** Rotation appliquée aux prochaines prises posées (degrés). */
  rot: number;
}

export interface UiState {
  tool: ToolKind;
  editor: EditorState | null;
  shopOpen: boolean;
  statsOpen: boolean;
  financeOpen: boolean;
  /** Fenêtre Personnel ouverte (onglet), ou null. */
  staffOpen: StaffTab | null;
  inboxOpen: boolean;
  /** Conseils (12.15). */
  adviceOpen: boolean;
  /** Agenda (phase 8) ouvert sur un onglet, ou null. */
  agendaOpen: AgendaTab | null;
  /** Paramètres : la salle, les commandes. */
  settingsOpen: boolean;
  /** Progression (phase 9) : carrière, pros, packs. */
  progressOpen: ProgressTab | null;
  /** Pan présélectionné pour un nouveau chantier. */
  jobWallId: number | null;
  extensionOpen: boolean;
  wall: WallDraft;
  zoneType: ZoneType;
  hover: Hover | null;
  selection: Pick | null;
  message: string | null;
  /** Déplacer / redimensionner (12.13) : l'objet en cours, et l'orientation choisie pour un pan. */
  moving: Pick | null;
  moveRot: Rot;
  /** Étages (11.4) : niveau regardé et construit. */
  viewLevel: number;
}

export const WALL_PRESETS = presets as { id: string; label: string; segments: Segment[] }[];

const snap = (v: number, step = 0.5) => Math.round(v / step) * step;
const cell = (v: number, step = 0.5) => Math.floor(v / step) * step;

/**
 * Relie le pointeur et le clavier aux commandes de construction.
 * Clic gauche = outil ; la caméra reste sur clic droit / molette.
 */
export class ToolController {
  readonly ui = new Store<UiState>({
    tool: 'select',
    editor: null,
    shopOpen: false,
    statsOpen: false,
    financeOpen: false,
    staffOpen: null,
    inboxOpen: false,
    adviceOpen: false,
    agendaOpen: null,
    settingsOpen: false,
    progressOpen: null,
    jobWallId: null,
    extensionOpen: false,
    wall: { presetId: 'vertical', width: 4, segments: structuredClone(WALL_PRESETS[0]!.segments), rot: 0, mats: true },
    zoneType: 'accueil',
    hover: null,
    selection: null,
    message: null,
    moving: null,
    moveRot: 0,
    viewLevel: 0,
  });
  private pointer: { x: number; y: number } | null = null;
  private dragStart: { x: number; z: number } | null = null;
  private selectDown: { x: number; y: number } | null = null;

  constructor(private readonly game: Game, private readonly scene: GymScene) {
    const c = scene.canvas;
    c.addEventListener('pointermove', (e) => {
      this.pointer = { x: e.clientX, y: e.clientY };
      this.refresh();
    });
    c.addEventListener('pointerleave', () => {
      this.pointer = null;
      this.refresh();
    });
    c.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      this.pointer = { x: e.clientX, y: e.clientY };
      this.onPrimaryDown(e);
    });
    window.addEventListener('pointerup', (e) => {
      if (e.button !== 0) return;
      // Sélection : un clic sans glisser sélectionne ; un clic glissé déplace la vue.
      const down = this.selectDown;
      this.selectDown = null;
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 5) this.select(this.scene.pickObject(e.clientX, e.clientY));
      if (!this.dragStart) return;
      this.pointer = { x: e.clientX, y: e.clientY };
      this.onPrimaryUp(e);
    });
    window.addEventListener('keydown', (e) => this.onKey(e));
    this.ui.subscribe(() => this.refreshSelection());
    game.bus.on('building:changed', () => this.scene.rebuildBuilding(this.game.state));
    game.bus.on('day:start', () => this.game.state.building.extension && this.scene.rebuildBuilding(this.game.state));
    const resync = () => {
      this.scene.syncWorld(this.game.state);
      this.dropStaleSelection();
      this.refreshSelection();
      this.refresh();
    };
    for (const ev of ['wall:built', 'wall:updated', 'wall:removed', 'zone:built', 'zone:removed', 'decor:built', 'decor:removed', 'setting:changed', 'game:loaded', 'staff:changed', 'building:changed'] as const)
      game.bus.on(ev, resync);
  }

  // ------------------------------------------------------------ API pour l'UI

  setTool(tool: ToolKind, zoneType?: ZoneType): void {
    this.dragStart = null;
    this.scene.rig.setLeftDragPan(tool === 'select');
    this.ui.set({ tool, ...(zoneType ? { zoneType } : {}), hover: null, message: null, ...(tool !== 'select' ? { selection: null } : {}), ...(tool !== 'move' && tool !== 'resize' ? { moving: null } : {}) });
    this.refresh();
  }

  /** Déplacer (ou redimensionner, pour une zone) un objet déjà construit, sans le démolir (12.13). */
  startMove(pick: Pick, mode: 'move' | 'resize' = 'move'): void {
    const s = this.game.state;
    const rot = pick.kind === 'wall' ? (s.gym.walls.find((w) => w.id === pick.id)?.rot ?? 0) : 0;
    const zone = pick.kind === 'zone' ? s.gym.zones.find((z) => z.id === pick.id) : undefined;
    this.setTool(mode, zone?.type);
    this.ui.set({ moving: pick, moveRot: rot });
    this.refresh();
  }

  /** Ce que deviendrait l'objet déplacé, posé sous le pointeur. */
  private moveSpec(p: { x: number; z: number }) {
    const { moving, moveRot } = this.ui.get();
    const s = this.game.state;
    if (!moving) return null;
    if (moving.kind === 'wall') {
      const w = s.gym.walls.find((x) => x.id === moving.id);
      return w ? { kind: 'wall' as const, id: w.id, spec: { x: snap(p.x), z: snap(p.z), rot: moveRot, width: w.width, segments: w.segments, mats: w.mats } } : null;
    }
    if (moving.kind === 'zone') {
      const z = s.gym.zones.find((x) => x.id === moving.id);
      return z ? { kind: 'zone' as const, id: z.id, spec: { type: z.type, x: snap(p.x - z.w / 2), z: snap(p.z - z.d / 2), w: z.w, d: z.d } } : null;
    }
    const d = s.gym.decor.find((x) => x.id === moving.id);
    return d ? { kind: 'decor' as const, id: d.id, spec: snapDecor(s.building, d.type, p) } : null;
  }

  updateWall(patch: Partial<WallDraft>): void {
    this.ui.set((s) => ({ wall: { ...s.wall, ...patch } }));
    this.refresh();
  }

  applyPreset(id: string): void {
    const p = WALL_PRESETS.find((x) => x.id === id);
    if (p) this.updateWall({ presetId: id, segments: structuredClone(p.segments) });
  }

  rotate(): void {
    if (this.ui.get().tool === 'move') {
      this.ui.set((s) => ({ moveRot: ((s.moveRot + 1) % 4) as Rot }));
      this.refresh();
      return;
    }
    this.updateWall({ rot: (((this.ui.get().wall.rot + 1) % 4) as Rot) });
  }

  openEditor(wallId: number): void {
    const draft = this.game.state.gym.blocs.find((b) => b.wallId === wallId && b.status === 'draft');
    this.ui.set({ editor: { wallId, blocId: draft?.id ?? null, model: null, rot: 0 }, shopOpen: false, message: null });
    this.scene.clearGhost();
  }

  updateEditor(patch: Partial<EditorState>): void {
    this.ui.set((s) => (s.editor ? { editor: { ...s.editor, ...patch } } : {}));
  }

  closeEditor(): void {
    this.ui.set({ editor: null, message: null });
  }

  setShop(open: boolean): void {
    this.ui.set({ shopOpen: open, message: null });
  }

  /** Regarder et construire à un autre niveau (11.4). */
  setViewLevel(level: number): void {
    this.scene.setViewLevel(level);
    this.ui.set({ viewLevel: this.scene.level, selection: null, hover: null });
    this.scene.setSelection(null);
    this.refresh();
  }

  /** Nouvelle partie (prestige, 12.18) : branché par main.tsx. */
  newGameHandler: ((choice: NewGameChoice) => void) | null = null;

  /** Position à l'écran d'un point de la salle (tutoriel). */
  worldToScreen(x: number, y: number, z: number): { x: number; y: number; visible: boolean } {
    return this.scene.worldToScreen(x, y, z);
  }

  /** Une fenêtre (éditeur, boutique) couvre la scène : les raccourcis 3D sont suspendus. */
  get modalOpen(): boolean {
    const s = this.ui.get();
    return s.editor !== null || s.shopOpen || s.statsOpen || s.financeOpen || s.staffOpen !== null || s.inboxOpen || s.adviceOpen || s.extensionOpen || s.agendaOpen !== null || s.settingsOpen || s.progressOpen !== null;
  }

  select(pick: Pick | null): void {
    this.ui.set({ selection: pick, message: null });
  }

  /** Exécute une commande et affiche son éventuel refus. */
  run(cmd: Parameters<Game['dispatch']>[0]): boolean {
    const res = this.game.dispatch(cmd);
    this.ui.set({ message: res.ok ? null : res.reason });
    return res.ok;
  }

  // ------------------------------------------------------------ Pointeur

  private wallSpecAt(p: { x: number; z: number }): WallSpec {
    const w = this.ui.get().wall;
    return { x: snap(p.x), z: snap(p.z), rot: w.rot, width: w.width, segments: w.segments, mats: w.mats };
  }

  private zoneSpecBetween(a: { x: number; z: number }, b: { x: number; z: number }): ZoneSpec {
    const x0 = Math.min(cell(a.x), cell(b.x));
    const z0 = Math.min(cell(a.z), cell(b.z));
    const x1 = Math.max(cell(a.x), cell(b.x)) + 0.5;
    const z1 = Math.max(cell(a.z), cell(b.z)) + 0.5;
    return { type: this.ui.get().zoneType, x: x0, z: z0, w: x1 - x0, d: z1 - z0 };
  }

  private floorAtPointer(): { x: number; z: number } | null {
    return this.pointer ? this.scene.pickFloor(this.pointer.x, this.pointer.y) : null;
  }

  /** Recalcule le fantôme et l'aperçu (coût, erreurs) sous le pointeur. */
  refresh(): void {
    const { tool } = this.ui.get();
    const state = this.game.state;
    const p = this.floorAtPointer();
    let hover: Hover | null = null;

    if (tool === 'wall' && p) {
      const spec = this.wallSpecAt(p);
      const errors = validateWallSpec(state, spec);
      const c = wallCosts(spec);
      const cost = c.wall + (spec.mats ? c.mats : 0);
      if (!errors.length && cost > state.gym.money) errors.push(`Pas assez d'argent (${formatMoney(cost)})`);
      this.scene.setGhostWall(spec, errors.length === 0);
      hover = { errors, costCents: cost, label: `Coût : ${formatMoney(cost)}` };
    } else if (tool === 'decor' && p) {
      const spec = snapDecor(state.building, 'brosses', p);
      const errors = validateDecor(state, spec);
      const cost = DECOR_DEFS[spec.type].costCents;
      if (!errors.length && cost > state.gym.money) errors.push(`Pas assez d'argent (${formatMoney(cost)})`);
      this.scene.setGhostDecor(spec, errors.length === 0);
      hover = { errors, costCents: cost, label: `${DECOR_DEFS[spec.type].label} : ${formatMoney(cost)} (contre le mur le plus proche)`, effect: L('les prises s’usent moins · propreté + (avis)', 'holds wear less · cleanliness + (reviews)') };
    } else if (tool === 'move' && p) {
      const m = this.moveSpec(p);
      if (m?.kind === 'wall') {
        const errors = validateWallSpec(state, m.spec, m.id);
        this.scene.setGhostWall(m.spec, errors.length === 0);
        hover = { errors, costCents: 0, label: L('Clique pour poser ici · R : tourner · Échap : annuler', 'Click to place here · R: rotate · Esc: cancel') };
      } else if (m?.kind === 'zone') {
        const errors = validateZone(state, m.spec, m.id);
        this.scene.setGhostZone(m.spec, errors.length === 0);
        hover = { errors, costCents: 0, label: L('Clique pour poser ici · Échap : annuler', 'Click to place here · Esc: cancel') };
      } else if (m?.kind === 'decor') {
        const errors = validateDecor(state, m.spec, m.id);
        this.scene.setGhostDecor(m.spec, errors.length === 0);
        hover = { errors, costCents: 0, label: L('Clique pour poser ici · Échap : annuler', 'Click to place here · Esc: cancel') };
      }
    } else if (tool === 'resize' && p) {
      const moving = this.ui.get().moving;
      const spec = this.zoneSpecBetween(this.dragStart ?? p, p);
      const errors = this.dragStart && moving ? validateZone(state, spec, moving.id) : [];
      this.scene.setGhostZone(spec, errors.length === 0);
      hover = {
        errors,
        costCents: 0,
        label: this.dragStart ? `${spec.w} × ${spec.d} m = ${spec.w * spec.d} m²` : L('Clique-glisse pour tracer la nouvelle taille', 'Click and drag to draw the new size'),
      };
    } else if (tool === 'zone' && p) {
      const spec = this.zoneSpecBetween(this.dragStart ?? p, p);
      const errors = this.dragStart ? validateZone(state, spec) : [];
      const cost = zoneCost(spec);
      if (this.dragStart && !errors.length && cost > state.gym.money) errors.push(`Pas assez d'argent (${formatMoney(cost)})`);
      this.scene.setGhostZone(spec, errors.length === 0);
      hover = {
        errors,
        costCents: cost,
        effect: zoneEffect(spec.type),
        label: this.dragStart
          ? `${spec.w} × ${spec.d} m = ${spec.w * spec.d} m² · ${formatMoney(cost)}`
          : `Clique-glisse pour tracer (${zoneDef(spec.type).minAreaM2} m² min.)`,
      };
    } else {
      this.scene.clearGhost();
      if (tool === 'demolish' && this.pointer) {
        const pick = this.scene.pickObject(this.pointer.x, this.pointer.y);
        const refund = pick ? this.refundFor(pick) : null;
        hover = refund === null ? null : { errors: [], costCents: -refund, label: `Démolir : +${formatMoney(refund)} remboursés` };
        this.scene.setSelection(pick ? this.rectsFor(pick) : null);
      }
    }
    this.ui.set({ hover });
  }

  private onPrimaryDown(e: PointerEvent): void {
    const { tool, wall } = this.ui.get();
    const p = this.floorAtPointer();
    if (tool === 'wall' && p) {
      if (this.run({ type: 'buildWall', spec: { ...this.wallSpecAt(p), segments: structuredClone(wall.segments) } })) this.afterPlace(e.shiftKey);
    } else if (tool === 'decor' && p) {
      if (this.run({ type: 'placeDecor', spec: snapDecor(this.game.state.building, 'brosses', p) })) this.afterPlace(e.shiftKey);
      this.refresh();
    } else if (tool === 'move' && p) {
      const m = this.moveSpec(p);
      const ok =
        m?.kind === 'wall'
          ? this.run({ type: 'moveWall', id: m.id, x: m.spec.x, z: m.spec.z, rot: m.spec.rot })
          : m?.kind === 'zone'
            ? this.run({ type: 'moveZone', id: m.id, spec: m.spec })
            : m?.kind === 'decor'
              ? this.run({ type: 'moveDecor', id: m.id, spec: m.spec })
              : false;
      if (ok && m) {
        this.setTool('select');
        this.select({ kind: m.kind, id: m.id });
      }
    } else if ((tool === 'zone' || tool === 'resize') && p) {
      this.dragStart = p;
      this.scene.canvas.setPointerCapture(e.pointerId);
      this.refresh();
    } else if (tool === 'select') {
      this.selectDown = { x: e.clientX, y: e.clientY };
    } else if (tool === 'demolish' && this.pointer) {
      const pick = this.scene.pickObject(this.pointer.x, this.pointer.y);
      if (pick) this.demolish(pick);
    }
  }

  private onPrimaryUp(e?: PointerEvent): void {
    const { tool, moving } = this.ui.get();
    if (tool === 'resize' && this.dragStart && moving) {
      const spec = this.zoneSpecBetween(this.dragStart, this.floorAtPointer() ?? this.dragStart);
      this.dragStart = null;
      if (this.run({ type: 'moveZone', id: moving.id, spec })) {
        this.setTool('select');
        this.select(moving);
      }
      this.refresh();
      return;
    }
    if (tool !== 'zone' || !this.dragStart) return;
    const p = this.floorAtPointer() ?? this.dragStart;
    const spec = this.zoneSpecBetween(this.dragStart, p);
    this.dragStart = null;
    if (this.run({ type: 'buildZone', spec })) this.afterPlace(!!e?.shiftKey);
    this.refresh();
  }

  /** Après une pose réussie, l'outil se referme (Maj maintenu : on continue à poser). */
  private afterPlace(keep: boolean): void {
    if (!keep) this.setTool('select');
  }

  private onKey(e: KeyboardEvent): void {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    const k = e.key.toLowerCase();
    if (this.modalOpen) {
      if (k === 'escape') {
        if (this.ui.get().extensionOpen) this.ui.set({ extensionOpen: false });
        else if (this.ui.get().settingsOpen) this.ui.set({ settingsOpen: false });
        else if (this.ui.get().progressOpen) this.ui.set({ progressOpen: null, message: null });
        else if (this.ui.get().agendaOpen) this.ui.set({ agendaOpen: null, message: null });
        else if (this.ui.get().inboxOpen) this.ui.set({ inboxOpen: false });
        else if (this.ui.get().adviceOpen) this.ui.set({ adviceOpen: false });
        else if (this.ui.get().staffOpen) this.ui.set({ staffOpen: null });
        else if (this.ui.get().financeOpen) this.ui.set({ financeOpen: false });
        else if (this.ui.get().statsOpen) this.ui.set({ statsOpen: false });
        else if (this.ui.get().shopOpen) this.setShop(false);
        else this.closeEditor();
      }
      return;
    }
    if (k === 'r' && (this.ui.get().tool === 'wall' || this.ui.get().tool === 'move')) this.rotate();
    else if (k === 'escape') {
      this.setTool('select');
      this.select(null);
    } else if (k === 'v') this.setTool('select');
    else if (k === 'm') this.setTool('wall');
    else if (k === 'x') this.setTool('demolish');
    else if (k === 'b') this.setTool('decor');
    else if (k === 'pageup') this.setViewLevel(this.scene.level + 1);
    else if (k === 'pagedown') this.setViewLevel(this.scene.level - 1);
    else if (k === 'delete') {
      const sel = this.ui.get().selection;
      if (sel) this.demolish(sel);
    }
  }

  // ------------------------------------------------------------ Sélection

  demolish(pick: Pick): void {
    if (pick.kind === 'wall') this.run({ type: 'demolishWall', id: pick.id });
    else if (pick.kind === 'zone') this.run({ type: 'removeZone', id: pick.id });
    else this.run({ type: 'removeDecor', id: pick.id });
  }

  refundFor(pick: Pick): number | null {
    const g = this.game.state.gym;
    if (pick.kind === 'wall') {
      const w = g.walls.find((x) => x.id === pick.id);
      return w ? refundOf(w.wallCostCents + w.matsCostCents) : null;
    }
    if (pick.kind === 'decor') {
      const d = g.decor.find((x) => x.id === pick.id);
      return d ? refundOf(d.costCents) : null;
    }
    const z = g.zones.find((x) => x.id === pick.id);
    return z ? refundOf(z.costCents) : null;
  }

  private rectsFor(pick: Pick) {
    const g = this.game.state.gym;
    if (pick.kind === 'wall') {
      const w = g.walls.find((x) => x.id === pick.id);
      return w ? [wallFootprint(w), wallMatsRect(w)] : null;
    }
    if (pick.kind === 'decor') {
      const d = g.decor.find((x) => x.id === pick.id);
      return d ? [decorRect(d)] : null;
    }
    const z = g.zones.find((x) => x.id === pick.id);
    return z ? [zoneRect(z)] : null;
  }

  private dropStaleSelection(): void {
    const sel = this.ui.get().selection;
    if (sel && this.refundFor(sel) === null) this.ui.set({ selection: null });
  }

  private refreshSelection(): void {
    if (this.ui.get().tool === 'demolish') return;
    const sel = this.ui.get().selection;
    this.scene.setSelection(sel ? this.rectsFor(sel) : null);
  }
}
