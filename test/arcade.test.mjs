// The arcade machine: what it keeps, how its menu goes, and that a broken game never stops it. The games have their own tests.
import assert from 'node:assert/strict';
import test from 'node:test';
import { Cabinet, Store } from '../web/arcade.js';
import GAMES from '../web/games/index.js';

const quiet = t => t.mock.method(console, 'error', () => {});
/** A pretend localStorage. */
const shelf = (text = null) => ({ text, writes: 0, full: false, getItem() { return this.text; }, setItem(k, v) { assert.equal(k, 'office-arcade'); if (this.full) throw new Error('QuotaExceededError'); this.text = v; this.writes++; } });
const paper = () => new Proxy({}, { get: (o, k) => (k in o ? o[k] : k === 'measureText' ? s => ({ width: s.length * 10 }) : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
/** A made-up game that counts what happens to it. */
const made = (id, more = {}) => {
  const log = [], spec = { id, name: id, blurb: 'A test.', mouse: true, keys: [['Space', 'score']], create: ({ save, sound, rand, calm }) => {
    log.push(['create', save, calm, typeof rand()]); const g = { n: save?.n || 0, score: save?.n || 0, over: false, won: false, deep: { n: 0 }, step(dt) { log.push(['step', dt]); }, draw() {}, key(c, d) { log.push(['key', c, d]); if (c === 'Space' && d) { g.n++; g.score++; g.deep.n = g.n; sound(440, 0.1); } if (c === 'KeyX' && d) g.over = true; }, pointer(...a) { log.push(['pointer', ...a]); }, release() { log.push(['release']); }, save: () => ({ v: 1, n: g.n, deep: g.deep }) }; return Object.assign(g, more.game?.(g, save)); }, ...more.spec };
  return { id, name: id, blurb: 'A test.', art: ['gg'], log, load: more.load || (async () => ({ default: spec })) };
};
const machine = (games, store = new Store(() => shelf()), more = {}) => { const left = []; const c = new Cabinet({ games, store, leave: () => left.push(1), ...more }); c.left = left; return c; };
const press = (c, ...codes) => { for (const k of codes) { c.key(k, true); c.key(k, false); } }, settle = () => new Promise(r => setTimeout(r, 5));
const open = async (c, i = 0) => { c.menu(); c.picked = i; press(c, 'Enter'); await settle(); }, click = (c, b) => { const x = b.x + b.w / 2, y = b.y + b.h / 2; c.pointer('move', x, y); c.pointer('down', x, y, 0); c.pointer('up', x, y, 0); };

test('games and scores are kept, and the best score only goes up', () => {
  const s = shelf(), a = new Store(() => s); a.keep('snake', { v: 1, at: [3] }, 50); a.keep('snake', { v: 1, at: [4] }, 20); a.keep('snake', null, NaN); a.keep('blocks', { v: 1 }, 7);
  const b = new Store(() => s); assert.deepEqual(b.game('snake'), { save: null, best: 50 }); assert.deepEqual(b.game('blocks'), { save: { v: 1 }, best: 7 }); assert.equal(b.sound, true); b.sound = false; assert.equal(new Store(() => s).sound, false);
});

test('nothing is written when nothing has changed, but a change inside the same object is noticed', () => {
  const s = shelf(), a = new Store(() => s), live = { v: 1, rows: [[0]] }; a.keep('blocks', live, 1); a.keep('blocks', live, 1); assert.equal(s.writes, 1); live.rows[0][0] = 5; a.keep('blocks', live, 1); assert.equal(s.writes, 2); assert.equal(new Store(() => s).game('blocks').save.rows[0][0], 5);
});

test('damaged saves are put aside', () => {
  for (const text of ['', '{', 'null', '7', '[]', '"x"', '{"games":[]}', '{"games":7}', '{"games":{"snake":3}}', '{"games":{"snake":{"save":[1],"best":"lots"}}}', '{"games":{"__proto__":{"best":9}}}']) { const s = new Store(() => shelf(text)); assert.deepEqual(s.game('snake'), { save: null, best: 0 }, text); s.keep('snake', { v: 1 }, 4); assert.equal(s.game('snake').best, 4); }
  const mixed = new Store(() => shelf('{"sound":false,"games":{"snake":{"save":"no","best":-3},"blocks":{"save":{"v":1},"best":12}}}')); assert.deepEqual(mixed.game('blocks'), { save: { v: 1 }, best: 12 }); assert.equal(mixed.sound, false);
});

test('with storage full or forbidden it goes on in memory, and catches up when it can', () => {
  const s = shelf(); s.full = true; const a = new Store(() => s); a.keep('snake', { v: 1 }, 9); assert.equal(a.full, true); assert.equal(a.game('snake').best, 9); s.full = false; a.keep('blocks', null, 2); assert.equal(a.full, false); assert.equal(new Store(() => s).game('snake').best, 9);
  const none = new Store(() => { throw new Error('SecurityError'); }); none.keep('snake', { v: 1 }, 3); none.sound = false; assert.equal(none.game('snake').best, 3); assert.equal(none.sound, false);
});

test('two tabs don’t undo each other', () => {
  const s = shelf(), a = new Store(() => s), b = new Store(() => s); a.keep('snake', { v: 1, a: 1 }, 90); b.keep('blocks', { v: 1 }, 5); b.keep('snake', null, 10); const c = new Store(() => s); assert.equal(c.game('snake').best, 90); assert.equal(c.game('blocks').best, 5); a.keep('pinball', null, 1); assert.equal(new Store(() => s).game('blocks').best, 5);
});

test('the menu goes round with the arrows, WASD and the pointer', () => {
  const c = machine(['a', 'b', 'c', 'd', 'e', 'f'].map(id => made(id))), at = () => c.buttons[c.picked].id; assert.equal(at(), 'a'); press(c, 'ArrowRight'); assert.equal(at(), 'b'); press(c, 'KeyS'); assert.equal(at(), 'd'); press(c, 'ArrowDown', 'ArrowDown'); assert.equal(at(), 'leave'); press(c, 'ArrowDown'); assert.equal(at(), 'leave'); press(c, 'KeyA'); assert.equal(at(), 'sound');
  press(c, 'Enter'); assert.equal(c.store.sound, false); assert.equal(c.buttons[c.picked].name, 'Sound off'); press(c, 'KeyM'); assert.equal(c.store.sound, true); press(c, 'ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowUp'); assert.equal(at(), 'a'); c.pointer('move', 400, 300); assert.equal(at(), 'f');
  const b = c.buttons.find(q => q.id === 'leave'); c.pointer('down', 10, 10, 0); c.pointer('up', b.x + 5, b.y + 5, 0); assert.equal(c.left.length, 0, 'you have to press and let go on the same button'); click(c, b); assert.equal(c.left.length, 1);
});

test('the keys are shown first, then you play, and Escape steps back out', async () => {
  const g = made('a'), c = machine([g]); await open(c); assert.equal(c.at, 'ready'); assert.deepEqual(c.buttons.map(b => b.id), ['new', 'menu']); assert.equal(g.log.length, 0);
  c.key('Enter', true); assert.equal(c.at, 'play'); c.key('Enter', false); assert.ok(!g.log.some(l => l[0] === 'key'), 'the key that chose it isn’t the game’s'); assert.deepEqual(g.log[0], ['create', null, false, 'number']);
  c.key('Space', true); c.step(0.016); c.key('Space', false); assert.ok(g.log.some(l => l[0] === 'key' && l[1] === 'Space' && !l[2])); c.step(5); assert.equal(g.log.at(-1)[1], 0.1);
  press(c, 'Escape'); assert.equal(c.at, 'menu'); assert.equal(c.left.length, 0); assert.equal(c.store.game('a').save.n, 1); press(c, 'Escape'); assert.equal(c.left.length, 1);
});

test('B walks away from anywhere', async () => { const c = machine([made('a')]); press(c, 'KeyB'); await open(c); press(c, 'KeyB'); press(c, 'Enter', 'KeyB'); c.pause(); press(c, 'KeyB'); assert.equal(c.left.length, 4); });

test('you carry on where you left off, or start afresh', async () => {
  const s = shelf(), g = made('a'), c = machine([g], new Store(() => s)); await open(c); press(c, 'Enter', 'Space', 'Space', 'Escape'); const again = machine([g], new Store(() => s)); await open(again); assert.deepEqual(again.buttons.map(b => b.id), ['resume', 'new', 'menu']); press(again, 'Enter'); assert.equal(again.game.score, 2);
  await open(again); press(again, 'ArrowRight', 'Enter'); assert.equal(again.game.score, 0); assert.equal(again.store.game('a').best, 2);
});

test('it pauses, letting go of every key, and R asks before it starts again', async () => {
  const g = made('a'), c = machine([g]); await open(c); press(c, 'Enter', 'Space'); c.key('ArrowLeft', true); c.pause(); assert.equal(c.at, 'pause'); assert.ok(g.log.some(l => l[0] === 'release')); const n = g.log.length; c.step(0.1); c.key('ArrowLeft', false); assert.equal(g.log.length, n, 'nothing reaches a paused game');
  press(c, 'KeyP'); assert.equal(c.at, 'play'); press(c, 'KeyR'); assert.equal(c.at, 'pause'); assert.equal(c.buttons[c.picked].id, 'again'); assert.equal(c.game.score, 1); press(c, 'KeyR'); assert.equal(c.at, 'play'); assert.equal(c.game.score, 0);
});

test('when a game ends its save goes, its score stays, and a hammered key doesn’t choose for you', async () => {
  const g = made('a'), c = machine([g]); await open(c); press(c, 'Enter', 'Space', 'Space', 'Space', 'KeyX'); c.step(0.016); assert.equal(c.at, 'over'); assert.equal(c.record, true); assert.deepEqual(c.store.game('a'), { save: null, best: 3 });
  press(c, 'Enter'); assert.equal(c.at, 'over'); c.step(1); press(c, 'Enter'); assert.equal(c.at, 'play'); press(c, 'Space', 'KeyX'); c.step(0.016); assert.equal(c.record, false); c.step(1); press(c, 'Escape'); assert.equal(c.at, 'menu'); assert.equal(c.store.game('a').best, 3);
});

test('it saves every few seconds by itself', async () => { const c = machine([made('a')]); await open(c); press(c, 'Enter', 'Space'); assert.equal(c.store.game('a').save.n, 0); for (let i = 0; i < 40; i++) c.step(0.1); assert.equal(c.store.game('a').save.n, 1); });

test('the game gets the pointer, and drags that go off the edge, but never half a click', async () => {
  const g = made('a'), c = machine([g]), got = () => g.log.filter(l => l[0] === 'pointer').map(l => l[1]).join(' '); await open(c); const b = c.buttons[0]; click(c, b); assert.equal(c.at, 'play'); assert.equal(got(), '');
  c.pointer('up', 5, 5, 0); c.pointer('down', 0, 5, 0, true); assert.equal(got(), ''); c.pointer('down', 5, 5, 0); c.pointer('move', 640, 5, 0, true); c.pointer('up', 640, 5, 0, true); c.pointer('move', 640, 5, 0, true); c.pointer('double', 5, 5, 0); assert.equal(got(), 'down move up double');
});

test('sound: off means off, and a paused game is quiet', async () => { let n = 0; const c = machine([made('a')], undefined, { sound: () => n++ }); await open(c); press(c, 'Enter'); n = 0; press(c, 'Space'); assert.equal(n, 1); press(c, 'KeyM', 'Space'); assert.equal(n, 1); });

test('a game that won’t load, isn’t a game, or throws is out of order, and the rest still work', async t => {
  quiet(t); const boom = () => { throw new Error('bang'); }; const tries = [];
  const c = machine([made('gone', { load: async n => { tries.push(n); throw new Error('404'); } }), made('empty', { load: async () => ({}) }), made('create', { spec: { create: boom } }), ...['step', 'draw', 'key', 'pointer', 'save', 'release'].map(k => made(k, { game: () => ({ [k]: boom }) })), made('fine')]);
  await open(c, 0); assert.equal(c.at, 'broken'); assert.ok(c.draw(paper())); press(c, 'Enter'); await settle(); assert.deepEqual(tries, [0, 1], 'the second try is a new address'); await open(c, 1); assert.equal(c.at, 'broken');
  for (let i = 2; i < 9; i++) { await open(c, i); assert.equal(c.at, 'ready'); press(c, 'Enter'); if (c.at === 'play') { press(c, 'Space'); c.pointer('down', 5, 5, 0); c.step(0.016); if (!c.draw(paper())) c.draw(paper()); c.pause(); } assert.equal(c.at, 'broken', c.games[i].id); assert.ok(c.out.has(c.games[i].id)); press(c, 'Escape'); assert.equal(c.at, 'menu'); assert.ok(c.draw(paper())); }
  await open(c, 9); press(c, 'Enter'); assert.equal(c.at, 'play'); press(c, 'KeyB'); assert.equal(c.left.length, 1);
});

test('a save the game chokes on gives you a new game', async t => { quiet(t); const store = new Store(() => shelf('{"games":{"a":{"save":{"v":0},"best":3}}}')), g = made('a', { game: (_, save) => { if (save) throw new Error('old'); return {}; } }), c = machine([g], store); await open(c); press(c, 'Enter'); assert.equal(c.at, 'play'); assert.equal(c.game.score, 0); });

test('leaving while a game is loading doesn’t bring it up later', async () => { let done; const g = made('a'), c = machine([{ ...g, load: () => new Promise(r => { done = r; }) }]); press(c, 'Enter'); assert.equal(c.at, 'loading'); press(c, 'Escape'); done({ default: {} }); await settle(); assert.equal(c.at, 'menu'); });

test('every page can be painted', async () => {
  const c = machine([made('a')]), p = paper(); c.draw(p); c.attract(p, 1); press(c, 'Enter'); c.draw(p); await settle(); c.draw(p); press(c, 'Enter'); c.draw(p); c.pause(); c.draw(p); c.carryOn(); c.draw(p); press(c, 'KeyX'); c.step(1); c.draw(p); c.step(1); assert.ok(c.draw(p));
});

test('all six games are listed, with a picture', () => { assert.deepEqual(GAMES.map(g => g.id), ['snake', 'invaders', 'climber', 'blocks', 'solitaire', 'pinball']); for (const g of GAMES) assert.ok(g.art.length === 10 && g.art.every(r => r.length === 10), g.id); });
