import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { profilePoints, wallFrame, wallMatsRect, type Rect, type Wall } from '../sim/building';
import { BEHAVIOUR, blocSpot, moodOf, type Client, type Mood } from '../sim/clients';
import { deskStaffSpots, furnitureRects, SEAT_HEIGHT, type Seat } from '../sim/furniture';
import { proDef, PROS } from '../sim/pros';
import { reservedWalls } from '../sim/agenda';
import { onShift } from '../sim/staff';
import { isOpen } from '../sim/time';
import { boardDef, boardGrid, boardMatsRect, boardProblem, boardWall } from '../sim/board';
import { insertLocal } from '../sim/holds';
import { pointAlong } from '../sim/nav';
import { floorHeight, LEVEL_STRIDE, levelOfZ } from '../sim/levels';
import type { GameState } from '../sim/state';
import { textSprite } from './materials';

/** Bonshommes des clients (style validé en phase 0) et leurs animations. */

const SKINS = ['#f1c7a5', '#c68a5e', '#8d5a3b', '#e9b48a', '#d9a27a'];
const SHIRTS = ['#3fae5a', '#ff7a3d', '#8a4fc8', '#2f7fd6', '#d6453d', '#f2c230', '#9c6b3f', '#5bc0be', '#e86a92']; // pas de noir : c'est la tenue du personnel
const PANTS = ['#2d3a55', '#46464f', '#1f2430', '#6b4f3a', '#3b5b45'];
const HAIRS = ['#6b3f1f', '#1b1b1b', '#c9a35b', '#3b2416', '#8a8a8a', '#b5643c'];
const SHOES = ['#c0392b', '#f2c230', '#2f7fd6', '#3fae5a', '#ff7a3d'];
/** Distance minimale affichée entre deux bonshommes (m). */
const SPACING = 0.75;
const MOOD_COLORS: Record<Mood, string> = { content: '#7fd18b', bof: '#ffc562', frustre: '#ff7b6b' };

interface Person {
  root: THREE.Group;
  body: THREE.Group;
  legs: THREE.Group[];
  arms: THREE.Group[];
  head: THREE.Group;
  bubble: THREE.Sprite;
  label: THREE.Sprite | null;
  labelText: string;
  /** Lueur autour d'un pro, couleur de sa rareté. */
  glow?: THREE.Sprite;
  /** Position lissée affichée (pour écarter les bonshommes qui se chevauchent). */
  shown: THREE.Vector2 | null;
  /** Dans un escalier : étages montés (fraction ; négatif en descendant). */
  lift?: number;
}

const bubbleTextures = new Map<Mood, THREE.CanvasTexture>();
function bubbleTexture(mood: Mood): THREE.CanvasTexture {
  const cached = bubbleTextures.get(mood);
  if (cached) return cached;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(64, 56, 54, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.moveTo(50, 100);
  g.lineTo(78, 100);
  g.lineTo(64, 126);
  g.closePath();
  g.fill();
  g.fillStyle = MOOD_COLORS[mood];
  g.beginPath();
  g.arc(64, 56, 46, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = g.strokeStyle = '#1f2430';
  g.lineWidth = 7;
  g.lineCap = 'round';
  g.beginPath();
  g.arc(48, 46, 6, 0, Math.PI * 2);
  g.arc(80, 46, 6, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  if (mood === 'content') g.arc(64, 62, 20, 0.15 * Math.PI, 0.85 * Math.PI);
  if (mood === 'bof') {
    g.moveTo(46, 76);
    g.lineTo(82, 76);
  }
  if (mood === 'frustre') {
    g.arc(64, 90, 20, 1.2 * Math.PI, 1.8 * Math.PI);
    g.moveTo(38, 32);
    g.lineTo(56, 40);
    g.moveTo(90, 32);
    g.lineTo(72, 40);
  }
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  bubbleTextures.set(mood, t);
  return t;
}

const geo = {
  limb: new THREE.CapsuleGeometry(0.08, 0.5, 2, 6),
  arm: new THREE.CapsuleGeometry(0.058, 0.4, 2, 6),
  torso: new THREE.CapsuleGeometry(0.19, 0.32, 3, 8),
  shoe: new THREE.BoxGeometry(0.14, 0.09, 0.26),
  bag: new THREE.CylinderGeometry(0.07, 0.06, 0.1, 7),
  shoulder: new THREE.SphereGeometry(0.085, 7, 5),
  head: new THREE.IcosahedronGeometry(0.2, 1),
  hair: new THREE.SphereGeometry(0.21, 9, 6, 0, Math.PI * 2, 0, Math.PI / 2.1),
  eye: new THREE.SphereGeometry(0.025, 6, 4),
  logo: new THREE.PlaneGeometry(0.3, 0.115),
};
for (const g of Object.values(geo)) g.userData.shared = true;

/** Tenue du personnel : t-shirt et pantalon noirs, nom de la salle sur le t-shirt. */
interface Outfit {
  shirt: string;
  pants: string;
  shoes: string;
  logo: THREE.Texture;
}

const logoTextures = new Map<string, THREE.CanvasTexture>();
/** Le nom de la salle imprimé en blanc sur le t-shirt. */
function logoTexture(name: string): THREE.CanvasTexture {
  const cached = logoTextures.get(name);
  if (cached) return cached;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 96;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  g.fillStyle = '#ffffff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  let size = 54;
  do g.font = `800 ${size}px "Segoe UI", system-ui, sans-serif`;
  while (g.measureText(name.toUpperCase()).width > 240 && --size > 14);
  g.fillText(name.toUpperCase(), 128, 50);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  logoTextures.set(name, t);
  return t;
}

const glowTextures = new Map<string, THREE.CanvasTexture>();
/** Halo radial pour les pros. */
function glowTexture(color: string): THREE.CanvasTexture {
  const cached = glowTextures.get(color);
  if (cached) return cached;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const grad = g.createRadialGradient(64, 64, 6, 64, 64, 64);
  grad.addColorStop(0, color + 'cc');
  grad.addColorStop(0.45, color + '66');
  grad.addColorStop(1, color + '00');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  glowTextures.set(color, t);
  return t;
}

/**
 * Optimisation (10.3) : chaque partie du bonhomme (jambe + chaussure, épaule + bras, tête + cheveux + yeux,
 * buste + sac) est une seule géométrie colorée par sommet : ~6 objets par personne au lieu de ~14.
 */
const peopleMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0, flatShading: true });
const mergedCache = new Map<string, THREE.BufferGeometry>();
type Piece = [THREE.BufferGeometry, string, [number, number, number], [number, number, number]?, [number, number, number]?];
function merged(key: string, pieces: Piece[]): THREE.BufferGeometry {
  const cached = mergedCache.get(key);
  if (cached) return cached;
  const parts = pieces.map(([g, color, pos, rot = [0, 0, 0], scale = [1, 1, 1]]) => {
    const p = (g.index ? g.toNonIndexed() : g.clone()) as THREE.BufferGeometry;
    p.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...scale)));
    const c = new THREE.Color(color);
    const n = p.getAttribute('position').count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
    p.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return p;
  });
  const out = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
  out.userData.shared = true;
  mergedCache.set(key, out);
  return out;
}

function makePerson(look: number, outfit?: Outfit): Person {
  const pickC = (arr: string[], k: number) => arr[Math.floor(look / k) % arr.length] as string;
  const skin = pickC(SKINS, 1);
  const shirt = outfit?.shirt ?? pickC(SHIRTS, 7);
  const pants = outfit?.pants ?? pickC(PANTS, 61);
  const hair = pickC(HAIRS, 397);
  const shoes = outfit?.shoes ?? pickC(SHOES, 2371);
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const mesh = (parent: THREE.Object3D, g: THREE.BufferGeometry) => {
    const m = new THREE.Mesh(g, peopleMat);
    m.castShadow = true;
    parent.add(m);
    return m;
  };
  const legGeo = merged(`leg|${pants}|${shoes}`, [
    [geo.limb, pants, [0, -0.36, 0]],
    [geo.shoe, shoes, [0, -0.77, 0.05]],
  ]);
  const legs = [-1, 1].map((s) => {
    const p = new THREE.Group();
    p.position.set(s * 0.1, 0.82, 0);
    body.add(p);
    mesh(p, legGeo);
    return p;
  });
  mesh(
    body,
    merged(`torso|${shirt}|${outfit ? 0 : 1}`, [
      [geo.torso, shirt, [0, 1.13, 0], [0, 0, 0], [1, 1, 0.75]],
      ...(outfit ? [] : ([[geo.bag, '#f5f5f5', [0, 0.9, -0.17]]] as Piece[])),
    ]),
  );
  if (outfit) {
    // Nom de la salle devant et dans le dos
    for (const side of [1, -1]) {
      const logo = new THREE.Mesh(geo.logo, new THREE.MeshBasicMaterial({ map: outfit.logo, transparent: true, depthWrite: false }));
      logo.position.set(0, 1.2, side * 0.148);
      logo.rotation.y = side > 0 ? 0 : Math.PI;
      body.add(logo);
    }
  }
  const armGeo = merged(`arm|${shirt}|${skin}`, [
    [geo.shoulder, shirt, [0, -0.02, 0]],
    [geo.arm, skin, [0, -0.26, 0]],
  ]);
  const arms = [-1, 1].map((s) => {
    const p = new THREE.Group();
    p.position.set(s * 0.25, 1.36, 0);
    body.add(p);
    mesh(p, armGeo);
    return p;
  });
  const head = new THREE.Group();
  head.position.y = 1.7;
  body.add(head);
  mesh(
    head,
    merged(`head|${skin}|${hair}`, [
      [geo.head, skin, [0, 0, 0]],
      [geo.hair, hair, [0, 0.03, -0.015], [-0.25, 0, 0]],
      [geo.eye, '#1f2430', [-0.07, 0.01, 0.18]],
      [geo.eye, '#1f2430', [0.07, 0.01, 0.18]],
    ]),
  );
  const bubble = new THREE.Sprite(new THREE.SpriteMaterial({ map: bubbleTexture('content'), depthTest: false }));
  bubble.scale.set(0.5, 0.5, 1);
  bubble.position.y = 2.25;
  bubble.renderOrder = 11;
  root.add(bubble);
  return { root, body, legs, arms, head, bubble, label: null, labelText: '', shown: null };
}

/** Point de la face d'un pan (abscisse curviligne globale sG, position latérale u), en monde, avec sa normale et son axe « haut ». */
function faceAt(wall: Wall, sG: number, u: number, out = 0): { p: THREE.Vector3; n: THREE.Vector3; up: THREE.Vector3 } {
  const pts = profilePoints(wall.segments);
  let k = 0;
  let s = Math.max(0, sG);
  while (k < wall.segments.length - 1 && s > wall.segments[k]!.length) {
    s -= wall.segments[k]!.length;
    k++;
  }
  const seg = wall.segments[k]!;
  s = Math.min(s, seg.length);
  const a = (seg.angle * Math.PI) / 180;
  const p0 = pts[k]!;
  const v = p0.v + s * Math.sin(a) + Math.cos(a) * out;
  const y = p0.y + s * Math.cos(a) - Math.sin(a) * out;
  const f = wallFrame(wall.rot);
  return {
    p: new THREE.Vector3(wall.x + f.tx * u + f.nx * v, y, wall.z + f.tz * u + f.nz * v),
    n: new THREE.Vector3(f.nx * Math.cos(a), -Math.sin(a), f.nz * Math.cos(a)),
    up: new THREE.Vector3(f.nx * Math.sin(a), Math.cos(a), f.nz * Math.sin(a)),
  };
}

/**
 * Distance signée d'un point (monde) à la face du pan, mesurée dans le plan du profil
 * (positive côté salle), et normale (monde) du segment le plus proche.
 */
function faceDistance(wall: Wall, p: THREE.Vector3): { d: number; n: THREE.Vector3 } {
  const f = wallFrame(wall.rot);
  const v = (p.x - wall.x) * f.nx + (p.z - wall.z) * f.nz;
  const pts = profilePoints(wall.segments);
  let best = Infinity;
  let res = { d: Infinity, n: new THREE.Vector3(f.nx, 0, f.nz) };
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const dv = b.v - a.v;
    const dy = b.y - a.y;
    const len = Math.hypot(dv, dy);
    const t = Math.max(0, Math.min(1, ((v - a.v) * dv + (p.y - a.y) * dy) / (len * len)));
    const cv = a.v + t * dv;
    const cy = a.y + t * dy;
    const d = Math.hypot(v - cv, p.y - cy);
    if (d < best) {
      best = d;
      const nv = dy / len;
      const ny = -dv / len;
      const side = (v - cv) * nv + (p.y - cy) * ny >= 0 ? 1 : -1;
      res = { d: d * side, n: new THREE.Vector3(f.nx * nv, ny, f.nz * nv) };
    }
  }
  return res;
}

/** Points du corps à garder loin de la face (position locale, dégagement minimal). */
const CLEARANCE: [THREE.Vector3, number][] = [
  [new THREE.Vector3(0, 1.7, 0), 0.26],
  [new THREE.Vector3(0, 1.13, 0), 0.2],
  [new THREE.Vector3(0, 0.85, 0), 0.17],
];

interface RouteHold {
  u: number;
  sG: number;
}
interface Route {
  wall: Wall;
  hands: RouteHold[];
}

/** Longueurs des membres (pivot → main / milieu du pied) et position des pivots dans le corps. */
const ARM_L = 0.52;
const LEG_L = 0.77;
const SHOULDER = new THREE.Vector3(0.25, 1.36, 0);
const HIP = new THREE.Vector3(0.1, 0.82, 0);
/** Distance du corps à la face pendant la grimpe (le buste et la tête ne touchent pas le mur). */
const BODY_GAP = 0.3;
/** Hauteur des mains au-dessus des pieds quand le grimpeur est en extension confortable. */
const REACH = 1.75;
const MAT_TOP = 0.3;

/** Oriente un membre (au repos vers −y) vers une cible locale au corps, et l'étire/raccourcit pour l'atteindre. */
function aimLimb(limb: THREE.Group, pivot: THREE.Vector3, target: THREE.Vector3, length: number): void {
  const t = target.clone().sub(pivot);
  const d = Math.max(1e-4, t.length());
  t.divideScalar(d);
  const phi = Math.asin(Math.max(-1, Math.min(1, t.x)));
  limb.rotation.set(Math.atan2(-t.z, -t.y), 0, phi);
  limb.scale.y = Math.max(0.55, Math.min(1.15, d / length));
}

export class PeopleLayer {
  private readonly group = new THREE.Group();
  private readonly people = new Map<number, Person>();
  private routes = new Map<number, Route | null>();
  private routesKey = '';
  private mats: Rect[] = [];
  private matsKey = '';
  private furniture: Rect[] = [];
  private furnitureKey = '';
  /** Personnel affiché (accueil, ouvreurs, entretien, entraîneur), recréé si le nom de la salle change. */
  private readonly staff = new Map<string, Person>();
  private staffName = '';

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
  }

  /** Prises de main d'un bloc, du départ au top (cache invalidé quand les prises changent). */
  private route(state: GameState, blocId: number): Route | null {
    const key = `${state.gym.holds.length}:${state.gym.nextId}:${state.gym.walls.length}`;
    if (key !== this.routesKey) {
      this.routes.clear();
      this.routesKey = key;
    }
    const cached = this.routes.get(blocId);
    if (cached !== undefined) return cached;
    const bloc = state.gym.blocs.find((b) => b.id === blocId);
    const wall = bloc && state.gym.walls.find((w) => w.id === bloc.wallId);
    let r: Route | null = null;
    if (bloc && wall) {
      const hands = state.gym.holds
        .filter((h) => h.blocId === blocId && h.role !== 'foot')
        .map((h) => {
          const { u, s } = insertLocal(wall.width, h.ix, h.iy);
          return { u, sG: wall.segments.slice(0, h.seg).reduce((a, x) => a + x.length, 0) + s };
        })
        .sort((a, b) => a.sG - b.sG);
      if (hands.length) r = { wall, hands };
    }
    this.routes.set(blocId, r);
    return r;
  }

  /**
   * Pose de grimpe : le corps suit la pente du pan (de la face sous les pieds à la face sous les mains),
   * les mains se posent sur les prises et les pieds sur la face, sans traverser le mur.
   */
  private climbPose(c: Client, p: Person, route: Route, now: number, t: number): void {
    const a = c.attempt!;
    const { wall, hands } = route;
    const n = hands.length;
    const k = Math.max(0, Math.min(1, (now - a.startMs) / Math.max(1, a.endMs - a.startMs)));
    const f = k * a.reached * (n - 1);
    const i = Math.min(n - 1, Math.floor(f));
    const w = i >= n - 1 ? 0 : f - i;
    // Une main tient la prise i, l'autre voyage de la prise i−1 à la prise i+1 (en alternance).
    const still = hands[i]!;
    const from = hands[Math.max(0, i - 1)]!;
    const to = hands[Math.min(n - 1, i + 1)]!;
    const moving = { u: from.u + (to.u - from.u) * w, sG: from.sG + (to.sG - from.sG) * w };
    const sMid = (still.sG + moving.sG) / 2;
    const uMid = (still.u + moving.u) / 2;

    // Repère du corps : axe « haut » des pieds vers les mains, décollé de la face.
    const handAnchor = faceAt(wall, sMid, uMid, BODY_GAP);
    const footAnchor = faceAt(wall, sMid - 1.5, uMid, BODY_GAP);
    const up = handAnchor.p.clone().sub(footAnchor.p);
    if (up.length() < 0.6) up.copy(handAnchor.up);
    up.normalize();
    const fwd = handAnchor.n.clone().add(footAnchor.n).negate();
    fwd.sub(up.clone().multiplyScalar(fwd.dot(up))).normalize();
    const right = new THREE.Vector3().crossVectors(up, fwd);
    const root = handAnchor.p.clone().sub(up.clone().multiplyScalar(REACH));
    if (root.y < MAT_TOP) root.add(up.clone().multiplyScalar((MAT_TOP - root.y) / Math.max(0.3, up.y)));

    const left = a.endMs - now;
    const fall = !a.success && left < 700 ? (1 - Math.max(0, left / 700)) ** 2 : 0;
    const basis = new THREE.Matrix4().makeBasis(right, up, fwd);
    p.root.quaternion.setFromRotationMatrix(basis);
    p.root.position.copy(root);
    // Dans les cassures rentrantes (vertical puis dévers, toit), la tête et le buste ne doivent pas entrer dans le pan.
    for (let pass = 0; pass < 3; pass++) {
      p.root.updateMatrixWorld();
      let push: THREE.Vector3 | null = null;
      let worst = 0;
      for (const [pt, min] of CLEARANCE) {
        const { d, n } = faceDistance(wall, pt.clone().applyMatrix4(p.root.matrixWorld));
        if (min - d > worst) {
          worst = min - d;
          push = n;
        }
      }
      if (!push) break;
      p.root.position.addScaledVector(push, worst + 0.01);
    }
    p.root.updateMatrixWorld();
    const toLocal = new THREE.Matrix4().copy(p.root.matrixWorld).invert();
    const local = (v: THREE.Vector3) => v.clone().applyMatrix4(toLocal);

    // Mains : sur les prises (la main qui bouge s'écarte un peu de la face en chemin).
    const hold = (h: RouteHold, lift: number) => local(faceAt(wall, h.sG, h.u, 0.05 + lift).p);
    const hA = hold(still, 0);
    const hB = hold(moving, 0.12 * Math.sin(Math.PI * w));
    const [hl, hr] = hA.x < hB.x ? [hA, hB] : [hB, hA];
    const sh = (side: number) => SHOULDER.clone().setX(side * SHOULDER.x);
    aimLimb(p.arms[0]!, sh(-1), hl, ARM_L);
    aimLimb(p.arms[1]!, sh(1), hr, ARM_L);

    // Pieds : sur la face, écartés en grenouille ; sur le tapis tant que le bloc commence bas.
    const hip = (side: number) => HIP.clone().setX(side * HIP.x);
    const wiggle = Math.sin(t * 3 + c.id) * 0.03;
    [-1, 1].forEach((side, j) => {
      const raise = (side < 0) === (hB === hl) ? 0.25 * Math.sin(Math.PI * w) : 0;
      const sFoot = sMid - 1.5 + raise + wiggle;
      const target =
        sFoot < 0.15 ? new THREE.Vector3(side * 0.14, 0, 0.05) : local(faceAt(wall, sFoot, uMid + side * 0.24, 0.18).p);
      aimLimb(p.legs[j]!, hip(side), target, LEG_L);
    });
    p.body.position.y = 0;
    p.head.rotation.x = -0.35; // regarde les prises

    if (fall > 0) {
      // Chute : le grimpeur lâche et retombe droit sur le tapis, dos au mur.
      const ground = root.clone().add(handAnchor.n.clone().setY(0).normalize().multiplyScalar(0.4));
      ground.y = MAT_TOP;
      p.root.position.lerp(ground, fall);
      const upright = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-handAnchor.n.x, -handAnchor.n.z));
      p.root.quaternion.slerp(upright, fall);
      for (const l of [...p.arms, ...p.legs]) {
        l.rotation.x *= 1 - fall;
        l.rotation.z *= 1 - fall;
        l.scale.y += (1 - l.scale.y) * fall;
      }
      for (const arm of p.arms) arm.rotation.x += -2.6 * fall;
    }
  }

  /** Prises allumées de la board, du départ au top, sur un pan virtuel à l'angle choisi. */
  private boardRoute(state: GameState, zoneId: number): Route | null {
    const zone = state.gym.zones.find((z) => z.id === zoneId);
    const def = zone && boardDef(zone.type);
    const wall = zone && boardWall(state, zone);
    if (!zone || !def || !wall) return null;
    const grid = boardGrid(def);
    const pb = boardProblem(def, zone.board?.problem ?? 1);
    const hands = [...pb.start, ...pb.hands, pb.top]
      .map((i) => ({ u: grid[i]!.u, sG: def.kickerM + grid[i]!.s }))
      .sort((a, b) => a.sG - b.sG);
    return { wall, hands };
  }

  /** Le point est-il sur des tapis posés ? (on y marche 30 cm plus haut) */
  private onMats(state: GameState, x: number, z: number): boolean {
    const key = JSON.stringify([state.gym.walls.map((w) => [w.id, w.mats]), state.gym.zones.map((z) => [z.id, z.x, z.z, z.w, z.d])]);
    if (key !== this.matsKey) {
      this.mats = state.gym.walls.filter((w) => w.mats).map(wallMatsRect);
      for (const z of state.gym.zones) {
        const r = boardDef(z.type) ? boardMatsRect(state, z) : null;
        if (r) this.mats.push(r);
      }
      this.matsKey = key;
    }
    return this.mats.some((r) => x > r.minX && x < r.maxX && z > r.minZ && z < r.maxZ);
  }

  /** Étages (11.4) : un groupe par niveau, décalé en hauteur ; on voit le niveau regardé et ceux du dessous. */
  private readonly levels = new Map<number, THREE.Group>();

  private placeLevels(state: GameState, viewLevel: number): void {
    const H = floorHeight(state.building);
    const all = [...this.people.values(), ...this.staff.values()];
    for (const p of all) {
      const L = levelOfZ(p.root.position.z);
      let g = this.levels.get(L);
      if (!g) {
        g = new THREE.Group();
        g.position.set(0, L * H, -L * LEVEL_STRIDE);
        this.levels.set(L, g);
        this.group.add(g);
      }
      if (p.root.parent !== g) g.add(p.root);
      if (p.lift) p.root.position.y += p.lift * H;
    }
    for (const [L, g] of this.levels) {
      g.position.y = L * H;
      g.visible = L <= viewLevel;
    }
  }

  sync(state: GameState, nowMs: number, t: number, viewLevel = 0): void {
    const alive = new Set<number>();
    const ground: { p: Person; x: number; z: number }[] = [];
    const seated: { x: number; z: number }[] = [];
    for (const c of state.clients) {
      alive.add(c.id);
      let p = this.people.get(c.id);
      if (!p) {
        p = makePerson(c.look);
        if (c.kid) p.root.scale.setScalar(0.62);
        this.people.set(c.id, p);
        this.group.add(p.root);
      }
      const def = c.pro ? proDef(c.pro) : undefined;
      if (def && !p.glow) {
        // Lueur de la couleur de sa rareté
        p.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(PROS.rarities[def.rarity].color), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
        p.glow.scale.set(1.9, 2.9, 1);
        p.glow.position.y = 1.05;
        p.root.add(p.glow);
      }
      if (p.glow) p.glow.material.opacity = 0.85 + 0.15 * Math.sin(t * 3 + c.id);
      const onGround = this.pose(state, c, p, nowMs, t);
      if (onGround) {
        ground.push({ p, x: p.root.position.x, z: p.root.position.z });
        p.root.position.y = this.onMats(state, p.root.position.x, p.root.position.z) ? 0.3 : 0;
      } else {
        p.shown = null;
        if (c.state === 'resting') seated.push({ x: p.root.position.x, z: p.root.position.z });
      }
      this.updateBubble(c, p, nowMs);
    }
    for (const [id, p] of this.people)
      if (!alive.has(id)) {
        p.root.removeFromParent();
        if (p.label) {
          p.label.material.map?.dispose();
          p.label.material.dispose();
        }
        p.bubble.material.dispose();
        this.people.delete(id);
      }
    const key = JSON.stringify([state.gym.zones, state.gym.walls.map((w) => [w.id, w.mats, w.x, w.z])]);
    if (key !== this.furnitureKey) {
      this.furniture = furnitureRects(state);
      this.furnitureKey = key;
    }
    for (const st of this.syncStaff(state, t)) seated.push(st);
    this.separate(ground, seated);
    this.placeLevels(state, viewLevel);
  }

  private resetPose(p: Person): void {
    for (const l of p.legs) l.rotation.set(0, 0, 0);
    for (const a of p.arms) a.rotation.set(0, 0, 0);
    p.body.position.y = 0;
    p.body.rotation.set(0, 0, 0);
    p.head.rotation.set(0, 0, 0);
    for (const l of [...p.legs, ...p.arms]) l.scale.y = 1;
    p.root.rotation.x = p.root.rotation.z = 0;
  }

  /** Assis (banc, chaise) : fesses sur l'assise, cuisses devant, pieds au sol. */
  private sitPose(p: Person, seat: Seat, height: number, t: number, id: number): void {
    p.root.position.set(seat.x, 0, seat.z);
    p.root.rotation.y = seat.facing;
    p.body.position.y = height + 0.06 - 0.82;
    p.legs[0]!.rotation.x = p.legs[1]!.rotation.x = -1.2;
    p.arms[0]!.rotation.set(-0.45, 0, -0.15);
    p.arms[1]!.rotation.set(-0.45, 0, 0.15);
    p.head.rotation.x = Math.sin(t * 0.5 + id) * 0.08;
  }

  /** Posture sur un appareil d'annexe (vélo, rack, tapis, mur des petits). Renvoie null si l'objet n'en a pas. */
  private equipmentPose(p: Person, seat: Seat, t: number, id: number): boolean | null {
    const k = Math.sin(t * 2.4 + id);
    switch (seat.prefab) {
      case 'bike': {
        // En selle, on pédale
        p.root.position.set(seat.x, 0, seat.z);
        p.root.rotation.y = seat.facing;
        p.body.position.y = 0.72 - 0.82;
        p.body.rotation.x = 0.25;
        p.legs[0]!.rotation.x = -1.15 + 0.5 * Math.sin(t * 7 + id);
        p.legs[1]!.rotation.x = -1.15 - 0.5 * Math.sin(t * 7 + id);
        p.arms[0]!.rotation.x = p.arms[1]!.rotation.x = -1.25;
        return false;
      }
      case 'rack': {
        // Squats, la barre sur les épaules
        const d = (1 - Math.cos(t * 2.2 + id)) / 2;
        p.root.position.set(seat.x, 0, seat.z);
        p.root.rotation.y = seat.facing + Math.PI;
        p.body.position.y = -0.35 * d;
        p.legs[0]!.rotation.x = p.legs[1]!.rotation.x = -0.9 * d;
        p.body.rotation.x = 0.25 * d;
        p.arms[0]!.rotation.set(-0.3, 0, -2.4);
        p.arms[1]!.rotation.set(-0.3, 0, 2.4);
        return false;
      }
      case 'mat': {
        // Abdos sur le tapis
        p.root.position.set(seat.x, 0, seat.z);
        p.root.rotation.y = seat.facing;
        p.body.position.y = -0.67;
        p.legs[0]!.rotation.x = p.legs[1]!.rotation.x = -Math.PI / 2 + 0.3;
        p.body.rotation.x = -0.45 + 0.35 * k;
        p.arms[0]!.rotation.set(-2.7, 0, -0.4);
        p.arms[1]!.rotation.set(-2.7, 0, 0.4);
        return false;
      }
      case 'kidsWall': {
        // Les petits attrapent les prises du mur
        p.root.position.set(seat.x, 0, seat.z);
        p.root.rotation.y = seat.facing;
        p.arms[0]!.rotation.x = -2.6 + 0.4 * k;
        p.arms[1]!.rotation.x = -2.6 - 0.4 * k;
        p.legs[0]!.rotation.x = Math.max(0, k) * -0.5;
        return false;
      }
      case 'toys':
        p.root.position.set(seat.x, 0, seat.z);
        p.root.rotation.y = seat.facing;
        p.body.position.y = -0.25;
        p.legs[0]!.rotation.x = p.legs[1]!.rotation.x = -0.7;
        p.arms[0]!.rotation.x = -0.9 + 0.3 * k;
        p.arms[1]!.rotation.x = -0.9 - 0.3 * k;
        return false;
      default:
        return null;
    }
  }

  /**
   * Personnel en tenue noire au nom de la salle : à l'accueil pendant l'ouverture, ouvreurs au pan de
   * leur chantier pendant leurs horaires, entretien qui brosse les prises, entraîneur pendant ses cours.
   * Renvoie leurs positions (les clients s'en écartent).
   */
  private syncStaff(state: GameState, t: number): { x: number; z: number }[] {
    const s = state;
    if (s.gym.name !== this.staffName) {
      for (const p of this.staff.values()) p.root.removeFromParent();
      this.staff.clear();
      this.staffName = s.gym.name;
    }
    const outfit: Outfit = { shirt: '#17181c', pants: '#17181c', shoes: '#2a2b30', logo: logoTexture(s.gym.name) };
    const want = new Map<string, (p: Person) => void>();
    const { day, minute } = s.time;
    const open = isOpen(minute);
    const employees = s.staff.employees;
    // Accueil (intérim compris : il y a toujours quelqu'un au comptoir quand c'est ouvert)
    const desk = s.gym.zones.find((z) => z.type === 'accueil');
    if (desk && open) {
      const spots = deskStaffSpots(s, desk);
      const n = Math.max(1, Math.min(spots.length, employees.filter((e) => e.role === 'accueil').length));
      spots.slice(0, n).forEach((seat, i) =>
        want.set(`accueil-${i}`, (p) => {
          if (seat.prefab === 'chair') this.sitPose(p, seat, SEAT_HEIGHT, t, i);
          else {
            p.root.position.set(seat.x, 0, seat.z);
            p.root.rotation.y = seat.facing;
            p.arms[0]!.rotation.x = -0.5 + 0.1 * Math.sin(t * 1.3);
          }
        }),
      );
    }
    const wallBase = (wallId: number, out: number) => {
      const w = s.gym.walls.find((x) => x.id === wallId);
      if (!w || !w.mats) return null;
      const r = wallMatsRect(w);
      const f = wallFrame(w.rot);
      const half = Math.abs(f.nx) * (r.maxX - r.minX) / 2 + Math.abs(f.nz) * (r.maxZ - r.minZ) / 2;
      const cx = (r.minX + r.maxX) / 2;
      const cz = (r.minZ + r.maxZ) / 2;
      return { w, f, x: cx + f.nx * (out - half), z: cz + f.nz * (out - half), half };
    };
    for (const e of employees) {
      if (e.role === 'ouvreur') {
        const job = s.jobs.find((j) => j.setterIds.includes(e.id));
        if (!job || !onShift(day, minute, job.rush)) continue;
        const b = wallBase(job.wallId, 0.45);
        if (!b) continue;
        want.set(`staff-${e.id}`, (p) => {
          const u = Math.sin(t * 0.06 + e.id) * b.w.width * 0.38;
          p.root.position.set(b.x + b.f.tx * u, 0.3, b.z + b.f.tz * u);
          p.root.rotation.y = Math.atan2(-b.f.nx, -b.f.nz);
          // Visse une prise : bras levés, petits gestes
          p.arms[0]!.rotation.x = -2.5 + 0.15 * Math.sin(t * 9 + e.id);
          p.arms[1]!.rotation.x = -2.2 + 0.25 * Math.sin(t * 4 + e.id);
          p.head.rotation.x = -0.4;
        });
      } else if (e.role === 'entretien' && open && s.gym.walls.length) {
        const wall = s.gym.walls[Math.floor((t / 60 + e.id) % s.gym.walls.length)]!;
        const b = wallBase(wall.id, 0);
        if (!b) continue;
        want.set(`staff-${e.id}`, (p) => {
          const u = Math.sin(t * 0.12 + e.id) * b.w.width * 0.4;
          const off = b.half * 2 + 0.55;
          p.root.position.set(b.x + b.f.tx * u + b.f.nx * off, 0, b.z + b.f.tz * u + b.f.nz * off);
          p.root.rotation.y = Math.atan2(-b.f.nx, -b.f.nz);
          // Brosse les prises du bas
          p.arms[1]!.rotation.x = -1.9 + 0.35 * Math.sin(t * 6 + e.id);
          p.arms[1]!.rotation.z = 0.3 * Math.sin(t * 6 + e.id);
        });
      }
    }
    for (const wallId of reservedWalls(s)) {
      const course = s.agenda.courses.find((c) => c.wallId === wallId && c.ranDay === day);
      const coach = course && employees.find((e) => e.id === course.coachId);
      const b = coach && wallBase(wallId, 0);
      if (!coach || !b) continue;
      want.set(`staff-${coach.id}`, (p) => {
        const off = b.half * 2 + 0.6;
        p.root.position.set(b.x + b.f.nx * off, 0, b.z + b.f.nz * off);
        p.root.rotation.y = Math.atan2(-b.f.nx, -b.f.nz);
        // Montre le mouvement aux élèves
        p.arms[0]!.rotation.x = -1.6 + 0.6 * Math.sin(t * 2 + coach.id);
        p.arms[1]!.rotation.z = 0.6 + 0.3 * Math.sin(t * 1.5);
      });
    }
    const positions: { x: number; z: number }[] = [];
    for (const [key, p] of this.staff)
      if (!want.has(key)) {
        p.root.removeFromParent();
        this.staff.delete(key);
      }
    for (const [key, apply] of want) {
      let p = this.staff.get(key);
      if (!p) {
        p = makePerson([...key].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7) >>> 0, outfit);
        p.bubble.visible = false;
        this.staff.set(key, p);
        this.group.add(p.root);
      }
      this.resetPose(p);
      apply(p);
      positions.push({ x: p.root.position.x, z: p.root.position.z });
    }
    return positions;
  }

  /** Pose et position d'un client. Renvoie vrai s'il est au sol (à écarter des autres). */
  private pose(state: GameState, c: Client, p: Person, now: number, t: number): boolean {
    // On garde le cap (dernière direction de marche), on remet le corps d'aplomb après la grimpe.
    const reset = () => this.resetPose(p);
    if (c.state === 'climbing' && c.attempt) {
      const route = c.attempt.board !== undefined ? this.boardRoute(state, c.attempt.board) : this.route(state, c.attempt.blocId);
      if (route) {
        this.climbPose(c, p, route, now, t);
        return false;
      }
    }
    reset();
    p.lift = 0;
    if ((c.state === 'walking' || c.state === 'arriving' || c.state === 'leaving') && c.path.length && now < c.untilMs + 1000) {
      const dist = ((now - c.moveStartMs) / 1000) * BEHAVIOUR.walkSpeed;
      const { p: pos, heading, lift } = pointAlong([c.x, c.z], c.path, dist);
      p.root.position.set(pos[0], 0, pos[1]);
      p.lift = lift ?? 0;
      p.root.rotation.y = heading;
      if (now < c.untilMs) {
        const sw = Math.sin(t * 8 + c.id) * 0.5;
        p.legs[0]!.rotation.x = sw;
        p.legs[1]!.rotation.x = -sw;
        p.arms[0]!.rotation.x = -sw;
        p.arms[1]!.rotation.x = sw;
      }
      return true;
    }
    const last = c.path[c.path.length - 1];
    p.root.position.set(last ? last[0] : c.x, 0, last ? last[1] : c.z);
    if (c.state === 'resting' && c.pose === 'bench' && c.seat) {
      // Assis sur le banc : fesses sur l'assise, cuisses vers l'avant, pieds vers le sol.
      p.root.position.set(c.seat.x, 0, c.seat.z);
      p.root.rotation.y = c.seat.facing;
      p.body.position.y = SEAT_HEIGHT + 0.06 - 0.82;
      p.legs[0]!.rotation.x = p.legs[1]!.rotation.x = -1.2;
      p.arms[0]!.rotation.set(-0.45, 0, -0.15);
      p.arms[1]!.rotation.set(-0.45, 0, 0.15);
      p.head.rotation.x = Math.sin(t * 0.5 + c.id) * 0.08;
      return false;
    }
    if (c.state === 'resting' && c.seat && c.goal.kind === 'annex') {
      const done = this.equipmentPose(p, c.seat, t, c.id);
      if (done !== null) return done;
      p.root.position.set(c.seat.x, 0, c.seat.z);
      p.root.rotation.y = c.seat.facing;
    }
    if (c.state === 'resting' && c.pose === 'sit') {
      // Assis par terre (jamais sur les tapis) : jambes devant, buste un peu plus bas
      p.legs[0]!.rotation.x = p.legs[1]!.rotation.x = -Math.PI / 2;
      p.body.position.y = -0.67;
      p.arms[0]!.rotation.z = -0.25;
      p.arms[1]!.rotation.z = 0.25;
    } else if (c.state === 'waiting') {
      const bloc = c.goal.kind === 'bloc' ? state.gym.blocs.find((b) => b.id === (c.goal as { blocId: number }).blocId) : undefined;
      const spot = bloc && blocSpot(state, bloc);
      if (spot) p.root.rotation.y = Math.atan2(spot.at[0] - p.root.position.x, spot.at[1] - p.root.position.z);
      p.head.rotation.x = -0.25 + Math.sin(t * 0.7 + c.id) * 0.05; // lève les yeux vers le bloc
      p.arms[0]!.rotation.z = -0.75;
      p.arms[1]!.rotation.z = 0.75;
      p.arms[0]!.rotation.x = p.arms[1]!.rotation.x = -0.3;
    } else {
      p.body.position.y = Math.sin(t * 2 + c.id) * 0.01;
    }
    return true;
  }

  private updateBubble(c: Client, p: Person, now: number): void {
    const event = c.bubble && c.bubble.untilMs > now ? c.bubble : null;
    const mood: Mood | null = event ? event.mood : moodOf(c.mood) === 'frustre' ? 'frustre' : null;
    p.bubble.visible = mood !== null;
    if (mood) p.bubble.material.map = bubbleTexture(mood);
    // Un pro garde son nom au-dessus de la tête, sur fond de la couleur de sa rareté
    const def = c.pro ? proDef(c.pro) : undefined;
    const text = def ? `★ ${def.name}` : event?.text ?? '';
    if (text !== p.labelText) {
      if (p.label) {
        p.root.remove(p.label);
        p.label.material.map?.dispose();
        p.label.material.dispose();
        p.label = null;
      }
      if (text) {
        p.label = textSprite(text, { bg: def ? PROS.rarities[def.rarity].color : 'rgba(31,36,48,0.85)', scale: def ? 0.62 : 0.55 });
        p.label.position.y = 2.65;
        p.root.add(p.label);
      }
      p.labelText = text;
    }
  }

  /**
   * Collisions à l'affichage : les bonshommes debout s'écartent les uns des autres, des gens assis
   * (qui, eux, ne bougent pas) et ne restent jamais dans un meuble.
   */
  private separate(ground: { p: Person; x: number; z: number }[], seated: { x: number; z: number }[]): void {
    const others = [...ground.map((o) => ({ ...o, fixed: false })), ...seated.map((o) => ({ ...o, p: null, fixed: true }))];
    for (const g of ground) {
      const target = new THREE.Vector2(g.x, g.z);
      for (const o of others) {
        if (o.p === g.p) continue;
        const dx = g.x - o.x;
        const dz = g.z - o.z;
        const d = Math.hypot(dx, dz);
        if (d < SPACING) {
          const push = o.fixed ? SPACING - d : (SPACING - d) / 2;
          const nx = d > 1e-4 ? dx / d : Math.cos(g.p.root.id);
          const nz = d > 1e-4 ? dz / d : Math.sin(g.p.root.id);
          target.x += nx * push;
          target.y += nz * push;
        }
      }
      // Hors des meubles (comptoir, casiers, bancs, jardinière) : sortie par le bord le plus proche.
      const m = 0.22;
      for (const r of this.furniture) {
        if (target.x <= r.minX - m || target.x >= r.maxX + m || target.y <= r.minZ - m || target.y >= r.maxZ + m) continue;
        const exits: [number, number, number][] = [
          [target.x - (r.minX - m), r.minX - m, target.y],
          [r.maxX + m - target.x, r.maxX + m, target.y],
          [target.y - (r.minZ - m), target.x, r.minZ - m],
          [r.maxZ + m - target.y, target.x, r.maxZ + m],
        ];
        const best = exits.sort((a, b) => a[0] - b[0])[0]!;
        target.set(best[1], best[2]);
      }
      g.p.shown = g.p.shown ? g.p.shown.lerp(target, 0.25) : target;
      g.p.root.position.x = g.p.shown.x;
      g.p.root.position.z = g.p.shown.y;
    }
  }
}
