import * as THREE from 'three';
import { ZONE_DEFS, type ZoneSpec, type ZoneType } from '../sim/building';
import { ghostMat, lineMat, mat, textSprite } from './materials';
import { ENV_COLORS } from './palette';
import type { GhostState } from './wallMesh';

export const ZONE_COLORS: Record<ZoneType, string> = { accueil: '#ff7a3d', vestiaire: '#2f7fd6', repos: '#3fae5a' };

/** Zone au sol (surcouche colorée + étiquette) avec son mobilier. */
export function buildZoneMesh(zone: ZoneSpec, opts: { ghost?: GhostState; id?: number } = {}): THREE.Group {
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
  root.add(furniture(zone));
  return root;
}

function box(w: number, h: number, d: number, color: string, x: number, y: number, z: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  return m;
}

/** Pot de trépieds en libre-service (pour se filmer) : simple décor. */
function tripodPot(): THREE.Group {
  const g = new THREE.Group();
  const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.16, 0.45, 10), mat('#2f7fd6'));
  bucket.position.y = 0.225;
  bucket.castShadow = true;
  g.add(bucket);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.02, 4, 12), mat('#1f5fa8'));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.45;
  g.add(rim);
  // Trépieds repliés : trois pieds serrés et une rotule, plantés en éventail dans le pot.
  [
    [0.06, 0.03, 0.2, 0.15],
    [-0.07, 0.05, -0.25, 0.1],
    [0.0, -0.08, 0.05, -0.22],
    [-0.04, -0.02, 0.12, 0.05],
  ].forEach(([x, z, tx, tz], i) => {
    const t = new THREE.Group();
    t.position.set(x!, 0.12, z!);
    t.rotation.set(tz!, 0, -tx!);
    const len = 0.7 + (i % 2) * 0.12;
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

function furniture(zone: ZoneSpec): THREE.Group {
  const g = new THREE.Group();
  const { w, d } = zone;
  const alongX = w >= d;
  const L = alongX ? w : d; // côté long
  const place = (o: THREE.Object3D, along: number, across: number) => {
    // along = position sur le côté long, across = sur le côté court
    if (alongX) o.position.set(along, o.position.y, across);
    else {
      o.position.set(across, o.position.y, along);
      o.rotation.y = Math.PI / 2;
    }
    g.add(o);
  };
  const S = alongX ? d : w;

  if (zone.type === 'accueil') {
    const desk = new THREE.Group();
    const len = Math.min(2.4, L - 0.6);
    desk.add(box(len, 1.05, 0.65, ENV_COLORS.wood, 0, 0.525, 0));
    desk.add(box(len + 0.1, 0.05, 0.75, '#7a5536', 0, 1.075, 0));
    desk.add(box(0.5, 0.34, 0.04, '#1f2430', -len / 4, 1.3, -0.15));
    desk.add(box(0.3, 0.9, 0.3, '#46464f', len / 2 + 0.5, 0.45, 0)); // borne / tourniquet
    const pot = tripodPot();
    pot.position.set(-len / 2 - 0.35, 0, 0.1);
    desk.add(pot);
    place(desk, L / 2, S / 2);
  } else if (zone.type === 'vestiaire') {
    const n = Math.max(2, Math.floor((L - 0.4) / 0.55));
    for (let i = 0; i < n; i++) {
      const locker = box(0.5, 1.8, 0.5, i % 2 ? '#5b7fa8' : '#6a8fb8', 0, 0.9, 0);
      place(locker, 0.2 + 0.275 + i * 0.55, 0.3);
    }
    if (S >= 2) place(box(Math.min(2, L - 0.6), 0.45, 0.4, ENV_COLORS.wood, 0, 0.225, 0), L / 2, S - 0.8);
  } else {
    const n = Math.max(1, Math.floor(L / 2.5));
    for (let i = 0; i < n; i++) place(box(1.8, 0.45, 0.45, ENV_COLORS.wood, 0, 0.225, 0), (L / n) * (i + 0.5), S / 2);
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.4, 8), mat('#b5643c'));
    pot.position.y = 0.2;
    const leaves = new THREE.Mesh(new THREE.IcosahedronGeometry(0.45, 0), mat('#4f9a5a'));
    leaves.position.y = 0.8;
    const plant = new THREE.Group();
    plant.add(pot, leaves);
    place(plant, 0.4, 0.4);
  }
  return g;
}
