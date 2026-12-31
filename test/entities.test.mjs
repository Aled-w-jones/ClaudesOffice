// What the things in a Counter-Strike map do, tried on tiny maps made here from boxes.
import assert from 'node:assert/strict';
import test from 'node:test';
import { Entities } from '../web/entities.js';
import { Mover, TICK, U } from '../web/mover.js';

const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a}, wanted ${b} give or take ${by}`);
/** A map in the shape web/bsp.js gives. Boxes are [x0, y0, z0, x1, y1, z1] in the game's units but our directions (y up). world: solid boxes. Each thing is [keys, box?]. */
function make(world, things) {
  const metres = b => ({ min: b.slice(0, 3).map(v => v * U), max: b.slice(3).map(v => v * U) }), solid = [world.map(metres)], models = [{ faces: [], min: [-100, -20, -100], max: [100, 100, 100] }], entities = [{ classname: 'worldspawn', raw: {} }];
  for (const [raw, box] of things) { const e = { classname: raw.classname, targetname: raw.targetname || '', raw: { ...raw } }; if (raw.at) { e.origin = raw.at.map(v => v * U); delete e.raw.at; } if (raw.yaw !== undefined) { e.yaw = raw.yaw; delete e.raw.yaw; } if (box) { e.model = models.length; const m = metres(box); models.push({ faces: [], ...m }); solid.push([m]); } entities.push(e); }
  const grown = (b, i, side, tall) => side < 0 ? b.min[i] - (i === 1 ? tall : 16 * U) : b.max[i] + (i === 1 ? 0 : 16 * U), HAIR = U / 32;
  return {
    models, entities,
    trace(model, a, b, crouched) {
      const tall = (crouched ? 36 : 72) * U; let best = { t: 1, n: null, stuck: false };
      for (const s of solid[model]) {
        let enter = -1, leave = 1, n = null, inside = true;
        for (let i = 0; i < 3; i++) for (const side of [-1, 1]) { const d = side * grown(s, i, side, tall), da = side * a[i] - d, db = side * b[i] - d; if (da > 0) inside = false; if (da > 0 && db > 0) { enter = 2; continue; } if (da <= 0 && db <= 0) continue; if (da > db) { const t = Math.max(0, (da - HAIR) / (da - db)); if (t > enter) { enter = t; n = [0, 0, 0]; n[i] = side; } } else leave = Math.min(leave, da / (da - db)); }
        if (inside) return { t: 0, n: null, stuck: true }; if (n && enter < leave && enter < best.t) best = { t: enter, n, stuck: false };
      } return best;
    },
    contents: (p, model = 0) => solid[model].some(s => p.every((v, i) => v > s.min[i] && v < s.max[i])) ? 'solid' : 'empty',
    touches: (model, feet, crouched) => solid[model].some(s => feet.every((v, i) => v > grown(s, i, -1, (crouched ? 36 : 72) * U) && v < grown(s, i, 1)))
  };
}
const FLOOR = [-2000, -40, -2000, 2000, 0, 2000], SPAWN = [{ classname: 'info_player_start', at: [0, 37, 0], yaw: 0.5 }];
const open = (things, world = [FLOOR], options) => { const g = new Entities(make(world, [SPAWN, ...things]), options), m = new Mover([], g); g.start(m); const heard = []; return { g, m, heard, thing: i => g.things[i + 1], run(seconds, ask = {}, each) { for (let i = 0; i < seconds / TICK; i++) { g.tick(m, TICK, typeof ask === 'function' ? ask(m, i) : ask); heard.push(...g.events.splice(0)); each?.(m, i); } return m; } }; };

/** A row of bhop blocks over a pit, with a teleport under them. */
const BLOCKS = [...[0, 1, 2, 3, 4, 5].map(i => [{ classname: 'func_door', angles: '90 0 0', speed: '100', wait: '1' }, [-32, -48, -32 - i * 150, 32, 0, 32 - i * 150]]), [{ classname: 'trigger_teleport', target: 'back' }, [-500, -70, -2000, 500, -40, 500]], [{ classname: 'info_teleport_destination', targetname: 'back', at: [300, 0, 300], yaw: 1.25 }]];
const PIT = [[-2000, -140, -2000, 2000, -100, 2000], [250, -40, 250, 350, 0, 350]];

test('a bhop block that you stand on sinks and sends you back, facing the way the map says and standing still', () => {
  const { g, m, heard, run, thing } = open(BLOCKS, PIT); run(0.1); assert.equal(m.ground, thing(0), 'you stand on the block'); run(0.2); near(m.pos[1] / U, -25, 6, 'going down with it');
  run(0.5); const e = heard.find(h => h.type === 'teleport'); assert.ok(e, 'sent back'); near(e.yaw, 1.25, 1e-9, 'yaw'); near(m.pos[0] / U, 300, 0.1, 'x'); near(m.pos[1] / U, 0, 0.1, 'feet on the ground there'); assert.equal(m.speed, 0); assert.ok(!heard.some(h => h.type === 'fall'));
  assert.ok(g.moved[0].offset[1] < -0.4, 'the block is down'); run(2); near(g.moved[0].offset[1], 0, 1e-9, 'and comes up again');
});

test('hopping off each block at once gets you across, without losing speed', () => {
  const { m, heard, run, thing } = open(BLOCKS, PIT); m.put([0, 0.1, 0], [0, 0, -150 * U / 0.6709]); const met = new Set(); let slow = 99;
  run(3.45, { jump: true }, () => { if (m.ground?.cls === 'func_door') met.add(m.ground); slow = Math.min(slow, m.speed); }); assert.equal(met.size, 6, 'touched every block'); assert.deepEqual(heard, []); near(slow / U, 150 / 0.6709, 1, 'slowest'); assert.equal(m.ground, null); assert.ok(thing(0));
});

test('a named door waits for its button, which E presses, and a locked button does nothing', () => {
  const things = [[{ classname: 'func_door', targetname: 'gate', angles: '-90 0 0', speed: '200', lip: '8', wait: '-1' }, [-50, 0, -110, 50, 100, -100]], [{ classname: 'func_button', target: 'gate', spawnflags: '1', wait: '2' }, [-10, 40, -62, 10, 60, -50]], [{ classname: 'func_button', target: 'gate', master: 'lock' }, [-70, 40, -8, -60, 60, 8]], [{ classname: 'multisource', targetname: 'lock' }], [{ classname: 'func_wall', target: 'lock' }, [500, 0, 500, 510, 10, 510]]];
  const { g, m, heard, run, thing } = open(things); run(0.2); run(0.5, { use: true, yaw: Math.PI / 2 }); assert.deepEqual(heard, [], 'locked'); run(0.1); run(1, { use: true, yaw: 0 }); assert.equal(heard.filter(h => h.type === 'button').length, 1, 'one press, however long you hold E'); assert.equal(heard[0].name, 'gate'); near(thing(0).offset[1] / U, 92, 1e-6, 'its height less the lip'); run(5); near(thing(0).offset[1] / U, 92, 1e-6, 'and stays'); assert.ok(m.ground); assert.equal(g.moved.length, 4);
  const b = open([[{ classname: 'func_door', targetname: 'gate', angles: '-90 0 0' }, [-32, -48, -32, 32, 0, 32]]], PIT); b.run(1); near(b.thing(0).offset[1], 0, 1e-9, 'touching a named door does nothing');
});

test('the map’s own timer starts and stops the clock', () => {
  const { heard, run } = open([[{ classname: 'func_button', target: 'counter_start', spawnflags: '1' }, [-10, 40, -62, 10, 60, -50]], [{ classname: 'trigger_multiple', target: 'counter_off' }, [100, 0, -40, 200, 100, 40]]]);
  run(0.2, { use: true }); assert.deepEqual(heard.map(h => h.type), ['button', 'start']); run(1, { f: 1, yaw: -Math.PI / 2 }); assert.ok(heard.some(h => h.type === 'finish'));
});

test('deadly things and falling out of the world send you back to the last place you were sent to', () => {
  const tele = [[{ classname: 'trigger_teleport', target: 'two' }, [100, 0, -50, 150, 100, 50]], [{ classname: 'info_teleport_destination', targetname: 'two', at: [600, 0, 0], yaw: 2 }], [{ classname: 'trigger_hurt', dmg: '999' }, [600, 0, -300, 700, 100, -200]]];
  const { m, g, heard, run } = open(tele, [[-200, -40, -2000, 900, 0, 200]]); run(1.2, { f: 1, yaw: -Math.PI / 2 }, () => { if (heard.length) m.vel = [0, 0, 0]; }); assert.equal(heard[0].type, 'teleport');
  m.put([650 * U, 0.01, -250 * U]); heard.length = 0; run(0.1); assert.equal(heard[0].type, 'fall'); assert.equal(heard[0].why, 'hurt'); near(m.pos[0] / U, 600, 0.1, 'at the last teleport'); near(heard[0].yaw, 2, 1e-9, 'yaw');
  run(2); m.put([0, 0, 1000 * U]); heard.length = 0; run(5, {}, () => { }); assert.equal(heard[0].why, 'void'); near(m.pos[0] / U, 600, 0.1, 'and again'); g.start(m); near(m.pos[0], 0, 1e-9, 'start() goes to the spawn');
});

test('small hurts add up, and a health door mends them', () => {
  const { g, run } = open([[{ classname: 'trigger_hurt', dmg: '20' }, [-50, 0, -50, 50, 100, 50]]]); run(1.2); near(g.health, 70, 0.01, 'three lots of ten'); g.hurt(-999); assert.equal(g.health, 100);
});

test('pushes carry you, lift you, and leave you with their speed', () => {
  const up = open([[{ classname: 'trigger_push', speed: '1600', angles: '-90 0 0' }, [-50, 0, -50, 50, 500, 50]]]); up.m.put([0, 0.2, 0]); up.run(0.5); near(up.m.vel[1] / U, 400, 15, 'up at twice gravity, less gravity, for half a second');
  const along = open([[{ classname: 'trigger_push', speed: '300', angles: '0 90 0' }, [-50, 0, -600, 50, 100, 50]]]); along.run(1); near(along.m.pos[2] / U, -300, 6, 'yaw 90 is -z for us'); near(along.m.speed, 0, 0.01, 'your own speed'); along.run(1.2, {}, () => { }); assert.ok(along.m.pos[2] / U < -616, 'thrown out of the far end');
  const once = open([[{ classname: 'trigger_push', speed: '500', angles: '0 0 0', spawnflags: '1' }, [-50, 0, -50, 50, 100, 50]]]); once.m.put([0, 0.5, 0]); once.run(TICK * 2); near(once.m.vel[0] / U, 500, 1, 'one kick'); near(once.g.things[1].gone ? 1 : 0, 1, 0, 'used up');
});

test('conveyors and trains carry you', () => {
  const belt = open([[{ classname: 'func_conveyor', speed: '100', angles: '0 0 0' }, [-50, 0, -50, 1000, 20, 50]]]); belt.m.put([0, 21 * U, 0]); belt.run(2); near(belt.m.pos[0] / U, 200, 6, 'a belt at 100 a second');
  const path = [[{ classname: 'func_train', target: 'a', speed: '100' }, [-50, 0, -50, 50, 20, 50]], [{ classname: 'path_corner', targetname: 'a', target: 'b', at: [0, 10, 0] }], [{ classname: 'path_corner', targetname: 'b', target: 'a', at: [300, 210, 0], wait: '-1' }]], t = open(path); t.m.put([0, 21 * U, 0]); t.run(5); near(t.m.pos[0] / U, 300, 0.1, 'along'); near(t.m.pos[1] / U, 220, 0.2, 'and up'); assert.equal(t.m.ground, t.thing(0));
});

test('a closing door pushes you, and turns back if you can’t move', () => {
  const push = open([[{ classname: 'func_door', angles: '0 0 0', speed: '100', wait: '-1', lip: '-100', targetname: 'd' }, [-90, 0, -40, -30, 100, 40]], [{ classname: 'trigger_auto', target: 'd', triggerstate: '2' }]]); push.run(1); near(push.m.pos[0] / U, (push.thing(0).offset[0] / U - 30) + 16, 0.9, 'pushed along in front of it');
  const jam = open([[{ classname: 'func_door', angles: '0 0 0', speed: '100', wait: '1', lip: '-100', targetname: 'd' }, [-90, 0, -40, -30, 100, 40]], [{ classname: 'trigger_auto', target: 'd', triggerstate: '2' }]], [FLOOR, [20, 0, -100, 40, 100, 100]]); let most = 0; jam.run(3, {}, m => { most = Math.max(most, jam.thing(0).offset[0] / U); assert.ok(m.pos[0] / U < 4.01, 'never into the wall'); }); assert.ok(most < 20.1, `the door got ${most}`); near(jam.thing(0).offset[0], 0, 1e-6, 'and went back');
});

test('something that turns is solid where it now is, and takes you round with it', () => {
  const { m, g, run } = open([[{ classname: 'func_rotating', speed: '90', spawnflags: '1', at: [0, 10, 0] }, [-200, -10, -20, 200, 10, 20]]]); m.put([150 * U, 21 * U, 0]); run(1.5 + 0.5); near(Math.hypot(m.pos[0], m.pos[2]) / U, 150, 1, 'the same way out'); near(Math.atan2(-m.pos[2], m.pos[0]), Math.PI / 4, 0.03, 'an eighth of a turn'); near(g.moved[0].turn[1], Math.PI / 4, 0.03, 'and so says `moved`');
});

test('breakables break when they should', () => {
  const stand = open([[{ classname: 'func_breakable', spawnflags: '4', delay: '0.5', material: '1', health: '100' }, [-50, 40, -50, 50, 60, 50]]]); stand.m.put([0, 61 * U, 0]); stand.run(0.4); assert.ok(stand.g.moved[0].visible); stand.run(0.3); assert.ok(!stand.g.moved[0].visible); stand.run(1); near(stand.m.pos[1], 0, 0.01, 'you fell through');
  const run_ = open([[{ classname: 'func_breakable', spawnflags: '2', health: '2' }, [-50, 0, -120, 50, 100, -100]]]); run_.run(1.5, { f: 1 }); assert.ok(!run_.g.moved[0].visible); assert.ok(run_.m.pos[2] / U < -200, 'straight through');
  const box = open([[{ classname: 'func_breakable', health: '50' }, [-50, 0, -60, 50, 100, -40]]]); box.run(0.3, { f: 1 }); assert.ok(box.g.moved[0].visible, 'not by leaning on it'); box.run(0.1, { use: true }); assert.ok(!box.g.moved[0].visible, 'E breaks it');
});

test('walls that come and go, relays, counters and delays', () => {
  const things = [[{ classname: 'func_wall_toggle', targetname: 'w', spawnflags: '1' }, [-50, 0, -60, 50, 100, -40]], [{ classname: 'trigger_auto', target: 'mm', triggerstate: '1' }], [{ classname: 'multi_manager', targetname: 'mm', w: '0.5', 'count#1': '1', 'count#2': '1.5' }], [{ classname: 'game_counter', targetname: 'count', target: 'end', health: '2' }], [{ classname: 'trigger_relay', targetname: 'end', target: 'say', killtarget: 'w', delay: '0.5' }], [{ classname: 'game_text', targetname: 'say', message: '<b>Hi</b>' }]];
  const { g, run, heard } = open(things); run(0.3); assert.ok(!g.moved[0].visible); run(0.5); assert.ok(g.moved[0].visible); assert.ok(g.sweep([0, 0.1, 0], [0, 0.1, -2], false).t < 1, 'solid now'); run(1); assert.ok(g.moved[0].visible); run(1); assert.ok(!g.moved[0].visible, 'killed'); assert.deepEqual(heard, [{ type: 'message', text: '<b>Hi</b>' }]);
  run(1); g.start(new Mover([], g)); assert.ok(!g.moved[0].visible); assert.ok(!g.things[1].gone, 'start() brings back what was killed');
});

test('ladders and water', () => {
  const l = open([[{ classname: 'func_ladder' }, [-30, 0, -60, 30, 300, -52]], [{ classname: 'func_wall' }, [-30, 0, -100, 30, 300, -60]]]); l.run(0.3, { f: 1 }); l.run(1, { f: 1, pitch: 1.2 }); assert.ok(l.m.climbing); const at = l.m.pos[1] / U; assert.ok(at > 150, `up to ${at}`); l.run(0.5); near(l.m.pos[1] / U, at, 0.01, 'you hold on'); assert.ok(!l.g.moved[0].visible); l.run(TICK, { jump: true }); near(l.m.vel[2] / U, 270, 1, 'jump throws you off');
  const w = open([[{ classname: 'func_water', skin: '-3' }, [-500, 0, -500, 500, 400, 500]]]); w.run(0.1); assert.equal(w.m.wet, 3); w.run(2, { jump: true }); assert.ok(w.m.pos[1] / U > 100, 'jump swims up'); w.run(1, { f: 1, pitch: 0 }); near(w.m.speed / U, 200, 25, 'swimming is slower'); assert.ok(w.g.sweep([0, 5, 0], [0, 1, 0], false).t === 1, 'and not solid');
});

test('spawns: Counter-Terrorists first, never inside a wall, and a map without one says so', () => {
  const g = new Entities(make([FLOOR, [-50, 0, -50, 50, 100, 50]], [[{ classname: 'info_player_deathmatch', at: [500, 37, 0] }], SPAWN, [{ classname: 'info_player_start', at: [300, 37, 0], yaw: 1 }]])); assert.equal(g.spawns.length, 2); near(g.spawn.pos[0] / U, 300, 1e-6, 'the clear one'); near(g.spawn.pos[1] / U, 2, 1e-6, 'feet'); assert.throws(() => new Entities(make([FLOOR], [])), /nowhere to start/);
});

test('what it can’t do is harmless and listed, and weapons aren’t', () => {
  const { g, run } = open([[{ classname: 'func_pushable' }, [100, 0, 100, 120, 20, 120]], [{ classname: 'func_vehicle' }, [200, 0, 100, 220, 20, 120]], [{ classname: 'func_buyzone' }, [-50, 0, -50, 50, 50, 50]], [{ classname: 'armoury_entity' }], [{ classname: 'func_mystery' }, [300, 0, 100, 320, 20, 120]], [{ classname: 'trigger_teleport', target: 'nowhere' }, [-50, 0, -50, 50, 50, 50]]]); run(0.5); assert.deepEqual(g.unsupported.map(u => u.classname).sort(), ['func_mystery', 'func_pushable', 'func_vehicle']); assert.ok(g.unsupported.every(u => u.count === 1 && u.why)); assert.deepEqual(g.moved.map(o => o.visible), [true, true, false, true, false]);
});

test('a map made to go round for ever doesn’t hang', () => {
  const loop = [[{ classname: 'trigger_auto', target: 'a', triggerstate: '1' }], [{ classname: 'trigger_relay', targetname: 'a', target: 'a' }], [{ classname: 'trigger_relay', targetname: 'a', target: 'a' }], [{ classname: 'multi_manager', targetname: 'a', a: '0.001', spawnflags: '1' }], [{ classname: 'func_train', target: 'p' }, [500, 0, 500, 510, 10, 510]], [{ classname: 'path_corner', targetname: 'p', target: 'p', spawnflags: '2', at: [0, 0, 0] }]];
  const { g, run } = open(loop), t = Date.now(); run(1); assert.ok(Date.now() - t < 5000, `${Date.now() - t} ms`); assert.ok(g.waiting.length <= 5000);
  const odd = open([[{ classname: 'func_door', speed: 'abc', wait: 'NaN', angles: 'x', lip: '1e99' }, [-32, -48, -32, 32, 0, 32]], [{ classname: 'multi_manager', targetname: '__proto__', constructor: '0' }]], PIT); odd.run(2); assert.ok(odd.m.pos.every(Number.isFinite), 'nonsense numbers do no harm');
});
