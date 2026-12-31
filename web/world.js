// The building: floor, walls, departments, desks and the boards on the walls. Nothing in here changes with the work, only with the theme.
import * as THREE from './vendor/three.min.js';
import { DEPTS, FONT, INK, PAPER, drawDept, tint } from './draw.js';
import { dance, dangle, flame, furnish, matt as dull, plank, stone, tiled, timber } from './dungeon.js';
import { blockwork, brushed, concrete, cutPlate, fitOut, treadplate } from './fabshop.js';
import { face, glass, sunshine } from './scenery.js';
import { GREEN, fitDen, hexFloor, mat_, night, panels } from './gaming.js';
import { buildAnnex } from './annex.js';
import { join, still } from './merge.js';
import { BOARDS, DOORWAY, ROOM } from './room.js';
import { is, theme } from './theme.js';

export { BOARDS, ROOM };
const X = ROOM.w / 2, Z = ROOM.d / 2;
const ROWS = [-2.4, 4.0, 10.4], SIDE = 9.6, SEAT_X = [-5.25, -1.75, 1.75, 5.25];
const LEFT = [-4.2, -9.7, -12.35, -15, -17.65]; // stands on the left leave the way clear to the corridor
const PLACE = { planning: [-1, 0], engineering: [1, 0], research: [-1, 1], testing: [1, 1], design: [-1, 2], operations: [1, 2] };
export const STAGE = { x: 0, z: -9.4, y: 0.22, r: 5 };
export const SIT = 2.02, THRONE = 3.12; // how high the middle of a ball sits, for agents and for Claude
export const DOOR = new THREE.Vector3(0, 0, Z - 1.2);

/** Where a desk stands. Claude's is on the stage; anyone without a desk gets a stand by the entrance. */
export function deskAt(desk, main) {
  if (main) return { x: STAGE.x, y: STAGE.y, z: STAGE.z + 0.6, main: true };
  const p = PLACE[desk?.dept];
  if (p) return { x: p[0] * SIDE + SEAT_X[desk.seat % 4], y: 0, z: ROWS[p[1]] };
  const i = desk?.seat || 0, side = i % 2 ? 1 : -1, n = Math.floor(i / 2) % 5; return { x: side < 0 ? LEFT[n] : 4.4 + 3.3 * n, y: 0, z: 15 - 2.4 * Math.floor(i / 10), stand: true };
}

const mat = (color, more = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...more });

/** A canvas you can hang on something. Call paint(fn) to redraw it. */
export function sheet(w, h, opts = {}) {
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
  if (!opts.transparent) { const c = canvas.getContext('2d'); c.fillStyle = PAPER; c.fillRect(0, 0, w, h); }
  const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const material = new THREE.MeshBasicMaterial({ map, toneMapped: false, ...opts });
  return { canvas, map, material, paint(fn) { const c = canvas.getContext('2d'); c.save(); fn(c, w, h); c.restore(); map.needsUpdate = true; } };
}

function planks() {
  const s = sheet(1024, 1024);
  s.paint((c, W, H) => {
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let r = 0; r < 8; r++) {
      let x = -rnd() * 400; const y = r * 128;
      while (x < W) { const w = 300 + rnd() * 380, l = 71 + rnd() * 7; c.fillStyle = `hsl(35 ${34 + rnd() * 8}% ${l}%)`; c.fillRect(x, y, w, 128); c.strokeStyle = 'rgba(90,64,34,.09)'; c.lineWidth = 2; for (let g = 0; g < 5; g++) { const gy = y + 12 + rnd() * 104; c.beginPath(); c.moveTo(x + 6, gy); c.bezierCurveTo(x + w * 0.3, gy + rnd() * 10 - 5, x + w * 0.6, gy + rnd() * 10 - 5, x + w - 6, gy); c.stroke(); } c.fillStyle = 'rgba(80,56,30,.32)'; c.fillRect(x + w - 2, y, 2, 128); x += w; }
      c.fillStyle = 'rgba(80,56,30,.32)'; c.fillRect(0, y, W, 2);
    }
  });
  s.map.wrapS = s.map.wrapT = THREE.RepeatWrapping; s.map.repeat.set(ROOM.w / 6, ROOM.d / 6);
  return s.map;
}

/** A colour made darker, for worn dungeon rugs. */
const shade_ = (hex, k) => `#${new THREE.Color(hex).multiplyScalar(k ** 2.2).getHexString()}`;

function skyline() {
  const s = sheet(1024, 512);
  s.paint((c, W, H) => {
    const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#8cc7ea'); g.addColorStop(0.7, '#d8eef4'); g.addColorStop(1, '#fbeed3'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const [color, low, high] of [['#a9cbd6', 90, 210], ['#7fa9b6', 50, 150]]) { c.fillStyle = color; for (let x = -20; x < W;) { const w = 34 + rnd() * 70, h = low + rnd() * (high - low); c.fillRect(x, H - h, w, h); x += w + rnd() * 14; } }
  });
  return s;
}

/** Many copies of one shape in a single draw call. */
function copies(scene, geometry, material, spots, shadow = true) {
  const m = new THREE.InstancedMesh(geometry, material, spots.length); const o = new THREE.Object3D();
  spots.forEach(([x, y, z, ry = 0, s = 1], i) => { o.position.set(x, y, z); o.rotation.set(0, ry, 0); o.scale.setScalar(s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
  m.castShadow = shadow; m.receiveShadow = true; scene.add(m); return m;
}

/** One flat side of a room: wall, and skirting along the foot of it, with a real gap if there is a `hole` [from, to, high]. `way` is which way it faces, `at` how far
 * along that way it stands, and `from` and `to` run along x or z. Wallpaper lines up with the main room's, whichever shape is cut out. */
function side({ way, at, from, to, high = ROOM.h, hole, middle = 0, long = ROOM.w, repeat }, put) {
  const flat = way === 0 || way === Math.PI, flip = way === 0 || way < 0 ? 1 : -1, off = way === 0 || way === Math.PI / 2 ? 0.04 : -0.04;
  const piece = (a, b, low, top, kind, out = 0) => {
    if (b - a < 0.001) return; const g = new THREE.PlaneGeometry(b - a, top - low), m = (a + b) / 2, p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) { const along = p.getX(i) + flip * (m - middle) + long / 2; uv.setXY(i, repeat ? along / 7 : along / long, (p.getY(i) + (low + top) / 2) / ROOM.h); }
    put(kind, g, flat ? m : at + out, (low + top) / 2, flat ? at + out : m, way);
  };
  for (const [a, b] of hole ? [[from, hole[0]], [hole[1], to]] : [[from, to]]) { piece(a, b, 0, high, 'wall'); piece(a, b, 0, 0.32, 'trim', off); }
  if (hole) piece(hole[0], hole[1], hole[2], high, 'wall');
}

export function buildWorld(scene) {
  const den = is('gaming'), matt = den && mat('#2a332d', { roughness: 0.55 }), shell = den && mat('#1c231f', { roughness: 0.6 });
  const fab = is('fab'), steelTop = fab && mat('#ffffff', { map: brushed(72), metalness: 0.3, roughness: 0.4 }), iron = fab && mat('#343b41', { metalness: 0.35, roughness: 0.5 });
  const dungeon = is('dungeon'), old = dungeon && dull('#ffffff', { map: timber(27) }), dark = dungeon && dull('#ffffff', { map: timber(17, 9) }), rusty = dungeon && mat('#3d3b45', { metalness: 0.6, roughness: 0.5 });
  const blocks = []; // things you can't walk through: [minX, maxX, minZ, maxZ]
  const add = (geometry, material, x, y, z, { ry = 0, rx = 0, cast = true, receive = true } = {}) => { const m = new THREE.Mesh(geometry, material); m.position.set(x, y, z); m.rotation.set(rx, ry, 0); m.castShadow = cast; m.receiveShadow = receive; scene.add(m); return m; };
  const box = (w, h, d, r = 0.05, round = 3) => new THREE.RoundedBoxGeometry(w, h, d, round, Math.min(r, w / 2.1, h / 2.1, d / 2.1));

  // ---- shell. Walls and ceiling only face inwards, so looking in from above they vanish.
  const times = den ? hexFloor.times(ROOM.w, ROOM.d) : dungeon || fab ? [ROOM.w / 7, ROOM.d / 7] : [1, 1], ground = dungeon ? dull('#ffffff', { map: stone(6, 5, 31), roughness: 0.95 }) : fab ? mat('#ffffff', { map: concrete(), roughness: 0.75 }) : den ? mat('#ffffff', { map: hexFloor(), roughness: 0.6 }) : mat('#ffffff', { map: planks(), roughness: 0.7 });
  add(tiled(new THREE.PlaneGeometry(ROOM.w, ROOM.d), ...times), ground, 0, 0, 0, { rx: -Math.PI / 2, cast: false });
  add(new THREE.PlaneGeometry(400, 400), mat(dungeon ? '#17131f' : den ? '#060807' : '#8fb3ad', { roughness: 1 }), 0, -0.3, 0, { rx: -Math.PI / 2, cast: false });
  const wall = dungeon ? dull('#ffffff', { map: stone(8, 4, 36, 23), roughness: 0.95 }) : fab ? mat('#ffffff', { map: blockwork(), roughness: 0.9 }) : den ? mat('#ffffff', { map: panels(), roughness: 0.85 }) : mat('#2f6a69', { roughness: 0.95 }), trim = mat(dungeon ? '#211d28' : fab ? '#22292e' : den ? '#0b0e0c' : '#16393a');
  for (const [w, x, z, ry] of [[ROOM.w, 0, -Z, 0], [ROOM.d, -X, 0, Math.PI / 2], [ROOM.d, X, 0, -Math.PI / 2]]) {
    add(dungeon || fab || den ? tiled(new THREE.PlaneGeometry(w, ROOM.h), w / 7, 1) : new THREE.PlaneGeometry(w, ROOM.h), wall, x, ROOM.h / 2, z, { ry, cast: false });
    const inX = x ? Math.sign(-x) * 0.04 : 0, inZ = z ? Math.sign(-z) * 0.04 : 0;
    add(new THREE.PlaneGeometry(w, 0.32), trim, x + inX, 0.16, z + inZ, { ry, cast: false });
  }
  const run = (o, put) => side({ repeat: dungeon || fab || den, ...o }, put), gap = [DOORWAY.x - DOORWAY.w / 2, DOORWAY.x + DOORWAY.w / 2, DOORWAY.h];
  run({ way: Math.PI, at: Z, from: -X, to: X, hole: gap }, (kind, g, x, y, z, ry) => add(g, kind === 'wall' ? wall : trim, x, y, z, { ry, cast: false })); // the wall with the lift has a doorway in it
  const ceiling = new THREE.MeshBasicMaterial({ color: dungeon ? '#120e14' : fab ? '#98a3a9' : den ? '#101512' : '#dfe9e6' }); add(new THREE.PlaneGeometry(ROOM.w, ROOM.d), ceiling, 0, ROOM.h, 0, { rx: Math.PI / 2, cast: false });
  const overhead = new THREE.Group(); scene.add(overhead); // signs and lamps, tucked away in the view from above

  // ---- windows, with sunlight falling on the floor beside them
  if (!dungeon) {
  const view = glass((den ? night() : skyline()).map), frame = shell || mat('#f3f1ea'), sun = new THREE.MeshBasicMaterial({ color: '#ffe7b0', transparent: true, opacity: 0.2, depthWrite: false });
  const window_ = (x, z, ry, w = 5) => {
    const g = new THREE.Group(); g.position.set(x, 3.3, z); g.rotation.y = ry; scene.add(g);
    g.add(new THREE.Mesh(new THREE.PlaneGeometry(w, 3.8), view));
    for (const [fw, fh, fx, fy] of [[w + 0.24, 0.16, 0, 1.92], [w + 0.4, 0.2, 0, -1.94], [0.16, 3.9, -w / 2, 0], [0.16, 3.9, w / 2, 0], [0.09, 3.8, 0, 0]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(fw, fh, 0.16), frame); b.position.set(fx, fy, 0.05); g.add(b); }
  };
  for (const z of [-1.4, 4.6, 10.6, 15.2]) if (z < 15) window_(X - 0.03, z, -Math.PI / 2);
  for (const x of [-18.5, -12, 12, 18.5]) window_(x, Z - 0.03, Math.PI);
  sunshine(sun); if (!den) for (const z of [-1.4, 4.6, 10.6]) { const p = new THREE.Shape(); p.moveTo(0, 0); p.lineTo(3.8, 1.5); p.lineTo(3.8, 6); p.lineTo(0, 4.5); add(new THREE.ShapeGeometry(p), sun, X - 0.6, 0.03, z + 2, { rx: -Math.PI / 2, cast: false, receive: false }).rotation.z = Math.PI; }
  }

  // ---- the lift everyone arrives by
  const steel = old || matt || mat('#c4d0cf', { metalness: 0.55, roughness: 0.35 });
  add(box(4.6, 4.2, 0.3), shell || mat(dungeon ? '#4d4957' : '#f3f1ea'), 0, 2.1, Z - 0.1); if (dungeon) for (const s of [-1, 1]) { for (const y of [0.75, 1.9, 3.05]) add(new THREE.BoxGeometry(1.8, 0.16, 0.05), rusty, s * 0.95, y, Z - 0.38, { cast: false }); add(new THREE.TorusGeometry(0.15, 0.03, 8, 20), rusty, s * 0.3, 1.6, Z - 0.42, { cast: false }); } for (const s of [-1, 1]) add(box(1.86, 3.6, 0.12, 0.02), steel, s * 0.95, 1.85, Z - 0.3, { cast: false });
  if (fab) for (let i = 0; i < 17; i++) add(new THREE.CylinderGeometry(0.07, 0.07, 3.76, 8, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2 * 0), steel, 0, 0.16 + i * 0.212, Z - 0.36, { rx: Math.PI, cast: false }); // a roller shutter
  const plate = sheet(512, 128); plate.paint((c, W, H) => { c.fillStyle = dungeon ? '#2a1a0e' : den ? '#0b100c' : '#16393a'; c.fillRect(0, 0, W, H); c.fillStyle = den ? GREEN : '#ffe7b0'; c.font = `84px ${FONT.hand}`; c.textAlign = 'center'; c.fillText('Way in', W / 2, 92); });
  add(new THREE.PlaneGeometry(1.72, 0.43), plate.material, 0, 3.94, Z - 0.26, { ry: Math.PI, cast: false });
  // the clock above it tells you how much of your 5-hour limit has gone, rather than the time
  const usage = sheet(640, 640), brass = den ? mat('#2b372e', { metalness: 0.5, roughness: 0.35 }) : mat('#d9a53a', { metalness: 0.55, roughness: 0.35 }); usage.mesh = add(new THREE.CircleGeometry(1, 64), usage.material, 0, 5.42, Z - 0.19, { ry: Math.PI, cast: false }); usage.mesh.userData.open = { type: 'usage' };
  add(new THREE.TorusGeometry(1.03, 0.075, 16, 72), brass, 0, 5.42, Z - 0.17); add(new THREE.CylinderGeometry(1.06, 1.06, 0.16, 64), brass, 0, 5.42, Z - 0.1, { rx: Math.PI / 2, cast: false });

  // ---- the button beside it, which opens the menu of themes
  const face_ = sheet(512, 512); face_.paint((c, W, H) => {
    c.fillStyle = dungeon ? '#3a2514' : den ? '#0f1411' : '#16393a'; c.fillRect(0, 0, W, H); c.strokeStyle = dungeon ? '#8a6a3a' : den ? '#2b6126' : '#ffe7b0'; c.lineWidth = 10; c.strokeRect(14, 14, W - 28, H - 28); c.textAlign = 'center'; c.fillStyle = den ? '#e8f1e6' : '#ffe7b0'; c.font = `74px ${FONT.hand}`; c.fillText('Change theme', W / 2, 98);
    c.font = `30px ${FONT.text}`; c.fillStyle = '#e8dcc0'; c.fillText(`This one: ${theme().name}`, W / 2, 428); c.font = `700 30px ${FONT.text}`; c.fillText('Press to choose another', W / 2, 470);
  });
  const opens = { type: 'theme' }, plaque_ = add(new THREE.PlaneGeometry(1.4, 1.4), face_.material, 3.3, 2.15, Z - 0.135, { ry: Math.PI, cast: false }), knob = add(new THREE.CylinderGeometry(0.25, 0.27, 0.16, 36), mat(den ? '#2b6126' : '#c93a28', { roughness: 0.35, emissive: den ? GREEN : '#c93a28', emissiveIntensity: 0.25 }), 3.3, 2.16, Z - 0.21, { rx: Math.PI / 2 });
  add(box(1.52, 1.52, 0.12), dungeon ? dark : shell || mat('#f3f1ea'), 3.3, 2.15, Z - 0.07); add(new THREE.TorusGeometry(0.29, 0.035, 10, 40), dungeon ? rusty : brass, 3.3, 2.16, Z - 0.15); plaque_.userData.open = knob.userData.open = opens;

  // ---- the tablets that choose what is outside: one on the other side of the lift, and one between two windows
  const pad = sheet(768, 576), pads = [[-3.15, 2.15, Z - 0.075, Math.PI]]; if (!dungeon) pads.push([X - 0.075, 2.15, 1.6, -Math.PI / 2]);
  const tablets = pads.map(([x, y, z, ry]) => { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; const back = new THREE.Mesh(box(1.12, 0.86, 0.07, 0.03), mat('#1b2226', { roughness: 0.4 })), front = new THREE.Mesh(new THREE.PlaneGeometry(1.02, 0.765), pad.material); front.position.z = 0.04; front.userData.open = { type: 'scenery' }; g.add(back, front); scene.add(g); return front; });
  face(pad);

  // ---- departments: a carpet, a sign and four desks each
  const signs = {}, desks = [], links = [];
  for (const [id, d] of Object.entries(DEPTS)) {
    const [side, row] = PLACE[id], cx = side * SIDE, z = ROWS[row];
    const rug = sheet(1400, 540); rug.paint((c, W, H) => { c.clearRect(0, 0, W, H); if (den) { mat_(c, W, H, d, `76px ${FONT.hand}`); return; } if (fab) { c.lineWidth = 34; c.strokeStyle = '#f0b41e'; c.strokeRect(17, 17, W - 34, H - 34); c.strokeStyle = '#23282c'; c.setLineDash([46, 46]); c.lineCap = 'butt'; c.strokeRect(17, 17, W - 34, H - 34); c.setLineDash([]); c.fillStyle = d.color; c.font = `700 84px ${FONT.text}`; c.fillText(d.name.toUpperCase(), 72, H - 66); return; } // a bay marked out on the floor
      c.fillStyle = dungeon ? shade_(d.color, 0.34) : tint(d.color, 0.42); c.beginPath(); c.roundRect(0, 0, W, H, 60); c.fill(); c.strokeStyle = dungeon ? shade_(d.color, 0.75) : tint(d.color, 0.7); c.lineWidth = 9; c.beginPath(); c.roundRect(24, 24, W - 48, H - 48, 42); c.stroke(); c.fillStyle = dungeon ? '#e9dcbf' : INK; c.font = `76px ${FONT.hand}`; c.fillText(d.name, 64, H - 52); });
    add(new THREE.PlaneGeometry(14, 5.4), (dungeon ? dull : mat)('#ffffff', { map: rug.map, transparent: true, roughness: 1 }), cx, 0.014, z + 0.15, { rx: -Math.PI / 2, cast: false });
    const s = signs[id] = sheet(1024, 150); s.last = -1; s.dept = d; s.paint((c, W, H) => drawDept(c, W, H, d, 0));
    if (dungeon) { // a crooked plank on two chains
      const n = Object.keys(signs).length, lean = [0.045, -0.032, -0.05, 0.036, 0.028, -0.046][n % 6], p = add(plank(5.5, 0.9, n), [s.material, old], cx, 4.35, z - 2, { ry: lean * 0.6, cast: false }); p.rotation.z = lean; overhead.add(p);
      for (const sx of [-2.2, 2.2]) links.push(...dangle(cx + sx, z - 2, ROOM.h, 4.35 + 0.36 + sx * lean));
    } else if (fab) { // a plate with the name cut right through it, on two rods
      const p = cutPlate(5.12, 0.75, s.map); p.position.set(cx, 4.35, z - 2); scene.add(p); overhead.add(p); for (const sx of [-2.2, 2.2]) overhead.add(add(new THREE.CylinderGeometry(0.02, 0.02, ROOM.h - 4.7), trim, cx + sx, (ROOM.h + 4.7) / 2, z - 2, { cast: false }));
    } else {
    const face = new THREE.PlaneGeometry(5.1, 0.75);
    overhead.add(add(face, s.material, cx, 4.35, z - 1.96, { cast: false }), add(face, s.material, cx, 4.35, z - 2.04, { ry: Math.PI, cast: false }));
    for (const sx of [-2.2, 2.2]) overhead.add(add(new THREE.CylinderGeometry(0.02, 0.02, ROOM.h - 4.7), trim, cx + sx, (ROOM.h + 4.7) / 2, z - 2, { cast: false }));
    }
    for (let i = 0; i < 4; i++) { const p = deskAt({ dept: id, seat: i }); desks.push(p); blocks.push([p.x - 1.3, p.x + 1.3, p.z - (den ? 1.65 : 1.45), p.z + 0.62]); }
  }
  if (dungeon) overhead.add(copies(scene, new THREE.TorusGeometry(0.075, 0.022, 5, 9).scale(0.72, 1.45, 1), rusty, links, false));
  const birch = old || steelTop || matt || mat('#f1e3c8', { roughness: 0.6 }), leg = dark || iron || shell || mat('#31474b'), seat = old || iron || matt || mat('#3a5a5d'), stool = fab ? SIT - 1.08 : SIT - 0.6;
  copies(scene, dungeon ? box(2.5, 0.15, 1.2, 0.03, 1) : box(2.5, 0.09, 1.2), birch, desks.map(p => [p.x, dungeon ? 0.69 : 0.72, p.z]));
  if (dungeon) { copies(scene, new THREE.BoxGeometry(2.2, 0.12, 0.12), dark, desks.map(p => [p.x, 0.28, p.z])); copies(scene, new THREE.TorusGeometry(0.1, 0.03, 6, 12), rusty, desks.flatMap(p => [[p.x - 1.31, 0.68, p.z + 0.1], [p.x + 1.31, 0.68, p.z + 0.1]]), false); } // rings for the chains
  copies(scene, dungeon ? box(0.18, 0.64, 1.0, 0.03, 1) : box(0.09, 0.7, 1.0, 0.03), leg, desks.flatMap(p => [[p.x - 1.1, dungeon ? 0.32 : 0.35, p.z], [p.x + 1.1, dungeon ? 0.32 : 0.35, p.z]]));
  copies(scene, new THREE.CylinderGeometry(0.34, 0.4, 0.12, 28), seat, desks.map(p => [p.x, stool, p.z - 0.95])); copies(scene, new THREE.CylinderGeometry(0.07, 0.07, stool, 12), leg, desks.map(p => [p.x, stool / 2, p.z - 0.95])); copies(scene, new THREE.CylinderGeometry(0.32, 0.36, 0.05, 28), leg, desks.map(p => [p.x, 0.03, p.z - 0.95]));
  copies(scene, new THREE.CylinderGeometry(0.075, 0.065, 0.17, 18), dungeon ? mat('#8d8b94', { metalness: 0.7, roughness: 0.4 }) : den ? shell : mat('#ffffff', { roughness: 0.4 }), desks.map((p, i) => [p.x + (i % 2 ? 1.02 : -1.02), 0.85, p.z - 0.3]));

  // ---- Claude's stage and desk
  add(new THREE.CylinderGeometry(STAGE.r, STAGE.r + 0.12, STAGE.y, 72), dungeon ? dull('#ffffff', { map: stone(4, 5, 24, 31) }) : fab ? mat('#ffffff', { map: treadplate(), metalness: 0.3, roughness: 0.45 }) : shell || mat('#1c4445'), STAGE.x, STAGE.y / 2, STAGE.z); add(new THREE.RingGeometry(STAGE.r - 0.42, STAGE.r - 0.26, 72), den ? new THREE.MeshBasicMaterial({ color: '#2b6126', toneMapped: false }) : mat('#f2b632', { roughness: 0.6 }), STAGE.x, STAGE.y + 0.006, STAGE.z, { rx: -Math.PI / 2, cast: false });
  const m = deskAt(null, true);
  add(box(4.7, 0.13, 1.8), steelTop || matt || mat('#6b4a32', { roughness: 0.55 }), m.x, m.y + 0.86, m.z); for (const s of [-1, 1]) add(box(0.5, 0.82, 1.5, 0.06), iron || shell || mat('#57391f'), m.x + s * 2, m.y + 0.41, m.z);
  const throne = buildThrone(); if (den) throne.ember.color.set('#2f7a28'); throne.group.position.set(m.x, m.y, m.z - 1.9); scene.add(throne.group);
  const plaque = sheet(1100, 150); plaque.paint((c, W, H) => { const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, den ? '#1a211c' : '#f6d27a'); g.addColorStop(1, den ? '#0d120e' : '#c98f22'); c.fillStyle = g; c.fillRect(0, 0, W, H); c.strokeStyle = den ? '#2b6126' : '#7a5210'; c.lineWidth = 6; c.strokeRect(12, 12, W - 24, H - 24); c.fillStyle = den ? '#8fc285' : '#3a2506'; c.font = `96px ${FONT.hand}`; c.textAlign = 'center'; c.fillText('Lord of the Agents', W / 2, 108); });
  add(box(3, 0.45, 0.08, 0.03), shell || mat('#3a2506'), m.x, m.y + 0.6, m.z + 0.8); add(new THREE.PlaneGeometry(2.86, 0.39), plaque.material, m.x, m.y + 0.6, m.z + 0.845, { cast: false });
  blocks.push([m.x - 2.5, m.x + 2.5, m.z - 3.6, m.z + 1.05]);
  const flames = [-1, 1].map(s => { // a brazier each side
    const x = m.x + s * 3.75, z = m.z - 0.5, iron = mat('#2b2f38', { metalness: 0.5, roughness: 0.5, side: THREE.DoubleSide }); blocks.push([x - 0.35, x + 0.35, z - 0.35, z + 0.35]); if (den) return null; // tubes of light instead, from gaming.js
    if (fab) { const drum = mat('#7a4a2c', { roughness: 0.8, side: THREE.DoubleSide }); add(new THREE.CylinderGeometry(0.36, 0.36, 1, 28, 1, true), drum, x, m.y + 0.5, z); for (const y of [0.02, 0.35, 0.68, 0.99]) add(new THREE.TorusGeometry(0.365, 0.02, 8, 32), drum, x, m.y + y, z, { rx: Math.PI / 2 }); add(new THREE.CircleGeometry(0.35, 24), new THREE.MeshBasicMaterial({ color: '#ff7a24' }), x, m.y + 0.78, z, { rx: -Math.PI / 2, cast: false }); } else { add(new THREE.CylinderGeometry(0.06, 0.09, 1.1, 8), iron, x, m.y + 0.55, z); add(new THREE.CylinderGeometry(0.34, 0.4, 0.08, 8), iron, x, m.y + 0.04, z); add(new THREE.SphereGeometry(0.42, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), iron, x, m.y + 1.5, z); } // an oil drum does the same job in the fab shop
    const fire = flame(); fire.position.set(x, m.y + (fab ? 0.8 : 1.36), z); scene.add(fire); return fire;
  }).filter(Boolean);

  // ---- frames for the boards
  const alu = dark || matt || mat('#dfe7e6', { metalness: 0.4, roughness: 0.4 }); const boards = {};
  for (const [id, b] of Object.entries(BOARDS)) {
    const g = new THREE.Group(); g.position.set(...b.at); g.rotation.y = b.turn; scene.add(g);
    const s = sheet(...b.px); const face = new THREE.Mesh(new THREE.PlaneGeometry(b.w, b.h), s.material); face.position.z = 0.05; face.userData.open = { type: 'board', id }; g.add(face); boards[id] = { ...s, mesh: face };
    for (const [w, h, x, y] of [[b.w + 0.24, 0.13, 0, b.h / 2 + 0.05], [b.w + 0.24, 0.13, 0, -b.h / 2 - 0.05], [0.13, b.h + 0.2, -b.w / 2 - 0.05, 0], [0.13, b.h + 0.2, b.w / 2 + 0.05, 0]]) { const f = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.14), alu); f.position.set(x, y, 0.03); g.add(still(f)); }
    if (den) { const edge = new THREE.Mesh(new THREE.PlaneGeometry(b.w + 0.34, b.h + 0.32), new THREE.MeshBasicMaterial({ color: '#2b6126', toneMapped: false })); edge.position.z = -0.02; g.add(edge); } // a thin line of light round the frame
    const tray = new THREE.Mesh(new THREE.BoxGeometry(b.w * 0.3, 0.06, 0.26), alu); tray.position.set(0, -b.h / 2 - 0.12, 0.16); g.add(still(tray));
    (dungeon ? ['#ffffff', '#f4f1ea', '#fbf9f4', '#eeeae0'] : ['#1f63b5', '#c93a28', '#23804f']).forEach((color, i) => { const p = new THREE.Mesh(dungeon ? new THREE.CylinderGeometry(0.04, 0.048, 0.2 + (i * 7 % 4) * 0.05, 10) : new THREE.CylinderGeometry(0.035, 0.035, 0.36, 10), mat(color)); p.rotation.z = Math.PI / 2; if (dungeon) p.rotation.y = (i % 3 - 1) * 0.22; p.position.set(-0.6 + i * 0.5, -b.h / 2 - (dungeon ? 0.045 : 0.06), 0.18); g.add(still(p)); });
  }
  const sign = sheet(1500, 340, { transparent: true }); 
  // the project's name hangs over the aisle, and is woven into the mat by the lift so it reads from above too
  add(box(7.6, 0.03, 1.9, 0.01), mat(dungeon ? '#3d1a22' : fab ? '#23292d' : den ? '#0f1411' : '#1f4a4b'), 0, 0.016, 14.3, { cast: false }); add(new THREE.PlaneGeometry(7.2, 1.63), sign.material, 0, 0.034, 14.3, { rx: -Math.PI / 2, cast: false, receive: false });
  const cutSign = fab ? sheet(1700, 330, { transparent: true }) : null; // cut out of steel, rather than written on a board
  if (fab) { const p = cutPlate(8.6, 1.67, cutSign.map, 0.1); p.position.set(0, 5.35, -4.6); scene.add(p); overhead.add(p); } else
  if (dungeon) { const lean = -0.018, back = add(plank(8.9, 1.62, 11, 0.14), [new THREE.MeshBasicMaterial({ map: timber(15, 17) }), old], 0, 5.62, -4.6, { cast: false }), words = add(new THREE.PlaneGeometry(6.6, 1.5), sign.material, 0, 5.6, -4.52, { cast: false, receive: false }); back.rotation.z = words.rotation.z = lean; overhead.add(back, words); } else
  overhead.add(add(box(8.6, 1.72, 0.08), shell || mat('#1f4a4b'), 0, 5.4, -4.6, { cast: false }), add(new THREE.PlaneGeometry(7.5, 1.7), sign.material, 0, 5.36, -4.55, { cast: false, receive: false }));
  if (!dungeon) for (const sx of [-3.6, 3.6]) overhead.add(add(new THREE.CylinderGeometry(0.02, 0.02, 0.5), trim, sx, 6.4, -4.6, { cast: false }));

  // ---- plants, sofas and lamps, so it feels lived in. The dungeon has torches, barrels and cages
  const cellar = dungeon ? furnish(scene, { add, copies, blocks, overhead, wood: old, desks, throne: m }) : null, shop = fab ? fitOut(scene, { add, copies, blocks, overhead }) : null, glow = den ? fitDen(scene, { add, copies, blocks, overhead, desks, throne: m }) : null;
  if (!dungeon && !fab && !den) {
  const pot = mat('#e9e2d2'), leaf = mat('#3f8f5f', { roughness: 0.9 }), green = [[-X + 1.1, -Z + 1.1], [X - 1.1, -Z + 1.1], [X - 1.1, Z - 1.1], [-X + 1.1, Z - 1.1], [-6.25, -Z + 0.62], [6.25, -Z + 0.62], [X - 1, 7.7], [-3.7, 16.9], [5.1, 16.9]];
  copies(scene, new THREE.CylinderGeometry(0.42, 0.32, 0.7, 24), pot, green.map(([x, z]) => [x, 0.35, z]));
  const blade = new THREE.SphereGeometry(0.5, 14, 10); blade.scale(0.32, 1.5, 0.12); blade.translate(0, 0.62, 0);
  copies(scene, blade, leaf, green.flatMap(([x, z], i) => Array.from({ length: 9 }, (_, k) => [x + Math.cos(k * 2.4 + i) * 0.17, 0.75, z + Math.sin(k * 2.4 + i) * 0.17, k * 2.4 + i, 0.72 + ((k * 7 + i) % 5) * 0.1])));
  for (const [x, z] of green) blocks.push([x - 0.45, x + 0.45, z - 0.45, z + 0.45]);
  const sofa = mat('#d9704f', { roughness: 1 });
  for (const s of [-1, 1]) { const x = s * 19.6; add(box(1.1, 0.5, 3, 0.18), sofa, x, 0.42, 14.2); add(box(0.4, 1, 3, 0.16), sofa, x + s * 0.55, 0.78, 14.2); add(new THREE.CylinderGeometry(0.62, 0.62, 0.06, 36), birch, x - s * 1.7, 0.46, 14.2); add(new THREE.CylinderGeometry(0.06, 0.06, 0.44, 12), leg, x - s * 1.7, 0.22, 14.2); blocks.push([x - 0.8, x + 0.85, 12.6, 15.8, 0.68], [x - s * 1.7 - 0.6, x - s * 1.7 + 0.6, 13.6, 14.8, 0.5]); }
  const shade = new THREE.CylinderGeometry(0.16, 0.62, 0.42, 32, 1, true), bulb = new THREE.MeshBasicMaterial({ color: '#fff3cf' });
  for (const [id, d] of Object.entries(DEPTS)) { const [side, row] = PLACE[id]; for (const dx of [-3.5, 3.5]) { const x = side * SIDE + dx, z = ROWS[row] + 1.2; overhead.add(add(shade, mat(d.color, { side: THREE.DoubleSide }), x, 5.2, z, { cast: false }), add(new THREE.SphereGeometry(0.17, 16, 12), bulb, x, 5.06, z, { cast: false }), add(new THREE.CylinderGeometry(0.018, 0.018, 1.2), trim, x, 6, z, { cast: false })); } }
  }

  const annex = buildAnnex(scene, { add, copies, blocks, overhead, wall, trim, box, ground, times, ceiling, run, dark });
  if (dungeon) join(scene); // it has far more bits and pieces than the others

  // ---- light
  if (!dungeon) scene.add(fab ? new THREE.HemisphereLight('#f6fbff', '#8d949a', 2) : den ? new THREE.HemisphereLight('#e2f0e5', '#38463c', 2.3) : new THREE.HemisphereLight('#f2fbff', '#a98e6b', 1.9));
  const day = dungeon ? new THREE.DirectionalLight('#c3b4f2', 0.8) : fab ? new THREE.DirectionalLight('#f4f8ff', 2.1) : den ? new THREE.DirectionalLight('#e6f2ea', 1.5) : new THREE.DirectionalLight('#fff0d4', 2.3); day.position.set(17, 27, 15); day.target.position.set(0, 0, -1); day.castShadow = true; day.shadow.mapSize.set(2048, 2048); day.shadow.bias = -0.0004; day.shadow.normalBias = 0.03;
  Object.assign(day.shadow.camera, { left: -30, right: 30, top: 26, bottom: -26, near: 4, far: 70 }); scene.add(day, day.target);

  /** Keeps the fires burning. */
  const flicker = t => { flames.forEach((fire, n) => dance(fire, t, n)); cellar?.flicker(t); glow?.flicker(t); annex.flicker(t); if (den) throne.ember.color.setRGB(0.04, 0.2 + Math.sin(t * 0.8) * 0.05, 0.03); else throne.ember.color.setRGB(1, 0.36 + Math.sin(t * 1.7) * 0.1, 0.06); };
  return { ...annex, boards, signs, sign, usage, blocks, overhead, throne: [throne.group], flicker, button: [knob, plaque_, ...tablets], cages: cellar?.cages || [], shop, plate: cutSign,
    /** Pushes the button in, and lets it out again. */
    press() { knob.position.z = Z - 0.15; setTimeout(() => { knob.position.z = Z - 0.21; }, 180); } };
}

/** Dark stone, tall spires and a glow in the cracks: a seat for the Lord of the Agents. */
function buildThrone() {
  const group = new THREE.Group(), ember = new THREE.MeshBasicMaterial({ color: '#ff6a10' }), piles = { stone: [], iron: [] }, glow = [], seat = THRONE - 1.02, turn = new THREE.Object3D();
  const place = (pile, g, x, y, z, rx = 0, ry = 0, rz = 0) => { turn.position.set(x, y, z); turn.rotation.set(rx, ry, rz); turn.updateMatrix(); pile.push((g.index ? g.toNonIndexed() : g).applyMatrix4(turn.matrix)); };
  const slab = (w, h, d) => new THREE.BoxGeometry(w, h, d), { stone, iron } = piles, Q = Math.PI / 4;
  place(stone, slab(4.1, 0.24, 3), 0, 0.12, -0.1); place(stone, slab(3.4, 0.24, 2.6), 0, 0.36, -0.1); // two steps up
  place(stone, new THREE.CylinderGeometry(1.42, 1.95, seat - 0.48, 4), 0, 0.48 + (seat - 0.48) / 2, 0, 0, Q); place(iron, new THREE.CylinderGeometry(1.56, 1.42, 0.16, 4), 0, seat, 0, 0, Q);
  for (const [x, h, w] of [[0, 5.75, 0.36], [0.56, 5.1, 0.32], [1.08, 4.25, 0.29], [1.54, 3.3, 0.25]]) for (const s of x ? [-1, 1] : [1]) { // spires, tallest in the middle, leaning out like a fan
    const lean = -s * x * 0.075, up = h * 0.74, z = -1.28 + x * 0.12, tilt = (y, dx = 0) => [s * x - Math.sin(lean) * y + dx, y + 0.3];
    place(x === 1.08 ? iron : stone, new THREE.CylinderGeometry(w * 0.72, w, up, 4), ...tilt(up / 2), z, 0, Q, lean); place(iron, new THREE.CylinderGeometry(w * 0.95, w * 0.72, 0.12, 4), ...tilt(up), z, 0, Q, lean); place(stone, new THREE.ConeGeometry(w * 0.74, h - up, 4), ...tilt(up + (h - up) / 2), z, 0, Q, lean);
    for (const e of [-1, 1]) place(iron, new THREE.ConeGeometry(0.06, 0.42, 4), ...tilt(up + 0.12, e * w * 0.72), z, 0, Q, lean - e * 0.35); // thorns
    place(glow, slab(0.05, h * 0.3, 0.02), ...tilt(up * 0.76), z + w * 0.57, 0, 0, lean);
  }
  for (const s of [-1, 1]) { // arms that end in claws, each holding a coal
    place(iron, slab(0.36, 0.3, 2), s * 1.36, seat + 0.42, -0.1); place(stone, slab(0.3, 0.5, 0.36), s * 1.36, seat + 0.12, 0.66);
    for (const [dx, dz] of [[-0.13, 0.1], [0.13, 0.1], [0, -0.13]]) place(iron, new THREE.ConeGeometry(0.06, 0.42, 4), s * 1.36 + dx, seat + 0.74, 0.74 + dz, dz * 1.6, Q, -dx * 1.8);
    place(glow, new THREE.SphereGeometry(0.13, 16, 12), s * 1.36, seat + 0.7, 0.74);
  }
  for (let i = -3; i <= 3; i++) place(glow, slab(0.045, 0.2 + (i * i * 5 % 3) * 0.07, 0.02), i * 0.24, 0.98 + (i % 2 ? 0.06 : -0.04), 1.265 - 0.02, -0.17, 0, (i % 3) * 0.4); // made-up runes along the front
  for (const [list, material] of [[stone, mat('#2a2d36', { roughness: 0.6, metalness: 0.2, flatShading: true })], [iron, mat('#4a5060', { roughness: 0.42, metalness: 0.55, flatShading: true })], [glow, ember]]) { const o = new THREE.Mesh(THREE.mergeGeometries(list), material); o.castShadow = material !== ember; o.receiveShadow = material !== ember; group.add(o); }
  return { group, ember };
}
