// Darts: 301, straight out. The board, its surround and scoreboards for each theme, and how a dart is aimed, thrown, scored and collected.
import * as THREE from '../vendor/three.min.js';
import { FONT } from '../draw.js';
import { dance, dangle, flame, plank, timber } from '../dungeon.js';
import { brushed } from '../fabshop.js';
import { STRIP } from '../gaming.js';
import { PITCH } from '../room.js';
import { sheet } from '../world.js';
import { aim, best, keep, say } from './kit.js';

const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5], SLICE = Math.PI / 10;
const X = 27.4, Y = 2.05, WALL = PITCH.darts[2], BACK = WALL + 0.16, FACE = WALL + 0.26, OCHE = -0.15; // the wall, the front of the surround, the front of the board, and the line you throw from
const R = 0.55, BULL = 0.02, OUTER = 0.046, TREBLE = [0.254, 0.28], DOUBLE = [0.412, 0.44]; // a real board's proportions, with the narrow rings a touch wider
const EYE = { x: X, z: OCHE - 0.15 }, START = 301;
const DRAWN = 0.8, TIRED = 2, FLIGHT = 0.33, DROP = 9; // seconds to draw back and until your arm gives out, then how long a dart is in the air and how fast it falls
const { min, max, sin, cos, hypot, exp } = Math, ease = t => t * t * (3 - 2 * t), clamp = THREE.MathUtils.clamp, v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/** What a dart scores, from how far right of and above the middle its point is. `ring` is the patch it hit, as [from, to, slice], for lighting it up. */
export function scoreAt(x, y) {
  const r = hypot(x, y); if (r < BULL) return { points: 50, name: 'Bullseye! 50', short: 'Bull', ring: [0, BULL] }; if (r < OUTER) return { points: 25, name: 'Outer bull, 25', short: '25', ring: [BULL, OUTER] };
  if (r >= DOUBLE[1]) return { points: 0, name: r < R ? 'Just outside, no score' : 'Off the board, no score', short: '0' };
  const i = Math.floor((Math.atan2(x, y) / SLICE + 20.5) % 20), n = ORDER[i];
  if (r >= DOUBLE[0]) return { points: n * 2, name: `Double ${n}! ${n * 2}`, short: `D${n}`, ring: [...DOUBLE, i] };
  if (r >= TREBLE[0] && r < TREBLE[1]) return { points: n * 3, name: `Treble ${n}! ${n * 3}`, short: `T${n}`, ring: [...TREBLE, i] };
  return { points: n, name: `Single ${n}`, short: `${n}`, ring: r < TREBLE[0] ? [OUTER, TREBLE[0], i] : [TREBLE[1], DOUBLE[0], i] };
}

// ---------------------------------------------------------------- how it looks

const LOOKS = { // the light and dark beds, the two colours of the rings, the edge and its numbers, then the flights of your darts and the spares
  default: { beds: ['#f0e4c4', '#1d1f20'], rings: ['#2f8a55', '#cf3a2c'], edge: '#17191a', ink: '#f7f3e6', wire: '#cfd6d8', flights: ['#3d92dc', '#f2b632'] },
  dungeon: { beds: ['#c9ac74', '#2c1a0f'], rings: ['#4c6636', '#8c2419'], edge: '#1d120a', ink: '#e9d3a0', wire: '#6d6a74', flights: ['#efe1bd', '#7c2a20'] },
  fab: { beds: ['#e9edee', '#23282c'], rings: ['#2566a8', '#b92f22'], edge: '#17191b', ink: '#f0b41e', wire: '#c3ccd1', flights: ['#f0b41e', '#2b7fd0'] },
  gaming: { beds: ['#39443d', '#121714'], rings: ['#2b6b26', '#86c17b'], edge: '#0b0e0c', ink: '#a9cfa2', wire: '#5d6b61', flights: ['#dfe8da', '#58a34c'] },
};
/** Gives a shape one colour of its own, so parts of different colours can be a single draw. */
const dye = (g, color) => { const o = g.index ? g.toNonIndexed() : g, c = new THREE.Color(color), n = o.attributes.position.count; o.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3)); return o; };
const merge = THREE.mergeGeometries, cyl = (a, b, h, z, n = 10) => new THREE.CylinderGeometry(a, b, h, n).rotateX(Math.PI / 2).translate(0, 0, z);

/** A dart with its point at 0, 0, 0 and its flights towards +z. */
function dartShape(flight, metal) {
  const vane = new THREE.Shape([[0, 0.2], [0.036, 0.226], [0.036, 0.285], [0.012, 0.302], [-0.012, 0.302], [-0.036, 0.285], [-0.036, 0.226]].map(p => new THREE.Vector2(...p)));
  const fins = [0, 1, 2, 3].map(q => { const g = dye(new THREE.ShapeGeometry(vane).rotateX(Math.PI / 2).rotateZ(q * Math.PI / 2 + 0.4), q % 2 ? new THREE.Color(flight).multiplyScalar(0.55) : flight), n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 0.35, 0.94); return g; }); // each side of each vane, lit as if it faced you, or a dart in the board would be a dark smudge
  return merge([dye(cyl(0.0035, 0.001, 0.055, 0.0275, 6), '#d5dadb'), dye(cyl(0.0125, 0.007, 0.025, 0.066), metal), dye(cyl(0.0125, 0.0125, 0.07, 0.112), metal), ...[0.09, 0.105, 0.12, 0.135].map(z => dye(cyl(0.0138, 0.0138, 0.005, z), '#2a2d30')), dye(cyl(0.005, 0.009, 0.075, 0.184, 8), '#22262a'), ...fins]);
}

function drawBoard(c, W, H, { beds, rings, edge, ink }) {
  const k = W / 2 / R; c.fillStyle = edge; c.fillRect(0, 0, W, H); c.translate(W / 2, H / 2);
  const bed = (i, a, b, color) => { c.fillStyle = color; c.beginPath(); c.arc(0, 0, b * k, (i - 0.5) * SLICE - Math.PI / 2, (i + 0.5) * SLICE - Math.PI / 2); c.arc(0, 0, a * k, (i + 0.5) * SLICE - Math.PI / 2, (i - 0.5) * SLICE - Math.PI / 2, true); c.fill(); };
  ORDER.forEach((n, i) => { const dark = i % 2 === 0 ? 1 : 0; bed(i, 0, DOUBLE[1], beds[dark]); bed(i, ...TREBLE, rings[dark]); bed(i, ...DOUBLE, rings[dark]); });
  for (const [r, color] of [[OUTER, rings[0]], [BULL, rings[1]]]) { c.fillStyle = color; c.beginPath(); c.arc(0, 0, r * k, 0, 7); c.fill(); }
  c.fillStyle = ink; c.font = `700 72px ${FONT.text}`; c.textAlign = 'center'; c.textBaseline = 'middle';
  ORDER.forEach((n, i) => { const a = i * SLICE, low = i > 5 && i < 15; c.save(); c.rotate(a); c.translate(0, -(DOUBLE[1] + 0.051) * k); if (low) c.rotate(Math.PI); c.fillText(n, 0, 4); c.restore(); }); // the lower ones are turned the right way up
}

/** The strip you throw along, with the line across it. Its far end is under the board. */
function drawMat(c, W, H, id, col, line) {
  const y = H * line, words = id === 'gaming' ? col.trim : id === 'dungeon' ? '#c9a86a' : id === 'fab' ? '#f0b41e' : '#f7f3e6';
  c.fillStyle = { default: '#1f5a58', dungeon: '#33161c', fab: '#2b3136', gaming: '#101512' }[id]; c.fillRect(0, 0, W, H); c.strokeStyle = { default: '#f2b632', dungeon: '#8a6a3a', fab: '#f0b41e', gaming: STRIP }[id]; c.lineWidth = id === 'fab' ? 26 : 10; c.strokeRect(24, 24, W - 48, H - 48);
  if (id === 'fab') { c.strokeStyle = '#17191b'; c.setLineDash([34, 34]); c.strokeRect(24, 24, W - 48, H - 48); c.setLineDash([]); }
  if (id === 'dungeon') { c.lineWidth = 4; c.strokeRect(44, 44, W - 88, H - 88); for (let i = 0; i < 700; i++) { c.fillStyle = i % 2 ? 'rgba(0,0,0,.16)' : 'rgba(255,220,160,.05)'; c.fillRect(i * 97 % W, i * 211 % H, 3 + i % 9, 3); } }
  c.fillStyle = words; c.textAlign = 'center'; c.font = `96px ${FONT.hand}`; c.fillText('Darts', W / 2, y - 190); c.font = `600 34px ${FONT.text}`; c.fillText('Throw from the line', W / 2, y - 125);
}

/** Two boards beside the target: what you have left, and how your last few turns went. */
function drawScores(c, W, H, id, { left, thrown, turns }) {
  const w = W / 2, ink = { default: '#f4f1e6', dungeon: '#ece7dc', fab: '#1d3f8c', gaming: '#a9cfa2' }[id], soft = { default: '#f2c65a', dungeon: '#c9a86a', fab: '#b92f22', gaming: '#58a34c' }[id], hand = id === 'gaming' ? '700 ' : '', font = id === 'gaming' ? FONT.text : FONT.hand;
  c.fillStyle = { default: '#22403a', dungeon: '#26242c', fab: '#f4f7f7', gaming: '#0b100d' }[id]; c.fillRect(0, 0, W, H); c.textAlign = 'center';
  if (id === 'default' || id === 'dungeon') for (let i = 0; i < 60; i++) { c.fillStyle = 'rgba(255,255,255,.018)'; c.fillRect(i * 173 % W, i * 337 % H, 160, 16 + i % 30); } // old chalk that never quite rubs off
  const text = (s, x, y, size, color) => { c.fillStyle = color; c.font = `${hand}${size}px ${font}`; c.fillText(s, x, y); };
  text('To go', w / 2, 130, 92, soft); text(left, w / 2, 400, left > 99 ? 250 : 290, ink); text('Darts', w / 2, 620, 92, soft); text(thrown, w / 2, 830, 200, ink);
  text('Turns', w * 1.5, 130, 92, soft); turns.slice(-6).forEach((t, i) => text(t, w * 1.5, 290 + i * 132, 120, ink));
  c.strokeStyle = soft; c.globalAlpha = 0.5; c.lineWidth = 5; for (const x of [0, w]) { c.beginPath(); c.moveTo(x + 90, 160); c.lineTo(x + w - 90, 160); c.stroke(); }
}

/** What the board hangs in. Gives back what to click, and which parts of it a dart sticks in: [how far forward, (x, y) => is it there?]. */
function surround({ scene, add, copies, overhead, look }, scores) {
  const { id, c, mat } = look, box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z), targets = [], mid = (WALL + BACK) / 2, deep = BACK - WALL;
  const pane = (at, w, h) => { const g = [0, 1].map(i => { const p = new THREE.PlaneGeometry(w, h).translate((i ? 1 : -1) * at, 0, 0), uv = p.attributes.uv; for (let n = 0; n < 4; n++) uv.setX(n, (uv.getX(n) + i) / 2); return p; }); return merge(g); };
  const hang = (at, w, h, z) => { targets.push(add(pane(at, w, h), scores.material, X, Y, z + 0.002, { cast: false, receive: false })); return [z, (x, y) => Math.abs(Math.abs(x) - at) < w / 2 && Math.abs(y) < h / 2, true]; };
  const shelf = m => add(new THREE.RoundedBoxGeometry(0.86, 0.045, 0.2, 2, 0.015), m, X, SHELF, WALL + 0.12);
  const lamp = (shade, arm) => { // it leans out over the board
    const l = [add(new THREE.CylinderGeometry(0.018, 0.018, 0.66, 8), arm, X, Y + 1.24, WALL + 0.33, { rx: Math.PI / 2, cast: false }), add(new THREE.CylinderGeometry(0.07, 0.17, 0.2, 24, 1, true), shade, X, Y + 1.13, WALL + 0.66, { rx: 0.5, cast: false }), add(new THREE.CircleGeometry(0.15, 24), look.lit('#fff3cf'), X, Y + 1.05, WALL + 0.62, { rx: Math.PI / 2 + 0.5, cast: false })]; overhead.add(...l);
  };
  if (id === 'dungeon') { // the end of a great barrel, with slates hung on chains and a cresset each side
    const old = mat('#ffffff', { map: timber(27) }), iron = mat('#4b4a55', { metalness: 0.6, roughness: 0.5 }), r = 0.8, fires = [];
    targets.push(add(cyl(r, r, deep, 0, 48), old, X, Y, mid)); const staves = Array.from({ length: 26 }, (_, i) => box(0.205, 0.075, 0.24).translate(0, r + 0.02, 0).rotateZ(i * Math.PI / 13)); add(merge(staves), mat('#6a4527'), X, Y, WALL + 0.12);
    add(merge([new THREE.TorusGeometry(r - 0.045, 0.022, 6, 60).translate(0, 0, deep), new THREE.CylinderGeometry(r + 0.075, r + 0.075, 0.07, 48, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.13)]), iron, X, Y, WALL);
    for (const s of [-1, 1]) { add(plank(0.74, 1.3, s + 5, 0.07), old, X + s * 1.32, Y, WALL + 0.06); add(new THREE.CylinderGeometry(0.022, 0.022, 0.16, 8), iron, X + s * 1.32, Y + 1.12, WALL + 0.07, { rx: Math.PI / 2 }); }
    copies(scene, new THREE.TorusGeometry(0.05, 0.014, 6, 12).scale(0.75, 1.5, 1), iron, [-1, 1].flatMap(s => dangle(X + s * 1.32, WALL + 0.11, Y + 1.13, Y + 0.6)), false);
    for (const s of [-1, 1]) { const x = X + s * 2.05, f = flame(0.42); add(merge([new THREE.CylinderGeometry(0.13, 0.07, 0.2, 8, 1, true), box(0.05, 0.5, 0.05, 0, -0.18, -0.16), box(0.05, 0.05, 0.2, 0, -0.08, -0.1)]), mat('#33323b', { metalness: 0.6, roughness: 0.5, side: THREE.DoubleSide }), x, Y + 0.4, WALL + 0.2); f.position.set(x, Y + 0.44, WALL + 0.2); scene.add(f); fires.push(f); }
    shelf(old); return { targets, fires, sticks: [[BACK, (x, y) => hypot(x, y) < r], hang(1.32, 0.58, 1.1, WALL + 0.1)] };
  }
  if (id === 'fab') { // a plate with a painted edge, bolted to the wall, and two whiteboards in steel frames
    const plate = sheet(512, 512), half = 0.74, steel = mat('#ffffff', { map: brushed(66), metalness: 0.3, roughness: 0.42 }), at = 1.2; plate.paint((k, W, H) => {
      k.fillStyle = '#8f999e'; k.fillRect(0, 0, W, H); k.fillStyle = 'rgba(255,255,255,.07)'; for (let i = 0; i < 260; i++) k.fillRect(i * 131 % W - 60, i * 89 % H, 120 + i % 90, 1); k.save(); k.beginPath(); k.rect(0, 0, W, H); k.rect(42, 42, W - 84, H - 84); k.clip('evenodd'); k.fillStyle = '#f0b41e'; k.fillRect(0, 0, W, H); k.fillStyle = '#17191b'; for (let i = -W; i < W * 2; i += 72) { k.beginPath(); k.moveTo(i, 0); k.lineTo(i + 36, 0); k.lineTo(i + 36 - H, H); k.lineTo(i - H, H); k.fill(); } k.restore();
    });
    targets.push(add(box(half * 2, half * 2, deep), steel, X, Y, mid), add(new THREE.PlaneGeometry(half * 2, half * 2), mat('#ffffff', { map: plate.map, metalness: 0.2, roughness: 0.5 }), X, Y, BACK + 0.002, { cast: false }));
    copies(scene, cyl(0.032, 0.032, 0.03, 0, 6), look.metal, [-1, 1].flatMap(a => [-1, 1].map(b => [X + a * 0.68, Y + b * 0.68, BACK + 0.015])));
    add(merge([-1, 1].flatMap(s => [box(0.72, 0.05, 0.07, s * at, 0.65), box(0.72, 0.05, 0.07, s * at, -0.65), box(0.05, 1.3, 0.07, s * at - 0.335), box(0.05, 1.3, 0.07, s * at + 0.335), box(0.66, 1.28, 0.03, s * at)])), steel, X, Y, WALL + 0.035);
    lamp(mat(c.trim, { side: THREE.DoubleSide }), look.dark); shelf(steel); return { targets, sticks: [[BACK, (x, y) => max(Math.abs(x), Math.abs(y)) < half], hang(at, 0.62, 1.24, WALL + 0.052)] };
  }
  if (id === 'gaming') { // a matt disc with a soft ring of light behind it, and two screens
    const shell = mat('#1b221d', { roughness: 0.55 }), r = 0.78, at = 1.24; targets.push(add(cyl(r, r, deep, 0, 72), shell, X, Y, mid));
    add(merge([new THREE.RingGeometry(r, r + 0.035, 72).translate(0, 0, 0.03), ...[-1, 1].map(s => new THREE.PlaneGeometry(0.72, 1.34).translate(s * at, 0, 0.012))]), look.lit(STRIP), X, Y, WALL, { cast: false }); add(new THREE.TorusGeometry(R + 0.05, 0.008, 6, 72), look.lit(c.trim), X, Y, BACK, { cast: false });
    add(merge([-1, 1].map(s => box(0.69, 1.31, 0.06, s * at))), shell, X, Y, WALL + 0.05); shelf(shell); return { targets, sticks: [[BACK, (x, y) => hypot(x, y) < r], hang(at, 0.62, 1.24, WALL + 0.082)] };
  }
  const half = 0.72, at = half * 1.5 + 0.03; // a pub cabinet with its doors open, and a blackboard inside each
  targets.push(add(box(half * 2, half * 2, deep), look.cloth, X, Y, mid));
  add(merge([-1, 1].flatMap(s => [box(0.06, half * 2 + 0.12, 0.3, s * (half + 0.03), 0, 0.15), box(half * 2 + 0.12, 0.06, 0.3, 0, s * (half + 0.03), 0.15), box(half, half * 2 + 0.1, 0.07, s * (at + 0.03), 0, 0.07)]).concat(box(half * 2 + 0.3, 0.07, 0.38, 0, half + 0.09, 0.18))), look.wood, X, Y, WALL);
  add(merge([-1, 1].flatMap(s => [-0.5, 0.5].map(y => new THREE.CylinderGeometry(0.018, 0.018, 0.16, 10).translate(s * (half + 0.06), y, 0.115)))), look.trim, X, Y, WALL);
  lamp(mat('#2f6a69', { side: THREE.DoubleSide }), look.trim); shelf(look.wood); return { targets, sticks: [[BACK, (x, y) => max(Math.abs(x), Math.abs(y)) < half], hang(at + 0.03, 0.6, 1.3, WALL + 0.107)] };
}
const SHELF = Y - 1.12;

// ---------------------------------------------------------------- how it plays

const FORWARD = v3(0, 0, -1), UP = v3(0, 1, 0), gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) * 2; // never more than three

export default {
  id: 'darts', name: 'Darts', keys: [['Hold click or Space', 'draw back'], ['Let go', 'throw, when the ring is small']],
  build(kit) {
    const { scene, add, copies, look } = kit, { id, c, mat } = look, style = LOOKS[id], scores = sheet(1024, 1024), { targets, sticks, fires } = surround(kit, scores);

    // ---- the board, its wires and the strip on the floor
    const face = sheet(1024, 1024); face.paint((k, W, H) => drawBoard(k, W, H, style)); targets.push(add(new THREE.CircleGeometry(R, 72), mat('#ffffff', { map: face.map, emissive: '#ffffff', emissiveMap: face.map, emissiveIntensity: id === 'dungeon' ? 0.45 : 0.22, roughness: 0.9 }), X, Y, FACE, { cast: false }));
    add(cyl(R, R, FACE - WALL - 0.002, 0, 56), mat(style.edge), X, Y, (FACE + WALL) / 2 - 0.002);
    add(merge([BULL, OUTER, ...TREBLE, ...DOUBLE, R - 0.012].map(r => new THREE.TorusGeometry(r, 0.0021, 4, r < 0.1 ? 28 : 80)).concat(ORDER.map((_, i) => new THREE.BoxGeometry(0.0036, DOUBLE[1] - OUTER, 0.004).translate(0, (DOUBLE[1] + OUTER) / 2, 0).rotateZ((i + 0.5) * SLICE)))), mat(style.wire, { metalness: 0.5, roughness: 0.35 }), X, Y, FACE + 0.001, { cast: false });
    const near = 0.25, long = near - WALL - 0.12, rug = sheet(512, 1536); rug.paint((k, W, H) => drawMat(k, W, H, id, c, 1 - (near - OCHE) / long)); add(new THREE.PlaneGeometry(1.3, long), mat('#ffffff', { map: rug.map, roughness: 0.95 }), X, 0.012, near - long / 2, { rx: -Math.PI / 2, cast: false });
    add(new THREE.RoundedBoxGeometry(1.3, 0.05, 0.07, 2, 0.015), id === 'gaming' ? look.lit(c.trim) : id === 'dungeon' ? look.metal : look.trim, X, 0.03, OCHE);

    // ---- the darts. Yours stand on the shelf until you play, beside a spare set
    const dartMat = mat('#ffffff', { vertexColors: true, metalness: 0.3, roughness: 0.4 }), down = new THREE.Quaternion().setFromUnitVectors(FORWARD, v3(0, -1, 0)), shape = dartShape(style.flights[0], id === 'dungeon' ? '#8a8791' : id === 'gaming' ? '#6f7d74' : '#b9a36a');
    copies(scene, dartShape(style.flights[1], '#a9b2b8').rotateX(-Math.PI / 2), dartMat, [0.12, 0.22, 0.32].map(x => [X + x, SHELF - 0.03, WALL + 0.13]));
    const darts = [-0.32, -0.22, -0.12].map(x => { const o = add(shape, dartMat, X + x, SHELF - 0.03, WALL + 0.13); o.quaternion.copy(down); return { o, home: o.position.clone(), mode: 'home', t: 1, from: v3(), turned: new THREE.Quaternion(), v: v3() }; });
    const glow = add(new THREE.RingGeometry(0, 0.01, 8), new THREE.MeshBasicMaterial({ color: id === 'gaming' ? '#d8f0d2' : '#fff2b8', transparent: true, opacity: 0, depthWrite: false, toneMapped: false }), X, Y, FACE + 0.004, { cast: false, receive: false }); glow.visible = false;
    const ring = add(merge([dye(new THREE.RingGeometry(0.88, 1, 40), '#ffd75e'), dye(new THREE.RingGeometry(1, 1.08, 40), '#10181a'), dye(new THREE.CircleGeometry(0.17, 12), '#10181a'), dye(new THREE.CircleGeometry(0.11, 12).translate(0, 0, 0.001), '#ffd75e')]), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false, toneMapped: false }), X, Y, FACE, { cast: false, receive: false }); ring.renderOrder = 9; ring.visible = false;

    // ---- the state of play
    let playing = false, calm = false, hold = null, wants = false, wait = 0, hand = -1, over = false, bust = false, clock = 0, burn = 0, lean = 0, shake = [0, 0], was = null, drift = [0, 0];
    let left = START, began = START, thrown = 0, turn = [], turns = [];
    const write = () => scores.paint((k, W, H) => drawScores(k, W, H, id, { left, thrown, turns })), total = () => turn.reduce((n, s) => n + s.points, 0); write();
    const fresh = () => { left = began = START; thrown = 0; turn = []; turns = []; over = bust = false; write(); };
    const move = (d, mode) => { d.from.copy(d.o.position); d.turned.copy(d.o.quaternion); d.t = 0; d.mode = mode; };
    const take = n => { hand = n; move(darts[n], 'hand'); };
    /** The next turn: your darts come back from the board, the first one straight to your hand. */
    const collect = () => { wait = 0; if (!over) { turn = []; began = left; bust = false; } for (const d of darts) if (d.mode !== 'home') move(d, 'home'); take(0); };

    /** How far a throw might stray just now, and how much it will fall short. Drawing back steadies you, and holding on too long tires you. */
    const nerve = () => { const drawn = min(1, (hold ?? 0.25) / DRAWN), tired = clamp(((hold || 0) - TIRED) / 2.2, 0, 1); return { stray: 0.014 + 0.055 * (1 - drawn) + 0.05 * tired, fall: 0.2 * (1 - drawn) ** 1.5, drawn, tired }; };
    /** Where the middle of your view meets the board, if it is anywhere near. */
    const mark = ({ from, dir }) => { if (dir.z > -0.2) return null; const p = from.clone().addScaledVector(dir, (FACE - from.z) / dir.z); return hypot(p.x - X, p.y - Y) < 1.9 ? p : null; };

    function toss() {
      const n = nerve(), d = darts[hand], p = mark(aim()); hold = null; if (!p) { say('Face the board first.'); return; }
      p.x += gauss() * n.stray + clamp(-drift[0] * 0.05, -0.09, 0.09); p.y += gauss() * n.stray - n.fall + clamp(drift[1] * 0.05, -0.09, 0.09); // still swinging the mouse as you let go pulls the dart along
      move(d, 'fly'); d.v.copy(p).sub(d.from).divideScalar(FLIGHT); d.v.y += DROP * FLIGHT / 2; hand = -1;
      const at = z => { const t = (z - d.from.z) / d.v.z; return [d.from.x + d.v.x * t - X, d.from.y + d.v.y * t - DROP * t * t / 2 - Y, t]; }; // where it will be once it is that far forward
      const hit = [[FACE, (x, y) => hypot(x, y) < R], ...sticks].map(([z, there, slate]) => ({ at: at(z), there, slate })).find(s => s.there(s.at[0], s.at[1])); [d.x, d.y, d.lands] = hit?.at || at(WALL + 0.01); d.stuck = !!hit; d.slate = !!hit?.slate; d.nerve = n;
    }

    function land(d) {
      const s = scoreAt(d.x, d.y); d.t = 0; d.o.position.set(X + d.x, Y + d.y, d.from.z + d.v.z * d.lands); point(d, d.lands); d.turned.copy(d.o.quaternion); d.mode = d.stuck ? 'stuck' : 'drop'; if (d.stuck) d.o.position.addScaledVector(v3(0, 0, -1).applyQuaternion(d.o.quaternion), 0.022); else d.v.set(d.v.x * 0.15, 0.4, 1.1);
      thrown++; turn.push(s); left -= s.points;
      let words = d.slate ? 'That was the scoreboard, no score' : d.stuck ? s.name : 'Off the wall, no score'; if (!s.points || s.points < 7) words += d.nerve.drawn < 0.7 ? '. Hold a little longer' : d.nerve.tired > 0.3 ? '. Let go a little sooner' : '';
      if (left === 0) { over = true; const top = best('darts'), better = top === null || thrown < top; if (better) keep('darts', thrown); words = `${s.name.replace(/, .*/, '')}. Out in ${thrown} darts!${better ? ' Your best yet.' : ''}`; } else if (left < 0) { bust = true; left = began; words = `Bust, back to ${began}`; } else if (turn.length === 3) words = total() === 180 ? 'One hundred and eighty!' : `${words}. ${total()} for the turn, ${left} to go`;
      say(words, over ? 8 : 3.4); if (s.ring && !over) light(s.ring);
      if (over || bust || turn.length === 3) { turns.push(bust ? 'Bust' : total()); wait = over ? 2.6 : 1.5; } else if (playing) take(turn.length); write();
    }
    /** Lights up the patch you hit, for a moment. */
    const light = ([a, b, i]) => { glow.geometry.dispose(); glow.geometry = i === undefined ? new THREE.RingGeometry(a, b, 32) : new THREE.RingGeometry(a, b, 8, 1, Math.PI / 2 - (i + 0.5) * SLICE, SLICE); glow.visible = true; glow.material.opacity = 0.75; };
    /** Points a dart the way it is flying. */
    const way = v3(), point = (d, t) => d.o.quaternion.setFromUnitVectors(FORWARD, way.set(d.v.x, d.v.y - DROP * t, d.v.z).normalize());

    const side = v3(), over_ = v3(), spot = v3(), turned = new THREE.Quaternion(), flat = new THREE.Quaternion(), lie = v3();
    const steps = {
      home(d) { const k = ease(d.t); d.o.position.lerpVectors(d.from, d.home, k); d.o.position.z += sin(k * Math.PI) * 0.3; d.o.quaternion.slerpQuaternions(d.turned, down, k); },
      /** In your hand: low and to the right, pointing where you look, and nearer your ear the further you draw it back. */
      hand(d) {
        const { from, dir } = aim(), back = ease(min(1, (hold || 0) / DRAWN)); side.crossVectors(dir, UP).normalize(); over_.crossVectors(side, dir); spot.copy(from).addScaledVector(dir, 1 - back * 0.26).addScaledVector(side, 0.25 - back * 0.05).addScaledVector(over_, -0.2 + back * 0.035);
        turned.setFromUnitVectors(FORWARD, lie.copy(from).addScaledVector(dir, 2.6).sub(spot).normalize()); const k = ease(d.t); d.o.position.lerpVectors(d.from, spot, k); d.o.quaternion.slerpQuaternions(d.turned, turned, k);
      },
      fly(d, dt) { d.air = (d.air || 0) + dt; if (d.air >= d.lands) { d.air = 0; land(d); return; } const t = d.air; d.o.position.set(d.from.x + d.v.x * t, d.from.y + d.v.y * t - DROP * t * t / 2, d.from.z + d.v.z * t); point(d, t); },
      stuck(d) { d.o.quaternion.copy(d.turned); if (d.t < 1 && !calm) d.o.rotateX(sin(d.t * 26) * exp(-d.t * 6) * 0.09); }, // it quivers
      drop(d, dt) { if (d.o.position.y <= 0.03) return; d.v.y -= DROP * dt; d.o.position.addScaledVector(d.v, dt); d.o.rotateX(dt * 7); if (d.o.position.y <= 0.03) { d.o.position.y = 0.03; d.o.quaternion.copy(flat.setFromUnitVectors(FORWARD, lie.set(sin(d.x * 40), -0.05, cos(d.x * 40)).normalize())); } },
    };
    const PACE = { home: 2.2, hand: 3.4, stuck: 1.4, fly: 0, drop: 0 }; // how quickly each of those gets done

    return {
      targets, stand: { ...EYE, yaw: 0, pitch: 0 },
      get power() { return hold === null ? null : hold < DRAWN ? hold / DRAWN * 0.6 : hold < TIRED ? 0.6 + (hold - DRAWN) / (TIRED - DRAWN) * 0.1 : min(1, 0.7 + (hold - TIRED) / 2.2 * 0.3); },
      start() { playing = true; was = null; shake = [0, 0]; lean = 0; if (over) fresh(); collect(); say(thrown ? `Welcome back. ${left} to go.` : 'Start at 301 and get to nothing, in as few darts as you can.', 5); },
      stop() {
        const flying = darts.find(d => d.mode === 'fly'); playing = false; if (flying) land(flying); if (turn.length && !over && !wait) { turns.push(total()); write(); } if (!over) { turn = []; began = left; bust = false; }
        hold = null; wants = false; wait = 0; hand = -1; ring.visible = glow.visible = false; for (const d of darts) { d.mode = 'home'; d.t = 1; d.air = 0; d.o.position.copy(d.home); d.o.quaternion.copy(down); }
      },
      press() { if (wait) { collect(); return; } wants = true; },
      release() { wants = false; if (hold !== null) toss(); },
      cancel() { wants = false; hold = null; },
      again() { hold = null; wants = false; for (const d of darts) d.air = 0; fresh(); collect(); say('A new game. 301 to go.'); },
      score: () => [['To go', `${left}`], ['This turn', turn.length ? turn.map(s => s.short).join(', ') : 'No darts yet'], ['Darts thrown', `${thrown}`]],
      bestText: n => `${n} darts`,
      pose(walk, dt) {
        const n = nerve(), k = calm ? 0.4 : 1, size = (hold === null ? 0.007 : 0.0065 - 0.0045 * n.drawn + 0.016 * n.tired) * k; clock += dt;
        const yaw = walk.yaw - shake[0], pitch = walk.pitch - shake[1]; if (was && dt > 0) { const q = 1 - exp(-14 * dt); drift[0] += ((yaw - was[0]) / dt - drift[0]) * q; drift[1] += ((pitch - was[1]) / dt - drift[1]) * q; } else drift = [0, 0]; was = [yaw, pitch];
        shake = [size * (sin(clock * 1.3) + 0.5 * sin(clock * 2.9 + 1)), size * (cos(clock * 1.7) + 0.5 * sin(clock * 3.7))]; walk.yaw = yaw + shake[0]; walk.pitch = clamp(pitch + shake[1], -1.45, 1.2);
        lean += ((calm ? 0 : hold === null ? 0 : 0.6 * n.drawn) - lean) * (1 - exp(-6 * dt)); const flat_ = cos(walk.pitch); // you lean in along the line you are looking, so what you aimed at stays put
        walk.pos.set(EYE.x - sin(walk.yaw) * flat_ * lean, 2.05 + sin(walk.pitch) * lean, EYE.z - cos(walk.yaw) * flat_ * lean);
      },
      frame(dt, still) {
        calm = still; if (fires && !still) { burn += dt; fires.forEach((f, i) => dance(f, burn, i + 5)); } if (!playing && darts.every(d => d.mode === 'home' && d.t >= 1)) return;
        for (const d of darts) { if (d.t < 1 && PACE[d.mode]) d.t = min(1, d.t + dt * PACE[d.mode] * (still ? 4 : 1)); steps[d.mode](d, dt); }
        if (wait && (wait -= dt) <= 0) collect(); if (glow.visible && (glow.material.opacity -= dt * 1.1) <= 0) glow.visible = false;
        if (hold !== null) hold += dt; else if (wants && hand >= 0 && darts[hand].t > 0.6) { if (over) fresh(); wants = false; hold = 0; }
        const p = hand >= 0 && playing ? mark(aim()) : null; ring.visible = !!p; if (p) { ring.position.copy(p); ring.scale.setScalar(0.018 + nerve().stray * 1.3); }
      },
    };
  },
};
