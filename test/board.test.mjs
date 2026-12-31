// The drawing board, with a pretend Claude program. Run with: npm test. Nothing here spends tokens.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { Board, NEW, labelled } from '../server/board.mjs';
import { Chat, readAnswer, visible } from '../server/chat.mjs';
import { idOf } from '../server/board.mjs';
import { badName, checkPlace, nameFrom, openClaude } from '../server/create.mjs';
import { describe as told, read, readTidy } from '../server/sorter.mjs';
import { Office } from '../server/state.mjs';

const wait = ms => new Promise(r => setTimeout(r, ms));
// It answers with whatever is in answer.json beside it, and notes how it was started in log.jsonl. Projects are given by name there. Plain tasks go to the project the note was written on.
const FAKE = `
import fs from 'node:fs'; const at = f => new URL(f, import.meta.url); let text = ''; for await (const d of process.stdin.setEncoding('utf8')) text += d;
fs.appendFileSync(at('./log.jsonl'), JSON.stringify({ args: process.argv.slice(2), text, cwd: process.cwd(), pid: process.pid }) + '\\n'); const a = JSON.parse(fs.readFileSync(at('./answer.json'), 'utf8'));
if (a.old && process.argv.includes('--no-session-persistence')) { console.error("error: unknown option '--no-session-persistence'"); process.exit(1); }
if (a.hang) await new Promise(r => setTimeout(r, 60000)); if (a.crash) { console.error('Something odd'); process.exit(3); }
if (a.pause) while (!fs.existsSync(at('./go'))) await new Promise(r => setTimeout(r, 10)); const q = JSON.parse(text); if (a.tasks && !a.order) { a.projects = [{ id: q.written_on, title: a.title, updates: [], tasks: a.tasks }]; a.leftover = ''; } for (const p of a.projects || []) p.id ||= q.projects?.find(x => x.name === p.name)?.id;
if (a.wrong) process.stdout.write('not json'); else process.stdout.write(JSON.stringify(a.error ? { type: 'result', is_error: true, result: a.error } : { type: 'result', is_error: false, structured_output: a }));
`;
const TWO = { title: 'A basket', tasks: [{ title: 'Add a basket', kind: 'feature', done: 'It adds up', who: 'claude', after: [], files: ['src/a.js', 'src/made-up.js'], same: '' }, { title: 'Pick the colour', kind: 'investigate', done: '', who: 'you', after: [1], files: [], same: '' }], question: '' };

function setUp({ answer = TWO, sessions = ['s1'], ...more } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'drawing-')), fake = path.join(dir, 'fake.mjs'), data = path.join(dir, 'data'); fs.writeFileSync(fake, FAKE);
  const says = a => fs.writeFileSync(path.join(dir, 'answer.json'), JSON.stringify(a)); says(answer);
  const office = new Office(), send = (hook_event_name, x = {}) => office.handle({ session_id: 's1', cwd: 'C:\\Code\\shop', hook_event_name, ...x }); for (const id of sessions) send('SessionStart', { session_id: id, cwd: `C:\\Code\\${id === 's1' ? 'shop' : id}` });
  const make = (o = office) => new Board({ office: o, dir: data, find: () => fake, again: [40], ...more }), board = make(), shop = board.ofFloor('s1');
  const until = async (id, ...states) => { for (let i = 0; i < 500; i++) { const x = board.view(shop).ideas.find(y => y.id === id); if (states.includes(x?.state)) return x; await wait(10); } assert.fail(`never ${states}: ${JSON.stringify(board.view(shop).ideas)}`); };
  const log = () => { try { return fs.readFileSync(path.join(dir, 'log.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l)); } catch { return []; } };
  const task = id => board.view(shop).tasks.find(t => t.id === id), has = async () => { const { idea } = board.add({ board: shop, text: 'A basket in src/a.js' }), i = await until(idea, 'check'); board.keep({ board: shop, idea, tasks: i.split }); return board.view(shop).tasks; };
  return { dir, data, says, office, send, make, board, shop, until, log, task, has, done: () => { board.close(); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 50 }); } };
}

test('Board: a note is kept word for word, sorted, checked by you, and only then becomes tasks', async () => {
  const { board, shop, until, log, done, data, dir } = setUp(), text = '  Add a basket in src/a.js.\n\n@notes.txt <b>and</b> pick a colour  ', { idea } = board.add({ board: shop, text }); assert.equal(board.view(shop).ideas[0].text, text.trim());
  const i = await until(idea, 'check'); assert.equal(i.title, 'A basket'); assert.equal(i.text, text.trim()); assert.deepEqual(board.view(shop).tasks, [], 'nothing is a task yet'); assert.deepEqual(i.split[0].files, ['src/a.js'], 'only files the note names'); assert.deepEqual(i.split[1].after, ['n1']);
  const [{ args, text: told, cwd }] = log(); assert.equal(args[args.indexOf('--tools') + 1], ''); assert.ok(args.includes('--strict-mcp-config') && args.includes('--json-schema') && !args.includes('--mcp-config')); assert.ok(!args.join(' ').includes('basket'), 'never on the command line'); assert.equal(JSON.parse(told).note, text.trim()); assert.equal(fs.realpathSync(cwd), fs.realpathSync(path.join(data, 'sorting-room')));
  i.split[0].title = 'Add my basket'; const r = board.keep({ board: shop, idea, tasks: [...i.split, { title: '  ' }, { key: 'x', title: 'Extra', kind: 'nonsense', who: 'someone', state: 'done', after: ['n2', 'zz'] }] }); assert.ok(r.ok, r.why);
  const [a, b, c] = board.view(shop).tasks; assert.equal(a.title, 'Add my basket'); assert.deepEqual([a.idea, b.idea, c.idea], [idea, idea, idea]); assert.deepEqual(b.after, [a.id]); assert.deepEqual(c.after, [b.id]); assert.deepEqual([c.kind, c.who, c.state], ['feature', 'claude', 'done']); assert.equal(b.who, 'you');
  assert.ok(board.keep({ board: shop, idea, tasks: i.split }).why, 'not twice'); assert.equal(board.view(shop).tasks.length, 3); assert.ok(board.sort({ board: shop, idea }).why); assert.ok(!JSON.stringify(board.view(shop)).includes('Code'), 'the page isn’t told where the folder is'); assert.ok(dir); done();
});

test('Board: what the sorter says is checked', () => {
  const boards = [{ id: 'a', name: 'A', tasks: [{ id: 't1', title: 'One', state: 'ready' }, { id: 't2', title: 'Two', state: 'doing', blocked: 'x' }] }, { id: 'b', name: 'B', tasks: [{ id: 't1', title: 'Other', state: 'done' }] }, { id: NEW, name: 'New projects', tasks: [] }], note = 'There are 3 bugs in a.js', { keys, prompt } = told(note, boards); assert.deepEqual([...keys], [['p1', 'a'], ['p2', 'b'], ['new', NEW]]); assert.equal(JSON.parse(prompt).written_on, 'p1');
  const go = (projects, more, fixed) => read({ projects, ...more }, note, boards, keys, fixed), tasks = [{ title: 'Fix 3 bugs in 12 days', kind: 'bug', who: 'claude', after: [1, 2, 5, 'x'], files: ['a.js', 'made-up.js'], same: 't9', done: '' }, { title: 'fix 3 bugs in 12 days' }, null, { title: '' }, { title: 'Again', kind: 'silly', who: 'nobody', after: [1, 2, 4], same: 't1', files: 'no', state: 'done' }];
  const { split } = go([{ id: 'p1', tasks }]).parts[0]; assert.equal(split.length, 2); assert.deepEqual(split[0], { key: 'n1', title: 'Fix 3 bugs in 12 days', done: '', kind: 'bug', who: 'claude', after: [], files: ['a.js'], same: '', odd: ['12'] }); assert.deepEqual([split[1].after, split[1].same, split[1].kind, split[1].state], [['n1'], 't1', 'feature', 'done']);
  const u = (...updates) => go([{ id: 'p1', updates: updates.map(([kind, task, text = '']) => ({ kind, task, text })) }]).parts[0]?.updates.map(x => `${x.kind} ${x.id}`) || [];
  assert.deepEqual(u(['done', 't1'], ['pause', 't1'], ['doing', 't2'], ['done', 't7'], ['explode', 't2'], ['unblock', 't1'], ['block', 't1'], ['block', 't2', 'waiting 99 days']), ['done t1'], 'one of each sort, only if it makes sense, and no made-up numbers'); assert.deepEqual(u(['pause', 't2'], ['unblock', 't2'], ['reword', 't1', 'Uno'], ['before', 't2', 't1'], ['before', 't1', 't1']), ['pause t2', 'unblock t2', 'reword t1', 'before t2']);
  assert.deepEqual(go([{ id: 'p1', updates: [{ kind: 'done', task: 't1' }], tasks: [] }, { id: 'p2', tasks }], {}, true).parts, [], 'an overview changes no tasks and stays where it was sent'); assert.equal(go([], { leftover: '3 bugs' }).leftover, '3 bugs'); assert.equal(go([], { leftover: 'made up' }).leftover, note);
  for (const bad of [null, {}, { projects: 'x' }, { projects: [5, null, { id: 'p9' }, { id: 'p1', tasks: 'x', updates: [7] }] }]) assert.deepEqual(read(bad, '', boards, keys).parts, []);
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

test('Board: one for each project, kept when its sessions close, and one for new projects', async () => {
  const { board, shop, has, send, done } = setUp({ sessions: ['s1', 'other'] }); await has(); send('SessionStart', { session_id: 's9' }); let l = board.list(); assert.deepEqual(l.map(b => b.name), ['other', 'shop', 'New projects']); assert.deepEqual(l[1].floors, ['s1', 's9']); assert.equal(l[1].tasks, 2);
  for (const id of ['s1', 's9', 'other']) send('SessionEnd', { session_id: id }); l = board.list(); assert.deepEqual(l.map(b => b.name), ['shop', 'New projects']); assert.deepEqual(l[0].floors, []); assert.equal(board.view(shop).tasks.length, 2); assert.ok(board.put({ board: NEW, title: 'Start a shop' }).ok); assert.equal(board.view(NEW).tasks.length, 1); assert.equal(board.view('nope'), null); done();
});

test('Consultant: the block for the board is never seen, and is told apart from a plan', () => {
  const raw = 'On it.\n<drawing-board title="A > B" project="shop">\nGoal.\n</drawing-board>'; for (let i = 0; i <= raw.length; i++) assert.ok('On it.\n'.startsWith(visible(raw.slice(0, i))), `at ${i}`);
  assert.deepEqual(readAnswer(raw), { text: 'On it.', cut: false, plan: null, idea: { title: 'A > B', text: 'Goal.', project: 'shop' } }); const cut = readAnswer('x <drawing-board title="t">never ends'); assert.ok(cut.cut && !cut.idea && !cut.plan);
  const both = readAnswer('x <handover-plan title="p">P</handover-plan><drawing-board title="i">I</drawing-board>'); assert.equal(both.plan.text, 'P'); assert.equal(both.idea.text, 'I');
});

test('Consultant: he puts an overview on the board he names, once, and says if it didn’t get there', async () => {
  const { dir, data, office, board, shop, until, done } = setUp(), fake = path.join(dir, 'talker.mjs'), says = s => fs.writeFileSync(path.join(dir, 'said.txt'), s);
  fs.writeFileSync(fake, `import fs from 'node:fs'; for await (const d of process.stdin); fs.writeFileSync(new URL('./args.json', import.meta.url), JSON.stringify(process.argv)); const text = fs.readFileSync(new URL('./said.txt', import.meta.url), 'utf8'), out = m => process.stdout.write(JSON.stringify(m) + '\\n'); out({ type: 'assistant', message: { model: 'claude', content: [{ type: 'text', text }] } }); out({ type: 'result', subtype: 'success', is_error: false, result: text, session_id: 'm' });`);
  const chat = new Chat({ office, dir: data, find: () => fake, board }), ask = async (text, floor = 's1', id = null) => { const r = chat.say({ id, text, floor }); for (let i = 0; i < 400 && chat.view(r.id).busy; i++) await wait(10); return chat.view(r.id); };
  says('Putting it on the board.\n<drawing-board title="Basket" project="Shop">\nGoal: a basket in src/a.js.\n</drawing-board>'); let v = await ask('put it on the board'); const { idea: m, text, plan } = v.messages[1]; assert.equal(text, 'Putting it on the board.'); assert.equal(plan, undefined); assert.deepEqual([m.state, m.board, m.at], ['added', 'shop', shop]);
  const i = await until(m.idea, 'check'); assert.deepEqual([i.from, i.text, i.title], ['consultant', 'Goal: a basket in src/a.js.', 'Basket']); assert.ok(chat.putUp({ id: v.id, message: v.messages[1].id, floor: 's1' }).why); assert.match(labelled({ title: 'T', kind: 'bug', done: '', files: [], blocked: '' }, i, []), /written by the Consultant/);
  says('What next?'); v = await ask('What should I do next?', 's1', v.id); const args = JSON.parse(fs.readFileSync(path.join(dir, 'args.json'), 'utf8')), all = args.join(' '); assert.match(all, /read_board/); assert.deepEqual(JSON.parse(JSON.parse(args[args.indexOf('--mcp-config') + 1]).mcpServers.office.env.OFFICE_BOARDS).map(b => b.name), ['shop']); assert.match(all, /"state":"on the board"/);
  says('<drawing-board title="Lost" project="nowhere">Goal.</drawing-board>'); v = await ask('board it'); assert.equal(v.messages[1].idea.state, 'failed'); assert.match(v.messages[1].idea.why, /no board called nowhere/); assert.ok(chat.putUp({ id: v.id, message: v.messages[1].id, floor: 's1' }).id); assert.equal(chat.view(v.id).messages[1].idea.state, 'added');
  says('<drawing-board title="Fresh">Goal.</drawing-board>'); v = await ask('board it', null); assert.equal(v.messages[1].idea.board, 'New projects'); chat.close(); done();
});

// ---------------------------------------------------------------- notes that bring the board up to date

const say = (name, updates = [], tasks = [], title = 'News') => ({ name, title, updates: updates.map(([kind, task, text = '']) => ({ kind, task, text })), tasks }), note = (...projects) => ({ projects, leftover: '', question: '' });
const after = async (x, answer, text, board = x.shop) => { x.says(answer); const { idea } = x.board.add({ board, text }); for (let i = 0; i < 500; i++) { const y = x.board.view(board).ideas.find(z => z.id === idea); if (!y || !['waiting', 'sorting'].includes(y.state)) return y; await wait(10); } assert.fail('never sorted'); };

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
  assert.equal(task(a.id).state, 'done'); assert.deepEqual(i.to.map(t => t.name), ['other', 'New projects']); assert.equal(board.view(other).tasks[0].state, 'doing'); const there = board.view(other).ideas[0]; assert.deepEqual([there.text, there.title, there.state], [text, 'Menu', 'sorted']); assert.ok(board.undo({ board: other, idea: there.id }).ok); assert.equal(board.view(other).tasks[0].state, 'ready');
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

test('Board: one saved by the version before still opens', async () => {
  const { board, shop, make, has, data, done } = setUp(); const [a] = await has(), file = path.join(data, 'boards', `${shop}.json`), b = JSON.parse(fs.readFileSync(file, 'utf8')); for (const i of b.ideas) for (const k of ['drops', 'again', 'goes', 'did', 'left', 'seen']) delete i[k]; for (const t of b.tasks) delete t.v; delete b.gone; fs.writeFileSync(file, JSON.stringify(b));
  const again = make(); assert.equal(again.view(shop).tasks.length, 2); assert.ok(again.move({ board: shop, id: a.id, state: 'done' }).ok); assert.ok(again.remove({ board: shop, id: a.id }).ok); again.close(); board.close(); done();
});

// ---------------------------------------------------------------- new projects

const startUp = (more = {}) => { const x = setUp({ sessions: [], ...more }), home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'my projects & co-'))), opened = []; x.board.maker.open = async (root, program) => { opened.push([root, program]); }; const old = x.done; return { ...x, home, opened, done: () => { old(); fs.rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }); } }; };
const idea = async x => { const { idea } = x.board.add({ board: NEW, text: 'A shop with a basket in src/a.js' }); for (let i = 0; i < 500 && x.board.view(NEW).ideas[0].state !== 'check'; i++) await wait(10); return idea; };

test('New project: names and places that won’t do are refused in plain words', () => {
  for (const bad of ['', '  ', 'a/b', 'a\\b', '..', '.git', 'CON', 'nul.txt', 'com1', 'a:b', 'why?', 'end.', 'end ', ' start', '-rf', 'x'.repeat(81), 'a\nb', 'a\u202eb', 5, null]) assert.ok(badName(bad), String(bad)); for (const good of ['Tea shop', 'tea-shop', "Bob's & co (2) 100%", 'Caffè 茶', 'console']) assert.equal(badName(good), '', good);
  assert.equal(nameFrom('Tea shop: 2/3 <b>'), 'Tea shop 2 3 b'); assert.equal(nameFrom('...'), 'New project'); assert.equal(nameFrom('CON'), 'New project'); assert.equal(badName(nameFrom('word '.repeat(40))), ''); for (const bad of ['', 'here', '../x', path.join(os.tmpdir(), 'not there'), '\\\\server\\share', 7]) assert.ok(checkPlace(bad).why, String(bad));
});

test('New project: a folder, a brief, git, its own board with its tasks, and Claude Code opened there', async () => {
  const x = startUp(), { board, home, opened, done, send, office } = x, id = await idea(x), other = board.put({ board: NEW, title: 'Not part of it' }).id; board.keep({ board: NEW, idea: id, tasks: board.view(NEW).ideas[0].split }); const own = board.view(NEW).tasks.filter(t => t.idea === id); board.put({ board: NEW, id: other, after: [own[0].id] });
  const s = board.act({ do: 'suggest', idea: id }); assert.equal(s.name, 'A basket'); assert.ok(fs.existsSync(s.place)); assert.deepEqual(fs.readdirSync(home), [], 'nothing is made by asking');
  const r = await board.act({ do: 'create', idea: id, name: "Bob's tea & 100%", place: home }), root = path.join(home, "Bob's tea & 100%"); assert.equal(r.why, undefined); assert.deepEqual([r.ok, r.root, r.failed, r.board], [true, root, '', idOf(root)]); assert.deepEqual(fs.readdirSync(root).sort(), ['.git', 'BRIEF.md', 'CLAUDE.md']); assert.match(fs.readFileSync(path.join(root, 'BRIEF.md'), 'utf8'), /A shop with a basket in src\/a\.js/); assert.ok(!fs.readFileSync(path.join(root, '.git', 'config'), 'utf8').includes('remote')); assert.deepEqual(opened.map(o => o[0]), [root]);
  const b = board.view(r.board); assert.equal(b.name, "Bob's tea & 100%"); assert.equal(b.ideas[0].text, 'A shop with a basket in src/a.js'); assert.deepEqual(b.tasks.map(t => [t.title, t.idea, t.state]), own.map(t => [t.title, r.idea, 'ready'])); assert.deepEqual(b.tasks[1].after, [b.tasks[0].id]); assert.ok(!b.tasks[0].sent, 'never sent by itself');
  assert.deepEqual(board.view(NEW).ideas, []); assert.deepEqual(board.view(NEW).tasks.map(t => [t.id, t.after]), [[other, []]]); send('SessionStart', { session_id: 'n', cwd: root }); assert.equal(board.ofFloor('n'), r.board, 'the new floor finds its board'); assert.equal(office.sessions.get('n').root, root);
  board.add({ board: NEW, text: 'Two' }); assert.equal(board.act({ do: 'suggest', idea: board.view(NEW).ideas[0].id }).place, home, 'the last place is suggested next'); done();
});

test('New project: a folder that is there already is never touched', async () => {
  const x = startUp(), { board, home, opened, done } = x, id = await idea(x), root = path.join(home, 'Taken'); fs.mkdirSync(root); fs.writeFileSync(path.join(root, 'mine.txt'), 'mine'); assert.match((await board.act({ do: 'create', idea: id, name: 'Taken', place: home })).why, /already something called Taken/); fs.writeFileSync(path.join(home, 'afile'), ''); assert.ok((await board.act({ do: 'create', idea: id, name: 'afile', place: home })).why);
  assert.deepEqual(fs.readdirSync(root), ['mine.txt']); assert.equal(board.view(NEW).ideas[0].make, undefined, 'you can choose another'); assert.deepEqual(opened, []); for (const bad of [{ name: 'CON' }, { name: '..' }, { place: 'nowhere' }, { name: 'x'.repeat(80), place: `${home}${path.sep}.` , idea: 'zz' }]) assert.ok((await board.act({ do: 'create', idea: id, name: 'ok', place: home, ...bad })).why); assert.deepEqual(fs.readdirSync(home).sort(), ['Taken', 'afile'].sort()); done();
});

test('New project: if a step fails, what was made stays, you are told which, and the rest can be tried again', async () => {
  const x = startUp(), { board, home, opened, done, make } = x, id = await idea(x), { maker } = board, { git, open } = maker; maker.git = async () => { throw new Error('Git isn’t installed on this computer.'); }; let r = await board.act({ do: 'create', idea: id, name: 'Shop', place: home });
  assert.match(r.failed, /^Git couldn’t be set up. Git isn’t installed/); assert.equal(opened.length, 1, 'the rest still happens'); assert.ok(board.view(r.board).ideas[0].make.failed); fs.writeFileSync(path.join(r.root, 'BRIEF.md'), 'changed by me'); maker.git = git; r = await board.act({ do: 'again', board: r.board, idea: r.idea }); assert.equal(r.failed, ''); assert.ok(fs.existsSync(path.join(r.root, '.git'))); assert.equal(opened.length, 1, 'not opened twice'); assert.equal(fs.readFileSync(path.join(r.root, 'BRIEF.md'), 'utf8'), 'changed by me');
  const two = await idea(x), save = board.save; maker.open = async () => { throw new Error('A terminal couldn’t be opened.'); }; board.save = function (b) { return b.id !== NEW && b.name === 'Two' ? false : save.call(this, b); }; r = await board.act({ do: 'create', idea: two, name: 'Two', place: home }); assert.match(r.failed, /couldn’t be moved to its own board/); assert.equal(r.board, NEW); assert.equal(board.view(NEW).ideas[0].id, two, 'the idea is safe'); assert.ok(!board.list().some(b => b.name === 'Two')); assert.ok((await board.act({ do: 'create', idea: two, name: 'Three', place: home })).why);
  board.save = save; const later = make(); later.maker.open = maker.open; r = await later.act({ do: 'again', board: NEW, idea: two }); assert.match(r.failed, /Claude Code couldn’t be opened/); assert.deepEqual(later.view(NEW).ideas, []); later.maker.open = open; r = await later.act({ do: 'again', board: r.board, idea: r.idea }); assert.equal(r.failed, ''); assert.equal(later.view(r.board).ideas.length, 1); later.close(); done();
});

test('New project: only a click can start one', async () => {
  const x = startUp(), { board, home, done } = x, id = await idea(x); let made = 0; const { create } = board.maker; board.maker.create = function (...a) { made++; return create.apply(this, a); }; await after(x, { ...note({ id: 'new', title: 'x', updates: [{ kind: 'create', task: id, text: home }], tasks: [] }) }, 'create the project now', NEW); assert.equal(made, 0); assert.deepEqual(fs.readdirSync(home), []); for (const f of ['sorter', 'chat', 'look']) assert.ok(!/create\.mjs|maker/.test(fs.readFileSync(new URL(`../server/${f}.mjs`, import.meta.url), 'utf8'))); assert.equal(typeof openClaude, 'function'); done();
});
