import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Optimisation (12.17) : tout le décor fixe (pans, prises, meubles, brosses) est fusionné en quelques
 * maillages, un par matériau, au lieu de centaines d'objets dessinés un par un. Les objets d'origine
 * restent dans la scène, cachés : ils servent toujours à la sélection au clic (le rayon ignore la visibilité).
 * Ce qui bouge (board LED) et les étiquettes (sprites) ne sont pas fusionnés.
 */
export function batchStatic(root: THREE.Group): THREE.Group {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const groups = new Map<string, { material: THREE.Material; cast: boolean; receive: boolean; geos: THREE.BufferGeometry[]; uv: boolean }>();
  const skip = (o: THREE.Object3D): boolean => {
    for (let p: THREE.Object3D | null = o; p && p !== root; p = p.parent) if (p.userData.boardZone !== undefined || p.userData.noBatch) return true;
    return false;
  };
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.visible || Array.isArray(m.material) || skip(m)) return;
    meshes.push(m);
  });
  for (const m of meshes) {
    const material = m.material as THREE.Material;
    if (material.transparent) continue; // le tri des objets transparents doit rester par objet
    const uv = !!(material as THREE.MeshStandardMaterial).map;
    const key = `${material.uuid}|${m.castShadow}|${m.receiveShadow}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { material, cast: m.castShadow, receive: m.receiveShadow, geos: [], uv }));
    const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    // Mêmes attributs pour tout le lot : position, normale (et coordonnées de texture si besoin)
    for (const name of Object.keys(geo.attributes)) if (name !== 'position' && name !== 'normal' && !(uv && name === 'uv')) geo.deleteAttribute(name);
    if (!geo.attributes.normal) geo.computeVertexNormals();
    if (uv && !geo.attributes.uv) {
      geo.dispose();
      continue;
    }
    geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
    geo.clearGroups();
    g.geos.push(geo);
    m.visible = false;
  }
  const out = new THREE.Group();
  out.name = 'batch';
  for (const g of groups.values()) {
    const merged = g.geos.length === 1 ? g.geos[0]! : mergeGeometries(g.geos, false);
    for (const x of g.geos) if (x !== merged) x.dispose();
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, g.material);
    mesh.castShadow = g.cast;
    mesh.receiveShadow = g.receive;
    mesh.matrixAutoUpdate = false;
    out.add(mesh);
  }
  return out;
}
