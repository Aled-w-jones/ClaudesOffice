// The corridor behind the door wall, and the rooms off it: the Consultant's room at the far end, where a Claude sits who talks projects over
// with you, the break room (breakroom.js says what's in it), and a glowing doorway each for the bunnyhop and surf maps. It adds no lights and casts no shadows, so it costs little to draw.
import * as THREE from './vendor/three.min.js';
import { BREAK, fitBreakRoom, seesIn } from './breakroom.js';
import { FONT, INK, MAIN_COLOR } from './draw.js';
import { dance, flame, matt } from './dungeon.js';
import { GREEN, STRIP } from './gaming.js';
import { join, still } from './merge.js';
import { DOORWAY, ROOM } from './room.js';
import { HEAD, STOOL, suit, wear } from './suit.js';
import { is } from './theme.js';
import { sheet } from './world.js';

const X = ROOM.w / 2, Z = ROOM.d / 2, C = DOORWAY.x, THICK = 0.3, HIGH = 4.2, TOP = DOORWAY.h, GAP = DOORWAY.w / 2; // C is the middle of the corridor. Doorways are all the same size
const HALL = { half: 1.8, from: Z + THICK, to: 30 }; // the corridor
const DEN = { half: 4.2, from: HALL.to + THICK, to: 37.3 }; // the Consultant's room
const MAPS = { z: 24.2, deep: 1.3, half: 1.1 }; // the alcoves you step into to start a map
const TABLE = { z: 34, r: 1.05, y: 0.78 }, SEAT = { z: 35.35 };
const { PI } = Math, R = PI / 2;

/** What everything is made of, in the theme that's on. */
function looks({ dark }) {
  const mat = (color, more = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...more });
  if (is('dungeon')) return { frame: dark, table: dark, cloth: matt('#5a2430'), metal: matt('#4b4a55'), pot: dark, leaf: null, card: ['#2a1a0e', '#ffe7b0', '#8a6a3a'], rug: ['#3d1a22', '#8a6a3a'], glow: null };
  if (is('fab')) return { frame: mat('#343b41', { metalness: 0.35, roughness: 0.5 }), table: mat('#8c969c', { metalness: 0.3, roughness: 0.4 }), cloth: mat('#2566a8'), metal: mat('#30373d'), pot: mat('#e3ad1c'), leaf: mat('#3f8f5f'), card: ['#22292e', '#ffe7b0', '#f0b41e'], rug: ['#3b464d', '#f0b41e'], glow: '#ffffff' };
  if (is('gaming')) return { frame: mat('#1c231f', { roughness: 0.6 }), table: mat('#2a332d', { roughness: 0.55 }), cloth: mat('#29322c'), metal: mat('#171c19'), pot: mat('#232b26'), leaf: mat('#2f8a3f'), card: ['#0b100c', '#8fc285', '#2b6126'], rug: ['#111814', '#2b6126'], glow: '#d3dfd0' };
  return { frame: mat('#f3f1ea'), table: mat('#f1e3c8', { roughness: 0.6 }), cloth: mat('#d9704f', { roughness: 1 }), metal: mat('#31474b'), pot: mat('#e9e2d2'), leaf: mat('#3f8f5f', { roughness: 0.9 }), card: ['#16393a', '#ffe7b0', '#ffe7b0'], rug: ['#f0c98a', '#d9704f'], glow: '#fff3cf' };
}

/** A sign: one big line, and a smaller one under it. */
function sign([back, ink, edge], w, h, big, small = '', size = 100) {
  const s = sheet(w, h); s.paint((c, W, H) => {
    c.fillStyle = back; c.fillRect(0, 0, W, H); c.strokeStyle = edge; c.lineWidth = 8; c.strokeRect(12, 12, W - 24, H - 24); c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = ink; c.font = `${size}px ${FONT.hand}`; c.fillText(big, W / 2, small ? H * 0.38 : H * 0.53, W - 60); if (small) { c.font = `${Math.round(size * 0.46)}px ${FONT.text}`; c.fillText(small, W / 2, H * 0.76, W - 60); }
  }); return s.material;
}

/** What you see through the door to a map: rings of light, with a hint of what's in there. */
function portal(kind, color) {
  const s = sheet(384, 512); s.paint((c, W, H) => {
    const g = c.createRadialGradient(W / 2, H * 0.52, 10, W / 2, H * 0.52, H * 0.62); g.addColorStop(0, '#ffffff'); g.addColorStop(0.22, color); g.addColorStop(1, '#0b1420'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.strokeStyle = 'rgba(255,255,255,.28)'; c.lineWidth = 3; for (let r = 50; r < 330; r += 44) { c.beginPath(); c.ellipse(W / 2, H * 0.52, r * 0.72, r, 0, 0, 7); c.stroke(); }
    c.fillStyle = 'rgba(8,16,26,.82)';
    if (kind === 'bhop') for (const [x, y, w] of [[40, 440, 150], [190, 372, 110], [92, 318, 82], [196, 274, 60], [140, 242, 42]]) c.fillRect(x, y, w, w * 0.16); // blocks to hop along
    else for (const s_ of [-1, 1]) { c.beginPath(); c.moveTo(W / 2 + s_ * 14, H * 0.5); c.lineTo(W / 2 + s_ * 30, H * 0.5); c.lineTo(W / 2 + s_ * 190, H); c.lineTo(W / 2 + s_ * 34, H); c.fill(); } // two ramps running away from you
  }); return s.material;
}

/** Claude again, dressed for business: a suit instead of a crown. His head moves by itself, and `suit` is the rest of him. */
function claude(open) {
  const root = new THREE.Group(), body = new THREE.Group(), skin = new THREE.MeshStandardMaterial({ color: MAIN_COLOR, roughness: 0.42, emissive: is('dungeon') ? new THREE.Color('#8a5a3a') : new THREE.Color(MAIN_COLOR).multiplyScalar(0.2) }), black = new THREE.MeshStandardMaterial({ color: INK, roughness: 0.25 }), white = new THREE.MeshBasicMaterial({ color: '#ffffff' }), blush = new THREE.MeshBasicMaterial({ color: '#ff8f7a', transparent: true, opacity: 0.35 });
  const part = (g, m, x, y, z, s = [1, 1, 1]) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.scale.set(...s); body.add(o); return o; }, dot = new THREE.SphereGeometry(1, 20, 14);
  const ball = part(new THREE.SphereGeometry(1, 48, 32), skin, 0, 0, 0); ball.userData.open = open;
  const eyes = [-1, 1].map(s => { const e = part(dot, black, s * 0.33, 0.12, 0.93, [0.1, 0.16, 0.06]), shine = new THREE.Mesh(dot, white); shine.position.set(0.3, 0.42, 0.85); shine.scale.setScalar(0.26); e.add(shine); part(dot, blush, s * 0.58, -0.14, 0.8, [0.13, 0.08, 0.05]); return e; });
  part(new THREE.TorusGeometry(0.24, 0.035, 10, 24, PI * 0.72), black, 0, -0.08, 0.95).rotation.z = -PI * 0.86;
  const rest = suit(skin); body.add(wear(rest.c)); body.scale.setScalar(HEAD.r); body.position.y = HEAD.y; root.add(rest.root, body); for (const o of rest.targets) o.userData.open = open;
  return { root, body, suit: rest.root, targets: [ball, ...rest.targets], eyes };
}

/** `ground`, `times`, `ceiling` and `run` are the main room's floor, how often it repeats, the ceiling and the way walls are cut (see `side` in world.js). */
export function buildAnnex(scene, { copies, blocks, overhead, wall, trim, box, ground, times, ceiling, run, dark }) {
  const place = new THREE.Group(), signs = new THREE.Group(), inner = new THREE.Group(), rest = new THREE.Group(), high = new THREE.Group(); let here = place; scene.add(place, inner, rest); rest.add(high); overhead.add(signs); // `inner` is what's in the Consultant's room, and `rest` the break room and everything in it. Signs and lamps are tucked away from above, like the main room's
  const dungeon = is('dungeon'), den = is('gaming'), look = looks({ dark });
  /** Something that never moves. Everything made of the same stuff is joined into one piece at the end. */
  const put = (g, m, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, into = here) => { const o = new THREE.Mesh(g.index ? g.toNonIndexed() : g, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); into.add(still(o)); return o; };
  const block = (w, h, d) => new THREE.BoxGeometry(w, h, d), lit = (color, more) => new THREE.MeshBasicMaterial({ color, toneMapped: false, ...more });

  // ---- shell. Like the main room's, it only faces inwards
  const glow = (m, color, much) => { const o = m.clone(); o.emissive.set(color); o.emissiveMap = m.map; o.emissiveIntensity = much; return o; }; // the lamps here give no real light, so in the dark themes the walls and floor glow a little by themselves
  const paper = dungeon ? glow(wall, '#a86a40', 1.3) : den ? glow(wall, '#b9d0bd', 0.45) : wall;
  const boards = dungeon ? glow(ground, '#a86a40', 1) : den ? glow(ground, '#b9d0bd', 0.4) : ground;
  const strip = den && lit(STRIP);
  const side = o => { run({ high: HIGH, ...o }, (kind, g, x, y, z, ry) => put(g, kind === 'wall' ? paper : trim, x, y, z, ry)); if (den) for (const [a, b] of o.hole ? [[o.from, o.hole[0] - 0.16], [o.hole[1] + 0.16, o.to]] : [[o.from, o.to]]) { const flat = o.way === 0 || o.way === PI, out = o.at + (o.way === 0 || o.way === R ? 0.06 : -0.06); put(new THREE.PlaneGeometry(b - a, 0.035), strip, flat ? (a + b) / 2 : out, 0.345, flat ? out : (a + b) / 2, o.way); } };
  const floor = (x0, x1, z0, z1, top = HIGH) => {
    const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-R).translate((x0 + x1) / 2, 0, (z0 + z1) / 2), p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + X) / ROOM.w * times[0], (Z - p.getZ(i)) / ROOM.d * times[1]); put(g, boards); // the main room's floor carries on
    put(new THREE.PlaneGeometry(x1 - x0, z1 - z0), ceiling, (x0 + x1) / 2, top, (z0 + z1) / 2, 0, R);
  };
  const gap = [C - GAP, C + GAP, TOP], arch = [MAPS.z - MAPS.half, MAPS.z + MAPS.half, TOP], [left, right] = [C + HALL.half, C - HALL.half]; // left and right as you walk in
  side({ way: 0, at: HALL.from, from: right, to: left, hole: gap }); side({ way: PI, at: HALL.to, from: right, to: left, hole: gap });
  const { door } = BREAK, nook = [door.z - door.half, door.z + door.half, TOP], part = 25.7; side({ way: -R, at: left, from: HALL.from, to: part, hole: arch }); side({ way: -R, at: left, from: part, to: HALL.to, hole: nook }); side({ way: R, at: right, from: HALL.from, to: HALL.to, hole: arch });
  floor(right, left, HALL.from, HALL.to); for (const z of [Z, HALL.to]) floor(C - GAP, C + GAP, z, z + THICK, TOP);
  const [dl, dr] = [C + DEN.half, C - DEN.half]; side({ way: 0, at: DEN.from, from: dr, to: dl, hole: gap }); side({ way: PI, at: DEN.to, from: dr, to: dl }); side({ way: -R, at: dl, from: DEN.from, to: DEN.to }); side({ way: R, at: dr, from: DEN.from, to: DEN.to }); floor(dr, dl, DEN.from, DEN.to);

  /** A frame round a doorway that goes through a wall `deep` thick. `turn` is 0 for a wall across the corridor. */
  const frame = (x, z, turn, half, deep, edge) => {
    const at = (g, m, along, y, out = 0) => put(g, m, x + (turn ? out : along), y, z + (turn ? along : out), turn);
    for (const s of [-1, 1]) at(block(0.16, TOP + 0.16, deep), look.frame, s * (half + 0.07), (TOP + 0.16) / 2); at(block(half * 2 + 0.3, 0.16, deep), look.frame, 0, TOP + 0.08);
    if (edge) for (const f of [-1, 1]) { const out = f * (deep / 2 + 0.012); for (const s of [-1, 1]) at(block(0.045, TOP, 0.02), edge, s * (half + 0.04), TOP / 2, out); at(block(half * 2 + 0.12, 0.045, 0.02), edge, 0, TOP + 0.04, out); }
  };
  for (const z of [Z, HALL.to]) frame(C, z + THICK / 2, 0, GAP, THICK + 0.24, den ? strip : null);

  // ---- signs
  const hang = (m, w, h, x, y, z, ry) => { put(block(w + 0.1, h + 0.1, 0.07), look.frame, x, y, z, ry, 0, 0, signs); const out = 0.04; put(new THREE.PlaneGeometry(w, h), m, x + Math.sin(ry) * out, y, z + Math.cos(ry) * out, ry, 0, 0, signs); };
  hang(sign(look.card, 1024, 220, 'Consultant', '', 128), 2.4, 0.515, C, 3.79, HALL.to - 0.05, PI); hang(sign(look.card, 1024, 220, 'Back to the office', '', 110), 2.4, 0.515, C, 3.79, HALL.from + 0.05, 0);

  // ---- the doors to the maps: an alcove with light at the back of it, and light spilling out over the floor
  const beam = sheet(128, 128, { transparent: true }); beam.paint((c, W, H) => { c.clearRect(0, 0, W, H); const g = c.createRadialGradient(64, 64, 2, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, W, H); });
  const pool = (color, opacity) => new THREE.MeshBasicMaterial({ map: beam.map, color, opacity, transparent: true, depthWrite: false, toneMapped: false });
  const doors = [], areas = [[C - GAP + 0.35, C + GAP - 0.35, Z - 1, HALL.from + 0.7, TOP], [right + 0.45, left - 0.45, HALL.from + 0.4, HALL.to - 0.4, HIGH], [C - GAP + 0.35, C + GAP - 0.35, HALL.to - 0.7, DEN.from + 0.7, TOP], [dr + 0.5, dl - 0.5, DEN.from + 0.4, DEN.to - 0.5, HIGH]];
  for (const [id, name, s, color] of [['bhop', 'Bunnyhop', 1, '#2fa8ff'], ['surf', 'Surf', -1, '#ff7a2f']]) {
    const at = s > 0 ? left : right, end = at + s * MAPS.deep, inward = -s * R, edge = lit(color), z0 = MAPS.z - MAPS.half, z1 = MAPS.z + MAPS.half;
    put(new THREE.PlaneGeometry(MAPS.half * 2, TOP), portal(id, color), end, TOP / 2, MAPS.z, inward, 0, 0, signs);
    for (const [z, way] of [[z0, 0], [z1, PI]]) run({ way, at: z, from: Math.min(at, end), to: Math.max(at, end), high: TOP }, (kind, g, x, y, q, ry) => put(g, kind === 'wall' ? paper : trim, x, y, q, ry));
    floor(Math.min(at, end), Math.max(at, end), z0, z1, TOP); frame(at + s * 0.02, MAPS.z, R, MAPS.half, 0.24, edge);
    put(new THREE.PlaneGeometry(3, 2.9), pool(color, dungeon || den ? 0.6 : 0.8), at + s * 0.1, 0.02, MAPS.z, 0, -R);
    const card = sign(['#0d1722', '#ffffff', color], 640, 220, name, '', 124), flat = sign(['#0d1722', '#ffffff', color], 820, 220, name, 'Walk in to pick a map', 116);
    for (const ry of [0, PI]) hang(card, 1.3, 0.447, C + s * 1.02, 3.66, MAPS.z - 1.75, ry); put(block(0.03, 0.3, 0.03), look.metal, C + s * 1.02, 4.05, MAPS.z - 1.75, 0, 0, 0, signs); // one that sticks out, to read as you walk up
    hang(flat, 1.9, 0.51, at - s * 0.05, 3.79, MAPS.z, inward); // and one over the door
    areas.push([Math.min(at - s * 0.7, end - s * 0.35), Math.max(at - s * 0.7, end - s * 0.35), z0 + 0.3, z1 - 0.3, TOP]);
    doors.push({ id, box: [Math.min(at + s * 0.15, end), Math.max(at + s * 0.15, end), z0, z1], back: { x: C + s * 0.5, z: MAPS.z, yaw: PI } });
  }

  // ---- the break room, through a short passage. From the main room you can never see in, and from the corridor only from some places
  here = rest; const { x0, x1, z0, z1 } = BREAK; side({ way: 0, at: z0, from: x0, to: x1 }); side({ way: PI, at: z1, from: x0, to: x1 }); side({ way: -R, at: x1, from: z0, to: z1 }); side({ way: R, at: x0, from: z0, to: z1, hole: nook }); floor(x0, x1, z0, z1);
  here = place; for (const [z, way] of [[nook[0], 0], [nook[1], PI]]) run({ way, at: z, from: left, to: x0, high: TOP }, (kind, g, x, y, q, ry) => put(g, kind === 'wall' ? paper : trim, x, y, q, ry)); floor(left, x0, nook[0], nook[1], TOP); frame(x0 - 0.02, door.z, R, door.half, 0.24, den ? strip : null); frame(left + 0.02, door.z, R, door.half, 0.24, den ? strip : null);
  const snug = sign(look.card, 640, 220, 'Break room', '', 118); for (const ry of [0, PI]) hang(snug, 1.3, 0.447, C + 1.02, 3.66, door.z - 1.75, ry); put(block(0.03, 0.3, 0.03), look.metal, C + 1.02, 4.05, door.z - 1.75, 0, 0, 0, signs);
  hang(sign(look.card, 820, 220, 'Break room', 'Games and a big screen', 116), 1.9, 0.51, left - 0.05, 3.79, door.z, -R); areas.push([left - 0.7, x0 + 0.7, nook[0] + 0.35, nook[1] - 0.35, TOP], [x0 + 0.5, x1 - 0.5, z0 + 0.5, z1 - 0.5, HIGH]);
  const snack = fitBreakRoom(rest, { put, sign, beam, blocks, box, high });
  { const s = sign(look.card, 820, 220, 'Back to the office', '', 100); put(block(2, 0.6, 0.07), look.frame, x0 + 0.05, 3.79, door.z, R, 0, 0, high); put(new THREE.PlaneGeometry(1.9, 0.51), s, x0 + 0.09, 3.79, door.z, R, 0, 0, high); }

  // ---- the Consultant's room: a rug, a round table, somewhere to sit, and shelves of old plans
  here = inner;
  const rug = sheet(512, 512, { transparent: true }); rug.paint((c, W, H) => { c.clearRect(0, 0, W, H); for (const [r, n] of [[254, 0], [232, 1], [214, 0], [120, 1], [108, 0]]) { c.fillStyle = look.rug[n]; c.beginPath(); c.arc(256, 256, r, 0, 7); c.fill(); } });
  const lie = (g, m, x, y, z) => put(g, m, x, y, z, 0, -R); lie(new THREE.CircleGeometry(2.7, 48), dungeon ? matt('#ffffff', { map: rug.map, transparent: true }) : new THREE.MeshStandardMaterial({ map: rug.map, transparent: true, roughness: 1 }), C, 0.016, TABLE.z + 0.4);
  const dim = new THREE.MeshBasicMaterial({ map: beam.map, color: '#000000', opacity: 0.75, transparent: true, depthWrite: false }); for (const [x, z, w, d] of [[C, TABLE.z, 3, 3], [C, SEAT.z, 2.4, 2.2], [dr + 0.75, 34.2, 2.2, 4.2], [dl - 0.35, 34, 1.6, 4]]) lie(new THREE.PlaneGeometry(w, d), dim, x, 0.024, z); // painted shadows
  put(new THREE.CylinderGeometry(TABLE.r, TABLE.r, 0.08, den ? 6 : 40), look.table, C, TABLE.y - 0.04, TABLE.z); put(new THREE.CylinderGeometry(0.09, 0.09, TABLE.y - 0.08, 14), look.metal, C, TABLE.y / 2, TABLE.z); put(new THREE.CylinderGeometry(0.5, 0.56, 0.06, 28), look.metal, C, 0.05, TABLE.z);
  put(new THREE.CylinderGeometry(0.49, 0.45, 0.16, 28), look.cloth, C, STOOL - 0.08, SEAT.z); put(new THREE.CylinderGeometry(0.07, 0.07, STOOL - 0.1, 12), look.metal, C, STOOL / 2 - 0.05, SEAT.z); put(new THREE.CylinderGeometry(0.4, 0.44, 0.05, 28), look.metal, C, 0.045, SEAT.z);
  blocks.push([C - 0.95, C + 0.95, TABLE.z - 0.95, SEAT.z + 0.75]);
  const page = sheet(256, 340); page.paint((c, W, H) => { c.fillStyle = '#fdfcf8'; c.fillRect(0, 0, W, H); c.fillStyle = INK; c.font = `40px ${FONT.hand}`; c.fillText('The plan', 24, 52); c.lineWidth = 5; for (let i = 0; i < 5; i++) { c.strokeStyle = '#23804f'; c.strokeRect(24, 84 + i * 48, 22, 22); if (i < 2) { c.beginPath(); c.moveTo(28, 95 + i * 48); c.lineTo(35, 103 + i * 48); c.lineTo(50, 80 + i * 48); c.stroke(); } c.fillStyle = '#b9c8c7'; c.fillRect(64, 90 + i * 48, 150 - (i * 37 % 60), 9); } });
  for (const [x, z, turn] of [[-0.55, -0.1, 2.9], [0.6, 0.05, 3.5]]) put(new THREE.PlaneGeometry(0.34, 0.45).rotateX(-R), page.material, C + x, TABLE.y + 0.006 + x * 0.002, TABLE.z + z, turn);
  put(new THREE.CylinderGeometry(0.075, 0.065, 0.17, 18), look.cloth, C - 0.5, TABLE.y + 0.085, TABLE.z + 0.45);
  const open = { type: 'chat' }, ask = sign(look.card, 1100, 300, 'Talk to me about your projects', 'Click me, or press T', 82); put(new THREE.BoxGeometry(1.36, 0.42, 0.04), look.frame, C, TABLE.y + 0.2, TABLE.z - 0.58, PI, 0.16);
  const card = new THREE.Mesh(new THREE.PlaneGeometry(1.28, 0.349), ask); card.position.set(C, TABLE.y + 0.204, TABLE.z - 0.603); card.rotation.set(0.16, PI, 0, 'YXZ'); card.rotation.x = -0.16; card.userData.open = open; inner.add(card);
  const cosy = sign(look.card, 1200, 330, 'Got an idea?', 'Let’s work it out together, then send it to Claude Code', 140); hang(cosy, 3.2, 0.88, C, 3.66, DEN.to - 0.05, PI);
  // the drawing board, over the sofa. web/board.js says what's on it, and the board takes no more than one picture's worth of drawing when that changes
  const plans = sheet(1700, 850), BX = dr + 0.09; put(block(3.76, 1.96, 0.07), look.frame, dr + 0.045, 2.42, 34.2, R); const pinned = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.8), plans.material); pinned.position.set(BX, 2.42, 34.2); pinned.rotation.y = R; pinned.userData.open = { type: 'drawing' }; inner.add(pinned);
  // a sofa on the right, shelves on the left
  const sx = dr + 0.72; put(box(1.1, 0.5, 2.8, 0.18), look.cloth, sx, 0.42, 34.2); put(box(0.4, 1, 2.8, 0.16), look.cloth, sx - 0.48, 0.78, 34.2); for (const s of [-1, 1]) put(box(1.0, 0.3, 0.32, 0.12), look.cloth, sx, 0.72, 34.2 + s * 1.3); blocks.push([dr, sx + 0.55, 32.6, 35.8, 0.68]);
  const bx = dl - 0.24; for (const y of [0.12, 0.8, 1.48, 2.16]) put(block(0.42, 0.06, 2.6), look.table, bx, y, 34); for (const s of [-1, 1]) put(block(0.42, 2.2, 0.06), look.table, bx, 1.1, 34 + s * 1.3); blocks.push([bx - 0.25, dl, 32.6, 35.4]);
  const books = [], spines = ['#c93a28', '#1f63b5', '#23804f', '#f2b632', '#8b5fbf', '#e9e2d2'].map(c => new THREE.Color(c).multiplyScalar(dungeon || den ? 0.4 : 1)); let seed = 9; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const y of [0.15, 0.83, 1.51]) for (let z = 32.8; z < 35.1;) { const w = 0.05 + rnd() * 0.07, h = 0.34 + rnd() * 0.2; if (rnd() > 0.16) { const g = block(0.26, h, w).toNonIndexed().translate(bx, y + h / 2, z), c = spines[Math.floor(rnd() * 6)]; g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => [c.r, c.g, c.b]).flat(), 3)); books.push(g); } z += w + 0.008; }
  inner.add(new THREE.Mesh(THREE.mergeGeometries(books), dungeon ? matt('#ffffff', { vertexColors: true }) : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 })));
  const corners = [[dr + 0.7, DEN.to - 0.7], [dl - 0.7, DEN.to - 0.7]]; for (const [x, z] of corners) blocks.push([x - 0.45, x + 0.45, z - 0.45, z + 0.45]);
  if (look.leaf) {
    const blade = new THREE.SphereGeometry(0.5, 10, 8).scale(0.32, 1.5, 0.12).translate(0, 0.62, 0); for (const [x, z] of corners) put(new THREE.CylinderGeometry(0.42, 0.33, 0.7, den ? 6 : 24), look.pot, x, 0.35, z);
    copies(inner, blade, look.leaf, corners.flatMap(([x, z], i) => Array.from({ length: 9 }, (_, k) => [x + Math.cos(k * 2.4 + i) * 0.17, 0.75, z + Math.sin(k * 2.4 + i) * 0.17, k * 2.4 + i, 0.72 + ((k * 7 + i) % 5) * 0.1])), false).receiveShadow = false;
  } else for (const [x, z] of corners) { put(new THREE.LatheGeometry([[0.36, 0], [0.45, 0.28], [0.47, 0.5], [0.45, 0.72], [0.36, 1], [0, 1]].map(p => new THREE.Vector2(...p)), 22), look.pot, x, 0, z); for (const y of [0.25, 0.75]) put(new THREE.TorusGeometry(0.452, 0.022, 6, 28), look.metal, x, y, z, 0, R); }

  // ---- what lights it: panels and a lamp over the table, or torches
  const fires = []; here = place;
  if (dungeon) {
    const halo = pool('#ff8a30', 0.75); halo.blending = THREE.AdditiveBlending;
    for (const [x, z, ry] of [[left, 20.4, -R], [right, 20.4, R], [right, 27.8, R], [C - 2.7, DEN.to, PI], [C + 2.7, DEN.to, PI]]) {
      const out = d => [x + Math.sin(ry) * d, z + Math.cos(ry) * d], [ix, iz] = out(0.05), [fx, fz] = out(0.3);
      put(block(0.2, 0.5, 0.06), look.metal, ix, 2.2, iz, ry); put(block(0.06, 0.06, 0.3), look.metal, ...[out(0.17)].flatMap(([a, b]) => [a, 2.2, b]), ry); put(new THREE.CylinderGeometry(0.13, 0.05, 0.85, 10), look.frame, fx, 2.25, fz); const f = flame(0.55); f.position.set(fx, 2.66, fz); place.add(f); fires.push(f);
      const [hx, hz] = out(0.03); put(new THREE.PlaneGeometry(3.2, 2.7), halo, hx, 2.75, hz, ry);
    }
    const c = flame(0.24); c.position.set(C + 0.42, TABLE.y + 0.25, TABLE.z + 0.5); inner.add(c); fires.push(c); put(new THREE.CylinderGeometry(0.05, 0.058, 0.25, 12), matt('#efe3c2', { emissive: '#c98a3a', emissiveIntensity: 0.4 }), C + 0.42, TABLE.y + 0.125, TABLE.z + 0.5);
  } else {
    const tube = lit(look.glow); for (const z of [20.4, 26.2, 28.6]) put(block(den ? 0.05 : 1.5, 0.05, den ? 1.8 : 0.3), tube, C, HIGH - 0.05, z, 0, 0, 0, signs);
    if (den) for (const x of [left - 0.05, right + 0.05]) put(block(0.03, 0.035, HALL.to - HALL.from), strip, x, HIGH - 0.05, (HALL.from + HALL.to) / 2);
    put(new THREE.CylinderGeometry(0.16, 0.62, 0.36, 32, 1, true), new THREE.MeshStandardMaterial({ color: is('fab') ? '#e3ad1c' : den ? '#2b6126' : '#d9704f', roughness: 0.8, side: THREE.DoubleSide }), C, 3.55, TABLE.z, 0, 0, 0, signs); put(new THREE.SphereGeometry(0.15, 16, 12), tube, C, 3.45, TABLE.z, 0, 0, 0, signs); put(block(0.03, 0.5, 0.03), look.metal, C, 3.95, TABLE.z, 0, 0, 0, signs);
  }

  for (const group of [place, signs, inner, high, rest]) { join(group); group.traverse(o => { delete o.userData.still; if (o.isMesh) o.castShadow = o.receiveShadow = false; }); }

  // ---- Claude, on the far side of the table
  const him = claude(open); him.root.position.set(C, 0, SEAT.z); him.root.rotation.y = PI; inner.add(him.root);
  // You can point at things through a wall, so these stop that: the door wall, the front of the Consultant's room and the side of the break room, each with its doorway left open. They're never drawn
  const walls = [[-X, X, Z, ROOM.h], [dr - 3, x1 + 1, HALL.to, HIGH]].flatMap(([a, b, z, h]) => [[a, C - GAP, 0, h], [C + GAP, b, 0, h], [C - GAP, C + GAP, TOP, h]].map(([x0, x1, y0, y1]) => new THREE.PlaneGeometry(x1 - x0, y1 - y0).translate((x0 + x1) / 2, (y0 + y1) / 2, z + 0.1)));
  for (const [a, b, y0, y1] of [[Z, nook[0], 0, HIGH], [nook[1], HALL.to, 0, HIGH], [nook[0], nook[1], TOP, HIGH]]) walls.push(new THREE.PlaneGeometry(b - a, y1 - y0).rotateY(R).translate(x0 - 0.1, (y0 + y1) / 2, (a + b) / 2));
  const screen = new THREE.Mesh(THREE.mergeGeometries(walls), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); screen.raycast = (ray, hits) => { if (ray.ray.origin.y < HIGH) THREE.Mesh.prototype.raycast.call(screen, ray, hits); }; // from above you look over the walls

  const ease = (a, b, dt, speed) => a + (b - a) * (1 - Math.exp(-speed * dt)), inChat = p => p.x > dr && p.x < dl && p.z > DEN.from && p.z < DEN.to && p.y < HIGH, inBreak = p => p.x > x0 && p.x < x1 && p.z > z0 && p.z < z1 && p.y < HIGH;
  let t = 0, blink = 2, bob = 0;
  const planner = { board: plans, targets: [...him.targets, card, pinned, screen, ...snack.screens], show(on) { place.visible = signs.visible = on; if (!on) inner.visible = rest.visible = false; }, frame(dt, camera, chat, calm) {
    const p = camera.position; rest.visible = p.y > ROOM.h || seesIn(p, left); high.visible = p.y < ROOM.h; inner.visible = p.y > ROOM.h || (p.z > Z && !inBreak(p)) || p.z <= Z && Math.abs(p.x - C) * (HALL.to - Z) < GAP * (Z + HALL.to - 2 * p.z); // from the main room you only see in when both doorways line up
    if (!inner.visible) return;
    t += dt; const busy = !!chat?.busy, near = p.z > HALL.from, turn = near ? THREE.MathUtils.clamp(Math.atan2(-(p.x - C), SEAT.z - p.z), -0.7, 0.7) : 0; // looks up at visitors
    him.body.rotation.y = ease(him.body.rotation.y, turn, dt, 5); him.body.rotation.x = ease(him.body.rotation.x, busy ? -0.12 : 0, dt, 5);
    bob = ease(bob, busy && !calm ? 1 : 0, dt, 4); him.body.position.y = HEAD.y + (0.5 + Math.sin(t * 3.4) / 2) * 0.05 * bob; him.body.rotation.z = Math.sin(t * 1.7) * 0.07 * bob; him.suit.rotation.y = him.body.rotation.y * 0.2; // only his head bobs, so his hands stay on the table
    blink -= dt; if (blink < -0.12) blink = 1.8 + Math.random() * 4; for (const e of him.eyes) { e.scale.y = blink < 0 && !calm ? 0.02 : 0.16; e.position.y = ease(e.position.y, busy ? 0.19 : 0.12, dt, 8); } // looks up while he thinks
  } };
  const rooms = { office: { x: C, z: 12.6, yaw: 0, pitch: -0.02 }, corridor: { x: C, z: 19.4, yaw: PI, pitch: 0.02 }, chat: { x: C, z: 31.2, yaw: PI, pitch: -0.06 }, break: { x: x0 + 0.75, z: door.z + 0.5, yaw: -1.02, pitch: -0.08 }, bhop: { x: C - 1.3, z: MAPS.z, yaw: -R, pitch: 0.14 }, surf: { x: C + 1.3, z: MAPS.z, yaw: R, pitch: 0.14 } };
  return { areas, doors, rooms, inChat, inBreak, arcade: snack.arcade, tv: snack.tv, annex: [place, inner, rest], planner, flicker(now) { fires.forEach((f, i) => dance(f, now, i)); if (rest.visible) snack.fires.forEach((f, i) => dance(f, now, i + 3)); } };
}
