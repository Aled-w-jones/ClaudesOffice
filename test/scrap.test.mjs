// Deleting a project and making it again, with a pretend VS Code and a pretend Recycle Bin. Run with: npm test.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { IN_USE, mark } from '../server/bin.mjs';
import { NEW } from '../server/sorter.mjs';
import { setUp, wait } from './boards.mjs';

const start = () => {
  const x = setUp({ sessions: [] }), home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'scrap & co-'))), projects = path.join(home, 'projects'), bin = path.join(home, 'bin'); for (const d of [projects, bin]) fs.mkdirSync(d); const binned = [], fake = async root => { fs.renameSync(root, path.join(bin, `${binned.length}`)); binned.push(root); };
  const ready = b => { Object.assign(b.maker, { bin: fake, editor: { hasClaude: true, open: async () => {}, start: async () => {}, close() {} }, git: async r => { fs.mkdirSync(path.join(r, '.git')); } }); return b; }; ready(x.board);
  const until = async (id, b = x.board) => { for (let i = 0; i < 500; i++) { if (b.view(NEW).ideas.find(y => y.id === id)?.state === 'check') return; await wait(10); } assert.fail('never sorted'); }, act = (what, more) => x.board.act({ do: what, ...more });
  const make = async (name = 'tea shop', tasks = true) => { const { idea } = x.board.add({ board: NEW, text: 'A bot that learns' }); await until(idea); if (tasks) x.board.keep({ board: NEW, idea, tasks: x.board.view(NEW).ideas.find(i => i.id === idea).split }); const r = await act('create', { idea, name, place: projects }); assert.equal(r.failed, ''); return { idea, board: r.board, root: r.root }; };
  return { ...x, home, projects, binned, fake, ready, until, act, make, on: id => x.board.view(NEW).ideas.find(i => i.id === id), done: () => { x.done(); fs.rmSync(home, { recursive: true, force: true, maxRetries: 20, retryDelay: 50 }); } };
};
const left = (x, p) => [fs.existsSync(p.root), x.board.kin(p.board).length, x.office.waiting.size, !!x.on(p.idea)];

test('Delete project: you are told all that would go, then it all goes, and the name can be used again', async () => {
  const x = start(), p = await x.make(); x.board.act({ do: 'open', board: p.board, title: 'Bugs' }); const other = await x.make('Another'); x.office.dismiss([...x.office.waiting.values()].find(w => w.project === 'Another').id); const before = JSON.stringify([...x.board.boards.values()]);
  assert.deepEqual(x.act('scrapping', { idea: p.idea }), { ok: true, name: 'tea shop', path: p.root, there: true, mine: true, leave: '', boards: 2, tasks: 2, floor: true, open: false }); assert.equal(JSON.stringify([...x.board.boards.values()]), before); assert.deepEqual(left(x, p), [true, 2, 1, true]);
  const r = await x.act('scrap', { idea: p.idea, folder: true }); assert.equal(r.why, undefined); assert.deepEqual(x.binned, [p.root]); assert.deepEqual(left(x, p), [false, 0, 0, false]); assert.ok(fs.existsSync(other.root)); assert.ok(x.on(other.idea).started.board); assert.ok(!x.board.list().some(b => b.name.startsWith('tea'))); assert.equal(fs.readdirSync(x.board.saves).filter(f => f.includes('.deleted-')).length, 2, 'the boards are only put aside');
  assert.match((await x.act('scrap', { idea: p.idea, folder: true })).why, /isn’t on the master/); const again = await x.make(); assert.equal(again.root, p.root); assert.deepEqual(left(x, again), [true, 1, 1, true]); x.done();
});

test('Delete project: made again, its overview and tasks are a fresh idea, ready for Create project', async () => {
  const x = start(), p = await x.make(), [a] = x.board.view(p.board).tasks; x.board.move({ board: p.board, id: a.id, state: 'done' }); x.board.put({ board: p.board, title: 'Added since' }); const r = await x.act('scrap', { idea: p.idea, folder: true, again: true }); assert.ok(r.ok, r.why); assert.deepEqual(left(x, p), [false, 0, 0, true]);
  const i = x.on(p.idea), tasks = x.board.view(NEW).tasks; assert.ok(!i.started && !i.make && !i.spare); assert.equal(i.text, 'A bot that learns'); assert.equal(i.state, 'sorted'); assert.deepEqual(tasks.map(t => [t.title, t.state]), [['Add a basket', 'ready'], ['Pick the colour', 'ready']]); assert.deepEqual(tasks[1].after, [tasks[0].id]);
  const n = await x.act('create', { idea: p.idea, name: 'tea shop', place: x.projects }); assert.deepEqual([n.failed, n.root, n.board], ['', p.root, p.board]); assert.equal(x.board.view(n.board).tasks.length, 2); assert.equal(x.office.waiting.size, 1); const later = x.ready(new x.board.constructor({ office: x.office, dir: x.data, find: () => null })); assert.equal(later.view(NEW).ideas.length, 1); later.close(); x.done();
});

test('Delete project: a stuck idea, whose board and folder you deleted yourself', async () => {
  const x = start(), p = await x.make('tea shop', false); x.board.act({ do: 'close', board: p.board, sure: true }); fs.rmSync(p.root, { recursive: true }); x.office.dismiss([...x.office.waiting.keys()][0]); const w = x.act('scrapping', { idea: p.idea }); assert.deepEqual([w.there, w.mine, w.boards, w.floor], [false, false, 0, false]);
  assert.ok((await x.act('scrap', { idea: p.idea, folder: true, again: true })).ok); assert.deepEqual(x.binned, []); await x.until(p.idea); assert.equal(x.on(p.idea).split.length, 2, 'with no tasks left it is sorted afresh'); const n = await x.act('create', { idea: p.idea, name: 'tea shop', place: x.projects }); assert.equal(n.failed, ''); x.board.act({ do: 'close', board: n.board, sure: true }); assert.ok((await x.act('scrap', { idea: p.idea, folder: true })).ok); assert.equal(x.on(p.idea), undefined);
  const q = await x.make('Two'); assert.ok(x.act('drop', { board: NEW, idea: q.idea }).ok, 'an idea can still be deleted by itself'); assert.equal(x.board.kin(q.board).length, 1); x.done();
});

test('Delete project: you can keep the folder, and one the office didn’t make always stays', async () => {
  const x = start(), p = await x.make(); assert.ok((await x.act('scrap', { idea: p.idea, folder: false, again: true })).ok); assert.deepEqual(left(x, p), [true, 0, 0, true]); assert.match((await x.act('create', { idea: p.idea, name: 'tea shop', place: x.projects })).why, /already something called/);
  const stays = async (name, change, why) => { const q = await x.make(name); await change(q); const s = x.act('scrapping', { idea: q.idea }); assert.equal(s.mine, false, name); assert.match(s.leave, why, name); const n = x.binned.length, r = await x.act('scrap', { idea: q.idea, folder: true }); assert.match(r.why, /Nothing was deleted/, name); assert.equal(x.binned.length, n); assert.ok(x.on(q.idea)?.started); assert.ok((await x.act('scrap', { idea: q.idea })).ok); assert.ok(fs.existsSync(q.root), name); };
  await stays('Swapped', q => { fs.renameSync(q.root, `${q.root} old`); fs.mkdirSync(q.root); }, /can’t be sure/); await stays('Link', q => { fs.renameSync(q.root, `${q.root} old`); fs.symlinkSync(`${q.root} old`, q.root, 'junction'); }, /can’t be sure/); await stays('Lost', () => fs.rmSync(x.board.maker.made), /can’t be sure/);
  await stays('Parent', q => { const sub = path.join(q.root, 'inner'); fs.mkdirSync(path.join(sub, '.git'), { recursive: true }); x.send('SessionStart', { session_id: 'in', cwd: sub }); x.office.sessions.get('in').ended = true; }, /Something else/); x.board.maker.dir = path.join(x.projects, 'Data', 'inside'); await stays('Data', () => {}, /Something else/); assert.equal(mark(path.join(x.home, 'nope')), ''); x.done();
});

test('Delete project: not while Claude is there, and never for anything but a project on the master board', async () => {
  const x = start(), p = await x.make(); x.send('SessionStart', { session_id: 'n', cwd: p.root }); assert.equal(x.act('scrapping', { idea: p.idea }).open, true); assert.match((await x.act('scrap', { idea: p.idea, folder: true })).why, /Claude is still open/); assert.deepEqual([fs.existsSync(p.root), x.board.kin(p.board).length, !!x.on(p.idea)], [true, 1, true]);
  const { idea } = x.board.add({ board: NEW, text: 'Not started' }); for (const bad of [{}, { idea }, { idea: 'nope' }, { board: p.board }, { root: p.root }, { idea: { root: p.root } }, { path: p.root, folder: true }]) for (const what of ['scrapping', 'scrap']) assert.ok((await x.act(what, { folder: true, ...bad })).why, JSON.stringify(bad)); assert.deepEqual(x.binned, []);
  for (const f of ['look', 'chat', 'sorter', 'state']) assert.ok(!/bin\.mjs|scrap/.test(fs.readFileSync(new URL(`../server/${f}.mjs`, import.meta.url), 'utf8')), f); const code = fs.readFileSync(new URL('../server/bin.mjs', import.meta.url), 'utf8'); assert.ok(!/shell: true|exec\(|fs\.(rm|unlink|rmdir)/.test(code)); x.done();
});

test('Delete project: if a part fails you are told what went and what didn’t, and can press it again', async () => {
  const x = start(), p = await x.make(), { maker } = x.board; maker.bin = async () => { throw new Error(IN_USE); }; let r = await x.act('scrap', { idea: p.idea, folder: true, again: true }); assert.match(r.why, /^The folder couldn’t be moved.*VS Code.*Nothing was deleted\.$/); assert.deepEqual(left(x, p), [true, 1, 1, true]); maker.bin = async () => {}; assert.match((await x.act('scrap', { idea: p.idea, folder: true })).why, /still there/); maker.bin = x.fake;
  const { discard, change } = x.board; x.board.discard = () => ({ why: 'The board couldn’t be deleted.' }); r = await x.act('scrap', { idea: p.idea, folder: true, again: true }); assert.match(r.why, /couldn’t be deleted\. Already gone: its folder.*Recycle Bin.*press Delete again/); assert.deepEqual(left(x, p), [false, 1, 1, true]); x.board.discard = discard;
  x.board.change = function (id, fn) { return id === NEW && !this.kin(p.board).length ? { why: 'The disk is full.' } : change.call(this, id, fn); }; r = await x.act('scrap', { idea: p.idea, folder: true, again: true }); assert.match(r.why, /disk is full\. Already gone: its boards, its floor/); assert.ok(x.on(p.idea).started); assert.equal(x.on(p.idea).spare, undefined, 'the page isn’t given this'); x.board.change = change;
  assert.ok((await x.act('scrap', { idea: p.idea, folder: true, again: true })).ok); assert.equal(x.board.view(NEW).tasks.length, 2, 'its tasks were kept all along'); let go; const q = await x.make('Two'); maker.bin = async root => { await new Promise(f => { go = f; }); await x.fake(root); }; const one = x.act('scrap', { idea: q.idea, folder: true }); assert.match((await x.act('scrap', { idea: q.idea })).why, /already/); go(); assert.ok((await one).ok); x.done();
});
