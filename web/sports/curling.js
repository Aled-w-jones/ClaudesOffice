// Curling: one long sheet of ice, eight stones and an opponent who is good but not that good. You throw from the near end, towards the rings.
import * as THREE from '../vendor/three.min.js';
import { FONT } from '../draw.js';
import { PITCH } from '../room.js';
import { sheet } from '../world.js';
import { aim, best, keep, say } from './kit.js';

const [X0, X1, Z0, Z1] = PITCH.curling, CX = (X0 + X1) / 2, KERB = 0.12, HALF = (X1 - X0) / 2 - KERB, TOP = 0.05; // HALF is from the middle to the kerb, TOP is how high the ice lies
const TEE = -1, RING = 1.35, BACK = TEE - RING, HOG = 3.7, START = 12.9, R = 0.24, EACH = 4; // a stone has to clear the hog line to stay
const DRAG = 0.66, SWEPT = 0.84, BEND = 0.13, STRAIGHTER = 0.35, BOUNCE = 0.9; // how fast stones slow and curl, what sweeping leaves of each, and what a knock keeps
const FILL = 2.2, FAST = 4, SPREAD = [0.33, 1.05]; // seconds to full power, how much a hurried stone is sped up, and how far off the office tends to be: sideways, and in weight
const { clamp, smoothstep } = THREE.MathUtils, YOU = 0, OFFICE = 1, count = ['none', 'one', 'two', 'three', 'four'];
const dice = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// ---------------------------------------------------------------- the stones, as numbers

/** Moves every stone a moment on. `sweep` helps whichever one is `live`. Gives back the last knock, as [stone, stone, how hard]. */
export function slide(stones, dt, sweep) {
  let knock = null; const on = stones.filter(s => s.on);
  for (const s of on) {
    const v = Math.hypot(s.vx, s.vz); if (!v) continue; const swept = sweep && s.live, slow = DRAG * (swept ? SWEPT : 1) * dt; if (v <= slow) { s.vx = s.vz = 0; continue; }
    const k = 1 - slow / v, vx = s.vx * k, vz = s.vz * k, bend = s.turn * BEND * (swept ? STRAIGHTER : 1) * Math.max(0, 1 - v / 5) * Math.min(1, v / 0.4) * dt / v; // the slower it goes, the more it curls
    s.vx = vx - vz * bend; s.vz = vz + vx * bend; s.x += s.vx * dt; s.z += s.vz * dt;
  }
  for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) {
    const a = on[i], b = on[j], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz); if (d >= 2 * R || !d) continue;
    const nx = dx / d, nz = dz / d, gap = (2 * R - d) / 2, u = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz; a.x -= nx * gap; a.z -= nz * gap; b.x += nx * gap; b.z += nz * gap; if (u <= 0) continue;
    const push = u * (1 + BOUNCE) / 2; a.vx -= nx * push; a.vz -= nz * push; b.vx += nx * push; b.vz += nz * push; a.turn *= 0.5; b.turn *= 0.5; knock = [a, b, u];
  }
  for (const s of on) { const out = Math.abs(s.x - CX) > HALF - R ? 'side' : s.z < BACK - R ? 'back' : null; if (out) { s.on = false; s.out = out; } }
  return knock;
}
const moving = stones => stones.some(s => s.on && (s.vx || s.vz));
/** A stone that didn't get far enough comes off. */
const tidy = stones => { for (const s of stones) if (s.on && s.z > HOG - R) { s.on = false; s.out = 'short'; } };

/** Who is winning: only the side with the closest stone scores, one for each that beats the other side's best. A stone counts if any of it is over the rings. */
export function tally(stones) {
  const far = s => Math.hypot(s.x - CX, s.z - TEE), near = stones.filter(s => s.on && far(s) < RING + R).sort((a, b) => far(a) - far(b)); if (!near.length) return { side: null, n: 0, top: null };
  const n = near.findIndex(s => s.side !== near[0].side); return { side: near[0].side, n: n < 0 ? near.length : n, top: near[0] };
}

/** Sends a stone towards `at` on the tee line, hard enough to go `far` metres. */
export function send(s, at, far, turn) { const a = Math.atan2(at - s.x, s.z - TEE), v = Math.sqrt(2 * DRAG * far); return Object.assign(s, { vx: Math.sin(a) * v, vz: -Math.cos(a) * v, turn, on: true, live: true }); }
export const reach = power => 6.5 + 13.5 * power;

// ---------------------------------------------------------------- the office's head for the game

const fresh = side => ({ side, x: CX, z: START, vx: 0, vz: 0, turn: 0, on: false });
/** Plays a shot out in its head. `until` stops early, as the stone reaches that far down the ice. */
function imagine(others, [at, far, turn], until = -99) { const s = send(fresh(OFFICE), at, far, turn), all = [...others.map(o => ({ ...o, live: false })), s]; for (let i = 0; i < 2400 && moving(all) && s.z > until; i++) slide(all, 1 / 120); tidy(all); return { s, all }; }
const wobble = () => (Math.random() + Math.random() + Math.random() - 1.5) * 2; // mostly small, now and then not

/** Picks between coming to rest on the button, either way round, and knocking out your best stone. Whatever it picks, its arm is only human. */
export function think(stones, spread = SPREAD) {
  const others = stones.filter(s => s.on), { side, top } = tally(others), shots = [];
  for (const turn of [-1, 1]) {
    const draw = [CX, START - TEE, turn]; for (let i = 0; i < 4; i++) { const { s } = imagine([], draw); draw[0] -= s.x - CX; draw[1] += s.z - TEE; } shots.push(draw);
    if (side === YOU) { const hit = [top.x, START - top.z + 3.6, turn]; for (let i = 0; i < 3; i++) hit[0] -= imagine([], hit, top.z + 2 * R).s.x - top.x; shots.push(hit); }
  }
  const shaky = ([at, far, turn]) => [at + wobble() * spread[0], far + wobble() * spread[1], turn];
  const worth = shot => { let sum = 0; for (let i = 0; i < 4; i++) { const t = tally(imagine(others, shaky(shot)).all); sum += t.side === OFFICE ? t.n : -t.n; } return sum; };
  return shaky(shots.map(shot => [worth(shot), shot]).sort((a, b) => b[0] - a[0])[0][1]);
}

// ---------------------------------------------------------------- how it looks

/** Each theme's sheet: the ice, its lines and rings, the kerb, and what the two sides' stones are called and coloured. */
const LOOKS = {
  default: { ice: ['#def1fa', '#b4d9ea'], fleck: '255,255,255', dim: '120,165,190', line: '#2c4a58', hog: '#c8372d', rings: ['#2f7fb8', '#f6fbfc', '#d9584a', '#f6fbfc'], kerb: '#f3f1ea', rail: '#2f7fb8', sides: [['red', '#cf3327'], ['yellow', '#f0b01f']], mark: '#c8372d', stick: '#e9c98f', bristle: '#22363c' },
  dungeon: { ice: ['#8fa9b8', '#54697c'], fleck: '215,235,245', dim: '30,40,62', line: '#1f2738', hog: '#6d2018', rings: ['#33465f', '#9db4c0', '#7d3126', '#c3d3d9'], kerb: '#67626f', rail: '#8d8898', sides: [['ember', '#e06a1f'], ['bone', '#efe3c4']], mark: '#d9581a', stick: '#6b4424', bristle: '#a8803f' },
  fab: { ice: ['#c3ccd1', '#98a4ab'], fleck: '255,255,255', dim: '40,52,60', line: '#23282c', hog: '#b92f22', rings: ['#2a3035', '#b9c3c8', '#f0b41e', '#dfe6ea'], kerb: '#343b41', rail: '#f0b41e', sides: [['red', '#c23325'], ['blue', '#2b7fd0']], mark: '#b92f22', stick: '#f0b41e', bristle: '#23282c' },
  gaming: { ice: ['#18211c', '#0b100d'], fleck: '190,225,195', dim: '0,0,0', line: '#3c5a40', hog: '#58a34c', rings: ['#20401f', '#101612', '#2f6a2a', '#86c17b'], kerb: '#171c19', rail: '#2b6b26', sides: [['green', '#7fc270'], ['ivory', '#f0e9d6']], mark: '#86c17b', stick: '#2a332d', bristle: '#58a34c' },
};

/** Plain shapes in their own colours, joined up so they cost one draw. */
const tint = (g, color) => { const f = g.index ? g.toNonIndexed() : g, c = new THREE.Color(color), n = f.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); f.setAttribute('color', new THREE.BufferAttribute(a, 3)); return f; };
const joined = list => THREE.mergeGeometries(list.map(g => (g.index ? g.toNonIndexed() : g)));
const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z), tube = (r0, r1, h, y, n = 32) => new THREE.CylinderGeometry(r0, r1, h, n).translate(0, y, 0);

/** The ice, seen from straight above with the rings at the top. In the fab shop it's brushed steel, with the marks running down it. */
function paintIce(id, L) {
  const S = 160, s = sheet(Math.round(HALF * 2 * S), Math.round((Z1 - Z0 - 2 * KERB) * S)), rnd = dice(17), py = z => (z - Z0 - KERB) * S;
  s.paint((c, W, H) => {
    const mid = W / 2, g = c.createLinearGradient(0, 0, W, 0); for (const [at, i] of [[0, 1], [0.22, 0], [0.78, 0], [1, 1]]) g.addColorStop(at, L.ice[i]); c.fillStyle = g; c.fillRect(0, 0, W, H);
    L.rings.forEach((color, i) => { c.fillStyle = color; c.beginPath(); c.arc(mid, py(TEE), [RING, 0.92, 0.5, 0.17][i] * S, 0, 7); c.fill(); if (id === 'gaming') { c.strokeStyle = '#58a34c'; c.lineWidth = 4; c.stroke(); } });
    const rule = (z, thick, color = L.line) => { c.fillStyle = color; c.fillRect(0, py(z) - thick / 2, W, thick); }; rule(TEE, 5); rule(BACK, 5); rule(HOG, 17, L.hog); rule(START - 3.2, 17, L.hog); rule(START + 1.6, 4); c.fillStyle = L.line; c.fillRect(mid - 2.5, py(BACK - 0.7), 5, py(START + 2.4) - py(BACK - 0.7));
    if (id === 'fab') for (let i = 0; i < 2600; i++) { c.fillStyle = `rgba(${rnd() > 0.5 ? L.fleck : L.dim},${rnd() * 0.12})`; c.fillRect(rnd() * W, rnd() * H - 200, 1 + rnd() * 1.5, 100 + rnd() * 500); }
    else for (let i = 0; i < 26000; i++) { c.fillStyle = `rgba(${i % 3 ? L.fleck : L.dim},${0.06 + rnd() * 0.2})`; const r = 0.8 + rnd() * 1.7; c.fillRect(rnd() * W, rnd() * H, r, r); } // the pebble
    for (let i = 0; i < 46; i++) { c.strokeStyle = `rgba(${i % 2 ? L.fleck : L.dim},${0.05 + rnd() * 0.1})`; c.lineWidth = 1 + rnd() * 5; const x = rnd() * W, y = rnd() * H; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + rnd() * 60 - 30, y + 400, x + rnd() * 160 - 80, y + 700 + rnd() * 700); c.stroke(); } // where stones have been
    if (id === 'dungeon') for (let i = 0; i < 16; i++) { let x = rnd() * W, y = rnd() * H; c.strokeStyle = 'rgba(225,240,248,.4)'; c.lineWidth = 2; c.beginPath(); c.moveTo(x, y); for (let k = 0; k < 7; k++) c.lineTo(x += rnd() * 90 - 45, y += 12 + rnd() * 46); c.stroke(); } // cracks
  });
  return s.map;
}

/** A stone in three parts: the body, whatever is in its side's colour, and the ironwork. */
function stoneShapes(id) {
  const pts = [[0, 0], [0.14, 0], [0.2, 0.018], [0.236, 0.06], [0.24, 0.1], [0.236, 0.14], [0.2, 0.18], [0.14, 0.196], [0, 0.198]].map(p => new THREE.Vector2(...p)), hoop = (r, thick, y) => new THREE.TorusGeometry(r, thick, 8, 40).rotateX(Math.PI / 2).translate(0, y, 0);
  const swan = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, 0.19, 0.08], [0, 0.262, 0.085], [0, 0.296, 0.04], [0, 0.3, -0.05], [0, 0.29, -0.15]].map(p => new THREE.Vector3(...p))), 20, 0.024, 10), knob = new THREE.SphereGeometry(0.029, 12, 10).translate(0, 0.29, -0.15);
  if (id === 'fab') return [joined([tube(0.24, 0.24, 0.12, 0.09, 48), tube(0.205, 0.24, 0.035, 0.1675, 48), tube(0.24, 0.205, 0.03, 0.015, 48)]), joined([tube(0.135, 0.135, 0.016, 0.193), box(0.05, 0.04, 0.27, 0, 0.27, -0.01), hoop(0.24, 0.007, 0.09)]), joined([tube(0.02, 0.02, 0.09, 0.225, 6).translate(0, 0, 0.09), tube(0.02, 0.02, 0.09, 0.225, 6).translate(0, 0, -0.11), tube(0.03, 0.03, 0.02, 0.298, 6).translate(0, 0, 0.09), tube(0.03, 0.03, 0.02, 0.298, 6).translate(0, 0, -0.11)])];
  if (id === 'dungeon') { const rnd = dice(9), body = tube(0.21, 0.225, 0.2, 0.1, 11), p = body.attributes.position, off = new Map(); for (let i = 0; i < p.count; i++) { const key = `${p.getX(i).toFixed(2)},${p.getZ(i).toFixed(2)}`, k = off.get(key) || off.set(key, 0.93 + rnd() * 0.12).get(key); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } body.computeVertexNormals();
    return [body, joined([tube(0.165, 0.175, 0.02, 0.205, 11), hoop(0.03, 0.021, 0).rotateX(Math.PI / 2).translate(0, 0.335, 0)]), joined([new THREE.TorusGeometry(0.115, 0.02, 8, 16, Math.PI).rotateY(Math.PI / 2).translate(0, 0.215, 0), tube(0.032, 0.036, 0.03, 0.22, 6).translate(0, 0, 0.115), tube(0.032, 0.036, 0.03, 0.22, 6).translate(0, 0, -0.115), hoop(0.222, 0.014, 0.06)])]; }
  return [new THREE.LatheGeometry(pts, 48), joined([tube(0.125, 0.135, 0.018, 0.2), swan, knob]), id === 'gaming' ? hoop(0.24, 0.009, 0.1) : hoop(0.2395, 0.004, 0.1)];
}

/** A broom, standing on its brush. In the dungeon it's a bundle of twigs. */
function broomShape(id, L) {
  const stick = tint(tube(0.021, 0.021, 1.45, 0.84, 10), L.stick); if (id === 'dungeon') return joined([stick, tint(tube(0.05, 0.15, 0.36, 0.18, 9), L.bristle), tint(tube(0.066, 0.076, 0.05, 0.31, 9), '#2b2a33')]);
  return joined([stick, tint(box(0.44, 0.06, 0.15, 0, 0.09, 0), L.mark), tint(box(0.42, 0.06, 0.13, 0, 0.03, 0), L.bristle), tint(tube(0.026, 0.026, 0.24, 1.5, 10), L.mark)]);
}

export default {
  id: 'curling', name: 'Curling', keys: [['Hold click or Space', 'set the weight, let go to slide'], ['Hold again', 'sweep'], ['Q E', 'curl left or right']],
  build({ scene, add, copies, blocks, look }) {
    const { id, c, mat } = look, L = LOOKS[id], den = id === 'gaming', dungeon = id === 'dungeon', fab = id === 'fab', coloured = mat('#ffffff', { vertexColors: true, roughness: 0.55, metalness: fab ? 0.25 : 0 });

    // ---- the sheet, its kerb and the bits lying about
    const iceMap = paintIce(id, L), ice = add(new THREE.PlaneGeometry(HALF * 2, Z1 - Z0 - 2 * KERB), mat('#ffffff', { map: iceMap, roughness: den || dungeon ? 0.42 : 0.28, metalness: fab ? 0.35 : 0, ...(den || dungeon ? { emissive: '#ffffff', emissiveMap: iceMap, emissiveIntensity: den ? 0.5 : 0.16 } : {}) }), CX, TOP, (Z0 + Z1) / 2, { rx: -Math.PI / 2, cast: false });
    const long = Z1 - Z0, mid = (Z0 + Z1) / 2, rnd = dice(31), trim = [], high = 0.14;
    if (dungeon) for (const [x, z, w, d, n] of [[X0 + KERB / 2, 0, KERB, long, 22], [X1 - KERB / 2, 0, KERB, long, 22], [0, Z0 + KERB / 2, X1 - X0, KERB, 4], [0, Z1 - KERB / 2, X1 - X0, KERB, 4]]) for (let i = 0; i < n; i++) { // rough blocks, with frost along the top of some
      const h = 0.12 + rnd() * 0.05, along = (i + 0.5) / n, bw = x ? w : w / n - 0.02, bd = x ? d / n - 0.02 : d, bx = x || X0 + along * w, bz = x ? Z0 + along * d : z; trim.push(tint(box(bw, h, bd, bx, h / 2, bz), new THREE.Color(L.kerb).multiplyScalar(0.75 + rnd() * 0.5))); for (let j = 0; j < 3; j++) if (rnd() > 0.4) trim.push(tint(new THREE.IcosahedronGeometry(1).rotateY(rnd() * 6).scale(x ? 0.055 : 0.14, 0.02 + rnd() * 0.012, x ? 0.08 + rnd() * 0.1 : 0.055).translate(bx + (x ? 0 : (rnd() - 0.5) * bw * 0.8), h, bz + (x ? (rnd() - 0.5) * bd * 0.8 : 0)), '#93a8b6'));
    } else for (const [w, d, x, z] of [[KERB, long, X0 + KERB / 2, mid], [KERB, long, X1 - KERB / 2, mid], [X1 - X0, KERB, CX, Z0 + KERB / 2], [X1 - X0, KERB, CX, Z1 - KERB / 2]]) { trim.push(tint(box(w, high, d, x, high / 2, z), L.kerb)); if (!den) trim.push(tint(box(w > KERB ? w : 0.05, 0.012, d > KERB ? d : 0.05, x, high + 0.006, z), L.rail)); }
    if (dungeon) for (let i = 0; i < 26; i++) { const r = 0.06 + rnd() * 0.15; trim.push(tint(new THREE.IcosahedronGeometry(r).rotateY(i).translate(CX + (i % 2 ? 1 : -1) * (HALF - rnd() * rnd() * 1.1), TOP + r * 0.3, Z0 + KERB + rnd() * 0.55), i % 3 ? '#a9c4d4' : '#dcebf2')); } // ice nobody has cleared
    if (fab) for (let i = 0; i < 24; i++) for (const x of [X0 + KERB / 2, X1 - KERB / 2]) trim.push(tint(tube(0.028, 0.028, 0.03, high + 0.022, 6).translate(x, 0, Z0 + 0.45 + i * 0.86), '#a9b2b8'));
    for (const x of [-0.14, 0.14]) trim.push(tint(box(0.13, 0.06, 0.3, CX + x, TOP + 0.03, START + 2.45), dungeon ? c.woodDark : '#20282b')); // what you push off from
    if (!dungeon) trim.push(tint(box(HALF * 2, 0.2, 0.16, CX, 0.15, Z0 + KERB + 0.08), fab ? '#23282c' : den ? '#202824' : '#31474b')); // padding, for stones that go through
    add(joined(trim), coloured, 0, 0, 0); if (den) add(joined([X0 + KERB / 2, X1 - KERB / 2].map(x => box(0.035, 0.012, long, x, high + 0.004, mid)).concat(box(X1 - X0, 0.012, 0.035, CX, high + 0.004, Z0 + KERB / 2))), look.lit(L.rail), 0, 0, 0, { cast: false });
    blocks.push([X0, X1, Z0, Z1, TOP]);
    const sweeper = broomShape(id, L); copies(scene, sweeper.clone().rotateY(Math.PI / 2).rotateZ(-0.09), coloured, [13.7, 14.4, 15.1].map(z => [X1 + 0.12, 0, z, 0, 0.78])); // short enough to go under the window sill
    const broom = add(sweeper, coloured, CX, 0, TEE); broom.visible = false; // the one you use: it stands in the rings to aim at, then sweeps

    // ---- stones. Four of each colour, one draw for each part
    const skin = sheet(256, 128), grey = dungeon ? '#77727f' : den ? '#1d2420' : fab ? '#b4bdc2' : '#8f989c'; skin.paint((p, W, H) => { p.fillStyle = grey; p.fillRect(0, 0, W, H); if (fab) for (let i = 0; i < 60; i++) { p.fillStyle = `rgba(${i % 2 ? '255,255,255' : '20,28,34'},${rnd() * 0.16})`; p.fillRect(0, rnd() * H, W, 1); } else for (let i = 0; i < 2600; i++) { p.fillStyle = rnd() > 0.5 ? `rgba(255,255,255,${den ? 0.05 : 0.35 * rnd()})` : `rgba(12,18,24,${0.5 * rnd()})`; p.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 1.6, 1 + rnd() * 1.6); } });
    const [body, painted, ironwork] = stoneShapes(id), spots = Array.from({ length: EACH * 2 }, () => [CX, TOP, START]), paintMat = mat('#ffffff', { roughness: dungeon ? 0.9 : 0.4 }), all = [copies(scene, body, mat('#ffffff', { map: skin.map, roughness: dungeon ? 0.85 : fab ? 0.3 : 0.4, metalness: fab ? 0.45 : 0, flatShading: dungeon }), spots), copies(scene, painted, paintMat, spots), copies(scene, ironwork, den ? look.lit('#ffffff') : dungeon ? look.metal : fab ? look.metal : look.dark, spots)];
    const soft = sheet(64, 64, { transparent: true, depthWrite: false, toneMapped: true }); soft.paint(p => { const g = p.createRadialGradient(32, 32, 8, 32, 32, 31); g.addColorStop(0, 'rgba(8,20,28,.62)'); g.addColorStop(0.55, 'rgba(8,20,28,.4)'); g.addColorStop(1, 'rgba(8,20,28,0)'); p.fillStyle = g; p.fillRect(0, 0, 64, 64); });
    all.push(copies(scene, new THREE.PlaneGeometry(0.78, 0.78).rotateX(-Math.PI / 2).translate(0, 0.008, 0), soft.material, spots, false)); // a dark patch where each one touches the ice
    for (const m of all) m.frustumCulled = false; for (let i = 0; i < EACH * 2; i++) for (const m of den ? [all[1], all[2]] : [all[1]]) m.setColorAt(i, new THREE.Color(L.sides[i < EACH ? YOU : OFFICE][1]));

    // ---- where you're aiming: dashes down the ice, and an arrow that bends the way the stone will
    const ink = new THREE.MeshBasicMaterial({ color: L.mark, transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }), flat = g => g.rotateX(-Math.PI / 2);
    const line = add(joined(Array.from({ length: 22 }, (_, i) => flat(new THREE.PlaneGeometry(0.045, 0.3)).translate(0, 0, -0.6 - i * 0.6))), ink, CX, TOP + 0.012, START, { cast: false, receive: false });
    const arrow = add(joined([flat(new THREE.RingGeometry(0.9, 0.97, 20, 1, Math.PI - 0.95, 0.95).translate(0.935, 0, 0)), flat(new THREE.CircleGeometry(0.13, 3).rotateZ(Math.atan2(Math.cos(0.95), Math.sin(0.95))).translate(0.935 - 0.935 * Math.cos(0.95) + 0.05, 0.935 * Math.sin(0.95) + 0.03, 0))]), ink, CX, TOP + 0.014, START, { cast: false, receive: false });

    // ---- the scoreboard, with the rings as they are now
    const board = sheet(960, 620), W = 3.1, H = 2; add(new THREE.BoxGeometry(W + 0.16, H + 0.16, 0.08), dungeon ? look.wood : den || fab ? look.dark : look.woodDark, CX, 3.1, Z0 - 0.13); const face = add(new THREE.PlaneGeometry(W, H), board.material, CX, 3.1, Z0 - 0.085, { cast: false, receive: false });

    const stand = { x: CX, y: 1.9, z: 16.35, yaw: 0, pitch: -0.1 };
    let stones, thrown, phase = 'idle', turn = 1, live = null, power = null, sweeping = false, hurry = false, wait = 0, target = CX, before = null, clock = 0, painted_ = 0, result = null, hinted = false, calm = false;
    let steady = true, kept = { yaw: 0, pitch: stand.pitch }; const speed = { x: 0, y: 0, z: 0 };

    // ---------------------------------------------------------------- turns

    const rack = s => ({ x: s.side === YOU ? CX + HALF - 0.32 : CX - HALF + 0.32, z: 12.35 + s.n * 0.55 }); // where a stone waits
    /** All eight back at your end. */
    function reset() { stones = Array.from({ length: EACH * 2 }, (_, i) => { const s = { ...fresh(i < EACH ? YOU : OFFICE), n: i % EACH, size: 1, angle: 0, spin: 0, out: null, live: false }; return Object.assign(s, rack(s)); }); thrown = [0, 0]; live = null; power = null; sweeping = hurry = false; result = null; place(); draw(); }
    const left = side => EACH - thrown[side];
    /** Whoever has thrown fewer is next. You go first, so the office has the last stone. */
    function next() {
      if (!left(YOU) && !left(OFFICE)) { finish(); return; } const side = thrown[YOU] <= thrown[OFFICE] ? YOU : OFFICE;
      live = stones.find(s => s.side === side && s.n === thrown[side]); thrown[side]++; hurry = false; phase = side === YOU ? 'aim' : 'ready'; wait = 1.3; if (side === OFFICE) say(`The office is lining one up.${thrown[OFFICE] < 3 ? ' Press to hurry it along.' : ''}`, 3);
    }
    function launch(at, far, way) { before = { mine: stones.filter(s => s.on && s.side === YOU).length, theirs: stones.filter(s => s.on && s.side === OFFICE).length }; send(live, at, far, way); live.spin = -way * 2.6; phase = 'slide'; power = null; }
    const pull = () => (power || 0) ** 0.6 * 0.4; // the stone draws back as you wind up

    function settle() {
      tidy(stones); const t = tally(stones), mine = stones.filter(s => s.on && s.side === YOU).length, theirs = stones.filter(s => s.on && s.side === OFFICE).length, inside = live.on && Math.hypot(live.x - CX, live.z - TEE) < RING + R, n = count[t.n], me = live.side === YOU, took = me ? theirs < before.theirs : mine < before.mine;
      const mineWords = took ? (t.side === YOU ? `Great hit! You're lying ${n}.` : 'Good hit! That one is gone.') : live.out === 'short' ? 'Too light. It has to clear the thick line before the rings, so off it comes.' : live.out === 'back' ? 'Too much weight. Straight out the back.' : live.out === 'side' ? 'It caught the side, so off it comes.' : t.side === YOU ? `Lying ${n}. ${t.top === live ? 'Lovely weight.' : 'Still yours.'}` : inside ? 'In the rings, but the office is closer.' : 'Short of the rings, but a handy guard.';
      const theirWords = took ? `The office knocks yours out${t.side === YOU ? `, but you're still lying ${n}.` : '.'}` : live.out ? 'The office lets that one get away.' : t.side === OFFICE ? `The office is lying ${n}.` : t.side === YOU ? `You're still lying ${n}.` : 'The office leaves one out front.';
      say(me ? mineWords : theirWords, 4); live.live = false; sweeping = false; phase = 'rest'; wait = me ? 1.8 : 1.6; draw();
    }

    function finish() {
      result = tally(stones); phase = 'over'; live = null; const { side, n } = result; if (side === YOU && n > (best('curling') || 0)) keep('curling', n); draw();
      say(side === YOU ? `You score ${n}! ${n > 1 ? 'Beautifully played.' : 'Well played.'} Press to go again.` : side === OFFICE ? `The office scores ${n}. Press for another go.` : 'Nobody scores. Press for another go.', 30);
    }
    function begin() { reset(); phase = 'aim'; steady = false; next(); say(hinted ? 'Your stone.' : 'Look down the sheet to aim. Hold, then let go a little past halfway.', 6); }

    // ---------------------------------------------------------------- what moves

    const o = new THREE.Object3D();
    function place() { stones.forEach((s, i) => { o.position.set(s.x, TOP, s.z); o.rotation.set(0, s.angle, 0); o.scale.setScalar(Math.max(s.size, 0.0001)); o.updateMatrix(); for (const m of all) m.setMatrixAt(i, o.matrix); }); for (const m of all) m.instanceMatrix.needsUpdate = true; }

    /** Where on the tee line you are looking, kept to where a stone could stop. */
    function sight() { const { from, dir } = aim(); target = dir.z < -0.05 ? clamp(from.x + dir.x / dir.z * (TEE - from.z), CX - HALF + R, CX + HALF - R) : CX; }

    function showAim() {
      const on = phase === 'aim', a = Math.atan2(target - live?.x, live?.z - TEE); line.visible = arrow.visible = on && steady; broom.visible = on || (phase === 'slide' && live.side === YOU && live.on); if (!broom.visible) return;
      if (on) { broom.position.set(target, TOP + 1.62, TEE); broom.rotation.set(Math.PI, 0, 0); line.position.x = live.x; line.position.z = live.z; line.rotation.y = -a; arrow.position.set(live.x + turn * 0.3, TOP + 0.014, live.z - 0.35); arrow.rotation.y = -a; arrow.scale.x = turn; } // held up in the rings, brush in the air
      else { const to = sweeping ? 0 : 0.24; broom.position.set(live.x + (sweeping ? Math.sin(clock * 24) * 0.19 : 0.1), broom.position.y > 1 ? TOP + 0.24 : broom.position.y + (TOP + to - broom.position.y) * 0.3, live.z - 0.42); broom.rotation.set(0.25, 0, -0.55); }
    }

    /** Small steps, so fast stones never pass through each other. */
    function run(dt) {
      for (let t = dt * (hurry ? FAST : 1); t > 0; t -= 1 / 240) { const step = Math.min(t, 1 / 240), knock = slide(stones, step, sweeping); if (knock) for (const s of knock.slice(0, 2)) s.spin = s.spin * 0.6 + (Math.random() - 0.5) * knock[2]; for (const s of stones) if (s.vx || s.vz) s.angle += s.spin * step * clamp(Math.hypot(s.vx, s.vz) / 1.6, 0.12, 1); }
      if (!moving(stones)) settle();
    }
    /** Stones that are out slide on into the kerb, then fade away. */
    function clear(dt) {
      for (const s of stones) if (s.out && s.size > 0) { s.x = clamp(s.x + s.vx * dt, CX - HALF + R, CX + HALF - R); s.z = Math.max(s.z + s.vz * dt, Z0 + KERB + 0.16 + R); if (Math.abs(s.x - CX) >= HALF - R) s.vx = 0; const k = Math.exp(-2.4 * dt); s.vx *= k; s.vz *= k; s.gone = (s.gone || 0) + dt; if (s.gone > 0.7) s.size = calm ? 0 : Math.max(0, s.size - dt * 3); if (!s.size) s.vx = s.vz = 0; }
    }

    function draw() {
      painted_ = 0; board.paint((p, w, h) => {
        p.fillStyle = c.paper; p.fillRect(0, 0, w, h); const k = 150, mx = 292, my = 372, side = i => L.sides[i][1], font = id === 'default' || dungeon ? FONT.hand : FONT.text, text = (words, size, x, y, color = c.ink) => { p.font = `700 ${size}px ${font}`; p.fillStyle = color; p.fillText(words, x, y); };
        const dot = (x, y, r, color) => { p.beginPath(); p.arc(x, y, r, 0, 7); p.fillStyle = color; p.fill(); p.lineWidth = r * 0.22; p.strokeStyle = den ? '#0a0d0b' : '#16282d'; p.stroke(); };
        p.save(); p.beginPath(); p.roundRect(30, 30, 524, h - 60, 18); p.clip(); p.fillStyle = L.ice[den ? 0 : 1]; p.fillRect(0, 0, w, h); L.rings.forEach((color, i) => { p.fillStyle = color; p.beginPath(); p.arc(mx, my - 40, [RING, 0.92, 0.5, 0.17][i] * k, 0, 7); p.fill(); });
        for (const s of stones) if (s.on) dot(mx + (s.x - CX) * k, my - 40 + (s.z - TEE) * k, R * k, side(s.side)); p.restore();
        ['You', 'Office'].forEach((name, i) => { const y = 112 + i * 190; text(name, 68, 596, y); if (result) text(String(result.side === i ? result.n : 0), 92, 850, y + 8, den ? L.mark : c.ink); else for (let j = 0; j < stones.filter(s => s.side === i && !s.on && !s.out).length; j++) dot(622 + j * 76, y + 56, 26, side(i)); });
        const t = tally(stones); text(result ? (t.side === YOU ? 'You win' : t.side === OFFICE ? 'Office wins' : 'No score') : t.side === null ? 'Rings empty' : t.side === YOU ? 'You are' : 'Office is', 56, 596, 478); if (!result && t.n) text(`lying ${count[t.n]}`, 56, 596, 546);
      });
    }

    // ---------------------------------------------------------------- the view

    /** Eases towards a place without jolting, however far off it is. */
    function ease(at, axis, to, time, dt) { const w = 2 / time, x = w * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x), d = at[axis] - to, m = (speed[axis] + w * d) * dt; speed[axis] = (speed[axis] - w * m) * e; at[axis] = to + (d + m) * e; }
    const turnTo = (now, to) => to + Math.round((now - to) / (2 * Math.PI)) * 2 * Math.PI;

    function pose(walk, dt) {
      if (phase === 'aim') {
        if (steady) return; const yaw = turnTo(walk.yaw, kept.yaw), k = calm ? 1 : 1 - Math.exp(-7 * dt); if (calm) walk.pos.set(stand.x, stand.y, stand.z); else for (const a of ['x', 'y', 'z']) ease(walk.pos, a, stand[a], 0.32, dt);
        walk.yaw += (yaw - walk.yaw) * k; walk.pitch += (kept.pitch - walk.pitch) * k; if (Math.abs(walk.pos.z - stand.z) < 0.02 && Math.abs(walk.yaw - yaw) < 0.003) { walk.pos.set(stand.x, stand.y, stand.z); steady = true; } return;
      }
      if (steady) { steady = false; kept = { yaw: walk.yaw, pitch: walk.pitch }; speed.x = speed.y = speed.z = 0; }
      if (calm) { walk.pos.set(CX, 4.4, 9.4); walk.yaw = turnTo(walk.yaw, 0); walk.pitch = -0.52; return; } // one fixed view, for anyone who would rather not be swept along
      const z = live ? Math.max(live.z, BACK) : TEE, near = live ? 1 - smoothstep(z, 0.2, 5.5) : 1, sx = live ? live.x - CX : 0, to = { x: CX + sx * 0.6 * (1 - near), y: 1.2 + near * 2, z: Math.max(z + 2.8, 2.1) }; for (const a of ['x', 'y', 'z']) ease(walk.pos, a, to[a], phase === 'slide' ? 0.34 : 0.42, dt);
      const lx = CX + sx * (1 - near) - walk.pos.x, lz = (z - 3.2) * (1 - near) + (TEE + 0.35) * near - walk.pos.z, k = 1 - Math.exp(-6 * dt), yaw = Math.atan2(-lx, -lz); walk.yaw += (turnTo(walk.yaw, lz < -0.5 ? yaw : 0) - walk.yaw) * k; walk.pitch += (Math.atan2(-walk.pos.y, Math.hypot(lx, lz)) - walk.pitch) * k;
    }

    reset(); line.visible = arrow.visible = false;
    return {
      targets: [ice, face], stand, pose,
      start() { begin(); steady = true; },
      stop() { phase = 'idle'; reset(); line.visible = arrow.visible = broom.visible = false; },
      again() { begin(); },
      press() { if (phase === 'over') begin(); else if (phase === 'aim' && steady) power = 0; else if (phase === 'slide' || phase === 'ready') { if (live.side === OFFICE) hurry = true; else sweeping = true; } },
      release() { sweeping = false; if (power === null) return; if (power < 0.06) { power = null; say('Hold it a little longer to build up some weight.'); return; } sight(); hinted ||= (say('Hold again to sweep. It goes further and curls less.', 5), true); launch(target, reach(power) + pull(), turn); },
      cancel() { power = null; sweeping = false; },
      key(code) { if (code !== 'KeyQ' && code !== 'KeyE') return false; if (phase === 'aim') { turn = code === 'KeyE' ? 1 : -1; say(`This one will curl to the ${turn > 0 ? 'right' : 'left'}.`, 2); } return true; },
      get power() { return power; },
      score() {
        const t = stones && tally(stones), name = i => `${i ? 'Office' : 'You'}, ${L.sides[i][0]}`; if (result) return [[name(YOU), String(t.side === YOU ? t.n : 0)], [name(OFFICE), String(t.side === OFFICE ? t.n : 0)]];
        const have = i => stones.filter(s => s.side === i && !s.on && !s.out).length; return [[name(YOU), `${have(YOU)} left`], [name(OFFICE), `${have(OFFICE)} left`], ['Lying closest', t.side === null ? 'Nobody yet' : `${t.side ? 'Office' : 'You'}, ${t.n}`], ...(phase === 'aim' ? [['Curls', turn > 0 ? 'Right' : 'Left'], ['Weight', power === null ? 'Hold to set' : power < 0.25 ? 'Light' : power < 0.44 ? 'Guard' : power < 0.67 ? 'Rings' : 'Knock-out']] : [])];
      },
      bestText: n => `${n} point${n === 1 ? '' : 's'}`,
      frame(dt, still) {
        if (phase === 'idle') return; calm = still; clock += dt;
        if (phase === 'aim' || phase === 'ready') {
          if (phase === 'aim') { if (steady) sight(); if (power !== null) power = Math.min(1, power + dt / FILL); }
          const k = still ? 1 : 1 - Math.exp(-7 * dt), way = phase === 'aim' ? turn : live.n % 2 ? 1 : -1; live.x += (CX - live.x) * k; live.z += (START + pull() - live.z) * k; live.angle += (-way * 0.5 - live.angle) * k; // the handle is turned the way it's about to go
          if (phase === 'ready' && (wait -= dt * (hurry ? FAST : 1)) <= 0) { live.x = CX; live.z = START; launch(...think(stones)); }
        } else if (phase === 'slide') { run(dt); if (phase === 'slide' && (painted_ += dt) > 0.12) draw(); } else if (phase === 'rest' && (wait -= dt * (hurry ? 2 : 1)) <= 0) next();
        clear(dt); place(); showAim();
      },
      /** For checking the game with a script. */
      peek: () => ({ phase, stones, live, turn, steady, result, sweeping, target }),
    };
  },
};
