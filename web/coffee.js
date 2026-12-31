// The coffee machine by the lounge: a Sage Barista Express on a counter of its own. Click it and it makes you a coffee, and click again to drink it.
// Inside here x runs to the right as you face the machine, z comes out towards you, and the wall is at z = -0.45.
import * as THREE from './vendor/three.min.js';
import { FONT } from './draw.js';
import { dance, flame, timber } from './dungeon.js';
import { brushed } from './fabshop.js';
import { STRIP } from './gaming.js';
import { COFFEE } from './room.js';
import { theme } from './theme.js';
import { sheet } from './world.js';

const TOP = 0.9, W = 0.8, LEAN = 0.077; // the counter's height, the machine's width, and how far its front panel leans back
const { sin, cos, PI, min, max } = Math, V = p => new THREE.Vector3(...p);
const dice = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const ease = k => { k = min(1, max(0, k)); return k * k * (3 - 2 * k); };
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), soft = (w, h, d, r = 0.02) => new THREE.RoundedBoxGeometry(w, h, d, 3, min(r, w / 2.1, h / 2.1, d / 2.1));
const cyl = (r, h, n = 28, top = r) => new THREE.CylinderGeometry(top, r, h, n), ring = (r, thick, n = 36) => new THREE.TorusGeometry(r, thick, 10, n);
const lathe = (points, n = 32) => new THREE.LatheGeometry(points.map(p => new THREE.Vector2(...p)), n);
const tube = (r, ...points) => new THREE.TubeGeometry(points.length > 2 ? new THREE.CatmullRomCurve3(points.map(V)) : new THREE.LineCurve3(...points.map(V)), points.length > 2 ? 20 : 1, r, 12);

// ---------------------------------------------------------------- how each theme dresses it. The machine itself only changes in the gaming den, which has the black one

const LOOKS = {
  default: { sky: ['#f4f7f7', '#c3cccd', '#7c8a8c', '#2c3638', '#8e8e8b', '#5a5854'], lamp: '#ffffff', shine: 1.25, cup: ['#ffffff', '#ffffff'], stack: ['#ffffff', '#ffffff'], wood: '#8a5a34' },
  dungeon: { sky: ['#6a5a52', '#a0846c', '#8a6b58', '#3c3440', '#8c6f58', '#3a2c28'], lamp: '#ffd9a0', shine: 1.5, cup: ['#8f939b', '#b9bdc4'], stack: ['#7d4a34', '#94604a'], wood: '#4a2c18' },
  fab: { sky: ['#f4f8fa', '#c0cad0', '#7a878e', '#2a3238', '#868e93', '#4d5458'], lamp: '#ffffff', shine: 1.25, cup: ['#f4f3ea', '#1f4f96'], stack: ['#f4f3ea', '#1f4f96'], wood: '#17191b' },
  gaming: { sky: ['#c3cdc6', '#8c9a90', '#4a564e', '#1d2520', '#56655a', '#1c2420'], lamp: '#eef6ef', shine: 1.7, cup: ['#2a332d', '#4c8a42'], stack: ['#2a332d', '#4c8a42'], wood: '#101411' },
};

/** A blurry painting of the room, for shiny things to reflect. Without one, metal has nothing to shine with. Kept, because the theme changes back and forth. */
const rooms = {};
function reflection(id) {
  if (rooms[id]) return rooms[id]; const { sky, lamp } = LOOKS[id], s = sheet(512, 256);
  s.paint((c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h); [0, 0.36, 0.47, 0.52, 0.6, 1].forEach((at, i) => g.addColorStop(at, sky[i])); c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.fillStyle = lamp; for (const [x, y, lw, lh] of [[60, 34, 46, 60], [150, 20, 30, 70], [262, 30, 60, 56], [400, 24, 40, 80]]) c.fillRect(x, y, lw, lh); // windows and lamps
    c.globalAlpha = 0.45; for (const [x, lw] of [[96, 14], [172, 10], [232, 22], [330, 16]]) c.fillRect(x, 96, lw, 110); c.globalAlpha = 1; c.fillStyle = 'rgba(10,14,16,.35)'; for (const [x, lw] of [[70, 12], [200, 20], [300, 18], [450, 26]]) c.fillRect(x, 90, lw, 80);
  });
  s.map.mapping = THREE.EquirectangularReflectionMapping; return (rooms[id] = s.map);
}

/** Collects parts, then makes one mesh per material. The picture on each part is laid on flat from the front, side or top, so brush marks run level all over. */
function collect(parent) {
  const sets = new Map(), o = new THREE.Object3D();
  const put = (material, geometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.updateMatrix(); const g = geometry.index ? geometry.toNonIndexed() : geometry, p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv, round = geometry.type === 'LatheGeometry';
    if (round) for (let i = 0; i < p.count; i++) uv.setXY(i, uv.getX(i) * 0.87, p.getY(i)); g.applyMatrix4(o.matrix); // things turned on a lathe keep their rings
    if (!round) for (let i = 0; i < p.count; i++) { const a = Math.abs(n.getX(i)), b = Math.abs(n.getY(i)), c = Math.abs(n.getZ(i)); uv.setXY(i, a > b && a > c ? p.getZ(i) : p.getX(i), b >= a && b > c ? p.getZ(i) : p.getY(i)); }
    if (!sets.has(material)) sets.set(material, []); sets.get(material).push(g); return put;
  };
  put.done = () => { for (const [material, parts] of sets) { const m = new THREE.Mesh(THREE.mergeGeometries(parts), material); m.castShadow = !material.transparent; m.receiveShadow = !material.transparent; parent.add(m); } sets.clear(); };
  return put;
}

/** A solid with this outline seen from the side, as [z, y] points going round, and its corners softened. */
function profile(points, wide, r = 0.03, bevel = 0.012) {
  const s = new THREE.Shape(), n = points.length, near = (a, b) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]), k = min(r, d / 2) / d; return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; };
  points.forEach((p, i) => { const from = near(p, points[(i + n - 1) % n]), to = near(p, points[(i + 1) % n]); if (i) s.lineTo(...from); else s.moveTo(...from); s.quadraticCurveTo(...p, ...to); }); s.closePath();
  const deep = wide - bevel * 2; return new THREE.ExtrudeGeometry(s, { depth: deep, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 3, curveSegments: 6 }).translate(0, 0, -deep / 2).rotateY(-PI / 2);
}

// ---------------------------------------------------------------- cups and beans

const CUP = 0.126; // how tall a cup is, whichever kind
const SHAPES = {
  cup: [[0, 0], [0.036, 0], [0.041, 0.006], [0.059, 0.04], [0.068, 0.085], [0.0708, 0.113], [0.0708, 0.114], [0.0715, 0.121], [0.069, 0.126], [0.0657, 0.119], [0.0657, 0.118], [0.0605, 0.08], [0.05, 0.035], [0.03, 0.014], [0, 0.012]],
  mug: [[0, 0], [0.061, 0], [0.066, 0.006], [0.066, 0.06], [0.066, 0.113], [0.066, 0.114], [0.0705, 0.122], [0.067, 0.126], [0.062, 0.118], [0.062, 0.117], [0.062, 0.06], [0.061, 0.025], [0.052, 0.014], [0, 0.012]],
};
/** A cup standing on y = 0 with its handle to the right, painted one colour with another round the rim. */
function cupShape(kind, [body, rim]) {
  const points = SHAPES[kind], a = new THREE.Color(body), b = new THREE.Color(rim), paint = (g, pick) => { const n = g.attributes.position.count, list = new Float32Array(n * 3); for (let i = 0; i < n; i++) pick(i).toArray(list, i * 3); g.setAttribute('color', new THREE.BufferAttribute(list, 3)); return g.toNonIndexed(); };
  const handle = kind === 'cup' ? new THREE.TorusGeometry(0.03, 0.008, 8, 18, PI * 1.25).rotateZ(-PI * 0.62).translate(0.07, 0.075, 0) : new THREE.TorusGeometry(0.036, 0.0085, 8, 18, PI * 1.1).rotateZ(-PI * 0.55).translate(0.066, 0.066, 0);
  return THREE.mergeGeometries([paint(lathe(points, 36), i => (i % points.length > 5 && i % points.length < 10 ? b : a)), paint(handle, () => a)]);
}
/** One bean: an egg with a dark crease along the top. */
function beanShape() {
  const g = new THREE.SphereGeometry(1, 8, 6), p = g.attributes.position, tone = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) tone.fill(p.getY(i) > 0.3 && Math.abs(p.getZ(i)) < 0.25 ? 0.25 : 1, i * 3, i * 3 + 3);
  g.setAttribute('color', new THREE.BufferAttribute(tone, 3)); return g.scale(0.0155, 0.0085, 0.0108);
}

// ---------------------------------------------------------------- pictures

/** A transparent picture to lay over the steel. */
const print = (w, h, paint) => { const s = sheet(w, h, { transparent: true }); s.paint((c, a, b) => { c.clearRect(0, 0, a, b); paint(c, a, b); }); return s; };
/** The writing on the front panel, a light round each button, and the name. 1,000 dots to a unit, from the panel's left edge and top. */
const panelPrint = (ink, light) => print(1520, 600, c => {
  c.scale(2, 2); c.textAlign = 'center'; const write = (t, x, y, size = 10.5, space = '0.6px', weight = 700) => { c.fillStyle = ink; c.letterSpacing = space; c.font = `${weight} ${size}px ${FONT.text}`; c.fillText(t, x, y); };
  for (const [x, on] of [[45, 1], [125, 0], [562, 0], [637, 0], [712, 0]]) { c.fillStyle = '#15181a'; c.beginPath(); c.arc(x, 128, 31, 0, 7); c.fill(); c.strokeStyle = on ? light : 'rgba(255,255,255,.4)'; c.lineWidth = on ? 3.5 : 2; c.beginPath(); c.arc(x, 128, 28.4, 0, 7); c.stroke(); }
  write('POWER', 45, 182); write('FILTER', 125, 182); write('SIZE', 125, 195); write('GRIND AMOUNT', 224, 206); write('PROGRAM', 562, 182); write('1 CUP', 637, 182); write('2 CUP', 712, 182); write('LESS', 178, 188, 8.5); write('MORE', 270, 188, 8.5);
  c.fillStyle = ink; for (let i = 0; i <= 10; i++) { const a = -2.25 + i * 0.45; c.beginPath(); c.arc(224 + sin(a) * 57, 128 - cos(a) * 57, 1.4 + i * 0.17, 0, 7); c.fill(); }
  write('SAGE', 381, 270, 30, '9px'); write('the Barista Express™', 90, 268, 13, '0.2px', 400);
});
const gaugePrint = () => { const s = sheet(384, 384); s.paint((c, w) => {
  const R = w / 2, turn = v => (-135 + v * 270 - 90) * PI / 180, arc = (a, b, r, wide, ink) => { c.strokeStyle = ink; c.lineWidth = wide; c.beginPath(); c.arc(R, R, r, turn(a), turn(b)); c.stroke(); }; c.fillStyle = '#f1f2ef'; c.fillRect(0, 0, w, w);
  arc(0, 1, 158, 3, '#30363a'); arc(0.1, 0.36, 140, 26, '#b9bfc1'); arc(0.45, 0.78, 140, 26, '#4a5256'); arc(0.82, 1, 140, 26, '#d9dcdc'); for (let i = 0; i <= 20; i++) { const a = turn(i / 20), r = i % 5 ? 164 : 152; c.strokeStyle = '#30363a'; c.lineWidth = i % 5 ? 2 : 4; c.beginPath(); c.moveTo(R + cos(a) * r, R + sin(a) * r); c.lineTo(R + cos(a) * 172, R + sin(a) * 172); c.stroke(); }
  c.fillStyle = '#23282b'; c.textAlign = 'center'; c.font = `700 22px ${FONT.text}`; c.fillText('ESPRESSO', R, 122); c.fillText('RANGE', R, 146); c.font = `400 16px ${FONT.text}`; c.fillText('PRE-INFUSION', R + 16, 254); c.font = `700 19px ${FONT.text}`; c.fillText('PRESSURE', R, 318);
}); return s; };
const cremaPrint = () => { const s = sheet(128, 128), rnd = dice(5); s.paint((c, w) => { const g = c.createRadialGradient(64, 64, 6, 64, 64, 64); g.addColorStop(0, '#c98b4a'); g.addColorStop(0.75, '#b87434'); g.addColorStop(1, '#8a4e1e'); c.fillStyle = g; c.fillRect(0, 0, w, w); for (let i = 0; i < 60; i++) { c.strokeStyle = rnd() > 0.5 ? 'rgba(122,62,20,.3)' : 'rgba(236,190,122,.35)'; c.lineWidth = 1 + rnd() * 2; const a = rnd() * 7, r = rnd() * 58; c.beginPath(); c.arc(64, 64, r, a, a + 0.3 + rnd()); c.stroke(); } }); return s; };
/** A round smudge: black for shade, white for steam, and coloured for a glow. */
const smudge = rgb => print(128, 128, c => { const g = c.createRadialGradient(64, 64, 2, 64, 64, 63); for (const [at, a] of [[0, 1], [0.35, 0.62], [0.7, 0.16], [1, 0]]) g.addColorStop(at, `rgba(${rgb},${a})`); c.fillStyle = g; c.fillRect(0, 0, 128, 128); });
/** Stainless steel, finely brushed, with a soft sheen across it. The lines run level. */
function grain() { const s = sheet(512, 512), rnd = dice(6); s.paint((c, w, h) => { const g = c.createLinearGradient(0, 0, w, 0); [['#c3c8ca', 0], ['#b9bec1', 0.2], ['#eef1f2', 0.47], ['#dfe3e5', 0.6], ['#b6bbbe', 0.85], ['#c3c8ca', 1]].forEach(([ink, at]) => g.addColorStop(at, ink)); c.fillStyle = g; c.fillRect(0, 0, w, h); for (let i = 0; i < 2600; i++) { c.fillStyle = rnd() > 0.5 ? `rgba(255,255,255,${rnd() * 0.13})` : `rgba(40,48,54,${rnd() * 0.1})`; const x = rnd() * w, y = rnd() * h, long = 120 + rnd() * 380; for (const dx of [0, -w]) c.fillRect(x + dx, y, long, 0.7 + rnd() * 0.7); } }); s.map.wrapS = s.map.wrapT = THREE.RepeatWrapping; s.map.repeat.set(1.15, 2.6); s.map.offset.x = 0.42; return s.map; }
/** Pale oak, its grain running along. */
function oak() { const s = sheet(1024, 512), rnd = dice(12); s.paint((c, w, h) => { for (let r = 0; r < 4; r++) { c.fillStyle = `hsl(36 ${40 + rnd() * 6}% ${74 + rnd() * 5}%)`; c.fillRect(0, r * h / 4, w, h / 4); } for (let i = 0; i < 130; i++) { const y = rnd() * h; c.strokeStyle = `rgba(120,82,42,${0.05 + rnd() * 0.13})`; c.lineWidth = 0.8 + rnd() * 2; c.beginPath(); c.moveTo(0, y); c.bezierCurveTo(w * 0.3, y + rnd() * 14 - 7, w * 0.6, y + rnd() * 14 - 7, w, y); c.stroke(); } }); s.map.wrapS = s.map.wrapT = THREE.RepeatWrapping; return s.map; }

// ---------------------------------------------------------------- the counter

/** A counter to suit the theme, 2.3 wide, with its top at TOP. */
function counter(id, put, m) {
  const long = 2.3, deep = 0.93, z = 0.025, front = z + deep / 2; // out as far as 0.49
  if (id === 'default') {
    const wood = m('#ffffff', { map: oak(), roughness: 0.55 }), body = m('#3a5a5d', { roughness: 0.75 }), kick = m('#16393a'), brass = m('#d9a53a', { metalness: 0.7, roughness: 0.3 });
    put(wood, soft(long, 0.06, deep, 0.015), 0, TOP - 0.03, z)(wood, box(long - 0.08, 0.68, deep - 0.1), 0, 0.5, z - 0.02)(kick, box(long - 0.2, 0.16, deep - 0.24), 0, 0.08, z - 0.04);
    for (const x of [-0.735, 0, 0.735]) put(body, soft(0.715, 0.64, 0.03, 0.008), x, 0.5, front - 0.055)(brass, tube(0.009, [x - 0.12, 0.73, front - 0.012], [x + 0.12, 0.73, front - 0.012]))(brass, box(0.014, 0.014, 0.035), x - 0.1, 0.73, front - 0.03)(brass, box(0.014, 0.014, 0.035), x + 0.1, 0.73, front - 0.03);
  } else if (id === 'dungeon') { // a trestle of old planks strapped with iron, and a red cloth with a gold edge, because somebody is very proud of it
    const wood = m('#ffffff', { map: timber(30) }), dark = m('#ffffff', { map: timber(19, 9) }), iron = m('#4b4a55', { metalness: 0.5, roughness: 0.5 }), cloth = m('#7a1d2a', { roughness: 0.95 }), gold = m('#c39a45', { roughness: 0.6 }), sack = m('#6f5f45', { roughness: 1 });
    [0, 1, 2].forEach(i => put(wood, soft(long - (i % 2) * 0.03, 0.09, deep / 3 - 0.008, 0.012), (i % 2) * 0.012, TOP - 0.045, z + (i - 1) * deep / 3)); put(dark, box(long - 0.25, 0.09, 0.07), 0, TOP - 0.14, front - 0.12)(dark, box(long - 0.3, 0.05, deep - 0.2), 0, 0.2, z);
    for (const x of [-1, 1]) { for (const zz of [z - 0.36, z + 0.36]) put(dark, soft(0.13, TOP - 0.09, 0.13, 0.015), x * 1.0, (TOP - 0.09) / 2, zz)(iron, box(0.142, 0.05, 0.142), x * 1.0, 0.2, zz); put(iron, box(0.07, 0.012, deep + 0.012), x * 0.84, TOP + 0.001, z)(iron, box(0.07, 0.1, 0.012), x * 0.84, TOP - 0.045, front + 0.004); for (const zz of [-0.3, 0, 0.3]) put(iron, new THREE.SphereGeometry(0.018, 10, 6), x * 0.84, TOP + 0.005, z + zz); }
    put(cloth, box(0.92, 0.007, deep - 0.03), 0, TOP + 0.003, z + 0.02)(cloth, box(0.92, 0.2, 0.008), 0, TOP - 0.1, front + 0.008)(gold, box(0.92, 0.024, 0.011), 0, TOP - 0.188, front + 0.008); for (let i = 0; i < 24; i++) put(gold, cyl(0.007, 0.036, 6), -0.445 + i * 0.0387, TOP - 0.215, front + 0.008);
    put(sack, lathe([[0, 0], [0.15, 0], [0.195, 0.045], [0.205, 0.12], [0.18, 0.23], [0.1, 0.31], [0.062, 0.34], [0.075, 0.38], [0.105, 0.41], [0.09, 0.412], [0, 0.36]], 20), -0.52, 0.225, 0.06)(iron, ring(0.066, 0.01, 18), -0.52, 0.565, 0.06, PI / 2)(wood, cyl(0.17, 0.4, 20), 0.5, 0.4, 0.02, 0, 0, PI / 2); for (const x of [0.36, 0.64]) put(iron, ring(0.172, 0.011), x, 0.4, 0.02, 0, PI / 2);
  } else if (id === 'fab') {
    const steel = m('#ffffff', { map: brushed(56, 9), metalness: 0.55, roughness: 0.42 }), dark = m('#30373d', { metalness: 0.35, roughness: 0.5 }), red = m('#b92f22', { roughness: 0.4 }), yellow = m('#e3ad1c', { roughness: 0.5 }), chrome = m('#dfe6ea', { metalness: 0.8, roughness: 0.25 });
    put(steel, soft(long, 0.05, deep, 0.01), 0, TOP - 0.025, z)(dark, box(long - 0.08, 0.08, deep - 0.08), 0, TOP - 0.09, z)(steel, box(long - 0.12, 0.03, deep - 0.12), 0, 0.2, z); for (const x of [-1, 1]) for (const zz of [z - 0.38, z + 0.38]) put(dark, box(0.08, TOP - 0.05, 0.08), x * 1.06, (TOP - 0.05) / 2, zz)(yellow, box(0.083, 0.09, 0.083), x * 1.06, 0.06, zz);
    put(red, soft(0.72, 0.52, 0.74, 0.015), -0.62, 0.53, z); for (let i = 0; i < 4; i++) put(dark, box(0.7, 0.008, 0.01), -0.62, 0.4 + i * 0.12, front - 0.09)(chrome, box(0.5, 0.018, 0.022), -0.62, 0.36 + i * 0.12, front - 0.085); // drawers
    put(yellow, cyl(0.15, 0.42, 26), 0.25, 0.425, 0.05)(dark, ring(0.15, 0.012), 0.25, 0.56, 0.05, PI / 2)(dark, ring(0.15, 0.012), 0.25, 0.3, 0.05, PI / 2)(dark, soft(0.5, 0.26, 0.4, 0.02), 0.72, 0.345, 0.05)(chrome, box(0.12, 0.03, 0.02), 0.72, 0.4, 0.255);
  } else {
    const black = m('#1d2420', { roughness: 0.6 }), top = m('#262e29', { roughness: 0.42 }), glow = new THREE.MeshBasicMaterial({ color: STRIP, toneMapped: false });
    put(top, soft(long, 0.05, deep, 0.012), 0, TOP - 0.025, z)(black, box(long - 0.1, 0.7, deep - 0.12), 0, 0.49, z - 0.02)(black, box(long - 0.3, 0.14, deep - 0.26), 0, 0.07, z - 0.05)(glow, box(long - 0.12, 0.014, 0.014), 0, TOP - 0.06, front - 0.045)(glow, box(long - 0.32, 0.012, 0.012), 0, 0.128, front - 0.17);
    for (const x of [-0.735, 0, 0.735]) put(top, soft(0.715, 0.66, 0.03, 0.006), x, 0.49, front - 0.07);
  }
}

// ---------------------------------------------------------------- the machine

const GROUP = [0.02, 0.445, 0.165], CRADLE = [-0.245, 0.432, 0.165]; // where the portafilter locks in, and where it sits to be filled
const LOCK = -0.42; // the handle stops short of straight ahead, as they do when the seal is new, and you can see the cup
const GRID = 0.152, REST = [0.1, 0.803, 0.14]; // the top of the drip tray, and the cup's own place on top
const PANEL = { y: 0.63, z: 0.2745 }, GAUGE = [0.001, 0.655, 0.083];

function machine(put, p) {
  /** Puts something on the leaning front panel: `out` is how far it stands off. */
  const onFront = (material, geometry, x, y, out, turned = true) => put(material, geometry, x, y + sin(LEAN) * out, PANEL.z - (y - PANEL.y) * Math.tan(LEAN) + cos(LEAN) * out, turned ? PI / 2 - LEAN : -LEAN);
  put(p.steel, profile([[-0.17, 0.028], [0.05, 0.028], [0.05, 0.478], [0.286, 0.478], [0.262, 0.79], [-0.17, 0.79]], W)); // one C-shaped body: base, back and head
  for (const x of [-0.34, 0.34]) for (const z of [-0.12, 0.38]) put(p.black, cyl(0.03, 0.03, 16), x, 0.015, z);
  put(p.black, box(0.7, 0.018, 0.2), 0, 0.472, 0.165); // the underside of the head

  // the drip tray, its slotted grid, and the red float that says when it is full
  put(p.steel, soft(0.795, 0.112, 0.4, 0.014), 0, 0.084, 0.255)(p.black, box(0.75, 0.006, 0.355), 0, 0.1405, 0.255)(p.steel, box(0.765, 0.014, 0.02), 0, 0.146, 0.442)(p.steel, box(0.765, 0.014, 0.014), 0, 0.146, 0.072); for (const x of [-0.376, 0.376]) put(p.steel, box(0.02, 0.014, 0.38), x, 0.146, 0.255);
  for (let i = 0; i < 27; i++) put(p.steel, box(0.0145, 0.01, 0.36), -0.351 + i * 0.027, 0.146, 0.255); put(p.steel, box(0.74, 0.0105, 0.02), 0, 0.146, 0.255)(p.red, soft(0.056, 0.012, 0.03, 0.005), 0.201, 0.157, 0.4);

  // the front: buttons, the dial for how much to grind, and the gauge's rim
  for (const x of [-0.335, -0.255, 0.182, 0.257, 0.332]) onFront(p.chrome, cyl(0.0225, 0.022, 28, 0.021), x, 0.652, 0.008);
  onFront(p.black, cyl(0.047, 0.012, 36), -0.156, 0.652, 0.006); onFront(p.chrome, cyl(0.041, 0.042, 40, 0.038), -0.156, 0.652, 0.022); onFront(p.black, box(0.005, 0.003, 0.03), -0.156 + 0.013, 0.652 + 0.013, 0.0435);
  const [gx, gy, gr] = GAUGE; onFront(p.chrome, lathe([[gr + 0.019, 0], [gr + 0.019, 0.016], [gr + 0.012, 0.026], [gr + 0.003, 0.026], [gr - 0.001, 0.012], [gr - 0.001, 0]], 56), gx, gy, 0); for (const q of [gr + 0.0205, gr + 0.0015]) onFront(p.black, ring(q, 0.0018, 56), gx, gy, q > gr + 0.01 ? 0.003 : 0.0135, false);

  // under the head: the grinder's chute and the cradle, the tamper that lives beside it, and the group
  const [hx, , hz] = CRADLE, [px, , pz] = GROUP; put(p.black, cyl(0.045, 0.05, 28, 0.07), hx, 0.452, hz)(p.black, soft(0.2, 0.05, 0.05, 0.012), hx, 0.4, 0.07); for (const s of [-1, 1]) put(p.black, soft(0.022, 0.026, 0.2, 0.008), hx + s * 0.092, 0.397, 0.145);
  put(p.black, cyl(0.022, 0.05, 20), -0.118, 0.452, 0.2)(p.steel, cyl(0.036, 0.016, 28), -0.118, 0.42, 0.2)(p.chrome, cyl(0.088, 0.03, 44, 0.1), px, 0.466, pz)(p.black, cyl(0.093, 0.012, 44), px, 0.449, pz)(p.chrome, tube(0.009, [0.155, 0.48, 0.2], [0.155, 0.43, 0.2], [0.155, 0.41, 0.215]));

  // the steam wand on its ball joint, its dial round the side, and the grind size dial on the other
  put(p.chrome, new THREE.SphereGeometry(0.026, 20, 14), 0.315, 0.468, 0.2)(p.chrome, tube(0.0095, [0.315, 0.46, 0.2], [0.325, 0.4, 0.215], [0.338, 0.31, 0.245], [0.35, 0.215, 0.268]))(p.black, tube(0.0165, [0.3275, 0.385, 0.2195], [0.3375, 0.315, 0.2435]))(p.chrome, cyl(0.007, 0.024, 14, 0.012), 0.3515, 0.206, 0.271, -0.2);
  put(p.black, cyl(0.062, 0.014, 36), 0.405, 0.655, 0.14, 0, 0, PI / 2)(p.black, cyl(0.052, 0.045, 32, 0.047), 0.43, 0.655, 0.14, 0, 0, -PI / 2)(p.chrome, soft(0.016, 0.086, 0.022, 0.006), 0.456, 0.655, 0.14, 0.5);
  put(p.black, cyl(0.075, 0.014, 40), -0.405, 0.66, 0.1, 0, 0, PI / 2)(p.chrome, cyl(0.066, 0.035, 40, 0.062), -0.425, 0.66, 0.1, 0, 0, PI / 2); for (let i = 0; i < 22; i++) { const a = i / 22 * PI * 2; put(p.black, box(0.03, 0.005, 0.005), -0.425, 0.66 + sin(a) * 0.066, 0.1 + cos(a) * 0.066, -a); }

  // on top: the warming tray with a lip round it, the collar the hopper sits in. Behind: the water tank
  put(p.black, box(0.375, 0.004, 0.36), 0.19, 0.7905, 0.045); for (let i = 0; i < 12; i++) put(p.steel, box(0.018, 0.008, 0.345), 0.02 + i * 0.031, 0.794, 0.045); for (const [w, d, x, z] of [[0.386, 0.012, 0.19, 0.229], [0.386, 0.012, 0.19, -0.139], [0.012, 0.38, -0.002, 0.045], [0.012, 0.38, 0.383, 0.045]]) put(p.steel, soft(w, 0.018, d, 0.005), x, 0.798, z);
  put(p.black, soft(0.35, 0.024, 0.35, 0.012), -0.2, 0.8, 0.04)(p.tank, soft(0.62, 0.62, 0.09, 0.02), 0, 0.44, -0.222)(p.water, box(0.59, 0.42, 0.065), 0, 0.35, -0.222)(p.black, soft(0.64, 0.03, 0.1, 0.01), 0, 0.765, -0.222)(p.black, tube(0.01, [-0.1, 0.78, -0.222], [-0.08, 0.815, -0.222], [0.08, 0.815, -0.222], [0.1, 0.78, -0.222]));
}

/** The portafilter, its handle towards you. The middle of its rim is at 0, 0, 0. */
function portafilter(put, p) {
  put(p.chrome, lathe([[0.0, -0.072], [0.03, -0.07], [0.05, -0.058], [0.071, -0.045], [0.075, -0.04], [0.077, 0], [0.069, 0], [0.066, -0.03], [0, -0.032]], 44)); for (const s of [-1, 1]) put(p.chrome, soft(0.03, 0.012, 0.035, 0.004), s * 0.084, -0.012, 0);
  put(p.chrome, cyl(0.018, 0.03, 20, 0.024), 0, -0.08, 0); for (const s of [-1, 1]) put(p.chrome, tube(0.0095, [0, -0.09, 0], [s * 0.018, -0.094, 0], [s * 0.03, -0.108, 0], [s * 0.032, -0.126, 0]));
  put(p.chrome, cyl(0.017, 0.07, 20, 0.014), 0, -0.026, 0.1, PI / 2 + 0.06)(p.chrome, cyl(0.023, 0.012, 24), 0, -0.029, 0.138, PI / 2 + 0.06)(p.black, lathe([[0.019, 0], [0.023, 0.03], [0.0275, 0.1], [0.0285, 0.16], [0.025, 0.215], [0.02, 0.232]], 28), 0, -0.029, 0.14, PI / 2 + 0.06)(p.chrome, cyl(0.021, 0.01, 24, 0.017), 0, -0.043, 0.375, PI / 2 + 0.06);
}

export function coffee(scene, { copies, blocks }) {
  const id = theme().id, look = LOOKS[id] || LOOKS.default, black = id === 'gaming', envMap = reflection(LOOKS[id] ? id : 'default');
  const m = (color, more = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, envMap, envMapIntensity: more.metalness > 0.4 ? look.shine : 0.45, ...more }), basic = more => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, ...more });
  const p = {
    steel: m(black ? '#4b524e' : '#e9edee', { map: grain(), metalness: 0.88, roughness: black ? 0.38 : 0.32 }), chrome: m(black ? '#aab3ae' : '#e4e8ea', { metalness: 1, roughness: 0.14, envMapIntensity: look.shine * 0.92 }), black: m('#141618', { roughness: 0.38 }), red: m(black ? '#7a2a20' : '#c93a28', { roughness: 0.4 }),
    tank: m('#5a6a70', { transparent: true, opacity: 0.35, roughness: 0.1, depthWrite: false }), water: m('#7fb4c8', { transparent: true, opacity: 0.4, roughness: 0.05 }), wood: m(look.wood, { roughness: 0.5 }), glass: m('#dfe9ea', { transparent: true, opacity: 0.26, roughness: 0.08, envMapIntensity: 0.9, depthWrite: false }), smoke: m('#1c1917', { transparent: true, opacity: 0.56, roughness: 0.12, envMapIntensity: 0.5, depthWrite: false }), coffee: m('#6b3512', { roughness: 0.5, envMapIntensity: 0.1 }), grounds: m('#3a2012', { roughness: 1 }),
  };
  const place = new THREE.Group(), body = new THREE.Group(); place.position.set(COFFEE.x, 0, COFFEE.z); place.rotation.y = COFFEE.turn; body.position.y = TOP; place.add(body); scene.add(place); blocks.push([COFFEE.x - 1.2, COFFEE.x + 1.2, COFFEE.z - 0.52, COFFEE.z + 0.45]);
  const hang = (parent, geometry, material, x = 0, y = 0, z = 0, rx = 0) => { const o = new THREE.Mesh(geometry, material); o.position.set(x, y, z); o.rotation.x = rx; parent.add(o); return o; };
  const stands = collect(place); counter(id, stands, m); stands.done(); const put = collect(body); machine(put, p);

  // the writing on the front, and the shade under the head that the room's lights don't make by themselves
  hang(body, new THREE.PlaneGeometry(0.76, 0.3), panelPrint(black ? '#dfe8e1' : '#2a3135', black ? '#86c17b' : '#ffffff').material, 0, PANEL.y, PANEL.z + 0.0016, -LEAN);
  const [gx, gy, gr] = GAUGE, gauge = new THREE.Group(); gauge.position.set(gx, gy, PANEL.z - (gy - PANEL.y) * Math.tan(LEAN)); gauge.rotation.x = -LEAN; body.add(gauge); hang(gauge, new THREE.CircleGeometry(gr, 48), gaugePrint().material, 0, 0, 0.008);
  const needle = hang(gauge, THREE.mergeGeometries([new THREE.PlaneGeometry(0.0055, 0.082).translate(0, 0.026, 0), new THREE.CircleGeometry(0.0095, 20)]), new THREE.MeshBasicMaterial({ color: '#c02a1c' }), 0, 0, 0.012), point = v => { needle.rotation.z = (135 - v * 270) * PI / 180; }; point(0);
  const lit = hang(body, new THREE.RingGeometry(0.0255, 0.0305, 32), new THREE.MeshBasicMaterial({ color: black ? '#86c17b' : '#ffb04a', toneMapped: false }), 0.332, 0.652, PANEL.z - 0.022 * LEAN + 0.003, -LEAN); lit.visible = false; // round the 2 cup button, while it works
  const dim = print(64, 128, (c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(8,10,12,.72)'); g.addColorStop(0.45, 'rgba(8,10,12,.3)'); g.addColorStop(1, 'rgba(8,10,12,.12)'); c.fillStyle = g; c.fillRect(0, 0, w, h); }); hang(body, new THREE.PlaneGeometry(0.775, 0.33), dim.material, 0, 0.31, 0.0515).material.depthWrite = false;

  // the hopper. Its beans are laid over a brown block, because only the outside ones show
  const taper = (g, k) => { const a = g.attributes.position; for (let i = 0; i < a.count; i++) { const s = 1 - k * (0.5 - a.getY(i) / 0.18); a.setX(i, a.getX(i) * s); a.setZ(i, a.getZ(i) * s); } return g; };
  put(p.grounds, taper(soft(0.29, 0.1, 0.29, 0.03), 0.1), -0.2, 0.862, 0.04)(p.smoke, taper(soft(0.365, 0.18, 0.365, 0.045), 0.16), -0.2, 0.9, 0.04)(p.smoke, soft(0.37, 0.022, 0.37, 0.01), -0.2, 0.997, 0.04)(p.black, soft(0.13, 0.018, 0.03, 0.008), -0.2, 1.014, 0.04);

  // ---- what stands beside it
  const Y = 0.001, jug = lathe([[0, 0], [0.066, 0], [0.071, 0.008], [0.07, 0.05], [0.055, 0.13], [0.056, 0.165], [0.053, 0.165], [0.052, 0.13], [0.066, 0.05], [0.06, 0.012], [0, 0.01]], 40), at = jug.attributes.position; for (let i = 0; i < at.count; i++) { const x = at.getX(i), z = at.getZ(i), high = max(0, at.getY(i) - 0.115) / 0.05, lip = max(0, cos(Math.atan2(z, -x)) - 0.72) / 0.28; at.setX(i, x - high * lip * 0.032); at.setY(i, at.getY(i) + high * lip * 0.012); } jug.computeVertexNormals();
  put(p.steel, jug, 0.6, Y, 0.27, 0, 0.5)(p.steel, tube(0.0085, [0.05, 0.14, 0], [0.11, 0.135, 0], [0.115, 0.07, 0], [0.066, 0.035, 0]), 0.6, Y, 0.27, 0, 0.5);
  put(p.black, soft(0.21, 0.012, 0.21, 0.006), -0.62, 0.007, 0.28)(p.chrome, cyl(0.056, 0.03, 36), -0.62, 0.028, 0.28)(p.chrome, cyl(0.014, 0.03, 16, 0.02), -0.62, 0.056, 0.28)(p.wood, lathe([[0.018, 0], [0.021, 0.015], [0.019, 0.035], [0.032, 0.062], [0.034, 0.08], [0.024, 0.094], [0, 0.097]], 28), -0.62, 0.068, 0.28); // the tamper on its mat
  put(p.steel, lathe([[0, 0], [0.098, 0], [0.104, 0.01], [0.104, 0.125], [0.099, 0.13], [0.094, 0.125], [0.094, 0.012], [0, 0.012]], 40), -0.93, Y, 0.27)(p.grounds, cyl(0.093, 0.045, 28), -0.93, 0.03, 0.27)(p.grounds, cyl(0.052, 0.022, 24), -0.955, 0.06, 0.29, 0.25, 0, 0.12)(p.black, cyl(0.0125, 0.196, 16), -0.93, 0.1, 0.27, 0, 0.4, PI / 2); // the knock box, with the last puck in it
  put(p.grounds, cyl(0.074, 0.2, 28), -0.84, 0.112, -0.12)(p.glass, cyl(0.095, 0.27, 36), -0.84, 0.137, -0.12)(p.glass, ring(0.0935, 0.0045), -0.84, 0.008, -0.12, PI / 2)(p.wood, cyl(0.09, 0.035, 36, 0.096), -0.84, 0.288, -0.12)(p.black, new THREE.SphereGeometry(0.016, 14, 10), -0.84, 0.316, -0.12); // a jar of beans
  put.done();

  const spots = [], rnd = dice(77), bean = (x, y, z, rx, ry, rz) => spots.push([x, y, z, rx + rnd() - 0.5, ry + rnd() * 6, rz + rnd() - 0.5]);
  for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) bean(-0.2 + (i - 4) * 0.0345 + (rnd() - 0.5) * 0.016, 0.916 + rnd() * 0.012, 0.04 + (j - 4) * 0.0345 + (rnd() - 0.5) * 0.016, 0, 0, 0); for (let r = 0; r < 5; r++) for (let i = 0; i < 11; i++) { const y = 0.827 + r * 0.0195, s = 0.141 + r * 0.0028, q = (i - 5) * 0.0265 + (rnd() - 0.5) * 0.01; bean(-0.2 + q, y, 0.04 + s, PI / 2, 0, 0); bean(-0.2 - s, y, 0.04 + q, 0, 0, PI / 2); bean(-0.2 + s, y, 0.04 + q, 0, 0, -PI / 2); }
  const loose = spots.length; for (let r = 0; r < 10; r++) for (let i = 0; i < 17; i++) { const a = (i + r % 2 / 2) / 17 * PI * 2; spots.push([-0.84 + sin(a) * 0.077, 0.02 + r * 0.02, -0.12 + cos(a) * 0.077, PI / 2 + rnd() - 0.5, a, rnd() * 6]); } for (let i = 0; i < 22; i++) { const a = i * 2.4, r = 0.017 * Math.sqrt(i); bean(-0.84 + cos(a) * r, 0.217, -0.12 + sin(a) * r, 0, 0, 0); }
  const beans = new THREE.InstancedMesh(beanShape(), m('#ffffff', { roughness: 0.32, vertexColors: true }), spots.length), o = new THREE.Object3D(), tone = new THREE.Color(); beans.receiveShadow = true; body.add(beans);
  const lay = (i, x, y, z, rx, ry, rz) => { o.position.set(x, y, z); o.rotation.set(rx, ry, rz, 'YXZ'); o.updateMatrix(); beans.setMatrixAt(i, o.matrix); }; spots.forEach((s, i) => { lay(i, ...s); beans.setColorAt(i, tone.set('#7a4522').multiplyScalar(0.62 + rnd() * 0.6)); });
  const rattle = on => { for (let i = 0; i < loose; i++) { const [x, y, z, rx, ry, rz] = spots[i], q = on ? 0.007 : 0; lay(i, x + (Math.random() - 0.5) * q, y + (Math.random() - 0.4) * q * 1.3, z + (Math.random() - 0.5) * q, rx, ry + (Math.random() - 0.5) * q * 60, rz); } beans.instanceMatrix.needsUpdate = true; };

  // ---- cups: three keeping warm beside the one you get, and some in stacks
  const kind = id === 'fab' || id === 'dungeon' ? 'mug' : 'cup', china = m('#ffffff', { vertexColors: true, roughness: id === 'dungeon' ? 0.36 : 0.22, metalness: id === 'dungeon' ? 0.8 : 0, envMapIntensity: id === 'dungeon' ? 1.3 : 0.7 }), mine = cupShape(kind, look.cup), crock = id === 'dungeon' ? m('#ffffff', { vertexColors: true, roughness: 0.75 }) : china, others = cupShape(kind, look.stack);
  copies(body, mine, china, [[0.275, REST[1], 0.13, -0.5], [0.29, REST[1], -0.045, 0.2], [0.115, REST[1], -0.045, 2.6]]);
  const pile = kind === 'cup' ? [[0.88, -0.1, 4], [1.05, -0.06, 3]].flatMap(([x, z, n]) => Array.from({ length: n }, (_, i) => [x, Y + i * 0.05, z, -0.9 + i * 0.35])) : [[0.72, -0.12, 0.2], [0.9, -0.1, -0.5], [1.07, -0.08, -0.2]].map(([x, z, r]) => [x, Y, z, r]).concat([[0.8, Y + CUP, -0.11, 0.3], [0.98, Y + CUP, -0.09, -0.6]]); copies(body, others, crock, pile);

  // ---- the parts that move
  const holder = new THREE.Group(), putHolder = collect(holder); portafilter(putHolder, p); putHolder.done(); body.add(holder); holder.position.set(...GROUP); holder.rotation.y = LOCK;
  const mound = hang(holder, new THREE.SphereGeometry(0.066, 24, 8, 0, PI * 2, 0, PI / 2), p.grounds, 0, -0.03, 0), dust = hang(body, cyl(0.026, 0.05, 12, 0.014), p.grounds, CRADLE[0], CRADLE[1] - 0.005, CRADLE[2]);
  const streams = hang(holder, THREE.mergeGeometries([-1, 1].map(s => cyl(0.0032, 1, 8, 0.0052).translate(s * 0.032, -0.5, 0))), p.coffee, 0, -0.124, 0);
  const cup = new THREE.Group(), under = [GROUP[0], GRID, GROUP[2]]; hang(cup, mine, china).castShadow = true; body.add(cup); const crema = hang(cup, new THREE.CircleGeometry(1, 32).rotateX(-PI / 2), m('#ffffff', { map: cremaPrint().map, roughness: 0.35 }));
  const wide = kind === 'cup' ? 0 : 0.0615, fill = k => { crema.visible = k > 0.01; const y = 0.018 + k * 0.083; crema.position.y = y; crema.scale.setScalar(wide || 0.0435 + k * 0.0195); }; fill(0); mound.visible = dust.visible = streams.visible = false;
  const steam = smudge('255,255,255').map, puffs = Array.from({ length: 6 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: steam, transparent: true, opacity: 0, depthWrite: false })); s.visible = false; body.add(s); return s; });
  const route = (...points) => new THREE.CatmullRomCurve3(points.map(V)), sip = [0.05, 0.7, 0.68], down = route(REST, [0.12, 0.96, 0.24], [0.1, 0.72, 0.56], [0.05, 0.26, 0.56], [0.025, 0.17, 0.36], under), up = route(under, [0.025, 0.17, 0.36], [0.04, 0.34, 0.62], sip), back = route(sip, [0.08, 0.96, 0.5], [0.11, 0.96, 0.24], REST);
  const send = (path, k) => path.getPoint(ease(k), cup.position); send(down, 0); cup.rotation.y = 0.5;

  const fires = []; if (id === 'dungeon') for (const [x, z, h] of [[0.98, 0.26, 0.2], [0.86, 0.33, 0.1]]) { // candles, with a little light round them
    hang(body, cyl(0.052, h, 24, 0.047), m('#efe3c2', { emissive: '#c98a3a', emissiveIntensity: 0.4 }), x, h / 2 + 0.012, z).castShadow = true; hang(body, cyl(0.075, 0.014, 20, 0.09), p.wood, x, 0.007, z); const f = flame(0.14); f.position.set(x, h + 0.012, z); body.add(f); fires.push(f); const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: smudge('255,150,50').map, transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending })); halo.position.set(x, h + 0.1, z); halo.scale.setScalar(0.62); body.add(halo);
  }
  if (black) { const g = hang(place, new THREE.PlaneGeometry(2.9, 1.1).rotateX(-PI / 2), basic({ map: smudge('80,160,70').map, opacity: 0.3, blending: THREE.AdditiveBlending, toneMapped: false }), 0, 0.02, 0.5); g.renderOrder = 1; }

  // ---- making it
  let doing = 'waiting', t = 0, clock = 0, shook = false; const part = (a, b) => ease((t - a) / (b - a)); // `doing` is waiting, brewing, ready or drinking
  const carry = k => { const s = sin(k * PI); holder.position.set(GROUP[0] + (CRADLE[0] - GROUP[0]) * k, GROUP[1] + (CRADLE[1] - GROUP[1]) * k - s * 0.05, GROUP[2] + s * 0.06); holder.rotation.y = LOCK * (1 - k) - s * 0.6; }; // it drops, twists and slides between the group and the cradle
  const wisps = strength => { puffs.forEach((s, i) => { const k = (clock * 0.32 + i / puffs.length) % 1; s.visible = strength > 0; s.position.set(cup.position.x + sin(clock * 0.9 + i * 2 + k * 3) * 0.022 * (0.4 + k), cup.position.y + 0.11 + k * 0.3, cup.position.z + 0.02 + min(1, k * 1.8) * 0.17); s.scale.setScalar(0.05 + k * 0.16); s.material.opacity = sin(k * PI) * 0.42 * strength; }); };
  const rest = () => { carry(0); point(0); send(down, 0); cup.rotation.x = 0; fill(0); mound.visible = dust.visible = streams.visible = lit.visible = false; wisps(0); };
  function brew(still) {
    carry(part(0, 0.9) - part(3.3, 4.3)); send(down, (t - 0.8) / 1.5); lit.visible = true;
    const grinding = t > 1.1 && t < 3.1, shake = grinding && !still; if (shake || shook) rattle(shake); shook = shake; dust.visible = grinding; if (shake) dust.scale.set(1 + sin(t * 90) * 0.12, 1, 1 + cos(t * 70) * 0.12); mound.visible = t > 1.2; mound.scale.set(1, 0.15 + part(1.2, 3.1) * 0.6 - part(3.1, 3.4) * 0.35, 1);
    point((0.24 * part(4.3, 4.8) + 0.38 * part(5.1, 6) - 0.62 * part(8.7, 9.3)) + (t > 6 && t < 8.7 && !still ? sin(t * 23) * 0.006 : 0)); // a pause while it wets the coffee, then up into the espresso range
    const full = part(5.4, 9) * 0.95; fill(full); streams.visible = t > 5.2 && t < 9; streams.scale.set(1, max(0.01, (GROUP[1] - 0.124 - GRID - 0.018 - full * 0.083) * min(1, (t - 5.2) / 0.25)), 1);
    wisps(still ? 0 : part(6, 8)); if (t > 9.4) { doing = 'ready'; lit.visible = false; if (shook) rattle(false); shook = false; }
  }
  function drink() {
    if (t < 1.1) send(up, t / 1.1); else if (t < 2.5) send(back, 0); else send(back, (t - 2.5) / 1.2);
    cup.rotation.x = part(1, 1.6) * 0.95 - part(2.3, 2.8) * 0.95; fill(0.95 * (1 - part(1.3, 2.3))); if (t > 3.7) { doing = 'waiting'; rest(); }
  }
  const touch = hang(body, box(W + 0.12, 1.02, 0.78), basic({ opacity: 0 }), 0, 0.51, 0.16); touch.visible = false; touch.userData.open = { type: 'coffee' }; // one plain box to click, which costs less to test than every button and bean

  return { targets: [touch],
    press() { if (doing === 'brewing' || doing === 'drinking') return; doing = doing === 'ready' ? 'drinking' : 'brewing'; t = 0; wisps(0); },
    frame(dt, still) {
      if (fires.length && !still) { clock += dt; fires.forEach((f, i) => dance(f, clock, i)); } else if (doing !== 'waiting') clock += dt;
      if (doing === 'waiting') return; t += dt; if (doing === 'brewing') brew(still); else if (doing === 'drinking') drink(); else wisps(still ? 0 : 0.8);
    } };
}
