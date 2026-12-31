// Pull the Plug: a bot that only presses keys climbs every floor. It looks about a second ahead by saving, trying things out on a copy and
// picking the best, so it leans on save and resume the whole way. The copies get different luck, so it can't see what will be thrown next.
import test from 'node:test';
import assert from 'node:assert/strict';
import climber, { build } from '../web/games/climber.js';

const luck = seed => () => (seed = (seed * 16807 + 11) % 2147483647) / 2147483647;
const at = (f, x) => f.y0 + (f.y1 - f.y0) * Math.min(1, Math.max(0, (x - f.x0) / (f.x1 - f.x0)));
const fake = () => new Proxy({}, { get: (o, k) => o[k] ?? (() => {}), set: (o, k, v) => { o[k] = v; return true; } });
const run = (game, seconds) => { for (let t = 0; t < seconds - 1e-9; t += 1 / 60) game.step(1 / 60); };
// A real game put on floor n, by way of a save
function onFloor(n, options = {}, change = () => {}) {
  const game = climber.create({ rand: luck(5) }); game.key('Space', true); game.key('Space', false); const save = game.save(), L = build(n);
  Object.assign(save, { level: n, bonus: L.bonus, soup: L.floors.map(f => f.soup ? 2 : 0), foes: L.foes.map(([f, a, b]) => ({ x: a + 5, dir: 1, f, a, b, hop: 0 })) });
  Object.assign(save.hero, { x: L.start[0], y: at(L.floors[L.start[1]], L.start[0]), on: L.start[1], buffer: 0 }); change(save, L);
  const it = climber.create({ rand: luck(9), ...options, save }); assert.equal(it.save()?.level, n, 'the made-up save was not taken'); return it;
}

// How far there is still to go, by floors, ladders, drops and lifts
function mapOf(L, left) {
  const spots = [], links = [], add = (f, x) => spots.push({ f, x, far: Infinity }) - 1;
  for (const l of L.ladders) if (!l.broken) links.push([add(l.a, l.x), add(l.b, l.x), (l.foot - l.top) * 1.4, true]);
  L.floors.forEach((f, i) => { if (f.lift) return; for (const x of [f.x0 - 8, f.x1 + 8]) { let to = -1; L.floors.forEach((g, j) => { if (!g.lift && x >= g.x0 && x <= g.x1 && at(g, x) > at(f, x) + 5 && (to < 0 || at(g, x) < at(L.floors[to], x))) to = j; }); if (to >= 0) links.push([add(i, x), add(to, x), 60, false]); } });
  if (L.lifts) for (const [a, b] of [[[0, 112], [3, 202]], [[3, 318], [6, 412]], [[3, 318], [5, 412]], [[3, 318], [4, 412]]]) links.push([add(...a), add(...b), 150, false]);
  for (const p of left) spots[add(p.f, p.x)].far = 0;
  for (let more = true; more;) {
    more = false; const better = (s, d) => { if (d < s.far - 0.01) { s.far = d; more = true; } };
    for (const [a, b, d, both] of links) { better(spots[a], spots[b].far + d); if (both) better(spots[b], spots[a].far + d); }
    for (const a of spots) for (const b of spots) if (a.f === b.f) better(a, b.far + Math.abs(a.x - b.x));
  }
  return (f, x) => Math.min(...spots.filter(s => s.f === f).map(s => s.far + Math.abs(s.x - x)), 5000);
}
const maps = new Map();
function togo(s, was) {
  const L = build(s.level), key = `${s.level % 4}:${s.plugs}`; if (!maps.has(key)) maps.set(key, mapOf(L, L.plugs.filter((_, i) => !s.plugs.includes(i)))); const far = maps.get(key), h = s.hero, extra = 2000 * (L.plugs.length - s.plugs.length);
  if (h.ladder >= 0) { const l = L.ladders[h.ladder]; return extra + Math.min(far(l.b, l.x) + (h.y - l.top) * 1.4, far(l.a, l.x) + (l.foot - h.y) * 1.4); }
  const f = h.on >= 0 ? L.floors[h.on] : null;
  if (f?.lift) return extra + (f.lift.speed < 0 ? (h.y > 238 ? far(3, 202) + 20 + (h.y - 240) * 0.3 : 4000) : h.y < 290 ? far(6, 412) + 30 : h.y < 360 ? far(5, 412) + 30 : h.y < 430 ? far(4, 412) + 30 : 4000);
  if (f) return extra + far(h.on, h.x);
  let under = -1; L.floors.forEach((g, j) => { if (!g.lift && h.x >= g.x0 && h.x <= g.x1 && at(g, h.x) >= h.y - 4 && (under < 0 || at(g, h.x) < at(L.floors[under], h.x))) under = j; });
  return under < 0 ? (h.y > 425 ? 6000 : was + 60) : extra + far(under, h.x) + 15; // in the air: whatever is below, or a guess
}

const MOVES = [['ArrowRight'], ['ArrowLeft'], ['ArrowRight', 'Space'], ['ArrowLeft', 'Space'], ['ArrowUp'], ['ArrowDown'], [], ['Space']];
const press = (game, keys, time) => { for (const k of keys) game.key(k, true); run(game, time); for (const k of keys) game.key(k, false); };
function choose(save, seed, { ahead = 6, wide = 6, beat = 0.2 } = {}) {
  let line = [{ save, first: null, far: togo(save, 0), cost: 0 }];
  for (let depth = 0; depth < ahead; depth++) {
    const next = [];
    for (const l of line) for (const m of MOVES) {
      const game = climber.create({ save: l.save, rand: luck(seed + depth * 31) }); press(game, m, beat); const s = game.save();
      if (!s || s.mode === 'dying' || s.lives < save.lives) continue;
      if (s.level > save.level || s.mode === 'clear') return l.first || m;
      const far = togo(s, l.far); next.push({ save: s, first: l.first || m, far, cost: far + l.cost * 0.02 + (m.includes('Space') ? 3 : 0), id: `${Math.round(s.hero.x / 9)},${Math.round(s.hero.y / 9)},${s.hero.on < 0}` });
    }
    if (!next.length) return line[0].first || []; next.sort((a, b) => a.cost - b.cost); const seen = new Set(); line = next.filter(n => !seen.has(n.id) && seen.add(n.id)).slice(0, wide);
  }
  return line[0].first;
}
export function climb(game, { seconds = 170, lives = 1, seed = 1, watch } = {}) { // plays until the floor is done, or it has lost `lives`
  const start = game.save(); let t = 0;
  for (; t < seconds; t += 0.2) {
    const s = game.save(); watch?.(s, game); if (!s || start.lives - s.lives >= lives) return { won: false, t, s };
    if (s.level > start.level || s.mode === 'clear') return { won: true, t, s };
    press(game, s.mode === 'play' ? choose(s, seed + Math.round(t * 5) * 7) : [], 0.2);
  }
  return { won: false, t, s: game.save() };
}

for (let n = 0; n < climber.floors; n++) test(`floor ${n + 1} can be climbed from the start to the plug`, () => {
  const game = onFloor(n), end = climb(game, { lives: 3 });
  assert.ok(end.won, `stuck after ${end.t.toFixed(0)} s at ${Math.round(end.s?.hero.x)}, ${Math.round(end.s?.hero.y)} with ${end.s?.lives} lives`);
  run(game, 4); const s = game.save(); assert.equal(s.level, n + 1); assert.equal(s.mode === 'ready' || s.mode === 'play', true); assert.ok(game.score > 1500); assert.deepEqual(s.plugs, []);
});

test('it still can be climbed when the floors come round again, and it is quicker by then', () => {
  for (const n of [4, 10, 15]) { const end = climb(onFloor(n), { lives: 3, seed: 40 }); assert.ok(end.won, `floor ${n + 1} at ${Math.round(end.s?.hero.x)}, ${Math.round(end.s?.hero.y)}`); }
  const rolled = n => { const game = onFloor(n); run(game, 4.5); return 640 - game.save().drums[0].x; }; assert.ok(rolled(8) > rolled(0) + 20);
});

test('a game stopped half way up carries on as the same game', () => {
  for (let n = 0; n < climber.floors; n++) {
    const first = onFloor(n); climb(first, { seconds: 7 }); const save = JSON.parse(JSON.stringify(first.save())); assert.equal(save.mode, 'play'); assert.ok(save.drums.length > 0);
    const again = climber.create({ save, rand: luck(3) }), same = climber.create({ save, rand: luck(3) }); assert.deepEqual(again.save(), save); assert.equal(again.score, save.score);
    for (const game of [again, same]) for (const keys of [['ArrowLeft'], ['Space', 'KeyD'], ['KeyW'], []]) press(game, keys, 0.4);
    assert.deepEqual(again.save(), same.save()); assert.notDeepEqual(again.save(), save);
    const long = onFloor(n); run(long, 60); const old = long.save(); if (old) assert.deepEqual(climber.create({ save: old }).save(), old, 'a save from later on was refused');
  }
});

test('a damaged save starts afresh, and a new game has nothing to save', () => {
  assert.equal(climber.create().save(), null); const good = onFloor(2).save();
  const broken = [null, 7, 'x', [], {}, { v: 2 }, { ...good, v: 2 }, { ...good, level: -1 }, { ...good, level: 1.5 }, { ...good, lives: 0 }, { ...good, hero: null }, { ...good, hero: { ...good.hero, x: NaN } }, { ...good, hero: { ...good.hero, on: 99 } }, { ...good, drums: 'no' }, { ...good, drums: [{ kind: 'x' }] },
    { ...good, mode: 'constructor' }, { ...good, foes: [{ f: -1 }] }, { ...good, plugs: [44] }, { ...good, soup: [] }, { ...good, score: '9' }];
  for (const save of broken) { const game = climber.create({ save }); game.key('Space', true); run(game, 2); game.draw(fake()); const s = game.save(); assert.equal(s.level, 0); assert.equal(s.lives, 3); assert.equal(game.score, 0); }
});

test('jumping is forgiving: just after an edge, just before landing, and a tap is a smaller hop', () => {
  const calmFloor = (x, on, more = {}) => onFloor(0, {}, (s, L) => { s.mode = 'play'; s.modeT = 0; s.spit = 20; Object.assign(s.hero, { x, on, y: at(L.floors[on], x), ...more }); });
  const late = calmFloor(570, 1, { vx: 128 }); late.key('ArrowRight', true); while (late.save().hero.on >= 0) late.step(1 / 120); run(late, 0.05); late.key('Space', true); late.step(1 / 60); assert.ok(late.save().hero.vy < -200, 'too late after the edge');
  const early = calmFloor(300, 0); early.key('Space', true); run(early, 0.1); early.key('Space', false); while (early.save().hero.vy <= 0 || early.save().hero.y < 440) early.step(1 / 120); early.key('Space', true); run(early, 0.12); assert.ok(early.save().hero.vy < -100, 'the early press was lost');
  const height = hold => { const game = calmFloor(300, 0), from = game.save().hero.y; let top = from; game.key('Space', true); for (let t = 0; t < 1; t += 1 / 120) { if (t > hold) game.key('Space', false); game.step(1 / 120); top = Math.min(top, game.save().hero.y); } return from - top; };
  assert.ok(height(0.02) > 22 && height(0.02) < height(1) - 8, `${height(0.02)} ${height(1)}`); assert.ok(height(1) > 38 && height(1) < 60);
  const run1 = calmFloor(500, 0); run1.key('ArrowRight', true); run1.key('ArrowUp', true); run(run1, 0.6); assert.equal(run1.save().hero.ladder >= 0 || run1.save().hero.on === 1, true, 'ran past the ladder'); // both held: she takes it
  run1.release(); const still = run1.save().hero.y; run(run1, 0.5); assert.ok(Math.abs(run1.save().hero.y - still) < 1);
});

test('jumping a drum scores, stamping one scores more, and being hit costs a life', () => {
  const set = (gap, hero = {}) => onFloor(0, {}, (s, L) => { s.mode = 'play'; s.spit = 20; const y = x => at(L.floors[2], x); Object.assign(s.hero, { x: 300, on: 2, y: y(300), ...hero }); s.drums = [{ kind: 'cyan', x: 300 + gap, y: y(300 + gap), vy: 0, dir: -1, on: 2, ladder: -1, hop: 0, turn: 0 }]; });
  const over = set(40); over.key('Space', true); run(over, 1); assert.equal(over.score, 100); assert.equal(over.save().lives, 3);
  const stamp = set(60, { armed: 5 }); run(stamp, 1); assert.ok(stamp.score >= 300); assert.equal(stamp.save().drums.length, 0); assert.equal(stamp.save().lives, 3);
  const hit = set(40); run(hit, 0.6); assert.equal(hit.save().lives, 2); assert.equal(hit.save().mode, 'dying'); assert.deepEqual(climber.create({ save: hit.save() }).save(), hit.save()); run(hit, 2.5); assert.equal(hit.save().mode === 'ready' || hit.save().mode === 'play', true);
  const last = set(40); const save = last.save(); save.lives = 1; const end = climber.create({ save }); run(end, 3); assert.equal(end.over, true); assert.equal(end.save(), null); end.step(1); end.draw(fake());
});

test('every floor and every moment can be drawn, and nothing on it is hidden under the top bar', () => {
  for (let n = 0; n < 8; n++) for (const mode of ['ready', 'play', 'dying', 'clear']) for (const calm of [true, false]) { const game = onFloor(n, { calm }, s => { s.mode = mode; s.modeT = 1; s.hero.armed = 4; }); game.step(0.05); const c = fake(); game.draw(c); assert.equal(c.globalAlpha, 1); }
  for (let n = 0; n < 4; n++) { const L = build(n); for (const l of L.ladders) assert.ok(l.foot - l.top > 40, `floor ${n + 1} ladder at ${l.x}`); for (const f of L.floors) if (!f.lift) assert.ok(Math.min(f.y0, f.y1) > 80); }
});
