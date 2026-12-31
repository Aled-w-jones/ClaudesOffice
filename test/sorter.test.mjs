// Having notes on the drawing boards sorted, with a pretend Claude program. Run with: npm test.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { Board, NEW, labelled } from '../server/board.mjs';
import { Chat, readAnswer, visible } from '../server/chat.mjs';
import { idOf } from '../server/board.mjs';
import { badName, checkPlace, nameFrom } from '../server/create.mjs';
import { NEW_NAME, RULES, SCHEMA, TIDY, describe as told, describeTidy, read, readTidy } from '../server/sorter.mjs';
import { Office } from '../server/state.mjs';
import { TWO, after, note, say, setUp, wait } from './boards.mjs';

test('Board: what the sorter says is checked', () => {
  const boards = [{ id: 'a', name: 'A', tasks: [{ id: 't1', title: 'One', state: 'ready' }, { id: 't2', title: 'Two', state: 'doing', blocked: 'x' }] }, { id: 'b', name: 'B', tasks: [{ id: 't1', title: 'Other', state: 'done' }] }, { id: NEW, name: 'New projects', tasks: [] }], note = 'There are 3 bugs in a.js', { keys, prompt } = told(note, boards); assert.deepEqual([...keys], [['p1', 'a'], ['p2', 'b'], ['new', NEW]]); assert.equal(JSON.parse(prompt).written_on, 'p1');
  const go = (projects, more, fixed) => read({ projects, ...more }, note, boards, keys, fixed), tasks = [{ title: 'Fix 3 bugs in 12 days', kind: 'bug', who: 'claude', after: [1, 2, 5, 'x'], files: ['a.js', 'made-up.js'], same: 't9', done: '' }, { title: 'fix 3 bugs in 12 days' }, null, { title: '' }, { title: 'Again', kind: 'silly', who: 'nobody', after: [1, 2, 4], same: 't1', files: 'no', state: 'done' }];
  const { split } = go([{ id: 'p1', tasks }]).parts[0]; assert.equal(split.length, 2); assert.deepEqual(split[0], { key: 'n1', title: 'Fix 3 bugs in 12 days', done: '', kind: 'bug', who: 'claude', after: [], files: ['a.js'], same: '', odd: ['12'] }); assert.deepEqual([split[1].after, split[1].same, split[1].kind, split[1].state], [['n1'], 't1', 'feature', 'done']);
  const u = (...updates) => go([{ id: 'p1', updates: updates.map(([kind, task, text = '']) => ({ kind, task, text })) }]).parts[0]?.updates.map(x => `${x.kind} ${x.id}`) || [];
  assert.deepEqual(u(['done', 't1'], ['pause', 't1'], ['doing', 't2'], ['done', 't7'], ['explode', 't2'], ['unblock', 't1'], ['block', 't1'], ['block', 't2', 'waiting 99 days']), ['done t1'], 'one of each sort, only if it makes sense, and no made-up numbers'); assert.deepEqual(u(['pause', 't2'], ['unblock', 't2'], ['reword', 't1', 'Uno'], ['before', 't2', 't1'], ['before', 't1', 't1']), ['pause t2', 'unblock t2', 'reword t1', 'before t2']);
  assert.deepEqual(go([{ id: 'p1', updates: [{ kind: 'done', task: 't1' }], tasks: [] }, { id: 'p2', tasks }], {}, true).parts, [], 'an overview changes no tasks and stays where it was sent'); assert.equal(go([], { leftover: '3 bugs' }).leftover, '3 bugs'); assert.equal(go([], { leftover: 'made up' }).leftover, note);
  for (const bad of [null, {}, { projects: 'x' }, { projects: [5, null, { id: 'p9' }, { id: 'p1', tasks: 'x', updates: [7] }] }]) assert.deepEqual(read(bad, '', boards, keys).parts, []);
});

const SHELF = () => [{ id: 'a', name: 'shop / Main', project: 'shop', title: 'Main', ideas: [], tasks: [{ id: 't1', title: 'Basket', state: 'ready' }] }, { id: 'a1', name: 'shop / Admin', project: 'shop', title: 'Admin', ideas: [], tasks: [{ id: 't1', title: 'Log in', state: 'ready' }] }, { id: 'b', name: 'blog / Admin', project: 'blog', title: 'Admin', ideas: [], tasks: [{ id: 't1', title: 'Drafts', state: 'ready' }] }, { id: NEW, name: NEW_NAME, project: NEW_NAME, title: '', master: true, ideas: [], tasks: [{ id: 't1', title: 'Draw a logo', state: 'ready' }] }];
const fresh = (title, words, ...tasks) => ({ id: 'new', title, words, updates: [], tasks: tasks.map(t => (typeof t === 'string' ? { title: t } : t)) });

test('Boards: he is told the project and the board, and the same names and task ids never get mixed up', () => {
  const boards = SHELF(), { keys, prompt } = told('Admin login done', boards), rows = JSON.parse(prompt).projects; assert.deepEqual(rows.map(({ id, project, board }) => [id, project, board]), [['p1', 'shop', 'Main'], ['p2', 'shop', 'Admin'], ['p3', 'blog', 'Admin'], ['new', 'Ideas for new projects', '']]); assert.ok(!prompt.includes('"a1"'), 'only his own ids for them');
  const { parts } = read({ projects: [{ id: 'p2', title: 'In', words: 'Admin', updates: [{ kind: 'done', task: 't1' }], tasks: [{ title: 'Log out', same: 't1' }] }, { id: 'p3', updates: [{ kind: 'drop', task: 't1' }] }, { id: 'p3', updates: [{ kind: 'done', task: 't1' }] }, { id: 'a', updates: [{ kind: 'done', task: 't1' }] }] }, 'Admin login done', boards, keys);
  assert.deepEqual(parts.map(p => [p.board, p.words, p.updates.map(u => `${u.kind} ${u.id}`), p.drops, p.split.map(t => t.same)]), [['a1', '', ['done t1'], [], ['t1']], ['b', '', [], [{ id: 't1' }], []]], 'each other board once, and words are only for new projects');
  const ends = told('x', [boards[3], ...boards.slice(0, 3)]); assert.equal(JSON.parse(ends.prompt).written_on, 'new'); assert.equal(ends.keys.get('p2'), 'a'); assert.equal(JSON.parse(told('x', [{ id: 'z', name: 'Old', tasks: [] }]).prompt).projects[0].board, 'Main', 'a board without a name of its own');
});

test('Boards: two new projects in one note are two parts, each with its own exact words', () => {
  const boards = SHELF(), text = 'Want a chess app with 2 players.\nAlso a recipe site.', { keys } = told(text, boards), go = (projects, more, fixed, all = boards) => read({ projects, ...more }, text, all, keys, fixed), brief = r => r.parts.map(p => [p.board, p.title, p.words, p.split.map(t => t.title)]);
  const chess = fresh('Chess app', ' Want a chess app with 2 players. ', 'Build a board'), food = fresh('Recipe site', 'a recipe site', 'List recipes'), two = [[NEW, 'Chess app', 'Want a chess app with 2 players.', ['Build a board']], [NEW, 'Recipe site', 'a recipe site', ['List recipes']]];
  assert.deepEqual(brief(go([chess, food])), two); assert.equal(go([chess, food]).leftover, '');
  for (const words of ['a Recipe site', 'a site for recipes', '', 5, undefined]) assert.equal(go([chess, { ...food, words }]).parts[1].words, '', 'not copied exactly');
  const r = go([{ ...chess, updates: [] }, { ...food, updates: [{ kind: 'done', task: 't1' }, { kind: 'tidy' }] }, { id: 'p1', updates: [{ kind: 'done', task: 't1' }] }]); assert.deepEqual(r.parts.map(p => [p.board, p.updates.length, p.tidy]), [[NEW, 1, true], [NEW, 0, false], ['a', 1, false]], 'changes to the board itself come once, with its first part');
  const only = go([{ ...fresh('Logo', 'a recipe site'), updates: [{ kind: 'done', task: 't1' }] }]); assert.deepEqual([only.parts.length, only.parts[0].updates.length, only.leftover], [1, 1, '']);
  assert.deepEqual(go([chess, food], {}, true).parts, [], 'an overview for another board makes no projects'); assert.equal(go([chess, food], {}, true, [boards[3]]).parts.length, 2);
  const named = go([fresh('', 'Want a chess app', 'x'), fresh('', 'nope', 'Cook')]).parts; assert.deepEqual(named.map(p => p.title), ['Want a chess app', 'Cook']);
});

test('Boards: one new project given twice is put together, and one without tasks is asked about, so nothing is lost', () => {
  const boards = SHELF(), text = 'Want a chess app. Also a recipe site. And a clock', { keys } = told(text, boards), go = (projects, leftover = '') => read({ projects, leftover }, text, boards, keys);
  const [p, ...rest] = go([fresh('Chess', 'Want a chess app', 'One', 'Two'), fresh('chess', 'a clock', 'Three', { title: 'Four', after: [1, 'x'] })]).parts; assert.deepEqual(rest, []); assert.equal(p.words, '', 'from two places, so it is the whole note'); assert.deepEqual(p.split.map(t => [t.title, t.after]), [['One', []], ['Two', []], ['Three', []], ['Four', ['n3']]]);
  const chess = fresh('Chess', 'Want a chess app', 'One'); assert.equal(go([chess, fresh('Food', 'a recipe site')]).leftover, 'a recipe site'); assert.equal(go([chess, fresh('Food', 'a recipe site')], 'a clock').leftover, 'a clock\na recipe site'); assert.equal(go([chess, fresh('Food', 'recipes!')]).leftover, text); assert.equal(go([chess, fresh('Food', 'recipes!')], 'a clock').leftover, text); assert.equal(go([chess, fresh('Food', '')]).leftover, text);
  assert.equal(go([chess, fresh('Food', 'chess app')]).leftover, '', 'the first one has it'); assert.equal(go([chess, fresh('', '')]).leftover, ''); assert.equal(go([chess], 'made up').leftover, text);
});

test('Boards: what he is told covers several boards, and tidying knows what the other boards have', () => {
  assert.ok(SCHEMA.properties.projects.items.required.includes('words')); for (const has of [/Two new projects in one note are two entries/, /none is clearly right/, /one short question/, /its jobs go on its own boards, never on "new"/, /word for word/]) assert.match(RULES, has); assert.match(TIDY, /one of the project's other boards/);
  const task = { id: 't1', title: 'Basket', state: 'ready', done: '', after: [] }, b = { id: 'a', name: 'shop / Main', project: 'shop', title: '', tasks: [task], ideas: [{ id: 'i1', text: 'Basket and log in', state: 'sorted' }, { id: 'i2', text: 'Gone to its own board', state: 'sorted', started: { name: 'x' } }] }, siblings = [{ title: 'Admin', tasks: ['Log in'] }, { title: '', tasks: [] }];
  const q = JSON.parse(describeTidy(b, 'tidy it', ['blog'], siblings)); assert.deepEqual([q.project, q.board, q.they_asked, q.other_boards, q.other_projects], ['shop', 'Main', 'tidy it', [{ board: 'Admin', tasks: ['Log in'] }, { board: 'Main', tasks: [] }], ['blog']]); assert.deepEqual(q.notes.map(n => n.id), ['i1']); assert.deepEqual(JSON.parse(describeTidy(b)).other_boards, []);
  assert.ok(JSON.parse(describeTidy(b, '', [], [{ title: 'Big', tasks: Array(5000).fill('x') }])).other_boards[0].tasks.length <= 600);
  const answer = { tasks: [{ title: 'log in', note: 'i1' }, { title: 'Log out', after: [1], note: 'i1' }], order: ['n2', 't1', 'n1'] }; assert.deepEqual(readTidy(answer, b, '').split.map(t => t.title), ['log in', 'Log out']); const r = readTidy(answer, b, '', siblings); assert.deepEqual([r.split.map(t => t.title), r.order], [['Log out'], ['n2', 't1']]);
});

test('Notes: “finished one, doing the other” is done at once, and Undo puts it back', async () => {
  const x = setUp(), { board, shop, task, done } = x, [a, b] = await x.has(), text = 'Finished the basket, on the colour now. Blocked by the printer'; let i = await after(x, note(say('shop', [['done', a.id], ['doing', b.id], ['block', b.id, 'the printer']])), text);
  assert.equal(i.state, 'sorted'); assert.equal(i.text, text); assert.deepEqual([task(a.id).state, task(b.id).state, task(b.id).blocked], ['done', 'doing', 'the printer']); assert.deepEqual(i.did.map(d => d.what), ['done', 'doing', 'block']); assert.match(board.sort({ board: shop, idea: i.id }).why, /Undo that first/); assert.ok(board.note({ board: shop, idea: i.id, text: 'x' }).why);
  assert.equal(board.undo({ board: shop, idea: i.id }).said, 'Undone.'); assert.deepEqual([task(a.id).state, task(b.id).state, task(b.id).blocked], ['ready', 'ready', '']); assert.equal(board.view(shop).ideas.at(-1).text, text); assert.ok(board.undo({ board: shop, idea: i.id }).why);
  i = await after(x, note(say('shop', [['done', a.id], ['doing', b.id], ['reword', b.id, 'Choose a colour']])), 'Again'); board.move({ board: shop, id: a.id, state: 'check' }); board.move({ board: shop, id: a.id, state: 'done' }); board.put({ board: shop, id: b.id, blocked: 'Mine' });
  assert.match(board.undo({ board: shop, idea: i.id }).said, /except what has changed since: Add a basket/); assert.equal(task(a.id).state, 'done', 'touched since, so it is left'); assert.deepEqual([task(b.id).state, task(b.id).title, task(b.id).blocked], ['ready', b.title, 'Mine']); done();
});

test('Notes: order, pausing and unblocking, with Undo', async () => {
  const x = setUp(), { board, shop, task, done } = x, [a, b] = await x.has(), c = board.put({ board: shop, title: 'Third' }).id, ids = () => board.view(shop).tasks.map(t => t.id); let i = await after(x, note(say('shop', [['first', c], ['before', b.id, a.id]])), 'third first'); assert.deepEqual(ids(), [c, b.id, a.id]); board.undo({ board: shop, idea: i.id }); assert.deepEqual(ids(), [a.id, b.id, c]);
  i = await after(x, note(say('shop', [['last', a.id]])), 'basket last'); assert.deepEqual(ids(), [b.id, c, a.id]); board.move({ board: shop, id: c, state: 'ready' }); assert.match(board.undo({ board: shop, idea: i.id }).said, /except/); assert.deepEqual(ids(), [b.id, a.id, c], 'your own order stays');
  board.put({ board: shop, id: a.id, blocked: 'No key' }); board.move({ board: shop, id: a.id, state: 'doing' }); i = await after(x, note(say('shop', [['pause', a.id], ['unblock', a.id]])), 'pausing the basket, got the key'); assert.deepEqual([task(a.id).state, task(a.id).blocked], ['ready', '']); board.undo({ board: shop, idea: i.id }); assert.deepEqual([task(a.id).state, task(a.id).blocked], ['doing', 'No key']); done();
});

test('Notes: new and dropped tasks wait for you, even when the rest is done at once', async () => {
  const x = setUp(), { board, shop, task, done } = x, [a, b] = await x.has(); let i = await after(x, note(say('shop', [['done', a.id], ['drop', b.id]], [{ ...TWO.tasks[0], title: 'Fixed the till', state: 'done' }])), 'basket done, fixed the till too, forget the colour'); assert.equal(i.state, 'check'); assert.equal(task(a.id).state, 'done'); assert.ok(task(b.id), 'still there'); assert.equal(board.view(shop).tasks.length, 2);
  assert.ok(board.keep({ board: shop, idea: i.id, tasks: [], drops: [a.id] }).why, 'only what was suggested can go'); assert.ok(board.keep({ board: shop, idea: i.id, tasks: i.split, drops: [b.id, a.id] }).ok); assert.equal(task(b.id), undefined); assert.ok(task(a.id)); const n = board.view(shop).tasks.at(-1); assert.deepEqual([n.title, n.state, n.idea], ['Fixed the till', 'done', i.id]);
  board.undo({ board: shop, idea: i.id }); assert.equal(task(a.id).state, 'ready'); assert.ok(board.view(shop).tasks.some(t => t.id === n.id), 'what you agreed to stays'); done();
});

test('Notes: one note can cover several projects, wherever it was written, and what is unclear stays', async () => {
  const x = setUp({ sessions: ['s1', 'other'] }), { board, shop, task, done } = x, [a] = await x.has(), other = board.ofFloor('other'), o = board.put({ board: other, title: 'Menu' }).id, text = 'basket done. menu started. welded the bracket. want a chess app';
  const i = await after(x, { projects: [say('shop', [['done', a.id]]), say('other', [['doing', o]], [], 'Menu'), { id: 'new', title: 'Chess app', updates: [], tasks: [{ ...TWO.tasks[0], title: 'Build a chess app', files: [] }] }], leftover: 'welded the bracket', question: 'Which project is that?' }, text);
  assert.equal(task(a.id).state, 'done'); assert.deepEqual(i.to.map(t => t.name), ['other', NEW_NAME]); assert.equal(board.view(other).tasks[0].state, 'doing'); const there = board.view(other).ideas[0]; assert.deepEqual([there.text, there.title, there.state], [text, 'Menu', 'sorted']); assert.ok(board.undo({ board: other, idea: there.id }).ok); assert.equal(board.view(other).tasks[0].state, 'ready');
  const app = board.view(NEW).ideas[0]; assert.deepEqual([app.state, app.text, app.split[0].title], ['check', text, 'Build a chess app']); const rest = board.view(shop).ideas.at(-1); assert.deepEqual([rest.state, rest.text, rest.question], ['unsorted', 'welded the bracket', 'Which project is that?']);
  const j = await after(x, note(say('shop', [['doing', a.id]])), 'back on the basket', other); assert.deepEqual([j.state, j.to[0].name], ['moved', 'shop']); assert.equal(task(a.id).state, 'doing'); board.seen({ board: other, idea: j.id }); assert.ok(!board.view(other).ideas.some(k => k.id === j.id)); done();
});

test('Notes: a task that changed while the note was being sorted is looked at again, never overwritten', async () => {
  const x = setUp(), { board, shop, says, task, dir, log, done } = x, [a] = await x.has(), n = log().length; says({ ...note(say('shop', [['done', a.id]])), pause: true }); const { idea } = board.add({ board: shop, text: 'basket done' }); for (let i = 0; i < 300 && log().length === n; i++) await wait(10);
  board.move({ board: shop, id: a.id, state: 'check' }); fs.writeFileSync(path.join(dir, 'go'), ''); await x.until(idea, 'sorted'); assert.equal(log().length, n + 2, 'he looked twice'); assert.equal(JSON.parse(log().at(-1).text).projects[0].tasks.find(t => t.id === a.id).state, 'check'); assert.equal(task(a.id).state, 'done'); done();
});

test('Notes: tidying only suggests, and does what you agree to', async () => {
  const x = setUp(), { board, shop, says, until, task, done } = x, [a, b] = await x.has(), idea = a.idea, c = board.put({ board: shop, title: 'Add a cart' }).id, d = board.put({ board: shop, title: 'Old job' }).id; board.remove({ board: shop, id: board.put({ board: shop, title: 'Gone' }).id });
  says({ finished: [d, 'zz'], doubles: [{ drop: c, keep: a.id }, { drop: a.id, keep: c }], tasks: [{ ...TWO.tasks[0], title: 'Test 77 things', note: idea }, { ...TWO.tasks[0], title: 'Gone', note: idea }, { ...TWO.tasks[0], title: 'pick the colour', note: idea }], order: [b.id, 'n1', a.id, 'n9', b.id] });
  const r = board.tidy({ board: shop }), i = await until(r.idea, 'check'); assert.match(board.tidy({ board: shop }).why, /already/); assert.deepEqual(i.split.map(t => [t.title, t.note, t.odd]), [['Test 77 things', idea, ['77']]], 'nothing that is listed or was taken off'); assert.deepEqual([i.drops, i.finish, i.order], [[{ id: c, same: a.id }], [d], [b.id, 'n1', a.id]]); assert.equal(board.view(shop).tasks.length, 4); assert.equal(task(d).state, 'ready');
  board.keep({ board: shop, idea: i.id, tasks: i.split, drops: [c], finish: [d], order: true }); const all = board.view(shop).tasks, n = all.find(t => t.title === 'Test 77 things'); assert.equal(n.idea, idea, 'with the overview it came from'); assert.deepEqual(all.filter(t => t.state === 'ready').map(t => t.id), [b.id, n.id, a.id]); assert.equal(task(d).state, 'done'); assert.equal(task(c), undefined); assert.ok(!board.view(shop).ideas.some(k => k.tidy));
  says({ finished: [], doubles: [], tasks: [], order: [] }); const two = board.tidy({ board: shop }).idea, e = await until(two, 'sorted'); assert.ok(e.tidy); board.seen({ board: shop, idea: two }); assert.ok(!board.view(shop).ideas.some(k => k.tidy));
  const asked = await after(x, note(say('shop', [['tidy', '']])), 'tidy this up'); assert.ok(asked.tidy, 'the order itself becomes the tidying'); assert.deepEqual(readTidy({ order: ['t9'], finished: [1], doubles: [null], tasks: 5 }, { tasks: [], ideas: [] }), { split: [], drops: [], finish: [], order: null }); done();
});

test('Notes: two new projects in one note become two ideas with their own words, and what had no tasks is asked about', async () => {
  const x = setUp(), { board, shop, done } = x, text = 'want a chess app. also a recipe site. and maybe a clock', ideas = [fresh('Chess app', 'want a chess app', 'Build a board'), fresh('Recipe site', 'a recipe site', 'List recipes'), fresh('Clock', 'maybe a clock')], brief = b => board.get(b).ideas.map(i => [i.title, i.text, i.note, i.state]);
  await after(x, { projects: ideas, leftover: '', question: '' }, text); assert.deepEqual(brief(NEW), [['Chess app', 'want a chess app', text, 'check'], ['Recipe site', 'a recipe site', text, 'check']]); const left = board.get(shop).ideas.at(-1); assert.deepEqual([left.text, left.note, left.state], ['maybe a clock', text, 'unsorted']); done();
  const y = setUp(); await after(y, { projects: ideas, leftover: '', question: '' }, text, NEW); assert.deepEqual(y.board.get(NEW).ideas.map(i => [i.text, i.note, i.state]).sort(), [['a recipe site', text, 'check'], ['maybe a clock', text, 'unsorted'], ['want a chess app', text, 'check']]); y.done();
});

test('Notes: with several boards in a project, an update lands on the right one even if the task ids are the same', async () => {
  const x = setUp(), { board, shop, says, until, done } = x, two = board.act({ do: 'open', board: shop, title: 'Admin' }).board, a = board.put({ board: shop, title: 'Basket' }).id, b = board.put({ board: two, title: 'Log in' }).id; assert.equal(a, b);
  await after(x, note(say('shop / Admin', [['done', b]])), 'the login works'); assert.equal(board.get(two).tasks[0].state, 'done'); assert.equal(board.get(shop).tasks[0].state, 'ready');
  says({ finished: [], doubles: [], tasks: [{ ...TWO.tasks[0], title: 'log in' }, { ...TWO.tasks[0], title: 'Log out' }], order: [] }); const { idea } = board.tidy({ board: shop }), i = await until(idea, 'check'); assert.deepEqual(i.split.map(t => t.title), ['Log out'], 'the other board has that one'); assert.deepEqual(JSON.parse(x.log().at(-1).text).other_boards, [{ board: 'Admin', tasks: ['Log in'] }]); done();
});
