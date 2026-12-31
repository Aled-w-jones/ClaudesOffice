// Claude's seat in the gaming den: a big winged gaming chair, in place of the throne.
// The cushions are shapes given by a formula and skinned, so they curve and swell like stuffed leather. The stitching is drawn on two canvases, one for colour and one for how high it stands.
import * as THREE from './vendor/three.min.js';
import { sheet } from './world.js';

const { abs, cos, exp, hypot, max, min, sin, sign, sqrt, PI } = Math, clamp = (x, a = 0, b = 1) => max(a, min(b, x)), ease = x => { x = clamp(x); return x * x * (3 - 2 * x); };
const THREAD = '#58a34c', S = 1024 / 4; // the canvas is four squares, each 4 units across
const both = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return max(a, b) + h * h * k / 4; }; // where two shapes overlap, with the corner rounded off
const either = (a, b, k) => -both(-a, -b, k);

/** A smooth line through [at, value] points, looked up from a table because the skinning asks for it so often. */
function curve(...p) {
  const lean = i => { const a = p[max(0, i - 1)], b = p[min(p.length - 1, i + 1)]; return (b[1] - a[1]) / (b[0] - a[0]); }, lo = p[0][0], hi = p.at(-1)[0], N = 400;
  const table = Float32Array.from({ length: N + 1 }, (_, n) => { const y = lo + (hi - lo) * n / N; let i = 0; while (i < p.length - 2 && y > p[i + 1][0]) i++; const [a, v] = p[i], [b, w] = p[i + 1], d = b - a, t = (y - a) / d, q = t * t, c = q * t; return v * (2 * c - 3 * q + 1) + w * (3 * q - 2 * c) + d * (lean(i) * (c - 2 * q + t) + lean(i + 1) * (c - q)); });
  return y => { const t = clamp((y - lo) / (hi - lo)) * N, i = min(N - 1, t | 0); return table[i] + (table[i + 1] - table[i]) * (t - i); };
}

// ---------------------------------------------------------------- the shapes. x is across, always the same both sides; the front of the ball, his headset and its cups all swing about 0, 0

const TOP = 5.66, wide = curve([1.9, 0.98], [2.4, 1.2], [3.1, 1.6], [3.75, 1.84], [4.14, 1.86], [4.46, 1.56], [4.74, 1.14], [5.1, 1.0], [5.7, 0.84]); // the back: narrow at the seat, wings at the shoulders, then a head
const middle = curve([1.9, 0.7], [2.6, 0.84], [3.4, 1.0], [4.0, 0.98], [4.5, 0.74], [5.1, 0.68], [5.7, 0.58]); // the panel down the middle of it
const lie = curve([1.9, -0.84], [2.4, -0.9], [2.8, -1.15], [3.15, -1.26], [4, -1.27], [4.7, -1.25], [5.7, -1.2]), rear = curve([1.9, -1.2], [2.6, -1.4], [3.5, -1.58], [4.5, -1.64], [5.7, -1.5]), puff = curve([1.9, 0.12], [2.6, 0.3], [3.4, 0.44], [4.1, 0.42], [4.7, 0.14], [5.7, 0.08]), wrap = curve([1.9, 0.12], [2.8, 0.34], [3.9, 0.4], [4.9, 0.16], [5.7, 0.1]);
const SLOT = [0.99, 4.47, 1.36, 4.06, 0.1]; // the cut-out in each shoulder: from, to, and half its width
const slot = (a, y) => { const [x0, y0, x1, y1, r] = SLOT, dx = x1 - x0, dy = y1 - y0, t = clamp(((a - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy)); return hypot(a - x0 - dx * t, y - y0 - dy * t) - r; };
const backEdge = (x, y) => { const a = abs(x), w = wide(y), k = (wide(y + 0.02) - wide(y - 0.02)) / 0.04; return both(both((a - w) / sqrt(1 + k * k), y - TOP + a * a * 0.09, 0.34), 1.95 - y, 0.2); };
const back = {
  edge: (x, y) => both(backEdge(x, y), -slot(abs(x), y), 0.03),
  over(x, y) { const a = abs(x), p = middle(y), s = (a - p) / max(0.2, wide(y) - p), roll = s > 0 ? puff(y) * sin(min(1, s * 1.25) * PI / 2) ** 0.8 : 0, lumbar = 0.12 * ease((0.62 - a) / 0.16) * ease((y - 2.2) / 0.2) * ease((3.0 - y) / 0.5); return lie(y) + roll + lumbar + 0.05 * ease((p - a) / 0.3) * (y < 2.8 ? 0 : 0.5) - 0.06 * exp(-(((a - p) / 0.055) ** 2)); },
  under(x, y) { return rear(y) + wrap(y) * ease((abs(x) - 0.45) / 1.35); }, round: 0.13,
};
const span = curve([-1.02, 1.3], [-0.4, 1.36], [0.3, 1.32], [1.05, 1.12]), inner = curve([-1.02, 0.94], [0, 0.88], [1.05, 0.78]), bolster = curve([-1.02, 0.12], [-0.6, 0.27], [0, 0.33], [0.6, 0.38], [1.05, 0.34]); // the seat, looking down on it: y here is towards the back
const seat = {
  edge: (x, y) => both(both(abs(x) - span(y), -1.0 - y + x * x * 0.07, 0.4), y - 1.02, 0.3),
  over(x, y) { const a = abs(x), p = inner(y), s = (a - p) / (span(y) - p), roll = s > 0 ? bolster(y) * sin(min(1, s * 1.3) * PI / 2) ** 0.8 : 0; return 2.07 + 0.1 * ease((a - 0.3) / 0.6) + roll - 0.13 * ease((-0.55 - y) / 0.5) - 0.05 * exp(-(((a - p) / 0.055) ** 2)); },
  under: () => 1.72, round: 0.13,
};
const pillow = {
  edge: (x, y) => both(abs(x) - 0.62 + (y - 5.02) * 0.12, abs(y - 5.02) - 0.25, 0.3),
  over: (x, y) => -1.12 + 0.13 * sqrt(clamp(1 - (x / 0.72) ** 2)) * sqrt(clamp(1 - ((y - 5.02) / 0.34) ** 2)), under: () => -1.3, round: 0.1,
};

/** Skins one of those: walks a grid, puts a point in every square the surface crosses, pulls it on to the surface and joins them up. place(x, y, facing the front) says where on the canvas each bit is drawn. */
function skin({ edge, over, under, round }, [x1, y0, y1, z0, z1], h, place) {
  const f = (x, y, z) => { const a = edge(x, y) + round, o = over(x, y), u = under(x, y), b = abs(z - (o + u) / 2) - max(0.02, (o - u) / 2) + round; return hypot(max(a, 0), max(b, 0)) + min(max(a, b), 0) - round; };
  const nx = 2 * Math.ceil(x1 / h) + 1, ny = Math.ceil((y1 - y0) / h) + 1, nz = Math.ceil((z1 - z0) / h) + 1, c = (nx - 1) / 2, v = new Float32Array(nx * ny * nz), id = (i, j, k) => i + nx * (j + ny * k), at = new Int32Array(v.length).fill(-1), P = [], N = [];
  for (let j = 0; j < ny; j++) for (let i = c; i < nx; i++) { // the same both sides, so only half of it is worked out
    const x = (i - c) * h, y = y0 + j * h, a = edge(x, y) + round, o = over(x, y), u = under(x, y), m = (o + u) / 2, t = max(0.02, (o - u) / 2) - round;
    for (let k = 0; k < nz; k++) { const b = abs(z0 + k * h - m) - t; v[id(i, j, k)] = v[id(2 * c - i, j, k)] = hypot(max(a, 0), max(b, 0)) + min(max(a, b), 0) - round; }
  }
  const corner = Array.from({ length: 8 }, (_, n) => id(n & 1, n >> 1 & 1, n >> 2)), edges = []; for (let n = 0; n < 8; n++) for (const b of [1, 2, 4]) if (!(n & b)) edges.push([n, n | b]);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const o = id(i, j, k); let x = 0, y = 0, z = 0, n = 0; for (let q = 0; q < 8; q++) if (v[o + corner[q]] < 0) n++; if (n % 8 === 0) continue; n = 0; // all in or all out, as most are
    for (const [a, b] of edges) { const p = v[o + corner[a]], q = v[o + corner[b]]; if (p < 0 === q < 0) continue; const t = p / (p - q), d = b - a; x += (a & 1) + (d === 1 ? t : 0); y += (a >> 1 & 1) + (d === 2 ? t : 0); z += (a >> 2) + (d === 4 ? t : 0); n++; }
    x = (i - c + x / n) * h; y = y0 + (j + y / n) * h; z = z0 + (k + z / n) * h; let g; const e = 0.012;
    for (let r = 0; r < 2; r++) { g = [f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)].map(q => q / (2 * e)); if (r) break; const s = clamp(f(x, y, z) / max(0.2, g[0] ** 2 + g[1] ** 2 + g[2] ** 2), -h / 2, h / 2); x -= g[0] * s; y -= g[1] * s; z -= g[2] * s; }
    const l = hypot(...g) || 1; at[o] = P.length / 3; P.push(x, y, z); N.push(g[0] / l, g[1] / l, g[2] / l);
  }
  const pos = [], nor = [], uv = [], tri = t => { const front = t.reduce((s, q) => s + N[q * 3 + 2], 0) > -0.3; for (const q of t) { pos.push(P[q * 3], P[q * 3 + 1], P[q * 3 + 2]); nor.push(N[q * 3], N[q * 3 + 1], N[q * 3 + 2]); uv.push(...place(P[q * 3], P[q * 3 + 1], front)); } };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) for (let d = 0; d < 3; d++) {
    const o = id(i, j, k), a = v[o] < 0; if (a === v[o + corner[1 << d]] < 0) continue; const p = corner[1 << (d + 1) % 3], q = corner[1 << (d + 2) % 3];
    const [A, B, C, D] = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([m, n]) => at[o - p * m - q * n]); if (a) { tri([A, B, C]); tri([A, C, D]); } else { tri([A, C, B]); tri([A, D, C]); }
  }
  const o = new THREE.BufferGeometry(); for (const [name, list, n] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2]]) o.setAttribute(name, new THREE.Float32BufferAttribute(list, n)); return o;
}

/** The line round the outside of a shape, `off` inside its edge, found by looking outwards from a point in the middle. */
const rim = (edge, x, y, off, n) => Array.from({ length: n }, (_, i) => { const a = i / n * PI * 2; let lo = 0, hi = 4; for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; if (edge(x + sin(a) * m, y + cos(a) * m) < -off) lo = m; else hi = m; } return [x + sin(a) * lo, y + cos(a) * lo]; });

// ---------------------------------------------------------------- the leather

/** Our own mark: Claude's round face and the two ears of his headset. */
function face(c, x, y, r) {
  c.lineCap = c.lineJoin = 'round'; c.beginPath(); c.arc(x, y, r, 0, 7); c.stroke();
  for (const s of [-1, 1]) { const p = (a, k) => [x + s * sin(a) * r * k, y + cos(a) * r * k]; c.beginPath(); c.moveTo(...p(0.24, 1.1)); c.lineTo(...p(0.6, 1.72)); c.lineTo(...p(1.02, 1.1)); c.stroke(); c.beginPath(); c.ellipse(x + s * r * 0.36, y + r * 0.14, r * 0.09, r * 0.17, 0, 0, 7); c.fill(); }
  c.beginPath(); c.arc(x, y - r * 0.1, r * 0.42, PI * 1.15, PI * 1.85); c.stroke();
}

/** Both canvases are drawn by the same strokes: `high` is the grey one that says what is raised. Everything is in the chair's own units, one square each for the front, the rear, the seat and the pillow. */
function leather() {
  const canvas = high => {
    const s = sheet(2048, 2048); s.paint((c, W, H) => {
      const ink = (color, grey) => (high ? `rgba(${grey},${grey},${grey},1)` : color), square = (i, j, y, fn) => { c.save(); c.beginPath(); c.rect(i * W / 2, j * H / 2, W / 2, H / 2); c.clip(); c.setTransform(S, 0, 0, -S, (i + 0.5) * W / 2, (j + 0.5) * H / 2 + y * S); fn(); c.restore(); };
      const line = (pts, shut) => { c.beginPath(); for (const p of pts) c.lineTo(...p); if (shut) c.closePath(); }, seam = (pts, shut) => { line(pts, shut); c.setLineDash([]); c.strokeStyle = ink('#0b0f0c', 40); c.lineWidth = 0.026; c.stroke(); };
      const stitch = (pts, shut) => { line(pts, shut); c.setLineDash([0.05, 0.032]); c.lineCap = 'butt'; c.strokeStyle = ink(THREAD, 190); c.lineWidth = 0.013; c.stroke(); c.setLineDash([]); };
      const sides = (at, y0, y1, off = 0) => [-1, 1].map(s => Array.from({ length: 60 }, (_, n) => { const y = y0 + (y1 - y0) * n / 59; return [s * (at(y) + off), y]; })), panel = (at, y0, y1) => { const [l, r] = sides(at, y0, y1); return [...l, ...r.reverse()]; };
      const quilt = (pts, y0, y1, r) => { // stuffed hexagons, each with a line of thread round it
        c.save(); line(pts, true); c.clip(); const w = r * sqrt(3), six = (x, y, k) => { c.beginPath(); for (let i = 0; i < 6; i++) c.lineTo(x + cos(PI / 3 * i + PI / 6) * r * k, y + sin(PI / 3 * i + PI / 6) * r * k); c.closePath(); };
        for (let j = 0; y0 + j * r * 1.5 < y1 + r; j++) for (let i = -7; i <= 7; i++) { const x = (i + (j % 2) / 2) * w, y = y0 + j * r * 1.5, g = c.createRadialGradient(x, y + r * 0.2, 0, x, y, r); g.addColorStop(0, ink('#596659', 235)); g.addColorStop(0.6, ink('#4a564d', 190)); g.addColorStop(1, ink('#262e29', 50)); c.fillStyle = g; six(x, y, 1.01); c.fill(); six(x, y, 0.86); c.setLineDash([0.034, 0.026]); c.strokeStyle = ink('rgba(88,163,76,.5)', 150); c.lineWidth = 0.009; c.stroke(); c.setLineDash([]); }
        c.restore();
      };
      c.fillStyle = ink('#39433c', 128); c.fillRect(0, 0, W, H);
      square(0, 0, 3.8, () => { // the front of the back
        const inside = panel(middle, 1.8, 5.75); line(inside, true); c.fillStyle = ink('#4a564d', 128); c.fill(); quilt(panel(y => middle(y) - 0.12, 3.02, 4.62), 3.0, 4.7, 0.16); line(panel(y => middle(y) - 0.12, 3.02, 4.62), true); c.strokeStyle = ink('#0b0f0c', 40); c.lineWidth = 0.02; c.stroke();
        for (const p of [...sides(middle, 1.8, 5.75, 0.075), ...sides(middle, 1.8, 5.75, -0.06)]) stitch(p);
        for (const s of [-1, 1]) for (const [y, d] of [[3.0, 0.16], [3.62, 0.2]]) { const a = [[s * middle(y), y], [s * (middle(y) + 0.3), y + d * 0.5], [s * 2, y + d * 1.6]]; seam(a); stitch(a.map(([x, q]) => [x, q + 0.035])); } // the bolsters are sewn from three pieces
        for (const s of [-1, 1]) { c.fillStyle = ink('#121714', 160); c.fillRect(s * 0.4 - 0.045, 4.9, 0.09, 1); } stitch([[-0.62, 2.24], [0.62, 2.24], [0.6, 2.98], [-0.6, 2.98]], true);
      });
      square(1, 0, 3.8, () => { // the rear of it: a big smooth shield with the mark on, and the straps of the head cushion
        const shield = [[-0.86, 2.2], [0.86, 2.2], [1.08, 3.6], [0.66, 4.6], [-0.66, 4.6], [-1.08, 3.6]]; line(shield, true); c.fillStyle = ink('#4a564d', 140); c.fill(); seam(shield, true); stitch(shield.map(([x, y]) => [x * 0.94, 3.45 + (y - 3.45) * 0.95]), true); stitch(shield.map(([x, y]) => [x * 1.06, 3.45 + (y - 3.45) * 1.05]), true);
        quilt([[-0.8, 2.28], [0.8, 2.28], [0.92, 3.0], [-0.92, 3.0]], 2.2, 3.0, 0.16); seam([[-0.97, 3.0], [0.97, 3.0]]); for (const s of [-1, 1]) { c.fillStyle = ink('#121714', 160); c.fillRect(s * 0.4 - 0.045, 4.62, 0.09, 1.2); }
        c.strokeStyle = c.fillStyle = ink(THREAD, 220); c.lineWidth = 0.034; face(c, 0, 3.66, 0.34);
      });
      square(0, 1, 0, () => { // the seat, its front edge at the bottom
        const inside = panel(inner, -1.1, 0.8); line(inside, true); c.fillStyle = ink('#4a564d', 128); c.fill(); quilt(panel(y => inner(y) - 0.12, -0.62, 0.72), -0.7, 0.8, 0.16); seam([[-0.95, -0.64], [0.95, -0.64]]); stitch([[-0.95, -0.69], [0.95, -0.69]]); for (const p of [...sides(inner, -1.1, 1.1, 0.075), ...sides(inner, -1.1, 1.1, -0.06)]) stitch(p);
      });
      square(1, 1, 5.02, () => { // the head cushion. The rest of this square is plain, for the arms
        const ring = k => rim(pillow.edge, 0, 5.02, k, 72); line(ring(-0.1), true); c.fillStyle = ink('#4a564d', 128); c.fill(); stitch(ring(0.075), true); c.strokeStyle = c.fillStyle = ink('#6db35f', 220); c.lineWidth = 0.02; face(c, 0, 4.975, 0.12);
      });
    }); s.material.dispose(); return s.map;
  };
  const map = canvas(false), bumpMap = canvas(true); bumpMap.colorSpace = THREE.NoColorSpace; const m = new THREE.MeshStandardMaterial({ map, bumpMap, bumpScale: 2.2, roughness: 0.42 });
  m.addEventListener('dispose', () => bumpMap.dispose()); return m; // a change of theme only knows to throw away the first
}
const square = (i, j, y) => (x, v) => [i / 2 + 0.25 + clamp(x / 8, -0.245, 0.245), 1 - (j / 2 + 0.25 - clamp((v - y) / 8, -0.245, 0.245))];

// ---------------------------------------------------------------- the chair

/** A surface from a formula: fn(u, v) gives a point, u and v from 0 to 1. */
function surface(a, b, fn) { const g = new THREE.PlaneGeometry(1, 1, a, b), p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) p.setXYZ(i, ...fn(uv.getX(i), uv.getY(i))); g.computeVertexNormals(); return g; }
const bow = (t, e) => sign(t) * abs(t) ** e;
/** A soft-cornered block, for the arms. */
const pad = (w, h, d) => surface(40, 20, (u, v) => { const a = u * PI * 2, b = (v - 0.5) * PI, k = bow(cos(b), 0.5); return [bow(sin(a), 0.42) * k * w / 2, bow(sin(b), 0.6) * h / 2, bow(cos(a), 0.42) * k * d / 2]; });

/** Gives back { group, ember }: the chair, with the middle of the seat at 0, 0, and the material whose light breathes. */
export function chair() {
  const group = new THREE.Group(), ember = new THREE.MeshBasicMaterial({ color: '#2b6b26' }), hide = [], shell = [], metal = [], chrome = [], thread = [], glow = [], turn = new THREE.Object3D();
  const put = (pile, g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { turn.position.set(x, y, z); turn.rotation.set(rx, ry, rz); turn.updateMatrix(); pile.push((g.index ? g.toNonIndexed() : g).applyMatrix4(turn.matrix)); };
  const tube = (pile, pts, r, shut = false, n = pts.length * 2) => put(pile, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), shut), n, r, 8, shut)), box = (w, h, d, r = 0.05) => new THREE.RoundedBoxGeometry(w, h, d, 3, r), spun = (n, ...pts) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), n), rod = (r, h, n = 28) => new THREE.CylinderGeometry(r, r, h, n);

  // leather
  const [front, behind, under, last] = [square(0, 0, 3.8), square(1, 0, 3.8), square(0, 1, 0), square(1, 1, 5.02)];
  put(hide, skin(back, [1.9, 1.85, 5.8, -1.78, -0.6], 0.052, (x, y, f) => (f ? front : behind)(x, y))); put(hide, skin(seat, [1.5, -1.12, 1.14, 1.62, 2.62], 0.05, under), 0, 0, 0, -PI / 2); put(hide, skin(pillow, [0.75, 4.68, 5.36, -1.38, -0.92], 0.04, last));
  for (const s of [-1, 1]) { const g = pad(0.44, 0.19, 1.3), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.75 + (uv.getX(i) - 0.5) * 0.3, 0.06 + uv.getY(i) * 0.06); put(hide, g, s * 1.72, 2.62, 0.1, 0, s * 0.05); }

  // piping where the bolsters meet the middle, and a thin lit edge all the way round the back and inside the shoulders
  const run = (o, at, y0, y1, n, place) => { for (const s of [-1, 1]) tube(thread, Array.from({ length: n }, (_, i) => { const y = y0 + (y1 - y0) * i / (n - 1), x = s * at(y); return place(x, y, o.over(x, y) + 0.022); }), 0.017); };
  run(back, middle, 2.15, 5.5, 34, (x, y, z) => [x, y, z]); run(seat, inner, -0.9, 0.8, 16, (x, y, z) => [x, z, -y]);
  const mid = (x, y) => (back.over(x, y) + back.under(x, y)) / 2; tube(glow, rim(backEdge, 0, 3.6, 0, 120).filter(([, y]) => y > 2.15).map(([x, y]) => [x, y, mid(x, y)]).sort((p, q) => Math.atan2(p[0], p[1] - 3.6) - Math.atan2(q[0], q[1] - 3.6)), 0.015);
  for (const s of [-1, 1]) tube(glow, rim(slot, (SLOT[0] + SLOT[2]) / 2, (SLOT[1] + SLOT[3]) / 2, 0.012, 40).map(([x, y]) => [s * x, y, mid(x, y)]), 0.017, true);

  // under the seat: a pan, the hinges, the tilt box with its knob and levers
  put(shell, box(2.2, 0.16, 1.7, 0.07), 0, 1.7, 0); put(shell, box(0.95, 0.3, 1.15, 0.1), 0, 1.52, -0.05); put(metal, spun(32, [0, 0.16], [0.13, 0.16], [0.16, 0.12], [0.16, -0.1], [0, -0.1]), 0, 1.5, 0.62, PI / 2); put(glow, new THREE.TorusGeometry(0.165, 0.012, 8, 40), 0, 1.5, 0.66);
  for (const s of [-1, 1]) {
    put(metal, pad(0.14, 0.72, 0.42), s * 1.2, 2.0, -0.93, -0.5); put(shell, spun(40, [0, 0.1], [0.2, 0.1], [0.25, 0.06], [0.26, -0.08], [0, -0.08]), s * 1.3, 1.98, -0.9, 0, 0, -s * PI / 2); put(glow, new THREE.TorusGeometry(0.17, 0.009, 8, 40), s * 1.403, 1.98, -0.9, 0, PI / 2); put(chrome, spun(6, [0, 0.03], [0.07, 0.03], [0.08, 0], [0, 0]), s * 1.4, 1.98, -0.9, 0, 0, -s * PI / 2);
    tube(chrome, [[s * 0.4, 1.5, 0.2], [s * 0.95, 1.48, 0.24], [s * 1.42, 1.42, 0.3]], 0.03, false, 14); put(shell, pad(0.34, 0.07, 0.17), s * 1.46, 1.415, 0.305, 0, -s * 0.12, -s * 0.12);
    // arms: a bracket out from the pan, a sleeve, a post, and a slim plate under the pad
    put(metal, box(0.86, 0.09, 0.36, 0.04), s * 1.33, 1.63, -0.02); put(shell, surface(28, 10, (u, v) => { const a = u * PI * 2, k = 1.14 - v * 0.26; return [bow(cos(a), 0.6) * 0.1 * k, (v - 0.5) * 0.62, -bow(sin(a), 0.6) * 0.21 * k]; }), s * 1.72, 1.9, -0.02); put(chrome, box(0.11, 0.5, 0.26, 0.05), s * 1.72, 2.3, -0.02); put(shell, box(0.3, 0.07, 0.8, 0.03), s * 1.72, 2.51, 0.06, 0, s * 0.05); put(glow, box(0.012, 0.16, 0.04, 0.005), s * 1.815, 2.0, 0.02); put(shell, box(0.05, 0.05, 0.13, 0.02), s * 1.86, 2.51, 0.2);
  }

  // the gas lift, and a five-star base on big castors
  const z = -0.17; put(shell, spun(40, [0.3, 0.62], [0.3, 0.7], [0.24, 0.76], [0.23, 1.04], [0.2, 1.08], [0, 1.08]), 0, 0, z); put(chrome, rod(0.155, 0.36, 36), 0, 1.24, z); put(shell, spun(36, [0.16, 1.32], [0.24, 1.34], [0.27, 1.42], [0.27, 1.46]), 0, 0, z); put(glow, new THREE.TorusGeometry(0.236, 0.014, 8, 48), 0, 1.0, z, PI / 2);
  put(metal, spun(40, [0, 0.36], [0.27, 0.36], [0.34, 0.42], [0.34, 0.56], [0.3, 0.64], [0, 0.65]), 0, 0, z);
  for (let i = 0; i < 5; i++) {
    const a = PI + i / 5 * PI * 2, dx = sin(a), dz = cos(a), out = 1.26, cx = dx * out, cz = z + dz * out;
    put(metal, surface(24, 14, (u, v) => { const t = u * PI * 2, r = 0.12 + v * (out - 0.04), w = 0.17 - v * 0.085, h = 0.13 - v * 0.075; return [bow(sin(t), 0.6) * w, 0.52 - 0.09 * v * v + bow(cos(t), 0.6) * h, r]; }), 0, 0, z, 0, a); put(metal, spun(24, [0, 0.5], [0.09, 0.49], [0.105, 0.45], [0.09, 0.38], [0, 0.38]), cx, 0, cz); tube(glow, [0.36, 0.52, 0.68, 0.84, 1].map(r => { const v = (r - 0.12) / (out - 0.04); return [dx * r, 0.65 - 0.075 * v - 0.09 * v * v, z + dz * r]; }), 0.012);
    const spin = a + 0.5 + i * 1.1, tx = cos(spin), tz = -sin(spin); for (const s of [-1, 1]) { put(shell, spun(32, [0, -0.045], [0.12, -0.045], [0.165, -0.035], [0.185, -0.015], [0.185, 0.02], [0.16, 0.045], [0.11, 0.05], [0.1, 0.035], [0, 0.035]), cx + tx * s * 0.075, 0.186, cz + tz * s * 0.075, 0, spin, -s * PI / 2); put(chrome, spun(20, [0, 0.055], [0.05, 0.05], [0.06, 0.03], [0, 0.03]), cx + tx * s * 0.075, 0.186, cz + tz * s * 0.075, 0, spin, -s * PI / 2); }
    put(shell, new THREE.CylinderGeometry(0.2, 0.2, 0.05, 20, 1, false, PI * 0.5, PI).rotateZ(PI / 2).rotateX(-PI * 0.15), cx, 0.196, cz, 0, spin);
  }

  const m = (color, roughness, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  for (const [pile, material] of [[hide, leather()], [shell, m('#1d2420', 0.42)], [metal, m('#5a655e', 0.34, 0.45)], [chrome, m('#b9c4bc', 0.2, 0.55)], [thread, m(THREAD, 0.8)], [glow, ember]]) { const o = new THREE.Mesh(THREE.mergeGeometries(pile), material); o.castShadow = pile !== glow && pile !== thread; o.receiveShadow = pile !== glow; group.add(o); }
  return { group, ember };
}
