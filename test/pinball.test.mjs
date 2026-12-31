// Plays the pinball table for hours in a few seconds: a bot that watches the ball, a slow and clumsy one, and one that just mashes the keys.
import test from 'node:test';
import assert from 'node:assert/strict';
import pinball, { onTable } from '../web/games/pinball.js';

const random = seed => () => { seed = seed + 0x6d2b79f5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const DT = 1 / 120, KEYS = ['ArrowLeft', 'ArrowRight'], middle = list => [...list].sort((a, b) => a - b)[list.length >> 1];
const paper = () => new Proxy({}, { get: (o, k) => k in o ? o[k] : () => paper(), set: (o, k, v) => { o[k] = v; return true; } });

/** Hands on the controls. `late` is seconds behind what it sees, `miss` how often it doesn't flip at all. */
function hands(game, seed, { late = 0, miss = 0, mash = false, shove = 0 } = {}) {
  const rnd = random(seed), t = game.table, down = [false, false], until = [0, 0], seen = [], mind = [{}, {}]; let now = 0, pull = 0;
  const press = (i, on) => { if (down[i] !== on) { down[i] = on; game.key(KEYS[i], on); } };
  return () => {
    now += DT;
    const ready = t.phase === 'play' && t.balls.some(b => b.lane && b.y > 434 && !b.auto && Math.abs(b.vy) < 40);
    if (ready && !pull) { pull = now + 0.65 + rnd() * 0.5; game.key('Space', true); } else if (pull && now > pull) { pull = 0; game.key('Space', false); }
    if (shove && rnd() < shove * DT) { game.key('ArrowUp', true); game.key('ArrowUp', false); }
    seen.push(t.balls.filter(b => !b.lane && b.rail < 0).map(b => [b.x, b.y, b.vy])); if (seen.length > late / DT + 1) seen.shift();
    for (const i of [0, 1]) {
      if (mash) { if (now > until[i]) { press(i, !down[i]); until[i] = now + rnd() * 0.5; } continue; }
      const near = seen[0].some(([x, y, vy]) => { x = i ? 300 - x : x; return vy > -30 && y > 385 && y < 440 && x > (mind[i].from ?? 110) && x < 150; });
      if (!near && !down[i]) mind[i] = { from: 102 + rnd() * 24, skip: rnd() < miss };
      if (near && !down[i] && !mind[i].skip && now > until[i]) { press(i, true); until[i] = now + 0.2; } else if (down[i] && now > until[i]) { press(i, false); until[i] = now + 0.1; mind[i] = { from: 102 + rnd() * 24, skip: rnd() < miss }; }
    }
  };
}

function play(seed, style, most = 1500) {
  const game = pinball.create({ rand: random(seed) }), t = game.table, turn = hands(game, seed + 5000, style), times = []; let time = 0, live = 0, kicks = 0, quiet = 0, longest = 0;
  while (!game.over && time < most) {
    turn(); game.step(DT); time += DT;
    if (t.begun && t.phase === 'play') live += DT; else if (live) { times.push(live); live = 0; }
    let low = false;
    for (const b of t.balls) {
      assert.ok(Number.isFinite(b.x + b.y + b.vx + b.vy), 'the ball has a real place');
      if (b.lane) assert.ok(b.x > 296 || b.y < 125, `seed ${seed}: a new ball stays in its lane, ${b.x},${b.y}`);
      else if (b.rail < 0) assert.ok(onTable(b.x, b.y) && b.x < 296, `seed ${seed}: the ball is on the table, not at ${b.x},${b.y}`);
      kicks = Math.max(kicks, b.kicks); if (b.y > 380) low = true;
    }
    quiet = low || !t.balls.length || t.phase !== 'play' ? 0 : quiet + DT; longest = Math.max(longest, quiet);
  }
  return { game, t, time, times, kicks, longest };
}
const many = (count, style, first = 0) => Array.from({ length: count }, (_, i) => play(first + i, style));

test('a bot with quick hands gets long balls, big scores, ramps, loops and storms', () => {
  const games = many(12, {}), times = games.flatMap(g => g.times), sum = k => games.reduce((n, g) => n + g.t[k], 0);
  assert.ok(middle(times) > 30, `half its balls last ${middle(times).toFixed()} s`);
  assert.ok(times.filter(s => s >= 20).length > times.length * 0.7, 'most last 20 seconds or more');
  assert.ok(sum('ramps') > 24 && sum('loops') > 12 && sum('storms') > 6, `ramps ${sum('ramps')}, loops ${sum('loops')}, storms ${sum('storms')}`);
  assert.ok(middle(games.map(g => g.game.score)) > 100000, 'and a good score');
  assert.ok(games.every(g => g.longest < 30), 'the ball always comes back to the flippers');
  assert.ok(games.filter(g => g.game.over).length >= 10, 'games end');
});

test('a slow and clumsy bot still has a good time, but not for ever', () => {
  const games = many(24, { late: 0.05, miss: 0.25 }, 100), times = games.flatMap(g => g.times);
  assert.ok(middle(times) >= 20 && middle(times) < 90, `half its balls last ${middle(times).toFixed()} s`);
  assert.ok(games.every(g => g.game.over));
  assert.ok(middle(games.map(g => g.game.score)) > 20000);
});

test('mashing the keys and shoving never loses, traps or breaks the ball', () => {
  const games = [...many(25, { mash: true }, 200), ...many(25, { mash: true, shove: 0.6 }, 300)];
  assert.ok(games.every(g => g.game.over && g.kicks < 4 && g.longest < 30), 'every game ends');
  assert.ok(middle(games.map(g => g.game.score)) < 100000, 'and it is no way to win');
});

test('a ball dropped anywhere, at any speed, comes down by itself', () => {
  const rnd = random(9);
  for (let i = 0; i < 700; i++) {
    let x, y; do { x = 15 + rnd() * 270; y = 15 + rnd() * 430; } while (!onTable(x, y) || [[0, 7], [7, 0], [0, -7], [-7, 0]].some(([a, b]) => !onTable(x + a, y + b)));
    const game = pinball.create({ rand: rnd }), t = game.table, a = rnd() * 7, v = rnd() * 900; t.begun = true; t.saved = true;
    Object.assign(t.balls[0], { lane: false, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v });
    let time = 0; while (t.phase === 'play' && time < 60) { game.step(DT); time += DT; for (const b of t.balls) assert.ok(b.rail >= 0 || onTable(b.x, b.y), `from ${x},${y} it got to ${b.x},${b.y}`); }
    assert.ok(time < 60, `stuck from ${x},${y}`);
  }
});

test('a fast flipper never lets the ball through', () => {
  for (let x = 96; x < 138; x += 1.5) for (const v of [0, 300, 900]) {
    const game = pinball.create({ rand: random(1) }), t = game.table, b = t.balls[0]; Object.assign(b, { lane: false, x, y: 385, vx: 0, vy: v }); game.key('KeyA', true);
    let least = 999; for (let i = 0; i < 60; i++) { game.step(1 / 240); least = Math.min(least, b.y); if (b.x < 136) assert.ok(b.y < 432, `through the flipper at ${b.x},${b.y}`); }
    if (x > 110) assert.ok(least < 360, `and it goes up, not ${least}`);
  }
});

test('a ball held on a raised flipper stays there, and can be aimed at the ramp', () => {
  let ramps = 0;
  for (let wait = 0.5; wait < 1; wait += 0.02) {
    const game = pinball.create({ rand: random(3) }), t = game.table, b = t.balls[0]; t.begun = true; Object.assign(b, { lane: false, x: 41, y: 340, zone: 'inL' });
    const go = s => { for (let i = 0; i < s * 120; i++) game.step(DT); };
    game.key('ArrowLeft', true); go(6); assert.ok(b.y < 410 && b.x < 110 && Math.abs(b.vx) < 5 && b.kicks === 0, 'held still');
    game.key('ArrowLeft', false); go(wait); game.key('ArrowLeft', true); go(1); ramps += t.ramps;
  }
  assert.ok(ramps >= 2, `${ramps} went up the ramp`);
});

test('LAMP, then the ramp, brings the storm; the ramp and a loop pay jackpots', () => {
  const game = pinball.create({ rand: random(4) }), t = game.table; t.begun = true;
  const until = (ok, s = 10) => { for (let i = 0; i < s * 120 && !ok(); i++) game.step(DT); assert.ok(ok()); };
  t.down = [true, true, true, false]; Object.assign(t.balls[0], { lane: false, x: 105, y: 205, vx: -200, vy: 0 }); until(() => t.ready);
  const ride = () => Object.assign(t.balls[0], { lane: false, rail: 5, rv: 500, top: false });
  ride(); until(() => t.storm); until(() => t.balls.length === 3); const was = game.score;
  ride(); until(() => t.rampHit); assert.ok(game.score >= was + 20000);
  t.balls.splice(1); t.queue = 0; Object.assign(t.balls[0], { rail: -1, x: 19, y: 240, vx: 0, vy: -500, zone: '' }); until(() => t.jackpots === 1); assert.ok(game.score >= was + 70000);
});

test('a good pull drops the ball in the flashing lane', () => {
  for (const [n, pull] of [[0, 0.83], [1, 0.75], [2, 0.6]]) {
    const game = pinball.create({ rand: () => (n + 0.5) / 3 }), t = game.table; assert.equal(t.skill, n);
    game.pointer('down', 1, 1, 0); while (t.pull < pull) game.step(1 / 480); game.pointer('up', 1, 1, 0);
    for (let i = 0; i < 400 && t.skillOn; i++) game.step(DT);
    assert.ok(game.score >= 5000, `lane ${n}`);
  }
});

test('too much shoving tilts: the flippers die and the bonus goes', () => {
  const game = pinball.create({ rand: random(2) }), t = game.table; t.begun = true; Object.assign(t.balls[0], { lane: false, x: 150, y: 260 });
  game.key('KeyW', true); game.step(DT); assert.ok(t.balls[0].vy < -50 && !t.tilted);
  for (let i = 0; i < 3; i++) game.key('KeyW', true);
  assert.ok(t.tilted); game.key('ArrowLeft', true); game.step(0.1); assert.ok(t.angles[0] > 0.4);
  for (let i = 0; i < 6000 && t.ball === 1; i++) game.step(DT); assert.equal(t.ball, 2); assert.ok(!t.tilted);
});

test('a saved game carries on exactly, ball in flight and all', () => {
  const style = { late: 0.03, miss: 0.1 };
  for (let seed = 0; seed < 12; seed++) {
    const first = pinball.create({ rand: random(seed) }), turn = hands(first, seed, style);
    for (let i = 0; i < 1500 + seed * 700 && !first.over; i++) { turn(); first.step(DT); }
    if (first.over) continue;
    first.release(); const save = JSON.parse(JSON.stringify(first.save())); assert.ok(JSON.stringify(save).length < 6000);
    const second = pinball.create({ save, rand: random(77) }), clean = s => JSON.stringify(s);
    assert.deepEqual(second.save(), save); assert.equal(second.score, first.score);
    const luck = random(77); first.table.hold = second.table.hold;
    const third = pinball.create({ save, rand: luck });
    for (let i = 0; i < 1200; i++) { second.step(DT); third.step(DT); if (i % 90 < 2) for (const g of [second, third]) g.key('ArrowLeft', i % 90 === 0); }
    assert.equal(clean(second.table), clean(third.table));
  }
  // and against the very same game, never stopped
  const chance = [random(5), null], a = pinball.create({ rand: () => chance[0]() }), turn = hands(a, 5, style); for (let i = 0; i < 1400; i++) { turn(); a.step(DT); }
  a.release(); const save = a.save(), b = pinball.create({ save, rand: random(8) }); chance[0] = random(8); a.table.hold = b.table.hold;
  for (let i = 0; i < 1500; i++) { a.step(DT); b.step(DT); }
  assert.deepEqual(a.table, b.table);
});

test('damaged saves never break it', () => {
  const good = play(1, {}, 20).game.save(), rnd = random(6), junk = [null, undefined, NaN, -1, 1e99, '', 'x', [], {}, [[]], true, Infinity];
  for (const save of [...junk, { v: 1 }, { v: 2, score: 5 }, { v: 1, score: 5, balls: [null, 4, {}] }]) { const g = pinball.create({ save, rand: rnd }); g.step(0.1); assert.ok(g.table.balls.length); }
  const wreck = o => { for (const k of Object.keys(o)) { if (o[k] && typeof o[k] === 'object' && rnd() < 0.8) wreck(o[k]); else if (rnd() < 0.2 && k !== 'v') o[k] = junk[Math.floor(rnd() * junk.length)]; } return o; };
  for (let i = 0; i < 300; i++) {
    const game = pinball.create({ save: wreck(JSON.parse(JSON.stringify(good))), rand: rnd }), turn = hands(game, i);
    for (let k = 0; k < 400; k++) { turn(); game.step(DT); } game.draw(paper());
    assert.ok(Number.isFinite(game.score) && (game.over || game.table.balls.every(b => b.rail >= 0 || b.y > 485 || onTable(b.x, b.y))));
  }
});

test('it draws at every stage, with calm on or off, and drawing changes nothing', () => {
  for (const calm of [false, true, { matches: true }]) {
    const game = pinball.create({ rand: random(3), calm }), turn = hands(game, 3); game.draw(paper());
    for (let i = 0; i < 20000 && !game.over; i++) { turn(); game.step(DT); if (i % 40 === 0) { const was = JSON.stringify(game.table); game.draw(paper()); assert.equal(JSON.stringify(game.table), was); } }
    game.draw(paper()); if (game.over) assert.equal(game.save(), null);
  }
});
