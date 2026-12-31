// Joins things that never move into as few pieces as possible, because every separate piece is another job for the graphics card.
import * as THREE from './vendor/three.min.js';

/** Marks a mesh as never moving on its own, so `join` can take it. */
export const still = m => { m.userData.still = true; return m; };

/** Joins every marked mesh under `root` that shares a material. They still move with `root`. */
export function join(root) {
  root.updateWorldMatrix(true, true); const from = root.matrixWorld.clone().invert(), lots = new Map(), found = [];
  root.traverse(m => { if (m.userData.still) found.push(m); });
  for (const m of found) { const key = [m.material.uuid, m.castShadow, m.receiveShadow, !!m.userData.cast].join(); if (!lots.has(key)) lots.set(key, []); lots.get(key).push(m); }
  for (const lot of lots.values()) {
    if (lot.length < 2) continue;
    const parts = lot.map(m => m.geometry.clone().applyMatrix4(from.clone().multiply(m.matrixWorld))), all = new THREE.Mesh(THREE.mergeGeometries(parts), lot[0].material);
    all.castShadow = lot[0].castShadow; all.receiveShadow = lot[0].receiveShadow; all.userData.cast = lot[0].userData.cast; for (const g of parts) g.dispose();
    for (const m of lot) { m.parent.remove(m); m.geometry.dispose(); } root.add(all);
  }
}
