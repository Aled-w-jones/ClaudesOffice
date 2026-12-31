// The drawing boards: keeping, moving and sending. Run with: npm test. Nothing here spends tokens.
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

test('Board: a note is kept word for word, sorted, checked by you, and only then becomes tasks', async () => {
  const { board, shop, until, log, done, data, dir } = setUp(), text = '  Add a basket in src/a.js.\n\n@notes.txt <b>and</b> pick a colour  ', { idea } = board.add({ board: shop, text }); assert.equal(board.view(shop).ideas[0].text, text.trim());
  const i = await until(idea, 'check'); assert.equal(i.title, 'A basket'); assert.equal(i.text, text.trim()); assert.deepEqual(board.view(shop).tasks, [], 'nothing is a task yet'); assert.deepEqual(i.split[0].files, ['src/a.js'], 'only files the note names'); assert.deepEqual(i.split[1].after, ['n1']);
  const [{ args, text: told, cwd }] = log(); assert.equal(args[args.indexOf('--tools') + 1], ''); assert.ok(args.includes('--strict-mcp-config') && args.includes('--json-schema') && !args.includes('--mcp-config')); assert.ok(!args.join(' ').includes('basket'), 'never on the command line'); assert.equal(JSON.parse(told).note, text.trim()); assert.equal(fs.realpathSync(cwd), fs.realpathSync(path.join(data, 'sorting-room')));
  i.split[0].title = 'Add my basket'; const r = board.keep({ board: shop, idea, tasks: [...i.split, { title: '  ' }, { key: 'x', title: 'Extra', kind: 'nonsense', who: 'someone', state: 'done', after: ['n2', 'zz'] }] }); assert.ok(r.ok, r.why);
  const [a, b, c] = board.view(shop).tasks; assert.equal(a.title, 'Add my basket'); assert.deepEqual([a.idea, b.idea, c.idea], [idea, idea, idea]); assert.deepEqual(b.after, [a.id]); assert.deepEqual(c.after, [b.id]); assert.deepEqual([c.kind, c.who, c.state], ['feature', 'claude', 'done']); assert.equal(b.who, 'you');
  assert.ok(board.keep({ board: shop, idea, tasks: i.split }).why, 'not twice'); assert.equal(board.view(shop).tasks.length, 3); assert.ok(board.sort({ board: shop, idea }).why); assert.ok(!JSON.stringify(board.view(shop)).includes('Code'), 'the page isn’t told where the folder is'); assert.ok(dir); done();
});

test('Board: a note that can’t be placed stays, with a question, and can be reworded or made a task by hand', async () => {
  const { board, shop, until, says, done } = setUp({ answer: { title: 'Hmm', tasks: [], question: 'Which page?' } }), { idea } = board.add({ board: shop, text: 'make it nicer' }); let i = await until(idea, 'unsorted'); assert.equal(i.text, 'make it nicer'); assert.equal(i.question, 'Which page?');
  says(TWO); board.note({ board: shop, idea, text: 'make the basket nicer' }); i = await until(idea, 'check'); assert.equal(i.text, 'make the basket nicer'); assert.equal(i.question, '');
  says({ title: '', tasks: [], question: '' }); const two = board.add({ board: shop, text: 'Second' }).idea; i = await until(two, 'unsorted'); assert.ok(i.question && i.title === 'Second'); assert.ok(board.keep({ board: shop, idea: two, tasks: [{ title: 'Do the second' }] }).ok); assert.equal(board.view(shop).tasks[0].idea, two); done();
});

test('Board: nothing is lost when Claude can’t be reached, and it is tried again', async () => {
  const { board, shop, until, says, log, done } = setUp({ answer: { error: 'Not logged in' } }), { idea } = board.add({ board: shop, text: 'Add a basket' }); for (let i = 0; i < 300 && log().length < 3; i++) await wait(10);
  const i = board.view(shop).ideas[0]; assert.equal(i.text, 'Add a basket'); assert.match(i.why || 'signed out', /signed out/); assert.ok(log().length >= 3); says({ crash: true }); await wait(100); says({ wrong: true }); await wait(100); assert.equal(board.view(shop).ideas[0].text, 'Add a basket');
  says(TWO); assert.equal((await until(idea, 'check')).why, ''); says({ ...TWO, old: true }); const two = board.add({ board: shop, text: 'Another' }).idea; await until(two, 'check'); done();
});

test('Board: it survives a restart, even in the middle of sorting, and a damaged one is set aside', async () => {
  const { board, shop, says, make, office, has, data, log, done } = setUp(); await has(); says({ hang: true }); const n = log().length, { idea } = board.add({ board: shop, text: 'Half way' }); for (let i = 0; i < 300 && log().length === n; i++) await wait(10); board.close();
  const pid = log().at(-1).pid; for (let i = 0; i < 100; i++) { try { process.kill(pid, 0); await wait(20); } catch { break; } } assert.throws(() => process.kill(pid, 0), 'nothing is left running'); says(TWO);
  const again = make(); assert.equal(again.view(shop).tasks.length, 2); assert.equal(again.view(shop).ideas.find(i => i.id === idea).text, 'Half way'); for (let i = 0; i < 300 && again.view(shop).ideas.at(-1).state !== 'check'; i++) await wait(10); assert.equal(again.view(shop).ideas.at(-1).state, 'check'); again.close();
  const file = path.join(data, 'boards', `${shop}.json`); fs.writeFileSync(file, '{"id":'); const third = make(); assert.deepEqual(third.view(shop).tasks, []); assert.equal(fs.readdirSync(path.join(data, 'boards')).filter(f => f.includes('damaged')).length, 1); third.close(); assert.ok(office); done();
});

test('Board: if it can’t be saved, you are told and nothing changes', async () => {
  const { board, shop, data, done } = setUp(); fs.mkdirSync(data, { recursive: true }); fs.writeFileSync(path.join(data, 'boards'), 'in the way'); const r = board.add({ board: shop, text: 'Lost?' }); assert.match(r.why, /couldn’t be saved/); assert.deepEqual(board.view(shop).ideas, []); done();
});

test('Board: tasks can be added, changed, moved and deleted, and never wait for each other in a circle', async () => {
  const { board, shop, has, task, until, done } = setUp(), [a, b] = await has(), c = board.put({ board: shop, title: 'By hand', kind: 'chore', after: [b.id, 'zz'] }).id; assert.deepEqual(task(c).after, [b.id]); assert.equal(task(c).idea, null);
  assert.match(board.put({ board: shop, id: a.id, after: [c] }).why, /waiting for each other/); assert.ok(board.put({ board: shop, id: a.id, title: ' ' }).why); board.put({ board: shop, id: a.id, blocked: 'No key', sent: 1, idea: 'x' }); assert.equal(task(a.id).blocked, 'No key'); assert.equal(task(a.id).title, a.title); assert.equal(task(a.id).idea, a.idea); assert.equal(task(a.id).sent, undefined);
  board.move({ board: shop, id: c, state: 'ready', before: a.id }); assert.deepEqual(board.view(shop).tasks.map(t => t.id), [c, a.id, b.id]); board.move({ board: shop, id: c, state: 'done' }); assert.equal(task(c).state, 'done'); assert.ok(board.move({ board: shop, id: c, state: 'nowhere' }).why);
  board.remove({ board: shop, id: a.id }); assert.deepEqual(task(b.id).after, []); board.drop({ board: shop, idea: b.idea }); assert.deepEqual(board.view(shop).tasks.map(t => t.id), [c]); assert.deepEqual(board.view(shop).ideas, []);
  for (const bad of [null, {}, { do: 'close' }, { do: 'constructor' }, { do: 'add', board: '../x', text: 'x' }, { do: 'add', board: shop, text: 5 }, { do: 'add', board: shop, text: 'x'.repeat(16001) }, { do: 'put', board: shop, id: 'zz', title: 'x' }]) assert.ok(board.act(bad).why);
  const { idea } = board.act({ do: 'add', board: shop, text: 'Mine', from: 'consultant', key: 'k' }); assert.equal(board.view(shop).ideas[0].from, 'you', 'the page can’t say who wrote it'); await until(idea, 'check'); done();
});

test('Board: a task goes to a session with its overview, says where it came from, and ends in To check, never Done', async () => {
  const { board, shop, has, task, send, office, done } = setUp(), [a, b] = await has(); assert.ok(board.send({ board: shop, id: b.id, floor: 'nobody' }).why); assert.ok(board.send({ board: shop, id: b.id, floor: 's1' }).ok); assert.equal(task(b.id).sent.state, 'waiting'); assert.equal(task(b.id).state, 'ready'); assert.match(board.send({ board: shop, id: b.id, floor: 's1' }).why, /on its way/);
  const r = send('PostToolUse', { tool_name: 'Read', tool_use_id: 'r', tool_input: {} }).hookSpecificOutput.additionalContext;
  assert.match(r, /^This was passed on from the drawing board/); assert.doesNotMatch(r, /The user typed this|Consultant's room/); assert.match(r, /not typed to you by the user/); assert.match(r, /Task: Pick the colour/); assert.match(r, /aren't finished yet: Add a basket/); assert.match(r, /what the user typed on the board/); assert.match(r, /A basket in src\/a\.js$/);
  assert.equal(task(b.id).state, 'doing'); assert.equal(task(b.id).sent.state, 'working'); assert.match(office.view('s1').main.job, /^Task from the drawing board: Pick the colour/); assert.ok(board.send({ board: shop, id: b.id, floor: 's1' }).why); send('Stop', {}); assert.equal(task(b.id).state, 'check'); assert.equal(task(b.id).sent.state, 'over'); assert.equal(task(b.id).sent.why, '');
  board.move({ board: shop, id: b.id, state: 'done' }); assert.ok(board.send({ board: shop, id: b.id, floor: 's1' }).why, 'done is done');
  board.send({ board: shop, id: a.id, floor: 's1' }); assert.ok(board.recall({ board: shop, id: a.id }).ok); assert.equal(task(a.id).sent, undefined); assert.equal(send('PostToolUse', { tool_name: 'Read', tool_use_id: 'r2', tool_input: {} }), null, 'taken back');
  board.send({ board: shop, id: a.id, floor: 's1' }); send('SessionEnd', {}); assert.equal(task(a.id).sent.state, 'failed'); assert.equal(task(a.id).state, 'ready'); done();
});

test('board: a task waiting for a chat that leaves the list does not turn up when it comes back', async () => {
  const { board, shop, has, task, send, office, done } = setUp(), [a] = await has(), s = office.sessions.get('s1'); assert.ok(board.send({ board: shop, id: a.id, floor: 's1' }).ok); assert.equal(s.notes[0].status, 'waiting');
  office.hide(s); assert.ok(office.hidden.has('s1')); assert.equal(task(a.id).sent.state, 'failed'); assert.match(task(a.id).sent.why, /closed before/); assert.equal(s.notes.length, 0, 'taken back');
  const back = send('UserPromptSubmit', { prompt: 'Back again' }); assert.ok(office.sessions.has('s1')); assert.ok(!JSON.stringify(back ?? '').includes(a.title)); assert.equal(send('PostToolUse', { tool_name: 'Read', tool_use_id: 'r', tool_input: {} }), null); done();
});

test('Board: through the mod it is followed too, and you can finish it yourself first', async () => {
  const { board, shop, has, task, send, office, done } = setUp(), [a, b] = await has(); let got; office.listen('s1', 'mod', n => { got = n; }); board.send({ board: shop, id: a.id, floor: 's1' }); assert.match(got.text, /^\[Passed on from the drawing board/); send('UserPromptSubmit', { prompt: got.text }); assert.equal(task(a.id).state, 'doing');
  board.move({ board: shop, id: a.id, state: 'done' }); send('Stop', {}); assert.equal(task(a.id).state, 'done', 'left where you put it'); office.listen('s1', 'mod', n => { got = n; }); board.send({ board: shop, id: b.id, floor: 's1' }); send('UserPromptSubmit', { prompt: got.text }); send('SessionEnd', {}); assert.equal(task(b.id).state, 'check'); assert.match(task(b.id).sent.why, /closed/); done();
});

test('Board: one for each project, kept when its sessions close, and the master for new projects', async () => {
  const { board, shop, has, send, done } = setUp({ sessions: ['s1', 'other'] }); await has(); send('SessionStart', { session_id: 's9' }); let l = board.list(); assert.deepEqual(l.map(b => b.name), ['Master board', 'other', 'shop']); assert.deepEqual(l[2].floors, ['s1', 's9']); assert.equal(l[2].tasks, 2);
  for (const id of ['s1', 's9', 'other']) send('SessionEnd', { session_id: id }); l = board.list(); assert.deepEqual(l.map(b => b.name), ['Master board', 'shop']); assert.deepEqual(l[1].floors, []); assert.equal(board.view(shop).tasks.length, 2); assert.ok(board.put({ board: NEW, title: 'Start a shop' }).ok); assert.equal(board.view(NEW).tasks.length, 1); assert.equal(board.view('nope'), null); done();
});

test('Board: one saved by the version before still opens', async () => {
  const { board, shop, make, has, data, done } = setUp(); const [a] = await has(), file = path.join(data, 'boards', `${shop}.json`), b = JSON.parse(fs.readFileSync(file, 'utf8')); for (const i of b.ideas) for (const k of ['drops', 'again', 'goes', 'did', 'left', 'seen']) delete i[k]; for (const t of b.tasks) delete t.v; delete b.gone; fs.writeFileSync(file, JSON.stringify(b));
  const again = make(); assert.equal(again.view(shop).tasks.length, 2); assert.ok(again.move({ board: shop, id: a.id, state: 'done' }).ok); assert.ok(again.remove({ board: shop, id: a.id }).ok); again.close(); board.close(); done();
});

// ---- one master board, and several boards in a project

const onDisk = (x, id) => JSON.parse(fs.readFileSync(path.join(x.data, 'boards', `${id}.json`), 'utf8')), files = x => fs.readdirSync(path.join(x.data, 'boards')), names = b => b.list().map(l => l.name), busy = async (x, n) => { for (let i = 0; i < 500 && x.log().length <= n; i++) await wait(10); assert.ok(x.log().length > n); };
const free = async (x, b = x.board) => { for (let i = 0; i < 500 && b.busy; i++) await wait(10); assert.ok(!b.busy); }, part = (title, words, ...tasks) => ({ id: 'new', title, words, updates: [], tasks: tasks.map(t => ({ ...TWO.tasks[0], title: t, files: [] })) });
/** Files as the version before kept them: a master with its old name, and a project made from an idea that had left it. */
const oldFiles = x => {
  const idea = (id, more) => ({ id, title: id, named: false, text: `Words of ${id}`, from: 'you', key: '', t: 1700000000000, state: 'sorted', tries: 0, why: '', question: '', split: null, drops: null, again: false, ...more }), task = (id, more) => ({ id, idea: null, title: `Task ${id}`, kind: 'bug', who: 'claude', done: '', files: [], after: [], blocked: '', state: 'ready', t: 1700000000001, ...more });
  const root = 'C:\\Code\\tea', id = idOf(root), master = { id: 'new', name: 'New projects', root: '', rev: 4, no: 7, ideas: [idea('i6', { state: 'check', split: [{ key: 'n1', title: 'Yes', after: [], files: [] }] }), idea('i7', { state: 'unsorted', question: 'What?' })], tasks: [task('t2', { idea: 'i6' })], gone: ['Old'] };
  const tea = { id, name: 'tea', root, rev: 9, no: 5, ideas: [idea('i1', { title: 'Tea shop', key: 'new i3 1700000000000', seen: true }), idea('i5', { key: 'm12' })], tasks: [task('t2', { idea: 'i1' }), task('t3', { state: 'done', after: ['t2'] })] };
  fs.mkdirSync(path.join(x.data, 'boards'), { recursive: true }); for (const b of [master, tea]) fs.writeFileSync(path.join(x.data, 'boards', `${b.id}.json`), JSON.stringify(b)); return { id, root, master, tea };
};

test('Boards: files from before open with every word kept, and each project gets its link on the master back, once', () => {
  const x = setUp({ sessions: [] }), { id, root, master, tea } = oldFiles(x), was = fs.readFileSync(path.join(x.data, 'boards', `${id}.json`), 'utf8'), b = x.make();
  assert.equal(fs.readFileSync(path.join(x.data, 'boards', `${id}.json`), 'utf8'), was, 'a project’s file isn’t touched'); assert.equal(JSON.stringify(b.boards.get(id).ideas), JSON.stringify(tea.ideas)); assert.equal(JSON.stringify(b.boards.get(id).tasks), JSON.stringify(tea.tasks));
  const m = onDisk(x, NEW); assert.equal(m.layout, 2); assert.equal(JSON.stringify(m.ideas.slice(0, 2)), JSON.stringify(master.ideas)); assert.equal(JSON.stringify(m.tasks), JSON.stringify(master.tasks)); assert.deepEqual(m.gone, ['Old']); const [link, ...none] = m.ideas.slice(2); assert.deepEqual(none, []);
  assert.deepEqual([link.id, link.title, link.text, link.state, link.seen, link.started], ['i8', 'Tea shop', 'Words of i1', 'sorted', true, { board: id, idea: 'i1', name: 'tea', root, t: 1700000000000 }]); assert.deepEqual(b.list().map(l => [l.name, l.project, l.title, l.first, l.master, l.ideas, l.tasks]), [['Master board', 'Master board', '', true, true, 2, 1], ['tea', 'tea', 'Main', true, false, 2, 1]]);
  const once = fs.readFileSync(path.join(x.data, 'boards', 'new.json'), 'utf8'), two = x.make(); assert.equal(fs.readFileSync(path.join(x.data, 'boards', 'new.json'), 'utf8'), once, 'twice changes nothing');
  assert.deepEqual(two.view(NEW).ideas[2].started, { board: id, idea: 'i1', name: 'tea', t: 1700000000000 }); for (const no of [two.note({ board: NEW, idea: 'i8', text: 'x' }), two.sort({ board: NEW, idea: 'i8' }), two.keep({ board: NEW, idea: 'i8', tasks: [{ title: 'x' }] }), two.undo({ board: NEW, idea: 'i8' })]) assert.match(no.why, /This is a project now/);
  assert.ok(two.drop({ board: NEW, idea: 'i8' }).ok); assert.equal(JSON.stringify(two.boards.get(id).tasks), JSON.stringify(tea.tasks), 'only the link goes'); const three = x.make(); assert.equal(three.view(NEW).ideas.length, 2, 'and it stays gone'); for (const y of [b, two, three]) y.close(); x.done();
});

test('Boards: links come back without a master file too, never beside an idea that was cut short, and a failed save changes nothing', () => {
  const x = setUp({ sessions: [] }), { id, master } = oldFiles(x), full = path.join(x.data, 'boards', 'new.json'); fs.rmSync(full); fs.mkdirSync(`${full}.part`); const no = x.make(); assert.deepEqual(no.view(NEW).ideas, []); assert.ok(!fs.existsSync(full)); fs.rmdirSync(`${full}.part`); assert.ok(no.put({ board: NEW, title: 'Mine' }).ok); no.close();
  const yes = x.make(); assert.deepEqual([yes.view(NEW).ideas.map(i => i.title), yes.view(NEW).tasks.length], [['Tea shop'], 1], 'tried again next time'); yes.close();
  fs.writeFileSync(full, JSON.stringify({ ...master, ideas: [{ ...master.ideas[0], id: 'i3', make: { name: 'tea', root: 'C:\\Code\\tea', did: ['folder', 'files'], failed: null } }] })); const cut = x.make(); assert.deepEqual(cut.view(NEW).ideas.map(i => [i.id, i.started]), [['i3', undefined]]); assert.ok(!JSON.stringify(cut.view(NEW)).includes('Code')); assert.equal(onDisk(x, NEW).layout, 2); assert.equal(cut.home('C:\\Code\\tea'), id); cut.close(); x.done();
});

test('Boards: a project can have several, each with a name of its own', async () => {
  const x = setUp({ sessions: ['s1', 'other'] }), { board, shop, make } = x, told = []; board.on('board', b => told.push(b)); assert.deepEqual(names(board), ['Master board', 'other', 'shop']); const r = board.act({ do: 'open', board: shop, title: '  Admin   side ' }); assert.ok(r.ok, r.why); assert.match(r.board, new RegExp(`^${shop}[0-9a-f]{8}$`));
  assert.ok(files(x).includes(`${shop}.json`), 'the first one is saved as well'); assert.deepEqual(names(board), ['Master board', 'other', 'shop / Main', 'shop / Admin side']); assert.deepEqual(board.list().slice(2).map(l => [l.project, l.title, l.first, l.floors]), [['shop', 'Main', true, ['s1']], ['shop', 'Admin side', false, ['s1']]]); assert.ok(told.some(b => b.id === shop && b.name === 'shop / Main') && told.some(b => b.id === r.board));
  for (const title of ['', '  ', 5, undefined, 'x'.repeat(41), 'MAIN', 'admin SIDE']) assert.ok(board.act({ do: 'open', board: shop, title }).why, String(title)); assert.match(board.act({ do: 'open', board: NEW, title: 'x' }).why, /only one master/); assert.ok(board.act({ do: 'open', board: 'zz', title: 'x' }).why); assert.ok(board.act({ do: 'open', board: board.ofFloor('other'), title: 'Admin side' }).ok, 'another project may use the name');
  assert.ok(board.act({ do: 'rename', board: r.board, title: 'main' }).why); assert.ok(board.act({ do: 'rename', board: r.board, title: 'Admin Side' }).ok); assert.ok(board.act({ do: 'rename', board: shop, title: 'Front' }).ok); assert.ok(board.act({ do: 'rename', board: NEW, title: 'x' }).why); assert.ok(board.act({ do: 'open', board: shop, title: 'Main' }).ok, 'free now');
  const v = board.view(r.board); assert.deepEqual([v.name, v.project, v.title, v.master, board.view(NEW).master], ['shop / Admin Side', 'shop', 'Admin Side', false, true]); assert.deepEqual(board.siblings(r.board).map(b => b.title), ['Front', 'Admin Side', 'Main']); assert.deepEqual(board.siblings(NEW).map(b => b.id), [NEW]); assert.equal(board.ofFloor('s1'), shop);
  const again = make(); assert.deepEqual(names(again), names(board)); again.close(); x.done();
});

test('Boards: names never clash, even when two folders or a board and a project share one', () => {
  const x = setUp({ sessions: ['s1', 'shop (2)', 'shop', 'Master board'] }), { board, shop, send } = x; send('SessionStart', { session_id: 'far', cwd: 'C:\\Other\\shop' }); send('SessionStart', { session_id: 'odd', cwd: 'C:\\Other\\Shop (2)' }); board.open({ board: shop, title: 'Admin' }); const all = names(board); assert.equal(new Set(all.map(n => n.toLowerCase())).size, all.length, all.join()); assert.equal(all[0], 'Master board'); assert.equal(new Set(board.list().map(b => b.project)).size, all.length - 1);
  const was = board.view(shop).project; send('SessionEnd', { session_id: 's1' }); send('SessionEnd', { session_id: 'shop' }); assert.ok(board.view(shop).project.startsWith('shop')); assert.equal(typeof was, 'string'); x.done();
});

test('Boards: deleting one asks first if anything is left on it, keeps the file, and never brings it back', async () => {
  const x = setUp(), { board, shop, send, make, office } = x, two = board.open({ board: shop, title: 'Two' }).board, told = []; board.on('board', b => told.push(b)); assert.ok(board.act({ do: 'close', board: NEW, sure: true }).why); assert.ok(board.act({ do: 'close', board: 'zz', sure: true }).why);
  const a = board.put({ board: shop, title: 'Words of mine' }).id; board.put({ board: shop, title: 'Second' }); board.send({ board: shop, id: a, floor: 's1' }); const no = board.act({ do: 'close', board: shop, sure: 'yes' }); assert.equal(no.ask, true); assert.match(no.why, /2 unfinished tasks/); assert.equal(board.view(shop).tasks.length, 2);
  const save = fs.renameSync; fs.renameSync = () => { throw new Error('no'); }; try { assert.match(board.act({ do: 'close', board: shop, sure: true }).why, /nothing was changed/); } finally { fs.renameSync = save; } assert.equal(board.view(shop).tasks.length, 2); assert.equal(office.sessions.get('s1').notes.length, 1);
  assert.ok(board.act({ do: 'close', board: shop, sure: true }).ok); assert.deepEqual(told.find(b => b.deleted), { id: shop, deleted: true }); assert.equal(told.at(-1).name, 'shop', 'the one that is left has its short name again'); assert.equal(office.sessions.get('s1').notes.length, 0, 'taken back'); const kept = files(x).find(f => /\.json\.deleted-[0-9a-f]{8}$/.test(f)); assert.match(fs.readFileSync(path.join(x.data, 'boards', kept), 'utf8'), /Words of mine/);
  for (const b of [board, make()]) { assert.deepEqual(names(b), ['Master board', 'shop']); assert.equal(b.view(shop), null); assert.ok(b.add({ board: shop, text: 'x' }).why); assert.equal(b.ofFloor('s1'), two); assert.equal(b.home('C:\\Code\\shop'), two); if (b !== board) b.close(); }
  assert.ok(board.act({ do: 'close', board: two }).ok, 'nothing on it, so nothing to ask'); assert.deepEqual(board.list().map(b => b.id), [NEW, shop]); assert.deepEqual(board.view(shop).tasks, [], 'an empty one to start from'); assert.match(board.act({ do: 'close', board: shop, sure: true }).why, /nothing on this board/); send('SessionEnd', {}); assert.deepEqual(names(board), ['Master board']); x.done();
});

test('Boards: a task sent from a second board is followed there, and so is Undo', async () => {
  const x = setUp(), { board, shop, send, make } = x, two = board.open({ board: shop, title: 'Two' }).board, t = b => board.view(b).tasks[0], a = board.put({ board: shop, title: 'Mine' }).id, b = board.put({ board: two, title: 'Yours' }).id; assert.equal(a, b, 'the same id on both'); assert.ok(board.send({ board: two, id: b, floor: 's1' }).ok);
  send('PostToolUse', { tool_name: 'Read', tool_use_id: 'r', tool_input: {} }); assert.deepEqual([t(two).state, t(two).sent.state, t(shop).state, t(shop).sent], ['doing', 'working', 'ready', undefined]); send('Stop', {}); assert.deepEqual([t(two).state, t(shop).state], ['check', 'ready']);
  board.send({ board: two, id: b, floor: 's1' }); assert.ok(board.recall({ board: two, id: b }).ok); assert.equal(t(two).sent, undefined);
  const i = await after(x, note(say('shop / Two', [['done', b]])), 'yours is done', two); assert.deepEqual([t(two).state, t(shop).state, i.state], ['done', 'ready', 'sorted']); const rows = JSON.parse(x.log().at(-1).text).projects; assert.deepEqual(rows.map(r => [r.project, r.board]), [['shop', 'Two'], ['Ideas for new projects', ''], ['shop', 'Main']]); assert.ok(board.undo({ board: two, idea: i.id }).ok); assert.deepEqual([t(two).state, t(shop).state], ['check', 'ready']);
  const j = await after(x, note(say('shop / Main', [['doing', a]])), 'on mine now', two); assert.deepEqual([j.state, j.to], ['moved', [{ board: shop, name: 'shop / Main' }]]); board.rename({ board: shop, title: 'Front' }); assert.equal(board.view(two).ideas.find(k => k.id === j.id).to[0].name, 'shop / Front');
  x.says({ finished: [], doubles: [], tasks: [{ ...TWO.tasks[0], title: 'mine', note: i.id }], order: [] }); const tidy = board.tidy({ board: two }).idea; for (let n = 0; n < 500 && board.view(two).ideas.find(k => k.id === tidy).state !== 'sorted'; n++) await wait(10); assert.deepEqual(JSON.parse(x.log().at(-1).text).other_boards, [{ board: 'Front', tasks: ['Mine'] }]); assert.equal(board.view(two).ideas.find(k => k.id === tidy).state, 'sorted', 'what the other board has isn’t suggested'); assert.match(board.tidy({ board: NEW }).why, /master/); const later = make(); assert.equal(later.view(two).tasks[0].state, 'check'); later.close(); x.done();
});

test('Boards: a note with two new projects becomes two ideas, each with its own words and the whole note', async () => {
  const x = setUp(), { board, shop } = x, text = 'I want a chess app.\nAlso a recipe site, and it’s for Mum.', two = note(part('Chess app', 'I want a chess app.', 'Build a board'), part('Recipe site', 'a recipe site', 'List recipes')), brief = () => board.view(NEW).ideas.map(i => [i.title, i.text, i.note, i.state, i.split.map(t => t.title)]), both = [['Chess app', 'I want a chess app.', text, 'check', ['Build a board']], ['Recipe site', 'a recipe site', text, 'check', ['List recipes']]];
  await after(x, two, text, NEW); await free(x); assert.deepEqual(brief(), both, 'the first takes the note’s own place'); for (const i of board.view(NEW).ideas) board.drop({ board: NEW, idea: i.id });
  const save = board.save; let fail = 2; board.save = function (b) { return b.id === shop && b.ideas.some(i => i.state === 'moved') && fail-- > 0 ? false : save.call(this, b); }; const i = await after(x, two, text); assert.equal(i.state, 'moved'); assert.equal(i.text, text); assert.ok(x.log().length >= 4, 'it was tried again'); assert.deepEqual(brief(), both, 'but nothing is there twice'); assert.equal(i.to.length, 1); board.save = save; for (const k of board.view(NEW).ideas) board.drop({ board: NEW, idea: k.id });
  await after(x, note(part('Chess app', 'I want a chess app.', 'Build a board')), text, NEW); assert.deepEqual(board.view(NEW).ideas.map(k => [k.title, k.text, k.note]), [['Chess app', text, undefined]], 'one idea keeps the whole note'); board.drop({ board: NEW, idea: board.view(NEW).ideas[0].id });
  await after(x, { ...two, projects: [part('Chess app', 'made up', 'Build a board'), two.projects[1]], leftover: 'it’s for Mum', question: 'What is?' }, text, NEW); assert.deepEqual(board.view(NEW).ideas.map(k => [k.text, k.note, k.state]), [[text, undefined, 'check'], ['a recipe site', text, 'check'], ['it’s for Mum', text, 'unsorted']]);
  const again = board.view(NEW).ideas[1]; x.says(note(part('Recipe site', '', 'List recipes'))); board.note({ board: NEW, idea: again.id, text: 'a recipe site with pictures' }); await free(x); assert.ok(board.view(NEW).ideas.some(k => k.text === 'a recipe site with pictures' && k.note === text)); x.done();
});

test('Boards: deleting a board while a note is being sorted stops it, or has him look again without it', async () => {
  const x = setUp(), { board, shop, says, log, dir } = x, two = board.open({ board: shop, title: 'Two' }).board, go = path.join(dir, 'go'); board.put({ board: two, title: 'Job' }); says({ ...TWO, pause: true }); let n = log().length; const mine = board.add({ board: two, text: 'Only on two' }).idea; await busy(x, n); assert.equal(board.view(two).ideas.find(i => i.id === mine).state, 'sorting');
  const no = board.discard({ board: two }); assert.ok(no.ask); assert.match(no.why, /1 unfinished task and 1 note/); assert.ok(board.discard({ board: two, sure: true }).ok); await free(x); assert.equal(board.view(two), null); assert.deepEqual([board.view(shop).ideas, board.view(NEW).ideas], [[], []]); assert.ok(files(x).some(f => f.startsWith(`${two}.json.deleted`))); assert.ok(!files(x).includes(`${two}.json`));
  const three = board.open({ board: shop, title: 'Three' }).board, job = board.put({ board: three, title: 'Job' }).id; says({ projects: [{ id: 'p3', title: 'x', updates: [{ kind: 'done', task: job, text: '' }], tasks: TWO.tasks }], leftover: '', question: '', pause: true }); n = log().length; const idea = board.add({ board: shop, text: 'job done, and a basket' }).idea; await busy(x, n); assert.equal(JSON.parse(log().at(-1).text).projects[2].board, 'Three');
  board.discard({ board: three, sure: true }); board.open({ board: shop, title: 'Four' }); fs.writeFileSync(go, ''); await busy(x, n + 1); const i = await x.until(idea, 'moved'); assert.equal(i.text, 'job done, and a basket'); assert.equal(i.to[0].name, 'shop / Four'); assert.deepEqual(JSON.parse(log()[n + 1].text).projects.map(p => p.board), ['Main', '', 'Four']); x.done();
});

test('Boards: a link on the master follows its project, and the page is never told where a folder is', async () => {
  const x = setUp({ sessions: ['s1', 'other'] }), { id, root } = oldFiles(x), board = x.make(), told = [], link = () => board.view(NEW).ideas.at(-1).started; board.on('board', b => told.push(b)); const two = board.open({ board: id, title: 'Two' }).board; assert.equal(link().board, id); board.discard({ board: id, sure: true }); assert.deepEqual([link().board, link().idea, link().name], [two, null, 'tea']); assert.equal(told.at(-1).id, NEW);
  board.discard({ board: two }); assert.equal(link().board, null); assert.equal(board.list().find(b => b.master).ideas, 2); board.put({ board: x.shop, title: 'Any' }); board.onIdea(NEW, 'i6', i => { i.make = { name: 'n', root, did: [], failed: null }; }); assert.ok(told.length > 5);
  const all = JSON.stringify([told, ...board.list().map(b => board.view(b.id)), board.list().map(({ root: r, file, ...b }) => b)]); assert.ok(!/Code|"root"/.test(all)); assert.equal(board.view(NEW).ideas[0].make.name, 'n'); board.close(); x.done();
});

test('Boards: adding one that can’t be saved changes nothing', () => {
  const x = setUp(), { board, shop } = x; board.put({ board: shop, title: 'Mine' }); const was = JSON.stringify(board.view(shop)), save = board.save; board.save = () => false; for (const a of [{ do: 'open', title: 'Two' }, { do: 'rename', title: 'Two' }]) assert.match(board.act({ ...a, board: shop }).why, /couldn’t be saved/); board.save = save; assert.equal(JSON.stringify(board.view(shop)), was); assert.deepEqual(names(board), ['Master board', 'shop']); x.done();
});
