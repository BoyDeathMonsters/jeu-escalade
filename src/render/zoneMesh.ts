import * as THREE from 'three';
import { ZONE_DEFS, type ZoneSpec, type ZoneType } from '../sim/building';
import { SEAT_HEIGHT, type Item, type ZoneLayout } from '../sim/furniture';
import { ghostMat, lineMat, mat, textSprite } from './materials';
import { ENV_COLORS, GRADE_COLORS } from './palette';
import type { GhostState } from './wallMesh';

export const ZONE_COLORS: Record<ZoneType, string> = { accueil: '#ff7a3d', vestiaire: '#2f7fd6', repos: '#3fae5a' };

/** Zone au sol (surcouche colorée + étiquette) avec son mobilier (disposition calculée par la simulation). */
export function buildZoneMesh(zone: ZoneSpec, opts: { ghost?: GhostState; id?: number; layout?: ZoneLayout } = {}): THREE.Group {
  const root = new THREE.Group();
  root.position.set(zone.x, 0, zone.z);
  if (opts.id !== undefined) root.userData.pick = { kind: 'zone', id: opts.id };
  const color = opts.ghost ? (opts.ghost === 'ok' ? '#3fae5a' : '#d6453d') : ZONE_COLORS[zone.type];

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(zone.w, zone.d), ghostMat(color, opts.ghost ? 0.4 : 0.22));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(zone.w / 2, 0.012, zone.d / 2);
  root.add(floor);
  const outline = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(
      [[0, 0], [zone.w, 0], [zone.w, zone.d], [0, zone.d]].map(([x, z]) => new THREE.Vector3(x, 0.02, z)),
    ),
    lineMat(color),
  );
  root.add(outline);
  if (opts.ghost) return root;

  const label = textSprite(ZONE_DEFS[zone.type].label, { bg: color, scale: 0.75 });
  label.position.set(zone.w / 2, 2.3, zone.d / 2);
  root.add(label);
  for (const it of opts.layout?.items ?? []) {
    const o = buildItem(it);
    o.position.set(it.x - zone.x, 0, it.z - zone.z);
    o.rotation.y = it.facing;
    root.add(o);
  }
  return root;
}

function box(w: number, h: number, d: number, color: string, x: number, y: number, z: number, parent?: THREE.Object3D): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  parent?.add(m);
  return m;
}

function cyl(rTop: number, rBot: number, h: number, color: string, x: number, y: number, z: number, parent: THREE.Object3D, seg = 8): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, seg), mat(color));
  m.position.set(x, y, z);
  m.castShadow = true;
  parent.add(m);
  return m;
}

/** Un meuble dans son repère local (centré, face vers +z). */
export function buildItem(it: Item): THREE.Group {
  const g = new THREE.Group();
  switch (it.kind) {
    case 'desk':
      desk(g, it.w);
      break;
    case 'chair':
      chair(g);
      break;
    case 'borne':
      box(0.3, 0.95, 0.3, '#46464f', 0, 0.475, 0, g);
      box(0.26, 0.2, 0.04, '#1f2430', 0, 1.0, 0.08, g).rotation.x = -0.5;
      box(0.2, 0.14, 0.01, '#5bc0be', 0, 1.0, 0.1, g).rotation.x = -0.5;
      break;
    case 'tripods':
      g.add(tripodPot());
      break;
    case 'banner':
      banner(g);
      break;
    case 'lockers':
      lockers(g, it.w);
      break;
    case 'bench':
      bench(g, it.w, it.d, !!it.cubbies);
      break;
    case 'planter':
      planter(g, it.w, it.d);
      break;
    case 'plant':
      cyl(0.22, 0.18, 0.4, '#b5643c', 0, 0.2, 0, g);
      {
        const leaves = new THREE.Mesh(new THREE.IcosahedronGeometry(0.45, 0), mat('#4f9a5a'));
        leaves.position.set(0, 0.8, 0);
        leaves.castShadow = true;
        g.add(leaves);
      }
      break;
  }
  return g;
}

/** Comptoir : côté clients vers +z (bandeau orange, terminal de paiement), côté personnel vers −z (écran, clavier, souris). */
function desk(g: THREE.Group, len: number): void {
  box(len, 1.05, 0.65, ENV_COLORS.wood, 0, 0.525, 0, g);
  box(len + 0.1, 0.05, 0.75, '#7a5536', 0, 1.075, 0, g);
  box(len * 0.92, 0.12, 0.01, '#ff7a3d', 0, 0.85, 0.33, g); // bandeau de façade
  // Poste de travail
  const screen = new THREE.Group();
  screen.position.set(-len / 4, 1.1, -0.12);
  box(0.06, 0.16, 0.06, '#46464f', 0, 0.08, 0.04, screen); // pied
  box(0.52, 0.33, 0.035, '#1f2430', 0, 0.32, 0, screen);
  box(0.47, 0.28, 0.005, '#3b6ea8', 0, 0.32, -0.02, screen); // dalle allumée, tournée vers le personnel
  g.add(screen);
  box(0.42, 0.02, 0.14, '#2b2b30', -len / 4, 1.11, -0.25, g); // clavier
  box(0.38, 0.005, 0.1, '#5a5a63', -len / 4, 1.122, -0.25, g); // touches
  box(0.06, 0.02, 0.1, '#2b2b30', -len / 4 + 0.3, 1.11, -0.25, g); // souris
  // Terminal de paiement et présentoir côté clients
  box(0.09, 0.03, 0.16, '#1f2430', len / 4, 1.115, 0.2, g).rotation.x = -0.3;
  box(0.07, 0.005, 0.06, '#5bc0be', len / 4, 1.135, 0.21, g).rotation.x = -0.3;
  for (let i = 0; i < 3; i++) box(0.09, 0.06, 0.09, ['#f5f5f5', '#f2c230', '#8a4fc8'][i]!, len / 8 + i * 0.12, 1.13, 0.02, g); // magnésie
}

function chair(g: THREE.Group): void {
  cyl(0.24, 0.24, 0.04, '#2b2b30', 0, 0.03, 0, g, 5); // piétement
  cyl(0.03, 0.03, 0.6, '#8d939b', 0, 0.35, 0, g, 6);
  box(0.44, 0.07, 0.42, '#1f2430', 0, 0.68, 0, g);
  box(0.42, 0.28, 0.06, '#1f2430', 0, 0.86, -0.22, g); // dossier (reste sous le comptoir)
}

/** Kakémono avec le tableau des couleurs de la salle. */
function banner(g: THREE.Group): void {
  box(0.62, 0.07, 0.2, '#8d939b', 0, 0.035, 0, g);
  box(0.02, 1.7, 0.02, '#8d939b', 0.27, 0.9, -0.03, g);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 1.6), new THREE.MeshStandardMaterial({ map: bannerTexture(), roughness: 0.9 }));
  face.position.set(0, 0.92, 0.0);
  face.castShadow = true;
  g.add(face);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 1.6), mat('#e9e2d4'));
  back.rotation.y = Math.PI;
  back.position.set(0, 0.92, -0.002);
  g.add(back);
}

let bannerTex: THREE.CanvasTexture | null = null;
function bannerTexture(): THREE.CanvasTexture {
  if (bannerTex) return bannerTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 352;
  const x = c.getContext('2d') as CanvasRenderingContext2D;
  x.fillStyle = '#1f2430';
  x.fillRect(0, 0, 128, 352);
  x.fillStyle = '#ff7a3d';
  x.fillRect(0, 0, 128, 54);
  x.fillStyle = '#fff';
  x.font = 'bold 22px sans-serif';
  x.textAlign = 'center';
  x.fillText('BLOC', 64, 36);
  x.font = '13px sans-serif';
  x.fillText('Les niveaux', 64, 78);
  Object.values(GRADE_COLORS).forEach((col, i) => {
    x.fillStyle = col;
    x.fillRect(22, 92 + i * 34, 84, 24);
    x.strokeStyle = '#ffffff55';
    x.strokeRect(22, 92 + i * 34, 84, 24);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  bannerTex = t;
  return t;
}

/** Pot de trépieds en libre-service (pour se filmer), ouvert : on voit l'intérieur et les pieds dedans. */
function tripodPot(): THREE.Group {
  const g = new THREE.Group();
  const inside = mat('#1f5fa8', { side: THREE.DoubleSide });
  const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.16, 0.45, 14, 1, true), mat('#2f7fd6', { side: THREE.DoubleSide }));
  bucket.position.y = 0.225;
  bucket.castShadow = true;
  g.add(bucket);
  const bottom = new THREE.Mesh(new THREE.CircleGeometry(0.16, 14), inside);
  bottom.rotation.x = -Math.PI / 2;
  bottom.position.y = 0.02;
  g.add(bottom);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.015, 4, 16), mat('#1f5fa8'));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.45;
  g.add(rim);
  // Trépieds repliés : trois pieds serrés et une rotule, posés au fond et appuyés sur le bord.
  [
    [0.07, 0.03, 0.22, 0.12],
    [-0.07, 0.05, -0.2, 0.1],
    [0.0, -0.08, 0.05, -0.22],
    [-0.03, -0.01, 0.1, 0.04],
  ].forEach(([x, z, tx, tz], i) => {
    const t = new THREE.Group();
    t.position.set(x!, 0.03, z!);
    t.rotation.set(tz!, 0, -tx!);
    const len = 0.75 + (i % 2) * 0.12;
    for (const a of [0, 2.1, 4.2]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.009, len, 5), mat('#1f2430'));
      leg.position.set(Math.cos(a) * 0.018, len / 2, Math.sin(a) * 0.018);
      t.add(leg);
    }
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 4), mat('#46464f'));
    head.position.y = len + 0.02;
    t.add(head);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.012, 0.035), mat('#46464f'));
    plate.position.y = len + 0.055;
    t.add(plate);
    g.add(t);
  });
  return g;
}

function lockers(g: THREE.Group, w: number): void {
  const n = Math.round(w / 0.55);
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + 0.275 + i * 0.55;
    box(0.52, 1.8, 0.5, i % 2 ? '#5b7fa8' : '#6a8fb8', x, 0.9, 0, g);
    box(0.44, 0.84, 0.01, i % 2 ? '#6a8fb8' : '#7a9fc6', x, 1.33, 0.255, g); // porte haute
    box(0.44, 0.78, 0.01, i % 2 ? '#6a8fb8' : '#7a9fc6', x, 0.47, 0.255, g); // porte basse
    for (const y of [1.33, 0.47]) box(0.03, 0.1, 0.02, '#d8dde3', x + 0.16, y, 0.265, g); // poignées
  }
}

/** Banc ; avec casiers, l'assise repose sur un meuble à cases (chaussons rangés dedans). */
function bench(g: THREE.Group, len: number, depth: number, cubbies: boolean): void {
  const seatY = SEAT_HEIGHT - 0.03;
  box(len, 0.06, depth, ENV_COLORS.wood, 0, seatY, 0, g);
  if (!cubbies) {
    for (const x of [-len / 2 + 0.12, len / 2 - 0.12]) box(0.06, seatY, depth - 0.08, '#7a5536', x, seatY / 2, 0, g);
    return;
  }
  const h = seatY - 0.03;
  box(len, h, 0.02, '#5a4632', 0, h / 2, -depth / 2 + 0.01, g); // fond
  box(len, 0.03, depth, '#7a5536', 0, 0.015, 0, g); // plancher
  const n = Math.max(2, Math.round(len / 0.35));
  const cw = len / n;
  for (let i = 0; i <= n; i++) box(0.025, h, depth, '#7a5536', -len / 2 + i * cw, h / 2, 0, g);
  const shoes = ['#c0392b', '#f2c230', '#2f7fd6', '#3fae5a', '#ff7a3d', '#1f2430'];
  for (let i = 0; i < n; i++)
    if ((i * 7) % 3 !== 0) {
      const x = -len / 2 + (i + 0.5) * cw;
      const col = shoes[(i * 5) % shoes.length]!;
      box(0.09, 0.08, 0.24, col, x - 0.05, 0.08, 0.02, g);
      box(0.09, 0.08, 0.24, col, x + 0.05, 0.08, 0.02, g);
    }
}

function planter(g: THREE.Group, w: number, d: number): void {
  box(w, 0.5, d, '#7a5536', 0, 0.25, 0, g);
  box(w - 0.06, 0.02, d - 0.06, '#4a3a2a', 0, 0.5, 0, g);
  const n = Math.max(2, Math.round(w / 0.6));
  for (let i = 0; i < n; i++) {
    const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22 + (i % 2) * 0.06, 0), mat(i % 2 ? '#4f9a5a' : '#3f8a4a'));
    leaf.position.set(-w / 2 + (i + 0.5) * (w / n), 0.68 + (i % 2) * 0.06, 0);
    leaf.castShadow = true;
    g.add(leaf);
  }
}
