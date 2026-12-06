import * as THREE from 'three';
import { computeNav, wallIssues, type DecorSpec, type Rect, type WallSpec, type ZoneSpec } from '../sim/building';
import type { GameState } from '../sim/state';
import { COLOR_INFO } from '../sim/grades';
import { CameraRig } from './cameraRig';
import { PeopleLayer } from './people';
import { disposeTree, lineMat, mat, textSprite } from './materials';
import { ENV_COLORS } from './palette';
import { buildWallMesh, type GhostState } from './wallMesh';
import { animateBoard, buildZoneMesh } from './zoneMesh';
import { batchStatic } from './batch';
import { FLOORS, floorHeight, LEVEL_STRIDE, levelCount, levelOfZ, levelRect, stairsOf } from '../sim/levels';
import { zoneLayout } from '../sim/furniture';
import { buildDecorMesh } from './decorMesh';
import { MoneyFx } from './moneyFx';

export type Pick = { kind: 'wall' | 'zone' | 'decor'; id: number };

interface BuildingWall {
  full: THREE.Object3D;
  stub: THREE.Object3D;
  normal: THREE.Vector2;
}

const WALL_T = 0.2;
const STUB_H = 0.35;
const DOOR_W = 2;

/**
 * Scène 3D de la salle : bâtiment (murs masqués côté caméra), pans, tapis, zones,
 * fantômes de construction et sélection. Repère : x = largeur, z = profondeur, y = hauteur, 1 unité = 1 m.
 */

export class GymScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly rig: CameraRig;
  private readonly world = new THREE.Group();
  private readonly ghost = new THREE.Group();
  private readonly selection = new THREE.Group();
  private buildingWalls: BuildingWall[] = [];
  private readonly buildingGroup = new THREE.Group();
  private sun: THREE.DirectionalLight | null = null;
  private ghostKey = '';
  private readonly raycaster = new THREE.Raycaster();
  private readonly floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private center: THREE.Vector3;
  private readonly people: PeopleLayer;
  private elapsed = 0;
  private boards: { obj: THREE.Object3D; zoneId: number }[] = [];
  private readonly money: MoneyFx;
  /** Étages (11.4) : le niveau regardé ; chaque niveau est un groupe décalé en hauteur. */
  private viewLevel = 0;
  private levelGroups: THREE.Group[] = [];
  private floorH = 4.85;

  constructor(private readonly container: HTMLElement, state: GameState) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    const b = state.building;
    this.center = new THREE.Vector3(b.widthM / 2, 0, b.depthM / 2);
    this.scene.background = new THREE.Color(ENV_COLORS.background);
    this.addLights(b.widthM, b.depthM);
    this.addBuilding(state);
    this.scene.add(this.buildingGroup, this.world, this.ghost, this.selection);
    this.people = new PeopleLayer(this.scene);
    this.money = new MoneyFx(this.scene);
    this.rig = new CameraRig(this.renderer.domElement, { minX: 0, maxX: b.widthM, minZ: 0, maxZ: b.depthM });

    new ResizeObserver(() => this.resize()).observe(container);
    this.resize();
    this.syncWorld(state);
  }

  get canvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  // ------------------------------------------------------------ Décor fixe

  private addLights(W: number, D: number): void {
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xb8a990, 1.7));
    const sun = new THREE.DirectionalLight(0xfff3e0, 2);
    sun.position.set(W / 2 + 8, 16, D / 2 + 10);
    sun.target.position.set(W / 2, 0, D / 2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const r = Math.max(W, D);
    Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 60 });
    sun.shadow.bias = -0.0005;
    this.scene.add(sun, sun.target);
    this.sun = sun;
  }

  /** Le bâtiment a changé (agrandissement) : murs, sol, lumière et limites de la caméra. */
  rebuildBuilding(state: GameState): void {
    disposeTree(this.buildingGroup);
    this.buildingGroup.clear();
    this.buildingWalls = [];
    const b = state.building;
    this.center = new THREE.Vector3(b.widthM / 2, 0, b.depthM / 2);
    if (this.sun) {
      const W = b.widthM + 10;
      this.sun.position.set(b.widthM / 2 + 8, 16, b.depthM / 2 + 10);
      this.sun.target.position.set(b.widthM / 2, 0, b.depthM / 2);
      const r = Math.max(W, b.depthM);
      Object.assign(this.sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r });
      this.sun.shadow.camera.updateProjectionMatrix();
    }
    this.addBuilding(state);
    this.rig.setBounds({ minX: 0, maxX: b.widthM + (b.extension ? 10 : 0), minZ: 0, maxZ: b.depthM });
  }

  private addBuilding(state: GameState): void {
    const { widthM: W, depthM: D, ceilingM: H, entrance } = state.building;
    const floor = new THREE.Mesh(new THREE.BoxGeometry(W, 0.1, D), mat(ENV_COLORS.concrete));
    floor.position.set(W / 2, -0.05, D / 2);
    floor.receiveShadow = true;
    this.buildingGroup.add(floor);

    const pts: number[] = [];
    for (let x = 0; x <= W + 1e-6; x += 1) pts.push(x, 0.003, 0, x, 0.003, D);
    for (let z = 0; z <= D + 1e-6; z += 1) pts.push(0, 0.003, z, W, 0.003, z);
    const grid = new THREE.LineSegments(
      new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)),
      lineMat(ENV_COLORS.gridLine, 0.45),
    );
    this.buildingGroup.add(grid);

    // Quatre murs du bâtiment ; chacun a une version basse (« cutaway ») affichée quand il cache la salle.
    const wallMat = mat(ENV_COLORS.wall);
    const make = (segments: [number, number][], axis: 'x' | 'z', fixed: number, normal: [number, number]) => {
      const full = new THREE.Group();
      const stub = new THREE.Group();
      for (const [a, b] of segments) {
        const len = b - a;
        for (const [group, h] of [[full, H], [stub, STUB_H]] as const) {
          const geo = axis === 'x' ? new THREE.BoxGeometry(len, h, WALL_T) : new THREE.BoxGeometry(WALL_T, h, len);
          const m = new THREE.Mesh(geo, wallMat);
          if (axis === 'x') m.position.set(a + len / 2, h / 2, fixed);
          else m.position.set(fixed, h / 2, a + len / 2);
          m.castShadow = m.receiveShadow = true;
          group.add(m);
        }
      }
      this.buildingGroup.add(full, stub);
      this.buildingWalls.push({ full, stub, normal: new THREE.Vector2(...normal) });
    };
    const ex = entrance.x;
    make([[-WALL_T, W + WALL_T]], 'x', -WALL_T / 2, [0, -1]); // fond
    make([[0, D]], 'z', -WALL_T / 2, [-1, 0]); // gauche
    make([[0, D]], 'z', W + WALL_T / 2, [1, 0]); // droite
    make([[-WALL_T, ex - DOOR_W / 2], [ex + DOOR_W / 2, W + WALL_T]], 'x', D + WALL_T / 2, [0, 1]); // façade avec porte

    const doormat = new THREE.Mesh(new THREE.BoxGeometry(DOOR_W, 0.02, 1), mat('#4a4a52'));
    doormat.position.set(ex, 0.01, D - 0.5);
    // Le nom de la salle sur le tapis d'entrée (lisible en entrant)
    this.doormatName = '';
    this.doormatTop = new THREE.Mesh(new THREE.PlaneGeometry(DOOR_W - 0.1, 0.9), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95 }));
    this.doormatTop.rotation.x = -Math.PI / 2;
    this.doormatTop.position.set(ex, 0.025, D - 0.5);
    this.doormatTop.receiveShadow = true;
    this.updateDoormat(state.gym.name);
    this.buildingGroup.add(this.doormatTop);
    const label = textSprite('Entrée', { bg: '#1f2430', scale: 0.8 });
    label.position.set(ex, 2.6, D);
    this.buildingGroup.add(doormat, label);
    if (state.building.extension) this.buildingGroup.add(constructionSite(state));
  }

  /** Masque les murs du bâtiment situés entre la caméra et la salle. */
  private updateCutaway(): void {
    const cam = this.rig.camera.position;
    const off = new THREE.Vector2(cam.x - this.center.x, cam.z - this.center.z);
    for (const w of this.buildingWalls) {
      const hide = w.normal.dot(off) > 0;
      w.full.visible = !hide;
      w.stub.visible = hide;
    }
  }

  // ------------------------------------------------------------ Contenu de la salle

  /** Reconstruit pans et zones depuis l'état (appelé après chaque modification). */
  private colorblind = false;
  private lastState: GameState | null = null;

  /** Aide daltonisme (10.4) : lettre de la couleur sous la prise de départ de chaque bloc. */
  setColorblind(on: boolean): void {
    if (on === this.colorblind) return;
    this.colorblind = on;
    if (this.lastState) this.syncWorld(this.lastState);
  }

  private lang = 'fr';

  /** Langue (10.4) : les étiquettes de la scène sont redessinées. */
  setLang(lang: string): void {
    if (lang === this.lang) return;
    this.lang = lang;
    if (this.lastState) this.syncWorld(this.lastState);
  }

  /** Groupe d'un niveau : il remonte de L étages et ramène le plan virtuel (z + L × 100) à sa place. */
  private levelGroup(L: number): THREE.Group {
    const g = new THREE.Group();
    g.position.set(0, L * this.floorH, -L * LEVEL_STRIDE);
    g.userData.levelIndex = L;
    return g;
  }

  /** Change le niveau regardé : on voit celui-ci et ceux du dessous ; la caméra suit en hauteur. */
  setViewLevel(level: number): void {
    const b = this.lastState?.building;
    const max = b ? levelCount(b) - 1 : 0;
    const L = Math.max(0, Math.min(max, level));
    const dy = (L - this.viewLevel) * this.floorH;
    this.viewLevel = L;
    this.rig.controls.target.y += dy;
    this.rig.camera.position.y += dy;
    this.floorPlane.constant = -L * this.floorH;
    this.applyLevelVisibility();
  }

  get level(): number {
    return this.viewLevel;
  }

  private applyLevelVisibility(): void {
    this.levelGroups.forEach((g, i) => (g.visible = i <= this.viewLevel));
  }

  syncWorld(state: GameState): void {
    this.lastState = state;
    disposeTree(this.world);
    this.world.clear();
    this.floorH = floorHeight(state.building);
    this.levelGroups = Array.from({ length: levelCount(state.building) }, (_, L) => this.levelGroup(L));
    this.world.add(...this.levelGroups);
    const put = (o: THREE.Object3D) => (this.levelGroups[levelOfZ(o.position.z)] ?? this.levelGroups[0]!).add(o);
    for (let L = 1; L < this.levelGroups.length; L++) this.levelGroups[L]!.add(buildFloorShell(state, L));
    const nav = computeNav(state);
    const labels = new Map(state.gym.blocs.filter((b) => b.label).map((b) => [b.id, COLOR_INFO[b.label!].hex]));
    const LETTERS: Record<string, string> =
      this.lang === 'en'
        ? { jaune: 'Y', vert: 'G', bleu: 'B', rouge: 'R', noir: 'K', violet: 'P', blanc: 'W' }
        : { jaune: 'J', vert: 'V', bleu: 'B', rouge: 'R', noir: 'N', violet: 'Vi', blanc: 'Bc' };
    const letters = this.colorblind ? new Map(state.gym.blocs.map((b) => [b.id, LETTERS[b.label ?? b.color] ?? '?'])) : undefined;
    for (const w of state.gym.walls)
      put(buildWallMesh(w, { id: w.id, issues: wallIssues(state, w, nav), holds: state.gym.holds.filter((h) => h.wallId === w.id), labels, closed: w.closed, letters }));
    for (const z of state.gym.zones) put(buildZoneMesh(z, { id: z.id, layout: zoneLayout(state, z) }));
    for (const d of state.gym.decor) put(buildDecorMesh(d, { id: d.id }));
    this.boards = [];
    this.world.traverse((o) => {
      if (o.userData.boardZone !== undefined) this.boards.push({ obj: o, zoneId: o.userData.boardZone as number });
    });
    // Décor fixe fusionné par matériau (12.17) : beaucoup moins d'appels de dessin, niveau par niveau
    for (const g of this.levelGroups) g.add(batchStatic(g));
    if (this.viewLevel > this.levelGroups.length - 1) this.setViewLevel(this.levelGroups.length - 1);
    this.applyLevelVisibility();
  }

  /** Les fantômes et la sélection se placent au niveau de ce qu'ils montrent. */
  private placeOverlay(group: THREE.Group, z: number): void {
    const L = levelOfZ(z);
    group.position.set(0, L * this.floorH, -L * LEVEL_STRIDE);
  }

  setGhostDecor(spec: DecorSpec, valid: boolean): void {
    const key = JSON.stringify(['decor', spec, valid]);
    if (key === this.ghostKey) return;
    this.clearGhost();
    this.ghost.add(buildDecorMesh(spec, { ghost: valid ? 'ok' : 'bad' }));
    this.placeOverlay(this.ghost, spec.z);
    this.ghostKey = key;
  }

  setGhostWall(spec: WallSpec | null, valid: boolean): void {
    if (!spec) return this.clearGhost();
    const state: GhostState = valid ? 'ok' : 'bad';
    const key = JSON.stringify(['wall', spec.width, spec.segments, spec.mats, state]);
    if (key !== this.ghostKey) {
      this.clearGhost();
      this.ghost.add(buildWallMesh(spec, { ghost: state }));
      this.ghostKey = key;
    }
    const g = this.ghost.children[0] as THREE.Object3D;
    g.position.set(spec.x, 0, spec.z);
    g.rotation.y = (spec.rot * Math.PI) / 2;
    this.placeOverlay(this.ghost, spec.z);
  }

  setGhostZone(spec: ZoneSpec | null, valid: boolean): void {
    if (!spec) return this.clearGhost();
    const key = JSON.stringify(['zone', spec, valid]);
    if (key === this.ghostKey) return;
    this.clearGhost();
    let layout: ReturnType<typeof zoneLayout> | undefined;
    try {
      layout = this.lastState ? zoneLayout(this.lastState, spec) : undefined;
    } catch {
      layout = undefined; // zone trop petite pour ses meubles : pas d'aperçu
    }
    this.ghost.add(buildZoneMesh(spec, { ghost: valid ? 'ok' : 'bad', layout }));
    this.placeOverlay(this.ghost, spec.z);
    this.ghostKey = key;
  }

  clearGhost(): void {
    disposeTree(this.ghost);
    this.ghost.clear();
    this.ghostKey = '';
  }

  /** Cadre jaune autour des rectangles au sol de l'objet sélectionné. */
  setSelection(rects: Rect[] | null): void {
    disposeTree(this.selection);
    this.selection.clear();
    if (rects?.[0]) this.placeOverlay(this.selection, rects[0].minZ);
    for (const r of rects ?? []) {
      const y = 0.04;
      const g = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(r.minX, y, r.minZ),
        new THREE.Vector3(r.maxX, y, r.minZ),
        new THREE.Vector3(r.maxX, y, r.maxZ),
        new THREE.Vector3(r.minX, y, r.maxZ),
      ]);
      this.selection.add(new THREE.LineLoop(g, lineMat('#ffd23f')));
    }
  }

  // ------------------------------------------------------------ Pointeur

  private setRay(clientX: number, clientY: number): void {
    const r = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.rig.camera);
  }

  /** Position à l'écran d'un point de la salle (tutoriel : flèche vers un endroit du sol). */
  worldToScreen(x: number, y: number, z: number): { x: number; y: number; visible: boolean } {
    const L = levelOfZ(z);
    const v = new THREE.Vector3(x, y + L * this.floorH, z - L * LEVEL_STRIDE).project(this.rig.camera);
    const r = this.canvas.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height, visible: Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1 };
  }

  pickFloor(clientX: number, clientY: number): { x: number; z: number } | null {
    this.setRay(clientX, clientY);
    const p = this.raycaster.ray.intersectPlane(this.floorPlane, new THREE.Vector3());
    return p ? { x: p.x, z: p.z + this.viewLevel * LEVEL_STRIDE } : null;
  }

  pickObject(clientX: number, clientY: number): Pick | null {
    this.setRay(clientX, clientY);
    for (const hit of this.raycaster.intersectObjects(this.world.children, true)) {
      if (hit.object instanceof THREE.Sprite || hit.object instanceof THREE.Line) continue;
      // Seuls les objets du niveau regardé se sélectionnent
      let lv: THREE.Object3D | null = hit.object;
      while (lv && lv.userData.levelIndex === undefined) lv = lv.parent;
      if (lv && lv.userData.levelIndex !== this.viewLevel) continue;
      let o: THREE.Object3D | null = hit.object;
      while (o && !o.userData.pick) o = o.parent;
      if (o) return o.userData.pick as Pick;
    }
    return null;
  }

  // ------------------------------------------------------------ Boucle

  private resize(): void {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w === 0 || h === 0) return;
    this.renderer.setSize(w, h);
    this.rig.resize(w, h);
  }

  /** Billets qui volent à un endroit de la salle (paiement d'un client, construction). */
  moneyFx(x: number, z: number, cents: number): void {
    this.money.spawn(x, z - levelOfZ(z) * LEVEL_STRIDE, cents);
  }

  /** Qualité graphique (10.4) : haute = ombres et pleine résolution ; basse = pour les petits PC. */
  setQuality(q: 'haute' | 'basse'): void {
    const high = q === 'haute';
    if (this.renderer.shadowMap.enabled !== high) {
      this.renderer.shadowMap.enabled = high;
      this.scene.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        if (m) for (const x of Array.isArray(m) ? m : [m]) x.needsUpdate = true;
      });
    }
    this.renderer.setPixelRatio(high ? Math.min(window.devicePixelRatio, 1.5) : 1);
    this.resize();
  }

  private doormatTop: THREE.Mesh | null = null;
  private doormatName = '';

  private updateDoormat(name: string): void {
    if (!this.doormatTop || name === this.doormatName) return;
    this.doormatName = name;
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 288;
    const g = c.getContext('2d') as CanvasRenderingContext2D;
    g.fillStyle = '#34343c';
    g.fillRect(0, 0, 512, 288);
    g.strokeStyle = '#ff7a3d';
    g.lineWidth = 10;
    g.strokeRect(14, 14, 484, 260);
    g.fillStyle = '#f5f1e8';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    let size = 88;
    do g.font = `800 ${size}px "Segoe UI", system-ui, sans-serif`;
    while (g.measureText(name.toUpperCase()).width > 440 && --size > 18);
    g.fillText(name.toUpperCase(), 256, 132);
    g.font = '600 34px "Segoe UI", system-ui, sans-serif';
    g.fillStyle = '#ff9a5c';
    g.fillText('BIENVENUE', 256, 222);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const m = this.doormatTop.material as THREE.MeshStandardMaterial;
    m.map?.dispose();
    m.map = tex;
    m.needsUpdate = true;
  }

  render(dtMs: number, state: GameState): void {
    this.updateDoormat(state.gym.name);
    this.rig.update(dtMs);
    this.updateCutaway();
    this.elapsed += dtMs / 1000;
    for (const b of this.boards) {
      const z = state.gym.zones.find((x) => x.id === b.zoneId);
      if (z) animateBoard(b.obj, z.type, z.board?.angle ?? 40, z.board?.problem ?? 1, dtMs);
    }
    this.people.sync(state, state.time.tick * 60_000 + state.clock.carryMs, this.elapsed, this.viewLevel);
    this.money.update(dtMs / 1000, this.rig.camera, this.container.clientHeight);
    this.renderer.render(this.scene, this.rig.camera);
  }
}

/**
 * Un étage (11.4) dans le repère de son groupe (plan virtuel) : la dalle percée des trémies d'escalier,
 * son quadrillage, et un garde-corps tout autour (on voit l'intérieur depuis la caméra iso).
 */
function buildFloorShell(state: GameState, L: number): THREE.Group {
  const g = new THREE.Group();
  g.userData.noBatch = true;
  const b = state.building;
  const r = levelRect(b, L)!;
  const shape = new THREE.Shape();
  shape.moveTo(r.minX, r.minZ);
  shape.lineTo(r.maxX, r.minZ);
  shape.lineTo(r.maxX, r.maxZ);
  shape.lineTo(r.minX, r.maxZ);
  shape.closePath();
  for (const z of state.gym.zones.filter((x) => x.type === 'escalier' && levelOfZ(x.z) === L - 1)) {
    const h = stairsOf(z).hole;
    const hole = new THREE.Path();
    hole.moveTo(h.minX, h.minZ);
    hole.lineTo(h.minX, h.maxZ);
    hole.lineTo(h.maxX, h.maxZ);
    hole.lineTo(h.maxX, h.minZ);
    hole.closePath();
    shape.holes.push(hole);
  }
  const slabGeo = new THREE.ExtrudeGeometry(shape, { depth: FLOORS.slabM, bevelEnabled: false });
  // La forme est dessinée dans (x, z) : on la couche à plat, le dessus à y = 0
  slabGeo.rotateX(Math.PI / 2);
  const slab = new THREE.Mesh(slabGeo, mat(ENV_COLORS.concrete));
  slab.receiveShadow = true;
  g.add(slab);
  const pts: number[] = [];
  for (let x = r.minX; x <= r.maxX + 1e-6; x += 1) pts.push(x, 0.004, r.minZ, x, 0.004, r.maxZ);
  for (let z = r.minZ; z <= r.maxZ + 1e-6; z += 1) pts.push(r.minX, 0.004, z, r.maxX, 0.004, z);
  g.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)), lineMat(ENV_COLORS.gridLine, 0.45)));
  const rail = mat(ENV_COLORS.wall);
  const W = r.maxX - r.minX;
  const D = r.maxZ - r.minZ;
  for (const [w, d, x, z] of [
    [W, WALL_T, r.minX + W / 2, r.minZ - WALL_T / 2],
    [W, WALL_T, r.minX + W / 2, r.maxZ + WALL_T / 2],
    [WALL_T, D, r.minX - WALL_T / 2, r.minZ + D / 2],
    [WALL_T, D, r.maxX + WALL_T / 2, r.minZ + D / 2],
  ] as const) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, STUB_H, d), rail);
    m.position.set(x, STUB_H / 2, z);
    m.castShadow = m.receiveShadow = true;
    g.add(m);
  }
  const label = textSprite(`Étage ${L}`, { bg: '#1f2430', scale: 0.8 });
  label.position.set(r.minX + 1.2, 1.6, r.minZ + 0.5);
  g.add(label);
  return g;
}

/** Chantier d'agrandissement : la cellule voisine, palissade et engins, derrière le mur est. */
function constructionSite(state: GameState): THREE.Group {
  const b = state.building;
  const ext = b.extension!;
  const g = new THREE.Group();
  const x0 = b.widthM + 0.2;
  const add = 10;
  const ground = new THREE.Mesh(new THREE.BoxGeometry(add, 0.08, b.depthM), mat('#b9ae98'));
  ground.position.set(x0 + add / 2, -0.04, b.depthM / 2);
  g.add(ground);
  const n = Math.round((add + b.depthM) / 1.2);
  for (let i = 0; i < n; i++) {
    const t = i / n;
    const onFront = t < add / (add + b.depthM);
    const x = onFront ? x0 + (t * (add + b.depthM)) : x0 + add;
    const z = onFront ? b.depthM : b.depthM - (t * (add + b.depthM) - add);
    const panel = new THREE.Mesh(new THREE.BoxGeometry(onFront ? 1.15 : 0.05, 1.8, onFront ? 0.05 : 1.15), mat(i % 2 ? '#f2c230' : '#2b2b30'));
    panel.position.set(x, 0.9, z);
    g.add(panel);
  }
  const pile = new THREE.Mesh(new THREE.ConeGeometry(1.4, 1.2, 7), mat('#a8a08c'));
  pile.position.set(x0 + 3, 0.6, 3);
  const pallet = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.8, 1.2), mat('#a87a4f'));
  pallet.position.set(x0 + 6.5, 0.4, 5);
  const mixer = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.7, 1.2, 8), mat('#ff7a3d'));
  mixer.position.set(x0 + 5, 0.9, 8);
  mixer.rotation.z = 0.5;
  g.add(pile, pallet, mixer);
  const days = Math.max(0, ext.readyDay - state.time.day);
  const label = textSprite(`🚧 Travaux : encore ${days} j`, { bg: '#f2c230', scale: 0.9 });
  label.position.set(x0 + add / 2, 3, b.depthM / 2);
  g.add(label);
  return g;
}
