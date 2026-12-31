// The fab shop: steel benches, plasma-cut signs, gas bottles and sheet-metal machines. world.js puts these in when that theme is on.
// It also says where agents go when their job is done, and which bit of metalwork they get on with there.
import * as THREE from './vendor/three.min.js';
import { clear } from './dungeon.js';
import { ROOM } from './room.js';
import { sheet } from './world.js';

const X = ROOM.w / 2, Z = ROOM.d / 2, V = (x, y, z) => new THREE.Vector3(x, y, z);
const mat = (color, more = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, ...more });
const dice = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const cyl = (r, h, n = 18, top = r) => new THREE.CylinderGeometry(top, r, h, n), box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const soft = (w, h, d, r = 0.05) => new THREE.RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.1, h / 2.1, d / 2.1));

/** Collects parts, then turns them into one mesh per material, so a machine with fifty pieces costs only a few draws. */
class Kit {
  constructor(scene) { this.scene = scene; this.sets = new Map(); this.base = new THREE.Matrix4(); this.o = new THREE.Object3D(); }
  /** Everything after this is placed relative to here. */
  at(x, y, z, ry = 0) { this.o.position.set(x, y, z); this.o.rotation.set(0, ry, 0); this.o.scale.setScalar(1); this.o.updateMatrix(); this.base.copy(this.o.matrix); return this; }
  put(material, geometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    this.o.position.set(x, y, z); this.o.rotation.set(rx, ry, rz); this.o.scale.setScalar(1); this.o.updateMatrix();
    const g = (geometry.index ? geometry.toNonIndexed() : geometry).applyMatrix4(this.o.matrix).applyMatrix4(this.base); if (!this.sets.has(material)) this.sets.set(material, []); this.sets.get(material).push(g); return this;
  }
  /** A tube through some points: straight if there are two, bent if there are more. */
  tube(material, r, ...points) { const p = points.map(q => V(...q)); return this.put(material, new THREE.TubeGeometry(p.length > 2 ? new THREE.CatmullRomCurve3(p) : new THREE.LineCurve3(...p), p.length > 2 ? 24 : 1, r, 10)); }
  done() { for (const [material, parts] of this.sets) { const m = new THREE.Mesh(THREE.mergeGeometries(parts), material); m.castShadow = m.receiveShadow = true; this.scene.add(m); } this.sets.clear(); }
}

// ---------------------------------------------------------------- where everything stands

/** How high the middle of a head is, for someone in boiler suit and boots standing on the floor. */
export const TALL = 1.47;
const NEAR = 1.08; // from what you are working on to the middle of you
/** Turns a place beside a bench or machine into a place in the room. Each one has its worker on its +z side, facing -z. */
const beside = ({ x, z, ry }, side, out = NEAR) => [x + Math.cos(ry) * side + Math.sin(ry) * out, z - Math.sin(ry) * side + Math.cos(ry) * out];
let plan = null;
/** The layout. The two free-standing machines go by the right-hand wall, or by the door if a board hangs there. */
export function layout() {
  if (plan) return plan; const wall = clear(-1.15, 2.5), R = Math.PI / 2;
  const at = { tanks: { x: 19.6, z: 12.4, ry: R }, frame: { x: 19.6, z: 16.3, ry: R }, engine: { x: -15.6, z: 15.85, ry: 0 }, shrink: { x: -11.2, z: 16.9, ry: -R }, wheel: wall ? { x: 20.4, z: -2.9, ry: 0 } : { x: 11.6, z: 16.9, ry: R }, planish: wall ? { x: 20.4, z: 1.1, ry: 2 * R } : { x: 16.4, z: 16.9, ry: -R } };
  const spot = (name, side, job, flip = 1) => [...beside(at[name], side), { face: at[name].ry + Math.PI, job, flip, name, used: 0, phase: 0 }];
  const sweep = s => ({ gate: { x: s * 9, z: 15.8 }, way: [[s * 17.4, 14.9], [s * 9, 15.6]], last: true, spots: [16.9, 15.6].flatMap(z => (s < 0 ? [3.2, 4.6, 9.8] : [6.8, 8.2, 9.6]).map(x => [s * x, z, { face: Math.PI, job: 'sweep', flip: s, phase: 0 }])) });
  const areas = [
    { gate: { x: 18.6, z: 14.35 }, way: [[17.4, 14.35], [20.7, 14.35]], spots: [spot('frame', 0.55, 'weld'), spot('tanks', -0.6, 'buff'), spot('tanks', 0.6, 'hammer'), spot('frame', -0.6, 'buff')] },
    { gate: { x: at.wheel.x, z: at.wheel.z }, way: wall ? [[17.4, -0.9], [19, -0.9]] : [[17.4, 15.1], [14, 15.1]], spots: [spot('wheel', 0, 'wheel'), spot('planish', 0, 'planish')] },
    { gate: { x: -13.4, z: 15.9 }, way: [[-17.4, 14.6], [-13.4, 14.6], [-13.4, 16.9]], spots: [spot('engine', 0.85, 'spanner', 1), spot('shrink', 0, 'shrink'), spot('engine', -0.85, 'spanner', -1)] },
    sweep(-1), sweep(1), // when every machine is taken, somebody has to do the floor, but not in the way through to the corridor
  ];
  return (plan = { at, areas });
}

// ---------------------------------------------------------------- surfaces

/** Painted concrete that has seen some work. */
export function concrete() {
  const s = sheet(1024, 1024), rnd = dice(19);
  s.paint((c, W, H) => {
    c.fillStyle = '#a3a8aa'; c.fillRect(0, 0, W, H);
    for (let i = 0; i < 70; i++) { const x = rnd() * W, y = rnd() * H, r = 40 + rnd() * 170, g = c.createRadialGradient(x, y, 0, x, y, r), dark = rnd() > 0.45; g.addColorStop(0, dark ? 'rgba(52,56,60,.13)' : 'rgba(225,230,232,.13)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, W, H); }
    for (let i = 0; i < 3200; i++) { c.fillStyle = rnd() > 0.5 ? 'rgba(30,34,38,.16)' : 'rgba(255,255,255,.14)'; c.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 3, 1 + rnd() * 3); }
    for (let i = 0; i < 16; i++) { c.strokeStyle = 'rgba(40,44,48,.16)'; c.lineWidth = 1 + rnd() * 2; const x = rnd() * W, y = rnd() * H; c.beginPath(); c.moveTo(x, y); c.lineTo(x + rnd() * 160 - 80, y + rnd() * 50 - 25); c.stroke(); }
    c.fillStyle = 'rgba(40,44,48,.5)'; c.fillRect(0, 0, W, 4); c.fillRect(0, 0, 4, H);
  });
  s.map.wrapS = s.map.wrapT = THREE.RepeatWrapping; return s.map;
}
/** Painted breeze blocks, with a darker band along the bottom where the boots go. */
export function blockwork() {
  const s = sheet(1024, 1024), rnd = dice(8);
  s.paint((c, W, H) => {
    const rows = 16, h = H / rows; for (let r = 0; r < rows; r++) for (let i = -1; i < 6; i++) { const low = r >= 12, x = (i + (r % 2) / 2) * W / 5, l = (low ? 34 : 80) + rnd() * 3; for (const dx of [0]) { c.fillStyle = low ? `hsl(205 24% ${l}%)` : `hsl(200 9% ${l}%)`; c.fillRect(x + dx, r * h, W / 5, h); } c.strokeStyle = low ? 'rgba(8,20,28,.4)' : 'rgba(70,84,90,.34)'; c.lineWidth = 4; c.strokeRect(x, r * h, W / 5, h); }
    c.fillStyle = '#f0b41e'; c.fillRect(0, 12 * h - 9, W, 18);
    for (let i = 0; i < 1500; i++) { c.fillStyle = 'rgba(20,30,36,.07)'; c.fillRect(rnd() * W, rnd() * H, 2 + rnd() * 5, 2 + rnd() * 3); }
  });
  s.map.wrapS = THREE.RepeatWrapping; return s.map;
}
/** Steel with brush marks. */
export function brushed(light = 66, seed = 4) {
  const s = sheet(512, 512), rnd = dice(seed); s.paint((c, W, H) => { c.fillStyle = `hsl(205 7% ${light}%)`; c.fillRect(0, 0, W, H); for (let i = 0; i < 900; i++) { c.fillStyle = rnd() > 0.5 ? `rgba(255,255,255,${rnd() * 0.13})` : `rgba(20,28,34,${rnd() * 0.13})`; c.fillRect(rnd() * W - 90, rnd() * H, 90 + rnd() * 340, 1 + rnd() * 1.6); } for (let i = 0; i < 9; i++) { c.strokeStyle = 'rgba(30,38,44,.22)'; c.lineWidth = 1.5; const x = rnd() * W, y = rnd() * H; c.beginPath(); c.moveTo(x, y); c.lineTo(x + rnd() * 90 - 45, y + rnd() * 90 - 45); c.stroke(); } });
  s.map.wrapS = s.map.wrapT = THREE.RepeatWrapping; return s.map;
}
/** Chequer plate, for the stage. */
export function treadplate() {
  const s = sheet(512, 512); s.paint((c, W, H) => { c.fillStyle = '#7c858a'; c.fillRect(0, 0, W, H); for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { c.save(); c.translate((x + 0.5) * 64, (y + 0.5) * 64); c.rotate((x + y) % 2 ? Math.PI / 4 : -Math.PI / 4); c.fillStyle = '#525b60'; c.beginPath(); c.ellipse(1, 3, 25, 7, 0, 0, 7); c.fill(); c.fillStyle = '#b4bdc1'; c.beginPath(); c.ellipse(0, 0, 25, 6, 0, 0, 7); c.fill(); c.restore(); } });
  s.map.wrapS = s.map.wrapT = THREE.RepeatWrapping; s.map.repeat.set(4, 4); return s.map;
}
/** A steel plate with whatever is see-through in the picture really cut out of it, all the way through. It is several thin copies, one behind another. */
export function cutPlate(w, h, map, thick = 0.075) {
  const layers = 8, face = new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.45, metalness: 0.25 }), edge = new THREE.MeshStandardMaterial({ map, color: '#59616a', alphaTest: 0.5, side: THREE.DoubleSide }), g = new THREE.Group();
  const sheetAt = z => new THREE.PlaneGeometry(w, h).translate(0, 0, z), z = i => (i / (layers - 1) - 0.5) * thick;
  g.add(new THREE.Mesh(THREE.mergeGeometries([sheetAt(z(0)), sheetAt(z(layers - 1))]), face), new THREE.Mesh(THREE.mergeGeometries(Array.from({ length: layers - 2 }, (_, i) => sheetAt(z(i + 1)))), edge)); return g;
}

// ---------------------------------------------------------------- the metalwork

const paints = () => ({
  steel: mat('#ffffff', { map: brushed(70), metalness: 0.3, roughness: 0.42 }), raw: mat('#a9b2b8', { metalness: 0.55, roughness: 0.3, side: THREE.DoubleSide }), dark: mat('#30373d', { metalness: 0.35 }), chrome: mat('#dfe6ea', { metalness: 0.6, roughness: 0.18 }), cast: mat('#8c9499', { metalness: 0.35, roughness: 0.6 }), rubber: mat('#17191b', { roughness: 0.85 }), brass: mat('#c99a3b', { metalness: 0.6, roughness: 0.35 }),
  green: mat('#2f6d50'), blue: mat('#2566a8'), red: mat('#b92f22'), yellow: mat('#e3ad1c'), white: mat('#eef1f1'), maroon: mat('#6b1f2b'), argon: mat('#1f5a3a'), copper: mat('#b5682f', { metalness: 0.5, roughness: 0.4 }), air: mat('#2b7fd0', { roughness: 0.6 }),
});
const TOP = 0.88; // of a bench

/** A steel bench with a welder on the shelf underneath, its front to the room. */
function bench(k, p, spot, colour, long = 2.4) {
  k.at(spot.x, 0, spot.z, spot.ry).put(p.steel, soft(long, 0.07, 0.95, 0.015), 0, TOP - 0.035, 0).put(p.dark, box(long - 0.1, 0.08, 0.85), 0, TOP - 0.11, 0).put(p.steel, box(long - 0.14, 0.03, 0.8), 0, 0.17, 0);
  for (const x of [-1, 1]) for (const z of [-1, 1]) k.put(p.dark, box(0.08, TOP - 0.1, 0.08), x * (long / 2 - 0.08), (TOP - 0.1) / 2, z * 0.4);
  k.put(p.dark, box(0.16, 0.12, 0.2), long / 2 - 0.12, TOP + 0.06, -0.33).put(p.dark, box(0.1, 0.16, 0.2), long / 2 - 0.3, TOP + 0.08, -0.33).put(p.chrome, cyl(0.02, 0.3, 8), long / 2 - 0.12, TOP + 0.05, -0.52, Math.PI / 2); // a vice
  // the welder: box, handle, dials, vents, and the leads hanging out of it
  const x = -0.35, f = -0.31; k.put(colour, soft(0.78, 0.44, 0.52, 0.04), x, 0.41, -0.04).put(p.dark, box(0.7, 0.36, 0.02), x, 0.41, f).tube(p.dark, 0.02, [x - 0.25, 0.63, -0.04], [x - 0.2, 0.7, -0.04], [x + 0.2, 0.7, -0.04], [x + 0.25, 0.63, -0.04]);
  k.put(p.white, box(0.26, 0.11, 0.02), x - 0.15, 0.5, f - 0.01); for (const [dx, m] of [[0.08, p.yellow], [0.24, p.red]]) k.put(m, cyl(0.05, 0.05, 14), x + dx, 0.5, f - 0.03, Math.PI / 2); for (let i = 0; i < 4; i++) k.put(p.cast, box(0.24, 0.012, 0.02), x - 0.15, 0.27 + i * 0.035, f - 0.01);
  for (const [dx, m] of [[0.1, p.rubber], [0.24, p.red]]) { k.put(p.brass, cyl(0.028, 0.06, 10), x + dx, 0.32, f - 0.03, Math.PI / 2); k.tube(m, 0.018, [x + dx, 0.32, f - 0.05], [x + dx + 0.08, 0.2, f - 0.14], [x + dx + 0.4, 0.22, f + 0.02], [x + dx + 0.55, 0.6, 0.2], [x + dx + 0.6, TOP, 0.42]); }
}

const tank = (tail = 0.5) => { const g = new THREE.SphereGeometry(1, 30, 20).scale(0.43, 0.19, 0.19), a = g.attributes.position; for (let i = 0; i < a.count; i++) { const x = a.getX(i), back = Math.max(0, -x / 0.43); a.setZ(i, a.getZ(i) * (1 - back * tail) * (1 + Math.max(0, x) * 0.35)); a.setY(i, Math.max(-0.1, a.getY(i)) * (1 - back * 0.25)); } g.computeVertexNormals(); return g; };
/** A curved mudguard: a slice of a wheel arch, with rolled edges. */
const guard = (r, wide, arc) => new THREE.LatheGeometry([[r - 0.07, -wide], [r - 0.02, -wide * 0.97], [r + 0.03, -wide * 0.6], [r + 0.045, 0], [r + 0.03, wide * 0.6], [r - 0.02, wide * 0.97], [r - 0.07, wide]].map(q => new THREE.Vector2(...q)), 30, 0, arc).rotateX(Math.PI / 2);

function tanksAndGuards(k, p) {
  const y = TOP; for (const [x, z, ry] of [[-0.6, 0.02, 0.15], [-0.05, -0.2, -0.5]]) k.put(p.raw, tank(), x, y + 0.13, z, 0, ry).put(p.chrome, cyl(0.055, 0.05), x + 0.1 * Math.cos(ry), y + 0.335, z - 0.1 * Math.sin(ry)).put(p.dark, box(0.36, 0.05, 0.12), x, y + 0.025, z, 0, ry);
  k.put(p.raw, guard(0.4, 0.1, 2.5), 0.62, y + 0.0, 0.05, 0, 0, 0).put(p.raw, guard(0.36, 0.09, 1.9), 0.72, y + 0.02, -0.3, 0, 0.35, 0.1);
}

/** A hardtail: one straight line from the headstock, over the seat post, down to the back axle. It sits on two stands. */
function hardtail(k, p) {
  const y = TOP + 0.1, bare = p.raw, neck = [0.78, y + 0.66, 0], seat = [-0.12, y + 0.44, 0], axle = z => [-0.92, y + 0.12, z], cradle = z => [-0.22, y + 0.02, z];
  k.tube(bare, 0.036, neck, seat).put(bare, cyl(0.058, 0.26, 16), 0.8, y + 0.62, 0, 0, 0, 0.52).put(p.dark, cyl(0.064, 0.03, 16), 0.735, y + 0.735, 0, 0, 0, 0.52).put(p.dark, cyl(0.064, 0.03, 16), 0.865, y + 0.505, 0, 0, 0, 0.52);
  for (const s of [-1, 1]) { k.tube(bare, 0.028, seat, [-0.5, y + 0.3, s * 0.09], axle(s * 0.13)).tube(bare, 0.028, [0.83, y + 0.54, 0], [0.62, y + 0.2, s * 0.1], [0.42, y + 0.03, s * 0.14], [0.1, y + 0.01, s * 0.14], cradle(s * 0.14)).tube(bare, 0.028, cradle(s * 0.14), axle(s * 0.13)).put(p.dark, box(0.13, 0.1, 0.02), ...axle(s * 0.13)); }
  k.tube(bare, 0.03, seat, [-0.22, y + 0.02, 0]).tube(bare, 0.024, cradle(-0.14), cradle(0.14)).tube(bare, 0.022, [-0.62, y + 0.1, -0.13], [-0.62, y + 0.1, 0.13]).tube(bare, 0.024, [0.42, y + 0.03, -0.14], [0.42, y + 0.03, 0.14]).tube(bare, 0.022, axle(-0.13), axle(0.13));
  for (const q of [neck, seat, cradle(-0.14), cradle(0.14)]) k.put(p.copper, new THREE.TorusGeometry(0.036, 0.011, 6, 16), ...q, 0, Math.PI / 2); // fresh welds, still coloured
  for (const x of [-0.75, 0.25]) k.put(p.yellow, box(0.09, 0.1, 0.5), x, TOP + 0.05, 0);
}

/** An air-cooled inline four, fins and all, in a cradle. The front of it, with the exhausts, is on the room side. */
function inlineFour(k, p) {
  const y = TOP + 0.08, lean = -0.2; k.put(p.yellow, box(0.8, 0.06, 0.08), 0, TOP + 0.03, -0.16).put(p.yellow, box(0.8, 0.06, 0.08), 0, TOP + 0.03, 0.18);
  k.put(p.cast, soft(0.78, 0.25, 0.42, 0.09), 0, y + 0.12, 0.04).put(p.cast, soft(0.62, 0.1, 0.3, 0.04), 0, y + 0.01, 0.02); for (const [s, r] of [[-1, 0.13], [1, 0.11]]) k.put(p.chrome, cyl(r, 0.08, 26), s * 0.42, y + 0.13, 0.05, 0, 0, Math.PI / 2).put(p.dark, cyl(r * 0.45, 0.09, 20), s * 0.425, y + 0.13, 0.05, 0, 0, Math.PI / 2);
  const up = (h, z = 0) => [y + 0.23 + h * Math.cos(lean) - z * Math.sin(lean), h * Math.sin(lean) + z * Math.cos(lean)], fins = (n, from, w, d, material) => { for (let i = 0; i < n; i++) for (let c = 0; c < 4; c++) { const [fy, fz] = up(from + i * 0.03); k.put(material, box(w, 0.012, d), (c - 1.5) * 0.185, fy, fz, lean); } };
  for (let c = 0; c < 4; c++) { const x = (c - 1.5) * 0.185, [cy, cz] = up(0.13); k.put(p.dark, cyl(0.07, 0.3, 14), x, cy, cz, lean); }
  fins(7, 0.02, 0.172, 0.27, p.cast); fins(3, 0.25, 0.18, 0.33, p.raw);
  const [hy, hz] = up(0.365); k.put(p.cast, soft(0.76, 0.07, 0.32, 0.03), 0, hy, hz, lean); for (const s of [-1, 1]) { const [cy, cz] = up(0.41, s * 0.1); k.put(p.chrome, new THREE.CapsuleGeometry(0.05, 0.66, 6, 14), 0, cy, cz, 0, 0, Math.PI / 2); }
  for (let c = 0; c < 4; c++) { // carburettors behind, headers in front, a plug lead each
    const x = (c - 1.5) * 0.185, [by, bz] = up(0.27, 0.2), [fy, fz] = up(0.27, -0.16); k.put(p.dark, cyl(0.045, 0.14, 12), x, by, bz + 0.05, Math.PI / 2).put(p.brass, cyl(0.035, 0.05, 12, 0.055), x, by, bz + 0.14, Math.PI / 2);
    k.tube(p.chrome, 0.026, [x, fy, fz], [x, fy - 0.02, fz - 0.1], [x * 0.95, y + 0.16, fz - 0.17], [x * 0.7, y + 0.0, fz - 0.06]).tube(p.rubber, 0.009, [x, ...up(0.42)], [x + 0.03, up(0.5)[0], up(0.5)[1]], [x * 0.4, up(0.47)[0], up(0.47)[1] + 0.1], [0, up(0.3)[0], up(0.3)[1] + 0.2]);
  }
}

// ---------------------------------------------------------------- machines

const REACH = 1.15; // how high the work is held
/** The big C-shaped frame of an English wheel, cut from thick plate. */
function wheelFrame() {
  const s = new THREE.Shape(); s.moveTo(-0.62, 0.05); s.lineTo(-1.2, 0.05); s.quadraticCurveTo(-1.28, 1.1, -1.2, 1.85); s.quadraticCurveTo(-1.12, 2.16, -0.8, 2.16); s.lineTo(0.13, 2.08); s.lineTo(0.13, 1.76); s.lineTo(-0.62, 1.76); s.quadraticCurveTo(-0.82, 1.74, -0.82, 1.5); s.lineTo(-0.82, 0.95); s.quadraticCurveTo(-0.82, 0.74, -0.62, 0.72); s.lineTo(0.13, 0.76); s.lineTo(0.13, 0.46); s.quadraticCurveTo(-0.5, 0.42, -0.62, 0.05);
  return new THREE.ExtrudeGeometry(s, { depth: 0.15, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2, curveSegments: 14 }).translate(0, 0, -0.075).rotateY(-Math.PI / 2);
}
function roller(p, r, wide) { const g = new THREE.Group(); const w = new THREE.Mesh(cyl(r, wide, 36).rotateZ(Math.PI / 2), p.chrome); w.castShadow = true; g.add(w); for (let i = 0; i < 5; i++) for (const s of [-1, 1]) { const a = i / 5 * Math.PI * 2, d = new THREE.Mesh(cyl(r * 0.17, 0.012, 12).rotateZ(Math.PI / 2), p.dark); d.position.set(s * (wide / 2 + 0.002), Math.cos(a) * r * 0.58, Math.sin(a) * r * 0.58); g.add(d); } return g; }

/** Gas bottles, held to the wall or a trolley by a chain. `kinds` are the colours of their shoulders. */
function bottles(k, p, x, z, ry, kinds) {
  k.at(x, 0, z, ry); const wide = kinds.length * 0.36; k.put(p.dark, box(wide + 0.08, 0.05, 0.44), 0, 0.05, 0).put(p.dark, box(wide + 0.08, 0.06, 0.04), 0, 0.95, -0.2).tube(p.chrome, 0.014, [-wide / 2, 0.95, -0.18], [-wide / 4, 0.9, 0.18], [wide / 4, 0.9, 0.18], [wide / 2, 0.95, -0.18]);
  for (const s of [-1, 1]) k.put(p.dark, box(0.05, 1.2, 0.04), s * (wide / 2 + 0.02), 0.62, -0.2);
  kinds.forEach(([body, top], i) => { const bx = (i - (kinds.length - 1) / 2) * 0.36, h = 1.25 + (i % 2) * 0.12; k.put(p[body], cyl(0.15, h, 22), bx, 0.08 + h / 2, 0).put(p[top], new THREE.SphereGeometry(0.15, 22, 10, 0, Math.PI * 2, 0, Math.PI / 2), bx, 0.08 + h, 0).put(p.brass, cyl(0.03, 0.13, 10), bx, h + 0.27, 0).put(p.brass, cyl(0.022, 0.13, 8), bx + 0.06, h + 0.29, 0, 0, 0, Math.PI / 2); for (const s of [0, 1]) k.put(p.white, cyl(0.045, 0.025, 14), bx + 0.09 + s * 0.02, h + 0.33 + s * 0.09, 0.05, Math.PI / 2).put(p.dark, cyl(0.047, 0.012, 14), bx + 0.09 + s * 0.02, h + 0.33 + s * 0.09, 0.034, Math.PI / 2); });
}

/** Everything in the shop that isn't a desk or a board. Gives back frame(dt), which runs whichever machines have someone at them. */
export function fitOut(scene, { add, copies, blocks, overhead }) {
  const p = paints(), k = new Kit(scene), { at } = layout(), { cos, sin } = Math;
  const solid = (s, w, d, z = 0, high) => { const across = Math.abs(sin(s.ry)) > 0.5, hw = (across ? d : w) / 2, hd = (across ? w : d) / 2, cx = s.x + sin(s.ry) * z, cz = s.z + cos(s.ry) * z; blocks.push([cx - hw, cx + hw, cz - hd, cz + hd, ...(high ? [high] : [])]); };

  bench(k, p, at.tanks, p.blue); tanksAndGuards(k, p); bench(k, p, at.frame, p.red); hardtail(k, p); bench(k, p, at.engine, p.yellow); inlineFour(k, p); for (const s of [at.tanks, at.frame, at.engine]) solid(s, 2.4, 0.95);

  // the English wheel
  k.at(at.wheel.x, 0, at.wheel.z, at.wheel.ry).put(p.green, wheelFrame()).put(p.dark, soft(0.95, 0.07, 0.16, 0.02), 0, 0.05, -1.05).put(p.dark, soft(0.95, 0.07, 0.16, 0.02), 0, 0.05, -0.62).put(p.dark, box(0.12, 0.07, 0.5), 0, 0.05, -0.84);
  for (const s of [-1, 1]) k.put(p.dark, box(0.035, 0.36, 0.13), s * 0.1, 1.62, 0).put(p.dark, box(0.03, 0.2, 0.09), s * 0.1, 1.02, 0); k.put(p.dark, box(0.24, 0.07, 0.2), 0, 1.78, 0).put(p.dark, box(0.24, 0.05, 0.12), 0, 0.9, 0).put(p.chrome, cyl(0.045, 0.62, 14), 0, 0.6, 0).put(p.red, new THREE.TorusGeometry(0.17, 0.022, 8, 28), 0, 0.33, 0, Math.PI / 2); for (const a of [0, 1.05, 2.1]) k.put(p.red, box(0.34, 0.02, 0.03), 0, 0.33, 0, 0, a);
  const wheel = new THREE.Group(), big = roller(p, 0.25, 0.13), small = roller(p, 0.085, 0.13); wheel.position.set(at.wheel.x, 0, at.wheel.z); wheel.rotation.y = at.wheel.ry; big.position.y = REACH + 0.26; small.position.y = REACH - 0.09; wheel.add(big, small); scene.add(wheel); solid(at.wheel, 0.9, 1.4, -0.6);

  // the planishing hammer, on a stand of its own
  k.at(at.planish.x, 0, at.planish.z, at.planish.ry).put(p.dark, soft(0.75, 0.06, 0.8, 0.02), 0, 0.04, -0.62).put(p.red, box(0.16, 1.95, 0.16), 0, 1, -0.8).put(p.red, box(0.13, 0.16, 0.95), 0, 1.9, -0.4).put(p.red, box(0.13, 0.16, 0.95), 0, 0.72, -0.4).put(p.red, box(0.12, 0.42, 0.12), 0, 1.72, -0.62, 0.7).put(p.chrome, cyl(0.05, 0.3, 16), 0, 0.93, 0).put(p.chrome, cyl(0.085, 0.07, 20, 0.07), 0, REACH - 0.045, 0);
  k.put(p.dark, cyl(0.1, 0.3, 18), 0, 1.72, 0).put(p.brass, cyl(0.075, 0.09, 18), 0, 1.53, 0).put(p.white, cyl(0.07, 0.03, 18), 0.11, 1.55, -0.8, 0, 0, Math.PI / 2).tube(p.air, 0.022, [0, 1.87, 0], [0.05, 2.15, -0.2], [0.12, 2.1, -0.6], [0.16, 1.5, -0.86], [0.14, 0.4, -0.92], [0.3, 0.04, -1.0]).put(p.dark, soft(0.2, 0.05, 0.28, 0.02), 0.3, 0.05, 0.3, -0.12).tube(p.air, 0.014, [0.3, 0.05, 0.18], [0.36, 0.03, -0.2], [0.14, 0.08, -0.7]);
  const ram = new THREE.Group(), tip = new THREE.Mesh(cyl(0.05, 0.3, 16, 0.04), p.chrome); tip.castShadow = true; ram.add(tip); ram.position.set(at.planish.x, REACH + 0.2, at.planish.z); scene.add(ram); solid(at.planish, 0.8, 1.2, -0.5);

  // the shrinker and stretcher, a pair on one post, each with a long handle
  k.at(at.shrink.x, 0, at.shrink.z, at.shrink.ry).put(p.dark, soft(0.9, 0.06, 0.6, 0.02), 0, 0.04, -0.2).put(p.blue, box(0.14, 0.95, 0.14), 0, 0.5, -0.2).put(p.blue, box(0.86, 0.07, 0.3), 0, 0.98, -0.15);
  for (const s of [-1, 1]) k.put(p.green, soft(0.17, 0.34, 0.26, 0.04), s * 0.27, REACH + 0.04, -0.24).put(p.green, soft(0.15, 0.12, 0.3, 0.03), s * 0.27, REACH + 0.13, -0.07).put(p.green, soft(0.15, 0.09, 0.3, 0.03), s * 0.27, REACH - 0.09, -0.07).put(p.chrome, box(0.11, 0.05, 0.1), s * 0.27, REACH + 0.045, 0.03).put(p.chrome, box(0.11, 0.05, 0.1), s * 0.27, REACH - 0.025, 0.03);
  const levers = [-1, 1].map(s => { const g = new THREE.Group(), holder = new THREE.Group(), rod = new THREE.Mesh(cyl(0.02, 0.62, 10).translate(0, 0.31, 0), p.chrome), knob = new THREE.Mesh(new THREE.SphereGeometry(0.05, 14, 10), p.red); knob.position.y = 0.64; g.add(rod, knob); g.position.set(s * 0.27, REACH + 0.17, -0.12); g.rotation.x = 0.25; holder.position.set(at.shrink.x, 0, at.shrink.z); holder.rotation.y = at.shrink.ry; holder.add(g); scene.add(holder); return g; }); solid(at.shrink, 0.9, 0.7, -0.2);

  // gas bottles, a tool chest, a compressor, and steel waiting to be used
  const O = ['dark', 'white'], A = ['maroon', 'maroon'], AR = ['argon', 'argon'], MIX = ['argon', 'yellow'];
  for (const [x, z, ry, kinds] of [[22.45, 16.2, -Math.PI / 2, [AR, MIX, O]], [-18.7, 17.5, Math.PI, [MIX, AR]], [-X + 1, -Z + 0.7, 0, [O, A]], [X - 1, -Z + 0.7, 0, [AR, MIX]], [-6.25, -Z + 0.45, 0, [O, A]], [6.25, -Z + 0.45, 0, [MIX, AR]], [-3.6, 17.5, Math.PI, [A, O]], [5.6, 17.5, Math.PI, [AR, MIX]]]) { bottles(k, p, x, z, ry, kinds); solid({ x, z, ry }, kinds.length * 0.36 + 0.1, 0.5); }
  const chest = { x: 22.4, z: 13.3, ry: -Math.PI / 2 }; k.at(chest.x, 0, chest.z, chest.ry).put(p.red, soft(1.3, 0.95, 0.55, 0.03), 0, 0.6, 0).put(p.red, soft(1.1, 0.4, 0.42, 0.03), 0, 1.28, -0.04).put(p.dark, box(1.24, 0.03, 0.5), 0, 1.08, 0); for (let i = 0; i < 5; i++) k.put(p.chrome, box(1.1, 0.025, 0.04), 0, 0.25 + i * 0.17, 0.29); for (let i = 0; i < 3; i++) k.put(p.chrome, box(0.9, 0.02, 0.04), 0, 1.18 + i * 0.11, 0.18); for (const x of [-0.5, 0.5]) for (const z of [-0.18, 0.18]) k.put(p.rubber, cyl(0.07, 0.05, 14), x, 0.07, z, 0, 0, Math.PI / 2); solid(chest, 1.3, 0.6);
  const comp = { x: 22.2, z: 9.3, ry: -Math.PI / 2 }; k.at(comp.x, 0, comp.z, comp.ry).put(p.air, new THREE.CapsuleGeometry(0.26, 0.9, 8, 20), 0, 0.42, 0, 0, 0, Math.PI / 2).put(p.dark, soft(0.34, 0.3, 0.32, 0.05), -0.2, 0.84, 0).put(p.cast, cyl(0.12, 0.3, 16), 0.24, 0.82, 0, 0, 0, Math.PI / 2).put(p.dark, cyl(0.17, 0.05, 20), 0.02, 0.86, 0.2, Math.PI / 2).tube(p.air, 0.02, [0.55, 0.6, 0], [0.75, 0.75, -0.1], [0.8, 0.2, -0.3], [1, 0.03, -0.4]); for (const s of [-1, 1]) k.put(p.rubber, cyl(0.11, 0.07, 18), s * 0.4, 0.11, 0.24, Math.PI / 2).put(p.dark, box(0.05, 0.2, 0.3), s * 0.4, 0.14, 0); solid(comp, 1.5, 0.6, 0, 0.7);
  k.at(-20.6, 0, 17.0, 0); for (const x of [-0.7, 0, 0.7]) k.put(p.yellow, box(0.1, 0.12, 0.9), x, 0.06, 0); for (let i = 0; i < 4; i++) k.put(i % 2 ? p.raw : p.steel, box(2, 0.025, 1), i * 0.05 - 0.07, 0.135 + i * 0.028, i % 2 * 0.05, 0, i * 0.02); solid({ x: -20.6, z: 17, ry: 0 }, 2, 1, 0, 0.26);
  k.done();

  // tubes along the roof, two to a fitting, hung in long lines between the girders
  const lines = [-14.6, -4.6, 4.6, 14.6].flatMap(x => [-15, -9, -3, 3, 9, 15].map(z => [x, z]));
  overhead.add(copies(scene, box(0.42, 0.09, 5.1), p.white, lines.map(([x, z]) => [x, 6.12, z]), false), copies(scene, cyl(0.045, 4.9, 10).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }), lines.flatMap(([x, z]) => [[x - 0.11, 6.04, z], [x + 0.11, 6.04, z]]), false), copies(scene, cyl(0.012, 0.5, 6), p.dark, lines.flatMap(([x, z]) => [[x, 6.38, z - 2], [x, 6.38, z + 2]]), false));
  const girder = mat('#7b2f25', { roughness: 0.7 }); for (const z of [-12, -6, 0, 6, 12]) for (const [h, d, y] of [[0.05, 0.3, 6.3], [0.24, 0.06, 6.42], [0.05, 0.3, 6.56]]) overhead.add(add(box(ROOM.w, h, d), girder, 0, y, z, { cast: false }));

  const spots = Object.fromEntries(layout().areas.flatMap(a => a.spots.map(s => [s[2].job, s[2]]))); // one of each machine, so its job finds it
  let clock = 0; return { frame(dt, still) {
    clock += dt; for (const s of Object.values(spots)) s.used = Math.max(0, s.used - 1);
    if (spots.wheel.used) { big.rotation.x = spots.wheel.phase / 0.25; small.rotation.x = -spots.wheel.phase / 0.085; }
    ram.position.y = REACH + 0.2 + (spots.planish.used && !still ? Math.abs(sin(clock * 55)) * 0.035 : 0.05);
    levers[1].rotation.x = 0.25 + (spots.shrink.used ? spots.shrink.phase * 0.75 : 0);
  } };
}
