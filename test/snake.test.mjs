// Snake, played by bots that only press keys and look at what a save shows them.
import test from 'node:test'; import assert from 'node:assert/strict';
import snake, { WIDE, TALL, pace } from '../web/games/snake.js';

const dice = seed => () => { seed = seed + 0x6d2b79f5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const say = (...a) => process.env.SHOW && console.log(...a), KEYS = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'], WAYS = [[1, 0], [0, 1], [-1, 0], [0, -1]], CELLS = WIDE * TALL;
const go = (at, w) => { const x = at % WIDE + WAYS[w][0], y = Math.floor(at / WIDE) + WAYS[w][1]; return x < 0 || y < 0 || x >= WIDE || y >= TALL ? -1 : y * WIDE + x; };
const make = (save, seed = 1) => snake.create({ save, rand: dice(seed), sound() {}, calm: false }), base = (more = {}) => ({ v: 1, body: [214, 213, 212, 211], tail: 210, turns: [], food: 0, bonus: null, grow: 0, eaten: 0, score: 10, t: 0, acc: 0, late: false, dying: 0, ...more });
const paper = () => new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, v) => { assert.ok(typeof v !== 'number' || Number.isFinite(v), String(k)); o[k] = v; return true; } });

/** Plays until it ends or `long` seconds pass. think(state) gives the way to go for the next square. */
function run(game, think, long) {
  let head = -1, time = 0; for (; time < long && !game.over; time += 1 / 60) { const s = game.save() ?? game.s; if (s.body[0] !== head && !s.dying) { head = s.body[0]; const w = think(s); if (w >= 0) { game.key(KEYS[w], true); game.key(KEYS[w], false); } } game.step(1 / 60); } return time;
}
/** The shortest way to the food, else wherever there is most room. */
function hungry(s) {
  const solid = new Set(s.body.slice(0, -1)), from = new Map([[s.body[0], -1]]), queue = [s.body[0]], goal = s.bonus && s.bonus.left > 3 ? s.bonus.at : s.food;
  for (const at of queue) { if (at === goal) break; for (let w = 0; w < 4; w++) { const to = go(at, w); if (to >= 0 && !solid.has(to) && !from.has(to)) { from.set(to, w); queue.push(to); } } }
  if (from.has(goal)) { let at = goal, w = 0; while (at !== s.body[0]) { w = from.get(at); at = go(at, (w + 2) % 4); } return w; }
  const room = w => { const start = go(s.body[0], w); if (start < 0 || solid.has(start)) return -1; const seen = new Set([start]); for (const at of seen) for (let q = 0; q < 4; q++) { const to = go(at, q); if (to >= 0 && !solid.has(to)) seen.add(to); } return seen.size; };
  return [0, 1, 2, 3].map(w => [room(w), w]).sort((a, b) => b[0] - a[0])[0][1];
}
/** Round and round a loop that visits every square, so it always fills the board in the end. */
function loop(s) {
  const at = s.body[0], x = at % WIDE, y = Math.floor(at / WIDE); if (y === 0) return x ? 2 : 1;
  if (x % 2 === 0) return y < TALL - 1 ? 1 : 0; return y > 1 || x === WIDE - 1 ? 3 : 0;
}

test('a bot that heads for the food scores well, and star food turns up', () => {
  for (const seed of [1, 2, 3, 4]) { const g = make(null, seed); let stars = 0, had = false; const time = run(g, s => { if (s.bonus && !had) stars++; had = !!s.bonus; return hungry(s); }, 900); say(seed, g.score, g.s.body.length, time.toFixed(0)); assert.ok(g.score > 400, `seed ${seed}: ${g.score}`); assert.ok(stars > 3); }
});
test('the board can be filled, and that is a win', () => { const g = make(null, 5), time = run(g, loop, 9000); say('filled in', time.toFixed(0), g.score); assert.ok(g.over && g.won, `${g.s.body.length} of ${CELLS}`); assert.equal(g.save(), null); });
test('it speeds up gently and then stops speeding up', () => { assert.ok(pace(0) > 0.15); for (let i = 1; i < 200; i++) assert.ok(pace(i) <= pace(i - 1) && pace(i) > pace(i - 1) * 0.97); assert.ok(pace(200) >= 0.07); });
test('two or three quick turns are all remembered', () => {
  const g = make(base()); for (const k of ['ArrowUp', 'ArrowLeft', 'KeyS']) g.key(k, true); const seen = []; for (let i = 0; i < 200 && seen.length < 3; i++) { g.step(1 / 60); const h = g.s.body[0]; if (h !== (seen.at(-1) ?? 214)) seen.push(h); }
  assert.deepEqual(seen, [214 - WIDE, 213 - WIDE, 213]); assert.equal(g.s.dying, 0);
});
test('turning straight back does nothing', () => { const g = make(base()); g.key('ArrowLeft', true); g.key('ArrowRight', true); assert.equal(g.s.turns.length, 0); });
test('a turn a moment too late still saves you, but no turn at all does not', () => {
  const edge = 8 * WIDE + WIDE - 1, body = [0, 1, 2, 3].map(n => edge - n), g = make(base({ body, tail: edge - 4 })); for (let t = 0; t < pace(0) + 0.05; t += 1 / 60) g.step(1 / 60);
  g.key('ArrowUp', true); g.step(1 / 60); assert.equal(g.s.body[0], edge - WIDE); assert.equal(g.s.dying, 0);
  const h = make(base({ body, tail: edge - 4 })); for (let i = 0; i < 120; i++) h.step(1 / 60); assert.ok(h.over && !h.won); assert.equal(h.save(), null); assert.equal(h.score, 10);
});
test('resumes the same game at any moment', () => {
  const g = make(null, 7); run(g, hungry, 40);
  for (let round = 0; round < 30; round++) {
    run(g, hungry, 1.37 + round * 0.01); if (round % 3 === 0) { const w = [...g.s.turns].at(-1) ?? g.way; g.key(KEYS[(w + 1) % 4], true); } if (g.over) break;
    const kept = JSON.parse(JSON.stringify(g.save())), a = make(kept, 99), b = make(kept, 99); g.rand = dice(99); assert.deepEqual(a.save(), kept); assert.equal(a.score, g.score);
    run(a, hungry, 5); run(g, hungry, 5); assert.deepEqual(a.save(), g.save()); assert.ok(b.s.body !== kept.body);
  }
  assert.ok(g.score > 200);
});
test('damaged saves start a new game instead of breaking', () => {
  const good = base(); assert.equal(make(good).score, 10);
  const bad = [undefined, 5, 'x', [], {}, { v: 2 }, ...Object.keys(good).flatMap(k => [null, 'no', -5, NaN, [null], {}].filter(v => !(k === 'bonus' && v === null)).map(v => ({ ...good, [k]: v }))), { ...good, body: [1, 1, 1] }, { ...good, body: [1, 5, 9] }, { ...good, food: 214 }, { ...good, turns: [2] }, { ...good, bonus: { at: 0, left: 3 } }];
  for (const s of bad) { const g = make(s); assert.equal(g.score, 0, JSON.stringify(s)); g.step(0.1); g.draw(paper()); }
});
test('draws at every stage, and with movement turned down', () => { for (const calm of [false, true, { matches: true }]) { const g = snake.create({ save: null, rand: dice(3), sound() {}, calm }); for (let i = 0; i < 40; i++) { run(g, hungry, 3); g.draw(paper()); } while (!g.over) { g.step(0.1); g.draw(paper()); } g.step(0.1); g.draw(paper()); } });
