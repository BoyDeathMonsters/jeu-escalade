import * as THREE from 'three';
import { COLOR_INFO, type GradeColor } from '../sim/grades';
import { holdModel, type HoldModel } from '../sim/holds';
import { mat } from './materials';

/**
 * Géométries de prises (formes validées en phase 0, docs/direction-artistique.html).
 * Repère d'une prise : dos à plat sur le mur (z = 0), z sort du mur, y vers le haut.
 * Les géométries sont partagées par modèle (userData.shared : à ne pas libérer).
 */

function hash(x: number, y: number, z: number, s: number): number {
  const r = (v: number) => Math.round(v * 1e4) / 1e4;
  const h = Math.sin(r(x) * 127.1 + r(y) * 311.7 + r(z) * 74.7 + s * 13.37) * 43758.5453;
  return h - Math.floor(h);
}

function jitter(geo: THREE.BufferGeometry, amt: number, seed: number): THREE.BufferGeometry {
  const p = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    p.setXYZ(i, x + (hash(x, y, z, seed) - 0.5) * amt, y + (hash(y, z, x, seed + 1) - 0.5) * amt, z + (hash(z, x, y, seed + 2) - 0.5) * amt);
  }
  return geo;
}

function flattenBack(geo: THREE.BufferGeometry, zScale = 1): THREE.BufferGeometry {
  const p = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) p.setZ(i, Math.max(0, p.getZ(i)) * zScale);
  return geo;
}

/** Profil 2D (u = sortie du mur, v) extrudé et arrondi aux extrémités. 'h' : extrusion horizontale, 'v' : verticale. */
function profile(pts: [number, number][], depth: number, orient: 'h' | 'v', bevel = 0.005): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(pts[0]![0], pts[0]![1]);
  s.splineThru(pts.slice(1).map(([u, v]) => new THREE.Vector2(u, v)));
  s.lineTo(pts[0]![0], pts[0]![1]);
  const geo = new THREE.ExtrudeGeometry(s, { depth, steps: 6, curveSegments: 6, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2 });
  geo.translate(0, 0, -depth / 2);
  const p = geo.attributes.position as THREE.BufferAttribute;
  const half = depth / 2 + bevel;
  for (let i = 0; i < p.count; i++) {
    const t = Math.min(1, Math.abs(p.getZ(i)) / half);
    const k = 0.3 + 0.7 * Math.sqrt(1 - t * t);
    p.setX(i, p.getX(i) * k);
    p.setY(i, p.getY(i) * (0.75 + 0.25 * k));
  }
  if (orient === 'h') geo.rotateY(-Math.PI / 2);
  else geo.applyMatrix4(new THREE.Matrix4().set(0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1));
  return geo;
}

function dome(r: number, w: number, h: number, d: number, seed: number, amt: number): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(r, 9, 5, 0, Math.PI * 2, 0, Math.PI / 2);
  g.rotateX(Math.PI / 2);
  g.scale(w, h, d);
  return jitter(g, amt, seed);
}

const JUG: [number, number][] = [[0, -0.065], [0.035, -0.058], [0.064, -0.025], [0.078, 0.02], [0.074, 0.05], [0.058, 0.052], [0.045, 0.025], [0.028, 0.008], [0.016, 0.03], [0.008, 0.055], [0, 0.06]];
const CRIMP: [number, number][] = [[0, -0.035], [0.018, -0.028], [0.026, -0.006], [0.028, 0.011], [0.023, 0.016], [0.01, 0.018], [0, 0.022]];
const PINCH: [number, number][] = [[0, -0.036], [0.03, -0.024], [0.058, -0.011], [0.065, 0], [0.058, 0.011], [0.03, 0.024], [0, 0.036]];

interface HoldGeo {
  body: THREE.BufferGeometry;
  /** Trou (bi-doigt, mono) : disque sombre posé sur le dessus. */
  hole?: { geo: THREE.BufferGeometry; z: number };
}

function rawGeometry(model: HoldModel, seed: number): HoldGeo {
  switch (model.type) {
    case 'bac':
      return { body: profile(JUG, 0.16, 'h') };
    case 'inversee':
      return { body: profile(JUG, 0.15, 'h').rotateZ(Math.PI) };
    case 'laterale':
      return { body: profile(JUG, 0.14, 'h').rotateZ(Math.PI / 2) };
    case 'reglette':
      return { body: profile(CRIMP, 0.12, 'h', 0.003) };
    case 'pince':
      return { body: profile(PINCH, 0.17, 'v') };
    case 'plat': {
      const g = dome(0.11, 1.2, 0.9, 0.45, seed, 0.01);
      const p = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) - p.getZ(i) * 0.5);
      return { body: g };
    }
    case 'bidoigt':
    case 'mono': {
      const g = dome(0.075, 1.1, 0.9, 0.6, seed, 0.006);
      const hole = new THREE.CircleGeometry(0.018, 12);
      hole.scale(model.type === 'mono' ? 0.7 : 1.5, model.type === 'mono' ? 0.7 : 0.65, 1);
      return { body: g, hole: { geo: hole, z: 0 } };
    }
    case 'macro': {
      const g = new THREE.IcosahedronGeometry(0.2, 1);
      g.scale(1.25, 0.9, 1);
      return { body: flattenBack(jitter(g, 0.05, seed), 0.45) };
    }
    case 'pied': {
      const g = new THREE.IcosahedronGeometry(0.035, 0);
      g.scale(1.3, 0.8, 1);
      return { body: flattenBack(jitter(g, 0.01, seed), 0.6) };
    }
  }
}

const geoCache = new Map<string, HoldGeo>();

/** Géométrie à la taille réelle du modèle, dos sur le mur, centrée sur la vis. */
export function holdGeometry(modelId: string): HoldGeo {
  const cached = geoCache.get(modelId);
  if (cached) return cached;
  const model = holdModel(modelId);
  const seed = [...modelId].reduce((a, c) => a + c.charCodeAt(0), 0);
  const g = rawGeometry(model, seed);
  g.body.computeBoundingBox();
  const b = g.body.boundingBox as THREE.Box3;
  const span = Math.max(b.max.x - b.min.x, b.max.y - b.min.y);
  const k = model.widthCm / 100 / span;
  g.body.translate(-(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, -b.min.z);
  g.body.scale(k, k, k);
  g.body.computeVertexNormals();
  g.body.computeBoundingBox();
  g.body.userData.shared = true;
  if (g.hole) {
    g.hole.geo.scale(k, k, 1);
    g.hole.z = (g.body.boundingBox as THREE.Box3).max.z + 0.001;
    g.hole.geo.userData.shared = true;
  }
  geoCache.set(modelId, g);
  return g;
}

/** Une prise prête à poser (repère local de la prise). */
export function buildHoldMesh(modelId: string, color: GradeColor, opacity = 1): THREE.Group {
  const g = holdGeometry(modelId);
  const root = new THREE.Group();
  const isWhite = color === 'blanc';
  const fade = opacity < 1 ? { transparent: true, opacity, depthWrite: false } : {};
  const body = new THREE.Mesh(g.body, mat(COLOR_INFO[color].hex, { roughness: isWhite ? 0.95 : 0.8, ...fade }));
  body.castShadow = true;
  root.add(body);
  if (g.hole) {
    const hole = new THREE.Mesh(g.hole.geo, mat('#141414', fade));
    hole.position.z = g.hole.z;
    root.add(hole);
  }
  return root;
}
