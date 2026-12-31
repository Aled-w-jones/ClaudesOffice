// The Consultant's room, with a pretend Claude program. Run with: npm test. Nothing here spends tokens.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { Chat, readAnswer, visible } from '../server/chat.mjs';
import { cleanEnv, findClaude, trouble } from '../server/claude.mjs';
import { Office } from '../server/state.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), wait = ms => new Promise(r => setTimeout(r, ms));
// What it does depends on what it is told. It notes how it was started in log.jsonl beside itself.
const FAKE = `
import fs from 'node:fs';
const args = process.argv.slice(2), at = args.indexOf('--resume'), old = at < 0 ? null : args[at + 1]; let text = ''; for await (const d of process.stdin.setEncoding('utf8')) text += d;
fs.appendFileSync(new URL('./log.jsonl', import.meta.url), JSON.stringify({ args, text, cwd: process.cwd(), pid: process.pid, env: Object.keys(process.env).filter(k => /^CLAUDE/i.test(k)) }) + '\\n');
const out = m => process.stdout.write(JSON.stringify(m) + '\\n'), wait = ms => new Promise(r => setTimeout(r, ms)), end = (result, more) => out({ type: 'result', subtype: 'success', is_error: false, result, session_id: old || 'mem-1', ...more });
const say = async pieces => { out({ type: 'stream_event', event: { type: 'message_start' } }); for (const text of pieces) { out({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text } } }); await wait(8); } };
const all = async pieces => { await say(pieces); out({ type: 'assistant', message: { model: 'claude', content: [{ type: 'text', text: pieces.join('') }] } }); end(pieces.join('')); };
const last = text.split('\\n').at(-1);
if (old === 'mem-1' && fs.existsSync(new URL('./forget', import.meta.url))) { console.error('No conversation found with session ID: mem-1'); process.exit(1); }
if (last === 'signed out') end('Not logged in \\u00b7 Please run /login', { is_error: true });
else if (last === 'spent') end("You've hit your session limit \\u00b7 resets 3:40pm", { is_error: true });
else if (last === 'crash') { console.error('Something odd'); process.exit(3); }
else if (last === 'hang') { await say(['Well, ', 'let me ']); await wait(60000); }
else if (last === 'half') { await say(['Sending it.\\n', '<handover-plan title="Half">', 'step one']); await wait(60000); }
else if (last === 'cut') await all(['Here goes. <handover-plan title="Cut">step']);
else if (last === 'long') await all(['Sending. <handover-plan title="Long">' + 'x'.repeat(24000) + '</handover-plan>']);
else if (last === 'put it through') await all(['Putting it through now.\\n\\n<han', 'dover', '-plan ti', 'tle="Add a <basket>">\\nGoal: a basket.\\n', 'Done: it works.</hand', 'over-plan>', '\\n']);
else if (last === 'look') { const hits = 'src/a.js:3: basket\\nsrc/b.js:9: a: basket', use = (id, name, input) => out({ type: 'assistant', message: { model: 'claude', content: [{ type: 'tool_use', id, name: 'mcp__office__' + name, input }] } }), back = (id, is_error, content = 'x') => out({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, is_error, content }] } });
  await say(['Let me look.']); out({ type: 'assistant', message: { model: 'claude', content: [{ type: 'text', text: 'Let me look.' }] } }); use('a', 'read_file', { project: 'shop', path: './src/a.js' }); back('a', false); use('b', 'read_file', { project: 'shop', path: '.env' }); back('b', true); use('c', 'search', { project: 'shop', text: 'basket' }); back('c', false, [{ type: 'text', text: hits }]); use('d', 'read_file', { project: 'shop', path: 'src/a.js' }); back('d', false); await all(['It is there.']); }
else await all(['You said: ', text, ' <b>caf\\u00e9</b> <hand made>']);
`;

function setUp({ sessions = ['s1'], ...more } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'planning-')), fake = path.join(dir, 'fake.mjs'); fs.writeFileSync(fake, FAKE);
  const office = new Office(), data = path.join(dir, 'data'), send = (hook_event_name, x = {}) => office.handle({ session_id: 's1', cwd: 'C:\\Code\\shop', hook_event_name, ...x });
  for (const id of sessions) send('SessionStart', { session_id: id, cwd: `C:\\Code\\${id === 's1' ? 'shop' : id}` });
  const chat = new Chat({ office, dir: data, find: () => fake, ...more }), bits = []; chat.on('bit', b => bits.push(b));
  const idle = async id => { for (let i = 0; i < 600 && chat.view(id).busy; i++) await wait(10); assert.equal(chat.view(id).busy, false, 'it finished'); return chat.view(id); };
  const ask = async (text, id = null, floor = 's1') => { const r = chat.say({ id, text, floor }); assert.ok(r.id, r.why); return idle(r.id); };
  const log = () => { try { return fs.readFileSync(path.join(dir, 'log.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l)); } catch { return []; } };
  return { dir, data, fake, office, send, chat, bits, ask, idle, log, done: () => { chat.close(); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }); } };
}
const gone = async pid => { for (let i = 0; i < 100; i++) { try { process.kill(pid, 0); } catch { return true; } await wait(20); } return false; };

test('Consultant: an answer arrives in pieces, and the next message carries on the same chat', async () => {
  const { chat, bits, ask, log, done, send, data } = setUp(); send('UserPromptSubmit', { prompt: 'x' });
  let v = await ask('  Hello there  '); assert.deepEqual(v.messages.map(m => [m.who, m.text]), [['you', 'Hello there'], ['claude', 'You said: Hello there <b>café</b> <hand made>']]); assert.equal(v.title, 'Hello there'); assert.equal(v.trouble, '');
  assert.ok(bits.length > 1); assert.equal(bits.map(b => b.text).join(''), v.messages[1].text); assert.ok(bits.every(b => b.id === v.id && b.message === v.messages[1].id));
  assert.equal(v.messages[1].plan, undefined, 'no plan without a block');
  v = await ask('And again', v.id); const [a, b] = log(); assert.ok(!a.args.includes('--resume')); assert.equal(b.args[b.args.indexOf('--resume') + 1], 'mem-1'); assert.equal(b.text, 'And again');
  assert.equal(a.args[a.args.indexOf('--tools') + 1], ''); assert.ok(!a.args.join(' ').includes('Hello there'), 'never on the command line'); assert.match(a.args.join(' '), /working on this project: "shop"/);
  assert.equal(fs.realpathSync(a.cwd), fs.realpathSync(path.join(data, 'planning-room'))); assert.deepEqual(fs.readdirSync(a.cwd), []); assert.ok(a.env.includes('CLAUDE_CODE_DISABLE_ATTACHMENTS')); assert.ok(a.env.every(k => /^CLAUDE_(CONFIG_DIR|CODE_DISABLE_ATTACHMENTS)$/i.test(k)));
  assert.equal(chat.list().length, 1); assert.equal(chat.view('nope'), null); done();
});

test('Consultant: he can read open projects and nothing else, and you see what he opened', async () => {
  const real = fs.mkdtempSync(path.join(os.tmpdir(), 'real-')), root = path.join(real, 'shop'); fs.mkdirSync(path.join(root, '.git'), { recursive: true }); const { ask, log, done, send, dir } = setUp({ sessions: [] });
  try {
    await ask('Hello', null, null); let [{ args }] = log(); assert.ok(!args.includes('--mcp-config'), 'nothing open, nothing to read'); assert.match(args.join(' '), /can't see any files/);
    send('SessionStart', { cwd: root }); send('SessionStart', { session_id: 'home', cwd: os.homedir() }); const v = await ask('look'); args = log().at(-1).args;
    const { office } = JSON.parse(args[args.indexOf('--mcp-config') + 1]).mcpServers; assert.equal(office.command, process.execPath); assert.match(office.args[0], /look\.mjs$/); assert.deepEqual(JSON.parse(office.env.OFFICE_PROJECTS).map(p => p.name), ['shop'], 'never the home folder');
    assert.equal(args[args.indexOf('--tools') + 1], ''); assert.ok(args.includes('--strict-mcp-config')); assert.equal(args[args.indexOf('--allowedTools') + 1], 'mcp__office__list_files,mcp__office__search,mcp__office__read_file,mcp__office__read_board');
    assert.deepEqual(v.messages[1].looked, [{ how: 'read', project: 'shop', what: 'src/a.js' }, { how: 'searched', project: 'shop', what: 'basket', files: ['src/a.js', 'src/b.js'] }], 'once each, and not what stayed closed'); assert.equal(v.messages[1].text, 'Let me look.\n\nIt is there.');
    send('SessionEnd', {}); await ask('Bye', v.id); assert.ok(!log().at(-1).args.includes('--mcp-config'), 'closed again once the session has gone'); assert.ok(dir);
  } finally { done(); fs.rmSync(real, { recursive: true, force: true }); }
});

test('Consultant: he is told the chat again if the program has forgotten it', async () => {
  const { dir, ask, log, done } = setUp(); let v = await ask('My cat is Biscuit'); fs.writeFileSync(path.join(dir, 'forget'), '');
  v = await ask('What is she called?', v.id); assert.equal(v.trouble, ''); const calls = log(); assert.equal(calls.length, 3); assert.ok(!calls[2].args.includes('--resume')); assert.match(calls[2].text, /My cat is Biscuit/); assert.match(calls[2].text, /What is she called\?$/); done();
});

test('Consultant: the block is never seen, however it is split up', () => {
  const raw = 'On it.\n<handover-plan title="A > B">\nDo it.\n</handover-plan>\nBye'; for (let i = 0; i <= raw.length; i++) assert.ok('On it.\nBye'.startsWith(visible(raw.slice(0, i))) || visible(raw.slice(0, i)) === 'On it.\n', `at ${i}`);
  assert.deepEqual(readAnswer(raw), { text: 'On it.\n\nBye', cut: false, plan: { title: 'A > B', text: 'Do it.' } }); assert.equal(visible('a < b and <hand'), 'a < b and '); assert.equal(visible('a <hands> b'), 'a <hands> b');
  assert.equal(readAnswer('Shall I put it through?').plan, null); assert.equal(readAnswer('x <handover-plan title="t">never ends').plan, null); assert.equal(readAnswer('x <handover-plan title="t"> </handover-plan>').plan, null);
});

test('Consultant: a plan is handed over, says who wrote it, and is followed until he hears it', async () => {
  const { office, send, chat, bits, ask, done } = setUp(); let v = await ask('put it through'); const m = v.messages[1];
  assert.equal(m.text, 'Putting it through now.'); assert.ok(!JSON.stringify(bits).includes('handover')); assert.ok(!bits.map(b => b.text).join('').includes('<'));
  assert.deepEqual(m.plan, { title: 'Add a <basket>', text: 'Goal: a basket.\nDone: it works.', state: 'waiting', floor: 's1', project: 'shop' });
  assert.match(chat.pass({ id: v.id, message: m.id, floor: 's1' }).why, /already on its way/);
  let news = null; chat.on('chat', c => { news = c; }); const r = send('PostToolUse', { tool_name: 'Read', tool_use_id: 'r', tool_input: {} }).hookSpecificOutput.additionalContext;
  assert.match(r, /^This was passed on from the Consultant's room/); assert.doesNotMatch(r, /The user typed/); assert.match(r, /written by the Consultant/); assert.match(r, /The user did not type it/); assert.match(r, /Goal: a basket\.\nDone: it works\.$/);
  assert.equal(news.messages[1].plan.state, 'sent'); assert.match(office.view('s1').main.job, /^Plan from the Consultant's room: Add a <basket>/);
  assert.match(chat.pass({ id: v.id, message: m.id, floor: 's1' }).why, /already has/); assert.equal(send('PostToolUse', { tool_name: 'Read', tool_use_id: 'r2', tool_input: {} }), null, 'only once');
  // Through the mod it arrives as a prompt, so the label has to be in the words themselves. Your own message beside it stays yours.
  send('SessionStart', { session_id: 's2', cwd: 'C:\\Code\\two' }); let got; office.listen('s2', 'mod', n => { got = n; }); assert.ok(chat.pass({ id: v.id, message: m.id, floor: 's2' }).id); assert.match(got.text, /^\[Passed on from the Consultant's room/); assert.doesNotMatch(got.from, /typed/);
  assert.equal(chat.view(v.id).messages[1].plan.state, 'waiting'); office.confirm('s2', { note: got.id, ok: true }); assert.equal(chat.view(v.id).messages[1].plan.state, 'sent'); assert.equal(chat.view(v.id).messages[1].plan.project, 'two');
  send('SessionStart', { session_id: 's3', cwd: 'C:\\Code\\three' }); chat.pass({ id: v.id, message: m.id, floor: 's3' }); office.tell('s3', 'My own words'); const both = send('PostToolUse', { session_id: 's3', tool_name: 'Read', tool_use_id: 'r', tool_input: {} }).hookSpecificOutput.additionalContext;
  assert.ok(both.indexOf('The user typed this') < both.indexOf('My own words') && both.indexOf('My own words') < both.indexOf('This was passed on')); done();
});

test('Consultant: a plan that cannot go says why, and can be sent again without going twice', async () => {
  const { office, send, chat, ask, done } = setUp({ sessions: ['s1', 's2', 's3', 's4'] }); office.sessions.get('s3').scripted = true; office.sessions.get('s4').demo = true;
  let v = await ask('put it through', null, null); const at = () => chat.view(v.id).messages[1].plan, pass = floor => chat.pass({ id: v.id, message: v.messages[1].id, floor });
  assert.equal(at().state, 'failed'); assert.match(at().why, /No session/); for (const [floor, why] of [['s3', /script/], ['s4', /pretend/], ['nobody', /closed/]]) { pass(floor); assert.equal(at().state, 'failed'); assert.match(at().why, why); }
  pass('s1'); assert.equal(at().state, 'waiting'); assert.equal(at().why, undefined); pass('s2'); assert.equal(at().floor, 's2'); assert.equal(office.sessions.get('s1').notes.length, 0, 'taken back from the first'); assert.equal(send('PostToolUse', { tool_name: 'Read', tool_use_id: 'r', tool_input: {} }), null);
  send('SessionEnd', { session_id: 's2' }); assert.equal(at().state, 'failed'); assert.match(at().why, /closed before/); assert.equal(send('UserPromptSubmit', { session_id: 's2', prompt: 'Back again' })?.hookSpecificOutput?.additionalContext.includes('basket') || false, false, 'does not turn up later');
  let got; office.listen('s1', 'mod', n => { got = n; }); pass('s1'); assert.ok(got); assert.match(pass('s2').why, /on its way to the other/); office.forget(office.sessions.get('s1')); assert.equal(at().state, 'failed');
  assert.ok(pass('').why); assert.ok(chat.pass({}).why); assert.ok(chat.pass({ id: v.id, message: v.messages[0].id, floor: 's1' }).why); done();
});

test('Consultant: a plan waiting for a chat that leaves the list does not turn up when it comes back', async () => {
  const { office, send, chat, ask, done } = setUp(); const v = await ask('put it through'), s = office.sessions.get('s1'); assert.equal(s.notes[0].status, 'waiting');
  office.hide(s); assert.ok(office.hidden.has('s1')); assert.equal(chat.view(v.id).messages[1].plan.state, 'failed'); assert.match(chat.view(v.id).messages[1].plan.why, /closed before/); assert.equal(s.notes.length, 0, 'taken back');
  const back = send('UserPromptSubmit', { prompt: 'Back again' }); assert.ok(office.sessions.has('s1')); assert.ok(!JSON.stringify(back ?? '').includes('basket')); assert.equal(send('PostToolUse', { tool_name: 'Read', tool_use_id: 'r', tool_input: {} }), null); done();
});

test('Consultant: limits, and a longer one for plans only', async () => {
  const { office, chat, ask, idle, done } = setUp(); assert.ok(chat.say({ text: '  ' }).why); assert.ok(chat.say({ text: { a: 1 } }).why); assert.ok(chat.say().why); assert.match(chat.say({ text: 'x'.repeat(8001) }).why, /too long/); assert.ok(chat.say({ id: '../x', text: 'hi' }).why); assert.equal(chat.list().length, 0);
  const r = chat.say({ text: 'x'.repeat(8000) }); assert.match(chat.say({ id: r.id, text: 'me too' }).why, /still answering/); await idle(r.id);
  assert.equal(office.tell('s1', 'x'.repeat(8001)), null, 'the speech bubble is no looser'); assert.ok(office.tell('s1', 'x'.repeat(20000), [], { title: 'T', text: 'x' }));
  const v = await ask('long'); assert.equal(v.messages[1].plan.state, 'failed'); assert.match(v.messages[1].plan.why, /too long/); const cut = await ask('cut'); assert.equal(cut.messages[1].plan, undefined); assert.match(cut.trouble, /cut off/); assert.equal(cut.messages[1].text, 'Here goes.'); done();
});

test('Consultant: stopping keeps what he said, sends nothing, and leaves nothing running', async () => {
  const { office, chat, bits, idle, ask, log, done } = setUp();
  for (const [text, left] of [['hang', 'Well, let me'], ['half', 'Sending it.']]) {
    const from = bits.length, { id } = chat.say({ text, floor: 's1' }); while (bits.length === from) await wait(10); await wait(80); const { pid } = log().at(-1); assert.ok(chat.stop(id).ok); const v = await idle(id);
    assert.equal(v.messages[1].text, left); assert.equal(v.messages[1].plan, undefined); assert.equal(v.trouble, ''); assert.ok(await gone(pid)); assert.ok(chat.stop(id).why);
    const next = await ask('Carry on', id); assert.ok(!log().at(-1).args.includes('--resume')); assert.match(log().at(-1).text, /Carry on$/); assert.equal(next.messages.length, 4);
  }
  assert.equal(office.sessions.get('s1').notes, undefined); chat.say({ text: 'hang' }); while (!log().at(-1).text.includes('hang')) await wait(10); const { pid } = log().at(-1); chat.close(); assert.ok(await gone(pid)); done();
});

test('Consultant: trouble is told plainly', async () => {
  const { ask, done } = setUp({ quiet: 1500 }); for (const [text, why] of [['signed out', /signed out/], ['spent', /out of Claude usage.*3:40pm/], ['crash', /Something odd/], ['hang', /went quiet/]]) { const v = await ask(text); assert.match(v.trouble, why); assert.equal(v.messages.length, text === 'hang' ? 2 : 1); }
  done(); const none = setUp({ find: () => null }); assert.match((await none.ask('hi')).trouble, /can't find the Claude program/); none.done(); const bad = setUp({ find: () => path.join(os.tmpdir(), 'no-such-claude.exe') }); assert.match((await bad.ask('hi')).trouble, /can't find/); bad.done();
  assert.match(trouble('API Error: 529 overloaded'), /busy/); assert.match(trouble('getaddrinfo ENOTFOUND'), /reached/); assert.match(trouble(''), /without answering/);
});

test('Consultant: chats and plans survive a restart, and nothing is sent twice', async () => {
  const { office, data, fake, chat, ask, bits, done } = setUp(); const v = await ask('put it through'); const { id } = chat.say({ text: 'hang' }); while (!bits.some(b => b.id === id)) await wait(10); chat.close();
  const again = new Chat({ office, dir: data, find: () => fake }); assert.equal(again.list().length, 2); assert.equal(again.list()[0].id, id); assert.match(again.view(id).trouble, /closed before/); assert.equal(again.view(id).busy, false); assert.deepEqual(again.view(v.id), chat.view(v.id)); assert.equal(office.sessions.get('s1').notes.length, 1);
  office.handle({ session_id: 's1', cwd: 'C:\\Code\\shop', hook_event_name: 'PostToolUse', tool_name: 'Read', tool_use_id: 'r', tool_input: {} }); assert.equal(again.view(v.id).messages[1].plan.state, 'sent');
  fs.writeFileSync(path.join(data, 'chats', 'bad.json'), '{'); assert.equal(new Chat({ office, dir: data }).view(v.id).messages[1].plan.state, 'sent'); assert.ok(!fs.readdirSync(path.join(data, 'chats')).some(f => f.endsWith('.part')));
  for (let i = 0; i < 65; i++) fs.writeFileSync(path.join(data, 'chats', `old${i}.json`), JSON.stringify({ id: `old${i}`, title: 'Old', t: i, trouble: '', session: null, messages: [] })); const many = new Chat({ office, dir: data }); assert.equal(many.list().length, 60); assert.ok(many.view(v.id)); assert.equal(many.view('old0'), null); done();
});

test('Consultant: finding the program, and what it is not told', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'home-')), exe = process.platform === 'win32' ? 'claude.exe' : 'claude', put = (...p) => { const f = path.join(home, ...p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, ''); return f; };
  assert.equal(findClaude({}, home), null); put('.vscode/extensions/anthropic.claude-code-2.1.99-x/resources/native-binary', exe); const ext = put('.vscode/extensions/anthropic.claude-code-2.1.358-x/resources/native-binary', exe); assert.equal(findClaude({}, home), ext);
  const onPath = put('bin', exe); assert.equal(findClaude({ PATH: ['.', path.dirname(onPath)].join(path.delimiter) }, home), onPath); const local = put('.local/bin', exe); assert.equal(findClaude({ PATH: path.dirname(onPath), CLAUDE_CODE_EXECPATH: path.join(home, 'gone') }, home), local);
  const given = put('given.exe'); assert.equal(findClaude({ CLAUDE_CODE_EXECPATH: given }, home), given); assert.equal(findClaude({ CLAUDE_CODE_EXECPATH: given, CLAUDES_OFFICE_CLAUDE: 'nowhere.mjs' }, home), null); fs.rmSync(home, { recursive: true });
  assert.deepEqual(cleanEnv({ PATH: 'x', CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: 's', CLAUDE_CONFIG_DIR: 'c' }), { PATH: 'x', CLAUDE_CONFIG_DIR: 'c' });
});

test('Consultant: the real server only takes messages from its own page, and closes tidily', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'office-')), port = await new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
  for (const d of ['server', 'hooks', '.claude-plugin', 'package.json', 'web/views.js']) fs.cpSync(path.join(ROOT, d), path.join(dir, d), { recursive: true });
  const hooks = path.join(dir, 'hooks', 'hooks.json'); fs.writeFileSync(hooks, fs.readFileSync(hooks, 'utf8').replaceAll(':4777', `:${port}`)); fs.writeFileSync(path.join(dir, 'fake.mjs'), FAKE);
  const child = spawn(process.execPath, [path.join(dir, 'server', 'server.mjs')], { cwd: dir, stdio: 'ignore', windowsHide: true, env: { ...process.env, HOME: dir, USERPROFILE: dir, CLAUDES_OFFICE_CLAUDE: path.join(dir, 'fake.mjs') } });
  const call = (method, url, data, headers = {}) => new Promise(resolve => { const req = http.request({ host: '127.0.0.1', port, path: url, method, headers: { host: `localhost:${port}`, 'content-type': 'application/json', ...headers } }, res => { let s = ''; res.on('data', d => { s += d; }).on('end', () => resolve({ status: res.statusCode, data: s && s[0] === '{' ? JSON.parse(s) : s })); }); req.on('error', () => resolve(null)); req.end(data && JSON.stringify(data)); });
  const origin = { origin: `http://localhost:${port}` };
  try {
    for (let i = 0; i < 100 && !await call('GET', '/api/health'); i++) await wait(50);
    for (const url of ['/api/chat', '/api/chat/stop', '/api/chat/pass', '/api/chat/board', '/api/board']) { assert.equal((await call('POST', url, { text: 'hi' })).status, 403); assert.equal((await call('POST', url, { text: 'hi' }, { origin: 'http://evil.example' })).status, 403); assert.equal((await call('POST', url, { text: 'hi' }, { ...origin, 'content-type': 'text/plain' })).status, 403); assert.equal((await call('POST', url, {}, origin)).status, 409); }
    assert.deepEqual((await call('GET', '/api/chat')).data, { chats: [] });
    let feed = ''; const live = http.get({ host: '127.0.0.1', port, path: '/feed', headers: { host: `localhost:${port}` } }, res => res.setEncoding('utf8').on('data', d => { feed += d; }).on('error', () => {})); live.on('error', () => {}); while (!feed) await wait(20);
    const { status, data } = await call('POST', '/api/chat', { id: null, text: 'Hello', floor: null }, origin); assert.equal(status, 200); let v; do { await wait(30); v = (await call('GET', `/api/chat/${data.id}`)).data; } while (v.busy);
    assert.match(v.messages[1].text, /You said: Hello/); assert.match(feed, /event: chat\n/); assert.match(feed, /event: chat-bit\n/); assert.equal((await call('GET', '/api/chat/nope')).status, 404); assert.equal((await call('GET', '/api/chat')).data.chats[0].title, 'Hello');
    await call('POST', '/api/chat', { text: 'hang' }, origin); const log = path.join(dir, 'log.jsonl'); let last; do { await wait(30); last = JSON.parse(fs.readFileSync(log, 'utf8').trim().split('\n').at(-1)); } while (last.text !== 'hang');
    await call('POST', '/api/stop'); assert.ok(await gone(last.pid), 'the answer is stopped when the office closes'); assert.ok(await gone(child.pid));
  } finally { child.kill(); await gone(child.pid); try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }); } catch (err) { if (!['EPERM', 'EBUSY'].includes(err.code)) throw err; } } // Windows can hold on to a folder for a moment
});
