// How you move in the bunnyhop and surf rooms.
import assert from 'node:assert/strict';
import test from 'node:test';
import { HALF, Mover, TALL, TICK, U, box, hull, touches } from '../web/mover.js';

const FLOOR = box(-500, -1, -500, 500, 0, 500), near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a}, wanted ${b} give or take ${by}`);
/** Plays `seconds`, asking `ask(mover, i)` what to press each tick, and `after` for a look round. */
const run = (m, seconds, ask, after) => { for (let i = 0; i < seconds / TICK; i++) { m.tick(typeof ask === 'function' ? ask(m, i) : ask); after?.(m, i); } return m; };
const stand = (blocks, pos, options) => { const m = new Mover(blocks, options); m.put(pos); return run(m, 0.5, {}); };
/** Whether you are more than a hair inside anything. */
const inside = m => m.blocks.some(b => b.planes.every(p => p[0] * m.pos[0] + p[1] * m.pos[1] + p[2] * m.pos[2] - p[3] - HALF * (Math.abs(p[0]) + Math.abs(p[2])) + Math.min(0, p[1]) * TALL < -0.005));
/** Turning just enough each tick to gain speed, sideways key held: what a good player does. */
const strafe = (m, side) => { const v = Math.hypot(m.vel[0], m.vel[2]), way = Math.atan2(-m.vel[0], -m.vel[2]), lead = Math.asin(Math.min(1, 0.4 / v)); return { s: side, yaw: way + side * -lead, jump: true }; };

test('you run at 6.25 m/s, whichever way you face, and stop when you let go', () => {
  for (const yaw of [0, 0.7, 2.5, -1.9]) {
    const m = run(stand([FLOOR], [0, 0.1, 0]), 2, { f: 1, yaw }); near(m.speed, 6.25, 0.05, 'speed'); near(Math.atan2(-m.vel[0], -m.vel[2]), yaw, 0.01, 'direction');
    run(m, 1.5, { yaw }); assert.ok(m.speed < 0.01, 'you come to rest'); assert.ok(m.ground, 'and still stand on the floor');
  }
  near(run(stand([FLOOR], [0, 0.1, 0]), 2, { f: 1, s: 1 }).speed, 6.25, 0.05, 'going diagonally is no faster');
});

test('a jump is 1.43 m high and lasts three quarters of a second', () => {
  const m = stand([FLOOR], [0, 0.1, 0]); let top = 0, up = 0; m.tick({ jump: true }); assert.ok(m.jumped);
  while (!m.ground && up < 400) { top = Math.max(top, m.pos[1]); up++; m.tick({}); } near(top, 1.43, 0.03, 'height'); near(up * TICK, 0.75, 0.03, 'time');
});

test('holding jump hops for ever without losing speed', () => {
  const m = run(stand([FLOOR], [0, 0.1, 0]), 1, { f: 1 }), v = m.speed; let hops = 0, waiting = 0;
  run(m, 8, { f: 1, jump: true }, o => { if (o.jumped) hops++; waiting = o.ground ? waiting + 1 : 0; assert.ok(waiting < 2, 'never on the floor for two ticks'); }); assert.ok(hops >= 10, `${hops} hops`); near(m.speed, v, 0.1, 'speed');
});

test('strafing gains speed hop after hop, and just holding forward does not', () => {
  const m = run(stand([FLOOR], [0, 0.1, 0], { air: 1000 }), 1, { f: 1 }), marks = []; let side = 1;
  run(m, 9, o => strafe(o, side), o => { if (o.jumped) { marks.push(o.speed); side = -side; } });
  for (let i = 1; i < marks.length; i++) assert.ok(marks[i] > marks[i - 1], `hop ${i}: ${marks[i - 1]} then ${marks[i]}`); assert.ok(marks[4] > 12, `after 4 hops ${marks[4]}`);
  assert.ok(run(stand([FLOOR], [0, 0.1, 0], { air: 1000 }), 6, { f: 1, jump: true }).speed < 6.6);
});

test('nothing lets you through, however thin it is or fast you go', () => {
  for (const angle of [0, 0.4, 1.1]) for (const speed of [10, 40, 87]) {
    const wall = box(-300, 0, -5.02, 300, 60, -5), m = new Mover([FLOOR, wall], { air: 1000 }); m.put([0, 3, 0], [Math.sin(angle) * speed, 0, -Math.cos(angle) * speed]);
    run(m, 1.5, { f: 1 }, o => { assert.ok(o.pos[2] > -5 + HALF - 0.005, `through at ${speed} m/s`); assert.ok(!inside(o)); });
  }
  const thin = box(-5, 0, -5, 5, 0.02, 5), m = new Mover([thin]); m.put([0, 60, 0], [0, -87, 0]); run(m, 1, {}); near(m.pos[1], 0.02, 0.01, 'landing on a thin floor');
});

test('you slide along a wall, and a corner stops you without a shake', () => {
  const wall = box(-300, 0, -6, 300, 5, -5), m = run(stand([FLOOR, wall], [0, 0.1, -4]), 2, { f: 1, yaw: -Math.PI / 4 }); assert.ok(m.vel[0] > 3.5, `along the wall ${m.vel[0]}`); near(m.pos[2], -4.6, 0.01, 'beside it');
  const joined = [FLOOR, ...Array.from({ length: 20 }, (_, i) => box(i * 2, 0, -6, i * 2 + 2, 5, -5))], j = stand(joined, [1, 0.1, -4]); let least = 99; run(j, 3, { f: 1, yaw: -Math.PI / 4 }, (o, i) => { if (i > 200) least = Math.min(least, o.vel[0]); }); assert.ok(least > 3.5, `a wall in pieces doesn't catch you: ${least}`);
  const c = run(stand([FLOOR, wall, box(5, 0, -20, 6, 5, 20)], [3, 0.1, -3]), 2, { f: 1, yaw: -Math.PI / 4 }), was = [...c.pos]; run(c, 1, { f: 1, yaw: -Math.PI / 4 }, o => assert.ok(!inside(o))); near(Math.hypot(...c.pos.map((p, i) => p - was[i])), 0, 0.01, 'still');
});

test('you walk up stairs and down again, but not up a high ledge', () => {
  const stairs = Array.from({ length: 6 }, (_, i) => box(-2, 0, -3 - i * 0.6, 2, (i + 1) * 0.4, -2.4 - i * 0.6)), top = box(-2, 0, -20, 2, 2.4, -6.6), m = stand([FLOOR, ...stairs, top], [0, 0.1, 0]);
  run(m, 1.6, { f: 1 }); near(m.pos[1], 2.4, 0.01, 'at the top'); assert.ok(m.speed > 6, 'without slowing');
  let air = 0; run(m, 2, { f: -1 }, o => { if (!o.ground) air++; }); near(m.pos[1], 0, 0.01, 'back down'); assert.ok(air < 5, `in the air for ${air} ticks`);
  const l = run(stand([FLOOR, box(-2, 0, -9, 2, 0.6, -3)], [0, 0.1, 0]), 2, { f: 1 }); near(l.pos[1], 0, 0.01, 'a ledge of 0.6 m'); near(l.pos[2], -2.6, 0.01, 'stopped by it');
});

test('you can stand on a gentle slope and walk up and down it', () => {
  const slope = d => hull([[-5, 0, 0], [5, 0, 0], [-5, 0, -20], [5, 0, -20], [-5, Math.tan(d * Math.PI / 180) * 20, -20], [5, Math.tan(d * Math.PI / 180) * 20, -20]]);
  for (const d of [15, 30, 42]) {
    const m = stand([FLOOR, slope(d)], [0, 6, -8]); run(m, 1.5, {}); assert.ok(m.ground, `standing at ${d} degrees`); const at = [...m.pos]; run(m, 2, {}); near(Math.hypot(...m.pos.map((p, i) => p - at[i])), 0, 0.01, 'not sliding');
    run(m, 0.5, { f: 1 }); assert.ok(m.pos[1] > at[1] + 0.5, 'up'); let off = 0; run(m, 0.6, { f: -1 }, o => { if (!o.ground) off++; }); assert.ok(off < 5, `leaves the slope for ${off} ticks going down`);
  }
  const m = new Mover([FLOOR, slope(50)]); m.put([0, 15, -10]); run(m, 0.7, {}); assert.ok(!m.ground, 'too steep to stand on'); run(m, 2, {}); assert.ok(m.pos[1] < 0.1, 'so you slide off');
});

test('you can surf a ramp for a long way, and faster downhill', () => {
  // A ridge along -z, falling away on both sides, made in pieces as maps are. Holding the key takes you slowly up it, so let go near the top.
  for (const d of [50, 52, 55]) for (const side of [1, -1]) for (const down of [0, 0.15]) {
    const h = Math.tan(d * Math.PI / 180) * 8, ridge = Array.from({ length: 12 }, (_, i) => { const a = -i * 20, b = a - 20, y = z => 40 + z * down; return hull([a, b].flatMap(z => [[0, y(z), z], [8, y(z) - h, z], [-8, y(z) - h, z]])); });
    const m = new Mover(ridge, { air: 1000 }), y0 = 40 - Math.tan(d * Math.PI / 180) * 3; m.put([side * 3.4, y0 + 0.4, -2], [0, 0, -16]); let on = 0, slow = 99;
    run(m, 6, o => ({ s: Math.abs(o.pos[0]) > 3 ? -side : 0, yaw: 0 }), (o, i) => { const h = o.trace(o.pos, [o.pos[0], o.pos[1] - 0.15, o.pos[2]]); if (h.n) on++; slow = Math.min(slow, o.speed); assert.ok(!o.ground, `standing at tick ${i}, ${o.pos}`); assert.ok(!inside(o), `inside the ramp at tick ${i}`); });
    const what = `${d} degrees, side ${side}, fall ${down}`; assert.ok(m.pos[2] < -85, `${what}: got to ${m.pos[2]}`); assert.ok(slow > 14, `${what}: slowed to ${slow}`); assert.ok(on > 700, `${what}: on the ramp for ${on} of 768 ticks`); if (down) assert.ok(-m.vel[2] > 18, `${what}: ${-m.vel[2]} m/s at the end`);
  }
});

test('touches() is about your whole body', () => {
  const zone = { min: [0, 0, 0], max: [2, 2, 2] }; assert.ok(touches([-0.3, 0, 1], zone)); assert.ok(!touches([-0.5, 0, 1], zone)); assert.ok(touches([1, -1.7, 1], zone)); assert.ok(!touches([1, 2.1, 1], zone));
});

// ---------------------------------------------------------------- the real game's rules, for real maps

/** Blocks as a real map gives them: something else says what you hit. Your body there is as wide and as tall as in our maps, and half as tall crouched. */
const real = (blocks, options) => { const tall = new Mover(blocks); return new Mover([], { ...options, trace: (a, b, crouched) => { if (!crouched) return tall.trace(a, b); const h = tall.trace(a, b); return h.stuck || h.n ? new Mover(blocks.map(k => ({ ...k, planes: k.planes.map(p => p[1] < 0 ? [p[0], p[1], p[2], p[3] + p[1] * TALL / 2] : p), min: k.min.map((v, i) => i === 1 ? v : v) }))).trace(a, b) : h; } }); };
const begin = (blocks, pos, options) => { const m = real(blocks, options); m.put(pos); return run(m, 0.5, {}); };

test('real maps: the game’s own run, stop, jump and crouch', () => {
  const m = run(begin([FLOOR], [0, 0.1, 0]), 2, { f: 1, s: 1 }); near(m.speed / U, 250, 0.5, 'run'); run(m, 1.5, {}); assert.equal(m.speed, 0); assert.ok(m.ground);
  let top = 0, up = 0; const y = m.pos[1]; m.tick({ jump: true }); assert.ok(m.jumped); while (!m.ground && up < 400) { top = Math.max(top, (m.pos[1] - y) / U); up++; m.tick({}); } near(top, 45, 0.3, 'a jump of 45 units'); near(up * TICK, 0.67, 0.02, 'for two thirds of a second');
  run(m, 0.3, { crouch: true }); assert.ok(!m.crouched, 'it takes 0.4 s'); run(m, 0.2, { crouch: true }); assert.ok(m.crouched); near(m.eye / U, 30, 0.01, 'eyes'); run(m, 1, { f: 1, crouch: true }); near(m.speed / U, 83.25, 0.5, 'crouching along'); run(m, 0.1, {}); assert.ok(!m.crouched); near(m.eye / U, 53, 0.01, 'eyes up');
});

test('real maps: holding jump keeps your speed, and strafing adds to it', () => {
  const m = run(begin([FLOOR], [0, 0.1, 0]), 1, { f: 1 }); let hops = 0; run(m, 8, { f: 1, jump: true }, o => { if (o.jumped) hops++; }); assert.ok(hops >= 11, `${hops} hops`); near(m.speed / U, 250, 1, 'speed');
  let side = 1; const marks = []; run(m, 6, o => strafe(o, side), o => { if (o.jumped) { marks.push(o.speed); side = -side; } }); for (let i = 1; i < marks.length; i++) assert.ok(marks[i] > marks[i - 1]); assert.ok(marks.at(-1) / U > 500, `${marks.at(-1) / U}`);
});

test('real maps: steps of 18, ledges by jumping (45) and crouch-jumping (63), and no standing up under a low roof', () => {
  const at = (high, ask, blocks = []) => run(begin([FLOOR, box(-5, 0, -9, 5, high * U, -2), ...blocks], [0, 0.1, 0]), 1.6, ask).pos[1] / U;
  near(at(17.9, { f: 1 }), 18, 0.2, 'a step'); near(at(19, { f: 1 }), 0, 0.2, 'too high'); near(at(44, m => ({ f: 1, jump: m.pos[2] < -1 })) > 40 ? 1 : 0, 1, 0, 'a jump'); near(at(50, m => ({ f: 1, jump: m.pos[2] < -1 })) > 49 ? 1 : 0, 0, 0, 'too high to jump');
  const air = m => ({ f: 1, jump: m.pos[2] < -1, crouch: !m.ground }); near(at(60, air) > 59 ? 1 : 0, 1, 0, 'crouched in the air');
  const m = begin([FLOOR, box(-5, 40 * U, -9, 5, 3, -2)], [0, 0.1, 0]); run(m, 0.5, { crouch: true }); run(m, 2, { f: 1, crouch: true }); assert.ok(m.pos[2] < -2.5, 'in you crawl'); run(m, 0.5, {}); assert.ok(m.crouched, 'still down'); run(m, 4, { f: 1, crouch: true }); assert.ok(m.pos[2] < -9.4); run(m, 0.1, {}); assert.ok(!m.crouched, 'and up again outside');
});

test('real maps: surfing keeps your speed, over every joint', () => {
  const h = Math.tan(52 * Math.PI / 180) * 8, ridge = Array.from({ length: 12 }, (_, i) => hull([-i * 20, -i * 20 - 20].flatMap(z => [[0, 40, z], [8, 40 - h, z], [-8, 40 - h, z]])));
  for (const side of [1, -1]) { const m = real(ridge); m.put([side * 3.4, 40 - Math.tan(52 * Math.PI / 180) * 3 + 0.4, -2], [0, 0, -25]); let slow = 99; run(m, 6, o => ({ s: Math.abs(o.pos[0]) > 3 ? -side : 0 }), o => { slow = Math.min(slow, o.speed); }); assert.ok(m.pos[2] < -140, `got to ${m.pos[2]}`); assert.ok(slow > 23, `slowed to ${slow}`); }
});

test('two pieces of ramp that share an edge exactly don’t stop you', () => {
  // Three rings of points, two pieces between them. This once left you with none of your 25 m/s, against the hidden end of the second piece.
  const p = [[4.857841074826258,-110.39156971845661,-497.66866003968374], [-5.124666195547267,-123.19098604038739,-496.98583783596433], [14.840348345199782,-123.19098604038739,-498.3514822434031], [4.423290942894332,-110.5963625907116,-501.8956732328708], [-5.48934736389404,-123.39577891264238,-500.53321245774947], [14.335929249682705,-123.39577891264238,-503.2581340079921], [3.701292265990829,-110.8011554629666,-506.083177532939], [-6.095259781564738,-123.60057178489738,-504.04743060748694], [13.497844313546395,-123.60057178489738,-508.11892445839095]], blocks = [hull([0,1,2,3,4,5].map(i => p[i])), hull([3,4,5,6,7,8].map(i => p[i]))];
  for (const first of [blocks, [...blocks].reverse()]) { const m = new Mover(first, { air: 150 }); m.put([-0.5754346896127669, -116.53486650636803, -500.83445519737563], [-3.1293135447487725, -2.2737947679743455, -24.513461532895718]); m.tick({ s: 1, yaw: 0.21200112803471013 }); assert.ok(Math.hypot(...m.vel) > 24, `${Math.hypot(...m.vel)} m/s`); }
});
