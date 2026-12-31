// Making a project from an idea, with a pretend Claude program. Run with: npm test.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { Board, NEW, labelled } from '../server/board.mjs';
import { Chat, readAnswer, visible } from '../server/chat.mjs';
import { idOf } from '../server/board.mjs';
import { badName, checkPlace, nameFrom } from '../server/create.mjs';
import { describe as told, read, readTidy } from '../server/sorter.mjs';
import { Office } from '../server/state.mjs';
import { TWO, after, note, say, setUp, wait } from './boards.mjs';

const startUp = (more = {}) => { const x = setUp({ sessions: [], ...more }), home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'my projects & co-'))), opened = []; x.board.maker.editor = { hasClaude: true, open: async root => { opened.push([root]); }, start: async () => {}, close() {} }; const old = x.done; return { ...x, home, opened, done: () => { old(); fs.rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }); } }; };
const idea = async x => { const { idea } = x.board.add({ board: NEW, text: 'A shop with a basket in src/a.js' }); for (let i = 0; i < 500 && at(x, idea).state !== 'check'; i++) await wait(10); return idea; };
const at = (x, id, board = NEW) => x.board.view(board).ideas.find(i => i.id === id), copies = (b, root) => b.list().filter(y => y.root === root).flatMap(y => b.view(y.id).ideas), names = tasks => tasks.map(t => t.title);
const onMaster = (x, id, board = x.board) => { const i = board.view(NEW).ideas.find(y => y.id === id); assert.ok(i?.started, 'the idea stays, with its link'); assert.equal(i.state, 'sorted'); assert.ok(!i.make && !i.split && !i.drops); assert.deepEqual(board.view(NEW).tasks.filter(t => t.idea === id), [], 'its tasks are only on the project’s board'); return i; };
test('New project: names and places that won’t do are refused in plain words', () => {
  for (const bad of ['', '  ', 'a/b', 'a\\b', '..', '.git', 'CON', 'nul.txt', 'com1', 'a:b', 'why?', 'end.', 'end ', ' start', '-rf', 'x'.repeat(81), 'a\nb', 'a\u202eb', 5, null]) assert.ok(badName(bad), String(bad)); for (const good of ['Tea shop', 'tea-shop', "Bob's & co (2) 100%", 'Caffè 茶', 'console']) assert.equal(badName(good), '', good);
  assert.equal(nameFrom('Tea shop: 2/3 <b>'), 'Tea shop 2 3 b'); assert.equal(nameFrom('...'), 'New project'); assert.equal(nameFrom('CON'), 'New project'); assert.equal(badName(nameFrom('word '.repeat(40))), ''); for (const bad of ['', 'here', '../x', path.join(os.tmpdir(), 'not there'), '\\\\server\\share', 7]) assert.ok(checkPlace(bad).why, String(bad));
});

test('New project: a folder, a brief, git, its own board with its tasks, and opened in VS Code', async () => {
  const x = startUp(), { board, home, opened, done, send, office } = x, id = await idea(x), other = board.put({ board: NEW, title: 'Not part of it' }).id; board.keep({ board: NEW, idea: id, tasks: board.view(NEW).ideas[0].split }); const own = board.view(NEW).tasks.filter(t => t.idea === id); board.put({ board: NEW, id: other, after: [own[0].id] });
  const s = board.act({ do: 'suggest', idea: id }); assert.equal(s.name, 'A basket'); assert.ok(fs.existsSync(s.place)); assert.deepEqual(fs.readdirSync(home), [], 'nothing is made by asking');
  const r = await board.act({ do: 'create', idea: id, name: "Bob's tea & 100%", place: home }), root = path.join(home, "Bob's tea & 100%"); assert.equal(r.why, undefined); assert.deepEqual([r.ok, r.root, r.failed, r.board], [true, root, '', idOf(root)]); assert.deepEqual(fs.readdirSync(root).sort(), ['.git', 'BRIEF.md', 'CLAUDE.md']); assert.match(fs.readFileSync(path.join(root, 'BRIEF.md'), 'utf8'), /A shop with a basket in src\/a\.js/); assert.ok(!fs.readFileSync(path.join(root, '.git', 'config'), 'utf8').includes('remote')); assert.deepEqual(opened.map(o => o[0]), [root]);
  const b = board.view(r.board); assert.equal(b.name, "Bob's tea & 100%"); assert.equal(b.ideas[0].text, 'A shop with a basket in src/a.js'); assert.deepEqual(b.tasks.map(t => [t.title, t.idea, t.state]), own.map(t => [t.title, r.idea, 'ready'])); assert.deepEqual(b.tasks[1].after, [b.tasks[0].id]); assert.ok(!b.tasks[0].sent, 'never sent by itself');
  const kept = onMaster(x, id); assert.deepEqual([kept.title, kept.text, kept.started.board, kept.started.idea, kept.started.name], ['A basket', 'A shop with a basket in src/a.js', r.board, r.idea, "Bob's tea & 100%"]); for (const again of [{ do: 'suggest' }, { do: 'create', name: 'Twice', place: home }, { do: 'again', board: NEW }]) assert.match((await board.act({ ...again, idea: id })).why, /This is a project now/); assert.deepEqual(fs.readdirSync(home), ["Bob's tea & 100%"]); assert.deepEqual(board.view(NEW).tasks.map(t => [t.id, t.after]), [[other, []]]); send('SessionStart', { session_id: 'n', cwd: root }); assert.equal(board.ofFloor('n'), r.board, 'the new floor finds its board'); assert.equal(office.sessions.get('n').root, root);
  assert.equal(board.act({ do: 'suggest', idea: board.add({ board: NEW, text: 'Two' }).idea }).place, home, 'the last place is suggested next'); done();
});

test('New project: a folder that is there already is never touched', async () => {
  const x = startUp(), { board, home, opened, done } = x, id = await idea(x), root = path.join(home, 'Taken'); fs.mkdirSync(root); fs.writeFileSync(path.join(root, 'mine.txt'), 'mine'); assert.match((await board.act({ do: 'create', idea: id, name: 'Taken', place: home })).why, /already something called Taken/); fs.writeFileSync(path.join(home, 'afile'), ''); assert.ok((await board.act({ do: 'create', idea: id, name: 'afile', place: home })).why);
  assert.deepEqual(fs.readdirSync(root), ['mine.txt']); assert.equal(board.view(NEW).ideas[0].make, undefined, 'you can choose another'); assert.deepEqual(opened, []); for (const bad of [{ name: 'CON' }, { name: '..' }, { place: 'nowhere' }, { name: 'x'.repeat(80), place: `${home}${path.sep}.` , idea: 'zz' }]) assert.ok((await board.act({ do: 'create', idea: id, name: 'ok', place: home, ...bad })).why); assert.deepEqual(fs.readdirSync(home).sort(), ['Taken', 'afile'].sort()); done();
});

test('New project: if a step fails, what was made stays, you are told which, and the rest can be tried again', async () => {
  const x = startUp(), { board, home, opened, done, make } = x, id = await idea(x), { maker } = board, { git } = maker, { open } = maker.editor; maker.git = async () => { throw new Error('Git isn’t installed on this computer.'); }; let r = await board.act({ do: 'create', idea: id, name: 'Shop', place: home });
  assert.match(r.failed, /^Git couldn’t be set up. Git isn’t installed/); assert.equal(opened.length, 1, 'the rest still happens'); assert.ok(board.view(r.board).ideas[0].make.failed); fs.writeFileSync(path.join(r.root, 'BRIEF.md'), 'changed by me'); maker.git = git; r = await board.act({ do: 'again', board: r.board, idea: r.idea }); assert.equal(r.failed, ''); assert.ok(fs.existsSync(path.join(r.root, '.git'))); assert.equal(opened.length, 1, 'not opened twice'); assert.equal(fs.readFileSync(path.join(r.root, 'BRIEF.md'), 'utf8'), 'changed by me');
  const two = await idea(x), save = board.save; maker.editor.open = async () => { throw new Error('VS Code didn’t start.'); }; board.save = function (b) { return b.id !== NEW && b.name === 'Two' ? false : save.call(this, b); }; r = await board.act({ do: 'create', idea: two, name: 'Two', place: home }); assert.match(r.failed, /couldn’t be moved to the project’s own board/); assert.equal(r.board, NEW); assert.equal(at(x, two).text, 'A shop with a basket in src/a.js', 'the idea is safe'); assert.ok(!at(x, two).started); assert.ok(!board.list().some(b => b.name === 'Two')); assert.ok((await board.act({ do: 'create', idea: two, name: 'Three', place: home })).why);
  board.save = save; const later = make(); later.maker.editor = maker.editor; r = await later.act({ do: 'again', board: NEW, idea: two }); assert.match(r.failed, /couldn’t be opened in VS Code\. VS Code didn’t start/); onMaster(x, two, later); later.maker.editor.open = open; r = await later.act({ do: 'again', board: r.board, idea: r.idea }); assert.equal(r.failed, ''); assert.equal(later.view(r.board).ideas.length, 1); later.close(); done();
});

test('New project: only a click can start one', async () => {
  const x = startUp(), { board, home, done } = x, id = await idea(x); let made = 0; const { create } = board.maker; board.maker.create = function (...a) { made++; return create.apply(this, a); }; await after(x, { ...note({ id: 'new', title: 'x', updates: [{ kind: 'create', task: id, text: home }], tasks: [] }) }, 'create the project now', NEW); assert.equal(made, 0); assert.deepEqual(fs.readdirSync(home), []); for (const f of ['sorter', 'chat', 'look']) assert.ok(!/create\.mjs|maker/.test(fs.readFileSync(new URL(`../server/${f}.mjs`, import.meta.url), 'utf8'))); done();
});


test('New project: a folder or a brief that fails is tried again from the master board', async () => {
  const x = startUp(), { board, home, opened, done } = x, id = await idea(x), { mkdirSync } = fs, { maker } = board, { write } = maker, root = path.join(home, 'Shop'); fs.mkdirSync = (p, ...a) => { if (p === root) throw Object.assign(new Error('full'), { code: 'ENOSPC' }); return mkdirSync(p, ...a); };
  let r; try { r = await board.act({ do: 'create', idea: id, name: 'Shop', place: home }); } finally { fs.mkdirSync = mkdirSync; } assert.match(r.failed, /^The folder couldn’t be made. The disk is full/); assert.deepEqual([r.board, r.idea], [NEW, id]); assert.ok(!fs.existsSync(root));
  maker.write = () => { throw Object.assign(new Error('full'), { code: 'ENOSPC' }); }; r = await board.act({ do: 'again', board: r.board, idea: r.idea }); assert.match(r.failed, /^The brief couldn’t be written/); assert.equal(r.board, NEW); assert.equal(at(x, id).make.failed.step, 'files'); assert.deepEqual(copies(board, root), []); assert.deepEqual(opened, []);
  maker.write = write; r = await board.act({ do: 'again', board: r.board, idea: r.idea }); assert.deepEqual([r.ok, r.failed, r.board], [true, '', idOf(root)]); onMaster(x, id); assert.equal(opened.length, 1); assert.equal(copies(board, root).length, 1); done();
});

test('New project: if the master board can’t be saved, nothing is lost or doubled, and trying again finishes it', async () => {
  const x = startUp(), { board, home, opened, done } = x, id = await idea(x), root = path.join(home, 'Shop'), { save } = board; board.keep({ board: NEW, idea: id, tasks: at(x, id).split }); board.save = function (b) { return b.id === NEW && b.ideas.some(i => i.started) ? false : save.call(this, b); };
  let r = await board.act({ do: 'create', idea: id, name: 'Shop', place: home }); assert.match(r.failed, /couldn’t be moved.*couldn’t be saved/); assert.deepEqual([r.board, r.idea], [NEW, id]); assert.equal(board.view(NEW).tasks.length, 2, 'still here'); assert.deepEqual(opened, []);
  board.save = save; r = await board.act({ do: 'again', board: r.board, idea: r.idea }); assert.deepEqual([r.ok, r.failed, r.board], [true, '', idOf(root)]); onMaster(x, id); assert.equal(copies(board, root).length, 1); assert.deepEqual(names(board.view(r.board).tasks), ['Add a basket', 'Pick the colour']); assert.equal(opened.length, 1); done();
});

test('New project: cut short between the two saves, it is finished from either board', async () => {
  for (const from of ['master', 'project', 'late']) {
    const x = startUp(), { board, home, opened, done, make } = x, id = await idea(x), root = path.join(home, 'Shop'), { save } = board; if (from !== 'late') board.keep({ board: NEW, idea: id, tasks: at(x, id).split });
    let dead = false; board.save = function (b) { if (dead || (b.id === NEW && b.ideas.some(i => i.started))) { dead = true; return false; } return save.call(this, b); }; await board.act({ do: 'create', idea: id, name: 'Shop', place: home }); board.close();
    const later = make(); later.maker.editor = board.maker.editor; assert.ok(later.view(NEW).ideas.find(i => i.id === id).make); assert.equal(copies(later, root).length, 1); if (from === 'late') assert.ok(later.keep({ board: NEW, idea: id, tasks: later.view(NEW).ideas.find(i => i.id === id).split }).ok);
    const there = { board: idOf(root), idea: copies(later, root)[0].id }, r = await later.act({ do: 'again', ...(from === 'project' ? there : { board: NEW, idea: id }) }); assert.deepEqual([r.ok, r.failed, r.board, r.idea], [true, '', there.board, there.idea], from); onMaster(x, id, later); assert.equal(opened.length, 1);
    const b = later.view(r.board); assert.equal(b.ideas.length, 1); assert.equal(b.ideas[0].state, 'sorted'); assert.deepEqual(names(b.tasks), ['Add a basket', 'Pick the colour'], from); assert.deepEqual(b.tasks[1].after, [b.tasks[0].id]);
    const last = make(); onMaster(x, id, last); assert.equal(copies(last, root).length, 1); assert.equal(last.view(NEW).ideas.length, 1); last.close(); later.close(); done();
  }
});

test('New project: two ideas, one after the other, and one cut from a longer note', async () => {
  const x = startUp(), { board, home, opened, done } = x, one = await idea(x), two = await idea(x); for (const id of [one, two]) board.keep({ board: NEW, idea: id, tasks: at(x, id).split }); board.onIdea(NEW, two, i => { i.note = 'A shop with a basket in src/a.js. Also a secret other thing.'; });
  const a = await board.act({ do: 'create', idea: one, name: 'One', place: home }); assert.equal(board.view(NEW).tasks.length, 2, 'the other’s tasks are left alone'); assert.match((await board.act({ do: 'create', idea: two, name: 'One', place: home })).why, /already something called One/); const b = await board.act({ do: 'create', idea: two, name: 'Two', place: home });
  assert.deepEqual([a.failed, b.failed], ['', '']); assert.notEqual(a.board, b.board); assert.equal(onMaster(x, one).started.board, a.board); assert.equal(onMaster(x, two).started.board, b.board); assert.match(at(x, two).note, /secret/); for (const r of [a, b]) assert.equal(board.view(r.board).tasks.length, 2); assert.deepEqual(opened.map(o => path.basename(o[0])), ['One', 'Two']);
  const said = fs.readFileSync(path.join(b.root, 'BRIEF.md'), 'utf8'); assert.match(said, /part of a longer note/); assert.match(said, /A shop with a basket in src\/a\.js/); assert.ok(!said.includes('secret')); done();
});

test('New project: pressed again while it is being made, nothing is done twice', async () => {
  const x = startUp(), { board, home, opened, done } = x, id = await idea(x), { git } = board.maker; let go; board.maker.git = async root => { await new Promise(r => { go = r; }); return git(root); };
  const making = board.act({ do: 'create', idea: id, name: 'Shop', place: home }), { started } = onMaster(x, id); assert.match((await board.act({ do: 'again', board: started.board, idea: started.idea })).why, /being made already/); go(); assert.equal((await making).failed, ''); assert.equal(opened.length, 1); done();
});

test('New project: an idea that Claude couldn’t sort yet is sorted on the project’s own board', async () => {
  const x = startUp({ answer: { error: 'Out of tokens' }, again: [60_000] }), { board, home, says, done } = x, { idea: id } = board.add({ board: NEW, text: 'A shop with a basket in src/a.js' }); for (let i = 0; i < 500 && !at(x, id).why; i++) await wait(10); says(TWO);
  const r = await board.act({ do: 'create', idea: id, name: 'Shop', place: home }); assert.equal(r.failed, ''); for (let i = 0; i < 500 && at(x, r.idea, r.board).state !== 'check'; i++) await wait(10); assert.equal(at(x, r.idea, r.board).split.length, 2); onMaster(x, id); done();
});

test('New project: one the last version left half moved keeps the tasks you added since', async () => {
  const x = startUp(), i = await idea(x); let whole = x.board.change; x.board.change = function (id, fn) { return id === NEW && this.boards.size > 1 ? { why: 'No.' } : whole.call(this, id, fn); };
  await x.board.maker.create({ idea: i.id ?? i, name: 'Tea', place: x.home }); x.board.change = whole; const own = [...x.board.boards.values()].find(b => b.id !== NEW); assert.ok(own); for (const y of own.ideas) delete y.took; // it never noted what it had copied
  const id = x.board.view(NEW).ideas[0].id; assert.ok(x.board.keep({ board: NEW, idea: id, tasks: [{ title: 'Kept since' }] }).ok); const r = await x.board.maker.again({ board: NEW, idea: id }); assert.ok(r.ok, r.why); assert.deepEqual(x.board.view(r.board).tasks.map(t => t.title), ['Kept since']); assert.equal(x.board.view(NEW).tasks.length, 0); x.done();
});
