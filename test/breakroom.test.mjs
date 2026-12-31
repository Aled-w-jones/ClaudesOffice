// The break room: that you can get to both screens on foot, stand clear of them afterwards, and that it is only drawn when you could see it.
import assert from 'node:assert/strict';
import { test } from 'node:test';

const pen = new Proxy({}, { get: (_, k) => (k === 'measureText' ? () => ({ width: 10 }) : /^create/.test(String(k)) ? () => ({ addColorStop() {} }) : () => pen), set: () => true });
globalThis.document ||= { createElement: () => ({ width: 1, height: 1, style: {}, getContext: () => pen }), querySelector: () => null };
globalThis.innerWidth = 1500; globalThis.innerHeight = 850;
const { DOORWAY } = await import('../web/room.js'), { BREAK, closeUp, lens, seesIn } = await import('../web/breakroom.js');
const { buildWorld } = await import('../web/world.js'), { THEMES, turnTo } = await import('../web/theme.js'), THREE = await import('../web/vendor/three.min.js');
const inside = ([a, b, c, d], x, z, r = 0) => x > a - r && x < b + r && z > c - r && z < d + r, MID = DOORWAY.x, CORRIDOR = MID + 1.8;

for (const t of THEMES) test(`${t.id}: both screens can be walked up to and away from`, () => {
  turnTo(t); const scene = new THREE.Group(), w = buildWorld(scene), stops = (x, z) => w.blocks.some(b => inside(b, x, z, 0.32)), floor = (x, z) => w.areas.some(a => x >= a[0] && x <= a[1] && z >= a[2] && z <= a[3]) && !stops(x, z);
  // everywhere you can reach on foot from the corridor
  const S = 0.1, key = (i, j) => `${i},${j}`, start = [Math.round(MID / S), Math.round(27.6 / S)], seen = new Set([key(...start)]), todo = [start]; while (todo.length) { const [i, j] = todo.pop(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = [i + a, j + b]; if (!seen.has(key(...n)) && floor(n[0] * S, n[1] * S)) { seen.add(key(...n)); todo.push(n); } } }
  const spots = [...seen].map(k => k.split(',').map(n => n * S));
  for (const [id, shape] of [['arcade', 4 / 3], ['tv', 16 / 9]]) {
    const { screen, stand, box, view } = w[id], p = screen.geometry.parameters; assert.ok(Math.abs(p.width / p.height - shape) < 1e-6, `${id} is the wrong shape`);
    assert.ok(spots.some(([x, z]) => inside(box, x, z)), `${id} can't be reached`); assert.ok(seen.has(key(Math.round(stand.x / S), Math.round(stand.z / S))), `${id}: you are put somewhere you can't walk`); assert.ok(!inside(box, stand.x, stand.z, 0.5), `${id}: you are put too close`);
    const camera = new THREE.PerspectiveCamera(lens().fov, lens().aspect, 0.08, 400); camera.rotation.order = 'YXZ'; camera.position.set(view.x, view.y, view.z); camera.rotation.set(view.pitch, view.yaw, 0); camera.updateMatrixWorld();
    const at = (x, y) => screen.localToWorld(new THREE.Vector3(x * p.width / 2, y * p.height / 2, 0)).project(camera), a = at(-1, -1), b = at(1, 1); assert.ok(Math.abs(Math.max(b.x - a.x, b.y - a.y) / 2 - 0.92) < 0.01, `${id} doesn't fill the window`); assert.ok(Math.abs(a.x + b.x) < 0.01 && Math.abs(a.y + b.y) < 0.01, `${id} is off centre`);
  }
  for (let x = CORRIDOR; x < MID + 11.7; x += 0.1) for (const id of ['arcade', 'tv']) assert.ok(!inside(w[id].box, x, BREAK.door.z), `walking straight in starts the ${id}`);
  let pieces = 0; w.annex[2].traverse(o => { if (o.isMesh) pieces++; }); assert.ok(pieces < 45, `${pieces} pieces to draw`);
});

test('a screen still fits in a tall window', () => { const s = new THREE.Mesh(new THREE.PlaneGeometry(5, 2.8125)), wide = closeUp(s, lens(1500, 850)), tall = closeUp(s, lens(500, 900)); assert.ok(tall.z > wide.z); assert.equal(Math.abs(wide.pitch), 0); });

test('it is only drawn when you could see it', () => {
  const see = (x, z, y = 2.05) => seesIn({ x, y, z }, CORRIDOR);
  for (let x = -22; x < 22; x += 0.5) for (let z = -17; z < 17.5; z += 0.5) assert.ok(!see(x, z), `seen from the main room at ${x}, ${z}`);
  assert.ok(!see(MID, 20)); assert.ok(!see(MID, 34)); assert.ok(see(MID, 27.6)); assert.ok(see(MID + 2.6, 27.6)); assert.ok(see(MID + 7.9, 25)); assert.ok(!see(MID + 7.9, 34));
});
