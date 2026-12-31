// The double doors: shut unless you are near them, solid while they are, and in the same place as the corridor in every theme.
import assert from 'node:assert/strict';
import { test } from 'node:test';

const pen = new Proxy({}, { get: (_, k) => (k === 'measureText' ? () => ({ width: 10 }) : /^create/.test(String(k)) ? () => ({ addColorStop() {} }) : () => pen), set: () => true });
globalThis.document ||= { createElement: () => ({ width: 1, height: 1, style: {}, getContext: () => pen }), querySelector: () => null };
const { DOORWAY, ROOM } = await import('../web/room.js'), { wanted } = await import('../web/doorway.js'), { buildWorld } = await import('../web/world.js'), { THEMES, turnTo } = await import('../web/theme.js'), THREE = await import('../web/vendor/three.min.js');
const Z = ROOM.d / 2, X = DOORWAY.x, at = (x, z, y = 2.05) => ({ x, y, z }), trip = (a, b) => ({ pos: a, trip: { from: { pos: a }, to: { pos: b } } });

test('the doors open for someone close by, on either side, and for nobody else', () => {
  assert.ok(wanted({ pos: at(X, Z - 2) })); assert.ok(wanted({ pos: at(X, Z + 2) })); assert.ok(!wanted({ pos: at(X, Z - 6) })); assert.ok(!wanted({ pos: at(X + 5, Z - 1) })); assert.ok(!wanted({ pos: at(0, 0) }));
  assert.ok(!wanted({ pos: at(X, Z - 2), far: true }), 'nobody is there while you look from above');
  assert.ok(wanted(trip(at(0, 0), at(X, Z + 6))), 'taken out'); assert.ok(wanted(trip(at(X, Z + 6), at(0, 0))), 'and back'); assert.ok(!wanted(trip(at(0, 0), at(9, 5))), 'a trip within the office'); assert.ok(!wanted(trip(at(X, Z + 6), at(0, 0, 40))), 'up to the view from above');
});

for (const t of THEMES) test(`${t.id}: the doors stand in the way until they are open`, () => {
  turnTo(t); const w = buildWorld(new THREE.Group()), d = w.doorway, inWay = () => w.blocks.some(b => X > b[0] - 0.32 && X < b[1] + 0.32 && Z + 0.15 > b[2] - 0.32 && Z + 0.15 < b[3] + 0.32 && !(b[4] < 0));
  d.frame(0.016, false, false); assert.equal(d.ajar, false); assert.ok(inWay(), 'shut to begin with'); d.group.updateMatrixWorld(true); for (const x of [X, X + 0.5, X - 1]) assert.ok(new THREE.Raycaster(new THREE.Vector3(x, 2, 11), new THREE.Vector3(0, 0, 1)).intersectObjects(d.targets, false).length, `a click at ${x} goes between the doors`); d.frame(0.016, true, false); assert.equal(d.ajar, true, 'what is behind them shows at once'); assert.ok(inWay());
  for (let i = 0; i < 60; i++) d.frame(0.016, true, false); assert.ok(!inWay(), 'nothing else is in the doorway'); for (let i = 0; i < 60; i++) d.frame(0.016, false, false); assert.equal(d.ajar, false); assert.ok(inWay());
  d.frame(0.016, true, true); assert.ok(!inWay(), 'at once, for anyone who prefers less movement'); assert.ok(d.targets.length && d.targets.every(o => o.userData.open.type === 'door'));
});
