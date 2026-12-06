import * as THREE from 'three';
import { CONSTRUCTION, profileMetrics, profilePoints, type WallSpec } from '../sim/building';
import { holdModel, holdRadius, insertGrid, insertLocal } from '../sim/holds';
import type { PlacedHold } from '../sim/setting';
import { buildHoldMesh } from './holdMesh';
import { disposeTree, ghostMat, lineMat, mat, textSprite } from './materials';
import { ENV_COLORS } from './palette';

export type GhostState = 'ok' | 'bad';

export const PANEL_T = 0.05; // épaisseur visible du contreplaqué
const MAT_H = 0.3;
/** Les prises sont un peu grossies en 3D pour rester lisibles en vue iso (la simulation garde les vraies tailles). */
export const HOLD_VISUAL_SCALE = 1.3;

/**
 * Construit le pan en 3D dans son repère local (x = largeur, z = vers la salle, y = haut),
 * puis le place et l'oriente. Utilisé pour les pans construits et pour le fantôme de l'outil.
 */
export function buildWallMesh(
  spec: WallSpec,
  opts: {
    ghost?: GhostState;
    issues?: string[];
    id?: number;
    holds?: PlacedHold[];
    /** Éditeur : les prises des autres blocs sont estompées. */
    focusBlocId?: number | null;
    /** Étiquette de cotation par bloc (couleur du scotch de départ quand elle diffère des prises). */
    labels?: Map<number, string>;
    /** Pan fermé (chantier) : rubalise devant les tapis. */
    closed?: boolean;
    /** Aide daltonisme : lettre de la couleur du bloc sous la prise de départ. */
    letters?: Map<number, string>;
  } = {},
): THREE.Group {
  const root = new THREE.Group();
  root.position.set(spec.x, 0, spec.z);
  root.rotation.y = (spec.rot * Math.PI) / 2;
  if (opts.id !== undefined) root.userData.pick = { kind: 'wall', id: opts.id };

  const ghost = opts.ghost;
  const gm = ghost ? ghostMat(ghost === 'ok' ? '#3fae5a' : '#d6453d') : null;
  const face = gm ?? mat(ENV_COLORS.ply);
  const frame = gm ?? mat(ENV_COLORS.steel);
  const W = spec.width;
  const pts = profilePoints(spec.segments);
  const { vMin, vMax } = profileMetrics(spec.segments);
  const vBack = vMin - CONSTRUCTION.structureDepthM;
  const top = pts[pts.length - 1] as { v: number; y: number };

  // Panneaux de contreplaqué, un par segment
  spec.segments.forEach((s, i) => {
    const p0 = pts[i] as { v: number; y: number };
    const p1 = pts[i + 1] as { v: number; y: number };
    const a = (s.angle * Math.PI) / 180;
    const panel = new THREE.Mesh(new THREE.BoxGeometry(W, s.length, PANEL_T), face);
    panel.position.set(0, (p0.y + p1.y) / 2 + (Math.sin(a) * PANEL_T) / 2, (p0.v + p1.v) / 2 - (Math.cos(a) * PANEL_T) / 2);
    panel.rotation.x = a;
    panel.castShadow = panel.receiveShadow = !ghost;
    panel.userData.segment = i;
    root.add(panel);
    if (!ghost) {
      panel.add(tNuts(W, s.length));
      // Délimitation (12.12) : liseré sombre sur les deux bords, pour voir où finit chaque pan
      for (const side of [-1, 1]) {
        const edge = new THREE.Mesh(new THREE.BoxGeometry(0.06, s.length, 0.012), mat('#2a2d35'));
        edge.position.set(side * (W / 2 - 0.03), 0, PANEL_T / 2 + 0.006);
        panel.add(edge);
      }
      const focus = opts.focusBlocId;
      for (const h of opts.holds ?? [])
        if (h.seg === i && !h.broken) panel.add(placeHold(h, W, s.length, focus !== undefined && focus !== null && h.blocId !== focus, opts.labels?.get(h.blocId), opts.letters?.get(h.blocId)));
    }
  });

  // Ossature : joues latérales, dos, dessus
  // Le bord avant des joues passe derrière le contreplaqué (pas de faces confondues avec le panneau).
  const normalOf = (i: number) => {
    const s = spec.segments[Math.max(0, Math.min(spec.segments.length - 1, i))]!;
    const a = (s.angle * Math.PI) / 180;
    return { v: Math.cos(a), y: -Math.sin(a) };
  };
  const front = pts.map((p, i) => {
    const n0 = normalOf(i - 1);
    const n1 = normalOf(i);
    return { v: p.v - ((n0.v + n1.v) / 2) * PANEL_T, y: p.y - ((n0.y + n1.y) / 2) * PANEL_T };
  });
  const shape = new THREE.Shape();
  shape.moveTo(front[0]!.v, Math.max(0, front[0]!.y));
  for (const p of front.slice(1)) shape.lineTo(p.v, p.y);
  shape.lineTo(vBack, top.y);
  shape.lineTo(vBack, 0);
  shape.closePath();
  for (const side of [-1, 1]) {
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.06, bevelEnabled: false });
    g.rotateY(-Math.PI / 2);
    const cheek = new THREE.Mesh(g, frame);
    // Les joues restent à l'intérieur de la largeur du pan : deux pans collés ne se chevauchent pas.
    cheek.position.x = side > 0 ? W / 2 : -W / 2 + 0.06;
    cheek.castShadow = !ghost;
    root.add(cheek);
  }
  const back = new THREE.Mesh(new THREE.BoxGeometry(W, top.y, 0.04), frame);
  back.position.set(0, top.y / 2, vBack + 0.02);
  const capDepth = top.v - vBack;
  const cap = new THREE.Mesh(new THREE.BoxGeometry(W, 0.06, capDepth), frame);
  cap.position.set(0, top.y + 0.03, vBack + capDepth / 2);
  for (const o of [back, cap]) {
    o.castShadow = !ghost;
    root.add(o);
  }

  // Tapis : posés, ou zone à équiper
  const matDepth = vMax + CONSTRUCTION.matMarginM;
  if (spec.mats && !ghost) {
    for (let u = -W / 2; u < W / 2 - 1e-6; u += 2) {
      const w = Math.min(2, W / 2 - u);
      for (let v = 0; v < matDepth - 1e-6; v += 2) {
        const d = Math.min(2, matDepth - v);
        const tile = new THREE.Mesh(new THREE.BoxGeometry(w - 0.03, MAT_H, d - 0.03), mat(ENV_COLORS.mat));
        tile.position.set(u + w / 2, MAT_H / 2, v + d / 2);
        tile.receiveShadow = true;
        root.add(tile);
      }
    }
  } else {
    const color = ghost ? (ghost === 'ok' ? '#3fae5a' : '#d6453d') : '#d6453d';
    const area = new THREE.Mesh(new THREE.PlaneGeometry(W, matDepth), ghostMat(color, spec.mats ? 0.35 : 0.18));
    area.rotation.x = -Math.PI / 2;
    area.position.set(0, 0.015, matDepth / 2);
    root.add(area);
    root.add(rectOutline(-W / 2, W / 2, 0, matDepth, color));
  }

  if (opts.closed && !ghost) root.add(barrier(W, matDepth));

  if (opts.issues?.length) {
    const warn = textSprite(`⚠ ${opts.issues[0]}`, { bg: '#d6453d', scale: 0.8 });
    warn.position.set(0, top.y + 0.6, (vBack + top.v) / 2);
    root.add(warn);
  }
  return root;
}

/** Prise posée sur son insert, dans le repère du panneau (centre du segment), avec le scotch de départ / top. */
const letterTextures = new Map<string, THREE.CanvasTexture>();
/** Pastille blanche avec la lettre de la couleur (J, V, B, R, N, Vi, Bc). */
function letterTexture(letter: string): THREE.CanvasTexture {
  const cached = letterTextures.get(letter);
  if (cached) return cached;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.roundRect(2, 2, 60, 60, 12);
  g.fill();
  g.strokeStyle = '#1f2430';
  g.lineWidth = 4;
  g.stroke();
  g.fillStyle = '#1f2430';
  g.font = `900 ${letter.length > 1 ? 30 : 40}px "Segoe UI", system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(letter, 32, 35);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  letterTextures.set(letter, t);
  return t;
}

function placeHold(h: PlacedHold, W: number, L: number, dim = false, tagColor?: string, letter?: string): THREE.Group {
  const { u, s } = insertLocal(W, h.ix, h.iy);
  const g = new THREE.Group();
  g.position.set(u, s - L / 2, PANEL_T / 2);
  const mesh = buildHoldMesh(h.model, h.color, dim ? 0.3 : 1);
  mesh.rotation.z = (-(h.rot + (h.spun ? 100 : 0)) * Math.PI) / 180; // une prise tournée pend de travers
  mesh.scale.setScalar(HOLD_VISUAL_SCALE);
  g.add(mesh);
  if (h.role === 'start' || h.role === 'top') {
    const r = holdRadius(holdModel(h.model));
    const tapes = h.role === 'top' ? [-0.025, 0.025] : [0];
    for (const dx of tapes) {
      const tape = new THREE.Mesh(new THREE.PlaneGeometry(0.035, 0.07), mat(tagColor ?? '#f7f5ee'));
      tape.position.set(dx, -r * HOLD_VISUAL_SCALE - 0.045, 0.002);
      g.add(tape);
    }
    if (letter && h.role === 'start') {
      const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.17), new THREE.MeshBasicMaterial({ map: letterTexture(letter), transparent: true }));
      tag.position.set(0, -r * HOLD_VISUAL_SCALE - 0.19, 0.004);
      g.add(tag);
    }
  }
  g.userData.holdId = h.id;
  return g;
}

/** Rubalise rouge et blanche tendue entre deux poteaux, au bord des tapis. */
function barrier(W: number, depth: number): THREE.Group {
  const g = new THREE.Group();
  const z = depth + 0.15;
  for (const x of [-W / 2, W / 2]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 1, 6), mat('#46464f'));
    post.position.set(x, 0.5, z);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.05, 10), mat('#2b2b30'));
    base.position.set(x, 0.025, z);
    g.add(post, base);
  }
  const n = Math.max(2, Math.round(W / 0.4));
  for (let i = 0; i < n; i++) {
    const seg = new THREE.Mesh(new THREE.BoxGeometry(W / n, 0.08, 0.01), mat(i % 2 ? '#f5f5f5' : '#d6453d'));
    seg.position.set(-W / 2 + (i + 0.5) * (W / n), 0.92, z);
    g.add(seg);
  }
  return g;
}

function tNuts(W: number, L: number): THREE.InstancedMesh {
  const { nx, ny } = insertGrid(W, L);
  const mesh = new THREE.InstancedMesh(new THREE.CircleGeometry(0.011, 6), mat('#3a332b'), nx * ny);
  const o = new THREE.Object3D();
  let i = 0;
  for (let ix = 0; ix < nx; ix++)
    for (let iy = 0; iy < ny; iy++) {
      const p = insertLocal(W, ix, iy);
      o.position.set(p.u, p.s - L / 2, PANEL_T / 2 + 0.001);
      o.updateMatrix();
      mesh.setMatrixAt(i++, o.matrix);
    }
  return mesh;
}

function rectOutline(u0: number, u1: number, v0: number, v1: number, color: string): THREE.LineLoop {
  const y = 0.02;
  const g = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(u0, y, v0),
    new THREE.Vector3(u1, y, v0),
    new THREE.Vector3(u1, y, v1),
    new THREE.Vector3(u0, y, v1),
  ]);
  return new THREE.LineLoop(g, lineMat(color));
}

export { disposeTree };
