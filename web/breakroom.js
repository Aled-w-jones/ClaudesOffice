// The break room, off the corridor: a sofa in front of a big screen, an arcade machine, and somewhere to put the kettle on.
// annex.js puts up its walls. This is what's in it, made of very few pieces: everything painted shares one material, whatever its colour.
// What plays on the two screens is not in here. arcade.js and tv.js do that, given `screen`, `view`, `stand` and `box` for each.
import * as THREE from './vendor/three.min.js';
import { FONT } from './draw.js';
import { flame, matt } from './dungeon.js';
import { GREEN, STRIP } from './gaming.js';
import { DOORWAY } from './room.js';
import { is } from './theme.js';
import { sheet } from './world.js';

/** Where it is. The way in goes through the corridor's wall at `door.z`, along a short passage that ends at x0. */
export const BREAK = { x0: DOORWAY.x + 3.4, x1: DOORWAY.x + 14, z0: 19.6, z1: 30, high: 4.2, door: { z: 27.6, half: 1.3 } };
const TV = { x: BREAK.x0 + 4.5, y: 2.36, w: 5, h: 2.8125 }, MACHINE = { z: 25, wide: 1, w: 0.82, h: 0.615 }, SOFA = { z: 24.95, w: 2.9 }, EYE = 2.05;
const { PI } = Math, R = PI / 2;

/** How the office is looked at: main.js sets the camera to this, and the close-ups are worked out from it. */
export const lens = (w = innerWidth, h = innerHeight) => ({ aspect: w / h, fov: w / h < 0.8 ? 74 : 62 });

/** Where to stand so that a screen fills `part` of the window, one way or the other, looking at it square on. */
export function closeUp(screen, { fov, aspect } = lens(), part = 0.92) {
  screen.updateWorldMatrix(true, false); const { width, height } = screen.geometry.parameters, at = new THREE.Vector3().setFromMatrixPosition(screen.matrixWorld), out = new THREE.Vector3(0, 0, 1).transformDirection(screen.matrixWorld);
  const half = Math.tan(fov * PI / 360), far = Math.max(height / 2 / half, width / 2 / (half * aspect)) / part; at.addScaledVector(out, far);
  return { x: at.x, y: at.y, z: at.z, yaw: Math.atan2(out.x, out.z), pitch: -Math.asin(THREE.MathUtils.clamp(out.y, -1, 1)) };
}

/** Whether someone in the corridor, or the Consultant's room, can see in through the passage: a straight line has to fit through both ends of it. `from` is where the passage starts. */
export function seesIn(p, from) {
  const { x0, x1, z0, z1, high, door } = BREAK; if (p.x >= x0) return p.x < x1 && p.z > z0 && p.z < z1 && p.y < high; if (p.x >= from) return Math.abs(p.z - door.z) < door.half; if (p.z < 18) return false;
  const [a, b] = [from, x0].map(x => [-1, 1].map(s => (door.z + s * door.half - p.z) / (x - p.x))); return Math.max(a[0], b[0]) < Math.min(a[1], b[1]);
}

const LOOKS = {
  default: { wood: '#e6cfa6', top: '#f8f3e8', door: '#3f7f7a', cloth: '#d9704f', pillows: ['#f2b632', '#2f6a69', '#f8f3e8'], metal: '#a9babd', dark: '#2b3d42', pot: '#e9e2d2', cold: '#8fc4b7', rug: ['#efc68a', '#d9704f', '#f8f3e8'], seat: '#2f6a69', body: '#1f5a6e', trim: '#f2b632', art: ['#d9704f', '#f2b632', '#f8f3e8'], marquee: ['#b93f2a', '#fff3cf', '#f2b632'], poster: ['#16393a', '#ffe7b0', '#ffe7b0'], buttons: ['#e8452f', '#f2b632', '#35a56a', '#2f86e0'] },
  dungeon: { wood: '#6b4a2c', top: '#8b6a45', door: '#4a3220', cloth: '#7a2c3a', pillows: ['#a8803c', '#4a3a66', '#8d8377'], metal: '#6d6b78', dark: '#2a2630', pot: '#5a3d24', cold: '#6b4a2c', rug: ['#4a1f28', '#9a7540', '#341520'], seat: '#6b4a2c', body: '#4c3320', trim: '#8a8796', art: ['#7a2c3a', '#a8803c', '#8a8796'], marquee: ['#5a2f12', '#ffdf9a', '#c98a3a'], poster: ['#2a1a0e', '#ffe7b0', '#8a6a3a'], buttons: ['#a8322a', '#b98a34', '#4c7a45', '#5a5296'] },
  fab: { wood: '#98a3a9', top: '#c3ccd0', door: '#b5342b', cloth: '#2566a8', pillows: ['#e3ad1c', '#30373d', '#e3ad1c'], metal: '#aab4b9', dark: '#262d32', pot: '#e3ad1c', cold: '#e8ecee', rug: ['#3b464d', '#f0b41e', '#2c353b'], seat: '#e3ad1c', body: '#59646b', trim: '#f0b41e', art: ['#f0b41e', '#22292e', '#f0b41e'], marquee: ['#22292e', '#ffd45a', '#f0b41e'], poster: ['#22292e', '#ffe7b0', '#f0b41e'], buttons: ['#d23a2c', '#f0b41e', '#2f9a5c', '#2f7fd0'] },
  gaming: { wood: '#262e29', top: '#343e37', door: '#1b221e', cloth: '#2c3630', pillows: ['#3f7d37', '#171c19', '#3f7d37'], metal: '#4a554d', dark: '#121613', pot: '#232b26', cold: '#1b211d', rug: ['#141b17', '#2f6a29', '#0d120f'], seat: '#2f3933', body: '#171d19', trim: '#58a34c', art: ['#2f6a29', '#58a34c', '#8fc285'], marquee: ['#0d1a0f', '#b8e6ae', '#58a34c'], poster: ['#0b100c', '#8fc285', '#2b6126'], buttons: ['#c84b3c', '#c9a63a', '#58a34c', '#4a8bc4'] },
};

/** `put` places something that never moves, `sign` paints one, and `beam` is a soft round blot, for shadows and pools of light. `high` holds what is tucked away in the view from above. */
export function fitBreakRoom(root, { put, sign, beam, blocks, box, high }) {
  const dungeon = is('dungeon'), fab = is('fab'), den = is('gaming'), look = LOOKS[dungeon ? 'dungeon' : fab ? 'fab' : den ? 'gaming' : 'default'], { x0, x1, z0, z1, door } = BREAK, fires = [];
  const painted = dungeon ? matt('#ffffff', { vertexColors: true, emissive: '#2a1608' }) : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62 }), bright = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), hue = new THREE.Color();
  const coat = (g, color) => { const o = g.index ? g.toNonIndexed() : g, n = o.attributes.position.count, a = new Float32Array(n * 3); hue.set(color); for (let i = 0; i < n; i++) a.set([hue.r, hue.g, hue.b], i * 3); o.setAttribute('color', new THREE.BufferAttribute(a, 3)); return o; };
  let here = root; const p = (color, g, x, y, z, ry = 0, rx = 0, rz = 0) => put(coat(g, color), painted, x, y, z, ry, rx, rz, here), glow = (color, g, x, y, z, ry = 0, rx = 0, rz = 0) => put(coat(g, color), bright, x, y, z, ry, rx, rz, here);
  const block = (w, h, d) => new THREE.BoxGeometry(w, h, d), tube = (a, b, h, n = 18) => new THREE.CylinderGeometry(a, b, h, n), ball = r => new THREE.SphereGeometry(r, 14, 10), lathe = pts => new THREE.LatheGeometry(pts.map(q => new THREE.Vector2(...q)), 20);
  const wick = (x, y, z) => { glow('#ff9a3a', new THREE.ConeGeometry(0.028, 0.11, 7), x, y + 0.05, z); glow('#ffe9a8', new THREE.ConeGeometry(0.015, 0.06, 6), x, y + 0.035, z + 0.02); }; // a candle flame that holds still, because each moving one is another job for the graphics card
  const flat = (m, w, d, x, y, z) => put(new THREE.PlaneGeometry(w, d), m, x, y, z, 0, -R, 0, root);
  const dim = new THREE.MeshBasicMaterial({ map: beam.map, color: '#000000', opacity: den || dungeon ? 0.75 : 0.5, transparent: true, depthWrite: false }), shade = (x, z, w, d) => flat(dim, w, d, x, 0.024, z);
  const face = (px, py, draw, more) => { const s = sheet(px, py, more); s.paint(draw); return s.material; };
  const keep = (w, h, m, x, y, z, rx, into, open) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); o.position.set(x, y, z); o.rotation.x = rx; o.userData.open = open; into.add(o); return o; }; // the two screens stay separate, because what's on them changes

  // ---- the rug, the sofa and a low table
  const rug = sheet(768, 560, { transparent: true }); rug.paint((c, W, H) => { c.clearRect(0, 0, W, H); [[0, 0], [22, 1], [40, 0], [104, 2], [118, 0]].forEach(([n, i]) => { c.fillStyle = look.rug[i]; c.beginPath(); c.roundRect(n, n, W - n * 2, H - n * 2, Math.max(6, 46 - n / 3)); c.fill(); }); });
  flat(dungeon ? matt('#ffffff', { map: rug.map, transparent: true, emissive: '#ffffff', emissiveMap: rug.map, emissiveIntensity: 0.25 }) : new THREE.MeshStandardMaterial({ map: rug.map, transparent: true, roughness: 1 }), 5, 3.6, TV.x, 0.016, 23.5);
  shade(TV.x, SOFA.z, SOFA.w + 1.5, 2.3); shade(TV.x, 23.1, 2.4, 1.6);
  if (dungeon) { // a settle, with furs and cushions on it
    p(look.wood, block(SOFA.w, 0.14, 1.05), TV.x, 0.34, SOFA.z - 0.05); p(look.wood, block(SOFA.w, 1.25, 0.12), TV.x, 0.66, SOFA.z + 0.5, 0, 0.06); for (const s of [-1, 1]) { p(look.door, block(0.14, 0.86, 1.1), TV.x + s * (SOFA.w / 2), 0.43, SOFA.z); p(look.metal, block(0.16, 0.06, 1.12), TV.x + s * (SOFA.w / 2), 0.7, SOFA.z); }
    p(look.cloth, box(SOFA.w - 0.2, 0.18, 0.98, 0.09), TV.x, 0.5, SOFA.z - 0.06); p(look.cloth, box(SOFA.w - 0.3, 0.66, 0.18, 0.09), TV.x, 0.88, SOFA.z + 0.36, 0, 0.1);
  } else {
    for (const s of [-1, 1]) { p(look.cloth, box(SOFA.w / 2 - 0.02, 0.3, 1.0, 0.12), TV.x + s * SOFA.w / 4, 0.5, SOFA.z - 0.05); p(look.cloth, box(SOFA.w / 2 - 0.02, 0.72, 0.36, 0.14), TV.x + s * SOFA.w / 4, 0.9, SOFA.z + 0.36, 0, 0.1); p(look.cloth, box(0.32, 0.78, 1.14, 0.13), TV.x + s * (SOFA.w / 2 + 0.1), 0.45, SOFA.z); for (const q of [-0.45, 0.45]) p(look.dark, tube(0.04, 0.03, 0.14, 8), TV.x + s * (SOFA.w / 2 - 0.05), 0.07, SOFA.z + q); }
    p(look.cloth, box(SOFA.w, 0.26, 1.1, 0.08), TV.x, 0.26, SOFA.z); p(look.cloth, box(SOFA.w + 0.1, 0.72, 0.16, 0.07), TV.x, 0.5, SOFA.z + 0.5); if (den) glow(STRIP, block(SOFA.w + 0.3, 0.025, 0.02), TV.x, 0.12, SOFA.z - 0.55);
  }
  [[-1.12, 0.35], [1.1, -0.3], [0.72, 0.12]].forEach(([x, rz], i) => p(look.pillows[i], box(0.46, 0.46, 0.17, 0.08), TV.x + x, 0.88, SOFA.z + 0.12 - i % 2 * 0.03, rz * 0.4, 0.28, rz)); blocks.push([TV.x - SOFA.w / 2 - 0.25, TV.x + SOFA.w / 2 + 0.25, SOFA.z - 0.56, SOFA.z + 0.58, 0.68]);
  p(look.wood, dungeon || den || fab ? block(1.5, 0.08, 0.7) : box(1.5, 0.08, 0.7, 0.04), TV.x, 0.42, 23.1); for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) p(look.dark, dungeon ? block(0.12, 0.38, 0.12) : tube(0.035, 0.028, 0.38, 8), TV.x + x * 0.63, 0.19, 23.1 + z * 0.25); blocks.push([TV.x - 0.75, TV.x + 0.75, 22.75, 23.45, 0.46]);
  const mug = (x, y, z, color, turn = 0) => { p(color, lathe([[0, 0], [0.05, 0], [0.058, 0.13], [0.05, 0.13], [0.045, 0.02], [0, 0.02]]), x, y, z); p(color, new THREE.TorusGeometry(0.036, 0.011, 6, 12), x + Math.cos(turn) * 0.06, y + 0.066, z - Math.sin(turn) * 0.06, turn); p('#3a2212', new THREE.CircleGeometry(0.048, 14).rotateX(-R), x, y + 0.11, z); };
  mug(TV.x - 0.42, 0.46, 23.2, look.pillows[0], 1); mug(TV.x + 0.5, 0.46, 23.0, look.trim, 2.4); p(look.top, lathe([[0, 0], [0.09, 0], [0.18, 0.1], [0.17, 0.1], [0.085, 0.015], [0, 0.015]]), TV.x + 0.08, 0.46, 23.12);
  for (let i = 0; i < 16; i++) p(['#fff1c4', '#f6dc93', '#ffe9ad'][i % 3], ball(0.034), TV.x + 0.08 + Math.cos(i * 2.4) * 0.018 * (i % 7), 0.55 + (i % 7 < 3 ? 0.02 : 0), 23.12 + Math.sin(i * 2.4) * 0.018 * (i % 7)); // popcorn
  p(look.dark, box(0.07, 0.03, 0.24, 0.012), TV.x - 0.12, 0.475, 22.95, 0.7);

  // ---- the big screen, on the wall with a low unit under it and a speaker each side
  const tvWall = z0 + 0.12, edge = dungeon ? 0.24 : 0.08; for (const s of [-1, 1]) { p(dungeon ? look.wood : look.dark, block(edge, TV.h + edge * 2, 0.14), TV.x + s * (TV.w + edge) / 2, TV.y, tvWall - 0.05); p(dungeon ? look.wood : look.dark, block(TV.w, edge, 0.14), TV.x, TV.y + s * (TV.h + edge) / 2, tvWall - 0.05); }
  if (dungeon) for (const x of [-1, 0, 1]) for (const y of [-1, 1]) { p(look.metal, block(0.3, edge + 0.04, 0.03), TV.x + x * TV.w / 2, TV.y + y * (TV.h + edge) / 2, tvWall + 0.03); p(look.metal, ball(0.045), TV.x + x * TV.w / 2, TV.y + y * (TV.h + edge) / 2, tvWall + 0.05); }
  if (den) for (const s of [-1, 1]) { glow(STRIP, block(TV.w + 0.3, 0.035, 0.02), TV.x, TV.y + s * (TV.h / 2 + 0.13), z0 + 0.03); glow(STRIP, block(0.035, TV.h + 0.3, 0.02), TV.x + s * (TV.w / 2 + 0.13), TV.y, z0 + 0.03); }
  const idle = (w, h, big, small, size) => face(w, h, (c, W, H) => { const g = c.createRadialGradient(W / 2, H * 0.45, 20, W / 2, H * 0.45, W * 0.6); g.addColorStop(0, '#24384a'); g.addColorStop(1, '#0b131b'); c.fillStyle = g; c.fillRect(0, 0, W, H); c.textAlign = 'center'; c.fillStyle = '#ffffff'; c.font = `${size}px ${FONT.hand}`; c.fillText(big, W / 2, H * 0.48); c.fillStyle = '#b8c6cd'; c.font = `${size * 0.4}px ${FONT.text}`; c.fillText(small, W / 2, H * 0.62); });
  const tvScreen = keep(TV.w, TV.h, idle(1280, 720, 'The big screen', 'Walk up to it to put something on', 110), TV.x, TV.y, tvWall, 0, root, { type: 'tv' });
  p(look.wood, block(3, 0.42, 0.36), TV.x, 0.3, z0 + 0.2); for (let i = 0; i < 3; i++) p(look.door, block(0.92, 0.3, 0.02), TV.x - 0.98 + i * 0.98, 0.3, z0 + 0.39); p(look.dark, block(0.62, 0.09, 0.24), TV.x + 0.5, 0.555, z0 + 0.22); glow(den ? GREEN : '#7fd0ff', block(0.03, 0.02, 0.01), TV.x + 0.74, 0.56, z0 + 0.345); blocks.push([TV.x - 1.5, TV.x + 1.5, z0, z0 + 0.4]);
  for (const s of [-1, 1]) {
    const x = TV.x + s * 2.98; shade(x, z0 + 0.35, 1, 1); blocks.push([x - 0.22, x + 0.22, z0, z0 + 0.5]);
    if (dungeon) { p(look.metal, tube(0.05, 0.05, 1.3, 8), x, 0.65, z0 + 0.3); p(look.metal, tube(0.2, 0.26, 0.07, 10), x, 0.04, z0 + 0.3); p(look.metal, tube(0.2, 0.08, 0.1, 10), x, 1.32, z0 + 0.3); for (const [dx, h] of [[-0.09, 0.26], [0.02, 0.36], [0.11, 0.2]]) { glow('#e8c98a', tube(0.04, 0.045, h, 8), x + dx, 1.37 + h / 2, z0 + 0.3 + dx * 0.4); wick(x + dx, 1.37 + h, z0 + 0.3 + dx * 0.4); } } // candles do instead of speakers
    else { p(look.dark, box(0.4, 1.25, 0.4, 0.03), x, 0.65, z0 + 0.25); for (const [y, r] of [[0.42, 0.14], [0.78, 0.14], [1.08, 0.07]]) { p(look.metal, new THREE.TorusGeometry(r, 0.015, 6, 22), x, y, z0 + 0.455); p('#0c0f10', new THREE.CircleGeometry(r, 20), x, y, z0 + 0.453); p(look.metal, ball(r * 0.3), x, y, z0 + 0.45); } if (den) glow(GREEN, new THREE.TorusGeometry(0.155, 0.006, 5, 24), x, 0.78, z0 + 0.458); }
  }

  // ---- the arcade machine. In here z is out from the wall, and [z, y] pairs are its outline seen from the side
  const cab = here = new THREE.Group(); cab.position.set(x1 - 0.03, 0, MACHINE.z); cab.rotation.y = -R; root.add(cab);
  const SIDE = [[0, 0.04], [0.74, 0.04], [0.74, 0.94], [1.02, 1.0], [1.02, 1.13], [0.66, 1.3], [0.52, 1.94], [0.7, 2.06], [0.74, 2.5], [0.6, 2.56], [0, 2.56]], half = MACHINE.wide / 2;
  const slab = (pts, thick, x) => { const s = new THREE.Shape(pts.map(q => new THREE.Vector2(...q))); return new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false }).rotateY(-R).translate(x + thick / 2, 0, 0); };
  const swell = (pts, by) => { const cz = 0.4, cy = 1.3; return pts.map(([z, y]) => [z + Math.sign(z - cz) * by, y + Math.sign(y - cy) * by]); };
  /** A board across the machine, from one [z, y] to another, with its face outwards. */
  const across = (color, [za, ya], [zb, yb], w = MACHINE.wide - 0.05, thick = 0.03, into = p) => { const long = Math.hypot(zb - za, yb - ya), rx = Math.atan2(zb - za, yb - ya); return into(color, block(w, long, thick), 0, (ya + yb) / 2 + Math.sin(rx) * thick / 2, (za + zb) / 2 - Math.cos(rx) * thick / 2, 0, rx); };
  for (const s of [-1, 1]) {
    p(look.body, slab(SIDE, 0.05, 0), s * half, 0, 0); (den ? glow : p)(den ? STRIP : look.trim, slab(swell(SIDE, 0.014), 0.026, 0), s * half, 0, 0); // a coloured edge all the way round
    [[[0.04, 0.5], [0.74, 1.0], [0.74, 0.8], [0.04, 0.3]], [[0.04, 0.72], [0.74, 1.22], [0.74, 1.08], [0.04, 0.58]], [[0.04, 0.86], [0.66, 1.3], [0.655, 1.24], [0.04, 0.8]]].forEach((a, i) => p(look.art[i], slab(a, 0.006, 0), s * (half + 0.027), 0, 0));
    p(look.art[1], new THREE.CircleGeometry(0.2, 5).rotateY(s * R).rotateX(-0.3), s * (half + 0.03), 1.92, 0.3); p(look.art[0], new THREE.CircleGeometry(0.12, 5).rotateY(s * R).rotateX(-0.3), s * (half + 0.032), 1.92, 0.3); // a star
  }
  if (dungeon) { p(look.metal, block(MACHINE.wide + 0.08, 0.08, 0.76), 0, 0.22, 0.385); for (const s of [-1, 1]) p(look.metal, block(0.09, 0.08, 0.72), s * half, 2.3, 0.365); }
  across(look.body, [0.72, 0.04], [0.72, 0.95]); across(look.body, [0.72, 0.95], [1.0, 1.01]); across(look.trim, [1.0, 1.0], [1.0, 1.12]); across(look.dark, [1.005, 1.12], [0.64, 1.292]); across('#0b0e10', [0.62, 1.27], [0.445, 1.97]); across(look.dark, [0.445, 1.97], [0.69, 2.065]); across(look.body, [0.72, 2.49], [0.02, 2.55]);
  p(fab ? '#22292e' : look.trim, block(0.94, 0.06, 0.02), 0, 0.12, 0.735); if (fab) for (let i = 0; i < 6; i++) p(look.trim, block(0.07, 0.05, 0.022), -0.39 + i * 0.156, 0.12, 0.737);
  p(look.dark, block(0.44, 0.44, 0.02), 0, 0.5, 0.732); for (const s of [-1, 1]) { p(look.metal, block(0.14, 0.2, 0.02), s * 0.1, 0.56, 0.746); glow(dungeon ? '#ff9a3a' : den ? GREEN : '#ff5a3c', block(0.035, 0.06, 0.012), s * 0.1, 0.58, 0.758); } p('#07090a', block(0.16, 0.08, 0.02), 0, 0.36, 0.738); // the coin door
  // the controls: a stick on the left, buttons on the right, one player and two player
  const slope = Math.atan2(0.172, 0.365), up = (z, lift = 0) => [z + Math.sin(slope) * lift, 1.12 + (1.005 - z) * Math.tan(slope) + Math.cos(slope) * lift], knob = (color, r, x, z) => { const [zz, y] = up(z, 0.012); p('#0b0e10', tube(r * 1.25, r * 1.25, 0.014, 16), x, y - 0.008, zz, 0, slope); (den ? glow : p)(color, tube(r, r, 0.024, 16), x, y, zz, 0, slope); };
  { const [z, y] = up(0.83, 0.075), [zb, yb] = up(0.83, 0.155), [zd, yd] = up(0.83, 0.006); p('#0b0e10', tube(0.075, 0.085, 0.016, 20), -0.26, yd, zd, 0, slope); p(look.metal, tube(0.014, 0.014, 0.15, 8), -0.26, y, z, 0, slope); p(look.buttons[0], ball(0.046), -0.26, yb, zb); }
  for (let i = 0; i < 6; i++) knob(look.buttons[i % 4], 0.034, 0.08 + i % 3 * 0.125, 0.88 - Math.floor(i / 3) * 0.12 - (i % 3 === 1 ? 0.025 : 0)); for (const x of [-0.06, 0.02]) knob('#f4f1ea', 0.018, x - 0.03, 0.72);
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) { const k = 0.25 + i * 0.12; p('#050607', block(0.2, 0.012, 0.01), s * 0.26, 1.97 + 0.095 * k - 0.004, 0.445 + 0.245 * k, 0, Math.atan2(0.245, 0.095)); } // speaker slots
  const lean = Math.atan2(0.04, 0.43), glass = Math.atan2(0.445 - 0.62, 0.7);
  put(new THREE.PlaneGeometry(MACHINE.wide - 0.06, 0.41), face(960, 418, (c, W, H) => {
    const [back, ink, ray] = look.marquee, g = c.createRadialGradient(W / 2, H / 2, 10, W / 2, H / 2, W * 0.6); g.addColorStop(0, ray); g.addColorStop(0.75, back); c.fillStyle = back; c.fillRect(0, 0, W, H); c.globalAlpha = 0.55; c.fillStyle = g; for (let i = 0; i < 18; i++) { const a = i * PI / 9; c.beginPath(); c.moveTo(W / 2, H * 0.55); c.lineTo(W / 2 + Math.cos(a) * W, H * 0.55 + Math.sin(a) * W); c.lineTo(W / 2 + Math.cos(a + 0.17) * W, H * 0.55 + Math.sin(a + 0.17) * W); c.fill(); } c.globalAlpha = 1;
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `230px ${FONT.hand}`; c.lineJoin = 'round'; c.lineWidth = 34; c.strokeStyle = back; c.strokeText('ARCADE', W / 2, H * 0.55, W - 90); c.fillStyle = ink; c.fillText('ARCADE', W / 2, H * 0.55, W - 90); c.strokeStyle = ray; c.lineWidth = 12; c.strokeRect(14, 14, W - 28, H - 28);
  }), 0, 2.272, 0.724, 0, lean, 0, cab);
  const arcadeScreen = keep(MACHINE.w, MACHINE.h, idle(640, 480, 'Fancy a game?', 'Walk up to play', 84), 0, 1.615, 0.5425, glass, cab, { type: 'arcade' }); here = root;
  shade(x1 - 0.5, MACHINE.z, 2, 1.8); blocks.push([x1 - 1.03, x1, MACHINE.z - 0.56, MACHINE.z + 0.56]);
  if (!dungeon) { const spill = new THREE.MeshBasicMaterial({ map: beam.map, color: look.marquee[2], opacity: den ? 0.5 : 0.35, transparent: true, depthWrite: false, toneMapped: false }); flat(spill, 2.2, 2.2, x1 - 1.6, 0.026, MACHINE.z); }

  // ---- the kitchen corner, along the wall with the Consultant behind it
  const k0 = x0 + 4.1, k1 = x0 + 7.7, km = (k0 + k1) / 2, ky = 0.95, wall = z1 - 0.02; shade(km, z1 - 0.4, 5, 2); blocks.push([k0, k1, z1 - 0.72, z1]);
  p(look.wood, block(k1 - k0, ky - 0.14, 0.64), km, (ky - 0.14) / 2 + 0.08, wall - 0.32); p(look.dark, block(k1 - k0 - 0.04, 0.1, 0.58), km, 0.05, wall - 0.29); p(look.top, block(k1 - k0 + 0.06, 0.07, 0.72), km, ky - 0.035, wall - 0.36);
  for (let i = 0; i < 4; i++) { const w = (k1 - k0) / 4, x = k0 + w * (i + 0.5); p(look.door, block(w - 0.05, 0.68, 0.025), x, 0.48, wall - 0.65); p(look.metal, block(0.22, 0.025, 0.03), x, 0.74, wall - 0.675); }
  p(look.wood, block(2.3, 0.06, 0.32), km - 0.4, 1.95, wall - 0.16); for (let i = 0; i < 6; i++) mug(km - 1.36 + i * 0.27, 1.98, wall - 0.17, [look.pillows[0], look.top, look.trim, look.cloth, look.metal, look.pillows[1]][i], 1 + i); for (let i = 0; i < 2; i++) { p(look.cold, tube(0.09, 0.09, 0.2), km + 0.32 + i * 0.24, 2.08, wall - 0.17); p(look.wood, tube(0.08, 0.08, 0.04), km + 0.32 + i * 0.24, 2.2, wall - 0.17); }
  p(look.dark, block(0.72, 0.012, 0.42), k1 - 0.62, ky + 0.002, wall - 0.36); p('#0a0c0d', block(0.62, 0.012, 0.33), k1 - 0.62, ky + 0.006, wall - 0.36); p(look.metal, tube(0.02, 0.024, 0.3, 8), k1 - 0.62, ky + 0.15, wall - 0.1); p(look.metal, new THREE.TorusGeometry(0.09, 0.018, 8, 14, PI), k1 - 0.62, ky + 0.3, wall - 0.19, R); // the sink
  { // the kettle, with the steam left to your imagination
    const x = k0 + 1.55, z = wall - 0.36, c = dungeon ? '#33313a' : den ? look.metal : fab ? '#d8dfe2' : look.cloth; p(c, lathe([[0, 0], [0.15, 0], [0.165, 0.05], [0.13, 0.2], [0.075, 0.27], [0, 0.285]]), x, ky + 0.03, z); p(look.dark, tube(0.17, 0.18, 0.03), x, ky + 0.015, z); p(look.dark, ball(0.026), x, ky + 0.33, z); p(look.dark, new THREE.TorusGeometry(0.115, 0.016, 8, 18, PI), x, ky + 0.25, z); p(c, tube(0.018, 0.034, 0.17, 10), x - 0.18, ky + 0.19, z, 0, 0, 0.75);
    mug(x + 0.32, ky, z - 0.08, look.trim, 0.4); mug(x + 0.5, ky, z + 0.05, look.pillows[1], 2);
  }
  if (dungeon) { // a keg to pour from, and a loaf
    p(look.pot, tube(0.24, 0.24, 0.55, 16), k0 + 0.62, ky + 0.3, wall - 0.36, 0, R); for (const d of [-0.18, 0.18]) p(look.metal, tube(0.248, 0.248, 0.04, 16), k0 + 0.62, ky + 0.3, wall - 0.36 + d, 0, R); p('#c98a3a', tube(0.025, 0.025, 0.1, 8), k0 + 0.62, ky + 0.16, wall - 0.68, 0, R); for (const s of [-1, 1]) p(look.dark, block(0.08, 0.1, 0.4), k0 + 0.62 + s * 0.16, ky + 0.05, wall - 0.36); p('#b0793c', box(0.4, 0.17, 0.2, 0.08), k0 + 2.35, ky + 0.09, wall - 0.4, 0.3);
  } else { // the coffee machine
    const x = k0 + 0.62, z = wall - 0.34; p(look.dark, box(0.46, 0.1, 0.46, 0.02), x, ky + 0.05, z); p(den ? look.top : look.metal, box(0.46, 0.5, 0.2, 0.03), x, ky + 0.3, z + 0.12); p(look.dark, box(0.46, 0.17, 0.46, 0.03), x, ky + 0.52, z); p(look.metal, tube(0.035, 0.05, 0.08, 10), x, ky + 0.41, z - 0.1); mug(x, ky + 0.1, z - 0.1, look.top, 0.5); for (let i = 0; i < 3; i++) glow(['#ffcf5a', den ? GREEN : '#7fe0a0', '#ff7a5a'][i], tube(0.014, 0.014, 0.01, 10), x - 0.08 + i * 0.08, ky + 0.53, z - 0.232, 0, R);
    p(look.top, lathe([[0, 0], [0.11, 0], [0.2, 0.09], [0.19, 0.09], [0.1, 0.012], [0, 0.012]]), k0 + 2.4, ky, wall - 0.38); [['#d8452f', 0], ['#7fae3a', 2], ['#e8a02e', 4]].forEach(([c, a]) => p(c, ball(0.062), k0 + 2.4 + Math.cos(a) * 0.075, ky + 0.09, wall - 0.38 + Math.sin(a) * 0.075));
  }
  const fx = k1 + 0.68, vx = x0 + 2.45; // the fridge, and the machine by the door
  shade(fx, z1 - 0.4, 1.9, 2); shade(vx, z1 - 0.45, 2.2, 2); blocks.push([fx - 0.5, fx + 0.5, z1 - 0.8, z1], [vx - 0.62, vx + 0.62, z1 - 0.85, z1]);
  if (dungeon) { // a tall cupboard, and barrels
    p(look.wood, block(1, 2.1, 0.66), fx, 1.05, wall - 0.33); for (const s of [-1, 1]) { p(look.door, block(0.44, 1.86, 0.03), fx + s * 0.235, 1.06, wall - 0.67); for (const y of [0.4, 1.7]) p(look.metal, block(0.36, 0.06, 0.02), fx + s * 0.27, y, wall - 0.692); p(look.metal, new THREE.TorusGeometry(0.05, 0.012, 6, 14), fx + s * 0.07, 1.05, wall - 0.7); }
    for (const [x, y, z] of [[vx - 0.33, 0, wall - 0.4], [vx + 0.36, 0, wall - 0.36], [vx, 0.92, wall - 0.36]]) { p(look.pot, lathe([[0, 0], [0.24, 0], [0.3, 0.2], [0.32, 0.45], [0.3, 0.7], [0.24, 0.9], [0.22, 0.86], [0, 0.86]]), x, y, z); for (const q of [0.17, 0.73]) p(look.metal, tube(0.3, 0.3, 0.05, 20), x, y + q, z); }
  } else {
    p(look.cold, box(0.96, 2.1, 0.68, den || fab ? 0.03 : 0.12), fx, 1.08, wall - 0.36); p(look.dark, block(0.92, 0.014, 0.02), fx, 1.42, wall - 0.698); for (const [y, h] of [[1.68, 0.26], [1.12, 0.36]]) p(look.metal, box(0.035, h, 0.05, 0.015), fx - 0.36, y, wall - 0.72); [['#f2b632', -0.05, 1.8, 0.2], ['#ffffff', 0.12, 1.62, -0.1], ['#d9704f', 0.2, 1.85, 0.3], ['#ffffff', 0.05, 1.2, 0.08]].forEach(([c, x, y, rz]) => p(c, block(0.13, 0.15, 0.006), fx + x, y, wall - 0.703, 0, 0, rz)); if (den) glow(GREEN, block(0.02, 1.9, 0.01), fx + 0.44, 1.08, wall - 0.702);
    p(den ? '#111613' : fab ? look.trim : look.door, box(1.2, 2.3, 0.76, 0.05), vx, 1.17, wall - 0.4);
    put(new THREE.PlaneGeometry(1.08, 2.1), face(512, 996, (c, W, H) => {
      c.fillStyle = den ? '#0c120e' : fab ? '#22292e' : '#16393a'; c.fillRect(0, 0, W, H); c.fillStyle = den ? GREEN : '#ffe7b0'; c.textAlign = 'center'; c.font = `96px ${FONT.hand}`; c.fillText('Cold drinks', W / 2, 108, W - 40);
      const g = c.createLinearGradient(0, 150, 0, 800); g.addColorStop(0, den ? '#16301a' : '#eef7f8'); g.addColorStop(1, den ? '#0d1a10' : '#bcd6dc'); c.fillStyle = g; c.fillRect(24, 150, 360, 650); const cans = den ? ['#58a34c', '#8fc285', '#c9a63a', '#4a8bc4', '#c84b3c'] : ['#d9452f', '#f2b632', '#23804f', '#1f63b5', '#e87a2f'];
      for (let r = 0; r < 5; r++) { const y = 176 + r * 124; for (let i = 0; i < 6; i++) { const x = 38 + i * 57; c.fillStyle = cans[(r * 2 + i % 6 % (r % 2 + 2)) % 5]; c.beginPath(); c.roundRect(x, y, 46, 92, 10); c.fill(); c.fillStyle = 'rgba(255,255,255,.75)'; c.fillRect(x + 8, y + 30, 30, 20); c.fillStyle = 'rgba(0,0,0,.18)'; c.fillRect(x + 34, y + 4, 8, 84); } c.fillStyle = 'rgba(20,30,34,.55)'; c.fillRect(24, y + 96, 360, 9); }
      c.fillStyle = '#0b0f11'; c.beginPath(); c.roundRect(404, 330, 84, 60, 8); c.fill(); c.fillStyle = '#7fe0a0'; c.font = `700 30px ${FONT.text}`; c.fillText('FREE', 446, 371); for (let i = 0; i < 12; i++) { c.fillStyle = '#c9d3d6'; c.beginPath(); c.roundRect(406 + i % 3 * 28, 410 + Math.floor(i / 3) * 30, 22, 22, 4); c.fill(); } c.fillStyle = '#07090a'; c.beginPath(); c.roundRect(60, 840, 290, 96, 12); c.fill();
    }), vx, 1.17, wall - 0.786, PI, 0, 0, root);
  }

  // ---- a round table with stools, in the corner past the machine
  const tx = x0 + 8.8, tz = 21.5; shade(tx, tz, 2.6, 2.6); p(look.wood, tube(0.68, 0.68, 0.07, den ? 6 : 32), tx, 0.76, tz); p(look.dark, tube(0.06, 0.06, 0.72, 10), tx, 0.38, tz); p(look.dark, tube(0.34, 0.4, 0.05, 20), tx, 0.03, tz); blocks.push([tx - 0.6, tx + 0.6, tz - 0.6, tz + 0.6]);
  for (const [x, z] of [[tx + 1.02, tz + 0.35], [tx - 0.4, tz - 1.02], [tx + 0.1, tz + 1.06]]) { if (fab) { p(look.seat, tube(0.27, 0.27, 0.6, 20), x, 0.31, z); for (const y of [0.03, 0.31, 0.6]) p(look.dark, tube(0.28, 0.28, 0.025, 20), x, y, z); } else { p(look.seat, dungeon ? tube(0.27, 0.25, 0.08, 9) : tube(0.27, 0.25, 0.1), x, 0.56, z); for (let i = 0; i < 3; i++) { const a = i * 2.1 + 0.4; p(look.dark, tube(0.025, 0.03, 0.54, 6), x + Math.cos(a) * 0.17, 0.27, z + Math.sin(a) * 0.17, 0, Math.sin(a) * 0.16, -Math.cos(a) * 0.16); } } shade(x, z, 0.9, 0.9); blocks.push([x - 0.22, x + 0.22, z - 0.22, z + 0.22, 0.61]); }
  for (let i = 0; i < 7; i++) p(i === 3 ? '#c93a28' : '#fdfcf8', block(0.12, 0.004, 0.17), tx - 0.2 + i * 0.05, 0.799 + i * 0.003, tz + 0.2 - Math.abs(i - 3) * 0.012, 0.35 - i * 0.12); for (let i = 0; i < 2; i++) p('#1f63b5', block(0.12, 0.05, 0.17), tx + 0.24, 0.82 + i * 0.003, tz - 0.2, 0.3); mug(tx - 0.35, 0.795, tz - 0.2, look.cloth, 2);

  // ---- the wall you come in by: shelves of board games, or a hearth in the dungeon
  const hz = 22.6, wx = x0 + 0.02;
  if (dungeon) {
    const rock = '#5b5766', rock2 = '#494553'; for (const s of [-1, 1]) for (let i = 0; i < 4; i++) p((i + s) % 2 ? rock : rock2, block(0.6, 0.4, 0.42), wx + 0.3, 0.2 + i * 0.4, hz + s * 0.95); p(rock, block(0.66, 0.3, 2.5), wx + 0.33, 1.72, hz); p(look.wood, block(0.76, 0.12, 2.8), wx + 0.36, 1.93, hz); p(rock2, block(0.46, 2.2, 1.6), wx + 0.23, 3.09, hz); p('#0d0a0c', block(0.06, 1.6, 1.5), wx + 0.03, 0.8, hz); p(rock2, block(0.8, 0.08, 1.9), wx + 0.42, 0.04, hz);
    for (const [z, a] of [[-0.2, 0.3], [0.15, -0.4], [0, 1.2]]) p('#3a2414', tube(0.08, 0.09, 0.8, 8), wx + 0.36, 0.2 + Math.abs(a) * 0.08, hz + z, a, R); for (const [z, s] of [[-0.26, 0.55], [0.05, 0.85], [0.32, 0.5]]) { const f = flame(s); f.position.set(wx + 0.34, 0.26, hz + z); root.add(f); fires.push(f); }
    p('#23212a', lathe([[0, 0], [0.16, 0.02], [0.25, 0.16], [0.22, 0.32], [0.25, 0.36], [0.2, 0.34], [0, 0.3]]), wx + 0.34, 0.92, hz); for (const s of [-1, 1]) p('#23212a', block(0.02, 0.34, 0.02), wx + 0.34, 1.42, hz + s * 0.2, 0, -s * 0.5); // the cauldron is the kettle's big brother
    const warm = new THREE.MeshBasicMaterial({ map: beam.map, color: '#ff8a30', opacity: 0.55, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending }); flat(warm, 3.6, 4, wx + 1.4, 0.026, hz); put(new THREE.PlaneGeometry(3.4, 3.2), warm, wx + 0.06, 1.5, hz, R, 0, 0, root);
    for (const s of [-0.9, 0.95]) { glow('#e8c98a', tube(0.045, 0.05, 0.22, 8), wx + 0.4, 2.1, hz + s); wick(wx + 0.4, 2.21, hz + s); } blocks.push([x0, wx + 0.66, hz - 1.3, hz + 1.3]);
  } else {
    p(look.wood, block(0.42, 0.06, 2.6), wx + 0.21, 1.0, hz); p(look.wood, block(0.42, 0.06, 2.6), wx + 0.21, 0.52, hz); p(look.wood, block(0.42, 0.08, 2.6), wx + 0.21, 0.05, hz); for (const s of [-1, 0, 1]) p(look.wood, block(0.42, 1, 0.06), wx + 0.21, 0.52, hz + s * 1.27); p(look.dark, block(0.02, 1, 2.6), wx + 0.01, 0.52, hz); blocks.push([x0, wx + 0.45, hz - 1.35, hz + 1.35]); shade(wx + 0.3, hz, 1.4, 3.6);
    const lids = den ? ['#2f6a29', '#26302a', '#7a4a2c', '#2b4a66', '#58a34c'] : ['#c93a28', '#1f63b5', '#23804f', '#f2b632', '#8b5fbf']; for (const [z, y, n] of [[-0.95, 0.1, 3], [-0.35, 0.1, 2], [0.4, 0.1, 3], [0.95, 0.1, 2], [-0.75, 0.56, 3], [0.3, 0.56, 2], [0.9, 0.56, 3]]) for (let i = 0; i < n; i++) p(lids[(i * 2 + Math.round(z * 10) + 20) % 5], block(0.3, 0.1, 0.44 - i * 0.03), wx + 0.23, y + 0.05 + i * 0.105, hz + z, (i % 2 - 0.5) * 0.08);
    p(look.dark, lathe([[0, 0], [0.1, 0], [0.1, 0.03], [0.03, 0.05], [0.025, 0.14], [0.1, 0.22], [0.11, 0.34], [0, 0.34]]), wx + 0.22, 1.03, hz + 0.9); p(look.trim, lathe([[0, 0.05], [0.032, 0.05], [0.027, 0.14], [0.104, 0.22], [0.114, 0.345], [0, 0.345]]), wx + 0.22, 1.03, hz + 0.9); // a cup, for whoever tops the arcade machine
    p(look.pot, tube(0.12, 0.1, 0.2), wx + 0.22, 1.13, hz - 0.95);
  }
  const frame = (m, w, h, x, y, z, ry) => { p(look.dark, block(w + 0.1, h + 0.1, 0.06), x, y, z, ry); put(new THREE.PlaneGeometry(w, h), m, x + Math.sin(ry) * 0.034, y, z + Math.cos(ry) * 0.034, ry, 0, 0, root); };
  frame(sign(look.poster, 960, 560, 'Put your feet up', 'Claude will shout if he needs you', 132), 2, 1.167, dungeon ? x1 - 0.05 : x0 + 0.05, 2.5, dungeon ? tz : hz, dungeon ? -R : R);
  // a dartboard
  if (!dungeon) { const x = x1 - 0.04, z = 28.2; p(look.dark, tube(0.52, 0.52, 0.05, 30), x, 2.05, z, 0, 0, R); put(new THREE.CircleGeometry(0.47, 36), face(256, 256, (c, W) => { const m = W / 2; c.fillStyle = '#14100c'; c.fillRect(0, 0, W, W); const ring = (r0, r1, a, b) => { for (let i = 0; i < 20; i++) { c.fillStyle = i % 2 ? a : b; c.beginPath(); c.arc(m, m, r1, (i - 0.5) * PI / 10, (i + 0.5) * PI / 10); c.arc(m, m, r0, (i + 0.5) * PI / 10, (i - 0.5) * PI / 10, true); c.fill(); } }; ring(12, 104, '#efe3c2', '#1c1814'); ring(98, 106, '#23804f', '#c93a28'); ring(56, 64, '#23804f', '#c93a28'); for (const [r, k] of [[13, '#23804f'], [6, '#c93a28']]) { c.fillStyle = k; c.beginPath(); c.arc(m, m, r, 0, 7); c.fill(); } }), x - 0.03, 2.05, z, -R, 0, 0, root); [[0.03, 0.05], [-0.16, 0.2]].forEach(([dz, dy]) => { p(look.metal, tube(0.008, 0.008, 0.16, 6), x - 0.1, 2.05 + dy, z + dz, 0, 0, R); p(look.cloth, block(0.06, 0.05, 0.004), x - 0.2, 2.05 + dy, z + dz); p(look.cloth, block(0.06, 0.004, 0.05), x - 0.2, 2.05 + dy, z + dz); }); }

  // ---- green things, or more barrels, and what lights the place
  const corners = [[x0 + 0.62, z0 + 0.6], [x1 - 0.62, z1 - 0.62]]; for (const [x, z] of corners) { blocks.push([x - 0.45, x + 0.45, z - 0.45, z + 0.45]); shade(x, z, 1.6, 1.6); }
  if (dungeon) for (const [x, z] of corners) { p(look.pot, lathe([[0, 0], [0.34, 0], [0.43, 0.28], [0.45, 0.5], [0.43, 0.72], [0.34, 1], [0.3, 0.95], [0, 0.95]]), x, 0, z); for (const y of [0.25, 0.75]) p(look.metal, tube(0.435, 0.435, 0.05, 22), x, y, z); }
  else {
    const leaf = den ? ['#2f8a3f', '#26743a', '#3c9a4a'] : ['#3f8f5f', '#357d52', '#52a06c'], blade = (k, s) => new THREE.SphereGeometry(0.5, 8, 7).scale(0.2, 1.1, 0.05).translate(0, 0.5, 0).scale(s, s, s).rotateX(0.12 + (k * 5 % 4) * 0.13).rotateY(k * 2.4); for (const [x, z] of corners) p(look.pot, tube(0.42, 0.33, 0.7, den ? 6 : 24), x, 0.35, z);
    const tuft = (x, y, z, n, size) => { for (let k = 0; k < n; k++) p(leaf[k % 3], blade(k, size * (0.8 + (k * 7 % 5) * 0.11)), x + Math.sin(k * 2.4) * 0.1 * size, y, z + Math.cos(k * 2.4) * 0.1 * size); }; for (const [x, z] of corners) { p('#3a2a1c', tube(0.38, 0.38, 0.02), x, 0.705, z); tuft(x, 0.66, z, 13, 1); } tuft(wx + 0.22, 1.2, hz - 0.95, 9, 0.36);
  }
  if (dungeon) {
    const halo = new THREE.MeshBasicMaterial({ map: beam.map, color: '#ff8a30', opacity: 0.7, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending });
    for (const [x, z, ry] of [[x1, 23.3, -R], [x1, 27.6, -R], [km - 2.6, z1, PI], [k1 + 0.05, z1, PI]]) { const out = d => [x + Math.sin(ry) * d, z + Math.cos(ry) * d], [ax, az] = out(0.05), [bx, bz] = out(0.17), [cx, cz] = out(0.3), [hx, hy] = out(0.03); p(look.metal, block(0.2, 0.5, 0.06), ax, 2.5, az, ry); p(look.metal, block(0.06, 0.06, 0.3), bx, 2.5, bz, ry); p(look.door, tube(0.13, 0.05, 0.85, 10), cx, 2.55, cz); const f = flame(0.55); f.position.set(cx, 2.96, cz); root.add(f); fires.push(f); put(new THREE.PlaneGeometry(3, 2.5), halo, hx, 3, hy, ry, 0, 0, root); }
  } else {
    here = high; const white = den ? '#d3dfd0' : fab ? '#ffffff' : '#fff3cf';
    if (den) for (const [x, z, w, d] of [[(x0 + x1) / 2, z0 + 0.05, x1 - x0, 0.03], [(x0 + x1) / 2, z1 - 0.05, x1 - x0, 0.03], [x0 + 0.05, (z0 + z1) / 2, 0.03, z1 - z0], [x1 - 0.05, (z0 + z1) / 2, 0.03, z1 - z0]]) glow(STRIP, block(w, 0.035, d), x, BREAK.high - 0.05, z);
    if (fab || den) for (const [x, z] of [[TV.x, 23.6], [tx, 23.6], [x0 + 5.1, 27.7]]) glow(white, block(den ? 1.8 : 1.6, 0.05, den ? 0.05 : 0.3), x, BREAK.high - 0.05, z);
    else for (const [x, z, r] of [[TV.x, 23.2, 0.62], [tx, tz, 0.46], [km, 28.9, 0.46]]) { p(look.cloth, new THREE.CylinderGeometry(r * 0.26, r, r * 0.6, 28, 1, true), x, 3.45, z); p(look.top, new THREE.CylinderGeometry(r * 0.25, r * 0.98, r * 0.59, 28, 1, true).scale(-1, 1, 1), x, 3.445, z); glow(white, ball(0.13), x, 3.38, z); p(look.dark, block(0.025, 0.65, 0.025), x, 3.9, z); }
    if (!den) for (const [z, way] of [[z0 + 0.06, 0], [z1 - 0.06, 0]]) { const n = 34, y = k => 4.0 - Math.abs(Math.sin(k * PI * 4)) * 0.22; for (let i = 0; i <= n; i++) { const k = i / n, x = x0 + 0.1 + (x1 - x0 - 0.2) * k; glow(fab ? '#ffd45a' : ['#ffd98a', '#ffb27a', '#fff0c4'][i % 3], new THREE.SphereGeometry(0.035, 6, 5), x, y(k) - 0.03, z, way); if (i < n) { const b = (i + 1) / n, dx = (x1 - x0 - 0.2) / n, dy = y(b) - y(k); p(look.dark, block(Math.hypot(dx, dy), 0.01, 0.01), x + dx / 2, (y(k) + y(b)) / 2, z, 0, 0, Math.atan2(dy, dx)); } } } // fairy lights
    here = root; const lx = TV.x - 2.35, lz = SOFA.z + 0.25; p(look.dark, tube(0.2, 0.22, 0.04), lx, 0.02, lz); p(look.dark, tube(0.02, 0.02, 1.55, 8), lx, 0.8, lz); glow(den ? '#7fbf72' : '#ffe2a0', tube(0.17, 0.26, 0.34, 24), lx, 1.7, lz); blocks.push([lx - 0.2, lx + 0.2, lz - 0.2, lz + 0.2]); // a lamp to read by
    const warm = new THREE.MeshBasicMaterial({ map: beam.map, color: den ? '#4f9a45' : '#ffd98a', opacity: 0.45, transparent: true, depthWrite: false, toneMapped: false }); flat(warm, 2.8, 2.8, lx, 0.028, lz);
  }

  const near = (screen, stand, area) => ({ screen, stand, box: area, get view() { return closeUp(screen); } }); // worked out when asked, because the window can change shape
  return { fires, screens: [arcadeScreen, tvScreen],
    arcade: near(arcadeScreen, { x: x1 - 2.95, y: EYE, z: MACHINE.z, yaw: -R }, [x1 - 1.95, x1 - 0.95, MACHINE.z - 0.6, MACHINE.z + 0.6]),
    tv: near(tvScreen, { x: TV.x, y: EYE, z: SOFA.z + 1.65, yaw: 0 }, [TV.x - 1.9, TV.x + 1.9, z0, z0 + 1.15]) };
}
