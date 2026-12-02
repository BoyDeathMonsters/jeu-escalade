import * as THREE from 'three';
import { CONSTRUCTION, profileMetrics, profilePoints, type WallSpec } from '../sim/building';
import { disposeTree, ghostMat, lineMat, mat, textSprite } from './materials';
import { ENV_COLORS } from './palette';

export type GhostState = 'ok' | 'bad';

const PANEL_T = 0.05; // épaisseur visible du contreplaqué
const MAT_H = 0.3;

/**
 * Construit le pan en 3D dans son repère local (x = largeur, z = vers la salle, y = haut),
 * puis le place et l'oriente. Utilisé pour les pans construits et pour le fantôme de l'outil.
 */
export function buildWallMesh(spec: WallSpec, opts: { ghost?: GhostState; issues?: string[]; id?: number } = {}): THREE.Group {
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
    root.add(panel);
    if (!ghost) panel.add(tNuts(W, s.length));
  });

  // Ossature : joues latérales, dos, dessus
  const shape = new THREE.Shape();
  shape.moveTo(pts[0]!.v, pts[0]!.y);
  for (const p of pts.slice(1)) shape.lineTo(p.v, p.y);
  shape.lineTo(vBack, top.y);
  shape.lineTo(vBack, 0);
  shape.closePath();
  for (const side of [-1, 1]) {
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.06, bevelEnabled: false });
    g.rotateY(-Math.PI / 2);
    const cheek = new THREE.Mesh(g, frame);
    cheek.position.x = side * (W / 2) + (side > 0 ? 0.06 : 0);
    cheek.castShadow = !ghost;
    root.add(cheek);
  }
  const back = new THREE.Mesh(new THREE.BoxGeometry(W, top.y, 0.04), frame);
  back.position.set(0, top.y / 2, vBack);
  const capDepth = top.v - vBack;
  const cap = new THREE.Mesh(new THREE.BoxGeometry(W + 0.12, 0.06, capDepth), frame);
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

  if (opts.issues?.length) {
    const warn = textSprite(`⚠ ${opts.issues[0]}`, { bg: '#d6453d', scale: 0.8 });
    warn.position.set(0, top.y + 0.6, (vBack + top.v) / 2);
    root.add(warn);
  }
  return root;
}

function tNuts(W: number, L: number): THREE.InstancedMesh {
  const step = 0.2;
  const nx = Math.max(1, Math.floor(W / step));
  const ny = Math.max(1, Math.floor(L / step));
  const mesh = new THREE.InstancedMesh(new THREE.CircleGeometry(0.011, 6), mat('#3a332b'), nx * ny);
  const o = new THREE.Object3D();
  let i = 0;
  for (let ix = 0; ix < nx; ix++)
    for (let iy = 0; iy < ny; iy++) {
      o.position.set(-W / 2 + step / 2 + ix * step + ((iy % 2) - 0.5) * (step / 4), -L / 2 + step / 2 + iy * step, PANEL_T / 2 + 0.001);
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
