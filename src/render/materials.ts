import * as THREE from 'three';
import { tr } from '../ui/i18n';

const cache = new Map<string, THREE.Material>();

/** Matériau low-poly partagé (facettes visibles). Ne pas disposer : il est réutilisé. */
export function mat(color: string, extra: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  const key = `std|${color}|${JSON.stringify(extra)}`;
  let m = cache.get(key) as THREE.MeshStandardMaterial | undefined;
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: 0.88, metalness: 0, flatShading: true, ...extra });
    cache.set(key, m);
  }
  return m;
}

/** Matériau translucide (fantômes de construction, surcouches de zones). */
export function ghostMat(color: string, opacity = 0.45): THREE.MeshBasicMaterial {
  const key = `ghost|${color}|${opacity}`;
  let m = cache.get(key) as THREE.MeshBasicMaterial | undefined;
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
    cache.set(key, m);
  }
  return m;
}

export function lineMat(color: string, opacity = 1): THREE.LineBasicMaterial {
  const key = `line|${color}|${opacity}`;
  let m = cache.get(key) as THREE.LineBasicMaterial | undefined;
  if (!m) {
    m = new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity });
    cache.set(key, m);
  }
  return m;
}

/** Libère géométries et textures propres à un groupe (les matériaux partagés sont conservés). */
export function disposeTree(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.geometry && !mesh.geometry.userData.shared) mesh.geometry.dispose();
    if (o instanceof THREE.Sprite) {
      o.material.map?.dispose();
      o.material.dispose();
    }
  });
}

/** Étiquette texte toujours face à la caméra. */
export function textSprite(fr: string, { bg = '#1f2430', fg = '#ffffff', scale = 0.9 } = {}): THREE.Sprite {
  const text = tr(fr);
  const pad = 18;
  const font = '600 44px "Segoe UI", system-ui, sans-serif';
  const probe = document.createElement('canvas').getContext('2d') as CanvasRenderingContext2D;
  probe.font = font;
  const w = Math.ceil(probe.measureText(text).width) + pad * 2;
  const h = 72;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  g.fillStyle = bg;
  g.beginPath();
  g.roundRect(0, 0, w, h, 20);
  g.fill();
  g.font = font;
  g.fillStyle = fg;
  g.textBaseline = 'middle';
  g.fillText(text, pad, h / 2 + 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
  s.scale.set((w / h) * 0.5 * scale, 0.5 * scale, 1);
  s.renderOrder = 10;
  return s;
}
