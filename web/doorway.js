// The double doors everyone arrives by, which also lead out to the corridor. They stay shut, and nothing behind them is drawn, until you walk up to them.
import * as THREE from './vendor/three.min.js';
import { DOORWAY, ROOM } from './room.js';
import { is } from './theme.js';

const Z = ROOM.d / 2, { x: C, w, h } = DOORWAY, HALF = w / 2, NEAR = { x: 2.6, z: 4.2 }, SECONDS = 0.5;

/** Should the doors be open? Yes if you are close to them on either side, or being taken through them. */
export function wanted({ pos, trip, far }) {
  if (far) return false; if (trip && (trip.from.pos.z > Z) !== (trip.to.pos.z > Z)) return Math.max(trip.from.pos.y, trip.to.pos.y) < ROOM.h;
  return Math.abs(pos.x - C) < NEAR.x && Math.abs(pos.z - Z) < NEAR.z;
}

/** `steel` is what the doors are made of, `surround` what goes round them, and `iron` the straps across them in the dungeon. */
export function buildDoorway(scene, { box, blocks, steel, surround, iron }) {
  const edge = [[-2.3, 0], [-2.3, 4.2], [2.3, 4.2], [2.3, 0], [HALF, 0], [HALF, h], [-HALF, h], [-HALF, 0]].map(p => new THREE.Vector2(...p));
  const round = new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape(edge), { depth: 0.3, bevelEnabled: false }), surround); round.position.set(C, 0, Z - 0.25); round.castShadow = round.receiveShadow = true; scene.add(round);

  // They stand just inside the wall, so they are out of sight once they have slid into it
  const group = new THREE.Group(), leaves = [], targets = []; group.position.set(C, 0, Z + 0.1); scene.add(group);
  const part = (into, g, m, x, y, z) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.receiveShadow = true; into.add(o); return o; };
  if (is('fab')) { // a roller shutter, which goes up
    const leaf = new THREE.Group(); targets.push(part(leaf, new THREE.BoxGeometry(w + 0.2, h + 0.04, 0.04), steel, 0, h / 2 + 0.02, 0));
    const slats = Array.from({ length: 16 }, (_, i) => new THREE.CylinderGeometry(0.07, 0.07, w + 0.16, 8, 1).rotateZ(Math.PI / 2).translate(0, 0.1 + i * 0.211, -0.03)); part(leaf, THREE.mergeGeometries(slats), steel, 0, 0, 0);
    group.add(leaf); leaves.push(k => { leaf.position.y = k * (h + 0.1); });
  } else for (const s of [-1, 1]) {
    const leaf = new THREE.Group(), wide = HALF + 0.1; targets.push(part(leaf, box(wide, h + 0.06, 0.1, 0.02), steel, s * (wide / 2 + 0.006), h / 2 + 0.03, 0));
    if (iron) { for (const y of [0.6, 1.65, 2.7]) part(leaf, new THREE.BoxGeometry(wide - 0.04, 0.16, 0.05), iron, s * wide / 2, y, -0.05); part(leaf, new THREE.TorusGeometry(0.15, 0.03, 8, 20), iron, s * 0.3, 1.35, -0.09); }
    if (s < 0) targets.push(part(leaf, new THREE.BoxGeometry(0.06, h, 0.04), steel, 0, h / 2, 0.02)); // behind the join, or a click dead centre goes between them
    group.add(leaf); leaves.push(k => { leaf.position.x = s * k * (HALF + 0.04); });
  }
  for (const t of targets) t.userData.open = { type: 'door' };

  const shut = [C - HALF, C + HALF, Z, Z + 0.3, 99]; blocks.push(shut); let k = null; // the last number is how high the top of it is, so -1 is nothing to walk into
  return { group, targets, get ajar() { return !!k; },
    frame(dt, want, calm) {
      const to = want ? 1 : 0; if (k === to) return; k = k === null || calm ? to : THREE.MathUtils.clamp(k + (want ? dt : -dt) / SECONDS, 0, 1);
      const e = k * k * (3 - 2 * k); for (const move of leaves) move(e); shut[4] = k > 0.5 ? -1 : 99;
    } };
}
