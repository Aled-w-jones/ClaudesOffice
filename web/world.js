// The building: floor, walls, departments, desks and the boards on the walls. Nothing in here changes with the work.
import * as THREE from './vendor/three.min.js';
import { DEPTS, FONT, INK, PAPER, drawDept, tint } from './draw.js';

export const ROOM = { w: 46, d: 36, h: 6.6 };
const X = ROOM.w / 2, Z = ROOM.d / 2;
const ROWS = [-2.4, 4.0, 10.4], SIDE = 9.6, SEAT_X = [-5.25, -1.75, 1.75, 5.25];
const PLACE = { planning: [-1, 0], engineering: [1, 0], research: [-1, 1], testing: [1, 1], design: [-1, 2], operations: [1, 2] };
export const STAGE = { x: 0, z: -9.4, y: 0.22, r: 5 };
export const SIT = 2.02, THRONE = 3.12; // how high the middle of a ball sits, for agents and for Claude
export const DOOR = new THREE.Vector3(0, 0, Z - 1.2);

/** Where a desk stands. Claude's is on the stage; anyone without a desk gets a stand by the entrance. */
export function deskAt(desk, main) {
  if (main) return { x: STAGE.x, y: STAGE.y, z: STAGE.z + 0.6, main: true };
  const p = PLACE[desk?.dept];
  if (p) return { x: p[0] * SIDE + SEAT_X[desk.seat % 4], y: 0, z: ROWS[p[1]] };
  const i = desk?.seat || 0, side = i % 2 ? 1 : -1; return { x: side * (4.4 + 3.3 * (Math.floor(i / 2) % 5)), y: 0, z: 15 - 2.4 * Math.floor(i / 10), stand: true };
}

export const BOARDS = {
  kanban: { w: 15.3, h: 5.1, px: [2700, 900], at: [-14.35, 3.5, -Z + 0.09], turn: 0, name: 'Kanban' },
  team: { w: 15.3, h: 5.1, px: [2700, 900], at: [14.35, 3.5, -Z + 0.09], turn: 0, name: 'Who does what' },
  shots: { w: 11.6, h: 5.1, px: [2320, 1020], at: [0, 3.5, -Z + 0.09], turn: 0, name: 'Screenshots', behindClaude: true },
  context: { w: 11, h: 5.19, px: [2120, 1000], at: [-X + 0.09, 3.5, 11.6], turn: Math.PI / 2, name: 'C4: context' },
  containers: { w: 11, h: 5.19, px: [2120, 1000], at: [-X + 0.09, 3.5, 0], turn: Math.PI / 2, name: 'C4: containers' },
  components: { w: 11, h: 5.19, px: [2120, 1000], at: [-X + 0.09, 3.5, -11.6], turn: Math.PI / 2, name: 'C4: components' },
  messages: { w: 11, h: 5.19, px: [2120, 1000], at: [X - 0.09, 3.5, -11.6], turn: -Math.PI / 2, name: 'Messages' },
};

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

export function buildWorld(scene) {
  const blocks = []; // things you can't walk through: [minX, maxX, minZ, maxZ]
  const add = (geometry, material, x, y, z, { ry = 0, rx = 0, cast = true, receive = true } = {}) => { const m = new THREE.Mesh(geometry, material); m.position.set(x, y, z); m.rotation.set(rx, ry, 0); m.castShadow = cast; m.receiveShadow = receive; scene.add(m); return m; };
  const box = (w, h, d, r = 0.05) => new THREE.RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.1, h / 2.1, d / 2.1));

  // ---- shell. Walls and ceiling only face inwards, so looking in from above they vanish.
  add(new THREE.PlaneGeometry(ROOM.w, ROOM.d), mat('#ffffff', { map: planks(), roughness: 0.7 }), 0, 0, 0, { rx: -Math.PI / 2, cast: false });
  add(new THREE.PlaneGeometry(400, 400), mat('#8fb3ad', { roughness: 1 }), 0, -0.3, 0, { rx: -Math.PI / 2, cast: false });
  const wall = mat('#2f6a69', { roughness: 0.95 }), trim = mat('#16393a');
  for (const [w, x, z, ry] of [[ROOM.w, 0, -Z, 0], [ROOM.w, 0, Z, Math.PI], [ROOM.d, -X, 0, Math.PI / 2], [ROOM.d, X, 0, -Math.PI / 2]]) {
    add(new THREE.PlaneGeometry(w, ROOM.h), wall, x, ROOM.h / 2, z, { ry, cast: false });
    const inX = x ? Math.sign(-x) * 0.04 : 0, inZ = z ? Math.sign(-z) * 0.04 : 0;
    add(new THREE.PlaneGeometry(w, 0.32), trim, x + inX, 0.16, z + inZ, { ry, cast: false });
  }
  add(new THREE.PlaneGeometry(ROOM.w, ROOM.d), new THREE.MeshBasicMaterial({ color: '#dfe9e6' }), 0, ROOM.h, 0, { rx: Math.PI / 2, cast: false });
  const overhead = new THREE.Group(); scene.add(overhead); // signs and lamps, tucked away in the view from above

  // ---- windows, with sunlight falling on the floor beside them
  const view = skyline(), frame = mat('#f3f1ea'), sun = new THREE.MeshBasicMaterial({ color: '#ffe7b0', transparent: true, opacity: 0.2, depthWrite: false });
  const window_ = (x, z, ry, w = 5) => {
    const g = new THREE.Group(); g.position.set(x, 3.3, z); g.rotation.y = ry; scene.add(g);
    g.add(new THREE.Mesh(new THREE.PlaneGeometry(w, 3.8), view.material));
    for (const [fw, fh, fx, fy] of [[w + 0.24, 0.16, 0, 1.92], [w + 0.4, 0.2, 0, -1.94], [0.16, 3.9, -w / 2, 0], [0.16, 3.9, w / 2, 0], [0.09, 3.8, 0, 0]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(fw, fh, 0.16), frame); b.position.set(fx, fy, 0.05); g.add(b); }
  };
  for (const z of [-1.4, 4.6, 10.6, 15.2]) if (z < 15) window_(X - 0.03, z, -Math.PI / 2);
  for (const x of [-18.5, -12, 12, 18.5]) window_(x, Z - 0.03, Math.PI);
  for (const z of [-1.4, 4.6, 10.6]) { const p = new THREE.Shape(); p.moveTo(0, 0); p.lineTo(3.8, 1.5); p.lineTo(3.8, 6); p.lineTo(0, 4.5); add(new THREE.ShapeGeometry(p), sun, X - 0.6, 0.03, z + 2, { rx: -Math.PI / 2, cast: false, receive: false }).rotation.z = Math.PI; }

  // ---- the lift everyone arrives by
  const steel = mat('#c4d0cf', { metalness: 0.55, roughness: 0.35 });
  add(box(4.6, 4.2, 0.3), mat('#f3f1ea'), 0, 2.1, Z - 0.1); for (const s of [-1, 1]) add(box(1.86, 3.6, 0.12, 0.02), steel, s * 0.95, 1.85, Z - 0.3, { cast: false });
  const plate = sheet(512, 128); plate.paint((c, W, H) => { c.fillStyle = '#16393a'; c.fillRect(0, 0, W, H); c.fillStyle = '#ffe7b0'; c.font = `84px ${FONT.hand}`; c.textAlign = 'center'; c.fillText('Way in', W / 2, 92); });
  add(new THREE.PlaneGeometry(1.72, 0.43), plate.material, 0, 3.94, Z - 0.26, { ry: Math.PI, cast: false });
  // the clock above it tells you how much of your 5-hour limit has gone, rather than the time
  const usage = sheet(640, 640), brass = mat('#d9a53a', { metalness: 0.55, roughness: 0.35 }); usage.mesh = add(new THREE.CircleGeometry(1, 64), usage.material, 0, 5.42, Z - 0.19, { ry: Math.PI, cast: false }); usage.mesh.userData.open = { type: 'usage' };
  add(new THREE.TorusGeometry(1.03, 0.075, 16, 72), brass, 0, 5.42, Z - 0.17); add(new THREE.CylinderGeometry(1.06, 1.06, 0.16, 64), brass, 0, 5.42, Z - 0.1, { rx: Math.PI / 2, cast: false });

  // ---- departments: a carpet, a sign and four desks each
  const signs = {}, desks = [];
  for (const [id, d] of Object.entries(DEPTS)) {
    const [side, row] = PLACE[id], cx = side * SIDE, z = ROWS[row];
    const rug = sheet(1400, 540); rug.paint((c, W, H) => { c.clearRect(0, 0, W, H); c.fillStyle = tint(d.color, 0.42); c.beginPath(); c.roundRect(0, 0, W, H, 60); c.fill(); c.strokeStyle = tint(d.color, 0.7); c.lineWidth = 9; c.beginPath(); c.roundRect(24, 24, W - 48, H - 48, 42); c.stroke(); c.fillStyle = INK; c.font = `76px ${FONT.hand}`; c.fillText(d.name, 64, H - 52); });
    add(new THREE.PlaneGeometry(14, 5.4), mat('#ffffff', { map: rug.map, transparent: true, roughness: 1 }), cx, 0.014, z + 0.15, { rx: -Math.PI / 2, cast: false });
    const s = signs[id] = sheet(1024, 150); s.last = -1; s.dept = d; s.paint((c, W, H) => drawDept(c, W, H, d, 0));
    const face = new THREE.PlaneGeometry(5.1, 0.75);
    overhead.add(add(face, s.material, cx, 4.35, z - 1.96, { cast: false }), add(face, s.material, cx, 4.35, z - 2.04, { ry: Math.PI, cast: false }));
    for (const sx of [-2.2, 2.2]) overhead.add(add(new THREE.CylinderGeometry(0.02, 0.02, ROOM.h - 4.7), trim, cx + sx, (ROOM.h + 4.7) / 2, z - 2, { cast: false }));
    for (let i = 0; i < 4; i++) { const p = deskAt({ dept: id, seat: i }); desks.push(p); blocks.push([p.x - 1.3, p.x + 1.3, p.z - 1.45, p.z + 0.62]); }
  }
  const birch = mat('#f1e3c8', { roughness: 0.6 }), leg = mat('#31474b'), seat = mat('#3a5a5d');
  copies(scene, box(2.5, 0.09, 1.2), birch, desks.map(p => [p.x, 0.72, p.z]));
  copies(scene, box(0.09, 0.7, 1.0, 0.03), leg, desks.flatMap(p => [[p.x - 1.1, 0.35, p.z], [p.x + 1.1, 0.35, p.z]]));
  copies(scene, new THREE.CylinderGeometry(0.34, 0.4, 0.12, 28), seat, desks.map(p => [p.x, SIT - 0.6, p.z - 0.95])); copies(scene, new THREE.CylinderGeometry(0.07, 0.07, SIT - 0.6, 12), leg, desks.map(p => [p.x, (SIT - 0.6) / 2, p.z - 0.95])); copies(scene, new THREE.CylinderGeometry(0.32, 0.36, 0.05, 28), leg, desks.map(p => [p.x, 0.03, p.z - 0.95]));
  copies(scene, new THREE.CylinderGeometry(0.075, 0.065, 0.17, 18), mat('#ffffff', { roughness: 0.4 }), desks.map((p, i) => [p.x + (i % 2 ? 1.02 : -1.02), 0.85, p.z - 0.3]));

  // ---- Claude's stage and desk
  add(new THREE.CylinderGeometry(STAGE.r, STAGE.r + 0.12, STAGE.y, 72), mat('#1c4445'), STAGE.x, STAGE.y / 2, STAGE.z); add(new THREE.RingGeometry(STAGE.r - 0.42, STAGE.r - 0.26, 72), mat('#f2b632', { roughness: 0.6 }), STAGE.x, STAGE.y + 0.006, STAGE.z, { rx: -Math.PI / 2, cast: false });
  const m = deskAt(null, true);
  add(box(4.7, 0.13, 1.8), mat('#6b4a32', { roughness: 0.55 }), m.x, m.y + 0.86, m.z); for (const s of [-1, 1]) add(box(0.5, 0.82, 1.5, 0.06), mat('#57391f'), m.x + s * 2, m.y + 0.41, m.z);
  const throne = buildThrone(); throne.group.position.set(m.x, m.y, m.z - 1.9); scene.add(throne.group);
  const plaque = sheet(1100, 150); plaque.paint((c, W, H) => { const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#f6d27a'); g.addColorStop(1, '#c98f22'); c.fillStyle = g; c.fillRect(0, 0, W, H); c.strokeStyle = '#7a5210'; c.lineWidth = 6; c.strokeRect(12, 12, W - 24, H - 24); c.fillStyle = '#3a2506'; c.font = `96px ${FONT.hand}`; c.textAlign = 'center'; c.fillText('Lord of the Agents', W / 2, 108); });
  add(box(3, 0.45, 0.08, 0.03), mat('#3a2506'), m.x, m.y + 0.6, m.z + 0.8); add(new THREE.PlaneGeometry(2.86, 0.39), plaque.material, m.x, m.y + 0.6, m.z + 0.845, { cast: false });
  blocks.push([m.x - 2.5, m.x + 2.5, m.z - 3.6, m.z + 1.05]);
  const flames = [-1, 1].map(s => { // a brazier each side
    const x = m.x + s * 3.75, z = m.z - 0.5, iron = mat('#2b2f38', { metalness: 0.5, roughness: 0.5, side: THREE.DoubleSide }); blocks.push([x - 0.35, x + 0.35, z - 0.35, z + 0.35]);
    add(new THREE.CylinderGeometry(0.06, 0.09, 1.1, 8), iron, x, m.y + 0.55, z); add(new THREE.CylinderGeometry(0.34, 0.4, 0.08, 8), iron, x, m.y + 0.04, z); add(new THREE.SphereGeometry(0.42, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), iron, x, m.y + 1.5, z);
    const fire = new THREE.Group(); fire.position.set(x, m.y + 1.36, z); scene.add(fire); for (const [r, h, color, o] of [[0.33, 1.05, '#ff5a14', 0.75], [0.23, 0.78, '#ff9c2f', 0.85], [0.13, 0.5, '#ffe9a0', 1]]) { const f = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 14).applyMatrix4(new THREE.Matrix4().makeScale(1, h / r / 2, 1)).translate(0, h / 2, 0), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: o, depthWrite: false })); const p = f.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 - Math.max(0, p.getY(i) / h - 0.3) * 1.25; p.setX(i, p.getX(i) * Math.max(0.03, k)); p.setZ(i, p.getZ(i) * Math.max(0.03, k)); } fire.add(f); } return fire;
  });

  // ---- frames for the boards
  const alu = mat('#dfe7e6', { metalness: 0.4, roughness: 0.4 }); const boards = {};
  for (const [id, b] of Object.entries(BOARDS)) {
    const g = new THREE.Group(); g.position.set(...b.at); g.rotation.y = b.turn; scene.add(g);
    const s = sheet(...b.px); const face = new THREE.Mesh(new THREE.PlaneGeometry(b.w, b.h), s.material); face.position.z = 0.05; face.userData.open = { type: 'board', id }; g.add(face); boards[id] = { ...s, mesh: face };
    for (const [w, h, x, y] of [[b.w + 0.24, 0.13, 0, b.h / 2 + 0.05], [b.w + 0.24, 0.13, 0, -b.h / 2 - 0.05], [0.13, b.h + 0.2, -b.w / 2 - 0.05, 0], [0.13, b.h + 0.2, b.w / 2 + 0.05, 0]]) { const f = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.14), alu); f.position.set(x, y, 0.03); g.add(f); }
    const tray = new THREE.Mesh(new THREE.BoxGeometry(b.w * 0.3, 0.06, 0.26), alu); tray.position.set(0, -b.h / 2 - 0.12, 0.16); g.add(tray);
    ['#1f63b5', '#c93a28', '#23804f'].forEach((color, i) => { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.36, 10), mat(color)); p.rotation.z = Math.PI / 2; p.position.set(-0.6 + i * 0.5, -b.h / 2 - 0.06, 0.18); g.add(p); });
  }
  const sign = sheet(1500, 340, { transparent: true }); 
  // the project's name hangs over the aisle, and is woven into the mat by the lift so it reads from above too
  add(box(7.6, 0.03, 1.9, 0.01), mat('#1f4a4b'), 0, 0.016, 14.3, { cast: false }); add(new THREE.PlaneGeometry(7.2, 1.63), sign.material, 0, 0.034, 14.3, { rx: -Math.PI / 2, cast: false, receive: false });
  overhead.add(add(box(8.6, 1.72, 0.08), mat('#1f4a4b'), 0, 5.4, -4.6, { cast: false }), add(new THREE.PlaneGeometry(7.5, 1.7), sign.material, 0, 5.36, -4.55, { cast: false, receive: false }));
  for (const sx of [-3.6, 3.6]) overhead.add(add(new THREE.CylinderGeometry(0.02, 0.02, 0.5), trim, sx, 6.4, -4.6, { cast: false }));

  // ---- plants, sofas and lamps, so it feels lived in
  const pot = mat('#e9e2d2'), leaf = mat('#3f8f5f', { roughness: 0.9 }), green = [[-X + 1.1, -Z + 1.1], [X - 1.1, -Z + 1.1], [X - 1.1, Z - 1.1], [-X + 1.1, Z - 1.1], [-6.25, -Z + 0.62], [6.25, -Z + 0.62], [X - 1, 1.7], [X - 1, 7.7], [-3.4, 16.9], [3.4, 16.9]];
  copies(scene, new THREE.CylinderGeometry(0.42, 0.32, 0.7, 24), pot, green.map(([x, z]) => [x, 0.35, z]));
  const blade = new THREE.SphereGeometry(0.5, 14, 10); blade.scale(0.32, 1.5, 0.12); blade.translate(0, 0.62, 0);
  copies(scene, blade, leaf, green.flatMap(([x, z], i) => Array.from({ length: 9 }, (_, k) => [x + Math.cos(k * 2.4 + i) * 0.17, 0.75, z + Math.sin(k * 2.4 + i) * 0.17, k * 2.4 + i, 0.72 + ((k * 7 + i) % 5) * 0.1])));
  for (const [x, z] of green) blocks.push([x - 0.45, x + 0.45, z - 0.45, z + 0.45]);
  const sofa = mat('#d9704f', { roughness: 1 });
  for (const s of [-1, 1]) { const x = s * 19.6; add(box(1.1, 0.5, 3, 0.18), sofa, x, 0.42, 14.2); add(box(0.4, 1, 3, 0.16), sofa, x + s * 0.55, 0.78, 14.2); add(new THREE.CylinderGeometry(0.62, 0.62, 0.06, 36), birch, x - s * 1.7, 0.46, 14.2); add(new THREE.CylinderGeometry(0.06, 0.06, 0.44, 12), leg, x - s * 1.7, 0.22, 14.2); blocks.push([x - 0.8, x + 0.85, 12.6, 15.8, 0.68], [x - s * 1.7 - 0.6, x - s * 1.7 + 0.6, 13.6, 14.8, 0.5]); }
  const shade = new THREE.CylinderGeometry(0.16, 0.62, 0.42, 32, 1, true), bulb = new THREE.MeshBasicMaterial({ color: '#fff3cf' });
  for (const [id, d] of Object.entries(DEPTS)) { const [side, row] = PLACE[id]; for (const dx of [-3.5, 3.5]) { const x = side * SIDE + dx, z = ROWS[row] + 1.2; overhead.add(add(shade, mat(d.color, { side: THREE.DoubleSide }), x, 5.2, z, { cast: false }), add(new THREE.SphereGeometry(0.17, 16, 12), bulb, x, 5.06, z, { cast: false }), add(new THREE.CylinderGeometry(0.018, 0.018, 1.2), trim, x, 6, z, { cast: false })); } }

  // ---- light
  scene.add(new THREE.HemisphereLight('#f2fbff', '#a98e6b', 1.9));
  const day = new THREE.DirectionalLight('#fff0d4', 2.3); day.position.set(17, 27, 15); day.target.position.set(0, 0, -1); day.castShadow = true; day.shadow.mapSize.set(2048, 2048); day.shadow.bias = -0.0004; day.shadow.normalBias = 0.03;
  Object.assign(day.shadow.camera, { left: -30, right: 30, top: 26, bottom: -26, near: 4, far: 70 }); scene.add(day, day.target);

  /** Keeps the fires burning. */
  const flicker = t => { flames.forEach((fire, n) => fire.children.forEach((f, i) => { const k = t * (7 + i * 2) + n * 2 + i; f.scale.set(1 + Math.sin(k * 1.3) * 0.09, 1 + Math.sin(k) * 0.14 + Math.sin(k * 2.7) * 0.08, 1 + Math.cos(k) * 0.09); f.rotation.y = k * 0.3; })); throne.ember.color.setRGB(1, 0.36 + Math.sin(t * 1.7) * 0.1, 0.06); };
  return { boards, signs, sign, usage, blocks, overhead, throne: [throne.group], flicker };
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
