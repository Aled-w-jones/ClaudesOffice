// The Consultant's suit: jacket, shirt, tie, trousers and polished shoes, cut a little differently for each theme, and what he wears on his head.
// He sits facing +z with his feet at y 0. His head is a ball of its own, so it can turn and nod in his collar.
import * as THREE from './vendor/three.min.js';
import { matt } from './dungeon.js';
import { GREEN, headset } from './gaming.js';
import { is } from './theme.js';
import { sheet } from './world.js';

export const HEAD = { y: 2.13, r: 0.62 }, STOOL = 0.5; // where the middle of his head is and how big, and how high his seat is

const { PI, sin, cos, sqrt, abs, min, max } = Math, V = (x, y, z) => new THREE.Vector3(x, y, z), mix = (a, b, t) => a + (b - a) * t;

/** Diagonal stripes for a tie. */
function stripes(a, b, c) { const s = sheet(128, 128), k = 64; s.paint((g, W, H) => { g.fillStyle = a; g.fillRect(0, 0, W, H); for (let i = -4; i < 6; i++) { for (const [color, from, w] of [[b, 0, 15], [c, 20, 4]]) { g.fillStyle = color; g.beginPath(); const y = i * k + from; g.moveTo(0, y); g.lineTo(W, y + W); g.lineTo(W, y + W + w); g.lineTo(0, y + w); g.fill(); } } }); return cut(s); }
/** Fine chalk stripes for a jacket, running up and down it. */
function chalk(cloth, line) { const s = sheet(64, 64); s.paint((g, W, H) => { g.fillStyle = cloth; g.fillRect(0, 0, W, H); g.fillStyle = line; g.fillRect(30, 0, 4, H); }); return cut(s); }
/** A small woven pattern in two colours, for a waistcoat. */
function brocade(a, b) { const s = sheet(128, 128); s.paint((g, W, H) => { g.fillStyle = a; g.fillRect(0, 0, W, H); g.strokeStyle = g.fillStyle = b; g.lineWidth = 5; for (const [x, y] of [[32, 32], [96, 96]]) { g.save(); g.translate(x, y); g.rotate(PI / 4); g.strokeRect(-17, -17, 34, 34); g.fillRect(-6, -6, 12, 12); g.restore(); } }); return cut(s); }
function cut(s) { s.material.dispose(); s.map.wrapS = s.map.wrapT = THREE.RepeatWrapping; return s.map; }

/** What it's all made of, in the theme that's on. Made afresh each time, because a change of theme throws it away. */
function cloths() {
  const mat = (color, more = {}) => is('dungeon') ? matt(color, Object.fromEntries(Object.entries(more).filter(([k]) => k !== 'metalness'))) : new THREE.MeshStandardMaterial({ color, roughness: 0.82, ...more }), both = { side: THREE.DoubleSide }, metal = { metalness: 0.45, roughness: 0.3 };
  const of = ({ suit, lapel, seam, tie, silk, button, frame, vest, line }) => ({
    suit: line ? mat('#ffffff', { map: chalk(suit, line) }) : mat(suit), lapel: mat(lapel, { ...both, roughness: is('gaming') ? 0.4 : 0.75 }), seam: mat(seam), shade: mat('#aeb6c6', both), shirt: mat('#ffffff', { ...both, roughness: 0.7, emissive: is('dungeon') ? '#3a3028' : '#2b2d30' }),
    tie: mat('#ffffff', { map: stripes(...tie), roughness: 0.5 }), silk: mat(silk, { ...both, roughness: 0.5 }), button: mat(button, metal), frame: mat(frame, { roughness: 0.3 }), shoe: mat(is('dungeon') ? '#2a1812' : '#16130f', { roughness: 0.2 }), vest: vest ? mat('#ffffff', { map: brocade(...vest) }) : null,
  });
  if (is('dungeon')) return of({ suit: '#403e66', lapel: '#23214a', seam: '#17152f', tie: ['#8e2438', '#d9a441', '#5e1526'], silk: '#d9a441', button: '#e0b04a', frame: '#e0b04a', vest: ['#a87a2c', '#f0c768'] });
  if (is('fab')) return of({ suit: '#4d5963', lapel: '#5b6872', seam: '#2b333a', tie: ['#f0b41e', '#2b333a', '#f7d98a'], silk: '#f0b41e', button: '#20262b', frame: '#20262b' });
  if (is('gaming')) return of({ suit: '#38423c', lapel: '#0f1411', seam: '#151a17', tie: ['#2f7a34', '#7fd07a', '#1d4f22'], silk: GREEN, button: '#a9c8a6', frame: '#0d110e' });
  return of({ suit: '#22355f', line: '#3d5384', lapel: '#2a4072', seam: '#13203c', tie: ['#d9603f', '#f7d9a8', '#a83f26'], silk: '#f2b632', button: '#d9b45a', frame: '#2a1d16' });
}

// ---------------------------------------------------------------- the cut

// From his seat to his neck: how high, half as wide, half as deep, and how far forward
const RINGS = [[0.49, 0.42, 0.33, 0.02], [0.6, 0.46, 0.365, 0.02], [0.78, 0.435, 0.345, 0.02], [0.95, 0.45, 0.345, 0.015], [1.15, 0.51, 0.36, 0.01], [1.3, 0.55, 0.345, 0], [1.41, 0.55, 0.31, -0.01], [1.49, 0.47, 0.265, -0.01], [1.55, 0.35, 0.235, 0], [1.6, 0.27, 0.22, 0.01]];
const TOP = RINGS.at(-1)[0], LOW = RINGS[0][0], ROUND = 2.35; // ROUND is how square his chest is. 2 would be an oval
/** Half as wide, half as deep and how far forward he is at a height, on a smooth line through RINGS. */
function girth(y) {
  y = min(TOP, max(LOW, y)); let i = 0; while (i < RINGS.length - 2 && y > RINGS[i + 1][0]) i++; const [a, b, c, d] = [-1, 0, 1, 2].map(k => RINGS[min(RINGS.length - 1, max(0, i + k))]), t = (y - b[0]) / (c[0] - b[0]);
  return [1, 2, 3].map(n => { const h = c[0] - b[0], m0 = (c[n] - a[n]) / (c[0] - a[0] || 1) * h, m1 = (d[n] - b[n]) / (d[0] - b[0] || 1) * h, u = t * t, w = u * t; return (2 * w - 3 * u + 1) * b[n] + (w - 2 * u + t) * m0 + (3 * u - 2 * w) * c[n] + (w - u) * m1; });
}
/** The point on the front of his chest at (x, y), `off` above the cloth. */
function chest(x, y, off = 0) { const [w, d, z] = girth(y), k = min(0.995, abs(x) / w); return V(x, y, z + d * (1 - k ** ROUND) ** (1 / ROUND) + off); }

/** A surface from a grid of points: `at(u, v)` for u and v from 0 to 1. */
function skin(nu, nv, at, uv = (u, v) => [u, v]) {
  const pos = [], tex = [], index = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { pos.push(...at(i / nu, j / nv).toArray()); tex.push(...uv(i / nu, j / nv)); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; index.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(tex, 2)); g.setIndex(index); g.computeVertexNormals(); return g;
}
/** A piece of cloth lying on his chest from y0 up to y1, between two edges, and `thick` enough to have edges of its own. */
function piece(y0, y1, left, right, { off = 0.004, thick = 0.014, nu = 6, nv = 16, uv } = {}) {
  const inner = (k, n) => { const i = Math.round(k * (n + 2)); return [min(1, max(0, (i - 1) / n)), i === 0 || i === n + 2]; }; // an extra row all round, turned down to the cloth beneath
  return skin(nu + 2, nv + 2, (u, v) => { const [s, a] = inner(u, nu), [t, b] = inner(v, nv), y = mix(y0, y1, t); return chest(mix(left(t), right(t), s), y, a || b ? -0.004 : off + thick); }, uv && ((u, v) => uv(inner(u, nu)[0], inner(v, nv)[0])));
}
/** A tube along some points that gets thinner or thicker as it goes. */
function sleeve(points, from, to, n = 22) {
  const line = new THREE.CatmullRomCurve3(points.map(p => V(...p))), g = new THREE.TubeGeometry(line, n, 1, 18), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const k = Math.floor(i / 19) / n, c = line.getPointAt(k), r = typeof to === 'function' ? to(k) : mix(from, to, k); p.setXYZ(i, c.x + (p.getX(i) - c.x) * r, c.y + (p.getY(i) - c.y) * r, c.z + (p.getZ(i) - c.z) * r); }
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * 11, uv.getX(i)); return g; // so stripes run down the arm
}

/** Everything below his head. `hands` is what his hands are made of. What you click on to talk to him is in `targets`. */
export function suit(hands) {
  const c = cloths(), lots = new Map(), root = new THREE.Group();
  const add = (g, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const flat = g.index ? g.toNonIndexed() : g; if (flat !== g) g.dispose(); flat.applyMatrix4(new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(1, 1, 1))); if (!lots.has(m)) lots.set(m, []); lots.get(m).push(flat); };
  const cyl = (r, h, n = 14, top = r) => new THREE.CylinderGeometry(top, r, h, n), ball = (x, y, z) => new THREE.SphereGeometry(1, 20, 14).scale(x, y, z), on = (g, m, x, y, off) => { const p = chest(x, y, off); add(g, m, p.x, p.y, p.z); };

  // the jacket, closed over at the shoulders and under the seat
  add(skin(56, 40, (u, v) => { const y = mix(LOW, TOP, v), [w, d, z] = girth(y), a = u * PI * 2, s = sin(a), k = -cos(a), p = 2 / ROUND; return V(Math.sign(s) * abs(s) ** p * w * -1, y, z + Math.sign(k) * abs(k) ** p * d); }, (u, v) => [u * 34, v * 6]), c.suit);
  add(new THREE.CircleGeometry(1, 40).scale(0.41, 0.32, 1), c.seam, 0, LOW + 0.005, 0.02, PI / 2);

  // the shirt, in the V of the jacket, with a waistcoat over the bottom of it if he has one
  const VEE = 0.93, open = y => 0.022 + 0.235 * max(0, (y - VEE) / (TOP - VEE)) ** 0.8, at = t => mix(VEE, TOP - 0.01, t);
  add(piece(VEE, TOP - 0.01, t => 0.004 - open(at(t)), t => open(at(t)) - 0.004, { off: 0, thick: 0.006, nu: 10 }), c.shirt);
  if (c.vest) {
    const hi = 1.27, y = t => mix(VEE, hi, t); for (const s of [-1, 1]) add(piece(VEE, hi, t => s > 0 ? 0.006 + 0.13 * max(0, t - 0.45) : -open(y(t)) - 0.02, t => s > 0 ? open(y(t)) + 0.02 : -0.006 - 0.13 * max(0, t - 0.45), { off: 0.018, thick: 0.012, uv: (u, v) => [u * 0.9 * s, v * 2.6] }), c.vest);
    for (const h of [0.99, 1.06]) on(ball(0.016, 0.016, 0.01), c.button, 0, h, 0.036);
  }

  // the tie: a knot, and a blade that widens on the way down behind the button
  const long = c.vest ? 0.024 : 0.03, blade = t => min(mix(0.085, 0.04, t), open(mix(VEE - 0.01, 1.5, t)) + 0.012); // tucked in where the jacket closes
  add(piece(VEE - 0.01, 1.5, t => -blade(t), t => blade(t), { off: long - 0.014, thick: 0.02, uv: (u, v) => [u * 0.62, v * 2.1] }), c.tie);
  { const g = new THREE.CylinderGeometry(0.078, 0.046, 0.12, 4, 1).rotateY(PI / 4).scale(1, 1, 0.62), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2.4, uv.getY(i) * 0.45); const p = chest(0, 1.53, 0.045); add(g, c.tie, 0, 1.535, p.z, -0.2); }

  // the collar: a band round his neck, and two points folded down over the tie
  add(skin(40, 3, (u, v) => { const a = u * PI * 2, r = mix(0.262, 0.3, v); return V(sin(a) * r, mix(1.555, 1.665, v) - 0.02 * cos(a) * v, 0.012 + cos(a) * r * 0.96); }), c.shirt);
  for (const s of [-1, 1]) for (const [m, k] of [[c.shade, 1], [c.shirt, 0]]) add(skin(10, 6, (u, v) => { // each has a slightly bigger one under it, for its shadow
    u *= 1 - k * 0.15; const a = s * mix(0.12, 1.25, u), r = 0.312 - k * 0.006, up = V(sin(a) * r, 1.662 - 0.02 * cos(a), 0.012 + cos(a) * r * 0.97), x = s * mix(0.05 - k * 0.006, 0.27, u), y = mix(1.435, 1.57, min(1, abs(u - 0.32) * 1.9) ** 1.2) - k * 0.011, down = chest(x, y, 0.036 + 0.02 * (1 - u) - k * 0.009); return up.lerp(down, 1 - v);
  }), m);

  // lapels, with a notch where the collar of the jacket meets them, and the front edge below the button
  for (const s of [-1, 1]) {
    const flip = (a, b) => s > 0 ? [a, b] : [t => -b(t), t => -a(t)], notch = 1.34, low = t => mix(VEE - 0.02, notch, t), high = t => mix(notch + 0.018, TOP - 0.02, t);
    add(piece(VEE - 0.02, notch, ...flip(t => open(low(t)) - 0.012, t => open(low(t)) + 0.012 + 0.135 * sin(min(1, t * 1.08) * PI / 2) ** 0.85), { off: 0.022, thick: 0.02 }), c.lapel);
    add(piece(notch + 0.018, TOP - 0.02, ...flip(t => open(high(t)) - 0.012, t => open(high(t)) + mix(0.1, 0.055, t)), { off: 0.022, thick: 0.02, nv: 8 }), c.lapel);
    // a pocket with a flap, and the buttons on his sleeve
    add(piece(0.655, 0.72, ...flip(() => 0.17, () => 0.35), { off: 0.004, thick: 0.014, nv: 3 }), c.lapel);
  }
  add(piece(LOW + 0.01, VEE - 0.01, t => 0.01 + 0.05 * (1 - t) ** 2, t => 0.022 + 0.05 * (1 - t) ** 2, { off: 0, thick: 0.007, nu: 1 }), c.seam);
  for (const y of [0.885, 0.755]) { on(cyl(0.029, 0.018, 18).rotateX(PI / 2), c.button, -0.005, y, 0.022); on(cyl(0.013, 0.006, 10).rotateX(PI / 2), c.seam, -0.005, y, 0.032); }

  // the breast pocket on his left, with a folded silk square in it
  add(piece(1.205, 1.24, () => 0.31, () => 0.435, { off: 0.004, thick: 0.014, nv: 2 }), c.lapel);
  for (const [x, h, w] of [[0.35, 0.066, 0.05], [0.39, 0.082, 0.05]]) add(piece(1.236, 1.236 + h, t => max(0.316, x - w * (1 - t) ** 0.8), t => min(0.43, x + w * (1 - t) ** 0.8), { off: 0.003, thick: 0.007 + (x > 0.36 ? 0.004 : 0), nu: 2, nv: 4 }), c.silk);

  // his arms, resting on the table with one hand over the other
  for (const s of [-1, 1]) {
    const line = [[0.44, 1.36, -0.01], [0.585, 1.26, 0.0], [0.665, 1.07, 0.05], [0.615, 0.93, 0.24], [0.42, 0.893, 0.46], [0.275, 0.892, 0.56]].map(([x, y, z]) => [x * s, y, z]);
    add(sleeve(line, 0, k => k < 0.2 ? mix(0.14, 0.148, k / 0.2) : mix(0.148, 0.096, (k - 0.2) / 0.8)), c.suit); add(ball(0.14, 0.14, 0.14), c.suit, ...line[0]);
    const end = V(...line[5]), way = end.clone().sub(V(...line[4])).normalize(), q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), way), e = new THREE.Euler().setFromQuaternion(q), along = d => end.clone().addScaledVector(way, d).toArray();
    add(cyl(0.099, 0.012, 20), c.seam, ...along(0), e.x, e.y, e.z); add(cyl(0.088, 0.075, 22), c.shirt, ...along(0.025), e.x, e.y, e.z); const side = V(s * 0.6, 0.35, 0.72).normalize().multiplyScalar(0.086), link = V(...along(0.035)).add(side); add(ball(0.017, 0.017, 0.017), c.button, link.x, link.y, link.z);
    add(ball(0.108, 0.085, 0.092), hands, s * 0.125, 0.882 + (s > 0 ? 0.014 : 0), 0.635, 0, s * 0.35, 0); add(ball(0.03, 0.03, 0.062), hands, s * 0.045, 0.962, 0.63 + s * 0.012, -0.15, s * -0.3, 0);
    // trousers with a crease, a flash of sock, and shoes you could see your face in
    add(sleeve([[s * 0.2, 0.55, 0.05], [s * 0.21, 0.555, 0.3], [s * 0.215, 0.53, 0.47], [s * 0.215, 0.38, 0.54], [s * 0.215, 0.16, 0.54]], 0.145, 0.098), c.suit); add(cyl(0.07, 0.1, 14), c.silk, s * 0.215, 0.13, 0.54);
    add(ball(0.09, 0.075, 0.175), c.shoe, s * 0.22, 0.075, 0.62); add(new THREE.CylinderGeometry(0.085, 0.09, 0.03, 20).scale(1, 1, 1.9), c.seam, s * 0.22, 0.016, 0.61);
  }

  const targets = []; for (const [m, list] of lots) { const o = new THREE.Mesh(THREE.mergeGeometries(list), m); for (const g of list) g.dispose(); root.add(o); if (m === c.suit) targets.push(o); }
  return { root, targets, c };
}

// ---------------------------------------------------------------- his head

/** Glasses, or a monocle in the dungeon, and whatever else goes with the suit. For a ball of radius 1. */
export function wear({ frame, button }) {
  const g = new THREE.Group(), glass = new THREE.MeshBasicMaterial({ color: '#dff2ff', transparent: true, opacity: 0.13, depthWrite: false }), part = (geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); g.add(o); return o; };
  const wire = (points, r, closed) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => V(...p)), closed), closed ? 56 : 20, r, 8, closed);
  if (is('dungeon')) { // a monocle on a chain, a neat moustache and eyebrows to match
    const at = [0.34, 0.13, 1.0]; part(new THREE.TorusGeometry(0.235, 0.028, 10, 40), button, ...at, 0, 0.3); part(new THREE.CircleGeometry(0.23, 32), glass, ...at, 0, 0.3); part(wire([[0.56, 0.06, 0.93], [0.66, -0.3, 0.76], [0.55, -0.66, 0.6], [0.3, -0.96, 0.3]], 0.012), button);
    const grey = matt('#8d8998', { emissive: '#1c1a20' }), blob = (x, y, z, sx, sy, sz, rz) => new THREE.SphereGeometry(1, 14, 10).scale(sx, sy, sz).rotateZ(rz).translate(x, y, z); part(THREE.mergeGeometries([-1, 1].flatMap(s => [blob(s * 0.14, -0.12, 1.0, 0.17, 0.07, 0.07, -s * 0.22), blob(s * 0.33, -0.15, 0.95, 0.12, 0.045, 0.05, s * 0.35), blob(s * 0.34, 0.47, 0.85, 0.17, 0.045, 0.05, -s * 0.16)])), grey);
    return g;
  }
  // square frames with round corners, bent to follow his face
  const bend = (x, y) => [x, y, sqrt(max(0.05, 1.08 - x * x * 1.02 - 0.03))];
  for (const s of [-1, 1]) {
    const rim = Array.from({ length: 24 }, (_, i) => { const a = i / 24 * PI * 2, p = 0.62, x = Math.sign(cos(a)) * abs(cos(a)) ** p * 0.25, y = Math.sign(sin(a)) * abs(sin(a)) ** p * 0.205; return bend(s * 0.34 + x * (1 + y * 0.25), 0.13 + y); }); part(wire(rim, 0.027, true), frame);
    const lens = new THREE.Shape(rim.map(([x, y]) => new THREE.Vector2(x, y))), flat = new THREE.ShapeGeometry(lens), p = flat.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, bend(p.getX(i), 0)[2]); part(flat, glass);
    part(wire([[s * 0.585, 0.19, bend(0.585, 0)[2]], [s * 0.82, 0.2, 0.66], [s * 1.0, 0.18, 0.28], [s * 1.03, 0.12, -0.05]], 0.024), frame);
  }
  part(wire([[-0.09, 0.17, 1.02], [0, 0.2, 1.045], [0.09, 0.17, 1.02]], 0.024), frame);
  if (is('gaming')) g.add(headset(false));
  if (is('fab')) { // a hard hat, for walking the shop floor
    const shell = new THREE.MeshStandardMaterial({ color: '#f0b41e', roughness: 0.35, side: THREE.DoubleSide }), hat = new THREE.Group(); part(new THREE.SphereGeometry(1.06, 44, 20, 0, PI * 2, 0, 1.2), shell); part(new THREE.CylinderGeometry(1.0, 1.1, 0.05, 48, 1, true), shell);
    hat.add(...g.children.splice(-2)); hat.scale.y = 0.9; hat.position.y = 0.13; hat.children[1].position.y = 0.4; g.add(hat);
    const peak = new THREE.Shape(); peak.absarc(0, 0, 1.06, 0.45, PI - 0.45, false); peak.absarc(0, 0.2, 1.12, PI - 0.5, 0.5, true); const lip = new THREE.Mesh(new THREE.ExtrudeGeometry(peak, { depth: 0.04, bevelEnabled: false, curveSegments: 30 }), shell); lip.rotation.x = PI / 2 + 0.12; lip.position.set(0, 0.44, 0); hat.add(lip);
    for (const x of [-0.26, 0, 0.26]) { const rib = new THREE.Mesh(new THREE.TorusGeometry(sqrt(1.085 ** 2 - x * x), 0.045, 8, 36, PI - 0.8).rotateZ(0.4).rotateY(PI / 2), shell); rib.position.x = x; hat.add(rib); }
  }
  return g;
}
