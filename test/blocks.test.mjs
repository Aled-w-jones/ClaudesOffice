import test from 'node:test'; import assert from 'node:assert/strict';
import blocks, { W, H, SHAPES, cells, kicks, pace } from '../web/games/blocks.js';

const chance = (a = 1) => () => { a = Math.imul(a ^ a >>> 15, 2246822519) + 1831565813 | 0; let t = a; t = Math.imul(t ^ t >>> 13, 3266489917); return ((t ^ t >>> 16) >>> 0) / 2 ** 32; };
const start = (seed = 1, more = {}) => blocks.create({ save: null, sound() {}, rand: chance(seed), calm: false, ...more });
const canvas = () => new Proxy({}, { get: (o, k) => k in o ? o[k] : (...a) => { for (const n of a) if (typeof n === 'number') assert.ok(Number.isFinite(n), `${String(k)}(${a})`); return { addColorStop() {} }; }, set: (o, k, v) => { if (typeof v === 'number') assert.ok(Number.isFinite(v), String(k)); o[k] = v; return true; } });
const tap = (g, code) => { g.key(code, true); g.key(code, false); };
const run = (g, s, dt = 1 / 60) => { for (let t = 0; t < s; t += dt) g.step(dt); };
const put = (g, rows) => { g.board = Array.from({ length: H }, () => Array(W).fill('')); rows.forEach((r, i) => [...r].forEach((c, x) => { g.board[H - rows.length + i][x] = c === '.' ? '' : c; })); };
const give = (g, t, r, x, y) => { g.piece = { t, r, x, y, fall: 0, lock: 0, resets: 0, low: y }; };

/** Tries every place for the piece, picks the tidiest, then really presses the keys. */
function think(g) {
  const p = g.piece; let best = null;
  for (let r = 0; r < 4; r++) for (let x = -3; x < W; x++) {
    let y = p.y; if (!g.fits(p.t, r, x, y)) continue; while (g.fits(p.t, r, x, y + 1)) y++;
    const b = g.board.map(q => [...q]); for (const [a, c] of cells(p.t, r)) b[y + c][x + a] = '#'; const left = b.filter(q => !q.every(Boolean)), lines = H - left.length;
    const tall = [], n = left.length; let holes = 0; for (let i = 0; i < W; i++) { let top = left.findIndex(q => q[i]); if (top < 0) top = n; tall.push(n - top); for (let j = top; j < n; j++) if (!left[j][i]) holes++; }
    const bumps = tall.slice(1).reduce((s, h, i) => s + Math.abs(h - tall[i]), 0), score = lines * 0.76 - tall.reduce((a, c) => a + c) * 0.51 - holes * 0.7 - bumps * 0.18; if (!best || score > best.score) best = { score, r, x };
  }
  return best;
}
function play(g, pieces, dt = 1 / 60) {
  for (let i = 0; i < pieces && !g.over; i++) {
    while (!g.piece && !g.over) g.step(dt); if (g.over) return; const p = g.piece, to = think(g); if (!to) { tap(g, 'Space'); run(g, 0.12); continue; }
    for (let n = 0; n < 4 && g.piece === p && p.r !== to.r; n++) { tap(g, 'ArrowUp'); g.step(dt); }
    for (let n = 0; n < 12 && g.piece === p && p.x !== to.x; n++) { tap(g, p.x > to.x ? 'ArrowLeft' : 'KeyD'); g.step(dt); }
    if (g.piece === p) tap(g, 'Space'); run(g, 0.12);
  }
}

test('seven different pieces in every bag', () => { const g = start(3), seen = [g.piece.t, ...Array.from({ length: 69 }, () => g.next())]; for (let i = 0; i < 70; i += 7) assert.equal(new Set(seen.slice(i, i + 7)).size, 7); });

test('turning: four turns come home, both ways, and every turn can be undone', () => {
  for (const t of Object.keys(SHAPES)) {
    for (let r = 0; r < 4; r++) { assert.equal(new Set(cells(t, r).map(String)).size, 4); const there = kicks(t, r, 1), back = kicks(t, r + 1, -1); there.forEach(([x, y], i) => assert.ok(x + back[i][0] === 0 && y + back[i][1] === 0)); }
    for (const way of ['ArrowUp', 'KeyZ']) { const g = start(); give(g, t, 0, 4, 10); const was = JSON.stringify(g.piece); for (let i = 0; i < 4; i++) tap(g, way); assert.equal(JSON.stringify(g.piece), was); }
  }
});

test('a piece against the wall or the floor nudges itself round', () => {
  const g = start(); put(g, []); give(g, 'I', 1, -2, 10); assert.ok(g.fits('I', 1, -2, 10)); tap(g, 'KeyX'); assert.equal(g.piece.r, 2); assert.ok(g.piece.x >= 0);
  give(g, 'T', 1, -1, 10); tap(g, 'ArrowUp'); assert.deepEqual([g.piece.r, g.piece.x], [2, 0]);
  give(g, 'I', 0, 3, H - 2); tap(g, 'ArrowUp'); assert.equal(g.piece.r, 1); assert.ok(g.fits('I', 1, g.piece.x, g.piece.y));
  put(g, ['...J......', '..........', 'JJJ..JJJJJ', 'JJJJ.JJJJJ'].map(r => r.replace(/^\.\.\.J/, 'J...'))); give(g, 'T', 0, 3, H - 4); assert.ok(g.fits('T', 0, 3, H - 4)); tap(g, 'ArrowUp'); assert.equal(g.piece.r, 1); // into a gap
});

test('holding a side key: one step, a pause, then a run', () => {
  const g = start(); put(g, []); give(g, 'O', 0, 0, 5); g.key('ArrowRight', true); assert.equal(g.piece.x, 1); run(g, 0.12); assert.equal(g.piece.x, 1); run(g, 0.5); assert.equal(g.piece.x, 8); g.key('ArrowRight', false);
  g.key('ArrowRight', true); g.key('KeyA', true); assert.equal(g.piece.x, 7); g.key('KeyA', false); run(g, 0.4); assert.equal(g.piece.x, 8, 'the key still held takes over'); g.release(); give(g, 'O', 0, 2, 5); run(g, 0.5); assert.equal(g.piece.x, 2);
});

test('hold swaps once a piece', () => { const g = start(), first = g.piece.t, second = g.queue[0]; tap(g, 'KeyC'); assert.equal(g.stash, first); assert.equal(g.piece.t, second); tap(g, 'KeyC'); assert.equal(g.piece.t, second); tap(g, 'Space'); run(g, 0.1); tap(g, 'KeyC'); assert.equal(g.piece.t, first); });

test('landing gives you time, but not for ever', () => {
  const g = start(); put(g, []); give(g, 'O', 0, 4, H - 2); const p = g.piece; run(g, 0.45); assert.equal(g.piece, p); tap(g, 'ArrowLeft'); run(g, 0.45); assert.equal(g.piece, p); run(g, 0.1); assert.notEqual(g.piece, p);
  give(g, 'O', 0, 7, H - 2); const q = g.piece; let t = 0; while (g.piece === q && t < 20) { tap(g, t % 0.2 < 0.1 ? 'ArrowLeft' : 'ArrowRight'); run(g, 0.1); t += 0.1; } assert.ok(t < 4, `${t}`);
});

test('soft drop falls one row at a time and scores; a hard drop lands on the ghost', () => {
  const g = start(); put(g, []); give(g, 'T', 0, 3, 4); g.key('ArrowDown', true); g.step(1 / 120); assert.equal(g.piece.y, 5); run(g, 0.4); g.key('ArrowDown', false); assert.ok(g.piece.y >= 12 && g.piece.y <= 17); assert.equal(g.score, g.piece.y - 4);
  const floor = g.floor(), was = g.score, y = g.piece.y; tap(g, 'Space'); assert.equal(g.score, was + (floor - y) * 2); assert.equal(g.board[floor][4], 'T');
});

test('clearing rows: the flash, the fall, the score and the level', () => {
  const g = start(); g.lines = 8; put(g, ['T.........', 'JJJJJJJJJ.', 'JJJJJJJJJ.', 'JJJJJJJJJ.', 'JJJJJJJJJ.']); give(g, 'I', 1, 7, H - 4); assert.ok(g.fits('I', 1, 7, H - 4)); tap(g, 'Space');
  assert.equal(g.clearing.length, 4); assert.equal(g.piece, null); assert.equal(g.score, 800); assert.equal(g.lines, 12); assert.equal(g.level, 2); g.draw(canvas()); tap(g, 'ArrowUp'); run(g, 0.4);
  assert.deepEqual(g.board.flat().filter(Boolean), ['T']); assert.equal(g.board[H - 1][0], 'T'); assert.ok(g.piece); if (g.piece.t !== 'O') assert.equal(g.piece.r, 1, 'a turn pressed during the flash still counts');
});

test('it gets faster, gently', () => { assert.ok(pace(1) > 0.8); for (let l = 1; l < 16; l++) assert.ok(pace(l + 1) < pace(l)); assert.ok(pace(5) > 0.3); });

test('left alone it ends, and does not blow up', () => { const g = start(), c = canvas(); for (let i = 0; i < 40000 && !g.over; i++) { g.step(0.1); if (i % 50 === 0) g.draw(c); } assert.ok(g.over); assert.equal(g.won, false); assert.equal(g.save(), null); g.step(0.1); g.key('Space', true); g.draw(c); });

test('a bot at the keys clears hundreds of rows', () => {
  for (const seed of [1, 2, 3]) { const g = start(seed), c = canvas(); play(g, 500); g.draw(c); assert.ok(g.lines > 60, `seed ${seed}: ${g.lines} rows, level ${g.level}`); assert.ok(g.score > 5000); }
});

test('every cell is accounted for, whatever keys are mashed', () => {
  const rand = chance(9), keys = ['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'KeyZ', 'KeyC', 'Space', 'KeyA', 'KeyD'];
  for (let round = 0; round < 6; round++) { const g = start(round + 20); let pieces = 0, seen = g.piece; const lock = g.lock.bind(g); g.lock = (...a) => { pieces++; lock(...a); };
    for (let i = 0; i < 6000 && !g.over; i++) { g.key(keys[rand() * keys.length | 0], rand() < 0.5); g.step(rand() * 0.05); if (g.piece) assert.ok(g.fits(g.piece.t, g.piece.r, g.piece.x, g.piece.y) || g.over); if (!g.clearing.length) assert.equal(g.board.flat().filter(Boolean).length, pieces * 4 - g.lines * 10); } assert.ok(seen && pieces > 5); }
});

test('a resumed game is the same game, even in the middle of a flash', () => {
  const g = start(5); assert.equal(g.save(), null); play(g, 60); let flashes = 0;
  for (let i = 0; i < 400 && !g.over; i++) {
    g.step(1 / 60); if (i % 9 === 0) play(g, 1); const s = JSON.parse(JSON.stringify(g.save())); if (g.clearing.length) flashes++; const h = start(77, { save: s }); assert.deepEqual(h.save(), s); assert.deepEqual(h.clearing, g.clearing);
    for (let j = 0; j < 30; j++) h.step(1 / 60); assert.equal(h.score, g.score);
  }
  put(g, ['JJJJJJJJJ.', 'JJJJJJJJJ.']); give(g, 'I', 1, 7, H - 4); tap(g, 'Space'); g.step(0.1); const s = g.save(), h = start(77, { save: s }); assert.ok(h.clearing.length === 2 && !h.piece); run(h, 0.4); run(g, 0.4); assert.deepEqual(h.board, g.board); assert.equal(h.piece.t, g.piece.t);
});

test('a damaged save starts afresh', () => {
  const g = start(5); play(g, 20); while (!g.piece) g.step(0.02); const good = g.save(), bad = [0, 'x', [], {}, { v: 2 }]; for (const k of Object.keys(good)) for (const v of [undefined, null, -5, 1.5, NaN, 'zz', [], {}, 1e99]) bad.push({ ...good, [k]: v });
  for (const k of Object.keys(good.piece)) for (const v of [undefined, null, -50, NaN, 'q', 99]) bad.push({ ...good, piece: { ...good.piece, [k]: v } }); bad.push({ ...good, board: good.board.map(() => 'JJJJJJJJJJ') });
  for (const save of bad) { const h = start(1, { save }); assert.ok(h.piece || h.clearing.length); assert.ok(Number.isFinite(h.score)); run(h, 0.6); h.draw(canvas()); h.key('Space', true); h.step(0.1); }
});
