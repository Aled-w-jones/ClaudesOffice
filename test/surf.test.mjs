// Plays the surf map with the keys and mouse a person has, to be sure it can be done: a tidy surfer, a sloppy one, and people falling off everywhere.
import test from 'node:test';
import assert from 'node:assert/strict';
import map from '../web/surf.js';
import { Mover, TICK, HALF, touches } from '../web/mover.js';

const { stages } = map, turn = a => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, m) => Math.max(-m, Math.min(m, v));
const gates = map.zones.filter(z => z.type === 'checkpoint' || z.type === 'finish'), falls = map.zones.filter(z => z.type === 'fall');
const random = seed => () => { seed = seed + 0x6d2b79f5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const fallen = pos => pos[1] < map.floor || falls.some(z => touches(pos, z));

// The line through a stage as short steps: { p, side } (side 0 between ramps).
const routes = stages.map(s => {
  const out = [], to = (p, side) => { const a = out.at(-1).p, d = Math.hypot(p[0] - a[0], p[2] - a[2]), n = Math.ceil(d); for (let i = 1; i <= n; i++) out.push({ p: a.map((v, k) => v + (p[k] - v) * i / n), side }); };
  out.push({ p: s.from.edge, side: 0 }); for (const r of s.ramps) { to(r.line[0], 0); for (const p of r.line.slice(1)) to(p, r.side); }
  const e = s.to, u = [-Math.sin(e.yaw), -Math.cos(e.yaw)]; to([e.edge[0] - u[0] * 8, e.y, e.edge[2] - u[1] * 8], 0); return out;
});

/**
 * Surfs from stage `first`. It only sends f, s and yaw. The mouse turns at most `rate` radians a second.
 * sloppy: { late: seconds behind what it sees, shake: radians the aim wanders (a typical amount, often twice that), off: metres off the good line }
 */
function surf({ first = 0, last = stages.length - 1, seed = 1, sloppy = null, rate = 5, lives = 0, watch } = {}) {
  const rnd = random(seed), m = new Mover(map.blocks, { air: map.air }), seen = []; let n = first, i = 0, yaw = stages[n].from.yaw, wander = 0, key = 0, off = 0, spot = null, top = 0, t = 0, began = 0; const times = [], died = [], hooks = [];
  m.put(first ? stages[n].from.back.pos : map.start.pos);
  for (; t < 400; t += TICK) {
    seen.push([...m.pos, ...m.vel, m.ground ? 1 : 0]); const see = seen[Math.max(0, seen.length - 1 - Math.round((sloppy?.late || 0) / TICK))], pos = see.slice(0, 3), way = routes[n]; if (seen.length > 200) seen.shift();
    let ask;
    if (m.ground) { // on foot: run at the middle of the edge
      const e = stages[n].from.edge, y = stages[n].from.yaw, back = 0.5 * Math.max(1, Math.hypot(e[0] - m.pos[0], e[2] - m.pos[2])), aim = [e[0] - m.pos[0] + Math.sin(y) * -back, e[2] - m.pos[2] - Math.cos(y) * back];
      yaw += clamp(turn(Math.atan2(-aim[0], -aim[1]) - yaw), rate * TICK); ask = { f: 1, s: 0, yaw }; i = 0;
    } else {
      let best = Infinity; for (let j = i; j < Math.min(way.length, i + 40); j++) { const p = way[j].p, d = Math.hypot(p[0] - pos[0], p[2] - pos[2]); if (d < best) { best = d; i = j; } }
      const quick = Math.hypot(see[3], see[5]), look = way[Math.min(way.length - 1, i + Math.round(Math.max(5, quick * 0.45)))], a = way[Math.max(0, i - 1)].p, b = way[Math.min(way.length - 1, i + 1)].p;
      let side = way[i].side; if (!side) { const next = way.slice(i, i + 5).find(w => w.side); if (next) side = next.side; }
      if (sloppy) { wander += -wander * 1.5 * TICK + (rnd() - 0.5) * sloppy.shake * 0.53; if (spot !== look.side && look.side) { spot = look.side; off = (rnd() * 2 - 1) * sloppy.off; } }
      const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, aim = [look.p[0] - (b[2] - a[2]) / l * off - pos[0], look.p[2] + (b[0] - a[0]) / l * off - pos[2]], want = Math.atan2(-aim[0], -aim[1]) + wander;
      yaw += clamp(turn(want - yaw), rate * TICK); const drift = turn(Math.atan2(-see[3], -see[5]) - want);
      key = side || (quick > 2 && Math.abs(drift) > 0.03 ? Math.sign(drift) : 0); ask = { f: 0, s: key, yaw };
    }
    const before = Math.hypot(...m.vel), wasAir = !m.ground, deep = m.pos[1]; m.tick(ask); top = Math.max(top, Math.hypot(...m.vel)); watch?.(m, n, i, t, ask);
    const now = Math.hypot(...m.vel); if (wasAir && !m.ground && way[i].side && now < before - 2) hooks.push({ n, i, t, before, now, pos: [...m.pos] });
    const g = gates.findIndex(z => touches(m.pos, z)); if (g > n) return { ok: false, why: 'skipped to ' + g, times, died, top, hooks };
    if (g === n && m.ground) { times.push(t - began); began = t; n++; i = 0; if (n > last) return { ok: true, t, times, died, top, hooks }; }
    if (fallen(m.pos)) { died.push({ n, i, of: way.length, pos: m.pos.map(v => +v.toFixed(1)) }); if (died.length > lives) return { ok: false, why: 'fell', times, died, top, hooks }; m.put(stages[n].from.back.pos); yaw = stages[n].from.yaw; i = 0; seen.length = 0; began = t; }
  }
  return { ok: false, why: 'too slow', times, died, top, hooks };
}
// ----- the tests

const steady = { late: 0.12, shake: 0.07, off: 1.5 }, sloppy = { late: 0.2, shake: 0.14, off: 2.5 };
const say = r => JSON.stringify({ why: r.why, times: r.times, died: r.died });

test('a tidy surfer gets from the start to the finish, through every checkpoint in order', t => {
  const r = surf(); assert.ok(r.ok, say(r)); assert.equal(r.times.length, stages.length); assert.equal(gates.at(-1).type, 'finish'); assert.equal(gates.length, stages.length); assert.ok(r.t > 60 && r.t < 120, `it took ${r.t}`);
  t.diagnostic(`finished in ${r.t.toFixed(1)} s, top speed ${r.top.toFixed(1)} m/s, stages ${r.times.map(v => v.toFixed(1)).join(' ')}`);
});

test('every stage can be done from a standstill at its checkpoint, even with shaky aim', t => {
  let all = 0; const tries = 10;
  stages.forEach((s, n) => {
    const best = surf({ first: n, last: n }); assert.ok(best.ok, `${s.name}: ${say(best)}`);
    const count = how => Array.from({ length: tries }, (_, k) => surf({ first: n, last: n, seed: k + 1, sloppy: how, rate: 4 }).ok).filter(Boolean).length, a = count(steady), b = count(sloppy); all += b;
    t.diagnostic(`${s.name}: steady ${a} of ${tries}, sloppy ${b} of ${tries}`); assert.ok(a >= 8, `${s.name}: a steady surfer managed ${a} of ${tries}`); assert.ok(b >= 4, `${s.name}: a sloppy surfer managed ${b} of ${tries}`);
  });
  assert.ok(all >= stages.length * tries * 0.55, `sloppy surfers managed ${all}`);
});

test('a sloppy surfer finishes the map in a few goes', () => { for (let seed = 1; seed <= 3; seed++) { const r = surf({ seed, sloppy, rate: 4, lives: 20 }); assert.ok(r.ok, say(r)); } });

test('no joint in a ramp catches you, on either face, at any height or speed', () => {
  for (const [n, s] of stages.entries()) for (const r of s.ramps) for (const face of [r.side, -r.side]) for (const low of [-3, 0, 3]) for (const quick of [12, 25, 45]) {
    // `low` is metres down the face from the middle. The other face is 10 m across, over the ridge.
    const line = r.line.map((p, i) => { const a = r.line[Math.max(0, i - 1)], b = r.line[Math.min(r.line.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[2] - a[2]), x = -(b[2] - a[2]) / l, z = (b[0] - a[0]) / l, over = (face === r.side ? 0 : r.side * 10) - face * low; return [p[0] + x * over, p[1] - low * 1.28, p[2] + z * over]; });
    const way = []; line.slice(1).forEach((p, i) => { const a = line[i], c = Math.ceil(Math.hypot(p[0] - a[0], p[2] - a[2])); for (let k = 0; k < c; k++) way.push(a.map((v, j) => v + (p[j] - v) * k / c)); });
    const u = way[2].map((v, i) => v - way[1][i]), l = Math.hypot(...u), m = new Mover(map.blocks, { air: map.air }); let i = 1, yaw = Math.atan2(-u[0], -u[2]); m.put([way[1][0], way[1][1] + 0.7, way[1][2]], u.map(v => v / l * quick));
    for (let k = 0; k < 3000 && i < way.length - 4; k++) {
      while (i < way.length - 1 && Math.hypot(way[i + 1][0] - m.pos[0], way[i + 1][2] - m.pos[2]) < Math.hypot(way[i][0] - m.pos[0], way[i][2] - m.pos[2])) i++;
      const aim = way[Math.min(way.length - 1, i + Math.round(Math.max(4, m.speed * 0.4)))], was = Math.hypot(...m.vel); yaw += clamp(turn(Math.atan2(m.pos[0] - aim[0], m.pos[2] - aim[2]) - yaw), 5 * TICK); m.tick({ s: face, yaw });
      const now = Math.hypot(...m.vel); assert.ok(k < 40 || was - now < 3, `${s.name}, ramp ${s.ramps.indexOf(r) + 1}, ${face === r.side ? 'near' : 'far'} face, ${low} down, from ${quick} m/s: ${was.toFixed(1)} to ${now.toFixed(1)} at ${m.pos.map(v => v.toFixed(2))}`);
      if (face !== r.side && m.pos[1] < way[i][1] - 6) break; assert.ok(m.pos[1] > way[i][1] - 7, `${s.name}: slid off ramp ${s.ramps.indexOf(r) + 1} (${face === r.side ? 'near' : 'far'}, ${low}, ${quick}) at ${i} of ${way.length}`);
    }
  }
});

test('wherever you come off you are caught, and nobody gets past a checkpoint', () => {
  const rnd = random(7); let caught = 0, reached = 0;
  for (let k = 0; k < 700; k++) {
    const n = k % stages.length, way = routes[n], w = way[Math.floor(rnd() * way.length)], next = way[Math.min(way.length - 1, way.indexOf(w) + 1)], m = new Mover(map.blocks, { air: map.air }), quick = rnd() * 50, a = Math.atan2(w.p[0] - next.p[0], w.p[2] - next.p[2]) + (rnd() - 0.5) * (k % 2 ? 1 : 6), s = Math.floor(rnd() * 3) - 1, spin = (rnd() - 0.5) * 2; let yaw = a, end = '';
    m.put([w.p[0], w.p[1] + 2 + rnd() * 4, w.p[2]], [-Math.sin(a) * quick, (rnd() - 0.4) * 12, -Math.cos(a) * quick]);
    for (let i = 0; i < 25 / TICK && !end; i++) { yaw += spin * TICK; m.tick(m.ground ? { f: 1, yaw } : { s, yaw }); const g = gates.findIndex(z => touches(m.pos, z)); if (g >= 0 && g !== n - 1) { assert.equal(g, n, `from ${stages[n].name} to gate ${g}`); end = 'reached'; } else if (fallen(m.pos)) end = 'caught'; else if (i > 10 / TICK && m.ground && Math.abs(m.pos[1] - stages[n].from.y) < 0.1) end = 'back where the stage began'; }
    assert.ok(end, `${stages[n].name}: still loose after 25 s at ${m.pos.map(v => v.toFixed(1))}`); if (end === 'caught') caught++; else if (end === 'reached') reached++;
  }
  assert.ok(caught > 100 && reached > 50, `${caught} caught, ${reached} reached`);
});

test('you come back standing on a floor, clear of every block, and no fall zone is in the way', () => {
  for (const { pos, yaw } of [map.start, ...map.zones.filter(z => z.type === 'start' || z.type === 'checkpoint').map(z => z.back)]) {
    const m = new Mover(map.blocks, { air: map.air }); assert.ok(!m.trace(pos, pos).stuck, `inside a block at ${pos}`); m.put(pos); for (let i = 0; i < 64; i++) m.tick({ yaw }); assert.ok(m.ground && Math.hypot(m.pos[0] - pos[0], m.pos[1] - pos[1], m.pos[2] - pos[2]) < 0.2, `not standing at ${pos}`); assert.ok(!fallen(m.pos));
  }
  assert.ok(map.zones.some(z => z.type === 'start' && touches(map.start.pos, z)));
  for (const [n, way] of routes.entries()) for (const w of way) for (const up of [-4, 0, 6]) if (w.side) assert.ok(!fallen([w.p[0], w.p[1] + up, w.p[2]]), `${stages[n].name}: a fall zone is over the ramp at ${w.p}`);
});
