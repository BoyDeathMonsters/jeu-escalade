import * as THREE from 'three';
import { profilePoints, wallFrame, wallMatsRect, type Rect, type Wall } from '../sim/building';
import { BEHAVIOUR, moodOf, type Client, type Mood } from '../sim/clients';
import { insertLocal } from '../sim/holds';
import { pointAlong } from '../sim/nav';
import type { GameState } from '../sim/state';
import { mat, textSprite } from './materials';

/** Bonshommes des clients (style validé en phase 0) et leurs animations. */

const SKINS = ['#f1c7a5', '#c68a5e', '#8d5a3b', '#e9b48a', '#d9a27a'];
const SHIRTS = ['#3fae5a', '#ff7a3d', '#8a4fc8', '#2f7fd6', '#d6453d', '#f2c230', '#1f2430', '#5bc0be', '#e86a92'];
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
  /** Position lissée affichée (pour écarter les bonshommes qui se chevauchent). */
  shown: THREE.Vector2 | null;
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
};
for (const g of Object.values(geo)) g.userData.shared = true;

function makePerson(look: number): Person {
  const pickC = (arr: string[], k: number) => arr[Math.floor(look / k) % arr.length] as string;
  const skin = pickC(SKINS, 1);
  const shirt = pickC(SHIRTS, 7);
  const pants = pickC(PANTS, 61);
  const hair = pickC(HAIRS, 397);
  const shoes = pickC(SHOES, 2371);
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const add = (parent: THREE.Object3D, g: THREE.BufferGeometry, color: string, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(g, mat(color));
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };
  const legs = [-1, 1].map((s) => {
    const p = new THREE.Group();
    p.position.set(s * 0.1, 0.82, 0);
    body.add(p);
    add(p, geo.limb, pants, 0, -0.36, 0);
    add(p, geo.shoe, shoes, 0, -0.77, 0.05);
    return p;
  });
  add(body, geo.torso, shirt, 0, 1.13, 0).scale.z = 0.75;
  add(body, geo.bag, '#f5f5f5', 0, 0.9, -0.17);
  const arms = [-1, 1].map((s) => {
    const p = new THREE.Group();
    p.position.set(s * 0.25, 1.36, 0);
    body.add(p);
    add(p, geo.shoulder, shirt, 0, -0.02, 0);
    add(p, geo.arm, skin, 0, -0.26, 0);
    return p;
  });
  const head = new THREE.Group();
  head.position.y = 1.7;
  body.add(head);
  add(head, geo.head, skin, 0, 0, 0);
  add(head, geo.hair, hair, 0, 0.03, -0.015).rotation.x = -0.25;
  add(head, geo.eye, '#1f2430', -0.07, 0.01, 0.18);
  add(head, geo.eye, '#1f2430', 0.07, 0.01, 0.18);
  const bubble = new THREE.Sprite(new THREE.SpriteMaterial({ map: bubbleTexture('content'), depthTest: false }));
  bubble.scale.set(0.5, 0.5, 1);
  bubble.position.y = 2.25;
  bubble.renderOrder = 11;
  root.add(bubble);
  return { root, body, legs, arms, head, bubble, label: null, labelText: '', shown: null };
}

/** Point d'une prise (ou de la face) en coordonnées monde, avec l'axe « haut » de la face et sa normale. */
function wallPoint(wall: Wall, seg: number, u: number, s: number) {
  const pts = profilePoints(wall.segments);
  const a = (((wall.segments[seg] as { angle: number }).angle) * Math.PI) / 180;
  const p0 = pts[seg] as { v: number; y: number };
  const v = p0.v + s * Math.sin(a);
  const y = p0.y + s * Math.cos(a);
  const f = wallFrame(wall.rot);
  const world = (uu: number, vv: number) => new THREE.Vector2(wall.x + f.tx * uu + f.nx * vv, wall.z + f.tz * uu + f.nz * vv);
  const p = world(u, v);
  return { x: p.x, y, z: p.y, normal: new THREE.Vector2(f.nx, f.nz), lean: Math.sin(a) };
}

export class PeopleLayer {
  private readonly group = new THREE.Group();
  private readonly people = new Map<number, Person>();
  private routes = new Map<number, { x: number; y: number; z: number; nx: number; nz: number; lean: number }[]>();
  private routesKey = '';
  private mats: Rect[] = [];
  private matsKey = '';

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
  }

  /** Points des prises de main d'un bloc, du départ au top (cache invalidé quand les prises changent). */
  private route(state: GameState, blocId: number) {
    const key = `${state.gym.holds.length}:${state.gym.nextId}`;
    if (key !== this.routesKey) {
      this.routes.clear();
      this.routesKey = key;
    }
    let r = this.routes.get(blocId);
    if (r) return r;
    const bloc = state.gym.blocs.find((b) => b.id === blocId);
    const wall = bloc && state.gym.walls.find((w) => w.id === bloc.wallId);
    r = [];
    if (bloc && wall) {
      const hands = state.gym.holds
        .filter((h) => h.blocId === blocId && h.role !== 'foot')
        .map((h) => {
          const { u, s } = insertLocal(wall.width, h.ix, h.iy);
          const p = wallPoint(wall, h.seg, u, s);
          return { ...p, sGlobal: wall.segments.slice(0, h.seg).reduce((a, x) => a + x.length, 0) + s };
        })
        .sort((a, b) => a.sGlobal - b.sGlobal);
      r = hands.map((h) => ({ x: h.x, y: h.y, z: h.z, nx: h.normal.x, nz: h.normal.y, lean: h.lean }));
    }
    this.routes.set(blocId, r);
    return r;
  }

  /** Le point est-il sur des tapis posés ? (on y marche 30 cm plus haut) */
  private onMats(state: GameState, x: number, z: number): boolean {
    const key = JSON.stringify(state.gym.walls.map((w) => [w.id, w.mats]));
    if (key !== this.matsKey) {
      this.mats = state.gym.walls.filter((w) => w.mats).map(wallMatsRect);
      this.matsKey = key;
    }
    return this.mats.some((r) => x > r.minX && x < r.maxX && z > r.minZ && z < r.maxZ);
  }

  sync(state: GameState, nowMs: number, t: number): void {
    const alive = new Set<number>();
    const ground: { p: Person; x: number; z: number }[] = [];
    for (const c of state.clients) {
      alive.add(c.id);
      let p = this.people.get(c.id);
      if (!p) {
        p = makePerson(c.look);
        this.people.set(c.id, p);
        this.group.add(p.root);
      }
      const onGround = this.pose(state, c, p, nowMs, t);
      if (onGround) {
        ground.push({ p, x: p.root.position.x, z: p.root.position.z });
        p.root.position.y = this.onMats(state, p.root.position.x, p.root.position.z) ? 0.3 : 0;
      } else p.shown = null;
      this.updateBubble(c, p, nowMs);
    }
    for (const [id, p] of this.people)
      if (!alive.has(id)) {
        this.group.remove(p.root);
        if (p.label) {
          p.label.material.map?.dispose();
          p.label.material.dispose();
        }
        p.bubble.material.dispose();
        this.people.delete(id);
      }
    this.separate(ground);
  }

  /** Pose et position d'un client. Renvoie vrai s'il est au sol (à écarter des autres). */
  private pose(state: GameState, c: Client, p: Person, now: number, t: number): boolean {
    const reset = () => {
      for (const l of p.legs) l.rotation.set(0, 0, 0);
      for (const a of p.arms) a.rotation.set(0, 0, 0);
      p.body.position.y = 0;
      p.head.rotation.set(0, 0, 0);
    };
    if (c.state === 'climbing' && c.attempt) {
      const route = this.route(state, c.attempt.blocId);
      if (route.length) {
        const a = c.attempt;
        const k = Math.max(0, Math.min(1, (now - a.startMs) / Math.max(1, a.endMs - a.startMs)));
        const f = k * a.reached * (route.length - 1);
        const i = Math.min(route.length - 2, Math.floor(f));
        const h0 = route[Math.max(0, i)]!;
        const h1 = route[Math.min(route.length - 1, i + 1)]!;
        const w = route.length > 1 ? f - Math.max(0, i) : 0;
        const hx = h0.x + (h1.x - h0.x) * w;
        const hy = h0.y + (h1.y - h0.y) * w;
        const hz = h0.z + (h1.z - h0.z) * w;
        // Le corps pend sous les mains, un peu décollé de la face (davantage dans les dévers).
        const off = 0.32 + 0.9 * Math.max(0, h0.lean);
        let y = Math.max(0.3, hy - 1.75);
        const left = a.endMs - now;
        if (!a.success && left < 700) y = 0.3 + (y - 0.3) * Math.max(0, left / 700) ** 2; // chute sur le tapis
        p.root.position.set(hx + h0.nx * off, y, hz + h0.nz * off);
        p.root.rotation.y = Math.atan2(-h0.nx, -h0.nz);
        const swing = Math.sin(t * 4 + c.id);
        p.arms[0]!.rotation.set(-2.7 + swing * 0.35, 0, 0);
        p.arms[1]!.rotation.set(-2.7 - swing * 0.35, 0, 0);
        p.legs[0]!.rotation.set(-0.6 - swing * 0.35, 0, 0);
        p.legs[1]!.rotation.set(-0.6 + swing * 0.35, 0, 0);
        p.body.position.y = 0;
        return false;
      }
    }
    reset();
    if ((c.state === 'walking' || c.state === 'arriving' || c.state === 'leaving') && c.path.length && now < c.untilMs + 1000) {
      const dist = ((now - c.moveStartMs) / 1000) * BEHAVIOUR.walkSpeed;
      const { p: pos, heading } = pointAlong([c.x, c.z], c.path, dist);
      p.root.position.set(pos[0], 0, pos[1]);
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
    if (c.state === 'resting') {
      // Assis par terre ou sur un banc : jambes devant, buste un peu plus bas
      p.legs[0]!.rotation.x = p.legs[1]!.rotation.x = -Math.PI / 2;
      p.body.position.y = -0.67;
      p.arms[0]!.rotation.z = -0.25;
      p.arms[1]!.rotation.z = 0.25;
    } else if (c.state === 'waiting') {
      p.head.rotation.x = 0.35 + Math.sin(t * 0.7 + c.id) * 0.05; // regarde le bloc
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
    const text = event?.text ?? '';
    if (text !== p.labelText) {
      if (p.label) {
        p.root.remove(p.label);
        p.label.material.map?.dispose();
        p.label.material.dispose();
        p.label = null;
      }
      if (text) {
        p.label = textSprite(text, { bg: 'rgba(31,36,48,0.85)', scale: 0.55 });
        p.label.position.y = 2.65;
        p.root.add(p.label);
      }
      p.labelText = text;
    }
  }

  /** Écarte légèrement les bonshommes trop proches (rendu seulement). */
  private separate(ground: { p: Person; x: number; z: number }[]): void {
    for (const g of ground) {
      const target = new THREE.Vector2(g.x, g.z);
      for (const o of ground) {
        if (o === g) continue;
        const dx = g.x - o.x;
        const dz = g.z - o.z;
        const d = Math.hypot(dx, dz);
        if (d < SPACING) {
          const push = (SPACING - d) / 2;
          const nx = d > 1e-4 ? dx / d : Math.cos(g.p.root.id);
          const nz = d > 1e-4 ? dz / d : Math.sin(g.p.root.id);
          target.x += nx * push;
          target.y += nz * push;
        }
      }
      g.p.shown = g.p.shown ? g.p.shown.lerp(target, 0.25) : target;
      g.p.root.position.x = g.p.shown.x;
      g.p.root.position.z = g.p.shown.y;
    }
  }
}
