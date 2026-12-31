// What people wear in the dungeon: potato sacks and chains for the agents, a monk's robe, a beard and a burning crown for their Lord.
// Sizes are for a ball of radius 1, facing +z.
import * as THREE from './vendor/three.min.js';
import { join, still } from './merge.js';
import { dance, flame, matt } from './dungeon.js';
import { sheet } from './world.js';

const M = (color, more) => (more?.metalness ? new THREE.MeshStandardMaterial({ color, ...more }) : matt(color, more));
const part = (g, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); return o; };

function weave(base, words) {
  const s = sheet(512, 512); s.paint((c, W, H) => {
    c.fillStyle = base; c.fillRect(0, 0, W, H);
    for (let i = 0; i < W; i += 8) { c.fillStyle = `rgba(40,22,6,${0.1 + (i * 7 % 5) * 0.035})`; c.fillRect(i, 0, 3, H); c.fillRect(0, i, W, 3); c.fillStyle = 'rgba(255,235,190,.09)'; c.fillRect(i + 4, 0, 2, H); }
    if (words) { c.fillStyle = 'rgba(58,28,8,.75)'; c.textAlign = 'center'; c.font = '700 84px Atkinson, sans-serif'; c.fillText(words, W / 2, H / 2); }
  }); return s.map;
}
let cloth = null; const cloths = () => (cloth ||= {
  sack: M('#ffffff', { map: weave('#b89a68'), side: THREE.DoubleSide }), hem: M('#cdb480'), robe: M('#ffffff', { map: weave('#54432e'), side: THREE.DoubleSide }), fold: M('#47371f'), rope: M('#d8c08a'), beard: M('#e6e3dc'), stamp: M('#ffffff', { map: weave('#b89a68', 'POTATOES') }), iron: M('#55545f', { metalness: 0.7, roughness: 0.4 }), patch: M('#80683f'),
});

/** Cloth all round the ball, but for a hole the face looks out of. `hole` is how wide it is and `up` how far it tips back, in radians. */
function wrapped(r, hole, up, creases) {
  const g = new THREE.SphereGeometry(r, 56, 30, 0, Math.PI * 2, hole, Math.PI - hole).rotateX(Math.PI / 2 - up), p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const a = Math.atan2(v.x, v.z), low = Math.max(0, -v.y); v.multiplyScalar(1 + Math.sin(a * creases + v.y * 3) * 0.018 * (0.5 + low) + low * 0.05); p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals(); return g;
}
function hem(r, hole, up, thick, material) { const o = new THREE.Group(); o.add(part(new THREE.TorusGeometry(Math.sin(hole) * r, thick, 10, 48), material, 0, 0, Math.cos(hole) * r)); o.rotation.x = -up; return o; }

/** A potato sack with a hole cut for the face. Its two bottom corners flop out at the top, and an iron belt takes the chains. */
export function sack() {
  const c = cloths(), g = new THREE.Group(), label = part(new THREE.SphereGeometry(1.095, 24, 10, Math.PI * 1.5 - 0.62, 1.24, Math.PI / 2 - 0.36, 0.72), c.stamp); // on the back
  g.add(part(wrapped(1.055, 0.8, 0.24, 9), c.sack), hem(1.06, 0.8, 0.24, 0.045, c.hem));
  for (const s of [-1, 1]) g.add(part(new THREE.SphereGeometry(0.2, 12, 10).scale(1.5, 0.8, 0.7), c.sack, s * 0.78, 0.84, -0.2, 0, 0, s * 0.35));
  g.add(label, part(new THREE.BoxGeometry(0.4, 0.36, 0.04), c.patch, 0.72, 0.34, -0.76, 0, Math.PI - 0.76, 0.2));
  g.add(part(new THREE.TorusGeometry(0.9, 0.06, 8, 48), c.iron, 0, -0.68, 0, Math.PI / 2)); for (const s of [-1, 1]) g.add(part(new THREE.TorusGeometry(0.1, 0.032, 8, 18), c.iron, s * 1, -0.68, 0));
  g.traverse(o => { if (o.isMesh) { still(o); o.userData.cast = o.material === c.sack; } }); join(g); return g; // only the cloth is worth a shadow
}

/** The Lord of the Agents. Call tick(t) to keep his crown burning. With your logo in place of his `face`, he wears only the robe. */
export function lord(face = true) {
  const c = cloths(), g = new THREE.Group(), blob = (x, y, z, sx, sy, sz, rz = 0, rx = 0) => new THREE.SphereGeometry(1, 14, 10).applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, rz)), new THREE.Vector3(sx, sy, sz)));
  const skirt = [[1.0, -0.2], [1.06, -0.5], [1.09, -0.8], [1.12, -1.04], [1.13, -1.5]].map(p => new THREE.Vector2(...p));
  g.add(part(wrapped(1.06, 0.88, 0.2, 7), c.robe), hem(1.07, 0.9, 0.2, 0.12, c.fold), part(new THREE.LatheGeometry(skirt, 40), c.robe), part(new THREE.TorusGeometry(1.08, 0.05, 8, 48), c.rope, 0, -0.62, 0, Math.PI / 2));
  g.traverse(o => { o.userData.cast = o.material === c.robe; }); if (!face) return g;
  // the beard: rows of locks, widest at the cheeks and running to a point
  const locks = [];
  for (let row = 0; row < 8; row++) { const y = -0.48 - row * 0.19, half = 0.68 * (1 - row / 9), n = Math.max(1, 7 - row); for (let i = 0; i < n; i++) { const x = n > 1 ? -half + 2 * half * i / (n - 1) : 0, z = Math.sqrt(Math.max(0.1, 1.1 - x * x - Math.min(0.42, y * y * 0.5))) + 0.06 + row * 0.012; locks.push(blob(x, y, z, 0.17, 0.27, 0.13, x * 0.45)); } }
  for (const s of [-1, 1]) { for (const [x, y] of [[0.75, 0.12], [0.75, -0.08], [0.7, -0.27], [0.6, -0.42]]) locks.push(blob(s * x, y, Math.sqrt(1 - x * x - y * y) + 0.05, 0.11, 0.17, 0.1)); locks.push(blob(s * 0.19, -0.13, 1.02, 0.23, 0.085, 0.08, -s * 0.28), blob(s * 0.41, -0.22, 0.95, 0.12, 0.06, 0.06, -s * 0.75), blob(s * 0.34, 0.42, 0.88, 0.17, 0.055, 0.06, -s * 0.18)); } // sideburns, moustache, eyebrows
  g.add(part(THREE.mergeGeometries(locks), c.beard));
  const fires = Array.from({ length: 9 }, (_, i) => { const f = flame(i % 2 ? 0.62 : 0.82), a = i / 9 * Math.PI * 2; f.position.set(Math.sin(a) * 0.56, 0.82, Math.cos(a) * 0.56 - 0.05); f.rotation.set(Math.cos(a) * 0.2, 0, -Math.sin(a) * 0.2); g.add(f); return f; });
  g.add(part(new THREE.TorusGeometry(0.58, 0.065, 8, 40), new THREE.MeshBasicMaterial({ color: '#ff7a1c' }), 0, 0.88, -0.05, Math.PI / 2));
  g.userData.tick = t => fires.forEach((f, i) => dance(f, t, i)); g.userData.tick(0); return g;
}
/** Wide sleeve for his writing hand. */
export const sleeve = () => part(new THREE.CylinderGeometry(0.14, 0.27, 0.42, 18, 1, true), cloths().robe, 0.06, -0.12, -0.22, 1.05);

// ---------------------------------------------------------------- chains

const LINKS = 15, up = new THREE.Vector3(0, 1, 0), o = new THREE.Object3D(), p = new THREE.Vector3(), q = new THREE.Vector3(), way = new THREE.Vector3(), roll = new THREE.Quaternion();
/** Two chains, one from each side of an agent's belt to the end of the table, that swing along as they move. */
export class Chains {
  constructor(scene) { this.scene = scene; this.mesh = new THREE.InstancedMesh(new THREE.TorusGeometry(0.062, 0.02, 5, 9).scale(0.72, 1.25, 1), cloths().iron, LINKS * 2); this.last = {}; scene.add(this.mesh); }
  /** `at` is the middle of the ball, `turn` which way it faces, and `home` its desk. */
  hang(at, r, turn, home) {
    const l = this.last; if (l.home === home && Math.abs(at.x - l.x) + Math.abs(at.y - l.y) + Math.abs(at.z - l.z) + Math.abs(turn - l.turn) < 0.004) return; // nothing has moved
    if (l.home !== home) this.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(home.x, 0.8, home.z - 0.4), 2.6); this.last = { home, turn, x: at.x, y: at.y, z: at.z };
    [-1, 1].forEach((s, k) => {
      const ax = at.x + Math.cos(turn) * s * r * 1.1, ay = at.y - r * 0.66, az = at.z - Math.sin(turn) * s * r * 1.1, bx = home.x + s * (home.stand ? 0.07 : 1.31), by = home.stand ? 0.5 : 0.7, bz = home.z + (home.stand ? -0.1 : 0.1);
      const point = (t, v) => { const sag = 4 * t * (1 - t); return v.set(ax + (bx - ax) * t + s * sag * 0.16, Math.max(0.05, ay + (by - ay) * t - sag * 0.3), az + (bz - az) * t); };
      for (let i = 0; i < LINKS; i++) { const t = (i + 0.5) / LINKS; point(t, p); point(t + 0.02, q); way.subVectors(q, p).normalize(); o.position.copy(p); o.quaternion.setFromUnitVectors(up, way); if (i % 2) o.quaternion.multiply(roll.setFromAxisAngle(up, Math.PI / 2)); o.updateMatrix(); this.mesh.setMatrixAt(k * LINKS + i, o.matrix); }
    }); this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose() { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.dispose(); }
}
