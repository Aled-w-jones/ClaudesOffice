// What people get up to when they aren't working: begging for tokens, scrolling, a face mask, or a cold drink.
// Sizes are for a ball of radius 1. `body` turns with the ball, `root` stays put, and pose(t) says how to hold yourself.
import * as THREE from './vendor/three.min.js';
import { sheet } from './world.js';

const M = (color, more) => new THREE.MeshStandardMaterial({ color, roughness: 0.65, ...more });
const put = (o, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { o.position.set(x, y, z); o.rotation.set(rx, ry, rz); return o; };
const part = (g, m, ...at) => put(new THREE.Mesh(g, m), ...at);
const group = (...kids) => new THREE.Group().add(...kids);
const box = (w, h, d, r = 0.05) => new THREE.RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.1, h / 2.1, d / 2.1));
const round = new THREE.SphereGeometry(1, 24, 18), ink = M('#16282d', { roughness: 0.3 });
const fist = (skin, x, y, z, r = 0.2) => { const f = part(round, skin, x, y, z); f.scale.setScalar(r); return f; };

/** Joins the parts of a group that never move against each other into one mesh per material, so a busy floor stays quick to draw. */
function bake(g, shadow = false) {
  g.updateMatrixWorld(true); const own = g.matrixWorld.clone().invert(), sets = new Map(), out = put(new THREE.Group(), ...g.position.toArray(), g.rotation.x, g.rotation.y, g.rotation.z);
  g.traverse(o => { if (!o.isMesh) return; const flat = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(); if (!sets.has(o.material)) sets.set(o.material, []); sets.get(o.material).push(flat.applyMatrix4(own.clone().multiply(o.matrixWorld))); if (o.geometry !== round) o.geometry.dispose(); });
  for (const [material, parts] of sets) { const m = new THREE.Mesh(THREE.mergeGeometries(parts), material); m.castShadow = shadow; out.add(m); } return out;
}
const wave = (t, speed, size) => Math.sin(t * speed) * size;

/** An endless feed of little posts to scroll through. */
function feed() {
  const s = sheet(160, 640); s.paint((c, W, H) => {
    c.fillStyle = '#10181c'; c.fillRect(0, 0, W, H);
    ['#e57fae', '#3d92dc', '#eaae26', '#37a970', '#8b72ea'].forEach((color, i) => { const y = i * 128 + 8; c.fillStyle = '#f6f8f8'; c.beginPath(); c.roundRect(8, y, W - 16, 114, 10); c.fill(); c.fillStyle = color; c.beginPath(); c.arc(26, y + 18, 9, 0, 7); c.fill(); c.fillRect(16, y + 34, W - 32, 52); c.fillStyle = '#b9c6c8'; c.fillRect(16, y + 94, 88, 8); });
  });
  s.map.wrapT = THREE.RepeatWrapping; s.map.repeat.set(1, 0.42); return s;
}

const MODES = {
  /** "Please, sir, I want some more." Claude's paper would hide the bowl, so he holds it out to his side. */
  beg(skin, main) {
    const wood = M('#7d4f29', { side: THREE.DoubleSide });
    const bowl = bake(group(part(new THREE.SphereGeometry(0.44, 28, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), wood), part(new THREE.TorusGeometry(0.44, 0.045, 10, 36), wood, 0, 0, 0, Math.PI / 2), part(new THREE.CircleGeometry(0.4, 28), M('#24160d'), 0, -0.12, 0, -Math.PI / 2), fist(skin, -0.52, -0.1, 0.04, 0.21), fist(skin, 0.52, -0.1, 0.04, 0.21)));
    const brows = [-1, 1].map(s => part(new THREE.CapsuleGeometry(0.036, 0.2, 4, 8), ink, s * 0.35, 0.43, 0.88, 0, 0, Math.PI / 2 - s * 0.45));
    return { body: group(bowl, ...brows), pose(t) { const reach = Math.max(0, wave(t, 1.5, 0.2)); if (main) { bowl.position.set(-1.02 - reach * 0.6, -0.2 + wave(t, 3.1, 0.05), 0.62 + reach); bowl.scale.setScalar(0.82); } else bowl.position.set(0, -0.5 + wave(t, 3.1, 0.05), 1.28 + reach); return { follow: true, lean: 0.1, hop: Math.max(0, wave(t, 3.1, 0.05)), eyes: 1.45, gaze: 0.06, shine: 1.5, rise: main ? 0.22 : 0, tilt: main ? 0.09 : 0 }; } };
  },

  phone(skin) {
    const posts = feed(), thumb = fist(skin, 0.27, -0.1, -0.08, 0.1);
    const phone = put(group(part(box(0.5, 0.88, 0.07, 0.06), M('#1b2227', { roughness: 0.3, metalness: 0.4 })), part(new THREE.PlaneGeometry(0.43, 0.8), posts.material, 0, 0, -0.04, 0, Math.PI), part(round, M('#44525a'), 0.13, 0.3, 0.035), fist(skin, 0.03, -0.44, 0.03, 0.23), thumb), 0.22, -0.36, 1.3, 0.35, 0.62, 0.08); phone.children[2].scale.setScalar(0.05);
    let at = 0; return { body: group(phone), done: () => { posts.map.dispose(); posts.material.dispose(); }, pose(t) {
      const beat = (t % 1.7) / 1.7, flick = Math.min(1, beat * 4), to = (Math.floor(t / 1.7) + flick * flick * (3 - 2 * flick)) * 0.2; at = to % 1; posts.map.offset.y = -at; thumb.position.y = -0.1 + (beat < 0.25 ? beat * 0.9 : 0.22 * (1 - beat));
      return { lean: 0.2, tilt: 0.05, turn: 0.12, hop: t % 11 > 9.6 ? Math.abs(wave(t, 16, 0.05)) : 0, eyes: 0.8, gaze: -0.05 }; // now and then, something funny
    } };
  },

  spa(skin) {
    const peel = M('#5aa04a'), flesh = M('#d6efb4'), seeds = M('#a8cf80'), cream = M('#c4e8c6', { roughness: 0.95 }), towel = M('#fbf8f0', { roughness: 1 }), seat = M('#f4efe3'), trim = M('#3a5a5d');
    const cucumber = s => put(group(part(new THREE.CylinderGeometry(0.21, 0.21, 0.05, 28), peel), part(new THREE.CylinderGeometry(0.175, 0.175, 0.056, 28), flesh), ...[0, 1, 2].map(i => part(round, seeds, Math.cos(i * 2.1) * 0.08, 0.03, Math.sin(i * 2.1) * 0.08))), s * 0.33, 0.13, 0.98, Math.PI / 2 - 0.12, 0, -s * 0.3); // two slices, seeds and all
    const eyes = [-1, 1].map(cucumber); for (const c of eyes) for (const seed of c.children.slice(2)) seed.scale.setScalar(0.022);
    const mask = part(new THREE.SphereGeometry(1.018, 36, 24, Math.PI / 2 - 0.86, 1.72, Math.PI / 2 - 0.55, 1.22), cream);
    const wrap = group(part(round, towel, 0, 0.68, -0.1), part(round, towel, 0.1, 1.12, -0.16)); wrap.children[0].scale.set(0.84, 0.46, 0.84); wrap.children[1].scale.set(0.34, 0.27, 0.34);
    const chair = bake(group(part(box(2, 2.3, 0.26, 0.12), seat, 0, -0.2, -0.98, -0.62), part(box(1.9, 0.3, 1.3, 0.12), seat, 0, -1.12, 0.12), part(box(1.5, 0.22, 1.1, 0.1), seat, 0, -1.28, 1.14, 0.3), ...[-1, 1].map(s => part(box(0.22, 0.2, 1.4, 0.08), trim, s * 1.08, -0.72, 0.05))), true);
    return { body: bake(group(mask, ...eyes, wrap, fist(skin, -0.72, -0.52, 0.62), fist(skin, 0.72, -0.52, 0.62))), root: chair, bare: true, pose: t => ({ lean: -0.5, hop: 0, breath: 1 + wave(t, 1.3, 0.014), eyes: 0, mouth: 1 }) };
  },

  drink(skin) {
    const shades = bake(group(...[-1, 1].map(s => part(box(0.46, 0.32, 0.07, 0.07), ink, s * 0.31, 0.13, 0.97, -0.1, s * 0.34)), part(box(0.2, 0.05, 0.05, 0.02), ink, 0, 0.2, 1.02)));
    const glass = put(group(part(new THREE.CylinderGeometry(0.2, 0.14, 0.5, 24), M('#ffb347', { transparent: true, opacity: 0.82, roughness: 0.15 })), part(new THREE.CylinderGeometry(0.205, 0.2, 0.05, 24), M('#fff3dc')), part(new THREE.CylinderGeometry(0.018, 0.018, 0.62, 8), M('#e4572e'), 0.06, 0.3, 0, 0, 0, -0.22), part(new THREE.ConeGeometry(0.22, 0.13, 10), M('#e57fae'), -0.12, 0.42, 0, 0, 0, 0.35), part(new THREE.CylinderGeometry(0.01, 0.01, 0.4, 6), M('#c9a877'), -0.06, 0.24, 0, 0, 0, 0.35), fist(skin, 0, -0.2, -0.1, 0.22))); glass.children[1].position.y = 0.25;
    return { body: group(shades, glass), pose(t) {
      const sip = Math.max(0, Math.sin(t * 0.7) * 1.6 - 0.75); const k = Math.min(1, sip * 1.4); glass.position.set(0.86 - 0.5 * k, -0.42 + 0.12 * k, 0.72 + 0.42 * k); glass.rotation.z = 0.35 * k;
      return { follow: true, lean: -0.18, tilt: wave(t, 2.2, 0.1) * (1 - k), hop: Math.abs(wave(t, 2.2, 0.03)), eyes: 0 };
    } };
  },
};

export function pastime(mode, skin, main) {
  const fun = MODES[mode](skin, main), also = fun.done;
  fun.done = () => { also?.(); for (const g of [fun.body, fun.root]) g?.traverse(o => { if (o.geometry && o.geometry !== round) o.geometry.dispose(); if (o.material && o.material !== skin && o.material !== ink) o.material.dispose(); }); }; // hands the graphics memory back
  return fun;
}
