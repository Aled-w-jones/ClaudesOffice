// The fab shop's people: boiler suits with arms and legs, welding goggles for the agents, a flipped-up mask for Claude,
// and what each job looks like while they get on with it.
import * as THREE from './vendor/three.min.js';
import { sheet } from './world.js';

const M = (color, more) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...more });
const part = (g, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = !m.transparent; return o; };
const group = (...kids) => new THREE.Group().add(...kids), cyl = (r, h, n = 16, top = r) => new THREE.CylinderGeometry(top, r, h, n), box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const soft = (w, h, d, r = 0.03) => new THREE.RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1));
let kept = null; const cloth = () => (kept ||= {
  navy: M('#2c4a6e', { side: THREE.DoubleSide }), rust: M('#c8551f', { side: THREE.DoubleSide }), seam: M('#1d3048'), seamed: M('#8f3b14'), tape: M('#d5dadb', { roughness: 0.4 }), boot: M('#1f1a17', { roughness: 0.6 }), glove: M('#c89a5a'), zip: M('#c5cdd1', { metalness: 0.6, roughness: 0.3 }),
  rubber: M('#1a1c1e', { roughness: 0.7 }), brass: M('#b98f3c', { metalness: 0.55, roughness: 0.35 }), lens: M('#0f3b2a', { roughness: 0.08, metalness: 0.2 }), shine: new THREE.MeshBasicMaterial({ color: '#bff0d4', transparent: true, opacity: 0.55, depthWrite: false }), mask: M('#23282d', { roughness: 0.38, side: THREE.DoubleSide }), glass: M('#1c5a3c', { roughness: 0.06, metalness: 0.3 }),
  metal: M('#aab3b9', { metalness: 0.55, roughness: 0.3, side: THREE.DoubleSide }), dark: M('#2d3338', { metalness: 0.3, roughness: 0.5 }), wood: M('#a87842'), red: M('#b92f22'), bristle: M('#c9a24e'), copper: M('#b5682f', { metalness: 0.5, roughness: 0.4 }),
});

/** Round welding goggles on a strap, for a ball of radius 1. */
export function goggles() {
  const c = cloth(), g = group(part(new THREE.TorusGeometry(1.015, 0.055, 8, 56).scale(1, 1, 1.5), c.rubber, 0, 0.13, 0, Math.PI / 2), part(cyl(0.045, 0.2, 10), c.brass, 0, 0.16, 1.07, 0, 0, Math.PI / 2));
  for (const s of [-1, 1]) { const cup = group(part(cyl(0.29, 0.2, 28, 0.27), c.rubber), part(new THREE.TorusGeometry(0.255, 0.04, 10, 32), c.brass, 0, 0.1, 0, Math.PI / 2), part(new THREE.SphereGeometry(0.25, 24, 8, 0, Math.PI * 2, 0, 0.6).scale(1.62, 0.6, 1.62).translate(0, -0.08, 0), c.lens, 0, 0.1, 0), part(new THREE.CircleGeometry(0.06, 14), c.shine, -0.08 * s - 0.03, 0.185, -0.09, -Math.PI / 2)); cup.position.set(s * 0.34, 0.13, 0.95); cup.rotation.set(Math.PI / 2, 0, -s * 0.27); g.add(cup); }
  return g;
}

/** A welding mask on its headband, flipped up out of the way so you can see his face. */
export function mask() {
  const c = cloth(), g = new THREE.Group(), flip = new THREE.Group(), r = 1.2;
  g.add(part(new THREE.TorusGeometry(1.03, 0.06, 8, 56).scale(1, 1, 1.4), c.rubber, 0, 0.42, -0.06, Math.PI / 2 - 0.12).translateY(0)); g.children[0].scale.set(0.93, 0.93, 1);
  const shell = new THREE.SphereGeometry(r, 40, 24, Math.PI / 2 - 1.12, 2.24, 0.98, 1.28), a = shell.attributes.position; // a curved shield, flattened at the front and longer at the chin
  for (let i = 0; i < a.count; i++) { const y = a.getY(i), z = a.getZ(i); a.setZ(i, Math.min(z, 1.12 - Math.max(0, -y) * 0.1)); a.setY(i, y < 0 ? y * 1.12 : y * 1.05); } shell.computeVertexNormals();
  flip.add(part(shell, c.mask), part(soft(0.92, 0.42, 0.1, 0.04), c.dark, 0, 0.16, 1.12), part(box(0.76, 0.28, 0.04), c.glass, 0, 0.16, 1.17), part(box(0.2, 0.03, 0.01), c.shine, -0.2, 0.23, 1.195));
  for (const s of [-1, 1]) { flip.add(part(cyl(0.13, 0.09, 20), c.dark, s * 1.08, 0.02, 0, 0, 0, Math.PI / 2)); g.add(part(cyl(0.08, 0.14, 16), c.red, s * 1.14, 0.3, 0, 0, 0, Math.PI / 2)); }
  flip.position.y = 0.28; flip.rotation.x = -1.18; g.add(flip); return g;
}

// ---------------------------------------------------------------- jobs

/** Sparks and glare from a tool. Every spark is worked out from the time, so there is nothing to keep track of. */
class Sparks {
  constructor(color, { from, push, glare = 0, n = 34 }) {
    Object.assign(this, { from: new THREE.Vector3(...from), push: new THREE.Vector3(...push), n, glare }); this.seeds = Array.from({ length: n }, () => [Math.random(), Math.random() - 0.5, Math.random() - 0.5, Math.random()]);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); this.o = new THREE.Group(); this.points = new THREE.Points(g, new THREE.PointsMaterial({ color, size: 0.035, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })); this.points.frustumCulled = false; this.o.add(this.points);
    if (glare) { this.map = sheet(128, 128, { transparent: true }); this.map.paint((c, W, H) => { c.clearRect(0, 0, W, H); const r = c.createRadialGradient(64, 64, 1, 64, 64, 64); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.12, 'rgba(214,236,255,.95)'); r.addColorStop(0.35, 'rgba(110,180,255,.35)'); r.addColorStop(1, 'rgba(60,130,255,0)'); c.fillStyle = r; c.fillRect(0, 0, W, H); }); this.star = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.map.map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })); this.star.position.copy(this.from); this.star.scale.setScalar(glare); this.o.add(this.star); }
  }
  /** `still` is for people who have asked for less movement: a steady glow and no sparks. */
  frame(t, on, still) {
    this.o.visible = on; if (!on) return; this.points.visible = !still; if (this.star) this.star.scale.setScalar(this.glare * (still ? 0.8 : 0.88 + Math.sin(t * 9) * 0.07 + Math.sin(t * 15.7) * 0.05)); if (still) return; // a gentle shimmer, never a strobe
    const a = this.points.geometry.attributes.position; this.seeds.forEach(([off, x, z, quick], i) => { const life = 0.35 + quick * 0.4, k = ((t + off * 3) % life), up = this.push.y + quick * 0.9; a.setXYZ(i, this.from.x + (this.push.x + x * 1.7) * k, Math.max(this.from.y - 0.6, this.from.y + up * k - 3.6 * k * k), this.from.z + (this.push.z + z * 1.7) * k); }); a.needsUpdate = true;
  }
  done() { this.map?.map.dispose(); this.star?.material.dispose(); this.points.geometry.dispose(); this.points.material.dispose(); }
}

/** A panel with a bit of a crown to it, like the top of a mudguard. */
const panel = (w, d, crown) => { const g = new THREE.PlaneGeometry(w, d, 10, 10).rotateX(-Math.PI / 2), a = g.attributes.position; for (let i = 0; i < a.count; i++) a.setY(i, crown * (1 - (a.getX(i) / w * 2) ** 2 * 0.6 - (a.getZ(i) / d * 2) ** 2 * 0.6)); g.computeVertexNormals(); return g; };
const wave = (t, speed, size) => Math.sin(t * speed) * size;
/**
 * Each job makes its tools once, then says every frame where the hands go. Places are measured from the middle of the head, with +z ahead.
 * `flip` is -1 for the one working from the other end, and `spot` is where a machine hears how far through the movement they are.
 */
const JOBS = {
  weld() {
    const c = cloth(), torch = group(part(cyl(0.028, 0.34, 10), c.dark, 0, 0, 0.1, Math.PI / 2), part(cyl(0.02, 0.2, 10), c.copper, 0, -0.035, 0.31, Math.PI / 2 + 0.45), part(cyl(0.03, 0.06, 10), c.dark, 0, -0.09, 0.4, Math.PI / 2 + 0.45)), sparks = new Sparks('#ffd890', { from: [0.06, -0.3, 1.0], push: [0, 0.7, 0.15], glare: 0.95 });
    return { props: [torch, sparks.o], sparks, pose(t) { const along = wave(t, 0.7, 0.06); sparks.o.position.x = along; torch.position.set(0.09 + along, -0.2, 0.6); return { R: [0.1 + along, -0.24, 0.6], L: [-0.24, -0.4, 0.8], lean: 0.24 + wave(t, 0.9, 0.02), on: t % 7 < 5.6 }; } }; // stops now and then for a look
  },
  buff() {
    const c = cloth(), tool = group(part(cyl(0.05, 0.34, 14), c.red, 0, 0, 0, Math.PI / 2), part(cyl(0.05, 0.08, 14), c.dark, 0, -0.01, 0.2, Math.PI / 2), part(cyl(0.11, 0.025, 24), c.metal, 0, -0.07, 0.24), part(cyl(0.022, 0.2, 8), c.dark, -0.11, 0.02, 0.17, 0, 0, Math.PI / 2)), sparks = new Sparks('#ff9a35', { from: [0, -0.3, 0.98], push: [-1.5, 0.5, 0.1], n: 42 });
    return { props: [tool, sparks.o], sparks, pose(t) { const x = wave(t, 1.7, 0.16), z = wave(t, 2.3, 0.05); tool.position.set(x, -0.2, 0.74 + z); sparks.o.position.set(x, 0, z); return { R: [x + 0.03, -0.2, 0.62 + z], L: [x - 0.19, -0.18, 0.9 + z], lean: 0.2, on: t % 6 < 4.8 }; } };
  },
  hammer() {
    const c = cloth(), hammer = group(part(cyl(0.02, 0.42, 10), c.wood, 0, 0, 0.12, Math.PI / 2), part(cyl(0.045, 0.2, 14), c.metal, 0, 0, 0.32), part(cyl(0.06, 0.03, 16), c.metal, 0, -0.11, 0.32));
    return { props: [hammer], pose(t) { const k = (t * 1.5) % 1, up = k < 0.6 ? Math.sin(k / 0.6 * Math.PI * 0.5) : 1 - ((k - 0.6) / 0.4) ** 2; hammer.position.set(0.2, -0.18 + up * 0.3, 0.68 - up * 0.06); hammer.rotation.x = -up * 0.85 + 0.1; return { R: [0.2, -0.18 + up * 0.3, 0.68 - up * 0.06], L: [-0.24, -0.24, 0.92], lean: 0.18 - up * 0.05 }; } };
  },
  wheel(spot) {
    const c = cloth(), sheetMetal = part(panel(0.72, 0.95, 0.07), c.metal);
    return { props: [sheetMetal], pose(t) { const go = wave(t, 1.9, 0.24), side = wave(t, 0.33, 0.16); spot.phase = go; sheetMetal.position.set(side, -0.345, 1.02 + go); sheetMetal.rotation.y = wave(t, 0.33, 0.1); return { R: [side + 0.33, -0.33, 0.68 + go], L: [side - 0.33, -0.33, 0.68 + go], lean: 0.12 + go * 0.25 }; } };
  },
  planish() {
    const c = cloth(), sheetMetal = part(panel(0.6, 0.62, 0.09), c.metal);
    return { props: [sheetMetal], pose(t) { const x = wave(t, 0.9, 0.14), z = Math.cos(t * 1.3) * 0.12; sheetMetal.position.set(x, -0.36 + wave(t, 40, 0.004), 1.02 + z); sheetMetal.rotation.y = wave(t, 0.5, 0.35); return { R: [x + 0.29, -0.34, 0.86 + z], L: [x - 0.29, -0.34, 0.86 + z], lean: 0.16 }; } };
  },
  shrink(spot) {
    const c = cloth(), strip = group(part(box(0.62, 0.012, 0.16), c.metal), part(box(0.62, 0.14, 0.012), c.metal, 0, -0.07, -0.08)); // a length of angle, being curved a bite at a time
    return { props: [strip], pose(t) { const k = (t * 0.9) % 1, pull = Math.sin(Math.min(1, k * 1.6) * Math.PI), feed = (Math.floor(t * 0.9) % 6) * 0.05 - 0.12; spot.phase = pull; strip.position.set(-0.27 - feed, -0.29, 1.0); return { R: [-0.27, 0.42 - pull * 0.2, 0.86 - pull * 0.38], L: [-0.5 - feed, -0.32, 0.92], lean: 0.08 + pull * 0.08, tilt: 0.05 }; } };
  },
  spanner(spot) {
    const c = cloth(), tool = group(part(box(0.045, 0.02, 0.36), c.metal, 0, 0, 0.12), part(new THREE.TorusGeometry(0.045, 0.018, 8, 16, 4.6), c.metal, 0, 0, 0.33, Math.PI / 2)), f = -spot.flip;
    return { props: [tool], pose(t) { const k = (t * 0.55) % 1, turn = k < 0.6 ? k / 0.6 : 1 - (k - 0.6) / 0.4; tool.position.set(-f * 0.2, -0.22 + turn * 0.1, 0.82); tool.rotation.set(0.1 - turn * 0.5, -f * 0.75, 0); const near = [-f * 0.2, -0.22 + turn * 0.1, 0.82], far = [f * 0.3, -0.5, 0.75]; return { R: f < 0 ? near : far, L: f < 0 ? far : near, lean: 0.22, look: -f * 0.45, tilt: f * 0.05 }; } };
  },
  sweep() {
    const c = cloth(), broom = group(part(cyl(0.022, 1.5, 10), c.wood, 0, 0.1, 0), part(soft(0.5, 0.07, 0.1), c.wood, 0, -0.66, 0), part(box(0.46, 0.14, 0.08), c.bristle, 0, -0.75, 0));
    return { props: [broom], pose(t) { const go = wave(t, 2.1, 0.2); broom.position.set(0.05, -0.62, 0.78 + go * 0.8); broom.rotation.x = -0.45 - go * 0.5; return { R: [0.06, -0.36, 0.62 + go * 0.4], L: [0.03, -0.72, 0.72 + go * 0.6], lean: 0.14, look: wave(t, 0.4, 0.3) }; } };
  },
};

// ---------------------------------------------------------------- the suit

const up = new THREE.Vector3(0, 1, 0), a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3();
/** A boiler suit to go under a ball: body, arms that follow the hands, and legs. It hangs from the middle of the head and turns with it. */
export class Overalls {
  constructor(root, { main, skin }) {
    const c = cloth(), suit = main ? c.rust : c.navy, seam = main ? c.seamed : c.seam, k = this.k = main ? 1.75 : 1, tall = main ? 0.8 : 1; Object.assign(this, { root, main, o: new THREE.Group(), kit: null, side: { R: new THREE.Vector3(0.45, -0.9, 0.2), L: new THREE.Vector3(-0.45, -0.9, 0.2) } });
    const y = v => (main ? -0.7 - (-0.36 - v) * 1.35 : v), ring = pts => new THREE.LatheGeometry(pts.map(([r, h]) => new THREE.Vector2(r * k, y(h))), 32); this.y = y;
    this.o.add(part(ring([[0.3, -1.03], [0.37, -1.0], [0.38, -0.9], [0.35, -0.78], [0.39, -0.6], [0.4, -0.5], [0.33, -0.4], [0.3, -0.33]]), suit), part(new THREE.TorusGeometry(0.37 * k, 0.055 * k, 10, 36), seam, 0, y(-0.42), 0, Math.PI / 2), part(ring([[0.362, -0.79], [0.37, -0.74], [0.374, -0.7]]), c.tape), part(box(0.022 * k, (y(-0.5) - y(-0.98)), 0.02), c.zip, 0, (y(-0.5) + y(-0.98)) / 2, 0.385 * k));
    for (const s of [-1, 1]) this.o.add(part(soft(0.17 * k, 0.13 * k * tall, 0.03), seam, s * 0.18 * k, y(-0.6), 0.345 * k, 0, s * 0.45)); this.o.add(part(soft(0.12 * k, 0.05 * k, 0.03), skin, 0.18 * k, y(-0.585), 0.368 * k, 0, 0.45)); // a name patch in their department's colour
    this.arms = Object.fromEntries(['R', 'L'].map(s => [s, group(part(cyl(0.105, 1, 14, 0.13).translate(0, 0.5, 0), suit))])); this.gloves = Object.fromEntries(['R', 'L'].map(s => [s, part(new THREE.SphereGeometry(0.115 * (main ? 1.6 : 1), 18, 14).scale(1, 0.92, 1.12), c.glove)])); this.o.add(...Object.values(this.arms), ...Object.values(this.gloves)); // the arm tapers to the cuff
    this.legs = [-1, 1].map(s => { const leg = group(part(cyl(0.13 * k, 0.33 * k * tall, 14, 0.17 * k), suit, 0, -0.16 * k * tall, 0), part(new THREE.TorusGeometry(0.13 * k, 0.025 * k, 8, 20), seam, 0, -0.3 * k * tall, 0, Math.PI / 2), part(soft(0.22 * k, 0.12 * k, 0.33 * k, 0.05), c.boot, 0, -0.37 * k * tall, 0.05 * k)); leg.position.set(s * 0.17 * k, y(-0.99), 0); this.o.add(leg); return leg; });
    root.add(this.o);
  }
  take(spot) { if (this.spot === spot) return; if (this.kit) { this.o.remove(...this.kit.props); this.kit.sparks?.done(); for (const g of this.kit.props) g.traverse(m => m.geometry?.dispose()); } this.spot = spot; this.kit = spot ? JOBS[spot.job](spot) : null; if (this.kit) this.o.add(...this.kit.props); }
  arm(side) { // from the shoulder to the hand
    const s = side === 'R' ? 1 : -1, to = this.side[side], w = this.main ? 1.5 : 1; a.set(s * 0.33 * this.k, this.y(-0.53), 0); d.subVectors(to, a); const long = d.length(), arm = this.arms[side]; arm.position.copy(to); arm.quaternion.setFromUnitVectors(up, d.negate().normalize()); arm.scale.set(w, long, w); this.gloves[side].position.copy(to);
  }
  /** `how` is 'desk', 'walk', 'beg', 'work' or 'rest'. `hand` is where the writing hand is, for desks. Gives back how to hold the head. */
  frame(dt, t, yaw, how, hand, still) {
    this.o.rotation.y = yaw; const m = this.main, rest = m ? [[0.98, -1.5, 0.75], [-0.98, -1.5, 0.75]] : [[0.5, -0.92, 0.2], [-0.5, -0.92, 0.2]]; let R = rest[0], L = rest[1], pose = null, step = 0, seat = 0;
    if (how === 'work') { pose = this.kit?.pose(still ? 0.4 : t); if (pose) ({ R, L } = pose); if (this.spot) this.spot.used = 3; } else if (how === 'walk') { step = still ? 0 : Math.sin(t * 9); R = [0.5, -0.88, -step * 0.35]; L = [-0.5, -0.88, step * 0.35]; } else if (how === 'desk') { b.copy(hand).applyAxisAngle(up, -yaw); R = [b.x, b.y, b.z]; L = m ? [-0.95, -1.15, 0.95] : [-0.42, -0.62, 0.5]; seat = 1; } else if (how === 'beg') { seat = 1; if (m) { R = [0.95, -1.2, 0.95]; L = [-0.95, -0.35, 0.7]; } else { R = [0.29, -0.36, 0.72]; L = [-0.29, -0.36, 0.72]; } }
    const quick = 1 - Math.exp(-(how === 'work' ? 22 : 12) * dt); this.side.R.lerp(b.set(...R), quick); this.side.L.lerp(b.set(...L), quick); this.arm('R'); this.arm('L'); this.gloves.R.visible = !(how === 'desk'); // the hand with the pencil is already there
    this.legs.forEach((leg, i) => { const to = seat ? (m ? -1.35 : -0.8) : step * (i ? -0.65 : 0.65); leg.rotation.x += (to - leg.rotation.x) * (1 - Math.exp(-14 * dt)); });
    if (this.kit) for (const g of this.kit.props) g.visible = how === 'work'; this.kit?.sparks?.frame(t, how === 'work' && pose?.on !== false, still); return pose;
  }
  dispose() { this.take(null); }
}
