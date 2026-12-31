// Basketball: a hoop on the wall, a rack of balls, and 45 seconds to score as many as you can.
import * as THREE from '../vendor/three.min.js';
import { FONT } from '../draw.js';
import { dance, dangle, flame, plank, timber } from '../dungeon.js';
import { brushed, cutPlate } from '../fabshop.js';
import { GAMES, PITCH, ROOM } from '../room.js';
import { sheet } from '../world.js';
import { aim, best, keep, say } from './kit.js';

const [X0, X1, Z0] = PITCH.basketball, WALL = GAMES.z1;
export const R = 0.19, RIM = { x: 29.3, y: 3.6, z: 16.02, r: 0.36, tube: 0.024 };
export const STAND = { x: RIM.x, y: 2.05, z: 11.05, yaw: Math.PI, pitch: 0.3 }; // looking straight at the rim
const BOARD = { x: RIM.x, y: 4.02, z: 16.54, w: 2.2, h: 1.3, d: 0.08 }, RACK = { x: 32.45, y: 0.62, z: 16.56, w: 2.36, h: 1.24, d: 0.6 };
const ID = 'basketball', GAME = 45, FULL = 1.25, G = 11.5, STEP = 1 / 240, NET = 0.5, LOFT = 1.15;
const SPOTS = [0, 0.32, -0.32], FAR = RIM.z - STAND.z; // you stand on an arc round the hoop, always as far from it, so the right power stays the same
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), clamp = THREE.MathUtils.clamp;
const points = n => `${n} ${n === 1 ? 'point' : 'points'}`;

// ---------------------------------------------------------------- how a ball flies

const n = V(), t = V(), box = V(), turn = new THREE.Quaternion();
const newBall = p => ({ p, v: V(), spin: V(), state: 'off', age: 0, down: 0, clean: true, inside: false, judged: false, scored: false, note: '' });

/** Where the ball sits in your hands: low in the middle of the view, and drawn back a little as you power up. */
export function inHand(out, from, yaw, pitch, power = 0) { return out.set(0, -0.53 - power * 0.05, -1.12 + power * 0.1).applyEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ')).add(from); }

/** Sends a ball off. You look at the hoop and it is thrown well above that, as a real shot is. Looking up a little sends it a little further, and a shot that is nearly straight is nudged straighter. */
export function launch(b, yaw, pitch, power) {
  const up = pitch - STAND.pitch, lift = clamp(LOFT + up * 0.5, 0.3, 1.35), speed = (6.3 + power * 3.55) * (1 + clamp(up, -0.6, 0.6) * 0.3), flat = Math.cos(lift) * speed;
  const off = yaw - Math.atan2(b.p.x - RIM.x, b.p.z - RIM.z), wide = Math.atan2(Math.sin(off), Math.cos(off)); if (Math.abs(wide) < 0.12) yaw -= wide * 0.4 * (1 - Math.abs(wide) / 0.12);
  b.v.set(-Math.sin(yaw) * flat, Math.sin(lift) * speed, -Math.cos(yaw) * flat); b.spin.set(b.v.z, 0, -b.v.x).normalize().multiplyScalar(-7); // backspin
  Object.assign(b, { state: 'air', age: 0, down: 0, clean: true, inside: false, judged: false, scored: false, note: hint(b) });
}

/** What to tell you if it misses, worked out from where the throw itself was heading, whatever it hits on the way. */
function hint({ p, v }) {
  const peak = v.y * v.y - 2 * G * (RIM.y - p.y); if (peak <= 0) return 'Well short. Hold on for longer.';
  const time = (v.y + Math.sqrt(peak)) / G, dx = RIM.x - p.x, dz = RIM.z - p.z, d = Math.hypot(dx, dz), ex = v.x * time - dx, ez = v.z * time - dz, left = (ex * dz - ez * dx) / d, far = (ex * dx + ez * dz) / d;
  if (Math.abs(left) > 0.14 && Math.abs(left) > Math.abs(far)) return `${Math.abs(left) > 0.6 ? 'Well off' : Math.abs(left) > 0.3 ? 'Off' : 'A touch'} to the ${left > 0 ? 'left' : 'right'}.`;
  if (far < -0.1) return far < -0.8 ? 'Well short. Hold on for longer.' : 'A bit short.';
  if (far > 0.1) return far > 0.8 ? 'Far too strong. Let go sooner.' : 'A bit too strong.';
  return 'Off the rim. So close!';
}

/** Bounces a ball off something, if it is moving into it. `n` points at the ball. Says how hard it hit. */
function bounce(b, deep, spring) {
  b.p.addScaledVector(n, deep); const into = -b.v.dot(n); if (into <= 0) return 0;
  const hard = into > 0.55; t.copy(b.v).addScaledVector(n, into).multiplyScalar(hard ? 0.93 : 1 - 0.55 * STEP); b.v.copy(t).addScaledVector(n, hard ? into * spring : 0);
  b.spin.crossVectors(n, t).divideScalar(R); return into;
}
function boxed(b, { x, y, z, w, h, d }, spring) {
  box.set(clamp(b.p.x, x - w / 2, x + w / 2), clamp(b.p.y, y - h / 2, y + h / 2), clamp(b.p.z, z - d / 2, z + d / 2)); n.subVectors(b.p, box); const far = n.length(); if (far >= R || far < 1e-6) return 0;
  n.divideScalar(far); return bounce(b, R - far, spring);
}

/** One small step of time for one ball. `hear` is told about 'rim', 'board', 'floor' and 'in', and how hard. */
export function fly(b, hear) {
  const { p, v } = b, was = p.y; v.y -= G * STEP; p.addScaledVector(v, STEP); let hit;
  const dx = p.x - RIM.x, dz = p.z - RIM.z, off = Math.hypot(dx, dz), low = RIM.y - p.y;
  // the rim is a ring, so what matters is the nearest point on it. The faintest brush still counts as clean
  if (Math.abs(low) < 0.3 && off > 1e-4) { box.set(RIM.x + dx / off * RIM.r, RIM.y, RIM.z + dz / off * RIM.r); n.subVectors(p, box); const far = n.length(), gap = R + RIM.tube - far; if (gap > 0) { n.divideScalar(far); if ((hit = bounce(b, gap, 0.52))) { if (hit > 1.5) b.clean = false; hear?.('rim', hit, b); } } }
  if ((hit = boxed(b, BOARD, 0.62))) { b.clean = false; hear?.('board', hit, b); }
  boxed(b, RACK, 0.4);
  // down through the ring, and far enough not to pop out again
  if (was >= RIM.y && p.y < RIM.y && off < RIM.r) b.inside = true; else if (p.y > RIM.y || off > RIM.r) b.inside = false;
  if (b.inside && !b.scored && !b.down && low > 0.1) { b.scored = true; hear?.('in', 0, b); }
  if (b.scored && low > 0 && low < NET && off < RIM.r) { const k = 14 * STEP; v.x += -dx * 60 * STEP - v.x * k; v.z += -dz * 60 * STEP - v.z * k; if (v.y < -2.6) v.y *= 1 - k; } // the net gathers it in and slows it
  // the room
  if (p.y < R) { n.set(0, 1, 0); hit = bounce(b, R - p.y, 0.7); if (!b.down) { b.down = b.age || STEP; hear?.('floor', hit, b); } }
  if (p.y > ROOM.h - R) { n.set(0, -1, 0); b.clean = false; bounce(b, p.y - ROOM.h + R, 0.5); }
  if (p.z > WALL - R) { n.set(0, 0, -1); bounce(b, p.z - WALL + R, 0.6); }
  if (p.x < GAMES.x0 + R) { n.set(1, 0, 0); bounce(b, GAMES.x0 + R - p.x, 0.6); } else if (p.x > GAMES.x1 - R) { n.set(-1, 0, 0); bounce(b, p.x - GAMES.x1 + R, 0.6); }
  if (p.z < GAMES.z0 + R) { n.set(0, 0, 1); bounce(b, GAMES.z0 + R - p.z, 0.6); }
}
function knock(a, b) { // two balls meeting
  n.subVectors(a.p, b.p); const far = n.length(); if (far >= R * 2 || far < 1e-6) return; n.divideScalar(far); a.p.addScaledVector(n, R - far / 2); b.p.addScaledVector(n, far / 2 - R);
  const k = t.subVectors(a.v, b.v).dot(n) * 0.85; if (k < 0) { a.v.addScaledVector(n, -k); b.v.addScaledVector(n, k); } if (!a.down) a.clean = false; if (!b.down) b.clean = false;
}

// ---------------------------------------------------------------- what it is made of

const LOOKS = {
  default: { ball: ['#d9702c', '#2b1a12'], rim: '#e2571f', net: '#f7f7f2', key: 'rgba(47,111,106,.9)', line: '#fdfcf8', mark: '#f2b632', score: ['#1c2f34', '#f2b632', '#9fb6b8'] },
  dungeon: { ball: ['#7d4722', '#e2c890'], rim: '#3d3b45', net: '#b59f74', key: 'rgba(74,23,34,.55)', line: 'rgba(222,212,190,.72)', mark: '#d8b45a', score: ['#23212b', '#efe7d2', '#a59d8e'] },
  fab: { ball: ['#c9581f', '#1b1f22'], rim: '#f0b41e', net: '#ccd4d8', key: 'rgba(52,59,65,.55)', line: '#f0b41e', mark: '#f0b41e', score: ['#20262a', '#ffd257', '#a9b2b8'] },
  gaming: { ball: ['#1d2420', '#58a34c'], rim: '#4f9444', net: '#a9bdaa', key: 'rgba(20,34,23,.94)', line: '#3f7a38', mark: '#58a34c', score: ['#0c100d', '#7dbb70', '#6f8573'] },
};

/** The ball's skin. Its seams are two rings round the middle and a smaller one on each side, stitched if it is leather. */
function skin([base, seam], stitched) {
  const s = sheet(512, 256); s.paint((c, W, H) => {
    c.fillStyle = base; c.fillRect(0, 0, W, H);
    let seed = 9; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 5000; i++) { c.fillStyle = i % 2 ? 'rgba(255,255,255,.06)' : 'rgba(0,0,0,.08)'; c.fillRect(rnd() * W, rnd() * H, 2, 2); } // pimples, or grain
    c.fillStyle = c.strokeStyle = seam;
    const ring = (axis, wide, size, gap) => { const a = V(...axis), b = V(a.y, a.z, a.x), d = V().crossVectors(a, b); for (let i = 0; i < 900; i++) { if (gap && i % 30 > 17) continue; const k = i / 900 * Math.PI * 2, p = V().addScaledVector(a, Math.cos(wide)).addScaledVector(b, Math.sin(wide) * Math.cos(k)).addScaledVector(d, Math.sin(wide) * Math.sin(k)), y = Math.acos(clamp(p.y, -1, 1)) / Math.PI, w = size / Math.max(0.14, Math.sin(y * Math.PI)); c.fillRect((Math.atan2(p.z, p.x) / Math.PI / 2 + 0.5) * W - w / 2, y * H - size / 2, w, size); } };
    for (const [axis, wide] of [[[0, 1, 0], Math.PI / 2], [[0, 0, 1], Math.PI / 2], [[1, 0, 0], 0.82], [[-1, 0, 0], 0.82]]) { if (stitched) { c.fillStyle = 'rgba(30,14,4,.8)'; ring(axis, wide, 9); c.fillStyle = seam; } ring(axis, wide, stitched ? 4 : 5.5, stitched); }
  });
  return s.map;
}

/** The net, as a picture to wrap round a cone: cord tied in diamonds, or lengths of chain. */
function mesh(color, chain) {
  const s = sheet(1024, 512, { transparent: true }); s.paint((c, W, H) => {
    c.clearRect(0, 0, W, H); c.strokeStyle = color; c.lineCap = 'round'; c.lineWidth = chain ? 17 : 15; if (chain) c.setLineDash([16, 24]); const w = W / 12, h = H / 5;
    for (let y = 0; y < 5; y++) for (let x = -1; x < 13; x++) for (const s of [-1, 1]) { c.beginPath(); c.moveTo((x + 0.5 + (y % 2) / 2) * w, y * h); c.lineTo((x + 0.5 + (y % 2) / 2 + s / 2) * w, (y + 1) * h); c.stroke(); }
  });
  return s.map;
}

/** Half a court, painted on the floor. The hoop is at the bottom of the picture. */
function court({ key, line, mark }, id) {
  const W = 10.2, D = WALL - Z0 - 0.15, U = 100, s = sheet(W * U, Math.round(D * U), { transparent: true }), z = v => (v - Z0 - 0.1) * U, mid = W * U / 2, half = 190;
  s.paint((c, w, h) => {
    c.clearRect(0, 0, w, h); c.fillStyle = key; c.fillRect(mid - half, z(11.6), half * 2, h); c.strokeStyle = line; c.lineWidth = 8; c.strokeRect(mid - half, z(11.6), half * 2, h);
    if (id === 'fab') { c.save(); c.beginPath(); c.rect(mid - half, z(11.6), half * 2, 26); c.clip(); c.fillStyle = '#1b1f22'; c.fillRect(0, 0, w, h); c.fillStyle = mark; for (let x = mid - half - 40; x < mid + half; x += 52) { c.beginPath(); c.moveTo(x, z(11.6) + 26); c.lineTo(x + 26, z(11.6) + 26); c.lineTo(x + 52, z(11.6)); c.lineTo(x + 26, z(11.6)); c.fill(); } c.restore(); }
    else { c.fillStyle = mark; c.fillRect(mid - half - 4, z(11.6) - 4, half * 2 + 8, 14); } // the line you shoot from
    c.beginPath(); c.setLineDash([26, 20]); c.arc(mid, z(11.6), 110, 0.1, Math.PI - 0.1); c.stroke(); c.setLineDash([]);
    c.beginPath(); c.arc(mid, z(RIM.z), 120, Math.PI, 0); c.lineTo(mid + 120, h); c.moveTo(mid - 120, z(RIM.z)); c.lineTo(mid - 120, h); c.stroke();
    for (const side of [-1, 1]) for (const at of [13, 14, 14.9]) c.fillRect(mid + side * (half + 14) - 13, z(at), 26, 9);
    c.beginPath(); c.moveTo(mid - 470, h); c.lineTo(mid - 470, z(14.6)); c.bezierCurveTo(mid - 450, z(12.6), mid - 330, z(11.1), mid - 270, z(10.7)); c.moveTo(mid + 470, h); c.lineTo(mid + 470, z(14.6)); c.bezierCurveTo(mid + 450, z(12.6), mid + 330, z(11.1), mid + 270, z(10.7)); c.stroke();
    if (id === 'dungeon') { c.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 900; i++) { c.globalAlpha = 0.25 + (i % 5) * 0.12; c.beginPath(); c.arc((i * 311.7) % w, (i * 173.3) % h, 1 + i % 6, 0, 7); c.fill(); } } // worn away by boots
  });
  return { map: s.map, W, D };
}

const slab = (w, h, d, x, y, z, rx = 0) => new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z);
/** A bar between two points. */
const bar = (r, a, b, sides = 10) => { const d = V().subVectors(b, a); return new THREE.CylinderGeometry(r, r, d.length(), sides).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); };

/** Everything that stays put: the backboard on its arms, the rack, and the paint on the floor. Gives back what you can click and what burns. */
function furnish({ scene, add, copies, blocks, look }, L, ballLook) {
  const { id } = look, { x, y, z, w, h, d } = BOARD, front = z - d / 2, fires = [], put = (list, m, opts) => add(THREE.mergeGeometries(list), m, 0, 0, 0, opts);
  const dungeon = id === 'dungeon', fab = id === 'fab', den = id === 'gaming';
  const wood = dungeon && look.mat('#ffffff', { map: timber(30, 6), roughness: 0.9 }), iron = dungeon ? look.mat('#3b3943', { metalness: 0.5, roughness: 0.5 }) : fab ? look.mat('#343b41', { metalness: 0.35, roughness: 0.5 }) : den ? look.mat('#2a332d', { roughness: 0.55 }) : look.metal;
  const face = (c, W, H) => { // the square you aim a bank shot at, and an edge
    const k = W / w, sq = [W / 2 - 0.42 * k, H - (y - h / 2 < 3.72 ? 3.72 - y + h / 2 + 0.56 : 0.5) * k, 0.84 * k, 0.56 * k]; c.strokeStyle = { default: '#d9562a', dungeon: 'rgba(233,222,196,.8)', fab: '#f0b41e', gaming: '#58a34c' }[id]; c.lineWidth = den ? 7 : 16; c.strokeRect(...sq);
    if (!dungeon) { c.lineWidth = den ? 4 : 18; if (!den) c.strokeStyle = fab ? '#23282c' : '#2f6f6a'; c.strokeRect(den ? 22 : 9, den ? 22 : 9, W - (den ? 44 : 18), H - (den ? 44 : 18)); }
  };
  const art = sheet(880, 520, { transparent: true }); let board;
  if (fab) { // plate with the corners and four holes cut out of it
    art.paint((c, W, H) => { c.clearRect(0, 0, W, H); c.beginPath(); for (const [i, [px, py]] of [[50, 0], [W - 50, 0], [W, 50], [W, H - 50], [W - 50, H], [50, H], [0, H - 50], [0, 50]].entries()) c[i ? 'lineTo' : 'moveTo'](px, py); c.closePath(); c.save(); c.clip(); c.drawImage(brushed(74).image, 0, 0, W, H); face(c, W, H); c.fillStyle = '#23282c'; c.font = `700 40px ${FONT.text}`; c.textAlign = 'center'; c.fillText('Max load: one ball', W / 2, 92); c.restore(); c.globalCompositeOperation = 'destination-out'; for (const px of [92, W - 92]) for (const py of [92, H - 92]) { c.beginPath(); c.arc(px, py, 34, 0, 7); c.fill(); } });
    const plate = cutPlate(w, h, art.map, d); plate.position.set(x, y, z); plate.rotation.y = Math.PI; plate.children[0].castShadow = true; scene.add(plate); [board] = plate.children;
  } else {
    art.paint((c, W, H) => { c.clearRect(0, 0, W, H); if (!dungeon) { c.fillStyle = den ? '#121714' : '#fbfbf7'; c.fillRect(0, 0, W, H); } face(c, W, H); });
    if (dungeon) { board = add(THREE.mergeGeometries([0, 1, 2, 3].map(i => plank(w + (i % 2) * 0.09, h / 4 - 0.012, i + 3, d).rotateY(Math.PI).translate(0, (i - 1.5) * h / 4, 0))), wood, x, y, z); put([-0.8, 0.8].flatMap(s => [slab(0.1, h + 0.06, 0.02, x + s, y, front - 0.012), ...[-0.5, -0.17, 0.17, 0.5].map(k => new THREE.SphereGeometry(0.028, 8, 6).translate(x + s, y + k, front - 0.024))]), iron); }
    else board = add(new THREE.RoundedBoxGeometry(w + 0.06, h + 0.06, d - 0.01, 3, 0.03), den ? look.dark : look.metal, x, y, z + 0.005);
    add(new THREE.PlaneGeometry(w, h), look.mat('#ffffff', { map: art.map, transparent: dungeon, roughness: 0.5, ...(id === 'default' && { emissive: '#ffffff', emissiveMap: art.map, emissiveIntensity: 0.28 }) }), x, y, front - (dungeon ? 0.008 : 0.004), { ry: Math.PI, cast: false });
    if (den) put([[w + 0.1, 0.025, 0, h / 2 + 0.04], [w + 0.1, 0.025, 0, -h / 2 - 0.04], [0.025, h + 0.1, w / 2 + 0.04, 0], [0.025, h + 0.1, -w / 2 - 0.04, 0]].map(([a, b, dx, dy]) => slab(a, b, 0.03, x + dx, y + dy, z + 0.03)), look.lit('#3f7a38'), { cast: false, receive: false });
    if (id === 'default') put([slab(w + 0.1, 0.1, 0.16, x, y - h / 2 - 0.02, z)], look.cloth); // padding along the bottom
  }
  // arms back to the wall, with a brace under each
  const thick = dungeon ? 0.13 : 0.08, arm = [-0.62, 0.62].flatMap(s => [slab(thick, thick, WALL - z, x + s, y + 0.4, (WALL + z) / 2), slab(thick, thick, WALL - z, x + s, y - 0.4, (WALL + z) / 2), slab(thick, 0.88, thick, x + s, y, WALL - 0.08), slab(thick * 0.8, 0.95, thick * 0.8, x + s, y, (WALL + z) / 2, 0.5), slab(0.24, 1.2, 0.03, x + s, y, WALL - 0.015)]); put(arm, dungeon ? wood : fab ? look.trim : iron);

  // the rack: two rows of spares between a pair of ends
  const rows = [0.42, 0.98], ends = [-1, 1].map(s => RACK.x + s * RACK.w / 2), round = !dungeon && !fab, rail = (yy, zz) => (round ? bar(0.022, V(ends[0], yy, zz), V(ends[1], yy, zz)) : slab(RACK.w, dungeon ? 0.09 : 0.05, dungeon ? 0.07 : 0.05, RACK.x, yy, zz));
  put(rows.flatMap(yy => [-0.12, 0.12].map(s => rail(yy - 0.15, RACK.z + s))), dungeon ? wood : iron); put(ends.flatMap(e => [slab(0.07, 1.2, 0.07, e, 0.62, RACK.z - 0.2), slab(0.07, 1.2, 0.07, e, 0.62, RACK.z + 0.2), ...[0.14, 0.7, 1.19].map(yy => slab(0.07, 0.07, 0.4, e, yy, RACK.z)), slab(0.1, 0.05, 0.52, e, 0.025, RACK.z)]), dungeon ? wood : den ? look.metal : look.trim);
  if (den) put(rows.map(yy => slab(RACK.w - 0.1, 0.016, 0.016, RACK.x, yy - 0.15, RACK.z - 0.15)), look.lit('#3f7a38'), { cast: false, receive: false });
  copies(scene, ballLook.geometry, ballLook.material, rows.flatMap((yy, r) => [-2, -1, 0, 1, 2].filter(i => r || i !== 1).map(i => [RACK.x + i * 0.43, yy, RACK.z, i * 2.3 + r]))); // one is out being played with
  blocks.push([ends[0] - 0.05, ends[1] + 0.05, RACK.z - 0.3, WALL]);

  const paint = court(L, id); add(new THREE.PlaneGeometry(paint.W, paint.D), look.mat('#ffffff', { map: paint.map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, roughness: 0.7 }), RIM.x, 0.012, Z0 + 0.1 + paint.D / 2, { rx: -Math.PI / 2, cast: false });
  if (dungeon) for (const s of [-1, 1]) { // a torch either side of the board
    const tx = x + s * 1.95; put([slab(0.24, 0.6, 0.06, tx, 3.3, WALL - 0.04), new THREE.CylinderGeometry(0.14, 0.09, 0.22, 10).translate(tx, 3.98, WALL - 0.4)], iron); put([bar(0.06, V(tx, 3.1, WALL - 0.08), V(tx, 3.95, WALL - 0.4))], wood);
    const f = flame(0.55); f.position.set(tx, 4, WALL - 0.4); scene.add(f); fires.push(f);
  }
  const zone = add(new THREE.BoxGeometry(w + 0.5, 3.1, 1.3), look.dark, x, 4.45, WALL - 0.66); zone.visible = false; // clicks land anywhere near the hoop
  const rack = add(new THREE.BoxGeometry(RACK.w + 0.2, 1.4, 0.8), look.dark, RACK.x, 0.7, RACK.z); rack.visible = false;
  return { iron, wood, fires, targets: [zone, rack] };
}

// ---------------------------------------------------------------- the game

export default {
  id: ID, name: 'Basketball', keys: [['Hold click or Space', 'power up'], ['Let go', 'shoot'], ['R', 'start again']],
  build(kit) {
    const { scene, add, copies, look } = kit, L = LOOKS[look.id], dungeon = look.id === 'dungeon', fab = look.id === 'fab';
    const ballLook = { geometry: new THREE.SphereGeometry(R, 28, 20), material: look.mat('#ffffff', { map: skin(L.ball, dungeon), roughness: look.id === 'gaming' ? 0.55 : 0.8 }) };
    const { iron, wood, fires, targets } = furnish(kit, L, ballLook);

    // the ring, its bracket and the net hang from the front of the board, so they can shiver together when a ball hits
    const hoop = new THREE.Group(), back = BOARD.z - BOARD.d / 2 - RIM.z, bits = (list, m) => { const o = new THREE.Mesh(THREE.mergeGeometries(list), m); o.castShadow = true; hoop.add(o); }; hoop.position.set(RIM.x, RIM.y, RIM.z + back); scene.add(hoop);
    bits([new THREE.TorusGeometry(RIM.r, RIM.tube, 10, 40).rotateX(Math.PI / 2).translate(0, 0, -back), slab(0.3, 0.05, back - RIM.r + 0.02, 0, -0.02, (RIM.r - back) / 2), slab(0.42, 0.26, 0.03, 0, -0.06, -0.02), ...[-1, 1].map(s => bar(0.016, V(s * 0.17, -0.16, -0.03), V(s * 0.24, -0.02, RIM.r * 0.76 - back))), ...(fab ? [-0.17, 0.17].flatMap(s => [-0.14, 0.02].map(q => new THREE.CylinderGeometry(0.026, 0.026, 0.03, 6).rotateX(Math.PI / 2).translate(s, q, -0.045))) : [])], look.mat(L.rim, { metalness: dungeon ? 0.55 : 0.2, roughness: 0.45 }));
    const net = new THREE.Mesh(new THREE.CylinderGeometry(RIM.r - 0.01, 0.215, NET, 24, 9, true).translate(0, -NET / 2, -back), look.mat('#ffffff', { map: mesh(L.net, fab), transparent: true, alphaTest: 0.25, side: THREE.DoubleSide, roughness: 0.8 })); hoop.add(net);
    const cord = net.geometry.attributes.position, rest = cord.array.slice();

    // the scoreboard over it
    const [ground, bright, faint] = L.score, panel = sheet(720, 270), at = [RIM.x, 5.38, WALL - 0.1]; add(new THREE.BoxGeometry(2.56, 1.04, 0.16), wood || (fab ? look.metal : look.dark), at[0], at[1], WALL - 0.08); add(new THREE.PlaneGeometry(2.4, 0.9), panel.material, at[0], at[1], WALL - 0.165, { ry: Math.PI, cast: false, receive: false });
    if (dungeon) copies(scene, new THREE.TorusGeometry(0.06, 0.018, 6, 12), iron, [-1, 1].flatMap(s => dangle(at[0] + s * 0.95, WALL - 0.1, ROOM.h, 5.9)));

    // the bar beside the ball: how hard you are about to throw, with a mark where you let go last time
    const hand = new THREE.Group(), flat = (w, h, color, order, more) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h).translate(0, h / 2, 0), new THREE.MeshBasicMaterial({ color, toneMapped: false, transparent: true, depthTest: false, ...more })); o.renderOrder = order; hand.add(o); return o; }, TALL = 0.4;
    flat(0.056, TALL + 0.016, '#0c1416', 20, { opacity: 0.7 }).position.set(0, -0.008, 0); const fill = flat(0.04, TALL, bright, 21), notch = flat(0.09, 0.012, '#ffffff', 22); hand.visible = false; scene.add(hand);

    const balls = Array.from({ length: 5 }, () => { const o = add(ballLook.geometry, ballLook.material, 0, 1, 0); o.visible = false; return Object.assign(newBall(o.position), { mesh: o }); });
    let playing = false, phase = 'ready', time = GAME, score = 0, run = 0, held = null, wait = 0, want = false, rising = true, thrown = 0, shake = 0, swing = 9, over = 0, drawn = '', round = 0, spot = 0, made = 0;
    const place = V();

    function draw() {
      const top = best(ID), left = Math.ceil(time), key = [score, left, top, run].join(); if (key === drawn) return; drawn = key;
      panel.paint((c, W, H) => {
        c.fillStyle = ground; c.fillRect(0, 0, W, H); c.textAlign = 'center'; c.font = `34px ${FONT.text}`; c.fillStyle = faint; c.fillText('Score', W * 0.27, 48); c.fillText('Time', W * 0.73, 48);
        c.font = dungeon ? `172px ${FONT.hand}` : `700 142px ${FONT.mono}`; c.fillStyle = bright; c.fillText(String(score), W * 0.27, 190); c.fillText(String(left), W * 0.73, 190); c.fillStyle = faint; c.fillRect(W / 2 - 1.5, 28, 3, 172);
        c.font = `34px ${FONT.text}`; c.fillText(run > 2 ? `${run} in a row: bonus point` : top === null ? 'Hold, then let go to shoot' : `Best: ${points(top)}`, W / 2, 246);
      });
    }
    const keepBest = () => { const top = best(ID); if (!score || (top !== null && score <= top)) return false; keep(ID, score); return true; };
    const off = b => { b.state = 'off'; b.mesh.visible = false; b.mesh.scale.setScalar(1); };
    function reset() { for (const b of balls) off(b); Object.assign(api, { power: null }); phase = 'ready'; time = GAME; score = run = wait = round = made = 0; held = null; want = false; notch.visible = false; }

    function miss(b) { if (b.judged) return; b.judged = true; run = 0; if (playing) say(b.note); }
    function basket(b) {
      b.judged = true; run++; const bonus = run > 2 ? 1 : 0, clean = b.clean; score += (clean ? 3 : 2) + bonus; swing = 0; if (++made % 3 === 0) round++; // every third basket moves you along
      if (playing) say(`${clean ? 'Swish! 3 points' : 'In! 2 points'}${bonus ? `, and 1 more for ${run} in a row` : ''}`);
    }
    const hear = (what, hard, b) => { if (what === 'in') basket(b); else if (what === 'floor') miss(b); else if (what === 'rim' || (what === 'board' && hard > 2)) { shake = Math.max(shake, Math.min(1, hard / 6)); if (what === 'rim' && swing > 1.2) swing = 0.7; } };

    function finish() { phase = 'done'; over = 0; const isBest = keepBest(); say(`Time's up. ${score ? `${points(score)}${isBest ? ', a new best!' : '.'}` : 'Nothing in this time.'} Press to play again.`, 30); }
    function shoot() {
      const b = held, { from, dir } = aim(), pitch = Math.asin(clamp(dir.y, -1, 1)), yaw = Math.atan2(-dir.x, -dir.z); inHand(b.p, from, yaw, pitch, 0); launch(b, yaw, pitch, api.power);
      notch.position.y = api.power * TALL; notch.visible = true; b.n = ++thrown; b.mesh.castShadow = true; held = null; wait = 0.32; api.power = null; if (phase === 'ready') phase = 'on';
    }
    /** The next ball: one that is lying about spare, or failing that the one thrown longest ago. */
    function pickUp() { const b = balls.find(b => b.state === 'off') || balls.filter(b => b.judged).sort((a, b) => a.n - b.n)[0]; if (!b) return; off(b); Object.assign(b, { state: 'held', age: 0, judged: false }); b.mesh.visible = true; b.mesh.castShadow = false; b.mesh.quaternion.set(0.2, 0.3, 0.1, 0.9).normalize(); held = b; }

    /** You, the ball in your hands, and the clock. */
    function play(dt) {
      if (phase === 'on' && (time = Math.max(0, time - dt)) === 0) { phase = 'over'; api.power = null; want = false; if (held) { off(held); held = null; } }
      if (phase === 'over' && !balls.some(b => b.state === 'air' && !b.judged)) finish();
      if (phase === 'done') over += dt;
      const { from, dir } = aim(), here = Math.abs(Math.hypot(from.x - RIM.x, from.z - RIM.z) - FAR) < 0.1 && Math.abs(from.x - RIM.x - Math.sin(spot) * FAR) < 0.1; hand.visible = here && !!held;
      if (!here || phase === 'over' || phase === 'done') return;
      if (!held && (wait -= dt) <= 0) pickUp(); if (!held) return;
      if (want && api.power === null) { api.power = 0; rising = true; } // you were already holding when the ball came to hand
      if (api.power !== null) { api.power += (rising ? dt : -dt) / FULL; if (api.power >= 1) { api.power = 1; rising = false; } else if (api.power <= 0) { api.power = 0; rising = true; } }
      const pitch = Math.asin(clamp(dir.y, -1, 1)), yaw = Math.atan2(-dir.x, -dir.z), k = Math.min(1, (held.age += dt) / 0.2); inHand(held.p, from, yaw, pitch, api.power || 0); held.p.y -= (1 - k) * (1 - k) * 0.5;
      hand.position.copy(place.set(0.34, -0.45, -1.12).applyEuler(hand.rotation.set(pitch, yaw, 0, 'YXZ')).add(from)); fill.scale.y = Math.max(0.001, api.power || 0); hand.visible = api.power !== null || notch.visible;
    }

    /** Balls on the move, in steps small enough that none slips through the rim. */
    let left = 0;
    function move(dt) {
      const live = balls.filter(b => b.state === 'air'); if (!live.length) { left = 0; return; }
      for (left += dt; left >= STEP; left -= STEP) { for (const b of live) { b.age += STEP; fly(b, hear); } for (let i = 1; i < live.length; i++) for (let j = 0; j < i; j++) knock(live[i], live[j]); }
      for (const b of live) {
        const w = b.spin.length(); if (w > 0.01) b.mesh.quaternion.premultiply(turn.setFromAxisAngle(t.copy(b.spin).divideScalar(w), w * dt));
        const out = b.p.x > X1 - R || b.p.z < Z0 + R; if (out || b.age > 9) miss(b); if (out && !b.going) b.going = b.age; // off the court, so it goes before it gets in anyone's way
        const end = Math.min(b.going || Infinity, b.down ? b.down + 3.2 : Infinity, 9), k = 1 - Math.max(0, b.age - end) / 0.25; if (k <= 0) { off(b); b.going = 0; } else b.mesh.scale.setScalar(k);
      }
    }

    /** The net opens round a ball, flicks up as it leaves, and settles. */
    function sway(dt) {
      const b = balls.find(b => b.state === 'air' && b.scored && b.p.y < RIM.y + R && b.p.y > RIM.y - NET - R); if (b) swing = 0; else if (swing > 2 && shake < 0.01) return; else swing += dt;
      shake *= Math.exp(-7 * dt); hoop.rotation.x = shake > 0.01 ? Math.sin(swing * 55) * shake * 0.035 : 0;
      const k = b ? 0 : Math.sin(swing * 11) * Math.exp(-3.2 * swing);
      for (let i = 0; i < cord.count; i++) {
        const x = rest[i * 3], y = rest[i * 3 + 1], z = rest[i * 3 + 2] + back, down = -y / NET, r = Math.hypot(x, z); let wide = r - k * down * 0.06;
        if (b) { const dy = RIM.y + y - b.p.y; if (Math.abs(dy) < R) wide = Math.max(wide, Math.sqrt(R * R - dy * dy) + 0.02); }
        cord.setXYZ(i, x / r * wide + k * down * 0.03, y + k * down * down * 0.24 - (b ? down * 0.04 : 0), z / r * wide - back);
      }
      cord.needsUpdate = true;
    }

    const api = {
      targets, stand: STAND, power: null,
      start() { reset(); spot = 0; playing = true; say('Look at the hoop, hold, and let go about two thirds of the way up the bar.', 7); },
      stop() { if (phase === 'on' || phase === 'over') keepBest(); reset(); playing = false; hand.visible = false; say('', 0); },
      press() { if (phase === 'over' || (phase === 'done' && over < 0.8)) return; if (phase === 'done') { reset(); say('', 0); } want = true; }, // a late press as the clock runs out shouldn't start a new game
      release() { const ready = held && api.power !== null; want = false; if (ready) shoot(); },
      cancel() { want = false; api.power = null; },
      again() { if (phase === 'on' || phase === 'over') keepBest(); reset(); say('New game. The clock starts with your first shot.'); },
      /** Slides you to your next spot, still facing the hoop, but never while you are lining up a shot. */
      pose(walk, dt) { const to = SPOTS[round % 3], by = api.power === null ? clamp(to - spot, -dt, dt) : 0; spot += by; walk.yaw -= by; walk.pos.set(RIM.x + Math.sin(spot) * FAR, STAND.y, RIM.z - Math.cos(spot) * FAR); },
      score: () => [['Score', String(score)], ['Time', `${Math.ceil(time)}s`], ['In a row', String(run)]], bestText: points,
      frame(dt, still) { if (!still) for (const [i, f] of fires.entries()) dance(f, performance.now() / 1000, i); if (playing) play(dt); move(dt); if (!still || swing < 2) sway(still ? 9 : dt); draw(); },
    };
    draw(); return api;
  },
};
