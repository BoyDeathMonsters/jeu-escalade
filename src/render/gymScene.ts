import * as THREE from 'three';
import balance from '../data/balance.json';
import { CameraRig } from './cameraRig';
import { ENV_COLORS } from './palette';

/**
 * Scène 3D de la salle. Pour l'instant : le hangar vide (sol en béton quadrillé au mètre,
 * deux murs du bâtiment). Le repère : x = largeur, z = profondeur, y = hauteur, 1 unité = 1 m,
 * origine au coin du bâtiment.
 */
export class GymScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly rig: CameraRig;

  constructor(private readonly container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    const { widthM: W, depthM: D, ceilingM: H } = balance.building;
    this.scene.background = new THREE.Color(ENV_COLORS.background);
    this.addLights(W, D);
    this.addBuilding(W, D, H);
    this.rig = new CameraRig(this.renderer.domElement, { minX: 0, maxX: W, minZ: 0, maxZ: D });

    new ResizeObserver(() => this.resize()).observe(container);
    this.resize();
  }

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

  private addBuilding(W: number, D: number, H: number): void {
    const mat = (color: string) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, flatShading: true });

    const floor = new THREE.Mesh(new THREE.BoxGeometry(W, 0.1, D), mat(ENV_COLORS.concrete));
    floor.position.set(W / 2, -0.05, D / 2);
    floor.receiveShadow = true;
    floor.name = 'floor';
    this.scene.add(floor);

    // Quadrillage au mètre (non carré : LineSegments sur mesure)
    const pts: number[] = [];
    for (let x = 0; x <= W + 1e-6; x += 1) pts.push(x, 0.002, 0, x, 0.002, D);
    for (let z = 0; z <= D + 1e-6; z += 1) pts.push(0, 0.002, z, W, 0.002, z);
    const grid = new THREE.LineSegments(
      new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)),
      new THREE.LineBasicMaterial({ color: ENV_COLORS.gridLine, transparent: true, opacity: 0.45 }),
    );
    grid.name = 'grid';
    this.scene.add(grid);

    // Murs du bâtiment au fond et à gauche (les deux autres restent ouverts pour la vue iso)
    const T = 0.2;
    const back = new THREE.Mesh(new THREE.BoxGeometry(W + T, H, T), mat(ENV_COLORS.wall));
    back.position.set(W / 2 - T / 2, H / 2, -T / 2);
    const left = new THREE.Mesh(new THREE.BoxGeometry(T, H, D), mat(ENV_COLORS.wall));
    left.position.set(-T / 2, H / 2, D / 2);
    for (const w of [back, left]) {
      w.castShadow = w.receiveShadow = true;
      this.scene.add(w);
    }
  }

  private resize(): void {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w === 0 || h === 0) return;
    this.renderer.setSize(w, h);
    this.rig.resize(w, h);
  }

  render(dtMs: number): void {
    this.rig.update(dtMs);
    this.renderer.render(this.scene, this.rig.camera);
  }
}
