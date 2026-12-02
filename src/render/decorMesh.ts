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
  [-0.3, 0, 0.3].forEach((u, i) => {
    // Tout est aligné sur l'axe du manche (x, z) : embout, manche, tête et poils.
    const x = u * W;
    const z = 0.1;
    const top = 1.9 - (i % 2) * 0.08; // haut du manche
    const len = 1.6 - (i % 2) * 0.12;
    add(new THREE.BoxGeometry(0.03, 0.05, 0.09), '#46464f', x, 1.62, 0.055); // crochet
    add(new THREE.CylinderGeometry(0.014, 0.014, len, 8), handles[i]!, x, top - len / 2, z);
    add(new THREE.CylinderGeometry(0.019, 0.019, 0.06, 8), '#1f2430', x, top - len - 0.02, z); // embout en bas
    // Tête de brosse : semelle en bois centrée sur le manche, poils côté salle.
    add(new THREE.BoxGeometry(0.075, 0.14, 0.03), '#b98a55', x, top + 0.06, z);
    add(new THREE.BoxGeometry(0.065, 0.12, 0.03), '#1f2430', x, top + 0.06, z + 0.03);
  });
  if (opts.ghost) {
    const foot = new THREE.Mesh(new THREE.PlaneGeometry(W, DECOR_DEFS[spec.type].depthM), m('#3fae5a'));
    foot.rotation.x = -Math.PI / 2;
    foot.position.set(0, 0.015, DECOR_DEFS[spec.type].depthM / 2);
    root.add(foot);
  }
  return root;
}
