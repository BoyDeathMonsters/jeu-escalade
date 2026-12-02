import * as THREE from 'three';
import { DECOR_DEFS, type DecorSpec } from '../sim/building';
import { ghostMat, mat } from './materials';
import type { GhostState } from './wallMesh';

/**
 * Décor posé contre un mur du bâtiment. Repère local : x le long du mur, z vers la salle, y vers le haut.
 * Brosses : un râtelier fixé au mur et trois brosses à long manche accrochées tête en haut.
 */
export function buildDecorMesh(spec: DecorSpec, opts: { ghost?: GhostState; id?: number } = {}): THREE.Group {
  const root = new THREE.Group();
  root.position.set(spec.x, 0, spec.z);
  root.rotation.y = (spec.rot * Math.PI) / 2;
  if (opts.id !== undefined) root.userData.pick = { kind: 'decor', id: opts.id };
  const gm = opts.ghost ? ghostMat(opts.ghost === 'ok' ? '#3fae5a' : '#d6453d', 0.55) : null;
  const m = (color: string) => gm ?? mat(color);
  const W = DECOR_DEFS[spec.type].widthM;
  const add = (geo: THREE.BufferGeometry, color: string, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geo, m(color));
    mesh.position.set(x, y, z);
    mesh.castShadow = !opts.ghost;
    root.add(mesh);
    return mesh;
  };

  // Râtelier : une latte de bois vissée au mur, avec des crochets.
  add(new THREE.BoxGeometry(W * 0.9, 0.08, 0.03), '#8a6a45', 0, 1.62, 0.02);
  const handles = ['#9aa3ad', '#2f7fd6', '#9aa3ad'];
  [-0.3, 0, 0.3].forEach((x, i) => {
    const len = 1.55 - (i % 2) * 0.15;
    add(new THREE.BoxGeometry(0.025, 0.06, 0.08), '#46464f', x * W, 1.62, 0.06); // crochet
    const handle = add(new THREE.CylinderGeometry(0.014, 0.014, len, 6), handles[i]!, x * W, 1.66 - len / 2 + 0.12, 0.1);
    handle.rotation.z = (i - 1) * 0.04;
    // Tête de brosse : semelle en bois et poils sombres tournés vers la salle.
    const headY = 1.66 + 0.12;
    add(new THREE.BoxGeometry(0.07, 0.13, 0.035), '#b98a55', x * W, headY, 0.1);
    add(new THREE.BoxGeometry(0.06, 0.12, 0.035), '#1f2430', x * W, headY, 0.135);
    add(new THREE.CylinderGeometry(0.02, 0.02, 0.05, 6), '#1f2430', x * W, 1.66 - len + 0.14, 0.1); // embout
  });
  if (opts.ghost) {
    const foot = new THREE.Mesh(new THREE.PlaneGeometry(W, DECOR_DEFS[spec.type].depthM), m('#3fae5a'));
    foot.rotation.x = -Math.PI / 2;
    foot.position.set(0, 0.015, DECOR_DEFS[spec.type].depthM / 2);
    root.add(foot);
  }
  return root;
}
