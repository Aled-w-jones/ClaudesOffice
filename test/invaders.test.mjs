// Invaders, played by bots that only press keys and look at what a save shows them.
import test from 'node:test'; import assert from 'node:assert/strict';
import invaders, { COLS, ROWS, SHIP_Y, beat } from '../web/games/invaders.js';

const dice = seed => () => { seed = seed + 0x6d2b79f5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const say = (...a) => process.env.SHOW && console.log(...a), make = (save, seed = 1, sound = () => {}) => invaders.create({ save, rand: dice(seed), sound, calm: false });
const paper = () => new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, v) => { assert.ok(typeof v !== 'number' || Number.isFinite(v), String(k)); o[k] = v; return true; } });
const look = g => JSON.parse(JSON.stringify(g.s)), left = s => s.rows.flat().reduce((a, b) => a + b, 0);

/** Dodges what is about to land on it, otherwise gets under an alien and holds fire down. `slow` is how many times a second it looks up. */
class Bot {
  constructor(slow = 60) { this.wait = 0; this.slow = slow; this.go = 0; }
  press(g, way) { if (way === this.go) return; if (this.go) g.key(this.go > 0 ? 'ArrowRight' : 'KeyA', false); if (way) g.key(way > 0 ? 'ArrowRight' : 'KeyA', true); this.go = way; }
  play(g, dt) {
    if ((this.wait -= dt) > 0) return; this.wait = 1 / this.slow; const s = look(g); g.key('Space', true);
    const danger = s.bolts.filter(b => b.y > SHIP_Y - 150 && Math.abs(b.x - s.ship) < 28).sort((a, b) => b.y - a.y)[0];
    if (danger) return this.press(g, s.ship < 60 ? 1 : s.ship > 580 ? -1 : danger.x > s.ship ? -1 : 1);
    let best = null; for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (s.rows[r][c]) { const y = s.y + r * 33, fly = (SHIP_Y - y) / 540, speed = 8 / beat(left(s), 50, s.wave), x = s.x + c * 46 + 15 + s.dir * speed * fly, d = Math.abs(x - s.ship) - r * 6; if (!best || d < best.d) best = { d, x }; }
    this.press(g, !best || Math.abs(best.x - s.ship) < 7 ? 0 : Math.sign(best.x - s.ship));
  }
}
const run = (g, bot, long) => { let t = 0; for (; t < long && !g.over; t += 1 / 60) { bot?.play(g, 1 / 60); g.step(1 / 60); } return t; };
const quiet = (more = {}) => { const g = make(null); g.step(0.1); for (let i = 0; i < 20; i++) g.step(0.1); return { ...look(g), bolts: [], bolt: 5, visit: 60, ...more }; };

test('a good player gets through several waves', () => { const waves = [1, 2, 3].map(seed => { const g = make(null, seed), t = run(g, new Bot(), 240); say('good', seed, 'wave', g.s.wave, 'score', g.score, 'lives', g.s.lives, t.toFixed(0)); return g.s.wave; }); assert.ok(waves.every(w => w >= 3), String(waves)); });
test('someone slow still clears the first wave most times', () => { const waves = [1, 2, 3, 4, 5, 6].map(seed => { const g = make(null, seed), t = run(g, new Bot(4), 420); say('slow', seed, 'wave', g.s.wave, 'score', g.score, t.toFixed(0)); return g.s.wave; }); assert.ok(waves.filter(w => w > 1).length >= 4, String(waves)); });
test('doing nothing loses', () => { const g = make(null, 3); const t = run(g, null, 400); say('idle', t.toFixed(0)); assert.ok(g.over && !g.won); assert.equal(g.save(), null); });
test('they march faster as they thin out, and in later waves', () => { for (let n = 2; n <= 50; n++) assert.ok(beat(n, 50, 1) > beat(n - 1, 50, 1)); assert.ok(beat(30, 50, 5) < beat(30, 50, 1)); assert.ok(beat(1, 50, 99) >= 0.04); });
test('if they reach the ground it is over, however many ships you have', () => { const g = make(quiet({ y: 285, lives: 3, dir: 1, x: 610 - 46 * 9 })); run(g, null, 6); assert.ok(g.over); });
test('shields crumble from both sides', () => {
  const s = quiet({ ship: 105, bolts: [{ x: 250, y: 330, kind: 0 }] }), bits = h => h.reduce((n, r) => n + r.toString(2).replaceAll('0', '').length, 0), g = make(s); g.key('Space', true); for (let i = 0; i < 40; i++) g.step(1 / 60);
  assert.ok(bits(g.s.shields[0]) < bits(s.shields[0])); assert.ok(bits(g.s.shields[1]) < bits(s.shields[1])); assert.equal(bits(g.s.shields[2]), bits(s.shields[2])); assert.ok(bits(g.s.shields[0]) > 100);
});
test('the bonus ship can be hit', () => { const s = quiet({ ship: 320, x: 20, saucer: { x: 205, dir: 1 }, rows: Array.from({ length: ROWS }, (_, r) => Array.from({ length: COLS }, (_, c) => +(r === 0 && c === 0))) }), g = make(s); g.key('Space', true); for (let i = 0; i < 70; i++) g.step(1 / 60); assert.ok(g.score - s.score >= 100, String(g.score)); });
test('an extra ship at 2500, and only once', () => { const s = quiet({ score: 2490, lives: 2, rows: [[1, 1, 1, 1, 1, 1, 1, 1, 1, 1], ...Array.from({ length: ROWS - 1 }, () => Array(COLS).fill(1))] }), g = make(s); run(g, new Bot(), 4); assert.ok(g.score > 2500); assert.equal(g.s.extra, 5000); assert.equal(g.s.lives, 3); });
test('a quick tap fires once, and letting go stops everything', () => { const g = make(quiet()); g.key('Space', true); g.key('Space', false); for (let i = 0; i < 12; i++) g.step(1 / 60); assert.equal(g.s.shots.length, 1); g.key('KeyD', true); g.key('Space', true); g.step(0.1); g.release(); const x = g.s.ship, n = g.s.shots.length; g.step(0.1); assert.equal(g.s.ship, x); assert.ok(g.s.shots.length <= n); });
test('resumes the same game at any moment', () => {
  for (const seed of [2, 8]) { const g = make(null, seed), modes = new Set(); const bot = new Bot(3); run(g, bot, 2);
    for (let round = 0; round < 60 && !g.over; round++) {
      run(g, bot, 1.9 + (round % 7) * 0.13); if (round % 3 === 0) for (let i = 0; i < 2400 && g.s.mode === 'play'; i++) run(g, bot, 1 / 90); if (g.over) break; const kept = JSON.parse(JSON.stringify(g.save())); modes.add(kept.mode); g.release(); g.rand = dice(50 + round); const a = make(kept, 50 + round); assert.deepEqual(a.save(), kept); assert.equal(a.score, g.score);
      const one = new Bot(6), two = new Bot(6); run(g, one, 3); run(a, two, 3); assert.deepEqual(a.s, g.s); bot.go = one.go;
    } say('modes saved', [...modes].join(' ')); assert.ok(modes.has('hurt')); assert.ok(JSON.stringify(g.s).length < 3000); }
});
test('damaged saves start a new game instead of breaking', () => {
  const good = quiet({ score: 70 }); assert.equal(make(good).score, 70);
  const bad = [undefined, 5, 'x', [], {}, { v: 2 }, ...Object.keys(good).flatMap(k => ['no', -5000, NaN, [null], {}, null].filter(v => !(k === 'saucer' && v === null)).map(v => ({ ...good, [k]: v }))), { ...good, rows: good.rows.map(r => r.map(() => 0)) }, { ...good, bolts: Array(99).fill({ x: 1, y: 1, kind: 0 }) }, { ...good, lives: 0 }];
  for (const s of bad) { const g = make(s); assert.equal(g.score, 0, JSON.stringify(s)?.slice(0, 200)); g.step(0.1); g.draw(paper()); }
});
test('draws at every stage, and with movement turned down', () => { for (const calm of [false, true, { matches: true }]) { const g = invaders.create({ save: null, rand: dice(3), sound() {}, calm }), bot = new Bot(3); while (!g.over) { run(g, bot, 0.7); g.draw(paper()); if (g.s.wave > 4) break; } g.step(0.1); g.draw(paper()); } });
