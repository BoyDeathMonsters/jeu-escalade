import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { profileMetrics, profilePoints, type Wall } from '../sim/building';
import type { GradeColor } from '../sim/grades';
import { holdModel, holdRadius, insertLocal, type InsertRef } from '../sim/holds';
import type { HoldRole, PlacedHold } from '../sim/setting';
import { buildHoldMesh } from './holdMesh';
import { disposeTree, mat, textSprite } from './materials';
import { ENV_COLORS } from './palette';
import { buildWallMesh, HOLD_VISUAL_SCALE } from './wallMesh';

/** Ce que le pointeur vise sur le pan : une prise, ou un point d'un segment (repère du segment). */
export interface WallHit {
  holdId: number | null;
  seg: number | null;
  /** Position sur la largeur (centrée) et depuis le bas du segment. */
  u: number;
  sLocal: number;
}

export interface EditorSceneState {
  wall: Wall;
  holds: PlacedHold[];
  focusBlocId: number | null;
  labels?: Map<number, string>;
  hoverHoldId: number | null;
  hoverInsert: InsertRef | null;
  ghost: { ref: InsertRef; model: string; rot: number; color: GradeColor; valid: boolean } | null;
  /** Ouverture guidée (12.7) : prises prévues, en transparence. */
  guides?: { ref: InsertRef; model: string; color: GradeColor }[];
}

export interface EditorHandlers {
  onHover(hit: WallHit | null): void;
  onClick(hit: WallHit | null): void;
  onContext(hit: WallHit | null): void;
  onRotate(delta: number, hit: WallHit | null): void;
}

const RING_MATS = new Map<string, THREE.MeshBasicMaterial>();

const BADGES: Partial<Record<HoldRole, { t: string; c: string }>> = {
  start: { t: 'D', c: '#2c8a45' },
  top: { t: 'T', c: '#ff7a3d' },
  foot: { t: 'P', c: '#6b6f7a' },
};

/** Point d'un insert sur la face du pan (repère du pan posé à l'origine) et orientation du segment. */
export function insertFrame(wall: Wall, ref: InsertRef): { point: THREE.Vector3; angle: number; up: THREE.Vector3; normal: THREE.Vector3 } {
  const pts = profilePoints(wall.segments);
  const seg = wall.segments[ref.seg] as { angle: number };
  const p0 = pts[ref.seg] as { v: number; y: number };
  const a = (seg.angle * Math.PI) / 180;
  const { u, s } = insertLocal(wall.width, ref.ix, ref.iy);
  return {
    point: new THREE.Vector3(u, p0.y + s * Math.cos(a), p0.v + s * Math.sin(a)),
    angle: a,
    up: new THREE.Vector3(0, Math.cos(a), Math.sin(a)),
    normal: new THREE.Vector3(0, -Math.sin(a), Math.cos(a)),
  };
}

/**
 * Vue 3D de l'éditeur de pan : le pan seul, vu de face, avec ses vrais angles (dévers, toit).
 * Clic gauche = outil · molette enfoncée (ou clic droit) glissée = tourner · molette = zoom · Maj + molette = tourner la prise.
 */
export class WallEditorView {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(38, 1, 0.05, 100);
  private readonly controls: OrbitControls;
  private readonly wallGroup = new THREE.Group();
  private readonly overlay = new THREE.Group();
  private readonly raycaster = new THREE.Raycaster();
  private wall: Wall | null = null;
  private wallKey = '';
  private fitKey = '';
  private raf = 0;
  private rightDown: { x: number; y: number } | null = null;
  private readonly resizeObs: ResizeObserver;

  constructor(private readonly container: HTMLElement, private readonly handlers: EditorHandlers) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(this.renderer.domElement);
    this.scene.background = new THREE.Color('#efe7d8');
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xb8a990, 1.8));
    const sun = new THREE.DirectionalLight(0xfff3e0, 1.6);
    sun.position.set(3, 8, 10);
    this.scene.add(sun);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), mat(ENV_COLORS.concrete));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.01;
    this.scene.add(floor, this.wallGroup, this.overlay);

    const c = new OrbitControls(this.camera, this.renderer.domElement);
    c.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.ROTATE };
    c.enableDamping = true;
    c.minDistance = 1;
    c.maxDistance = 25;
    c.minPolarAngle = 0.15;
    c.maxPolarAngle = Math.PI * 0.62;
    c.minAzimuthAngle = -1.3;
    c.maxAzimuthAngle = 1.3;
    this.controls = c;

    const dom = this.renderer.domElement;
    dom.addEventListener('pointermove', (e) => this.handlers.onHover(this.hit(e)));
    dom.addEventListener('pointerleave', () => this.handlers.onHover(null));
    dom.addEventListener('pointerdown', (e) => {
      if (e.button === 0) this.handlers.onClick(this.hit(e));
      if (e.button === 2) this.rightDown = { x: e.clientX, y: e.clientY };
    });
    dom.addEventListener('pointerup', (e) => {
      // Clic droit sans glisser = retirer ; avec glisser = tourner la caméra.
      if (e.button === 2 && this.rightDown && Math.hypot(e.clientX - this.rightDown.x, e.clientY - this.rightDown.y) < 5)
        this.handlers.onContext(this.hit(e));
      this.rightDown = null;
    });
    dom.addEventListener('contextmenu', (e) => e.preventDefault());
    dom.addEventListener(
      'wheel',
      (e) => {
        if (!e.shiftKey) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        this.handlers.onRotate(e.deltaY > 0 ? 15 : -15, this.hit(e));
      },
      { capture: true, passive: false },
    );

    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(container);
    this.resize();
    const loop = () => {
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  private resize(): void {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Cadre la caméra face au pan, un peu en contrebas pour voir sous les dévers et les toits. */
  resetCamera(): void {
    if (!this.wall) return;
    const { height, vMax } = profileMetrics(this.wall.segments);
    const W = this.wall.width;
    const target = new THREE.Vector3(0, height * 0.55, vMax * 0.45);
    const fov = (this.camera.fov * Math.PI) / 180;
    const fitH = Math.max(height + 0.6, (W + 0.8) / Math.max(this.camera.aspect, 0.3));
    const dist = (fitH / 2 / Math.tan(fov / 2)) * 1.05 + vMax * 0.5;
    this.controls.target.copy(target);
    // À hauteur d'yeux d'un ouvreur posé sur les tapis : on voit le dessous des dévers et des toits.
    this.camera.position.set(W * 0.12, Math.min(1.7, height * 0.3) + vMax * 0.15, vMax + dist);
    this.controls.update();
  }

  update(s: EditorSceneState): void {
    this.wall = s.wall;
    const key = JSON.stringify([s.wall.width, s.wall.segments, s.wall.mats, s.holds, s.focusBlocId, [...(s.labels ?? [])]]);
    if (key !== this.wallKey) {
      disposeTree(this.wallGroup);
      this.wallGroup.clear();
      this.wallGroup.add(buildWallMesh({ ...s.wall, x: 0, z: 0, rot: 0 }, { holds: s.holds, focusBlocId: s.focusBlocId, labels: s.labels }));
      this.wallKey = key;
    }
    const fit = JSON.stringify([s.wall.id, s.wall.width, s.wall.segments]);
    if (fit !== this.fitKey) {
      this.fitKey = fit;
      this.resetCamera();
    }

    disposeTree(this.overlay);
    this.overlay.clear();
    for (const h of s.holds) {
      const badge = h.blocId === s.focusBlocId ? BADGES[h.role] : undefined;
      if (!badge && h.id !== s.hoverHoldId) continue;
      const f = insertFrame(s.wall, h);
      const r = holdRadius(holdModel(h.model)) * HOLD_VISUAL_SCALE;
      if (badge) {
        const sp = textSprite(badge.t, { bg: badge.c, scale: 0.28 });
        sp.position.copy(f.point).addScaledVector(f.up, r + 0.07).addScaledVector(f.normal, 0.08);
        this.overlay.add(sp);
      }
      if (h.id === s.hoverHoldId) this.overlay.add(this.ring(f, r + 0.04, '#ffd23f'));
    }
    for (const gd of s.guides ?? []) {
      const f = insertFrame(s.wall, gd.ref);
      const g = this.oriented(f);
      const m = buildHoldMesh(gd.model, gd.color, 0.6);
      m.scale.setScalar(HOLD_VISUAL_SCALE);
      g.add(m);
      this.overlay.add(g);
      this.overlay.add(this.ring(f, holdRadius(holdModel(gd.model)) * HOLD_VISUAL_SCALE + 0.05, '#ffffff'));
    }
    if (s.hoverInsert && !s.ghost) this.overlay.add(this.ring(insertFrame(s.wall, s.hoverInsert), 0.035, '#ff7a3d'));
    if (s.ghost) {
      const f = insertFrame(s.wall, s.ghost.ref);
      const g = this.oriented(f);
      const m = buildHoldMesh(s.ghost.model, s.ghost.color, 0.55);
      m.rotation.z = (-s.ghost.rot * Math.PI) / 180;
      m.scale.setScalar(HOLD_VISUAL_SCALE);
      g.add(m);
      this.overlay.add(g);
      if (!s.ghost.valid) this.overlay.add(this.ring(f, holdRadius(holdModel(s.ghost.model)) * HOLD_VISUAL_SCALE + 0.04, '#d6453d'));
    }
  }

  private oriented(f: ReturnType<typeof insertFrame>): THREE.Group {
    const g = new THREE.Group();
    g.position.copy(f.point);
    g.rotation.x = f.angle;
    return g;
  }

  private ring(f: ReturnType<typeof insertFrame>, r: number, color: string): THREE.Group {
    const g = this.oriented(f);
    let material = RING_MATS.get(color);
    if (!material) RING_MATS.set(color, (material = new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true })));
    const m = new THREE.Mesh(new THREE.RingGeometry(r, r + 0.015, 28), material);
    m.position.z = 0.012;
    m.renderOrder = 5;
    g.add(m);
    return g;
  }

  /** Lance un rayon depuis le pointeur : prise touchée, ou point sur un panneau. */
  private hit(e: MouseEvent): WallHit | null {
    if (!this.wall) return null;
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const pts = profilePoints(this.wall.segments);
    for (const h of this.raycaster.intersectObjects(this.wallGroup.children, true)) {
      let o: THREE.Object3D | null = h.object;
      while (o && o.userData.holdId === undefined && o.userData.segment === undefined) o = o.parent;
      if (!o) continue;
      if (o.userData.holdId !== undefined) {
        const held = o.userData.holdId as number;
        return { holdId: held, seg: null, u: 0, sLocal: 0 };
      }
      const seg = o.userData.segment as number;
      const p0 = pts[seg] as { v: number; y: number };
      const a = ((this.wall.segments[seg] as { angle: number }).angle * Math.PI) / 180;
      const p = h.point;
      return { holdId: null, seg, u: p.x, sLocal: (p.z - p0.v) * Math.sin(a) + (p.y - p0.y) * Math.cos(a) };
    }
    return null;
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.resizeObs.disconnect();
    this.controls.dispose();
    disposeTree(this.wallGroup);
    disposeTree(this.overlay);
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
