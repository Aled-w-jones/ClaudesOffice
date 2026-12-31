// Plays the bunnyhop map with bots that only press keys and turn the mouse, the way a person could. Run it with SHOW=1 to see their times.
import test from 'node:test'; import assert from 'node:assert/strict';
import { Mover, TICK, HALF, TALL, touches } from '../web/mover.js';
import map, { pads, stages, spot } from '../web/bhop.js';

const RAD = Math.PI / 180, say = (...a) => process.env.SHOW && console.log(...a), wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, m) => Math.max(-m, Math.min(m, v));
const gates = pads.map((p, i) => (p.first ? i : -1)).filter(i => i >= 0), checks = map.zones.filter(z => z.type === 'checkpoint'), finish = map.zones.find(z => z.type === 'finish'), falls = map.zones.filter(z => z.type === 'fall'), starts = [map.start, ...checks.map(z => z.back)];
const dice = seed => { let a = seed; const next = () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; return () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next()); }; // bell-shaped, the same every run

// Where a pad starts along the course, and where a point is on it.
const length = []; pads.forEach((p, i) => length.push(i ? length[i - 1] + Math.hypot(p.x - pads[i - 1].x, p.z - pads[i - 1].z) : 0));
const facts = pads.map(p => { const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw), more = HALF * (Math.abs(sin) + Math.abs(cos)); return { ...p, sin, cos, a: p.long / 2 + more, b: p.wide / 2 + more }; });
const along = (p, x, z) => -(x - p.x) * p.sin - (z - p.z) * p.cos, inset = (p, x, z) => Math.min(p.a - Math.abs(along(p, x, z)), p.b - Math.abs((x - p.x) * p.cos - (z - p.z) * p.sin)); // how far inside its edge you stand

/**
 * How each bot plays. rate: how fast it turns the mouse (radians a second), sweeps: how far it swings the mouse in one hop, strafes: how many times it changes key in one hop,
 * late / wobble: how badly it times keys (ticks) and turns the mouse (share of the rate), margin: how far from an edge it tries to land, ahead: how many hops it thinks ahead.
 */
const GOOD = { rate: 300 * RAD, sweeps: [0, 60, 120, 200], strafes: 4, late: 0, wobble: 0, margin: 0.8, ahead: 4 };
const LEARNER = { rate: 170 * RAD, sweeps: [0, 40, 75], strafes: 2, late: 4, wobble: 0.15, margin: 1.3, ahead: 3 };
const CLUMSY = { rate: 140 * RAD, sweeps: [0, 30, 55], strafes: 2, late: 6, wobble: 0.25, margin: 1.3, ahead: 1 };
const RUNNER = { rate: 170 * RAD, sweeps: [], strafes: 2, late: 0, wobble: 0, margin: 0.4, ahead: 3 };

/** The keys for one hop: strafes that swing left and right in turn. Returns [ticks, side (-1 is A), turn a tick][]. */
function swings({ first, net, sweep, strafes, rate }) {
  if (!sweep) return []; const left = (sweep + net) / strafes, right = (sweep - net) / strafes;
  return Array.from({ length: strafes }, (_, i) => (i % 2 ? -first : first)).map(d => { const by = d > 0 ? left : right, ticks = Math.max(0, Math.round(by / rate / TICK)); return [ticks, -d, ticks ? d * by / ticks : 0]; });
}
const steer = (yaw, to, rate) => yaw + clamp(wrap(to - yaw), rate * TICK);

/** What the bot expects a plan to do: the same rules as mover.js, without anything to bump into. Null if it ends in thin air. */
function imagine(from, plan, bot) {
  let { x, y, z, vx, vz, yaw, on } = from; const run = 6.25, pad = facts[on], push = (wx, wz, most, grip) => { const room = most - vx * wx - vz * wz; if (room > 0) { const a = Math.min(grip * run * TICK, room); vx += wx * a; vz += wz * a; } };
  for (let i = 0; i < plan.walk; i++) { yaw = steer(yaw, plan.bearing, bot.rate); const sp = Math.hypot(vx, vz), k = sp ? Math.max(0, sp - Math.max(sp, 1.875) * 4 * TICK) / sp : 0; vx *= k; vz *= k; push(-Math.sin(yaw), -Math.cos(yaw), run, 5); x += vx * TICK; z += vz * TICK; }
  if (plan.walk && inset(pad, x, z) < 0.05) return null;
  let vy = 7.54975 - 20 * TICK / 2, part = 0, done = 0; const near = facts.slice(on, on + 4);
  for (let t = 1; t < 260; t++) {
    while (part < plan.keys.length && done >= plan.keys[part][0]) { part++; done = 0; }
    if (part < plan.keys.length) { const [, s, turn] = plan.keys[part]; yaw += turn; push(Math.cos(yaw) * s, -Math.sin(yaw) * s, 0.75, bot.air ?? 1000); done++; } else yaw = steer(yaw, Math.atan2(-vx, -vz), bot.rate);
    x += vx * TICK; z += vz * TICK; const was = y; y += vy * TICK; vy -= 20 * TICK; if (y < pad.y - 8) return null;
    for (let i = 0; i < near.length; i++) { const q = near[i]; if (y > q.y || y < q.y - 2.8) continue; const m = inset(q, x, z); if (m < 0) continue; if (was < q.y - 1e-6) return null; return { x, y: q.y, z, vx, vz, yaw, on: on + i, edge: m, time: from.time + (plan.walk + t) * TICK, risk: from.risk + Math.max(0, bot.margin - m) ** 2 * 30, plan: from.plan ?? plan }; }
  }
  return null;
}

/** Looks three hops ahead, as someone who knows the map does, and picks how long to run before the next jump and how to strafe. */
function choose(here, bot) {
  let beam = [{ ...here, time: 0, risk: 0, plan: null }], best = null; const worth = n => length[n.on] + along(facts[n.on], n.x, n.z) + 1.2 * Math.hypot(n.vx, n.vz) - n.time * 9 - n.risk;
  for (let deep = 0; deep < bot.ahead && beam.length; deep++) {
    const next = [];
    for (const n of beam) {
      const speed = Math.hypot(n.vx, n.vz), pad = facts[n.on], room = pad.a - along(pad, n.x, n.z), walks = speed < 5.5 ? [70, 100, 130, 160, 200, 240] : deep ? [0] : [0, 8, 16, 28, 45, 70]; // it lets go of Space for a moment to change where it takes off
      const q = pads[Math.min(n.on + (room < 5 ? 1 : 0), pads.length - 1)], q2 = room < 5 ? q : pads[Math.min(n.on + 1, pads.length - 1)], bearing = Math.atan2(-(q2.x - n.x), -(q2.z - n.z)), head = speed > 1 ? Math.atan2(-n.vx, -n.vz) : bearing;
      for (const walk of walks) {
        if (!bot.sweeps.length) { const m = imagine(n, { walk, bearing, keys: [] }, bot); if (m) next.push(m); continue; }
        const off = walk > 40 ? 0 : wrap(bearing - head);
        for (const more of [-35, -18, 0, 18, 35]) { const net = clamp(off + more * RAD, 0.7 * bot.rate); for (const sweep of new Set(bot.sweeps.map(s => Math.max(Math.abs(net), s * RAD)))) for (const first of [1, -1]) { const m = imagine(n, { walk, bearing, keys: swings({ first, net, sweep, strafes: bot.strafes, rate: bot.rate }) }, bot); if (m) next.push(m); } }
      }
    }
    for (const m of next) m.worth = worth(m); next.sort((a, b) => b.worth - a.worth); beam = next.slice(0, 16); if (beam.length) best = beam[0].plan;
  }
  return best;
}

/** Plays from one spawn until the bot reaches gate `to`, going back to its last checkpoint whenever it falls, as web/play.js does. */
function play(bot, { from = 0, to = stages.length, seed = 1, limit = 200, tries = 50, away = 0 } = {}) {
  const me = new Mover(map.blocks, { air: map.air }), roll = dice(seed), log = { gates: [], falls: 0, top: 0, time: 0, turn: 0 }; let back = starts[from], yaw, plan, t, keys, part, done, off, on; const spawn = () => { me.put(back.pos); if (away) me.pos[2] -= Math.cos(back.yaw) * away; yaw = back.yaw; plan = null; }; spawn();
  for (let tick = 0; tick * TICK < limit; tick++) {
    const ask = { f: 0, s: 0, yaw, jump: false }, before = yaw;
    if (me.ground && !plan) {
      on = map.blocks.indexOf(me.ground); plan = choose({ x: me.pos[0], y: me.pos[1], z: me.pos[2], vx: me.vel[0], vz: me.vel[2], yaw, on }, bot) ?? { walk: 0, bearing: yaw, keys: [] };
      t = 0; part = 0; done = 0; off = 1 + clamp(roll(), 2) * bot.wobble; keys = plan.keys.map(([n, s, turn]) => [n ? Math.max(1, Math.round(n + clamp(roll(), 2) * bot.late)) : 0, s, turn]); if (plan.walk) plan.walk = Math.max(1, Math.round(plan.walk + clamp(roll(), 2) * bot.late));
    }
    if (plan && t < plan.walk) { ask.f = 1; yaw = steer(yaw, plan.bearing, bot.rate); } else if (plan) {
      ask.jump = true; while (part < keys.length && done >= keys[part][0]) { part++; done = 0; }
      if (part < keys.length) { ask.s = keys[part][1]; yaw += clamp(keys[part][2] * off, bot.rate * TICK); done++; } else { if (!bot.sweeps.length) ask.f = 1; yaw = steer(yaw, Math.atan2(-me.vel[0], -me.vel[2]), bot.rate); }
    }
    ask.yaw = yaw; log.turn = Math.max(log.turn, Math.abs(yaw - before) / TICK); me.tick(ask); t++; if (plan && t > plan.walk + 1 && me.ground) plan = null; if (!me.ground && plan && t <= plan.walk) plan.walk = 0; // walked off an edge
    log.top = Math.max(log.top, me.speed); log.time = (tick + 1) * TICK;
    const gate = [...checks, finish].findIndex(z => touches(me.pos, z)) + 1; if (gate && gate !== log.gates.at(-1) && gate !== from) { log.gates.push(gate); if (gate < starts.length) back = starts[gate]; } if (gate >= to) return { ...log, done: true };
    if (me.pos[1] < map.floor || falls.some(z => touches(me.pos, z))) { log.falls++; (log.where ??= []).push(on); if (log.falls >= tries) return { ...log, done: false }; spawn(); }
  }
  return { ...log, done: false };
}

const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]), grid = (p, n = 3, out = 0) => Array.from({ length: n * n }, (_, i) => spot(p, ((i % n) / (n - 1) * 2 - 1) * (p.long / 2 + out), (Math.floor(i / n) / (n - 1) * 2 - 1) * (p.wide / 2 + out)));
const show = r => `${r.time.toFixed(1)}s, ${r.falls} falls${r.where ? ` (pads ${r.where})` : ''}, top speed ${r.top.toFixed(1)} m/s`, order = stages.map((_, i) => i + 1);

test('the map is put together properly', () => {
  assert.equal(map.id, 'bhop'); assert.equal(checks.length, stages.length - 1); assert.equal(starts.length, stages.length);
  for (const [i, s] of starts.entries()) {
    const me = new Mover(map.blocks, { air: map.air }); me.put(s.pos); assert.ok(!me.trace(s.pos, s.pos).stuck, `spawn ${i} is in a block`); for (let t = 0; t < 40; t++) me.tick({ yaw: s.yaw });
    assert.equal(map.blocks.indexOf(me.ground), gates[i], `spawn ${i} is not on its own pad`); assert.ok(me.pos[1] > pads[gates[i]].y - 0.01);
    const next = pads[gates[i] + 1], to = Math.atan2(-(next.x - s.pos[0]), -(next.z - s.pos[2])); assert.ok(Math.abs(wrap(to - s.yaw)) < 0.5, `spawn ${i} looks the wrong way`); assert.ok(pads[gates[i]].long >= 12, `stage ${i + 1} has too little run-up`);
  }
  assert.ok(touches(map.start.pos, map.zones.find(z => z.type === 'start')));
  for (const [i, p] of pads.entries()) { for (const q of grid(p, 5, HALF - 0.01)) assert.ok(!falls.some(z => touches(q, z)), `you can't stand on pad ${i} without falling`); for (const [j, o] of pads.entries()) if (j > i) for (const q of grid(p, 5)) assert.ok(Math.abs(o.y - p.y) > TALL + 1 || inset(facts[j], q[0], q[2]) < 0, `pads ${i} and ${j} are in each other's way`); }
});

test('wherever you fall, you are sent back', () => {
  let longest = 0;
  for (const p of pads) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1]]) for (const speed of [0, 6, 15]) {
    const me = new Mover(map.blocks, { air: map.air }), at = spot(p, a * (p.long / 2 + 0.6), b * (p.wide / 2 + 0.6), 0.5), way = [p.x, 0, p.z]; const l = flat(at, way) || 1; me.put(at, [(at[0] - way[0]) / l * speed, 0, (at[2] - way[2]) / l * speed]);
    let t = 0; while (!me.ground && me.pos[1] > map.floor && !falls.some(z => touches(me.pos, z)) && t < 128 * 6) { me.tick({}); t++; } if (!me.ground) longest = Math.max(longest, t * TICK); assert.ok(t < 128 * 6);
  }
  say(`longest fall ${longest.toFixed(2)}s`); assert.ok(longest < 3);
});

test('no checkpoint can be jumped past', () => {
  const zones = [...checks, finish], reach = 27; let least = Infinity; // further than a fast player flies in one hop, even off the big drops
  for (const p of pads) for (const q of pads) {
    const passed = zones.slice(p.stage, q.stage).filter((_, k) => !(q.first && p.stage + k + 1 === q.stage)); if (!passed.length) continue; // a pad's own checkpoint is on it
    for (const a of grid(p)) for (const b of grid(q)) { const d = flat(a, b); if (d - 2 * HALF > reach) continue; const missed = passed.filter(z => !Array.from({ length: 101 }, (_, i) => a.map((v, k) => v + (b[k] - v) * i / 100)).some(c => touches(c, { min: z.min, max: z.max }))); if (missed.length) least = Math.min(least, d); }
  }
  say(`shortest way round a checkpoint: ${least === Infinity ? `over ${reach}` : least.toFixed(1)} m`); assert.equal(least, Infinity);
  for (const [i, z] of zones.entries()) { const p = pads[gates[i + 1]]; for (const right of [-1, -0.5, 0, 0.5, 1]) for (const up of [0, 3, 6]) assert.ok(touches(spot(p, 3 - p.long / 2, right * (p.wide / 2 + 3), up), z)); }
});

test('a good player gets from the start to the finish', () => {
  const r = play(GOOD); say('good player', show(r)); assert.ok(r.done); assert.deepEqual(r.gates, order); assert.equal(r.falls, 0); assert.ok(r.time < 45); assert.ok(r.turn <= GOOD.rate + 1e-6);
});

test('every stage can be done from a standstill, wherever you set off from', () => {
  for (const i of order) { const runs = [0, 0.6, 1.2].map(away => play(GOOD, { from: i - 1, to: i, tries: 1, away })); say(`stage ${i} good`, runs.map(r => r.time.toFixed(1)).join(' ')); assert.ok(runs.every(r => r.done), `stage ${i}`); }
});

test('someone learning can do it too, and no gap is down to luck', () => {
  const tried = pads.map(() => 0), fell = pads.map(() => 0);
  for (const i of order) { const runs = Array.from({ length: 10 }, (_, k) => play(LEARNER, { from: i - 1, to: i, seed: k + 1, tries: 1, limit: 60 })), ok = runs.filter(r => r.done).length, rough = Array.from({ length: 16 }, (_, k) => play(CLUMSY, { from: i - 1, to: i, seed: k + 1, tries: 1, limit: 60 })), fine = rough.filter(r => r.done).length;
    for (const r of rough) { for (let p = gates[i - 1]; p <= (r.where?.[0] ?? gates[i] - 1); p++) tried[p]++; if (r.where) fell[r.where[0]]++; }
    say(`stage ${i} first try: learner ${ok}/10, clumsy ${fine}/16`); assert.ok(ok >= (i < 5 ? 8 : 6), `stage ${i} is too hard for a learner: ${ok}/10`); assert.ok(fine >= 8, `stage ${i} is too hard for a clumsy player: ${fine}/16`); }
  const odds = pads.map((_, i) => (tried[i] ? fell[i] / tried[i] : 0)), worst = odds.indexOf(Math.max(...odds)); say(`hardest gap: after pad ${worst} (stage ${pads[worst].stage + 1}), a clumsy player falls ${(odds[worst] * 100).toFixed(0)}% of the time`); assert.ok(odds[worst] < 0.5);
  for (const [name, bot] of [['learner', LEARNER], ['clumsy', CLUMSY]]) for (const seed of [1, 2]) { const r = play(bot, { seed, limit: 400 }); say(`${name} whole course`, show(r)); assert.ok(r.done); assert.deepEqual(r.gates, order); assert.ok(r.time < 240); }
});

test('the first stage needs no strafing, and the fast parts need speed', () => {
  const first = play(RUNNER, { to: 1, tries: 1, limit: 40 }); say('stage 1 with W and Space only', show(first)); assert.ok(first.done); assert.ok(first.top < 6.3);
  const lazy = Array.from({ length: 20 }, (_, k) => { const me = new Mover(map.blocks, { air: map.air }); me.put(map.start.pos); for (let t = 0; t < 3000; t++) { me.tick({ f: 1, yaw: 0, jump: me.pos[2] < -8 - k * 0.24 || !me.ground }); if (touches(me.pos, checks[0])) return true; if (me.pos[1] < -3) return false; } return false; }).filter(Boolean).length; say(`stage 1 holding Space throughout: ${lazy} of 20 places to start hopping work`); assert.ok(lazy >= 10);
  for (const i of [2, 7]) assert.ok(!play(RUNNER, { from: i - 1, to: i, tries: 3, limit: 60 }).done, `stage ${i} should need speed`);
});
