// The gaming den: matt black, with soft green light along the edges of things. world.js puts these in when that theme is on.
// Also the headsets everyone wears there. The boards' and papers' dark colours are in draw.js, and the menus' are in style.css.
import * as THREE from './vendor/three.min.js';
import { DOORWAY, ROOM } from './room.js';
import { SIT, STAGE, sheet } from './world.js';

export const GREEN = '#58a34c', STRIP = '#2b6b26'; // what is written or worn, and the long strips of light, which are dimmer because there are so many
const X = ROOM.w / 2, Z = ROOM.d / 2;
const mat = (color, more = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...more }), lit = color => new THREE.MeshBasicMaterial({ color, toneMapped: false });
const dice = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const part = (g, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); return o; };

// ---------------------------------------------------------------- surfaces

const TILE = [1024, 887]; // six hexagons across and six down, so the edges meet
/** Black rubber hexagons. Now and then a seam between them glows a little. Give it to a plane whose uvs run as many times as hexFloor.times(w, d) says. */
export function hexFloor() {
  const s = sheet(...TILE), rnd = dice(23), w = TILE[0] / 6, r = w / Math.sqrt(3), down = TILE[1] / 6;
  s.paint((c, W, H) => {
    c.fillStyle = '#0a0d0b'; c.fillRect(0, 0, W, H); const looks = Array.from({ length: 36 }, () => [rnd(), rnd()]);
    const six = (x, y, k) => { c.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i + Math.PI / 6; c.lineTo(x + Math.cos(a) * r * k, y + Math.sin(a) * r * k); } c.closePath(); };
    for (const pass of [0, 1]) for (let row = -1; row <= 6; row++) for (let i = -1; i <= 6; i++) {
      const [shade, glow] = looks[((row + 6) % 6) * 6 + (i + 6) % 6], x = (i + (Math.abs(row) % 2 ? 1 : 0.5)) * w, y = (row + 0.5) * down;
      if (!pass) { six(x, y, 0.965); c.fillStyle = `hsl(145 10% ${11 + shade * 3}%)`; c.fill(); c.lineWidth = 2; c.strokeStyle = 'rgba(210,235,214,.05)'; c.stroke(); } else if (glow > 0.86) { six(x, y, 0.985); c.lineWidth = 9; c.strokeStyle = 'rgba(80,160,70,.07)'; c.stroke(); c.lineWidth = 3; c.strokeStyle = 'rgba(88,163,76,.22)'; c.stroke(); }
    }
  });
  s.map.wrapS = s.map.wrapT = THREE.RepeatWrapping; return s.map;
}
hexFloor.times = (w, d) => [w / 7, d / (7 * TILE[1] / TILE[0])];

/** Charcoal wall panels, with the light from the strips along the top and bottom falling on them. */
export function panels() {
  const s = sheet(1024, 1024); s.paint((c, W, H) => {
    c.fillStyle = '#1e2621'; c.fillRect(0, 0, W, H);
    for (let i = 0; i < 4; i++) { const x = i * 256; c.fillStyle = i % 2 ? 'rgba(255,255,255,.012)' : 'rgba(0,0,0,.12)'; c.fillRect(x, 0, 256, H); c.fillStyle = 'rgba(0,0,0,.55)'; c.fillRect(x, 0, 5, H); c.fillStyle = 'rgba(210,235,214,.05)'; c.fillRect(x + 5, 0, 2, H); }
    for (const [from, to] of [[H, H * 0.7], [0, H * 0.18]]) { const g = c.createLinearGradient(0, from, 0, to); g.addColorStop(0, 'rgba(80,160,70,.12)'); g.addColorStop(0.35, 'rgba(80,160,70,.07)'); g.addColorStop(1, 'rgba(80,160,70,0)'); c.fillStyle = g; c.fillRect(0, 0, W, H); }
  });
  s.map.wrapS = THREE.RepeatWrapping; return s.map;
}

/** The city at night, for the windows. */
export function night() {
  const s = sheet(1024, 512), rnd = dice(11); s.paint((c, W, H) => {
    const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#050907'); g.addColorStop(0.75, '#0c1a12'); g.addColorStop(1, '#17301d'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    for (const [color, low, high, on] of [['#0d1711', 120, 260, 0.1], ['#070c09', 60, 190, 0.2]]) for (let x = -20; x < W;) {
      const w = 40 + rnd() * 74, h = low + rnd() * (high - low); c.fillStyle = color; c.fillRect(x, H - h, w, h);
      for (let wy = H - h + 10; wy < H - 8; wy += 15) for (let wx = x + 7; wx < x + w - 8; wx += 12) if (rnd() < on) { c.fillStyle = rnd() > 0.7 ? 'rgba(110,220,91,.6)' : 'rgba(226,232,206,.42)'; c.fillRect(wx, wy, 5, 7); }
      x += w + rnd() * 12;
    }
  });
  return s;
}

/** A department's patch of floor: a dark mat with a thin lit edge, and its own colour at the corners. */
export function mat_(c, W, H, d, name) {
  c.fillStyle = 'rgba(14,19,16,.94)'; c.beginPath(); c.roundRect(8, 8, W - 16, H - 16, 44); c.fill(); c.strokeStyle = 'rgba(80,160,70,.12)'; c.lineWidth = 16; c.stroke(); c.strokeStyle = 'rgba(88,163,76,.4)'; c.lineWidth = 4; c.stroke();
  c.strokeStyle = d.color; c.lineWidth = 9; c.lineCap = 'round'; for (const [x, y, sx, sy] of [[40, 40, 1, 1], [W - 40, 40, -1, 1], [40, H - 40, 1, -1], [W - 40, H - 40, -1, -1]]) { c.beginPath(); c.moveTo(x, y + sy * 62); c.lineTo(x, y + sy * 16); c.quadraticCurveTo(x, y, x + sx * 16, y); c.lineTo(x + sx * 62, y); c.stroke(); }
  c.fillStyle = '#e8f1e6'; c.font = name; c.fillText(d.name, 84, H - 66);
}

// ---------------------------------------------------------------- headsets

let kept = null; const gear = () => (kept ||= { shell: mat('#29322c', { roughness: 0.45 }), pad: mat('#0c100d', { roughness: 0.95 }), glow: lit(GREEN) });
/** A headset for a ball of radius 1. Claude's has ears. */
export function headset(main) {
  const { shell, pad, glow } = gear(), g = new THREE.Group(); g.add(part(new THREE.TorusGeometry(1.1, 0.075, 12, 56, Math.PI).scale(1, 1, 1.7), shell), part(new THREE.TorusGeometry(1.045, 0.05, 10, 40, Math.PI * 0.5).rotateZ(Math.PI * 0.25).scale(1, 1, 2), pad));
  for (const s of [-1, 1]) {
    g.add(part(new THREE.CylinderGeometry(0.31, 0.33, 0.12, 30), pad, s * 1.0, -0.02, 0, 0, 0, Math.PI / 2), part(new THREE.CylinderGeometry(0.3, 0.3, 0.16, 30), shell, s * 1.12, -0.02, 0, 0, 0, Math.PI / 2), part(new THREE.TorusGeometry(0.21, 0.025, 8, 36), glow, s * 1.205, -0.02, 0, 0, Math.PI / 2));
    if (!main) continue;
    const ear = (k, deep) => { const p = new THREE.Shape(); p.moveTo(-0.27 * k, 0); p.quadraticCurveTo(-0.2 * k, 0.32 * k, 0, 0.56 * k); p.quadraticCurveTo(0.2 * k, 0.32 * k, 0.27 * k, 0); p.closePath(); return new THREE.ExtrudeGeometry(p, { depth: deep, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 2 }).translate(0, 0, -deep / 2); };
    const a = s * 0.6, o = new THREE.Group(); o.add(part(ear(1, 0.12), shell), part(ear(0.58, 0.16), glow, 0, 0.07, 0)); o.position.set(Math.sin(a) * 1.12, Math.cos(a) * 1.12, 0); o.rotation.z = -a * 0.75; g.add(o);
  }
  const boom = new THREE.CatmullRomCurve3([[-1.12, -0.2, 0.1], [-1.02, -0.5, 0.5], [-0.62, -0.56, 0.92], [-0.36, -0.5, 1.04]].map(p => new THREE.Vector3(...p))); g.add(part(new THREE.TubeGeometry(boom, 20, 0.028, 8), shell), part(new THREE.SphereGeometry(0.075, 14, 10), pad, -0.34, -0.5, 1.05)); return g;
}

// ---------------------------------------------------------------- the furniture

/** A soft round patch of light, to lie on the floor or a wall. */
function pool() { const s = sheet(256, 256, { transparent: true }); s.paint((c, W, H) => { c.clearRect(0, 0, W, H); const g = c.createRadialGradient(128, 128, 4, 128, 128, 128); g.addColorStop(0, 'rgba(80,160,70,.26)'); g.addColorStop(0.5, 'rgba(80,160,70,.09)'); g.addColorStop(1, 'rgba(80,160,70,0)'); c.fillStyle = g; c.fillRect(0, 0, W, H); }); return new THREE.MeshBasicMaterial({ map: s.map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }); }

/** An arcade cabinet with a game on, facing the room. */
function cabinet(add, blocks, x, shell, glow) {
  const z = Z - 0.55, side = new THREE.Shape(); for (const [px, py] of [[-0.36, 0], [0.36, 0], [0.36, 0.86], [0.52, 0.95], [0.5, 1.04], [0.2, 1.12], [0.06, 1.72], [0.3, 1.82], [0.3, 2.12], [-0.36, 2.12]]) side.lineTo(px, py); side.closePath();
  const face = Math.PI; add(new THREE.ExtrudeGeometry(side, { depth: 0.92, bevelEnabled: false }).translate(0, 0, -0.46).rotateY(-Math.PI / 2), shell, x, 0, z, { ry: face });
  const game = sheet(320, 288); game.paint((c, W, H) => {
    c.fillStyle = '#050a06'; c.fillRect(0, 0, W, H); const bug = ['00100100', '01111110', '11011011', '11111111', '01011010', '10000001']; // one row of the picture to a string
    for (let r = 0; r < 3; r++) for (let i = 0; i < 6; i++) { c.fillStyle = r ? GREEN : '#cfe6ca'; bug.forEach((l, y) => [...l].forEach((on, q) => { if (+on && (r + i) % 5 !== 4) c.fillRect(24 + i * 46 + q * 4, 44 + r * 40 + y * 4, 4, 4); })); }
    c.fillStyle = '#cfe6ca'; c.fillRect(150, 196, 3, 22); c.fillRect(140, 250, 24, 7); c.fillRect(149, 243, 6, 7); c.fillStyle = '#3b7a33'; for (const q of [40, 130, 220]) c.fillRect(q, 222, 44, 10); c.font = '700 20px monospace'; c.fillStyle = GREEN; c.fillText('1UP 004770', 20, 28);
  });
  const up = Math.atan2(0.6, -0.14) - Math.PI / 2; add(new THREE.PlaneGeometry(0.78, 0.56).rotateX(-up), game.material, x, 1.425, z - 0.145, { ry: face, cast: false }); // set just clear of the slope
  const sign = sheet(384, 96); sign.paint((c, W, H) => { c.fillStyle = '#0a120b'; c.fillRect(0, 0, W, H); c.strokeStyle = GREEN; c.lineWidth = 6; c.strokeRect(6, 6, W - 12, H - 12); c.fillStyle = GREEN; c.font = '700 54px Atkinson, sans-serif'; c.textAlign = 'center'; c.fillText('TOKEN QUEST', W / 2, 67, W - 40); }); add(new THREE.PlaneGeometry(0.88, 0.24), sign.material, x, 1.97, z - 0.306, { ry: face, cast: false });
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.02, 0.8, 0.02), glow, x + s * 0.45, 0.44, z - 0.365, { cast: false }); add(new THREE.CylinderGeometry(0.014, 0.014, 0.13, 8), shell, x + 0.22, 1.1, z - 0.36); add(new THREE.SphereGeometry(0.04, 14, 10), glow, x + 0.22, 1.17, z - 0.36, { cast: false }); for (const q of [0, 0.1, 0.2]) add(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 14), glow, x - 0.05 - q, 1.065, z - 0.37, { cast: false });
  blocks.push([x - 0.5, x + 0.5, z - 0.5, Z]);
}

/** Everything in the den that isn't a desk or a board. Gives back flicker(t), which makes the lights breathe slowly. */
export function fitDen(scene, { add, copies, blocks, overhead, desks, throne }) {
  const glow = lit(STRIP), slow = lit(STRIP), dim = lit('#1a3f19'), shell = mat('#232b26'), black = mat('#171c19', { roughness: 0.75 }), soft = mat('#29322c', { roughness: 0.9 }), box = (w, h, d, r = 0.04) => new THREE.RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.1, h / 2.1, d / 2.1));

  // strips along the foot and the top of every wall
  const gap = [DOORWAY.x - DOORWAY.w / 2 - 0.16, DOORWAY.x + DOORWAY.w / 2 + 0.16]; // the low one stops either side of the way through to the corridor
  for (const [a, b] of [[-X, gap[0]], [gap[1], X]]) add(new THREE.PlaneGeometry(b - a, 0.035), glow, (a + b) / 2, 0.345, Z - 0.06, { ry: Math.PI, cast: false, receive: false });
  for (const [w, x, z, ry] of [[ROOM.w, 0, -Z + 0.06, 0], [ROOM.w, 0, Z - 0.06, Math.PI], [ROOM.d, -X + 0.06, 0, Math.PI / 2], [ROOM.d, X - 0.06, 0, -Math.PI / 2]]) for (const y of ry === Math.PI ? [ROOM.h - 0.05] : [0.345, ROOM.h - 0.05]) add(new THREE.PlaneGeometry(w, 0.035), y < 1 ? glow : dim, x, y, z, { ry, cast: false, receive: false });

  // each desk: a strip under the front edge and its light on the floor, a PC with three fans, and a gaming chair
  copies(scene, new THREE.BoxGeometry(2.36, 0.022, 0.022), slow, desks.map(p => [p.x, 0.665, p.z + 0.585]), false); const pools = copies(scene, new THREE.PlaneGeometry(3.3, 1.9).rotateX(-Math.PI / 2), pool(), desks.map(p => [p.x, 0.024, p.z + 0.55]), false); pools.receiveShadow = false; pools.renderOrder = 1; // after the mats it lies on
  copies(scene, box(0.34, 0.6, 0.72), black, desks.map(p => [p.x - 0.78, 0.33, p.z + 0.16])); copies(scene, new THREE.TorusGeometry(0.075, 0.009, 8, 28), glow, desks.flatMap(p => [0.15, 0.33, 0.51].map(y => [p.x - 0.78, y, p.z + 0.525])), false);
  copies(scene, new THREE.CylinderGeometry(0.078, 0.074, 0.03, 18), glow, desks.map((p, i) => [p.x + (i % 2 ? 1.02 : -1.02), 0.86, p.z - 0.3]), false); // a green band on the can
  copies(scene, box(0.8, 1.06, 0.13, 0.12), soft, desks.map(p => [p.x, SIT - 0.02, p.z - 1.58])); copies(scene, box(0.44, 0.2, 0.1, 0.05), black, desks.map(p => [p.x, SIT + 0.36, p.z - 1.51]));
  copies(scene, new THREE.BoxGeometry(0.026, 0.76, 0.145), slow, desks.flatMap(p => [-0.3, 0.3].map(s => [p.x + s, SIT - 0.02, p.z - 1.58])), false); copies(scene, new THREE.BoxGeometry(0.1, 0.62, 0.09), black, desks.map(p => [p.x, SIT - 0.58, p.z - 1.42]));

  // Claude's desk, and a tube of light each side of him
  add(new THREE.BoxGeometry(4.5, 0.03, 0.03), slow, throne.x, throne.y + 0.785, throne.z + 0.885, { cast: false }); add(new THREE.TorusGeometry(STAGE.r + 0.07, 0.022, 8, 96), glow, STAGE.x, 0.14, STAGE.z, { rx: Math.PI / 2, cast: false });
  for (const s of [-1, 1]) {
    const x = throne.x + s * 3.75, z = throne.z - 0.5, y = throne.y; add(new THREE.CylinderGeometry(0.3, 0.34, 0.16, 6), shell, x, y + 0.08, z); add(new THREE.CylinderGeometry(0.2, 0.24, 0.12, 6), shell, x, y + 2.42, z); add(new THREE.CylinderGeometry(0.055, 0.055, 2.2, 14), slow, x, y + 1.26, z, { cast: false });
    add(new THREE.CylinderGeometry(0.17, 0.17, 2.2, 24, 1, true), new THREE.MeshBasicMaterial({ color: GREEN, transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending }), x, y + 1.26, z, { cast: false, receive: false });
    const lamp = new THREE.PointLight(GREEN, 4, 11, 1.8); lamp.position.set(x, y + 1.6, z + 0.5); scene.add(lamp);
  }
  add(new THREE.BoxGeometry(8.5, 0.035, 0.035), glow, 0, 4.52, -4.58, { cast: false }); overhead.add(scene.children.at(-1)); // under the project's name

  // the way in: a lit frame round the doors, then honeycomb lights, and an arcade machine each side. The left ones stand closer in, clear of the way through to the corridor
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.04, 3.74, 0.03), glow, s * 1.98, 1.87, Z - 0.27, { cast: false }); add(new THREE.BoxGeometry(4, 0.04, 0.03), glow, 0, 3.72, Z - 0.27, { cast: false });
  const cells = [[0, 0, 2], [1, 0, 1], [2, 0, 0], [-1, 1, 1], [0, 1, 0], [1, 1, 2], [0, 2, 1], [1, 2, 0], [-1, 2, 2]], r = 0.47, hex = new THREE.CylinderGeometry(r * 0.94, r * 0.94, 0.05, 6).rotateX(Math.PI / 2), greens = [slow, lit('#1f4d1d'), lit('#163216')];
  for (const [s, by, play] of [[-1, 3.75, 3.95], [1, 7.1, 6.1]]) { greens.forEach((m, n) => copies(scene, hex, m, cells.filter(q => q[2] === n).map(([i, j]) => [s * by + s * (i + (j % 2) / 2 - 0.5) * r * 1.74, 3.35 + j * r * 1.5, Z - 0.06]), false)); const lamp = new THREE.PointLight(GREEN, 3, 9, 1.8); lamp.position.set(s * by, 3.8, Z - 1.4); scene.add(lamp); cabinet(add, blocks, s * play, shell, glow); }

  // six-sided tubes over the departments, sofas with green piping, and plants
  const tubes = desks.flatMap((p, i) => (i % 2 ? [] : [[p.x + 1.75, 5.35, p.z + 1.2]]));
  overhead.add(copies(scene, new THREE.TorusGeometry(1.05, 0.035, 8, 6).rotateX(Math.PI / 2), lit('#d3dfd0'), tubes, false), copies(scene, new THREE.CylinderGeometry(0.01, 0.01, ROOM.h - 5.35, 6), black, tubes.flatMap(([x, y, z]) => [[x - 1.05, (ROOM.h + y) / 2, z], [x + 1.05, (ROOM.h + y) / 2, z]]), false));
  for (const s of [-1, 1]) { const x = s * 19.6; add(box(1.1, 0.5, 3, 0.18), soft, x, 0.42, 14.2); add(box(0.4, 1, 3, 0.16), soft, x + s * 0.55, 0.78, 14.2); add(new THREE.BoxGeometry(0.02, 0.02, 2.7), glow, x - s * 0.555, 0.42, 14.2, { cast: false }); add(new THREE.CylinderGeometry(0.62, 0.62, 0.06, 6), shell, x - s * 1.7, 0.46, 14.2); add(new THREE.CylinderGeometry(0.06, 0.06, 0.44, 12), black, x - s * 1.7, 0.22, 14.2); blocks.push([x - 0.8, x + 0.85, 12.6, 15.8, 0.68], [x - s * 1.7 - 0.6, x - s * 1.7 + 0.6, 13.6, 14.8, 0.5]); }
  const green = [[-X + 1.1, -Z + 1.1], [X - 1.1, -Z + 1.1], [X - 1.1, Z - 1.1], [-X + 1.1, Z - 1.1], [-6.25, -Z + 0.62], [6.25, -Z + 0.62], [X - 1, 7.7]], blade = new THREE.SphereGeometry(0.5, 14, 10).scale(0.32, 1.5, 0.12).translate(0, 0.62, 0);
  copies(scene, new THREE.CylinderGeometry(0.42, 0.34, 0.7, 6), shell, green.map(([x, z]) => [x, 0.35, z])); copies(scene, blade, mat('#2f8a3f', { roughness: 0.9 }), green.flatMap(([x, z], i) => Array.from({ length: 9 }, (_, k) => [x + Math.cos(k * 2.4 + i) * 0.17, 0.75, z + Math.sin(k * 2.4 + i) * 0.17, k * 2.4 + i, 0.72 + ((k * 7 + i) % 5) * 0.1])));
  for (const [x, z] of green) blocks.push([x - 0.45, x + 0.45, z - 0.45, z + 0.45]);

  const full = new THREE.Color(STRIP); return { flicker(t) { slow.color.copy(full).multiplyScalar(0.8 + Math.sin(t * 0.8) * 0.2); } };
}
