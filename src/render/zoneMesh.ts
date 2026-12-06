import * as THREE from 'three';
import balance from '../data/balance.json';
import { FLOORS } from '../sim/levels';
import { type ZoneSpec, type ZoneType, zoneDef } from '../sim/building';
import { SEAT_HEIGHT, type Item, type ZoneLayout } from '../sim/furniture';
import { ANNEXES } from '../sim/annexes';
import { BOARD_D, BOARD_FOOT_BACK, BOARD_W, boardDef, boardGrid, boardProblem } from '../sim/board';
import { ghostMat, lineMat, mat, textSprite } from './materials';
import { ENV_COLORS, GRADE_COLORS } from './palette';
import type { GhostState } from './wallMesh';

const BASE_COLORS: Record<string, string> = { accueil: '#ff7a3d', vestiaire: '#2f7fd6', repos: '#3fae5a' };
export function zoneColor(type: ZoneType): string {
  return BASE_COLORS[type] ?? ANNEXES[type]?.color ?? '#8d939b';
}

/** Zone au sol (surcouche colorée + étiquette) avec son mobilier (disposition calculée par la simulation). */
export function buildZoneMesh(zone: ZoneSpec, opts: { ghost?: GhostState; id?: number; layout?: ZoneLayout } = {}): THREE.Group {
  const root = new THREE.Group();
  root.position.set(zone.x, 0, zone.z);
  if (opts.id !== undefined) root.userData.pick = { kind: 'zone', id: opts.id };
  const color = opts.ghost ? (opts.ghost === 'ok' ? '#3fae5a' : '#d6453d') : zoneColor(zone.type);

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
  if (zone.type === 'escalier') root.add(buildStairs(zone, opts.ghost));
  if (opts.ghost) {
    // Aperçu (12.11) : les meubles en transparence, comme ils seront posés
    for (const it of opts.layout?.items ?? []) {
      const o = it.prefab === 'board' ? buildBoard(zone) : buildItem(it);
      o.position.set(it.x - zone.x, 0, it.z - zone.z);
      o.rotation.y = it.facing;
      o.traverse((m) => {
        const mesh = m as THREE.Mesh;
        if (!mesh.isMesh) return;
        const src = mesh.material as THREE.MeshStandardMaterial;
        const g = src.clone();
        g.transparent = true;
        g.opacity = 0.45;
        g.depthWrite = false;
        mesh.material = g;
        mesh.castShadow = false;
      });
      root.add(o);
    }
    return root;
  }

  const label = textSprite(zoneDef(zone.type).label, { bg: color, scale: 0.75 });
  label.position.set(zone.w / 2, 2.3, zone.d / 2);
  root.add(label);
  for (const it of opts.layout?.items ?? []) {
    const o = it.prefab === 'board' ? buildBoard(zone) : buildItem(it);
    if (it.prefab === 'board') o.userData.boardZone = opts.id;
    o.position.set(it.x - zone.x, 0, it.z - zone.z);
    o.rotation.y = it.facing;
    root.add(o);
  }
  return root;
}

/** Escalier (11.3) : une volée de marches qui monte jusqu'à l'étage, avec une rampe. */
function buildStairs(zone: ZoneSpec, ghost?: GhostState): THREE.Group {
  const g = new THREE.Group();
  const H = balance.building.ceilingM + FLOORS.slabM;
  const alongZ = zone.d >= zone.w;
  const len = alongZ ? zone.d : zone.w;
  const wid = (alongZ ? zone.w : zone.d) - 0.1;
  const n = Math.max(8, Math.round(len / 0.28));
  const step = len / n;
  const m = ghost ? ghostMat(ghost === 'ok' ? '#3fae5a' : '#d6453d', 0.5) : mat('#b8b2a6');
  const rail = ghost ? m : mat('#2a2d35');
  for (let i = 0; i < n; i++) {
    const h = ((i + 1) * H) / n;
    const b = new THREE.Mesh(new THREE.BoxGeometry(alongZ ? wid : step, h, alongZ ? step : wid), m);
    const t = (i + 0.5) * step;
    b.position.set(alongZ ? zone.w / 2 : t, h / 2, alongZ ? t : zone.d / 2);
    b.castShadow = b.receiveShadow = !ghost;
    g.add(b);
  }
  // Rampe des deux côtés, en pente
  for (const side of [-1, 1]) {
    const r = new THREE.Mesh(new THREE.BoxGeometry(alongZ ? 0.05 : Math.hypot(len, H), 0.05, alongZ ? Math.hypot(len, H) : 0.05), rail);
    const off = side * (wid / 2);
    r.position.set(alongZ ? zone.w / 2 + off : len / 2, H / 2 + 0.95, alongZ ? len / 2 : zone.d / 2 + off);
    if (alongZ) r.rotation.x = -Math.atan2(H, len);
    else r.rotation.z = Math.atan2(H, len);
    g.add(r);
  }
  return g;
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
    case 'prefab':
      prefab(g, it.prefab ?? '');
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

// ---------------------------------------------------------------- Objets des annexes (7.1)

function icosa(r: number, color: string, x: number, y: number, z: number, g: THREE.Group): void {
  const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), mat(color));
  m.position.set(x, y, z);
  m.castShadow = true;
  g.add(m);
}

/** Objets de la bibliothèque, dessinés dans leur repère (centrés, face vers +z). */
function prefab(g: THREE.Group, name: string): void {
  switch (name) {
    case 'counter': {
      box(2.2, 1.05, 0.6, '#6b4f3a', 0, 0.525, 0, g);
      box(2.3, 0.05, 0.7, '#3b2416', 0, 1.075, 0, g);
      box(0.25, 0.35, 0.25, '#8d939b', -0.7, 1.27, -0.1, g); // machine à café
      box(0.06, 0.12, 0.06, '#f5f5f5', -0.45, 1.16, 0.05, g); // tasses
      box(0.06, 0.12, 0.06, '#f5f5f5', -0.36, 1.16, 0.05, g);
      for (const x of [-0.6, 0, 0.6]) {
        cyl(0.17, 0.17, 0.05, '#1f2430', x, 0.75, 0.7, g, 10); // tabourets hauts
        cyl(0.03, 0.03, 0.72, '#8d939b', x, 0.37, 0.7, g, 6);
      }
      break;
    }
    case 'tableSet':
      cyl(0.42, 0.42, 0.04, '#a87a4f', 0, 0.74, 0, g, 12);
      cyl(0.04, 0.04, 0.72, '#46464f', 0, 0.37, 0, g, 6);
      cyl(0.04, 0.04, 0.16, '#f5f5f5', 0.12, 0.84, 0.05, g, 8); // tasse
      for (const [x, z] of [[-0.6, 0], [0.6, 0], [0, 0.6]] as const) {
        cyl(0.17, 0.17, 0.05, '#ff7a3d', x, 0.45, z, g, 10);
        cyl(0.03, 0.03, 0.44, '#8d939b', x, 0.22, z, g, 6);
      }
      break;
    case 'rack': {
      for (const x of [-0.7, 0.7]) box(0.06, 1.8, 0.06, '#2b2b30', x, 0.9, 0, g);
      box(1.5, 0.05, 0.05, '#c0c4ca', 0, 1.35, 0.05, g); // barre
      for (const x of [-0.62, 0.62]) cyl(0.2, 0.2, 0.05, '#1f2430', x, 1.35, 0.05, g, 12).rotation.z = Math.PI / 2;
      box(1.4, 0.12, 0.5, '#46464f', 0, 0.06, 0.15, g); // plateforme
      for (let i = 0; i < 4; i++) box(0.12, 0.12, 0.12, '#1f2430', -0.5 + i * 0.33, 0.3, -0.25, g); // kettlebells
      break;
    }
    case 'bike':
      box(0.12, 0.5, 1.0, '#2b2b30', 0, 0.3, 0, g);
      cyl(0.28, 0.28, 0.06, '#46464f', 0, 0.4, 0.45, g, 12).rotation.z = Math.PI / 2;
      box(0.22, 0.06, 0.3, '#1f2430', 0, 0.85, -0.25, g); // selle
      box(0.5, 0.05, 0.05, '#8d939b', 0, 1.0, 0.35, g); // guidon
      box(0.05, 0.4, 0.05, '#8d939b', 0, 0.8, 0.35, g);
      break;
    case 'mat':
      box(0.8, 0.02, 1.9, '#5bc0be', 0, 0.01, 0, g);
      break;
    case 'shelf': {
      box(1.2, 1.8, 0.45, '#e9e2d4', 0, 0.9, 0, g);
      const colors = ['#d6453d', '#2f7fd6', '#f2c230', '#3fae5a', '#8a4fc8', '#ff7a3d'];
      for (let r = 0; r < 4; r++)
        for (let c = 0; c < 5; c++) box(0.16, 0.12, 0.2, colors[(r * 5 + c) % colors.length]!, -0.45 + c * 0.22, 0.3 + r * 0.42, 0.15, g); // chaussons, magnésie
      break;
    }
    case 'kidsWall': {
      box(2.4, 1.6, 0.12, '#f2c230', 0, 0.8, -0.18, g);
      const colors = ['#d6453d', '#2f7fd6', '#3fae5a', '#8a4fc8', '#ff7a3d'];
      for (let i = 0; i < 14; i++) icosa(0.07, colors[i % colors.length]!, -1.05 + ((i * 0.37) % 2.1), 0.25 + ((i * 0.53) % 1.25), -0.08, g);
      box(2.4, 0.15, 0.5, '#2f7fd6', 0, 0.075, 0.1, g); // petit tapis
      break;
    }
    case 'toys':
      box(0.35, 0.35, 0.35, '#d6453d', -0.18, 0.175, -0.15, g);
      box(0.3, 0.3, 0.3, '#3fae5a', 0.2, 0.15, 0.1, g);
      box(0.25, 0.25, 0.25, '#2f7fd6', -0.1, 0.475, -0.15, g);
      icosa(0.16, '#f2c230', 0.2, 0.45, 0.1, g);
      break;
    case 'board': {
      // Pan d'entraînement à 40° : contreplaqué sombre et prises qui s'allument
      const panel = new THREE.Group();
      panel.position.set(0, 0, -0.6);
      panel.rotation.x = (40 * Math.PI) / 180;
      box(2.6, 2.8, 0.06, '#2b2b30', 0, 1.4, 0, panel);
      const lights = ['#3fae5a', '#2f7fd6', '#e86a92', '#f2c230'];
      for (let r = 0; r < 9; r++)
        for (let c = 0; c < 8; c++) {
          const lit = (r * 7 + c * 3) % 5 === 0;
          const m = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.03, 6), lit ? new THREE.MeshBasicMaterial({ color: lights[(r + c) % 4] }) : mat('#5a5a63'));
          m.rotation.x = Math.PI / 2;
          m.position.set(-1.1 + c * 0.31, 0.25 + r * 0.3, 0.05);
          panel.add(m);
        }
      g.add(panel);
      box(2.6, 0.25, 1.5, '#26406b', 0, 0.125, 0.0, g); // tapis
      for (const x of [-1.25, 1.25]) box(0.06, 2.1, 0.06, '#8d939b', x, 1.05, -0.65, g);
      break;
    }
    case 'sauna': {
      const wood = '#c69a63';
      box(2.0, 2.1, 0.08, wood, 0, 1.05, -0.96, g); // fond
      for (const x of [-0.96, 0.96]) box(0.08, 2.1, 2.0, wood, x, 1.05, 0, g);
      box(2.0, 0.08, 2.0, '#a87a4f', 0, 2.14, 0, g); // toit
      box(1.2, 2.1, 0.08, wood, -0.4, 1.05, 0.96, g); // façade
      box(0.6, 1.9, 0.04, '#9fd3e0', 0.6, 0.95, 0.97, g); // porte vitrée
      box(1.8, 0.08, 0.5, '#a87a4f', 0, 0.45, -0.6, g); // banc
      box(0.4, 0.5, 0.4, '#46464f', 0.6, 0.25, -0.1, g); // poêle
      for (let i = 0; i < 4; i++) icosa(0.06, '#6a6e75', 0.5 + (i % 2) * 0.15, 0.55, -0.15 + Math.floor(i / 2) * 0.12, g);
      break;
    }
    case 'plant':
      cyl(0.2, 0.16, 0.4, '#b5643c', 0, 0.2, 0, g);
      icosa(0.4, '#4f9a5a', 0, 0.75, 0, g);
      break;
  }
}

// ---------------------------------------------------------------- Board LED en taille réelle

const LED_COLORS = { start: '#3fae5a', hand: '#2f7fd6', top: '#e86a92', foot: '#f2c230' } as const;
const ledMats = new Map<string, THREE.Material>();
function ledMat(color: string | null): THREE.Material {
  const k = color ?? 'off';
  let m = ledMats.get(k);
  if (!m) {
    m = color ? new THREE.MeshBasicMaterial({ color }) : mat('#4a4a52');
    ledMats.set(k, m);
  }
  return m;
}

export interface BoardParts {
  pivot: THREE.Group;
  leds: THREE.Mesh[];
  struts: { mesh: THREE.Mesh; base: THREE.Vector3; top: THREE.Vector3 }[];
  problem: number;
}

/**
 * Panneau de 3,6 × 3,6 m sur un pied de 30 cm, articulé en bas : l'angle est animé par la scène.
 * Vérins entre les poteaux arrière et le dos du panneau ; boîtier de commande au bord des tapis.
 */
function buildBoard(zone: ZoneSpec): THREE.Group {
  const def = boardDef(zone.type)!;
  const g = new THREE.Group();
  const vFoot = -BOARD_D / 2 + BOARD_FOOT_BACK;
  const W = def.widthM;
  // Tapis
  box(BOARD_W, 0.3, BOARD_D / 2 - vFoot, '#26406b', 0, 0.15, (vFoot + BOARD_D / 2) / 2, g);
  // Pied fixe
  box(W, def.kickerM, 0.06, '#2b2b30', 0, def.kickerM / 2, vFoot - 0.03, g);
  // Structure arrière
  for (const x of [-BOARD_W / 2 + 0.05, BOARD_W / 2 - 0.05]) box(0.1, 4.3, 0.1, '#8d939b', x, 2.15, vFoot - 0.45, g);
  box(BOARD_W, 0.1, 0.1, '#8d939b', 0, 4.25, vFoot - 0.45, g);
  // Panneau articulé
  const pivot = new THREE.Group();
  pivot.position.set(0, def.kickerM, vFoot);
  box(W, def.lengthM, 0.06, '#1f2430', 0, def.lengthM / 2, -0.03, pivot);
  box(W + 0.08, 0.08, 0.1, '#8d939b', 0, def.lengthM, -0.05, pivot);
  const leds: THREE.Mesh[] = [];
  const geo = new THREE.IcosahedronGeometry(0.045, 0);
  geo.scale(1.2, 1, 0.55);
  for (const p of boardGrid(def)) {
    const m = new THREE.Mesh(geo, ledMat(null));
    m.position.set(p.u, p.s, 0.025);
    pivot.add(m);
    leds.push(m);
  }
  g.add(pivot);
  // Vérins (recalculés à chaque image selon l'angle)
  const struts = [-1.5, 1.5].map((x) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1, 6), mat('#c0c4ca'));
    g.add(mesh);
    return { mesh, base: new THREE.Vector3(x, 3.9, vFoot - 0.45), top: new THREE.Vector3(x, def.lengthM * 0.85, -0.08) };
  });
  // Boîtier de commande sur son poteau, au bord des tapis, écran tourné vers le grimpeur
  const cx = 1.55;
  const cz = BOARD_D / 2 - 0.12;
  box(0.08, 1.3, 0.08, '#46464f', cx, 0.65, cz, g);
  box(0.42, 0.3, 0.1, '#1f2430', cx, 1.35, cz - 0.02, g).rotation.x = -0.35;
  box(0.34, 0.22, 0.01, '#5bc0be', cx, 1.36, cz - 0.08, g).rotation.x = -0.35;
  g.userData.boardParts = { pivot, leds, struts, problem: -1 } satisfies BoardParts;
  return g;
}

/** Met la board à jour : l'angle glisse vers la valeur choisie au boîtier, les LED suivent le bloc tiré. */
export function animateBoard(g: THREE.Object3D, type: string, angle: number, problem: number, dt: number): void {
  const parts = g.userData.boardParts as BoardParts | undefined;
  const def = boardDef(type);
  if (!parts || !def) return;
  const target = (angle * Math.PI) / 180;
  const cur = parts.pivot.rotation.x;
  const step = (dt / 1000) * 0.25; // ~15° par seconde : le vérin fait son travail
  parts.pivot.rotation.x = Math.abs(target - cur) < step ? target : cur + Math.sign(target - cur) * step;
  if (parts.problem !== problem) {
    parts.problem = problem;
    const pb = boardProblem(def, problem);
    const color = new Map<number, string>();
    for (const i of pb.feet) color.set(i, LED_COLORS.foot);
    for (const i of pb.hands) color.set(i, LED_COLORS.hand);
    for (const i of pb.start) color.set(i, LED_COLORS.start);
    color.set(pb.top, LED_COLORS.top);
    parts.leds.forEach((m, i) => (m.material = ledMat(color.get(i) ?? null)));
  }
  parts.pivot.updateMatrix();
  for (const st of parts.struts) {
    const top = st.top.clone().applyMatrix4(parts.pivot.matrix);
    const mid = st.base.clone().add(top).multiplyScalar(0.5);
    st.mesh.position.copy(mid);
    st.mesh.scale.set(1, st.base.distanceTo(top), 1);
    st.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), top.clone().sub(st.base).normalize());
  }
}
