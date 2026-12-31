// The pool table: clear all fifteen balls in as few shots as you can, with the 8 last. The rules of motion come first, then the table and its lamp, then the game.
import * as THREE from '../vendor/three.min.js';
import { FONT } from '../draw.js';
import { timber } from '../dungeon.js';
import { brushed } from '../fabshop.js';
import { sheet } from '../world.js';
import { best, keep, say } from './kit.js';

const CX = 29.6, CZ = 6.5, CLOTH = 0.95, A = 1.8, B = 0.9, R = 0.062; // the middle of the table, how high the cloth is, half its length and width, and a ball
const RAIL = 0.072, EDGE = 0.27, DEEP = 0.1, LOW = 0.64; // how far the rails stand above the cloth, how wide they are, how much of that is cushion, and where the wood ends underneath
const SPOT = [-A / 2, 0], FOOT = [A / 2, 0], LAMP = 3.25, EYE = 2.05;
const clamp = THREE.MathUtils.clamp, turn = a => Math.atan2(Math.sin(a), Math.cos(a));

/** The holes: [x, z, radius]. A ball falls once its middle is over one. The side pockets sit further back, so a ball can roll past along the cushion. */
const HOLES = [[A + 0.04, B + 0.04, 0.125], [-A - 0.04, B + 0.04, 0.125], [-A - 0.04, -B - 0.04, 0.125], [A + 0.04, -B - 0.04, 0.125], [0, B + DEEP, 0.115], [0, -B - DEEP, 0.115]];
/** The six cushions seen from above. The balls bounce off the first three sides of each: jaw, face, jaw. */
const CUSHIONS = [...[[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([x, z]) => [[0.115, B + DEEP], [0.145, B], [A - 0.19, B], [A - 0.07, B + DEEP]].map(p => [p[0] * x, p[1] * z])), ...[1, -1].map(x => [[A + DEEP, -B + 0.07], [A, -B + 0.19], [A, B - 0.19], [A + DEEP, B - 0.07]].map(p => [p[0] * x, p[1]]))];
const SIDES = CUSHIONS.flatMap(c => [0, 1, 2].map(i => [...c[i], ...c[i + 1]]));

// ---------------------------------------------------------------- how balls move

const STEP = 1 / 480, SLIDE = 2.4, ROLL = 0.2, DRAG = 0.13, CLICK = 0.97, BOUNCE = 0.84;

/** Sixteen balls on a table, and nothing to look at. Each has a place (x, z), a speed (vx, vz) and the speed its spin would roll it at (wx, wz). A struck ball slides until the two agree. */
export function makeTable() {
  const balls = Array.from({ length: 16 }, (_, n) => ({ n, x: 0, z: 0, vx: 0, vz: 0, wx: 0, wz: 0, y: 0, vy: 0, on: true, hole: null })), t = { balls, moving: false, potted: null };
  const halt = b => { b.vx = b.vz = b.wx = b.wz = b.y = b.vy = 0; b.on = true; b.hole = null; };
  const put = (b, x, z) => { halt(b); b.x = x; b.z = z; };

  /** Sets them up: the 8 in the middle, the rest shuffled, with hair-thin gaps so that no two breaks are the same. */
  t.rack = () => {
    const rest = balls.slice(1).filter(b => b.n !== 8); for (let i = rest.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [rest[i], rest[k]] = [rest[k], rest[i]]; }
    put(balls[0], ...SPOT); for (let row = 0; row < 5; row++) for (let i = 0; i <= row; i++) put(row === 2 && i === 1 ? balls[8] : rest.pop(), FOOT[0] + row * (R * 1.7321 + 0.0006) + Math.random() * 0.0004, (i - row / 2) * (R * 2 + 0.0008));
    t.moving = false;
  };
  /** Puts a ball back on its spot, or as near as there is room. */
  t.respot = (b, [x, z]) => {
    b.on = false; const free = (px, pz) => Math.abs(px) < A - R && Math.abs(pz) < B - R && balls.every(o => !o.on || Math.hypot(o.x - px, o.z - pz) > R * 2 + 0.002);
    for (let r = 0; r < 3; r += 0.02) for (let i = 0; i < 24; i++) { const a = i * Math.PI / 12, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (free(px, pz)) { put(b, px, pz); return; } }
  };
  t.energy = () => balls.reduce((n, b) => n + (b.on ? b.vx ** 2 + b.vz ** 2 + 0.4 * (b.wx ** 2 + b.wz ** 2) : 0), 0);

  const roll = b => {
    if (!(b.vx || b.vz || b.wx || b.wz)) return false;
    const ux = b.vx - b.wx, uz = b.vz - b.wz, u = Math.hypot(ux, uz), d = SLIDE * STEP;
    if (u > 3.5 * d) { b.vx -= ux / u * d; b.vz -= uz / u * d; b.wx += ux / u * d * 2.5; b.wz += uz / u * d * 2.5; } else {
      const rx = (5 * b.vx + 2 * b.wx) / 7, rz = (5 * b.vz + 2 * b.wz) / 7, s = Math.hypot(rx, rz), k = s ? Math.max(0, s - (ROLL + DRAG * s) * STEP) / s : 0; b.vx = b.wx = rx * k; b.vz = b.wz = rz * k;
    }
    b.x += b.vx * STEP; b.z += b.vz * STEP; return true;
  };
  const cushion = b => {
    if (Math.abs(b.x) < A - R && Math.abs(b.z) < B - R) return;
    for (const [x1, z1, x2, z2] of SIDES) {
      const ex = x2 - x1, ez = z2 - z1, k = clamp(((b.x - x1) * ex + (b.z - z1) * ez) / (ex * ex + ez * ez), 0, 1), nx = b.x - x1 - ex * k, nz = b.z - z1 - ez * k, d = Math.hypot(nx, nz); if (d >= R || !d) continue;
      const ax = nx / d, az = nz / d, v = b.vx * ax + b.vz * az; b.x += ax * (R - d); b.z += az * (R - d); if (v >= 0) continue;
      const w = b.wx * ax + b.wz * az, out = -v * BOUNCE; b.vx += ax * (out - v); b.vz += az * (out - v); b.wx += ax * (out * 0.5 - w); b.wz += az * (out * 0.5 - w); // the cushion takes the spin off as well
    }
  };
  /** One small step. Says whether anything is still moving. */
  t.step = () => {
    let busy = false; for (const b of balls) if (b.on && roll(b)) busy = true;
    for (let i = 0; i < 16; i++) for (let j = i + 1; j < 16; j++) {
      const a = balls[i], b = balls[j]; if (!a.on || !b.on) continue; const dx = b.x - a.x, dz = b.z - a.z, dd = dx * dx + dz * dz; if (dd >= 4 * R * R || !dd) continue;
      const d = Math.sqrt(dd), nx = dx / d, nz = dz / d, push = R - d / 2, v = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz; if (push > 1e-6) busy = true;
      a.x -= nx * push; a.z -= nz * push; b.x += nx * push; b.z += nz * push; if (v < 0) { const k = -v * (1 + CLICK) / 2; a.vx -= nx * k; a.vz -= nz * k; b.vx += nx * k; b.vz += nz * k; }
    }
    for (const b of balls) if (b.on) { cushion(b); const h = HOLES.find(p => Math.hypot(b.x - p[0], b.z - p[1]) < p[2]); if (h) { b.on = false; b.hole = h; b.vy = 0; t.potted?.(b); } }
    return t.moving = busy;
  };
  /** Drops the balls that have gone into a hole. They stay inside it on the way down. */
  t.fall = dt => {
    let busy = false; for (const b of balls) if (b.hole) {
      busy = true; const [x, z, r] = b.hole; b.vy -= 9 * dt; b.y += b.vy * dt; b.x += b.vx * dt; b.z += b.vz * dt; const dx = b.x - x, dz = b.z - z, d = Math.hypot(dx, dz), most = b.y < -R ? r - R : r; if (d > most) { b.x = x + dx / d * most; b.z = z + dz / d * most; b.vx *= 0.5; b.vz *= 0.5; }
      if (b.y < -0.26) { b.hole = null; b.vx = b.vz = b.wx = b.wz = 0; }
    } return busy;
  };
  /** The first thing a ball sent from (x, z) along (dx, dz) would touch: how far off, which ball, and which way it would bounce off a cushion. */
  t.reach = (x, z, dx, dz) => {
    const hit = { far: 9, ball: null, nx: 0, nz: 0, hole: false }, round = (cx, cz, r) => { const px = cx - x, pz = cz - z, along = px * dx + pz * dz, off = r * r - (px * px + pz * pz - along * along); return off < 0 || along < 0 ? 9 : along - Math.sqrt(off); };
    for (const b of balls) if (b.n && b.on) { const far = round(b.x, b.z, R * 2); if (far < hit.far) Object.assign(hit, { far, ball: b }); }
    for (const h of HOLES) { const far = round(...h); if (far > 0 && far < hit.far) Object.assign(hit, { far, ball: null, hole: true }); }
    for (const [x1, z1, x2, z2] of SIDES) {
      const l = Math.hypot(x2 - x1, z2 - z1); let nx = (z1 - z2) / l, nz = (x2 - x1) / l; if ((x - x1) * nx + (z - z1) * nz < 0) { nx = -nx; nz = -nz; }
      const at = dx * nx + dz * nz, far = at < 0 ? (R - (x - x1) * nx - (z - z1) * nz) / at : 9, k = ((x + dx * far - x1) * (x2 - x1) + (z + dz * far - z1) * (z2 - z1)) / l / l; if (far >= -1e-4 && far < hit.far && k >= 0 && k <= 1) Object.assign(hit, { far, ball: null, hole: false, nx, nz });
      const tip = round(x1, z1, R); if (tip > 0 && tip < hit.far) Object.assign(hit, { far: tip, ball: null, hole: false, nx: (x + dx * tip - x1) / R, nz: (z + dz * tip - z1) / R });
    }
    return hit;
  };
  t.rack(); return t;
}

// ---------------------------------------------------------------- the table

const flat = (shape, deep, bevel) => new THREE.ExtrudeGeometry(shape, { depth: deep - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 14 }).translate(0, 0, bevel).rotateX(-Math.PI / 2);
const slab = (w, h, d, x = 0, y = 0, z = 0, r = 0) => (r ? new THREE.RoundedBoxGeometry(w, h, d, 2, r) : new THREE.BoxGeometry(w, h, d)).translate(x, y, z);
const four = (x, z) => [[-x, -z], [x, -z], [-x, z], [x, z]];
/** Merges shapes that share a material, whether or not they were made the same way. */
const join = list => THREE.mergeGeometries(list.map(g => (g.index ? g.toNonIndexed() : g)));

function frameShape() {
  const w = A + EDGE, h = B + EDGE, r = 0.13, s = new THREE.Shape(), inner = new THREE.Path(), wide = Math.PI * 0.75 - Math.asin((DEEP - 0.04) / 0.125);
  s.moveTo(-w + r, -h); s.lineTo(w - r, -h); s.absarc(w - r, -h + r, r, -Math.PI / 2, 0); s.absarc(w - r, h - r, r, 0, Math.PI / 2); s.absarc(-w + r, h - r, r, Math.PI / 2, Math.PI); s.absarc(-w + r, -h + r, r, Math.PI, Math.PI * 1.5);
  for (const i of [0, 4, 1, 2, 5, 3]) { const [x, z, q] = HOLES[i], a = Math.atan2(z, i < 4 ? Math.sign(x) * Math.abs(z) : 0), half = i < 4 ? wide : Math.PI / 2; inner.absarc(x, z, q, a - half, a + half); }
  s.holes.push(inner); return s;
}

/** The cloth, with the head line, the spot and something faint to suit the theme. The lamp's light is painted on. */
function clothMap(id, c, W2, H2) {
  const s = sheet(1024, 560); s.paint((g, W, H) => {
    g.fillStyle = c.cloth; g.fillRect(0, 0, W, H); for (let i = 0; i < 5200; i++) { g.fillStyle = Math.random() > 0.5 ? 'rgba(0,0,0,.05)' : 'rgba(255,255,255,.035)'; g.fillRect(Math.random() * W, Math.random() * H, 1 + Math.random() * 5, 1); }
    const px = x => (x + W2) / W2 / 2 * W, u = W / W2 / 2, ink = id === 'gaming' ? 'rgba(134,193,123,' : 'rgba(255,248,226,'; g.strokeStyle = `${ink}.1)`; g.lineWidth = 3;
    if (id === 'dungeon') { g.save(); g.translate(W / 2, H / 2); for (const r of [0.44, 0.38]) { g.beginPath(); g.arc(0, 0, r * u, 0, 7); g.stroke(); } for (let i = 0; i < 8; i++) { g.rotate(Math.PI / 4); g.beginPath(); g.moveTo(0, -0.34 * u); g.lineTo(0.07 * u, -0.1 * u); g.lineTo(0, 0); g.lineTo(-0.07 * u, -0.1 * u); g.closePath(); g.stroke(); } g.restore(); }
    if (id === 'gaming') for (let i = -4; i <= 4; i++) for (let k = -2; k <= 2; k++) { const r = 0.125 * u, x = W / 2 + (i + (k & 1) / 2) * r * 1.9, y = H / 2 + k * r * 1.65; if (Math.hypot(i + (k & 1) / 2, k) > 3.1) continue; g.beginPath(); for (let q = 0; q < 6; q++) { const a = Math.PI / 3 * q + Math.PI / 6; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } g.closePath(); g.stroke(); }
    g.strokeStyle = `${ink}.34)`; g.lineWidth = 2.5; g.beginPath(); g.moveTo(px(SPOT[0]), 0); g.lineTo(px(SPOT[0]), H); g.stroke(); g.fillStyle = `${ink}.6)`; for (const [x] of [SPOT, FOOT]) { g.beginPath(); g.arc(px(x), H / 2, 4.5, 0, 7); g.fill(); }
    g.setTransform(1, 0, 0, H / W, 0, 0); const glow = g.createRadialGradient(W / 2, W / 2, W * 0.08, W / 2, W / 2, W * 0.56); glow.addColorStop(0, 'rgba(255,240,200,.17)'); glow.addColorStop(0.5, 'rgba(255,240,200,.05)'); glow.addColorStop(1, 'rgba(0,0,0,.3)'); g.fillStyle = glow; g.fillRect(0, 0, W, W);
  }); return s.map;
}

function buildTable({ add, copies, blocks }, L) {
  const { id, c, mat } = L, wood = id === 'dungeon' ? mat('#ffffff', { map: timber(25, 7), roughness: 0.8 }) : id === 'fab' ? mat('#ffffff', { map: brushed(68, 8), metalness: 0.35, roughness: 0.4 }) : id === 'gaming' ? mat('#1f2622', { roughness: 0.5 }) : mat('#6b3a1c', { roughness: 0.45 });
  const under = id === 'default' ? mat('#5a311a', { roughness: 0.45 }) : L.woodDark, iron = id === 'dungeon' ? mat('#3d3b45', { metalness: 0.6, roughness: 0.5 }) : L.metal, brass = id === 'default' ? mat('#d9a53a', { metalness: 0.55, roughness: 0.35 }) : id === 'gaming' ? L.dark : iron;
  const w = A + 0.24, h = B + 0.24, n = 0.1, bed = new THREE.Shape([[n - w, -h], [w - n, -h], [w, n - h], [w, h - n], [w - n, h], [n - w, h], [-w, h - n], [-w, n - h]].map(p => new THREE.Vector2(...p))); for (const [x, z, r] of HOLES) bed.holes.push(new THREE.Path().absarc(x, z, r, 0, Math.PI * 2, true));
  const top = new THREE.ShapeGeometry(bed, 24), uv = top.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / w / 2 + 0.5, uv.getY(i) / h / 2 + 0.5);
  const lift = id === 'dungeon' ? 0.3 : id === 'gaming' ? 0.2 : 0.06, map = clothMap(id, c, w, h), cloth = add(top, mat('#ffffff', { map, roughness: 1, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: lift }), CX, CLOTH, CZ, { rx: -Math.PI / 2, cast: false }); // the lamp isn't a real light, so the cloth glows a little instead
  const frame = add(flat(frameShape(), CLOTH + RAIL - LOW, 0.014), wood, CX, LOW, CZ);
  add(flat(CUSHIONS.map(p => new THREE.Shape(p.map(q => new THREE.Vector2(...q)))), 0.05, 0.008), mat(new THREE.Color(c.cloth).multiplyScalar(0.82), { roughness: 1, emissive: c.cloth, emissiveIntensity: lift * 0.8 }), CX, CLOTH + 0.02, CZ);
  const base = add(slab((A + EDGE) * 2 + 0.05, 0.07, (B + EDGE) * 2 + 0.05, 0, LOW, 0, 0.02), under, CX, 0, CZ); // the bottom of every pocket too
  // pockets: a black lining, and a collar round the back of each
  const lining = [], collars = []; HOLES.forEach(([x, z, r], i) => {
    const half = i < 4 ? Math.PI * 0.75 - Math.asin((DEEP - 0.04) / r) : Math.PI / 2, a = Math.atan2(-Math.sign(z), i < 4 ? Math.sign(x) : 0);
    lining.push(new THREE.CylinderGeometry(r - 0.004, r - 0.004, CLOTH - LOW, 32, 1, true).translate(x, (CLOTH - LOW) / -2, z), new THREE.CylinderGeometry(r - 0.004, r - 0.004, RAIL, 32, 1, true, Math.atan2(i < 4 ? Math.sign(x) : 0, Math.sign(z)) - half, half * 2).translate(x, RAIL / 2, z), new THREE.CircleGeometry(r, 20).rotateX(-Math.PI / 2).translate(x, -0.27, z));
    collars.push(new THREE.TorusGeometry(r + 0.008, 0.013, 6, 24, half * 2).rotateZ(a - half).rotateX(-Math.PI / 2).scale(1, 0.7, 1).translate(x, RAIL, z));
  });
  add(join(lining), mat('#08090a', { roughness: 1, side: THREE.DoubleSide }), CX, CLOTH, CZ, { cast: false }); add(join(collars), brass, CX, CLOTH, CZ, { cast: false });
  const z = B + 0.19, x = A + 0.19, sights = [...[-3, -2, -1, 1, 2, 3].flatMap(i => [[i * A / 4, z, 0], [i * A / 4, -z, 0]]), ...[-1, 0, 1].flatMap(i => [[x, i * B / 2, 1], [-x, i * B / 2, 1]])].map(([a, b, t]) => [CX + a, CLOTH + RAIL + 0.001, CZ + b, t * Math.PI / 2]);
  copies(frame.parent, id === 'fab' ? new THREE.CylinderGeometry(0.018, 0.02, 0.012, 6) : new THREE.CylinderGeometry(0.021, 0.021, 0.005, 4).scale(0.72, 1, 1.25), id === 'gaming' ? L.lit('#58a34c') : id === 'fab' ? L.dark : id === 'dungeon' ? L.trim : mat('#f4ead2', { roughness: 0.3 }), sights, false);

  // what it stands on
  const px = A - 0.12, pz = B - 0.12;
  if (id === 'default') {
    const leg = new THREE.LatheGeometry([[0, 0], [0.12, 0], [0.135, 0.03], [0.12, 0.07], [0.075, 0.1], [0.085, 0.16], [0.13, 0.32], [0.15, 0.42], [0.13, 0.47], [0.085, 0.5], [0.15, 0.55], [0.16, 0.62]].map(p => new THREE.Vector2(...p)), 28);
    copies(frame.parent, leg, wood, four(px, pz).map(p => [CX + p[0], 0, CZ + p[1]])); add(slab(3.5, 0.13, 1.7, 0, 0.56, 0, 0.03), under, CX, 0, CZ);
  } else if (id === 'dungeon') { // a trestle of old beams, bound with iron
    add(join([...four(px, pz).map(p => slab(0.27, LOW, 0.27, p[0], LOW / 2, p[1], 0.03)), ...[-px, px].map(q => slab(0.16, 0.16, pz * 2, q, 0.2, 0)), slab(px * 2, 0.16, 0.16, 0, 0.2, 0)]), wood, CX, 0, CZ);
    const band = (at, wide, d) => slab(at === 'x' ? 0.09 : 0.02, wide, at === 'x' ? 0.02 : 0.09).translate(...d); add(join([...four(px, pz).flatMap(p => [0.09, 0.5].map(y => slab(0.295, 0.06, 0.295, p[0], y, p[1]))), ...[-1.5, -0.62, 0.62, 1.5].flatMap(q => [1, -1].map(s => band('x', 0.3, [q, 0.83, s * (B + EDGE + 0.006)]))), ...[-0.6, 0.6].flatMap(q => [1, -1].map(s => band('z', 0.3, [s * (A + EDGE + 0.006), 0.83, q])))]), iron, CX, 0, CZ);
    copies(frame.parent, new THREE.TorusGeometry(0.075, 0.018, 8, 20).translate(0, -0.075, 0.03), iron, [1, -1].flatMap(s => [-1.5, 1.5].map(q => [CX + q, 0.85, CZ + s * (B + EDGE + 0.01), s > 0 ? 0 : Math.PI])));
  } else if (id === 'fab') { // welded box section on bolted feet, with a warning stripe all the way round
    const paint = L.trim; add(join([...four(px, pz).map(p => slab(0.15, LOW, 0.15, p[0], LOW / 2, p[1])), ...[-pz, pz].map(q => slab(px * 2, 0.1, 0.1, 0, 0.22, q)), ...[-px, px].map(q => slab(0.1, 0.1, pz * 2, q, 0.22, 0))]), paint, CX, 0, CZ);
    add(join(four(px, pz).map(p => slab(0.32, 0.03, 0.32, p[0], 0.015, p[1]))), L.dark, CX, 0, CZ); copies(frame.parent, new THREE.CylinderGeometry(0.022, 0.022, 0.03, 6), iron, four(px, pz).flatMap(p => four(0.12, 0.12).map(q => [CX + p[0] + q[0], 0.04, CZ + p[1] + q[1]])), false);
    const tape = sheet(256, 64); tape.paint((g, W, H) => { g.fillStyle = '#e3ad1c'; g.fillRect(0, 0, W, H); g.fillStyle = '#1b1f22'; for (let i = -1; i < 5; i++) { g.beginPath(); g.moveTo(i * 64, H); g.lineTo(i * 64 + 32, H); g.lineTo(i * 64 + 96, 0); g.lineTo(i * 64 + 64, 0); g.fill(); } }); tape.map.wrapS = THREE.RepeatWrapping;
    const strip = (l, ry, dx, dz) => { const g = new THREE.PlaneGeometry(l, 0.1), t = g.attributes.uv; for (let i = 0; i < t.count; i++) t.setX(i, t.getX(i) * Math.round(l / 0.4)); return g.rotateY(ry).translate(dx, 0.78, dz); }, sx = (A + EDGE - 0.13) * 2, sz = (B + EDGE - 0.13) * 2;
    add(join([strip(sx, 0, 0, B + EDGE + 0.004), strip(sx, Math.PI, 0, -B - EDGE - 0.004), strip(sz, Math.PI / 2, A + EDGE + 0.004, 0), strip(sz, -Math.PI / 2, -A - EDGE - 0.004, 0)]), mat('#ffffff', { map: tape.map, roughness: 0.6 }), CX, 0, CZ, { cast: false });
  } else { // two black slabs and a line of light round the side
    add(join([...[-1.25, 1.25].map(q => slab(0.34, LOW, 1.5, q, LOW / 2, 0, 0.04)), slab(2.3, 0.3, 0.2, 0, 0.42, 0)]), wood, CX, 0, CZ); add(join([-1.25, 1.25].map(q => slab(0.5, 0.04, 1.66, q, 0.02, 0))), L.dark, CX, 0, CZ);
    add(join([...[-1, 1].map(s => slab((A + EDGE - 0.13) * 2, 0.018, 0.01, 0, 0.73, s * (B + EDGE))), ...[-1, 1].map(s => slab(0.01, 0.018, (B + EDGE - 0.13) * 2, s * (A + EDGE), 0.73, 0)), ...[-1.25, 1.25].flatMap(q => [-1, 1].map(s => slab(0.012, 0.44, 0.02, q, 0.32, s * 0.752)))]), L.lit('#2b6b26'), CX, 0, CZ, { cast: false, receive: false });
  }
  add(slab(0.05, 0.05, 0.05, 0.62, CLOTH + RAIL + 0.025, -B - 0.2, 0.008), mat(id === 'gaming' ? '#58a34c' : '#3d7fc0', { roughness: 1 }), CX, 0, CZ); // chalk
  blocks.push([CX - A - EDGE, CX + A + EDGE, CZ - B - EDGE, CZ + B + EDGE]);
  return { targets: [frame, cloth, base], wood, under, iron, brass };
}

/** The lamp over the table. It goes in `overhead`, so the view from above still shows the table. */
function hangLamp({ overhead, scene, copies }, L, { iron, brass }) {
  const g = new THREE.Group(), up = 6.6 - LAMP, put = (geometry, material) => { const m = new THREE.Mesh(geometry, material); g.add(m); return m; }, rod = (x, y0, z = 0, r = 0.014) => new THREE.CylinderGeometry(r, r, up - y0, 8).translate(x, (up + y0) / 2, z), three = [-1.05, 0, 1.05]; g.position.set(CX, LAMP, CZ); overhead.add(g);
  if (L.id === 'default') {
    put(join(three.map(x => new THREE.CylinderGeometry(0.09, 0.36, 0.3, 32, 1, true).translate(x, 0.17, 0))), L.mat('#1c6a4f', { side: THREE.DoubleSide, roughness: 0.35 })); put(join(three.map(x => new THREE.SphereGeometry(0.115, 18, 12).translate(x, 0.09, 0))), L.lit('#fff3cf'));
    put(join([new THREE.CylinderGeometry(0.03, 0.03, 2.7, 14).rotateZ(Math.PI / 2).translate(0, 0.46, 0), ...[-1.36, 1.36].map(x => new THREE.SphereGeometry(0.055, 14, 10).translate(x, 0.46, 0)), ...three.flatMap(x => [new THREE.CylinderGeometry(0.095, 0.095, 0.05, 18).translate(x, 0.33, 0), new THREE.CylinderGeometry(0.02, 0.02, 0.12, 10).translate(x, 0.4, 0)]), rod(-0.8, 0.46), rod(0.8, 0.46)]), brass);
  } else if (L.id === 'dungeon') { // a cartwheel of candles on two chains
    const spots = Array.from({ length: 10 }, (_, i) => { const a = i / 10 * Math.PI * 2 + 0.3; return [Math.cos(a) * 1.15, Math.sin(a) * 0.5]; }), at = (f, m) => put(join(spots.map(([x, z]) => f().translate(x, 0, z))), m);
    put(join([new THREE.TorusGeometry(1, 0.045, 8, 48).rotateX(Math.PI / 2).scale(1.15, 1, 0.5).translate(0, 0.06, 0), slab(2.3, 0.05, 0.07, 0, 0.06, 0), ...[-0.55, 0.55].map(x => slab(0.07, 0.05, 0.9, x, 0.06, 0)), ...spots.map(([x, z]) => new THREE.CylinderGeometry(0.075, 0.045, 0.04, 12).translate(x, 0.12, z))]), iron);
    at(() => new THREE.CylinderGeometry(0.036, 0.042, 0.17, 10).translate(0, 0.21, 0), L.mat('#e9dcb8', { emissive: '#d98a3a', emissiveIntensity: 0.35 })); at(() => new THREE.SphereGeometry(0.036, 10, 10).scale(1, 2.1, 1).translate(0, 0.37, 0), L.lit('#ffb84a')); at(() => new THREE.SphereGeometry(0.019, 8, 8).scale(1, 2, 1).translate(0, 0.35, 0.02), L.lit('#fff2c4'));
    overhead.add(copies(scene, new THREE.TorusGeometry(0.06, 0.018, 6, 12).scale(0.72, 1.45, 1), iron, [-0.8, 0.8].flatMap(x => Array.from({ length: Math.floor(up / 0.14) }, (_, i) => [CX + x, LAMP + 0.15 + i * 0.14, CZ, i % 2 ? Math.PI / 2 : 0])), false));
  } else if (L.id === 'fab') { // a strip light in a yellow steel trough
    const side = [-1, 1].map(s => new THREE.BoxGeometry(2.9, 0.02, 0.3).rotateX(s * 0.6).translate(0, 0.13, s * 0.21)); put(join([...side, slab(2.9, 0.06, 0.2, 0, 0.23, 0), ...[-1, 1].map(s => slab(0.03, 0.2, 0.52, s * 1.45, 0.14, 0))]), L.trim); put(join([-0.09, 0.09].map(z => new THREE.CylinderGeometry(0.035, 0.035, 2.7, 12).rotateZ(Math.PI / 2).translate(0, 0.12, z))), L.lit('#f7fbff'));
    put(join([rod(-1.1, 0.26), rod(1.1, 0.26), ...[-1.1, 0, 1.1].flatMap(x => [0, 1].map(i => new THREE.TorusGeometry(0.25, 0.007, 6, 16, Math.PI).rotateX(0).rotateY(Math.PI / 2).rotateX(Math.PI).scale(1, 0.55, 1).translate(x + i * 0.06, 0.08, 0)))]), iron);
  } else {
    put(join([slab(2.9, 0.07, 0.07, 0, 0.08, 0.4), slab(2.9, 0.07, 0.07, 0, 0.08, -0.4), slab(0.07, 0.07, 0.8, 1.42, 0.08, 0), slab(0.07, 0.07, 0.8, -1.42, 0.08, 0), rod(-1.42, 0.1, 0.4, 0.008), rod(1.42, 0.1, 0.4, 0.008), rod(-1.42, 0.1, -0.4, 0.008), rod(1.42, 0.1, -0.4, 0.008)]), L.dark);
    put(join([-1, 1].map(s => slab(2.76, 0.012, 0.045, 0, 0.042, s * 0.4))), L.lit('#dcebd8')); put(join([-1, 1].map(s => slab(2.8, 0.016, 0.006, 0, 0.08, s * 0.438))), L.lit('#58a34c'));
  }
}

/** A cue standing on its butt end, with its tip at the origin. The colours are in the shape, so all the cues are one drawing. */
function cueShape(c, id) {
  const part = (len, r0, r1, from, color) => { const g = new THREE.CylinderGeometry(r0, r1, len, 12).translate(0, -from - len / 2, 0), k = new THREE.Color(color), n = g.attributes.position.count; g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(Array.from({ length: n }, () => [k.r, k.g, k.b]).flat()), 3)); return g; };
  const butt = { default: '#3a1d10', dungeon: '#241207', fab: '#2566a8', gaming: '#141916' }[id], shaft = { default: '#e6c48d', dungeon: '#8f6a3e', fab: '#d5dadd', gaming: '#4a564e' }[id];
  return THREE.mergeGeometries([part(0.016, 0.01, 0.0105, 0, '#4a7fae'), part(0.03, 0.0108, 0.011, 0.016, '#f4f0e4'), part(0.98, 0.011, 0.0165, 0.046, shaft), part(0.03, 0.0172, 0.0172, 1.026, c.trim), part(0.62, 0.0168, 0.0215, 1.056, butt), part(0.022, 0.022, 0.022, 1.676, c.trim), part(0.05, 0.0215, 0.022, 1.698, butt)]);
}

/** A stand for the spare cues, on the far side of the table, with the triangle hung on it. */
function buildRack({ add, copies, scene, blocks }, { wood, under }, L, shape, paint) {
  const x = 33.5, z = 3.75, w = 1.3, posts = [-1, 1].map(s => slab(0.09, 1.5, 0.12, 0, 0.75, s * w / 2, 0.02)); blocks.push([x - 0.3, x + 0.3, z - w / 2 - 0.12, z + w / 2 + 0.12]);
  add(join([...posts, slab(0.5, 0.1, w + 0.24, 0, 0.05, 0, 0.02), slab(0.12, 0.09, w + 0.2, 0, 1.5, 0, 0.02)]), wood, x, 0, z); add(join([slab(0.05, 0.5, w - 0.06, 0.03, 0.42, 0), slab(0.1, 0.05, w - 0.06, -0.06, 1.06, 0)]), under, x, 0, z);
  copies(scene, shape, paint, [-2, -1, 0, 2].map(i => [x - 0.1, 1.85, z + i * 0.22])); add(new THREE.TorusGeometry(0.27, 0.02, 6, 3).rotateZ(Math.PI / 2).rotateY(Math.PI / 2), L.id === 'default' ? wood : L.trim, x - 0.075, 1.27, z + 0.3).scale.set(1, 0.95, 1);
}

// ---------------------------------------------------------------- the balls

const PAINT = ['#f8f4e8', '#f0b41c', '#1d4fa8', '#d02c25', '#5a2b87', '#ee7419', '#17734a', '#7b1f29', '#15171a'];
/** All sixteen balls on one picture, four across. Each has its number twice, on opposite sides, with a margin so that neighbours never show. */
function ballMap() {
  const s = sheet(2048, 1024); s.paint(c => {
    c.textAlign = 'center'; c.textBaseline = 'middle';
    for (let n = 0; n < 16; n++) {
      const x = n % 4 * 512, y = Math.floor(n / 4) * 256, color = PAINT[n > 8 ? n - 8 : n]; c.fillStyle = n > 8 ? PAINT[0] : color; c.fillRect(x, y, 512, 256); if (n > 8) { c.fillStyle = color; c.fillRect(x, y + 64, 512, 128); }
      for (const at of [144, 368]) { c.beginPath(); c.arc(x + at, y + 128, n ? 37 : 11, 0, 7); c.fillStyle = n ? '#fdfbf4' : '#d02c25'; c.fill(); if (n) { c.fillStyle = '#15171a'; c.font = `700 ${n > 9 ? 44 : 52}px ${FONT.text}`; c.fillText(n, x + at, y + 131); if (n === 6 || n === 9) c.fillRect(x + at - 14, y + 154, 28, 4); } }
    }
  }); return s.map;
}

/** One drawing for all the balls, and one for the soft shadows under them. */
function drawBalls(scene, id) {
  const g = new THREE.SphereGeometry(R, 28, 20), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, (32 + 448 * uv.getX(i)) / 2048, (16 + 224 * uv.getY(i)) / 1024); g.rotateX(-Math.PI / 2);
  g.setAttribute('cell', new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: 16 }, (_, n) => [n % 4 / 4, 0.75 - Math.floor(n / 4) / 4]).flat()), 2));
  const m = new THREE.MeshStandardMaterial({ map: ballMap(), roughness: 0.18 }), lift = id === 'dungeon' ? '0.42' : id === 'gaming' ? '0.22' : '0.1';
  m.onBeforeCompile = s => { s.vertexShader = `attribute vec2 cell;\n${s.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv += cell;')}`; s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `totalEmissiveRadiance += diffuseColor.rgb * ${lift};`); }; m.customProgramCacheKey = () => `pool${lift}`; // each ball looks at its own part of the picture
  const dot = sheet(64, 64, { transparent: true }); dot.paint(c => { const q = c.createRadialGradient(32, 32, 4, 32, 32, 31); q.addColorStop(0, 'rgba(0,0,0,.62)'); q.addColorStop(0.45, 'rgba(0,0,0,.4)'); q.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = q; c.fillRect(0, 0, 64, 64); }); dot.material.depthWrite = false;
  const balls = new THREE.InstancedMesh(g, m, 16), shade = new THREE.InstancedMesh(new THREE.PlaneGeometry(R * 3.1, R * 3.1).rotateX(-Math.PI / 2), dot.material, 16); balls.castShadow = true;
  for (const o of [balls, shade]) { o.position.set(CX, CLOTH, CZ); o.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2.3); scene.add(o); } return { balls, shade };
}

// ---------------------------------------------------------------- the game

const BACK = 2.15, AHEAD = 0.45, LEVEL = -0.36; // how far behind the cue ball you stand, how far past it you look, and how far down
const count = n => `${n} ${n === 1 ? 'shot' : 'shots'}`, name = list => (list.length > 3 ? `${list.length} balls` : list.map(n => `the ${n}`).join(', ').replace(/, ([^,]*)$/, ' and $1'));

export default {
  id: 'pool', name: 'Pool', keys: [['Hold click or Space', 'draw the cue back'], ['Let go', 'strike'], ['Arrows', 'fine aim'], ['R', 'rack up again']],
  build(kit) {
    const { scene, look: L } = kit, parts = buildTable(kit, L), table = makeTable(), { balls } = table, cueBall = balls[0], drawn = drawBalls(scene, L.id), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1), UP = new THREE.Vector3(0, 1, 0), NONE = M.clone().makeScale(0, 0, 0);
    const face = balls.map(() => new THREE.Quaternion()), shape = cueShape(L.c, L.id), paint = L.mat('#ffffff', { vertexColors: true, roughness: 0.35 }), cue = kit.add(shape, paint, 0, 0, 0); hangLamp(kit, L, parts); buildRack(kit, parts, L, shape, paint);
    // the aiming lines. They are see-through and lie just above the cloth
    const faint = opacity => new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity, depthWrite: false, toneMapped: false }), helps = new THREE.Group(), strip = (w, m) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, 1).rotateX(-Math.PI / 2).translate(0, 0, -0.5), m); helps.add(o); return o; }, soft = faint(0.42);
    const path = strip(0.011, soft), onward = strip(0.013, faint(0.75)), ghost = new THREE.Mesh(new THREE.RingGeometry(R - 0.009, R, 40).rotateX(-Math.PI / 2), soft), veil = new THREE.Mesh(new THREE.SphereGeometry(R * 0.99, 20, 14), faint(0.16)); helps.add(ghost, veil); helps.position.set(CX, CLOTH, CZ); helps.visible = false; scene.add(helps);

    let state = 'rest', shots = 0, extra = 0, down = [], held = 0, power = null, pull = 0, clock = 0, left = 0, turning = 0, calm = false; // state: rest, aim, draw, strike, roll, over
    let yaw = 0, pitch = LEVEL, was = null, me = null, away = 0, side = 0, tilt = 0.07, pressed = 0; const at = { x: 0, z: 0 }; // where you are standing. `away` runs from 0, behind the cue ball, to 1, watching from the side
    const remaining = () => balls.filter(b => b.n && b.on).length, dirX = () => -Math.sin(yaw), dirZ = () => -Math.cos(yaw);

    /** Copies where the balls are to the picture of them. */
    const show = () => {
      for (const b of balls) { const seen = b.on || b.hole; drawn.balls.setMatrixAt(b.n, seen ? M.compose(V.set(b.x, R + b.y, b.z), face[b.n], S) : NONE); drawn.shade.setMatrixAt(b.n, b.on ? M.makeTranslation(b.x, 0.003, b.z) : NONE); }
      drawn.balls.instanceMatrix.needsUpdate = drawn.shade.instanceMatrix.needsUpdate = true;
    };
    const spin = dt => { for (const b of balls) { const s = Math.hypot(b.wx, b.wz); if (s) face[b.n].premultiply(Q.setFromAxisAngle(V.set(b.wz / s, 0, -b.wx / s), s * dt / R)); } };
    /** Faces the nearest ball you may go for, so there is less turning to do. */
    const faceOne = () => { const on = balls.filter(b => b.n && b.on && (b.n !== 8 || remaining() === 1)), d = b => Math.hypot(b.x - cueBall.x, b.z - cueBall.z), b = on.sort((p, q) => d(p) - d(q))[0]; if (b) yaw += turn(Math.atan2(cueBall.x - b.x, cueBall.z - b.z) - yaw); };
    const layCue = () => { cue.position.set(CX - 0.9, CLOTH + RAIL + 0.022, CZ + B + 0.18); cue.quaternion.setFromUnitVectors(UP, V.set(-1, 0, 0)); cue.visible = true; }; // along the rail, until someone wants it
    const setUp = () => { table.rack(); for (const q of face) q.setFromEuler(new THREE.Euler(Math.random() - 0.3, Math.random() * 6.3, Math.random() * 0.8 - 0.4)); shots = extra = pull = away = 0; power = null; down = []; at.x = cueBall.x; at.z = cueBall.z; pitch = LEVEL; faceOne(); show(); };
    /** Where you stand to aim. */
    const behind = v => { const flatly = Math.cos(pitch) * BACK - AHEAD; return v.set(CX + at.x - dirX() * flatly, CLOTH + 0.13 - Math.sin(pitch) * BACK, CZ + at.z - dirZ() * flatly); };

    /** Lines up the cue and the faint lines with where you're looking. */
    const lineUp = () => {
      const dx = dirX(), dz = dirZ(), { x, z } = cueBall, hit = table.reach(x, z, dx, dz), gx = x + dx * hit.far, gz = z + dz * hit.far; helps.visible = state !== 'strike'; let need = 0.07;
      path.position.set(x + dx * R, 0.006, z + dz * R); path.rotation.y = yaw; path.scale.z = Math.max(0.001, hit.far - R * 2); ghost.position.set(gx, 0.007, gz); veil.position.set(gx, R, gz); ghost.visible = veil.visible = !hit.hole; onward.visible = !hit.hole;
      if (hit.ball) { const ox = (hit.ball.x - gx) / R / 2, oz = (hit.ball.z - gz) / R / 2, full = ox * dx + oz * dz; onward.position.set(hit.ball.x + ox * R, 0.007, hit.ball.z + oz * R); onward.rotation.y = Math.atan2(-ox, -oz); onward.scale.z = 0.12 + full * 0.5; }
      else if (!hit.hole) { const n = dx * hit.nx + dz * hit.nz; onward.position.set(gx, 0.007, gz); onward.rotation.y = Math.atan2(-(dx - 2 * n * hit.nx), -(dz - 2 * n * hit.nz)); onward.scale.z = 0.22; }
      for (const b of balls) if (b.n && b.on) { const back = (x - b.x) * dx + (z - b.z) * dz; if (back > 0 && back < 1.9 && Math.abs((x - b.x) * dz - (z - b.z) * dx) < R + 0.03) need = Math.max(need, Math.atan(0.06 / Math.max(back - R * 0.4, 0.05))); } // lifts over a ball that's in the way
      tilt += (need - tilt) * 0.2; const c = Math.cos(tilt), s = Math.sin(tilt), gap = R + 0.012 + pull; cue.visible = true; cue.quaternion.setFromUnitVectors(UP, V.set(dx * c, -s, dz * c)); cue.position.set(CX + x - dx * c * gap, CLOTH + R + 0.03 + s * gap, CZ + z - dz * c * gap);
    };

    table.potted = b => { down.push(b.n); if (!b.n) say('The cue ball went in. It comes back, and costs one extra shot.', 4); else if (b.n === 8 && balls.some(o => o.on && o.n)) say('The 8 has to go last. It comes back, and costs one extra shot.', 4); else if (!down.includes(0)) say(`Potted ${name(down.filter(n => n && (n !== 8 || !remaining())))}.`); };
    /** Everything has stopped, so see what happened. */
    const settle = () => {
      const others = balls.some(b => b.n && b.n !== 8 && b.on), early = down.includes(8) && others, scratch = down.includes(0); if (early) { extra++; table.respot(balls[8], FOOT); } if (scratch) { extra++; table.respot(cueBall, SPOT); }
      const total = shots + extra, potted = down.filter(n => n && !(n === 8 && early)), n = remaining(); down = []; show();
      if (!n) { state = 'over'; const top = best('pool'), record = top === null || total < top; if (record) keep('pool', total); say(`${record && top !== null ? 'A new best! ' : ''}You cleared the table in ${count(total)}. Click or press Space to play again.`, 600); return; }
      if (n === 1 && potted.length && !scratch) say(`Potted ${name(potted)}. Just the 8 left.`, 4); else if (!potted.length && !scratch && !early) say(shots === 1 && pressed > 0.5 ? 'A good spread. Now pick one off.' : 'Nothing in that time.'); state = 'aim'; faceOne();
    };
    const strike = () => { const v = 0.35 + 8.2 * pressed ** 1.6; cueBall.vx = dirX() * v; cueBall.vz = dirZ() * v; shots++; down = []; left = clock = 0; state = 'roll'; helps.visible = false; side = Math.cos(yaw) < 0 ? -1 : 1; };

    setUp(); layCue();
    return { table, targets: parts.targets,
      get stand() { const p = behind(new THREE.Vector3()); return { x: p.x, y: p.y, z: p.z, yaw, pitch }; },
      get state() { return state; }, get power() { return power; },
      start() { setUp(); state = 'aim'; was = null; me = null; lineUp(); say('Clear the table, with the 8 last. Break when you’re ready.', 5); },
      stop() { // puts you back on your feet beside the table, not in it
        state = 'rest'; helps.visible = false; setUp(); layCue(); say('', 0); if (!me) return;
        const hx = A + EDGE + 0.4, hz = B + EDGE + 0.4, dx = me.pos.x - CX, dz = me.pos.z - CZ; if (Math.abs(dx) < hx && Math.abs(dz) < hz) { if (hx - Math.abs(dx) < hz - Math.abs(dz)) me.pos.x = CX + (dx < 0 ? -hx : hx); else me.pos.z = CZ + (dz < 0 ? -hz : hz); } me.pos.y = EYE; me.feet = 0; me = null;
      },
      again() { setUp(); state = 'aim'; say('Racked up again. Break when you’re ready.'); },
      press() { if (state === 'over') { this.again(); return; } if (state === 'aim') { state = 'draw'; held = 0; power = 0; } },
      release() { if (state !== 'draw') return; pressed = power; power = null; if (pressed < 0.03) { state = 'aim'; pull = 0; say('Hold for longer to draw the cue back.'); return; } state = 'strike'; clock = 0; },
      cancel() { if (state === 'draw') { state = 'aim'; power = null; pull = 0; } },
      score: () => [['Balls left', String(remaining())], ['Shots', String(shots + extra)]], bestText: count,

      /** Swings you round the cue ball while you aim, and stands you back to watch the shot. */
      pose(walk, dt) {
        if (was === null) { me = walk; yaw = walk.yaw; was = { yaw, pitch }; }
        const dy = walk.yaw - was.yaw, dp = walk.pitch - was.pitch, K = walk.keys, keys = ['ArrowLeft', 'ArrowRight', 'KeyQ', 'KeyE'].some(k => K.has(k)); turning = keys ? turning + dt : 0;
        if ((state === 'aim' || state === 'draw') && away < 0.5) { if (state === 'aim') yaw += dy * (keys ? Math.min(3.5, 0.12 + turning * turning * 2) : clamp(Math.abs(dy) / dt / 2.5, 0.28, 1)); pitch += dp; } // slow and short movements turn you less, so you can line up a long pot. Drawing the cue back keeps your line
        pitch = clamp(pitch, -1.15, -0.17 - Math.max(0, tilt - 0.07));
        const k = 1 - Math.exp(-7 * dt); if (state !== 'roll') { at.x += (cueBall.x - at.x) * k; at.z += (cueBall.z - at.z) * k; }
        away = clamp(away + (state === 'roll' && clock > 0.12 || state === 'over' ? dt / 0.8 : -dt / 0.7), 0, 1); if (calm) away = state === 'roll' || state === 'over' ? 1 : 0; const s = away * away * (3 - 2 * away), far = Math.max(1, 1.35 / (innerWidth / innerHeight));
        behind(walk.pos).lerp(V.set(CX, 2.98, CZ + side * 2.3 * far), s); walk.yaw = yaw + turn((side < 0 ? Math.PI : 0) - yaw) * s; walk.pitch = pitch + (-Math.atan(0.9 / far) - pitch) * s; was.yaw = walk.yaw; was.pitch = walk.pitch;
      },

      frame(dt, still) {
        if (state === 'rest') return; calm = still; clock += dt;
        if (state === 'draw') { held += dt; power = Math.min(1, 1.1 * (1 - Math.abs(held / 1.5 % 2 - 1))); pull = 0.03 + power * 0.42; } // up to full, and back down if you keep holding
        if (state === 'strike') { pull -= dt * (2 + pressed * 9); if (pull <= 0) { pull = 0; lineUp(); strike(); } }
        if (state === 'aim' || state === 'draw' || state === 'strike') lineUp();
        if (state !== 'roll') return; if (clock > 0.4) cue.visible = false;
        spin(dt); let busy = true; for (left += dt; left >= STEP && busy; left -= STEP) busy = table.step(); if (table.fall(dt)) busy = true; show(); if (!busy) { left = 0; settle(); }
      } };
  },
};
