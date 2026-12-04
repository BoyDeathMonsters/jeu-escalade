import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export interface Bounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/**
 * Caméra iso orthographique, façon jeu de gestion :
 * - clic gauche glissé : déplacement (en mode Sélection ; les autres outils gardent le clic gauche)
 * - molette enfoncée glissée (ou clic droit glissé) : rotation · molette : zoom
 * - ZQSD / WASD / flèches : déplacement · A / E : rotation de 45°
 */
export class CameraRig {
  readonly camera: THREE.OrthographicCamera;
  readonly controls: OrbitControls;
  private keys = new Set<string>();
  private readonly viewHeight = 22; // mètres visibles verticalement au zoom 1

  constructor(dom: HTMLElement, private bounds: Bounds) {
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
    const cx = (bounds.minX + bounds.maxX) / 2;
    const cz = (bounds.minZ + bounds.maxZ) / 2;
    this.camera.position.set(cx + 18, 17, cz + 18);

    const c = new OrbitControls(this.camera, dom);
    c.target.set(cx, 0, cz);
    c.enableDamping = true;
    c.dampingFactor = 0.12;
    c.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.ROTATE };
    c.screenSpacePanning = false; // le déplacement reste au ras du sol
    c.minPolarAngle = THREE.MathUtils.degToRad(25);
    c.maxPolarAngle = THREE.MathUtils.degToRad(70);
    c.minZoom = 0.5;
    c.maxZoom = 10; // assez près pour lire les prises
    c.zoomToCursor = true;
    c.update();
    this.controls = c;

    dom.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => this.onKey(e, true));
    window.addEventListener('keyup', (e) => this.onKey(e, false));
    window.addEventListener('blur', () => this.keys.clear());
  }

  setBounds(b: Bounds): void {
    this.bounds = b;
  }

  /** Le clic gauche déplace la vue seulement quand aucun outil de construction ne l'utilise. */
  setLeftDragPan(enabled: boolean): void {
    this.controls.mouseButtons.LEFT = enabled ? THREE.MOUSE.PAN : null;
  }

  private onKey(e: KeyboardEvent, down: boolean): void {
    if (e.target instanceof HTMLInputElement || document.body.classList.contains('modal-open')) {
      this.keys.clear();
      return;
    }
    const k = e.key.toLowerCase();
    if (down && !e.repeat && (k === 'a' || k === 'e')) this.rotate(k === 'a' ? 45 : -45);
    if (down) this.keys.add(k);
    else this.keys.delete(k);
  }

  /** Tourne la caméra autour de la cible (degrés). */
  rotate(deg: number): void {
    const offset = this.camera.position.clone().sub(this.controls.target);
    offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(deg));
    this.camera.position.copy(this.controls.target).add(offset);
  }

  resize(width: number, height: number): void {
    const a = width / height;
    const h = this.viewHeight / 2;
    Object.assign(this.camera, { left: -h * a, right: h * a, top: h, bottom: -h });
    this.camera.updateProjectionMatrix();
  }

  update(dtMs: number): void {
    const has = (...ks: string[]) => ks.some((k) => this.keys.has(k));
    const fwd = (has('z', 'w', 'arrowup') ? 1 : 0) - (has('s', 'arrowdown') ? 1 : 0);
    const right = (has('d', 'arrowright') ? 1 : 0) - (has('q', 'arrowleft') ? 1 : 0);
    if (fwd || right) {
      const dir = new THREE.Vector3();
      this.camera.getWorldDirection(dir);
      dir.y = 0;
      dir.normalize();
      const side = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0));
      const speed = (12 / this.camera.zoom) * (dtMs / 1000); // m/s
      const move = dir.multiplyScalar(fwd * speed).add(side.multiplyScalar(right * speed));
      this.camera.position.add(move);
      this.controls.target.add(move);
    }
    this.clampTarget();
    this.controls.update();
  }

  /** La cible ne sort pas du bâtiment (avec une petite marge). */
  private clampTarget(): void {
    const t = this.controls.target;
    const m = 2;
    const x = THREE.MathUtils.clamp(t.x, this.bounds.minX - m, this.bounds.maxX + m);
    const z = THREE.MathUtils.clamp(t.z, this.bounds.minZ - m, this.bounds.maxZ + m);
    if (x !== t.x || z !== t.z || t.y !== 0) {
      const d = new THREE.Vector3(x - t.x, -t.y, z - t.z);
      t.add(d);
      this.camera.position.add(d);
    }
  }
}
