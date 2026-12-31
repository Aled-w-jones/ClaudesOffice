// Opening projects in VS Code, and the floors that wait for Claude, with a pretend VS Code. Nothing real is opened. Run with: npm test.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { idOf } from '../server/board.mjs';
import { NEW } from '../server/sorter.mjs';
import { Office } from '../server/state.mjs';
import { Editor, codeEnv, findCode } from '../server/vscode.mjs';
import { setUp, wait } from './boards.mjs';

const NAMES = ['tea shop', "Bob's tea & 100% (2) %PATH% ^!$(x)", 'Caffè 茶'], TAB = 'vscode://anthropic.claude-code/open';
// It notes what it was started with. If ready.txt is there it also leaves the marker that Claude Code's extension does.
const FAKE = `import fs from 'node:fs'; const at = f => new URL(f, import.meta.url), args = process.argv.slice(2); fs.appendFileSync(at('./code.jsonl'), JSON.stringify({ args, env: Object.keys(process.env) }) + '\\n'); if (fs.existsSync(at('./crash'))) process.exit(1); if (args[0] === '--new-window' && fs.existsSync(at('./ready.txt'))) fs.writeFileSync(at('./.claude/ide/123.lock'), String(Date.now()));`;

const start = (more = {}) => {
  const x = setUp({ sessions: [], ...more }), home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'code & co-'))), fake = path.join(home, 'code.mjs'), projects = path.join(home, 'my projects'); fs.mkdirSync(path.join(home, '.claude', 'ide'), { recursive: true }); fs.mkdirSync(path.join(home, '.vscode', 'extensions', 'anthropic.claude-code-1.2.3'), { recursive: true }); fs.mkdirSync(projects); fs.writeFileSync(fake, FAKE);
  const was = process.env.CLAUDE_CONFIG_DIR; delete process.env.CLAUDE_CONFIG_DIR; const editor = x.board.maker.editor = new Editor({ find: () => fake, home, every: 20, patience: 5000 }); x.board.maker.git = async root => { fs.mkdirSync(path.join(root, '.git')); };
  const calls = () => { try { return fs.readFileSync(path.join(home, 'code.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l)); } catch { return []; } }, until = async (what, why) => { for (let i = 0; i < 400; i++) { if (what()) return; await wait(10); } assert.fail(why || String(what)); };
  const make = async (name = 'tea shop') => { const { idea } = x.board.add({ board: NEW, text: 'A bot' }); await until(() => x.board.view(NEW).ideas.find(i => i.id === idea).state === 'check'); const r = await x.board.act({ do: 'create', idea, name, place: projects }); return { ...r, idea }; };
  const { office } = x, only = () => { const all = office.views(); assert.equal(all.length, 1, JSON.stringify(all.map(v => [v.project, !!v.waiting]))); return all[0]; };
  return { ...x, home, fake, projects, editor, calls, until, make, only, ready: () => fs.writeFileSync(path.join(home, 'ready.txt'), ''), done: () => { if (was !== undefined) process.env.CLAUDE_CONFIG_DIR = was; editor.close(); x.done(); fs.rmSync(home, { recursive: true, force: true, maxRetries: 20, retryDelay: 50 }); } };
};

test('VS Code: it is started directly, with the folder as one plain argument and none of our settings', async () => {
  const x = start(); process.env.CLAUDE_TEST_SECRET = process.env.VSCODE_TEST_X = process.env.ELECTRON_RUN_AS_NODE = '1';
  try { for (const n of NAMES) await x.editor.run('--new-window', path.join(x.projects, n)); } finally { delete process.env.CLAUDE_TEST_SECRET; delete process.env.VSCODE_TEST_X; delete process.env.ELECTRON_RUN_AS_NODE; }
  assert.deepEqual(x.calls().map(c => c.args), NAMES.map(n => ['--new-window', path.join(x.projects, n)])); for (const c of x.calls()) assert.ok(!c.env.some(k => /^(CLAUDE_TEST|VSCODE_|ELECTRON_)/i.test(k)));
  assert.deepEqual(Object.keys(codeEnv({ PATH: 'a', CLAUDECODE: '1', VSCODE_PID: '2', GIT_DIR: '3', CLAUDE_CONFIG_DIR: '4' })), ['PATH', 'CLAUDE_CONFIG_DIR']);
  const code = fs.readFileSync(new URL('../server/vscode.mjs', import.meta.url), 'utf8'); assert.ok(!/shell: true|exec\(|cmd\.exe|powershell/i.test(code)); assert.equal(findCode({ OFFICE_VSCODE: path.join(x.home, 'no.exe') }, x.home), null);
  if (process.platform === 'win32') { const at = path.join(x.home, 'Microsoft VS Code'); fs.mkdirSync(path.join(at, 'bin'), { recursive: true }); fs.writeFileSync(path.join(at, 'Code.exe'), ''); fs.writeFileSync(path.join(at, 'bin', 'code.cmd'), ''); assert.equal(findCode({ PATH: path.join(at, 'bin') }, x.home), path.join(at, 'Code.exe'), 'never the script'); assert.equal(findCode({ ProgramFiles: x.home }, x.home), path.join(at, 'Code.exe')); assert.equal(findCode({ PATH: '' }, x.home), null); }
  x.done();
});

test('VS Code: a new project opens there, its floor waits, and Claude moves in when he connects', async () => {
  for (const name of NAMES) {
    const x = start(), { office, board } = x; let early = null; const { git } = board.maker; board.maker.git = async r => { early = x.only().waiting; await git(r); }; const r = await x.make(name), root = path.join(x.projects, name); assert.equal(r.failed, ''); assert.ok(early, 'the floor is there before VS Code is even asked');
    assert.deepEqual(x.calls().map(c => c.args), [['--new-window', root]]); const w = x.only(); assert.equal(w.project, name); assert.equal(w.main.label, 'Waiting for Claude'); assert.equal(w.waiting.step, 'open'); assert.match(w.waiting.text, /send him a message/); assert.equal(w.waiting.project, idOf(root));
    assert.equal(office.sessions.size, 0); assert.equal(office.tell(w.id, 'hello'), null); board.put({ board: r.board, title: 'Do it' }); const [t] = board.view(r.board).tasks; assert.match(board.send({ board: r.board, id: t.id, floor: w.id }).why, /isn’t open/); assert.ok(!board.view(r.board).tasks[0].sent);
    x.send('SessionStart', { session_id: 'n1', cwd: process.platform === 'win32' ? root[0].toLowerCase() + root.slice(1) : root }); const v = x.only(); assert.deepEqual([v.id, v.floor, v.took, v.waiting], ['n1', w.floor, w.id, undefined]); assert.equal(office.waiting.size, 0); assert.equal(board.ofFloor('n1'), r.board); assert.ok(board.send({ board: r.board, id: t.id, floor: 'n1' }).ok); x.done();
  }
});

test('VS Code: Claude is opened there once VS Code is ready, but not if he has come already, and nothing is ever sent to him', async () => {
  const x = start(); await x.make(); await wait(120); assert.equal(x.calls().length, 1, 'it waits until the folder is trusted'); x.ready(); fs.writeFileSync(path.join(x.home, '.claude', 'ide', '9.lock'), 'secret'); await x.until(() => x.calls().length === 3); await wait(80);
  assert.deepEqual(x.calls().slice(1).map(c => c.args), [['--new-window', path.join(x.projects, 'tea shop')], ['--open-url', '--', TAB]]); assert.equal(x.editor.watching.size, 0); x.done();
  const y = start(); await y.make(); y.send('SessionStart', { session_id: 'n', cwd: path.join(y.projects, 'tea shop') }); fs.writeFileSync(path.join(y.home, '.claude', 'ide', '9.lock'), ''); await y.until(() => !y.editor.watching.size); assert.equal(y.calls().length, 1); y.done();
});

test('VS Code: if it isn’t there, or doesn’t start, you are told so and the floor stays', async () => {
  const x = start(); x.editor.find = () => null; const r = await x.make(); assert.match(r.failed, /couldn’t be opened in VS Code\. I can’t find VS Code/); let w = x.only(); assert.equal(w.waiting.step, 'failed'); assert.match(w.waiting.text, /^I can’t find VS Code/); assert.match((await x.board.act({ do: 'code', floor: w.id })).why, /can’t find VS Code/);
  x.editor.find = () => x.fake; fs.writeFileSync(path.join(x.home, 'crash'), ''); assert.match((await x.board.act({ do: 'code', floor: w.id })).why, /didn’t start/); fs.rmSync(path.join(x.home, 'crash')); assert.ok((await x.board.act({ do: 'code', floor: w.id })).ok); w = x.only(); assert.equal(w.waiting.step, 'open'); assert.equal(x.board.view(r.board).ideas[0].make.failed, null, 'it stops asking');
  fs.rmSync(path.join(x.home, '.vscode'), { recursive: true }); await x.board.act({ do: 'code', floor: w.id }); assert.match(x.only().waiting.text, /extension isn’t in VS Code yet/); x.done();
});

test('Waiting floor: it says what to do if nobody connects, survives a restart, and can be hidden', async () => {
  const x = start(), dir = path.join(x.home, 'data'), root = path.join(x.projects, 'tea shop'), file = path.join(dir, 'state.json'), open = () => new Office({ saveFile: file, patience: 40 }); fs.mkdirSync(root); let o = open(); o.handle({ session_id: 'a', cwd: x.home, hook_event_name: 'SessionStart' }); const w = o.expect({ root, name: 'tea shop', project: 'abc', step: 'open' }); assert.equal(w.floor, 2); o.tick(); assert.ok(!/hasn’t connected yet/.test(o.view(w.id).waiting.text)); await wait(60); let told = 0; o.on('change', () => told++); o.tick(); o.tick(); assert.equal(told, 1); assert.match(o.view(w.id).waiting.text, /hasn’t connected yet.*Start Claude.*reload-plugins/); o.saveNow();
  o = open(); let all = o.views(); assert.deepEqual(all.map(v => [v.project, v.floor, !!v.waiting]).at(-1), ['tea shop', 2, true]); assert.equal(all.length, 2); o.handle({ session_id: 'b', cwd: root, hook_event_name: 'SessionStart' }); assert.equal(o.sessions.get('b').floor, 2); assert.equal(o.views().length, 2); o.saveNow(); assert.equal(open().waiting.size, 0, 'it doesn’t come back');
  assert.equal(o.expect({ root, name: 'x', project: 'abc' }), null, 'he is there already'); o.handle({ session_id: 'c', cwd: root, entrypoint: 'sdk-cli', hook_event_name: 'SessionStart' });
  const two = path.join(x.projects, 'two'); fs.mkdirSync(two); const v = o.expect({ root: two, name: 'two', project: 'def' }), gone = []; o.on('gone', id => gone.push(id)); o.handle({ session_id: 'd', cwd: two, entrypoint: 'sdk-cli', hook_event_name: 'SessionStart' }); assert.ok(o.waiting.has(v.id), 'a script isn’t Claude moving in'); assert.ok(o.dismiss(v.id)); assert.deepEqual(gone, [v.id]); assert.ok(!o.dismiss(v.id)); assert.ok(fs.existsSync(two));
  o.expect({ root: two, name: 'two', project: 'def' }); fs.rmdirSync(two); assert.equal(open().waiting.size, 0, 'its folder has gone'); x.done();
});

test('Waiting floor: it comes back if he closes before you have asked for anything, and not after', async () => {
  const x = start(); await x.make(); const root = path.join(x.projects, 'tea shop'), { office } = x, n = x.only().floor, end = id => { x.send('SessionEnd', { session_id: id, cwd: root }); office.sessions.get(id).endedAt -= 60_000; office.tick(); };
  x.send('SessionStart', { session_id: 'n1', cwd: root }); end('n1'); let v = x.only(); assert.equal(v.waiting.step, 'closed'); assert.equal(v.floor, n); assert.match(v.waiting.text, /Press Open in VS Code/);
  x.send('SessionStart', { session_id: 'n1', cwd: root, source: 'resume' }); assert.deepEqual([x.only().id, x.only().floor], ['n1', n], 'the same chat, opened again'); end('n1'); x.send('SessionStart', { session_id: 'n2', cwd: root }); assert.equal(x.only().id, 'n2'); x.send('UserPromptSubmit', { session_id: 'n2', cwd: root, prompt: 'go' }); end('n2'); assert.deepEqual(office.views(), [], 'as any other floor'); x.done();
});

test('VS Code: a project made before this opens from its board, which is left as it was', async () => {
  const x = start(), r = await x.make(); x.office.dismiss(x.only().id); x.board.put({ board: r.board, title: 'One' }); const file = x.board.file(r.board), was = fs.readFileSync(file, 'utf8'), n = x.calls().length; const [a, b] = await Promise.all([x.board.act({ do: 'code', board: r.board }), x.board.act({ do: 'code', board: r.board })]); assert.ok(a.ok); assert.match(b.why, /being opened already/);
  assert.equal(x.calls().length, n + 1); assert.equal(x.only().project, 'tea shop'); assert.equal(fs.readFileSync(file, 'utf8'), was); await x.board.act({ do: 'code', floor: x.only().id, start: true }); assert.deepEqual(x.calls().at(-1).args, ['--open-url', '--', TAB]);
  for (const bad of [{}, { board: NEW }, { board: 'nope' }, { floor: 'nope' }, { floor: 5 }, { board: { root: x.home } }, { root: x.home }, { board: x.projects }]) assert.ok((await x.board.act({ do: 'code', ...bad })).why, JSON.stringify(bad)); assert.equal(x.calls().length, n + 3, 'nothing opened'); x.office.dismiss(x.only().id); fs.rmSync(path.join(x.projects, 'tea shop'), { recursive: true }); assert.match((await x.board.act({ do: 'code', board: r.board })).why, /folder isn’t there any more/); assert.deepEqual(x.office.views(), []); x.done();
});
