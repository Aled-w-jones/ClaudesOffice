// The people: Claude, the agents, the sheet of paper in front of each one, and the letters they send each other.
import * as THREE from './vendor/three.min.js';
import { AMBER, DEPTS, FONT, INK, colorOf, drawPaper, drawTag, drawWords, words } from './draw.js';
import { Chains, lord, sack, sleeve } from './costumes.js';
import { CAGES } from './dungeon.js';
import { TALL, layout } from './fabshop.js';
import { headset } from './gaming.js';
import { Overalls, goggles, mask } from './overalls.js';
import { pastime } from './pastimes.js';
import { is } from './theme.js';
import { DOOR, SIT, STAGE, THRONE, deskAt, sheet } from './world.js';

const black = new THREE.MeshStandardMaterial({ color: INK, roughness: 0.25 }), white = new THREE.MeshBasicMaterial({ color: '#ffffff' }), gold = new THREE.MeshStandardMaterial({ color: AMBER, roughness: 0.35, metalness: 0.35 });
const blush = new THREE.MeshBasicMaterial({ color: '#ff8f7a', transparent: true, opacity: 0.35 }), wood = new THREE.MeshStandardMaterial({ color: '#f0a63a', roughness: 0.6 });
const G = { ball: new THREE.SphereGeometry(1, 48, 32), dot: new THREE.SphereGeometry(1, 20, 14), smile: new THREE.TorusGeometry(0.24, 0.035, 10, 24, Math.PI * 0.72), pencil: new THREE.CylinderGeometry(0.035, 0.035, 0.42, 8), tip: new THREE.ConeGeometry(0.035, 0.09, 8) };
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const ease = (from, to, dt, speed) => from + (to - from) * (1 - Math.exp(-speed * dt));

const mesh = (g, m, x, y, z, s = 1) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); if (Array.isArray(s)) o.scale.set(...s); else o.scale.setScalar(s); return o; };

/** What each department wears, on a ball of radius 1. */
function outfit(dept, color) {
  const g = new THREE.Group(), dark = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.45), roughness: 0.6 }), pale = new THREE.MeshStandardMaterial({ color: '#fbf7ea', roughness: 0.7 });
  const band = (r, t, arc = Math.PI * 2) => new THREE.TorusGeometry(r, t, 12, 48, arc);
  if (dept === 'engineering') { const b = mesh(band(1.04, 0.07, Math.PI), dark, 0, 0, 0); g.add(b); for (const s of [-1, 1]) { const c = mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.2, 24), dark, s * 1.04, 0, 0); c.rotation.z = Math.PI / 2; g.add(c); } }
  if (dept === 'research') { for (const s of [-1, 1]) g.add(mesh(band(0.24, 0.035), black, s * 0.33, 0.12, 0.97)); const b = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 8), black, 0, 0.14, 1.02); b.rotation.z = Math.PI / 2; g.add(b); }
  if (dept === 'testing') { const b = mesh(band(0.98, 0.09), pale, 0, 0.42, 0, [0.95, 0.95, 1]); b.rotation.x = Math.PI / 2; g.add(b); const lens = mesh(band(0.2, 0.05), black, 0.52, 0.72, 0.68); lens.rotation.y = 0.6; g.add(lens); }
  if (dept === 'planning') { const cap = mesh(new THREE.BoxGeometry(1.35, 0.06, 1.35), dark, 0, 1.02, 0); cap.rotation.y = 0.5; const base = mesh(new THREE.CylinderGeometry(0.55, 0.6, 0.28, 32), dark, 0, 0.88, 0); g.add(cap, base, mesh(G.dot, gold, 0.62, 0.92, 0.42, 0.08)); }
  if (dept === 'design') { const b = mesh(G.ball, dark, -0.16, 0.86, -0.04, [0.74, 0.24, 0.74]); b.rotation.z = 0.2; g.add(b, mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.2, 8), dark, -0.2, 1.14, -0.04)); }
  if (dept === 'operations') { const b = mesh(new THREE.SphereGeometry(1.05, 40, 16, 0, Math.PI * 2, 0, Math.PI * 0.32), pale, 0, 0.03, 0), rim = mesh(new THREE.CylinderGeometry(0.98, 0.98, 0.07, 40), pale, 0, 0.6, 0.12); g.add(b, rim); }
  return g;
}

function crown() {
  const g = new THREE.Group(), p = new THREE.Shape(); const n = 6; // one band of points, bent into a ring
  p.moveTo(0, 0); for (let i = 0; i < n; i++) { p.lineTo(i / n, 0.24); p.lineTo((i + 0.5) / n, 0.62); } p.lineTo(1, 0.24); p.lineTo(1, 0);
  const geo = new THREE.ExtrudeGeometry(p, { depth: 0.05, bevelEnabled: false, steps: 1, curveSegments: 1 });
  // finer slices round the ring so it curves instead of folding
  const fine = geo.index ? geo.toNonIndexed() : geo, pos = []; const P = fine.attributes.position; const cut = (v, d) => { if (!d) { pos.push(...v.flat()); return; } const m = (i, j) => v[i].map((q, k) => (q + v[j][k]) / 2); const ab = m(0, 1), bc = m(1, 2), ca = m(2, 0); cut([v[0], ab, ca], d - 1); cut([ab, v[1], bc], d - 1); cut([ca, bc, v[2]], d - 1); cut([ab, bc, ca], d - 1); };
  for (let i = 0; i < P.count; i += 3) cut([0, 1, 2].map(k => [P.getX(i + k), P.getY(i + k), P.getZ(i + k)]), 2);
  for (let i = 0; i < pos.length; i += 3) { const t = pos[i] * Math.PI * 2, r = 0.5 + pos[i + 2] + pos[i + 1] * 0.12; pos[i] = Math.cos(t) * r; pos[i + 2] = Math.sin(t) * r; }
  const ring = new THREE.BufferGeometry(); ring.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); ring.computeVertexNormals();
  const m = new THREE.Mesh(ring, gold.clone()); m.material.side = THREE.DoubleSide; m.position.y = 0.84; g.add(m); return g;
}

/** Wraps your logo file round the front of the ball. */
function logoCap(img) {
  const map = new THREE.CanvasTexture(img); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; map.needsUpdate = true;
  const g = new THREE.PlaneGeometry(2, 2, 40, 40), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) * 0.66, y = p.getY(i) * 0.66, d = Math.hypot(x, y), a = Math.min(d * 1.15, 1.5), k = d ? Math.sin(a) / d : 0; p.setXYZ(i, x * k * 1.012, y * k * 1.012, Math.cos(a) * 1.012); }
  g.computeVertexNormals(); const cap = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.4 })); cap.rotation.x = -0.24; return cap; // tipped up, clear of the paper
}

// ---- where agents go when their job is done: a cage in the dungeon, or a bit of metalwork in the fab shop
const cells = new Map(); // 'cage:spot:layer' to whoever is in it
const FIRST = ['weld', 'wheel', 'planish', 'spanner', 'hammer', 'shrink', 'buff']; // which fab shop jobs get taken first
/** The nearest cage with room. When all are full, people pile up. */
function lockUp(who, from) {
  const near = (who.fab ? layout().areas : CAGES).map((cage, i) => ({ cage, i, far: Math.hypot(cage.gate.x - from.x, cage.gate.z - from.z) })).sort((a, b) => a.far - b.far);
  const spots = near.flatMap(({ cage, i, far }) => cage.spots.map(([x, z, job], n) => ({ cage, i, n, x, z, job, far })));
  if (who.fab) { const rank = s => (FIRST.indexOf(s.job.job) + 1 || FIRST.length + 1) + (s.cage.last ? 9 : 0); spots.sort((a, b) => rank(a) - rank(b) || a.far - b.far); } // the best machines fill first, and sweeping up comes last
  for (let layer = 0; ; layer++) for (const { cage, i, n, x, z, job } of spots) { const key = `${i}:${n}:${layer}`; if (!cells.has(key)) { cells.set(key, who); return { key, cage, job, at: new THREE.Vector3(x, (who.fab ? TALL : who.r * 1.1) + layer * 1.15, z) }; } }
}
const letOut = who => { for (const [key, p] of cells) if (p === who) cells.delete(key); };

export class Person {
  constructor(scene, data, logo, arriving) {
    this.scene = scene; this.id = data.id; this.main = data.id === 'main'; this.r = this.main ? 1.05 : 0.55; this.t = Math.random() * 9; this.blink = 2; this.mood = '';
    this.root = new THREE.Group(); this.body = new THREE.Group(); this.root.add(this.body); scene.add(this.root); this.body.scale.setScalar(this.r);
    this.skin = new THREE.MeshStandardMaterial({ roughness: 0.42 }); this.ball = mesh(G.ball, this.skin, 0, 0, 0); this.ball.castShadow = true; this.ball.userData.open = { type: 'person', id: this.id }; this.body.add(this.ball);
    this.face = new THREE.Group(); this.eyes = [-1, 1].map(s => { const e = mesh(G.dot, black, s * 0.33, 0.12, 0.93, [0.1, 0.16, 0.06]); const shine = mesh(G.dot, white, 0.3, 0.42, 0.85, 0.26); e.add(shine); this.face.add(e, mesh(G.dot, blush, s * 0.58, -0.14, 0.8, [0.13, 0.08, 0.05])); return e; });
    this.mouth = mesh(G.smile, black, 0, -0.08, 0.95); this.mouth.rotation.z = -Math.PI * 0.86; this.oh = mesh(G.dot, black, 0, -0.26, 0.95, [0.1, 0.13, 0.05]); this.face.add(this.mouth, this.oh);
    this.dungeon = is('dungeon'); this.fab = is('fab'); this.away = this.dungeon || this.fab; this.tall = this.fab && !this.main ? TALL : this.r; if (this.fab) this.suit = new Overalls(this.root, { main: this.main, skin: this.skin }); if (this.main && logo) this.body.add(logoCap(logo)); else this.body.add(this.face);
    this.hand = new THREE.Group(); const fist = mesh(G.dot, this.skin, 0, 0, 0, 0.13 * (this.main ? 1.5 : 1)); fist.castShadow = true; const pencil = new THREE.Group(); pencil.add(mesh(G.pencil, wood, 0, 0.05, 0), mesh(G.tip, black, 0, -0.2, 0)); pencil.children[1].rotation.x = Math.PI; pencil.rotation.set(0.5, 0, -0.5); pencil.scale.setScalar(this.main ? 1.5 : 1); this.hand.add(fist, pencil); this.root.add(this.hand); if (this.dungeon && this.main) this.hand.add(sleeve()); if (this.dungeon && !this.main) this.chains = new Chains(scene);
    this.mark = this.sprite(128, 160, (c, W, H) => { c.fillStyle = AMBER; c.beginPath(); c.roundRect(8, 8, W - 16, H - 40, 34); c.fill(); c.beginPath(); c.moveTo(44, H - 36); c.lineTo(64, H - 6); c.lineTo(84, H - 36); c.fill(); c.fillStyle = INK; c.font = '700 92px Atkinson, sans-serif'; c.textAlign = 'center'; c.fillText('!', W / 2, 98); }, 0.75); this.mark.visible = false;
    this.tag = this.sprite(420, 140, () => {}, 1); this.tag.material.depthTest = true; this.tagSheet = this.tag.userData.sheet;
    if (this.main) { this.words = this.sprite(1120, 470, () => {}, 1.4); this.words.material.depthTest = true; this.words.center.set(0.03, 0.02); this.words.userData.open = { type: 'talk' }; } // the tail points at him

    const [pw, ph, cw, ch] = this.main ? [3.1, 1.654, 1728, 922] : [2.04, 1.069, 1344, 704];
    this.paper = sheet(cw, ch, { side: THREE.DoubleSide }); this.board = new THREE.Group(); const lift = this.main ? 25 : 32, a = THREE.MathUtils.degToRad(lift), y0 = this.main ? 0.94 : 0.79, z0 = this.main ? 0.62 : 0.4;
    const back = mesh(new THREE.RoundedBoxGeometry(pw + 0.12, ph + 0.12, 0.05, 2, 0.02), new THREE.MeshStandardMaterial({ color: is('gaming') ? '#1b221d' : '#c9a877', roughness: 0.8 }), 0, 0, -0.035); back.castShadow = true;
    const front = mesh(new THREE.PlaneGeometry(pw, ph), this.paper.material, 0, 0, 0); front.userData.open = { type: 'person', id: this.id }; this.front = front; const clip = mesh(new THREE.RoundedBoxGeometry(0.34, 0.12, 0.06, 2, 0.02), black, 0, ph / 2, 0.02);
    this.board.add(back, front, clip); this.board.rotation.x = -a; this.lean = { y: y0 + Math.cos(a) * ph / 2, z: z0 - Math.sin(a) * ph / 2 }; scene.add(this.board);
    if (!this.main) { this.pole = mesh(new THREE.CylinderGeometry(0.04, 0.06, 1.1, 12), black, 0, 0.55, 0); scene.add(this.pole); if (this.fab) this.pole.add(mesh(new THREE.BoxGeometry(0.7, 0.6, 0.5), wood, 0, 0.2, -0.85)); }

    this.at = arriving ? DOOR.clone() : null; this.path = []; this.leaving = false; this.pop = 0; this.update(data);
  }

  sprite(w, h, paint, size) { const s = sheet(w, h, { transparent: true, depthTest: false }); s.paint(paint); const o = new THREE.Sprite(new THREE.SpriteMaterial({ map: s.map, transparent: true, toneMapped: false, depthTest: false })); o.scale.set(size * w / h, size, 1); o.renderOrder = 5; o.userData.sheet = s; o.userData.k = w / h; this.root.add(o); return o; }

  update(data) {
    const before = this.data; this.data = data; const home = deskAt(data.desk, this.main); const key = `${home.x},${home.z}`;
    if (this.color !== colorOf(data)) { this.color = colorOf(data); this.skin.color.set(this.color); this.skin.emissive.set(this.color).multiplyScalar(this.main ? 0.2 : 0.1); if (this.hat) this.body.remove(this.hat); const face = this.body.children.includes(this.face); this.hat = this.dungeon ? (this.main ? lord(face) : sack()) : this.fab ? (this.main ? (face ? mask() : null) : goggles()) : is('gaming') ? headset(this.main) : this.main ? (face ? crown() : null) : outfit(data.dept, this.color); if (this.hat) { this.hat.traverse(o => { o.castShadow = this.dungeon ? !!o.userData.cast : !o.material?.isMeshBasicMaterial; }); this.body.add(this.hat); } }
    const over = this.away && !this.main && !data.limit && (data.status === 'done' || data.status === 'failed'), moved = key !== this.home?.key, was = this.cell; let go = false;
    if (moved) {
      this.home = { ...home, key, seat: new THREE.Vector3(home.x, home.y + (this.main ? THRONE + (this.dungeon ? 0.45 : this.fab ? 0.55 : 0) : SIT), home.z + (this.main ? -1.9 : -0.95)) };
      this.board.position.set(home.x, home.y + this.lean.y, home.z + this.lean.z); if (this.pole) { this.pole.position.set(home.x, 0.4, home.z - 0.1); this.pole.visible = !!home.stand; }
      go = !over;
    }
    if (over && !this.cell) { this.cell = lockUp(this, home); go = true; } else if (!over && this.cell) { letOut(this); this.cell = null; go = true; }
    if (go) { this.suit?.take(this.cell?.job || null); if (!this.at) { this.at = (this.cell?.at || this.home.seat).clone(); this.seated = true; } else if (this.cell) this.walkToCell(); else this.walkHome(was); }
    const tag = `${data.name}|${data.label}|${data.status}`; if (tag !== this.tagText) { this.tagText = tag; this.tagSheet.paint((c, W, H) => drawTag(c, W, H, data)); }
    if (before && before.status !== data.status && data.status === 'done') this.pop = 1;
    // out of tokens, out comes the bowl. Finished, and it's phones, face masks and cold drinks, taking turns along the desks
    const turn = ((data.desk?.seat || 0) + Object.keys(DEPTS).indexOf(data.dept) + 1) % 3; this.play(data.limit ? 'beg' : data.status === 'done' && !this.main && !this.away ? ['phone', 'spa', 'drink'][turn] : null);
    this.stale = true;
  }

  play(mode) {
    if (mode === this.mode) return; const old = this.fun; if (old) { this.body.remove(old.body); if (old.root) this.root.remove(old.root); old.done(); }
    this.mode = mode; const fun = this.fun = mode ? pastime(mode, this.skin, this.main) : null; if (this.hat) this.hat.visible = !fun?.bare && !(mode === 'drink' && this.data.dept === 'research' && !is('gaming')); if (this.bubble) this.bubble.visible = false; this.body.scale.setScalar(this.r); this.mouth.position.z = 0.95;
    if (!fun) return; this.body.add(fun.body); if (fun.root) { fun.root.scale.setScalar(this.r); this.root.add(fun.root); }
    if (mode === 'beg' && !this.main) this.bubble ||= this.sprite(820, 250, (c, W, H) => { c.fillStyle = '#fff'; c.beginPath(); c.roundRect(6, 6, W - 12, H - 62, 44); c.fill(); c.beginPath(); c.moveTo(W / 2 - 34, H - 60); c.lineTo(W / 2, H - 8); c.lineTo(W / 2 + 34, H - 60); c.fill(); c.fillStyle = INK; c.textAlign = 'center'; c.font = `76px ${FONT.hand}`; c.fillText('Please, sir, may I have', W / 2, 88); c.fillText('some more… tokens?', W / 2, 164); }, 0.8);
  }

  /** Out along the row, up the side of the room and in through the gate. */
  walkToCell() { const V = (x, z) => new THREE.Vector3(x, 0, z), { cage, at } = this.cell, aisle = this.home.z - 2.2, from = this.seated ? this.home.seat.x : this.at.x; this.seated = false; this.path = [V(from, aisle), V(cage.way[0][0], aisle), ...cage.way.map(p => V(...p)), at.clone()]; }
  /** Back out of a cage, as far as the end of the `way` to it. */
  wayOut(cell) { return [...cell.cage.way].reverse().map(([x, z]) => new THREE.Vector3(x, 0, z)); }
  walkHome(cell) { if (cell) { const out = this.wayOut(cell), s = this.home.seat, aisle = this.home.z - 2.2; this.seated = false; this.path = [...out, new THREE.Vector3(out.at(-1).x, 0, aisle), new THREE.Vector3(s.x, 0, aisle), s.clone()]; return; } const aisle = this.home.z + 2.1 > 15.5 ? this.home.z - 2 : this.home.z - 2.2, s = this.home.seat; this.seated = false; this.path = this.main ? [s.clone()] : [new THREE.Vector3(Math.sign(s.x) * 2.05, 0, this.at.z), new THREE.Vector3(Math.sign(s.x) * 2.05, 0, aisle), new THREE.Vector3(s.x, 0, aisle), s.clone()]; }
  leave() { if (this.leaving) return; this.leaving = true; if (this.mode !== 'phone') this.play(null); // still scrolling on the way out
    this.seated = false; const s = this.home.seat; this.board.visible = false; if (this.pole) this.pole.visible = false; this.path = [new THREE.Vector3(s.x, 0, s.z - 1.2), new THREE.Vector3(Math.sign(s.x) * 2.05, 0, s.z - 1.2), new THREE.Vector3(Math.sign(s.x) * 2.05, 0, DOOR.z), DOOR.clone()];
    this.suit?.take(null); if (this.cell) { const [out] = this.wayOut(this.cell); this.path = [out, new THREE.Vector3(0, 0, out.z), DOOR.clone()]; letOut(this); this.cell = null; } }

  /** Redraws the paper, unless nothing on it has changed. Every bit of news about anybody comes through here, and big papers are slow to redraw. Says whether it did. */
  paint(floor) {
    const now = performance.now(), key = JSON.stringify([this.data, this.main && floor?.letters]), old = now - this.painted > 10_000 && this.data.now; this.stale = false; if (key === this.paperKey && !old) return false; // an old one says how long ago
    this.paperKey = key; this.painted = now; this.paper.paint((c, W, H) => { this.spots = drawPaper(c, W, H, this.data, floor); }); return true;
  }
  nod() { this.pop = 1; }

  /** Keeps Claude's speech bubble up to date. */
  speak(talk) { const key = JSON.stringify([words(this.data), this.data.status, talk?.notes.at(-1)]); if (key === this.spoken) return; this.spoken = key; this.words.userData.sheet.paint((c, W, H) => drawWords(c, W, H, this.data, talk)); }

  /** Moves everything one frame. Returns true once someone who is leaving has gone. */
  frame(dt, camera, far) {
    this.t += dt; const d = this.data, still = calm.matches, s = d.status, r = this.r;
    let hop = 0, turn = 0, tilt = 0, nodX = 0;
    if (this.path.length) {
      const to = this.path[0], step = 6.5 * dt, dx = to.x - this.at.x, dz = to.z - this.at.z, left = Math.hypot(dx, dz), last = this.path.length === 1 && !this.leaving;
      if (left <= step) { this.at.set(to.x, this.at.y, to.z); this.path.shift(); if (!this.path.length) { if (this.leaving) return true; this.seated = true; this.nod(); } } else { this.at.x += dx / left * step; this.at.z += dz / left * step; }
      this.at.y = ease(this.at.y, last ? to.y : this.tall, dt, 7); hop = still ? 0 : Math.abs(Math.sin(this.t * 9)) * 0.34; turn = Math.atan2(dx, dz); tilt = 0.12;
    } else if (this.seated) {
      this.at.lerp(this.cell?.at || this.home.seat, 1 - Math.exp(-8 * dt));
      if (!still) { if (s === 'working') { nodX = 0.16 + Math.sin(this.t * 5) * 0.025; hop = Math.abs(Math.sin(this.t * 5)) * 0.03; } else if (s === 'needs-you') { hop = Math.max(0, Math.sin(this.t * 4.5)) * 0.24; } else if (s === 'thinking' || s === 'waiting') { nodX = -0.14; tilt = Math.sin(this.t * 0.9) * 0.1; hop = Math.sin(this.t * 1.6) * 0.03; } else hop = Math.sin(this.t * 1.3) * 0.025; }
      if (s === 'needs-you' || s === 'idle' || s === 'done') turn = THREE.MathUtils.clamp(Math.atan2(camera.position.x - this.at.x, camera.position.z - this.at.z), -0.9, 0.9); // looks up at visitors
      if (this.cell?.job) { turn = this.cell.job.face; hop = 0; } else if (this.cell) turn = Math.atan2(camera.position.x - this.at.x, camera.position.z - this.at.z); // watches you go by
    }
    const fun = this.seated && this.fun?.pose(still ? 0.4 : this.t); if (fun) { nodX = fun.lean || 0; tilt = fun.tilt || 0; hop = (still ? 0 : fun.hop || 0) + (fun.rise || 0); if (!fun.follow) turn = fun.turn || 0; else turn = THREE.MathUtils.clamp(Math.atan2(camera.position.x - this.at.x, camera.position.z - this.at.z), -0.9, 0.9); if (fun.breath) this.body.scale.setScalar(r * fun.breath); if (fun.mouth) this.mouth.position.z = fun.mouth; }
    if (this.suit) { const how = this.path.length ? 'walk' : this.fun ? 'beg' : this.cell ? 'work' : 'desk', pose = this.suit.frame(dt, this.t, this.body.rotation.y, how, this.hand.position, still); if (how === 'walk') { hop *= 0.25; tilt = 0.05; } if (pose) { nodX = pose.lean; tilt = pose.tilt || 0; turn += pose.look || 0; } }
    this.pop = Math.max(0, this.pop - dt * 1.6); if (!still) hop += Math.sin(this.pop * Math.PI) * 0.5;
    this.root.position.set(this.at.x, this.at.y + hop, this.at.z);
    const diff = Math.atan2(Math.sin(turn - this.body.rotation.y), Math.cos(turn - this.body.rotation.y)); this.body.rotation.y += diff * (1 - Math.exp(-7 * dt)); this.body.rotation.x = ease(this.body.rotation.x, nodX + (this.path.length ? tilt : 0), dt, 6); this.body.rotation.z = ease(this.body.rotation.z, this.path.length ? 0 : tilt, dt, 4);

    // face
    this.blink -= dt; if (this.blink < -0.12) this.blink = 1.8 + Math.random() * 4;
    const shut = this.blink < 0, happy = s === 'done' && !fun && !this.cell, glum = s === 'failed' || (!!this.cell && this.dungeon), look = fun ? fun.gaze || 0 : s === 'thinking' || s === 'waiting' ? 0.07 : 0, wide = fun?.eyes ?? 1;
    for (const e of this.eyes) { e.visible = wide > 0; e.scale.set(0.1 * Math.max(1, wide * 0.9), shut ? 0.02 : happy ? 0.05 : 0.16 * wide, 0.06); e.children[0].scale.setScalar(0.26 * (fun?.shine || 1)); e.position.y = ease(e.position.y, 0.12 + look, dt, 8); }
    this.oh.visible = s === 'needs-you'; this.mouth.visible = !this.oh.visible; this.mouth.rotation.z = glum ? Math.PI * 0.14 : -Math.PI * 0.86; this.mouth.position.y = glum ? -0.42 : -0.08; this.mouth.scale.setScalar(happy || this.mode === 'spa' ? 1.25 : this.mode === 'beg' ? 0.8 + Math.sin(this.t * 11) * 0.04 : 1);

    // hand and pencil: busy hands write along the top of the paper
    const side = r * 1.12, busy = this.seated && s === 'working'; this.hand.visible = !this.path.length && !this.fun && !(this.fab && this.cell); if (this.chains) { this.chains.mesh.visible = !!this.seated && !this.cell; if (this.chains.mesh.visible) this.chains.hang(this.root.position, r, this.body.rotation.y, this.home); } if (!still) this.hat?.userData.tick?.(this.t); const hx = busy ? r * (0.84 + Math.sin(this.t * 2.1) * 0.3) : side, hy = busy ? -r * 0.4 + Math.sin(this.t * 17) * 0.035 : s === 'needs-you' ? r * 0.9 + Math.sin(this.t * 8) * 0.1 : -r * 0.3, hz = busy ? r * 1.12 : r * 0.35;
    this.hand.position.set(ease(this.hand.position.x, hx, dt, 10), ease(this.hand.position.y, hy, dt, 10), ease(this.hand.position.z, hz, dt, 10)); this.hand.children[1].visible = s !== 'needs-you' && s !== 'done';

    // tags stay readable from a distance, and step aside when you are close enough to read the paper
    const away = camera.position.distanceTo(this.root.position), top = r * (this.main ? 1.72 : 1.45); this.mark.visible = s === 'needs-you'; this.mark.position.y = top + 0.42; const up = far ? 1.65 : 1; const show = far || (!this.main && (away > 9 || (this.path.length > 0 && away > 4.5))); this.tag.visible = show; if (this.bubble) { const k = THREE.MathUtils.clamp(away * 0.14, 0.5, 0.9); this.bubble.visible = this.mode === 'beg' && this.seated && !show && away < 11 && away > 3.7; this.bubble.scale.set(k * this.bubble.userData.k, k, 1); this.bubble.position.y = r * 1.12 + k / 2; }
    if (this.words) { const k = 1.4 * THREE.MathUtils.clamp(away / 7.8, 0.7, 1.3); this.words.visible = !far; this.words.scale.set(k * this.words.userData.k, k, 1); this.words.position.set(r * 1.02, r * 0.16 - hop, r * 0.75); }
    if (show) { const k = THREE.MathUtils.clamp(away * 0.036, 0.42, this.main ? 1.25 : 1.02); this.tag.scale.set(k * this.tag.userData.k, k, 1); this.tag.position.y = top + k / 2 * up; if (this.mark.visible) this.mark.position.y = top + (k + 0.38) * up; }
    return false;
  }

  dispose() { letOut(this); this.chains?.dispose(); this.suit?.dispose(); this.fun?.done(); const shared = Object.values(G); for (const g of [this.root, this.board]) g.traverse(o => { if (o.isMesh && !shared.includes(o.geometry)) o.geometry.dispose(); }); this.bubble?.userData.sheet.map.dispose(); this.scene.remove(this.root, this.board); if (this.pole) this.scene.remove(this.pole); this.paper.map.dispose(); this.paper.material.dispose(); this.tagSheet.map.dispose(); this.words?.userData.sheet.map.dispose(); }
}

// ---------------------------------------------------------------- letters

const envelope = () => {
  const s = sheet(256, 176); s.paint((c, W, H) => { c.fillStyle = '#fffaf0'; c.fillRect(0, 0, W, H); c.strokeStyle = '#b9a988'; c.lineWidth = 7; c.strokeRect(4, 4, W - 8, H - 8); c.beginPath(); c.moveTo(6, 8); c.lineTo(W / 2, H * 0.58); c.lineTo(W - 6, 8); c.stroke(); c.fillStyle = '#c93a28'; c.beginPath(); c.arc(W / 2, H * 0.58, 19, 0, 7); c.fill(); });
  const o = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.42, 0.03), s.material); return o;
};
let master = null;

/** A letter flies in an arc from one person to another. */
export class Letter {
  constructor(scene, from, to, done) { master ||= envelope(); this.o = master.clone(); this.scene = scene; this.from = from.clone(); this.to = to; this.t = 0; this.done = done; this.time = THREE.MathUtils.clamp(from.distanceTo(to()) / 9, 0.9, 2.4); scene.add(this.o); }
  frame(dt) {
    this.t += dt / this.time; const k = Math.min(1, this.t), e = k * k * (3 - 2 * k), end = this.to(); this.o.position.lerpVectors(this.from, end, e); this.o.position.y += Math.sin(e * Math.PI) * (1.2 + this.from.distanceTo(end) * 0.1); this.o.rotation.set(Math.sin(this.t * 9) * 0.2, this.t * 5, 0.2);
    if (k < 1) return false; this.scene.remove(this.o); this.done?.(); return true;
  }
}
export const STAGE_TOP = new THREE.Vector3(STAGE.x, 3.4, STAGE.z);
