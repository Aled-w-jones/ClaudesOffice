// The medieval dungeon: its stone, wood, torches and cages. world.js puts these in place of the office's own when that theme is on.
import * as THREE from './vendor/three.min.js';
import { BOARDS, ROOM } from './room.js';
import { join, still } from './merge.js';
import { glass } from './scenery.js';
import { sheet } from './world.js';

const X = ROOM.w / 2, Z = ROOM.d / 2;
const mat = (color, more = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...more });
const dice = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// ---------------------------------------------------------------- surfaces

/** Rough blocks or flagstones, in rows that don't line up. */
export function stone(rows, wide, light, seed = 5) {
  const s = sheet(1024, 1024), rnd = dice(seed);
  s.paint((c, W, H) => {
    c.fillStyle = `hsl(255 8% ${light * 0.42}%)`; c.fillRect(0, 0, W, H); const h = H / rows;
    for (let r = 0; r < rows; r++) {
      const cuts = Array.from({ length: wide }, (_, i) => (i + (r % 2) / 2 + (rnd() - 0.5) * 0.3) * W / wide);
      cuts.forEach((x, i) => {
        const w = (cuts[i + 1] ?? cuts[0] + W) - x, l = light + (rnd() - 0.5) * 7, hue = 245 + rnd() * 40; 
        for (const dx of [0, -W]) { c.fillStyle = `hsl(${hue} ${4 + l % 5}% ${l}%)`; c.beginPath(); c.roundRect(x + dx + 5, r * h + 5, w - 10, h - 10, 16); c.fill(); c.fillStyle = 'rgba(255,255,255,.05)'; c.fillRect(x + dx + 16, r * h + 8, w - 32, 6); c.fillStyle = 'rgba(0,0,0,.16)'; c.fillRect(x + dx + 16, r * h + h - 16, w - 32, 8); }
      });
    }
    for (let i = 0; i < 2600; i++) { c.fillStyle = rnd() > 0.5 ? 'rgba(0,0,0,.13)' : 'rgba(255,255,255,.05)'; c.fillRect(rnd() * W, rnd() * H, 2 + rnd() * 7, 2 + rnd() * 5); }
  });
  s.map.wrapS = s.map.wrapT = THREE.RepeatWrapping; return s.map;
}

/** Old planks, with the grain running along. */
export function timber(light = 27, seed = 3) {
  const s = sheet(1024, 512), rnd = dice(seed);
  s.paint((c, W, H) => {
    for (let r = 0; r < 4; r++) {
      const y = r * H / 4, h = H / 4; c.fillStyle = `hsl(31 ${30 + rnd() * 7}% ${light + rnd() * 6}%)`; c.fillRect(0, y, W, h);
      for (let g = 0; g < 16; g++) { const gy = y + rnd() * h; c.strokeStyle = `rgba(20,9,2,${0.12 + rnd() * 0.2})`; c.lineWidth = 1 + rnd() * 3; c.beginPath(); c.moveTo(0, gy); c.bezierCurveTo(W * 0.3, gy + rnd() * 18 - 9, W * 0.6, gy + rnd() * 18 - 9, W, gy); c.stroke(); }
      const k = rnd() * W; c.strokeStyle = 'rgba(20,9,2,.4)'; c.lineWidth = 3; for (const q of [7, 14]) { c.beginPath(); c.ellipse(k, y + h / 2, q * 1.7, q, 0, 0, 7); c.stroke(); }
      c.fillStyle = 'rgba(10,4,0,.65)'; c.fillRect(0, y, W, 5);
    }
  });
  s.map.wrapS = s.map.wrapT = THREE.RepeatWrapping; return s.map;
}

/** Repeats a texture by stretching a shape's own coordinates, so walls of different lengths can share one. */
export const tiled = (g, u, v) => { const a = g.attributes.uv; for (let i = 0; i < a.count; i++) a.setXY(i, a.getX(i) * u, a.getY(i) * v); return g; };

/** A plank sawn by someone in a hurry: edges that wander, chips knocked out of them, and splintered ends. The picture on it covers front and back. */
export function plank(w, h, seed, thick = 0.12) {
  const rnd = dice(seed * 7919 + 13), wander = Array.from({ length: 4 }, () => rnd() * 6), pts = [];
  const edge = (x0, y0, x1, y1, n, wave, deep, often) => { // walks along one side, a little off the line, now and then losing a bite
    const len = Math.hypot(x1 - x0, y1 - y0), ix = -(y1 - y0) / len, iy = (x1 - x0) / len, k = pts.length;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.15 + rnd() * 0.5) / n, off = Math.sin(t * 5 + wander[k % 4]) * wave + rnd() * wave, put = (at, inward) => pts.push(new THREE.Vector2(x0 + (x1 - x0) * at + ix * inward, y0 + (y1 - y0) * at + iy * inward));
      if (rnd() < often) { const bite = deep * (0.6 + rnd() * 0.4), wide = 0.5 / n; put(t, off); put(t + wide * 0.25, off + bite); put(t + wide * 0.7, off + bite * (0.4 + rnd() * 0.5)); put(t + wide, off); } else put(t, off);
    }
  };
  const X2 = w / 2, Y2 = h / 2, deep = Math.min(0.15, h * 0.15);
  edge(-X2, -Y2, X2, -Y2, Math.round(w * 2.6), 0.022, deep, 0.3); edge(X2, -Y2, X2, Y2, Math.round(4 + h * 4), 0.04, 0.19, 0.55); edge(X2, Y2, -X2, Y2, Math.round(w * 2.6), 0.022, deep, 0.3); edge(-X2, Y2, -X2, -Y2, Math.round(4 + h * 4), 0.04, 0.19, 0.55);
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: thick, bevelEnabled: false }).translate(0, 0, -thick / 2), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) { const u = p.getX(i) / w + 0.5; uv.setXY(i, n.getZ(i) < -0.5 ? 1 - u : u, p.getY(i) / h + 0.5); }
  return g;
}
/** Chain links straight down from the ceiling, for `copies`. */
export const dangle = (x, z, from, to) => Array.from({ length: Math.max(1, Math.round((from - to) / 0.17)) }, (_, i) => [x, from - 0.085 - i * 0.17, z, i % 2 ? Math.PI / 2 : 0]);

// ---------------------------------------------------------------- light

/** A surface with no shine, for stone, wood and cloth. Much quicker to light than the usual kind, and there is a lot of it about. */
export const matt = (color, { roughness, ...more } = {}) => new THREE.MeshLambertMaterial({ color, ...more });

// Three.js works out a full glossy reflection of every light at every dot on the screen. With this many torches that is most of the cost
// of the dungeon, and nobody can see it on rough stone. So a torch lights things plainly instead, and only where it reaches.
// The other themes have no point lights, so this never touches them.
{
  const chunks = THREE.ShaderChunk, code = chunks.lights_fragment_begin, from = code.indexOf('RE_Direct(', code.indexOf('getPointLightInfo( pointLight,')), to = code.indexOf(';', from) + 1;
  if (from > 0 && to > from) chunks.lights_fragment_begin = `${code.slice(0, from)}{
			float lit = dot( geometryNormal, directLight.direction );
			#ifdef STANDARD
				vec3 tint = material.diffuseContribution + 0.35 * material.specularColorBlended;
			#else
				vec3 tint = material.diffuseColor + 0.04; // the faint sheen even rough things have
			#endif
			if ( directLight.visible && lit > 0.0 ) reflectedLight.directDiffuse += lit * RECIPROCAL_PI * directLight.color * tint;
		}${code.slice(to)}`;
}

// ---------------------------------------------------------------- fire

const tongue = (r, h, round = 14, tall = 14) => {
  const g = new THREE.SphereGeometry(r, round, tall).applyMatrix4(new THREE.Matrix4().makeScale(1, h / r / 2, 1)).translate(0, h / 2, 0), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const k = Math.max(0.03, 1 - Math.max(0, p.getY(i) / h - 0.3) * 1.25); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } return g;
};
/** One fire, about a metre tall: three flames inside each other. */
export function flame(size = 1) {
  const fire = new THREE.Group(); fire.scale.setScalar(size);
  for (const [r, h, color, opacity] of [[0.33, 1.05, '#ff5a14', 0.75], [0.23, 0.78, '#ff9c2f', 0.85], [0.13, 0.5, '#ffe9a0', 1]]) fire.add(new THREE.Mesh(tongue(r, h), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false })));
  return fire;
}
/** Moves a fire to time t. `n` keeps neighbours out of step. */
export function dance(fire, t, n = 0) { fire.children.forEach((f, i) => { const k = t * (7 + i * 2) + n * 2 + i; f.scale.set(1 + Math.sin(k * 1.3) * 0.09, 1 + Math.sin(k) * 0.14 + Math.sin(k * 2.7) * 0.08, 1 + Math.cos(k) * 0.09); f.rotation.y = k * 0.3; }); }

// ---------------------------------------------------------------- cages

/** Is this stretch of the right-hand wall clear of boards? */
export const clear = (z, half) => !Object.values(BOARDS).some(b => b.at[0] > X - 1 && Math.abs(b.at[2] - z) < b.w / 2 + half);
const grid = (xs, zs) => zs.flatMap(z => xs.map(x => [x, z]));
/**
 * Where agents go when their job is done. One fills the corner by the door that has no boards. The next is further along that wall, or
 * by the door if a board hangs there. The last is a small one in the other corner, clear of the C4 board and of where you stand to read the papers by the door. `way` is how to walk to the gate from the end of a row of desks, and `spots` fill in order.
 */
export const CAGES = [
  { x: [18.6, 22.7], z: [11.7, 17.7], gate: { x: 18.6, z: 14.6 }, way: [[17.4, 14.6]], spots: grid([21.95, 20.65, 19.35], [16.9, 12.5, 15.4, 13.95]) },
  clear(-1.15, 2.5) ? { x: [18.6, 22.7], z: [-3.6, 1.3], gate: { x: 18.6, z: -0.6 }, way: [[17.4, -0.6]], spots: grid([21.95, 20.65, 19.35], [-2.75, 0.45, -1.15]) }
    : { x: [10.6, 17.4], z: [15.9, 17.75], gate: { x: 14, z: 15.9 }, way: [[17.4, 15.1], [14, 15.1]], spots: [16.5, 11.5, 15.25, 12.75, 14].map(x => [x, 16.85]) },
  { x: [-20.8, -18.5], z: [16.05, 17.75], gate: { x: -19.65, z: 16.05 }, way: [[-17.4, 15.1], [-19.65, 15.1]], spots: [-20.22, -19.08].map(x => [x, 16.9]) },
];
const TALL = 3.7, GATE = 1.7;

function cage(scene, copies, add, blocks, { x, z, gate }) {
  const iron = mat('#4b4a55', { metalness: 0.65, roughness: 0.45 }), rust = mat('#5d4438', { metalness: 0.4, roughness: 0.7 }), bar = new THREE.CylinderGeometry(0.045, 0.045, TALL, 8), bars = [], across = gate.z === z[0]; // is the gate in the long front, or in the side?
  const inGate = (px, pz) => (across ? pz === z[0] && Math.abs(px - gate.x) < GATE / 2 : px === x[0] && Math.abs(pz - gate.z) < GATE / 2);
  const run = (a, b) => { const n = Math.round((b - a) / 0.42); return Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n); };
  for (const px of run(...x)) for (const pz of z) if (!inGate(px, pz)) bars.push([px, TALL / 2, pz]);
  for (const pz of run(...z)) for (const px of x) if (!inGate(px, pz)) bars.push([px, TALL / 2, pz]);
  copies(scene, bar, iron, bars);
  const w = x[1] - x[0], d = z[1] - z[0], cx = (x[0] + x[1]) / 2, cz = (z[0] + z[1]) / 2, rail = (rw, rd, px, y, pz) => still(add(new THREE.BoxGeometry(rw, 0.13, rd), rust, px, y, pz));
  for (const y of [0.1, 2.75, TALL]) {
    const low = y < TALL - 1; // the lower rails stop either side of the gate
    for (const pz of z) if (low && y < 1 && across && pz === z[0]) for (const s of [-1, 1]) { const end = s < 0 ? x[0] : x[1], near = gate.x + s * GATE / 2; rail(Math.abs(end - near), 0.13, (end + near) / 2, y, pz); } else rail(w + 0.13, 0.13, cx, y, pz);
    for (const px of x) if (low && y < 1 && !across && px === x[0]) for (const s of [-1, 1]) { const end = s < 0 ? z[0] : z[1], near = gate.z + s * GATE / 2; rail(0.13, Math.abs(end - near), px, y, (end + near) / 2); } else rail(0.13, d + 0.13, px, y, cz);
  }
  for (const px of run(...x).filter((_, i) => i % 2)) still(add(new THREE.CylinderGeometry(0.035, 0.035, d, 6), iron, px, TALL, cz, { rx: Math.PI / 2 }));

  // straw to sit on
  const straw = sheet(512, 512, { transparent: true }), rnd = dice(Math.round(cz * 10) + 977); straw.paint((c, W, H) => { c.clearRect(0, 0, W, H); for (let i = 0; i < 1500; i++) { c.strokeStyle = `hsl(${40 + rnd() * 9} ${45 + rnd() * 20}% ${34 + rnd() * 26}%)`; c.lineWidth = 2 + rnd() * 2; const px = 24 + rnd() * (W - 48), py = 24 + rnd() * (H - 48), a = rnd() * 7, l = 9 + rnd() * 15; c.beginPath(); c.moveTo(px - Math.cos(a) * l, py - Math.sin(a) * l); c.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); c.stroke(); } });
  add(new THREE.PlaneGeometry(w - 0.1, d - 0.1), mat('#ffffff', { map: straw.map, transparent: true }), cx, 0.02, cz, { rx: -Math.PI / 2, cast: false });

  // the gate swings on one edge
  const door = new THREE.Group(), high = 2.68; door.position.set(across ? gate.x - GATE / 2 : gate.x, 0, across ? gate.z : gate.z - GATE / 2); door.rotation.y = across ? 0 : -Math.PI / 2; scene.add(door);
  const hang = (g, m, px, py, pz = 0) => { const o = new THREE.Mesh(g, m); o.position.set(px, py, pz); o.castShadow = true; door.add(still(o)); };
  for (let i = 0; i <= 4; i++) hang(new THREE.CylinderGeometry(0.045, 0.045, high - 0.1, 8), iron, 0.06 + i * (GATE - 0.12) / 4, high / 2);
  for (const y of [0.2, 1.4, high - 0.12]) hang(new THREE.BoxGeometry(GATE, 0.1, 0.09), rust, GATE / 2, y);
  hang(new THREE.BoxGeometry(0.28, 0.34, 0.2), mat('#b08a3a', { metalness: 0.6, roughness: 0.4 }), GATE - 0.12, 1.4);
  join(door); blocks.push([x[0], x[1], z[0], z[1]]);
  const shut = door.rotation.y; let open = 0;
  return { gate, swing(want, dt) { open += (want - open) * (1 - Math.exp(-7 * dt)); door.rotation.y = shut + open * 1.75; } }; // opens outwards
}

// ---------------------------------------------------------------- everything round the edges

/** Candles, some taller than others, each with a flame and a pool of light. A single draw for each part, however many there are. */
function candles(scene, copies, halo, spots) { // [x, y, z, height]
  const wax = new THREE.CylinderGeometry(0.05, 0.058, 1, 12).translate(0, 0.5, 0), o = new THREE.Object3D();
  const sticks = copies(scene, wax, mat('#efe3c2', { emissive: '#c98a3a', emissiveIntensity: 0.35 }), spots); spots.forEach(([x, y, z, h], i) => { o.position.set(x, y, z); o.scale.set(1, h, 1); o.updateMatrix(); sticks.setMatrixAt(i, o.matrix); });
  copies(scene, new THREE.CylinderGeometry(0.1, 0.085, 0.03, 16), mat('#6d5a35', { metalness: 0.6, roughness: 0.45 }), spots.map(([x, y, z]) => [x, y + 0.015, z]));
  const fires = [[0.042, 0.2, '#ff9a2e', 0.85], [0.022, 0.12, '#fff0b8', 1]].map(([r, h, color, opacity]) => copies(scene, tongue(r, h, 8, 6), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }), spots, false));
  const glow = more => new THREE.MeshBasicMaterial({ map: halo.map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, ...more });
  copies(scene, new THREE.PlaneGeometry(0.8, 0.8).rotateX(-Math.PI / 2), glow({ opacity: 0.8 }), spots.map(([x, y, z]) => [x, y + 0.012, z]), false);
  const air = new THREE.BufferGeometry(); air.setAttribute('position', new THREE.Float32BufferAttribute(spots.flatMap(([x, y, z, h]) => [x, y + h + 0.09, z]), 3));
  scene.add(new THREE.Points(air, new THREE.PointsMaterial({ map: halo.map, size: 0.75, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
  const flicker = t => { for (const f of fires) { spots.forEach(([x, y, z, h], i) => { const k = t * 8 + i * 1.7; o.position.set(x, y + h, z); o.scale.set(1, 1 + Math.sin(k) * 0.12 + Math.sin(k * 2.7) * 0.07, 1); o.rotation.set(Math.sin(k * 0.6) * 0.07, 0, Math.cos(k * 0.5) * 0.07); o.updateMatrix(); f.setMatrixAt(i, o.matrix); }); f.instanceMatrix.needsUpdate = true; } };
  flicker(0); return flicker;
}

/** Torches, candles, barred windows, barrels, beams and cages. `desks` and `throne` say where the tables are. Gives back what has to move. */
export function furnish(scene, { add, copies, blocks, overhead, wood, desks, throne }) {
  const iron = mat('#33323b', { metalness: 0.6, roughness: 0.5 }), fires = [], glows = [];

  const halo = sheet(128, 128, { transparent: true }); halo.paint((c, W, H) => { c.clearRect(0, 0, W, H); const g = c.createRadialGradient(64, 64, 2, 64, 64, 64); g.addColorStop(0, 'rgba(255,170,70,.6)'); g.addColorStop(0.35, 'rgba(255,120,30,.2)'); g.addColorStop(1, 'rgba(255,90,10,0)'); c.fillStyle = g; c.fillRect(0, 0, W, H); });
  /** A torch on the wall, leaning into the room. `lit` gives it a real light, which is dear, so only some have one. */
  const torch = (x, z, ry, lit) => {
    const g = new THREE.Group(); g.position.set(x, 3.1, z); g.rotation.y = ry; scene.add(g);
    const piece = (geo, m, px, py, pz, rx = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(px, py, pz); o.rotation.x = rx; g.add(still(o)); };
    piece(new THREE.BoxGeometry(0.24, 0.6, 0.06), iron, 0, 0, 0.05); piece(new THREE.CylinderGeometry(0.075, 0.05, 1.1, 10), wood, 0, 0.25, 0.28, 0.32); piece(new THREE.TorusGeometry(0.1, 0.03, 8, 18), iron, 0, 0.15, 0.25, Math.PI / 2 + 0.32); piece(new THREE.CylinderGeometry(0.15, 0.1, 0.22, 10), iron, 0, 0.76, 0.45, 0.32);
    const f = flame(0.62); f.position.set(0, 0.78, 0.47); g.add(f); fires.push(f);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo.map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); s.position.set(0, 1.08, 0.5); s.scale.setScalar(2.6); g.add(s);
    if (lit) { const l = new THREE.PointLight('#ffb271', 80, 21, 1.7); l.position.set(0, 1.25, 1.3); g.add(l); glows.push(l); }
  };
  // two on each table, either side of the paper, and three at each end of Claude's
  const light = candles(scene, copies, halo, [...desks.flatMap((p, i) => [-1, 1].map(s => [p.x + s * 1.16, 0.765, p.z + 0.46, (i + (s > 0 ? 1 : 0)) % 2 ? 0.2 : 0.32])), ...[-1, 1].flatMap(s => [[1.82, 0.5, 0.3], [2.04, 0.3, 0.52], [2.1, 0.12, 0.2]].map(([x, z, h]) => [throne.x + s * x, throne.y + 0.925, throne.z + z, h]))]);
  for (const s of [-1, 1]) torch(s * 6.25, -Z + 0.04, 0, true); // between the boards
  for (const z of [-5.8, 5.8]) torch(-X + 0.04, z, Math.PI / 2, true);
  for (const [z, lit] of [[-5.2, true], [3.4, false], [9.4, true]]) if (clear(z, 0.2)) torch(X - 0.04, z, -Math.PI / 2, lit);
  for (const x of [-4.1, 5.6]) torch(x, Z - 0.04, Math.PI, true); // either side of the lift, clear of the way through to the corridor

  // narrow windows with bars, and the night outside
  const night = sheet(256, 384); night.paint((c, W, H) => { const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0d1230'); g.addColorStop(1, '#33406f'); c.fillStyle = g; c.fillRect(0, 0, W, H); c.fillStyle = '#f2ecd0'; c.beginPath(); c.arc(168, 96, 34, 0, 7); c.fill(); const rnd = dice(41); for (let i = 0; i < 40; i++) c.fillRect(rnd() * W, rnd() * H * 0.8, 3, 3); });
  const arch = new THREE.Shape(); arch.moveTo(-0.7, -1.1); arch.lineTo(0.7, -1.1); arch.lineTo(0.7, 0.5); arch.absarc(0, 0.5, 0.7, 0, Math.PI); arch.lineTo(-0.7, -1.1);
  const pane = new THREE.ShapeGeometry(arch, 16), at = pane.attributes.position; for (let i = 0; i < at.count; i++) pane.attributes.uv.setXY(i, at.getX(i) / 1.4 + 0.5, (at.getY(i) + 1.1) / 2.3);
  const edge = mat('#5c5866'), view = glass(night.map);
  for (const [x, z, ry] of [[X - 0.03, 6.4, -Math.PI / 2], [X - 0.03, 14.7, -Math.PI / 2], [X - 0.03, -1.2, -Math.PI / 2], [-14, Z - 0.03, Math.PI], [13.2, Z - 0.03, Math.PI], [-10.6, Z - 0.03, Math.PI], [9.2, Z - 0.03, Math.PI]]) {
    if (x > X - 1 && !clear(z, 1)) continue;
    const g = new THREE.Group(); g.position.set(x, 4.5, z); g.rotation.y = ry; scene.add(g); g.add(new THREE.Mesh(pane, view));
    const put = (geo, m, px, py) => { const o = new THREE.Mesh(geo, m); o.position.set(px, py, 0.06); g.add(still(o)); };
    put(new THREE.BoxGeometry(1.8, 0.2, 0.3), edge, 0, -1.18); for (const s of [-1, 1]) put(new THREE.BoxGeometry(0.18, 1.65, 0.2), edge, s * 0.78, -0.3); put(new THREE.TorusGeometry(0.78, 0.1, 8, 24, Math.PI), edge, 0, 0.5);
    for (const dx of [-0.42, -0.14, 0.14, 0.42]) put(new THREE.CylinderGeometry(0.035, 0.035, 2.2, 8), iron, dx, 0.02);
  }

  // barrels, where the office has its plants
  const spots = [[-X + 1, -Z + 1], [X - 1, -Z + 1], [-X + 1, Z - 1], [-X + 1.05, Z - 2.1], [-6.25, -Z + 0.68], [6.25, -Z + 0.68], [X - 0.8, 4.4], [X - 0.8, 8.3]].filter(([x, z]) => x < X - 0.9 || clear(z, 0.5));
  const curve = [[0.36, 0], [0.45, 0.28], [0.47, 0.5], [0.45, 0.72], [0.36, 1], [0, 1]].map(p => new THREE.Vector2(...p));
  copies(scene, new THREE.LatheGeometry(curve, 22), wood, spots.map(([x, z], i) => [x, 0, z, i]));
  copies(scene, new THREE.TorusGeometry(0.452, 0.022, 6, 28).rotateX(Math.PI / 2), iron, spots.flatMap(([x, z]) => [[x, 0.25, z], [x, 0.75, z]]));
  for (const [x, z] of spots) blocks.push([x - 0.45, x + 0.45, z - 0.45, z + 0.45, 1]);

  for (let z = -15; z <= 15; z += 6) overhead.add(add(tiled(new THREE.BoxGeometry(ROOM.w, 0.42, 0.5), 8, 1), wood, 0, ROOM.h - 0.21, z, { cast: false }));

  // firelight at the throne, and the moon
  const hearth = new THREE.PointLight('#ffb06c', 90, 22, 1.7); hearth.position.set(0, 4.6, -6.6); scene.add(hearth); glows.push(hearth);
  scene.add(new THREE.HemisphereLight('#c4bcd6', '#6e5a48', 1.7));
  const cages = CAGES.map(c => cage(scene, copies, add, blocks, c));
  return { cages, flicker(t) { light(t); fires.forEach((f, i) => dance(f, t, i)); glows.forEach((l, i) => { l.userData.full ??= l.intensity; l.intensity = l.userData.full * (0.93 + Math.sin(t * 9 + i * 2.1) * 0.04 + Math.sin(t * 23 + i) * 0.03); }); } };
}
