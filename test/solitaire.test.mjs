import test from 'node:test'; import assert from 'node:assert/strict';
import solitaire, { STOCK, WASTE, HOME, TABLE, PILES, layOut, copy, legal, make, unmake, wonBy, solve, stuck, useful } from '../web/games/solitaire.js';

const chance = (a = 1) => () => { a = Math.imul(a ^ a >>> 15, 2246822519) + 1831565813 | 0; let t = a; t = Math.imul(t ^ t >>> 13, 3266489917); return ((t ^ t >>> 16) >>> 0) / 2 ** 32; };
const start = (seed = 1, more = {}) => { const g = solitaire.create({ save: null, sound() {}, rand: chance(seed), calm: false, ...more }); g.step(0.1); return g; };
const canvas = () => new Proxy({}, { get: (o, k) => k in o ? o[k] : (...a) => { for (const n of a) if (typeof n === 'number') assert.ok(Number.isFinite(n), `${String(k)}(${a})`); return { addColorStop() {} }; }, set: (o, k, v) => { if (typeof v === 'number') assert.ok(Number.isFinite(v), String(k)); o[k] = v; return true; } });
const run = (g, s) => { for (let t = 0; t < s; t += 1 / 60) g.step(1 / 60); };
const whole = s => { const all = s.piles.flat(); assert.equal(all.length, 52); assert.equal(new Set(all).size, 52); s.down.forEach((d, i) => { const n = s.piles[TABLE + i].length; assert.ok(n ? d < n : d === 0, 'the top card of a column is face up'); }); };
const spot = (g, p, i = g.s.piles[p].length - 1) => { const x = [12, 101, 279, 368, 457, 546][p] ?? 12 + (p - TABLE) * 89; return [x + 30, g.cardY(p, Math.max(0, i)) + 8]; };
const click = (g, [x, y], b = 0) => { g.pointer('down', x, y, b); g.pointer('up', x, y, b); };
const drag = (g, a, b) => { g.pointer('move', ...a); g.pointer('down', ...a, 0); for (let k = 1; k <= 4; k++) g.pointer('move', a[0] + (b[0] - a[0]) * k / 4, a[1] + (b[1] - a[1]) * k / 4); g.pointer('up', ...b, 0); };
const tap = (g, code) => { g.key(code, true); g.key(code, false); };
/** A table with chosen cards; the rest go in the stock. */
const set = (g, piles, down = [0, 0, 0, 0, 0, 0, 0]) => { g.s = { piles: Array.from({ length: PILES }, (_, p) => piles[p] ? [...piles[p]] : []), down }; const used = new Set(g.s.piles.flat()); for (let k = 0; k < 52; k++) if (!used.has(k)) g.s.piles[STOCK].push(k); g.past = []; g.moves = 1; g.auto = 0; g.aim(); };

test('the deal: one to seven cards, 24 left, and there is always a way to win', () => { for (let i = 1; i < 25; i++) { const g = start(i); whole(g.s); assert.deepEqual(g.s.piles.map(p => p.length), [24, 0, 0, 0, 0, 0, 1, 2, 3, 4, 5, 6, 7]); assert.ok(g.plan.size > 40); } });

test('the rules', () => {
  const s = layOut(Array.from({ length: 52 }, (_, i) => i)); s.piles = Array.from({ length: PILES }, () => []); s.down.fill(0); // 0 spades, 13 hearts, 26 clubs, 39 diamonds
  s.piles[6] = [12]; s.piles[7] = [24]; s.piles[8] = [11 + 26]; s.piles[9] = [0]; s.piles[WASTE] = [1];
  assert.ok(legal(s, 7, 6)); assert.ok(!legal(s, 8, 6), 'black on black'); assert.ok(!legal(s, 7, 10), 'only a king in a space'); assert.ok(legal(s, 6, 10)); assert.ok(legal(s, 9, HOME)); assert.ok(!legal(s, 9, HOME + 1)); assert.ok(!legal(s, WASTE, HOME));
  make(s, 9, HOME); assert.ok(legal(s, WASTE, HOME)); assert.ok(!legal(s, 6, WASTE)); assert.ok(!legal(s, 6, STOCK)); assert.ok(legal(s, WASTE, STOCK)); for (const n of [0, -1, 2, 99]) assert.ok(!legal(s, 7, 6, n));
});

test('nothing is lost or doubled in thousands of random moves, and undo leads all the way back', () => {
  const rand = chance(4); let made = 0;
  for (let round = 0; round < 12; round++) {
    const pack = Array.from({ length: 52 }, (_, i) => i).sort(() => rand() - 0.5), s = layOut(pack), first = copy(s), past = [];
    for (let i = 0; i < 1000; i++) { const all = []; for (let from = 0; from < 13; from++) for (let to = 0; to < 13; to++) for (let n = 1; n <= 24; n++) if (legal(s, from, to, n)) all.push([from, to, n]); if (!all.length) break; past.push(make(s, ...all[rand() * all.length | 0])); made++; whole(s); }
    while (past.length) { unmake(s, past.pop()); whole(s); } assert.deepEqual(s, first);
  }
  assert.ok(made > 10000, `${made}`);
});

test('mashing the mouse and the keys never loses a card, and any moment can be saved', () => {
  const rand = chance(8), keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'Enter', 'KeyU', 'KeyH', 'KeyF', 'KeyQ', 'KeyD'], kinds = ['down', 'move', 'move', 'up', 'up', 'double']; const c = canvas(); let dragging = 0, moves = 0;
  for (let round = 0; round < 8; round++) { const g = start(round + 1); let x = 0, y = 0;
    for (let i = 0; i < 2500 && !g.over; i++) {
      if (rand() < 0.75) { const type = kinds[rand() * kinds.length | 0]; if (type === 'move' || !g.drag) { x = rand() * 660 - 10; y = rand() * 500 - 10; } g.pointer(type, x, y, rand() < 0.1 ? 2 : 0); } else g.key(keys[rand() * keys.length | 0], rand() < 0.6);
      if (rand() < 0.02) g.release(); g.step(rand() * 0.04); if (i % 40 === 0) g.draw(c); whole(g.s); if (g.drag?.moved) dragging++;
      if (i % 25 === 0 || g.drag?.moved && dragging % 10 === 0) { const s = JSON.parse(JSON.stringify(g.save())); if (s) { const h = solitaire.create({ save: s, sound() {}, rand, calm: false }); assert.deepEqual(h.s, g.s); assert.deepEqual(h.save(), s); assert.equal(h.drag, null); } }
    } moves += g.moves; }
  assert.ok(dragging > 300 && moves > 300, `${dragging} ${moves}`);
});

test('dragging a run, with a sloppy aim', () => {
  const g = start(); set(g, { 6: [12], 7: [40, 24, 10, 22], 8: [33], 12: [15, 16] }, [0, 1, 0, 0, 0, 0, 1]); const a = spot(g, 7, 1); drag(g, a, [a[0] - 58, a[1] + 40]); assert.deepEqual(g.s.piles[6], [12, 24, 10, 22]); assert.deepEqual([g.s.down[1], g.score], [0, 5]);
  tap(g, 'KeyU'); assert.deepEqual(g.s.piles[7], [40, 24, 10, 22]); assert.equal(g.s.down[1], 1); assert.equal(g.score, 0);
  drag(g, a, [a[0] - 10, a[1] + 60]); assert.equal(g.s.piles[7].length, 4, 'hardly moved: stays put'); drag(g, a, [a[0] + 260, a[1]]); assert.equal(g.s.piles[7].length, 4, 'not allowed there');
  drag(g, spot(g, 7, 0), spot(g, 6)); assert.equal(g.s.piles[7].length, 4, 'face down'); g.pointer('down', ...a, 0); g.pointer('move', a[0] - 80, a[1] + 9); const s = g.save(); assert.equal(s.piles[7].length, 4); g.release(); assert.equal(g.drag, null); g.pointer('up', a[0] - 80, a[1], 0); assert.equal(g.s.piles[7].length, 4);
});

test('any foundation will do, a double click or right click sends a card home, and only that card', () => {
  const g = start(); const lay = () => set(g, { 6: [14, 13], 7: [0], 8: [39, 5] }, [0, 0, 1, 0, 0, 0, 0]);
  lay(); drag(g, spot(g, 7), [330, 60]); assert.deepEqual(g.s.piles[HOME], [0]); lay(); click(g, spot(g, 7), 2); assert.deepEqual(g.s.piles[HOME], [0]);
  lay(); const p = spot(g, 6); click(g, p); click(g, p); g.pointer('double', ...p, 0); assert.deepEqual(g.s.piles[HOME + 1], [13]); assert.deepEqual(g.s.piles[6], [14]); g.pointer('double', ...p, 0); assert.deepEqual(g.s.piles[6], [14]);
  click(g, [50, 60]); click(g, [50, 60]); g.pointer('double', 50, 60, 0); assert.equal(g.s.piles[WASTE].length, 2, 'quick clicks on the stock just turn cards');
});

test('click a card then click where it goes', () => { const g = start(); set(g, { 6: [12], 7: [24], 8: [39, 5] }, [0, 0, 1, 0, 0, 0, 0]); click(g, spot(g, 7)); assert.ok(g.hand); click(g, [60, 400]); assert.deepEqual(g.s.piles[6], [12, 24]); });

test('the stock goes round and round', () => { const g = start(2), was = [...g.s.piles[STOCK]]; for (let pass = 0; pass < 5; pass++) { for (let i = 0; i < 24; i++) click(g, [40, 60]); assert.equal(g.s.piles[STOCK].length, 0); click(g, [40, 60]); assert.deepEqual(g.s.piles[STOCK], was); } for (let i = 0; i < 125; i++) tap(g, 'KeyU'); assert.deepEqual(g.s.piles[STOCK], was); assert.equal(g.past.length, 0); });

/** Follows the hints with the real mouse, or the real keys, to the very end. */
function follow(g, how) {
  const c = canvas(); for (let i = 0; i < 1500 && !g.over; i++) {
    if (g.party || g.auto) { g.step(1 / 30); if (i % 20 === 0) g.draw(c); i -= 0.95; continue; } tap(g, 'KeyH'); const h = g.hint; assert.ok(h, 'always a hint'); const { from, to } = h, was = g.moves;
    if (how === 'mouse') { if (from === STOCK || to === STOCK) click(g, [40, 60]); else drag(g, spot(g, from, g.s.piles[from].length - h.n), to < TABLE ? spot(g, to) : [spot(g, to)[0], 300]); }
    else { const steer = p => { for (let j = 0; j < 40 && g.focus.pile !== p; j++) { const f = g.focus.pile, row = f >= TABLE; tap(g, row && p < TABLE ? 'ArrowUp' : !row && p >= TABLE ? 'ArrowDown' : p > f ? 'KeyD' : 'ArrowLeft'); } assert.equal(g.focus.pile, p); };
      tap(g, 'ArrowLeft'); if (from === STOCK || to === STOCK) { steer(STOCK); tap(g, 'Space'); } else { steer(from); for (let j = 0; j < 13 && g.focus.n > 1; j++) tap(g, 'ArrowDown'); while (g.focus.n < h.n) tap(g, 'ArrowUp'); tap(g, 'Space'); assert.equal(g.hand.n, h.n); steer(to); tap(g, 'Enter'); } }
    assert.equal(g.moves, was + 1, `${from} to ${to}`); g.step(0.05); whole(g.s);
  }
}
test('following the hints wins, by mouse', () => { for (const seed of [1, 2, 3, 4]) { const g = start(seed); follow(g, 'mouse'); assert.ok(g.over && g.won && wonBy(g.s)); assert.ok(g.score > 500); assert.equal(g.save(), null); g.draw(canvas()); } });
test('following the hints wins, by keys alone', () => { for (const seed of [5, 6, 7]) { const g = start(seed); follow(g, 'keys'); assert.ok(g.won); } });

test('it finishes by itself once everything is face up, and a save in the middle carries on', () => {
  let s = copy(start(3).s); const line = solve(s, chance(1), 200), g = start(3); for (const m of line) { if (g.auto || g.party) break; assert.ok(g.go(...m)); } assert.ok(g.auto > 0); run(g, 1); const h = solitaire.create({ save: JSON.parse(JSON.stringify(g.save())), rand: chance(2), sound() {}, calm: true }); for (const x of [g, h]) { run(x, 25); assert.ok(x.won); }
  const w = start(3); w.moves = 9; w.s = copy(g.s); const again = solitaire.create({ save: w.save(), sound() {}, rand: chance(2), calm: true }); run(again, 3); assert.ok(again.won, 'left during the win');
});

test('says when it looks stuck, and undo gets you out', () => { const g = start(); set(g, { 6: [3, 9], 7: [4, 22] }, [1, 1, 0, 0, 0, 0, 0]); assert.ok(!stuck(g.s)); const s = { piles: Array.from({ length: PILES }, () => []), down: [1, 0, 0, 0, 0, 0, 0] }; s.piles[6] = [0, 5]; s.piles[7] = [7]; assert.ok(stuck(s)); assert.equal(useful(s).length, 0); });

test('every column fits on the table, however long', () => { const g = start(); const run13 = Array.from({ length: 13 }, (_, i) => (i & 1 ? 13 : 0) + 12 - i), low = [27, 28, 29, 30, 31, 32]; set(g, { 12: [...low, ...run13] }, [0, 0, 0, 0, 0, 0, 6]); assert.ok(g.cardY(12, 18) + 112 <= 452); for (let i = 7; i < 19; i++) assert.ok(g.cardY(12, i) - g.cardY(12, i - 1) >= 12); for (let i = 6; i < 19; i++) assert.deepEqual(g.at(580, g.cardY(12, i) + 5), { pile: 12, i }); g.draw(canvas()); });

test('a damaged save starts afresh; a damaged undo list is dropped', () => {
  const g = start(4); for (let i = 0; i < 30; i++) tap(g, 'KeyQ'); const good = JSON.parse(JSON.stringify(g.save())), bad = [0, 'x', [], {}, { v: 2 }]; for (const k of Object.keys(good)) if (k !== 'past') for (const v of [undefined, null, -5e9, 1.5, NaN, 'zz', [], {}]) bad.push({ ...good, [k]: v });
  const twin = structuredClone(good); twin.piles[12][0] = twin.piles[12][1]; bad.push(twin); const wrong = structuredClone(good); wrong.piles[HOME].push(wrong.piles[STOCK].splice(0, 1)[0]); if (wrong.piles[HOME][0] !== 0) bad.push(wrong); bad.push({ ...good, down: [0, 1, 2, 3, 4, 5, 7] });
  for (const save of bad) { const h = start(1, { save }); whole(h.s); assert.equal(h.moves, 0); h.draw(canvas()); }
  for (const past of [null, 'x', [[1]], [[0, 1, 1, 0, 0], [6, 7, 3, 1, 5]], Array(5000).fill([0, 1, 1, 0, 0]), [[0, 1, NaN, 0, 0]], [null]]) { const h = start(1, { save: { ...good, past } }); assert.equal(h.moves, 30); assert.deepEqual(h.past, []); assert.deepEqual(h.s, g.s); }
});
