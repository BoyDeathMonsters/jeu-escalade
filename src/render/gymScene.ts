import * as THREE from 'three';
import { computeNav, wallIssues, type DecorSpec, type Rect, type WallSpec, type ZoneSpec } from '../sim/building';
import type { GameState } from '../sim/state';
import { COLOR_INFO } from '../sim/grades';
import { CameraRig } from './cameraRig';
import { PeopleLayer } from './people';
import { disposeTree, lineMat, mat, textSprite } from './materials';
import { ENV_COLORS } from './palette';
import { buildWallMesh, type GhostState } from './wallMesh';
import { buildZoneMesh } from './zoneMesh';
import { zoneLayout } from '../sim/furniture';
import { buildDecorMesh } from './decorMesh';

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
  private ghostKey = '';
  private readonly raycaster = new THREE.Raycaster();
  private readonly floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly center: THREE.Vector3;
  private readonly people: PeopleLayer;
  private elapsed = 0;

  constructor(private readonly container: HTMLElement, state: GameState) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    const b = state.building;
    this.center = new THREE.Vector3(b.widthM / 2, 0, b.depthM / 2);
    this.scene.background = new THREE.Color(ENV_COLORS.background);
    this.addLights(b.widthM, b.depthM);
    this.addBuilding(state);
    this.scene.add(this.world, this.ghost, this.selection);
    this.people = new PeopleLayer(this.scene);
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
  }

  private addBuilding(state: GameState): void {
    const { widthM: W, depthM: D, ceilingM: H, entrance } = state.building;
    const floor = new THREE.Mesh(new THREE.BoxGeometry(W, 0.1, D), mat(ENV_COLORS.concrete));
    floor.position.set(W / 2, -0.05, D / 2);
    floor.receiveShadow = true;
    this.scene.add(floor);

    const pts: number[] = [];
    for (let x = 0; x <= W + 1e-6; x += 1) pts.push(x, 0.003, 0, x, 0.003, D);
    for (let z = 0; z <= D + 1e-6; z += 1) pts.push(0, 0.003, z, W, 0.003, z);
    const grid = new THREE.LineSegments(
      new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)),
      lineMat(ENV_COLORS.gridLine, 0.45),
    );
    this.scene.add(grid);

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
      this.scene.add(full, stub);
      this.buildingWalls.push({ full, stub, normal: new THREE.Vector2(...normal) });
    };
    const ex = entrance.x;
    make([[-WALL_T, W + WALL_T]], 'x', -WALL_T / 2, [0, -1]); // fond
    make([[0, D]], 'z', -WALL_T / 2, [-1, 0]); // gauche
    make([[0, D]], 'z', W + WALL_T / 2, [1, 0]); // droite
    make([[-WALL_T, ex - DOOR_W / 2], [ex + DOOR_W / 2, W + WALL_T]], 'x', D + WALL_T / 2, [0, 1]); // façade avec porte

    const doormat = new THREE.Mesh(new THREE.BoxGeometry(DOOR_W, 0.02, 1), mat('#4a4a52'));
    doormat.position.set(ex, 0.01, D - 0.5);
    const label = textSprite('Entrée', { bg: '#1f2430', scale: 0.8 });
    label.position.set(ex, 2.6, D);
    this.scene.add(doormat, label);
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
  syncWorld(state: GameState): void {
    disposeTree(this.world);
    this.world.clear();
    const nav = computeNav(state);
    const labels = new Map(state.gym.blocs.filter((b) => b.label).map((b) => [b.id, COLOR_INFO[b.label!].hex]));
    for (const w of state.gym.walls)
      this.world.add(
        buildWallMesh(w, { id: w.id, issues: wallIssues(state, w, nav), holds: state.gym.holds.filter((h) => h.wallId === w.id), labels, closed: w.closed }),
      );
    for (const z of state.gym.zones) this.world.add(buildZoneMesh(z, { id: z.id, layout: zoneLayout(state, z) }));
    for (const d of state.gym.decor) this.world.add(buildDecorMesh(d, { id: d.id }));
  }

  setGhostDecor(spec: DecorSpec, valid: boolean): void {
    const key = JSON.stringify(['decor', spec, valid]);
    if (key === this.ghostKey) return;
    this.clearGhost();
    this.ghost.add(buildDecorMesh(spec, { ghost: valid ? 'ok' : 'bad' }));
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
  }

  setGhostZone(spec: ZoneSpec | null, valid: boolean): void {
    if (!spec) return this.clearGhost();
    const key = JSON.stringify(['zone', spec, valid]);
    if (key === this.ghostKey) return;
    this.clearGhost();
    this.ghost.add(buildZoneMesh(spec, { ghost: valid ? 'ok' : 'bad' }));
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

  pickFloor(clientX: number, clientY: number): { x: number; z: number } | null {
    this.setRay(clientX, clientY);
    const p = this.raycaster.ray.intersectPlane(this.floorPlane, new THREE.Vector3());
    return p ? { x: p.x, z: p.z } : null;
  }

  pickObject(clientX: number, clientY: number): Pick | null {
    this.setRay(clientX, clientY);
    for (const hit of this.raycaster.intersectObjects(this.world.children, true)) {
      if (hit.object instanceof THREE.Sprite || hit.object instanceof THREE.Line) continue;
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

  render(dtMs: number, state: GameState): void {
    this.rig.update(dtMs);
    this.updateCutaway();
    this.elapsed += dtMs / 1000;
    this.people.sync(state, state.time.tick * 60_000 + state.clock.carryMs, this.elapsed);
    this.renderer.render(this.scene, this.rig.camera);
  }
}
