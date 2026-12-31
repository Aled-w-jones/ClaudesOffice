// Run with: npm test. Feeds the office the same events Claude Code sends and checks what you'd see.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { checkC4, isProject, liveBoxes, loadC4, mapText, sketchC4 } from '../server/c4.mjs';
import { picture } from '../server/demo.mjs';
import { clean, department, describe, doing, nextTime, outOfTokens, plain, shortPath, yourWords } from '../server/describe.mjs';
import { Letters } from '../server/letters.mjs';
import { HERE, OpenChats, isRunning } from '../server/open.mjs';
import { findImages, imageType } from '../server/shots.mjs';
import { Office, modelName } from '../server/state.mjs';
import { along, layOut } from '../web/layout.js';

const ROOT = 'C:\\Code\\shop';
const start = () => { const office = new Office(); const send = (hook_event_name, more = {}) => office.handle({ session_id: 's1', cwd: ROOT, hook_event_name, ...more }); return { office, send, see: () => office.view('s1') }; };
const spawn = (send, id, call, type, description) => {
  send('PreToolUse', { tool_name: 'Agent', tool_use_id: call, tool_input: { description, prompt: `${description} please`, subagent_type: type } });
  send('SubagentStart', { agent_id: id, agent_type: type });
  send('PostToolUse', { tool_name: 'Agent', tool_use_id: call, tool_input: { description, subagent_type: type }, tool_response: { status: 'async_launched', agentId: id } });
};

test('working alone: one Claude, and the paper says exactly what it is doing', () => {
  const { send, see } = start();
  send('SessionStart', { model: 'claude-opus-5-6' }); send('UserPromptSubmit', { prompt: 'Rename the login button' });
  send('PreToolUse', { tool_name: 'Edit', tool_use_id: 't1', tool_input: { file_path: 'C:\\Code\\shop\\src\\login.ts', old_string: 'Log in', new_string: 'Sign in' } });
  let v = see(); assert.equal(v.agents.length, 0); assert.equal(v.model, 'Opus 5.6');
  assert.equal(v.main.now.text, 'Editing src/login.ts'); assert.equal(v.main.now.detail, '- Log in\n+ Sign in'); assert.equal(v.board.doing[0].title, 'Rename the login button');
  send('PostToolUse', { tool_name: 'Edit', tool_use_id: 't1', tool_input: { file_path: 'C:\\Code\\shop\\src\\login.ts' }, duration_ms: 12 }); send('Stop', { last_assistant_message: 'Done.', background_tasks: [] });
  v = see(); assert.equal(v.main.status, 'idle'); assert.deepEqual(v.main.files, ['src/login.ts']); assert.equal(v.board.done.length, 1); assert.equal(v.board.doing.length, 0);
});

test('a swarm: every agent gets its own job, desk and result, whatever order the news arrives in', () => {
  const { send, see } = start(); send('UserPromptSubmit', { prompt: 'Swarm it' });
  for (const [call, d] of [['c1', 'Find the login code'], ['c2', 'Add a rate limit'], ['c3', 'Review the change']]) send('PreToolUse', { tool_name: 'Agent', tool_use_id: call, tool_input: { description: d, prompt: d, subagent_type: 'general-purpose' } });
  for (const id of ['a3', 'a1', 'a2']) send('SubagentStart', { agent_id: id, agent_type: 'general-purpose' }); // out of order on purpose
  for (const [call, id] of [['c1', 'a1'], ['c2', 'a2'], ['c3', 'a3']]) send('PostToolUse', { tool_name: 'Agent', tool_use_id: call, tool_input: { subagent_type: 'general-purpose' }, tool_response: { status: 'async_launched', agentId: id } });
  const who = Object.fromEntries(see().agents.map(a => [a.id, a]));
  assert.equal(who.a1.job, 'Find the login code'); assert.equal(who.a2.job, 'Add a rate limit'); assert.equal(who.a3.job, 'Review the change');
  assert.deepEqual([who.a1.dept, who.a2.dept, who.a3.dept], ['research', 'engineering', 'testing']); assert.equal(new Set(see().agents.map(a => `${a.desk.dept}${a.desk.seat}`)).size, 3);
  send('Stop', { background_tasks: ['a1', 'a2', 'a3'].map(id => ({ id, type: 'subagent' })) }); assert.equal(see().main.status, 'waiting'); assert.equal(see().board.done.length, 0);
  send('SubagentStop', { agent_id: 'a1', last_assistant_message: 'It is in src/login.ts' }); assert.equal(see().agents.find(a => a.id === 'a1').result, 'It is in src/login.ts');
  send('UserPromptSubmit', { prompt: '<task-notification><task-id>a1</task-id><status>completed</status></task-notification>' }); assert.equal(see().board.doing.filter(c => c.kind === 'request').length, 1, 'an agent reporting back is not a new request');
});

test('the Kanban follows Claude\'s own task list', () => {
  const { send, see } = start(); send('UserPromptSubmit', { prompt: 'Build it' });
  for (const n of [1, 2]) send('PostToolUse', { tool_name: 'TaskCreate', tool_use_id: `k${n}`, tool_input: { subject: `Task ${n}` }, tool_response: { task: { id: String(n) } } });
  send('PostToolUse', { tool_name: 'TaskUpdate', tool_use_id: 'k3', tool_input: { taskId: '1', status: 'in_progress' } });
  assert.deepEqual(see().board.todo.map(c => c.title), ['Task 2']); assert.ok(see().board.doing.some(c => c.title === 'Task 1'));
  send('TaskCompleted', { task_id: '1', task_subject: 'Task 1' }); assert.ok(see().board.done.some(c => c.title === 'Task 1'));
});

test('asking for permission moves the work to Needs you', () => {
  const { send, see } = start(); send('UserPromptSubmit', { prompt: 'Clean up' }); const e = { tool_name: 'Bash', tool_use_id: 'b1', tool_input: { command: 'rm -rf dist', description: 'Delete the build folder' } };
  send('PreToolUse', e); send('PermissionRequest', e); assert.equal(see().main.status, 'needs-you'); assert.match(see().main.ask.text, /Deleting the build folder/); assert.equal(see().board.you.length, 1);
  send('PostToolUse', e); assert.equal(see().main.status, 'thinking'); assert.equal(see().board.you.length, 0);
});

test('plain words, on Windows and everywhere else', () => {
  assert.equal(doing('Run the tests'), 'Running the tests'); assert.equal(doing('Delete old files'), 'Deleting old files'); assert.equal(doing('Installing packages'), 'Installing packages');
  assert.equal(shortPath('C:\\Code\\shop\\src\\a.ts', ROOT), 'src/a.ts'); assert.equal(shortPath('/w/shop/.claude/worktrees/x1/src/a.ts', '/w/shop'), 'src/a.ts');
  assert.equal(describe('mcp__github__create_issue', { title: 'Bug' }).now, 'Using github: create issue'); assert.equal(modelName('claude-haiku-4-5-20251001'), 'Haiku 4.5');
  assert.equal(department('Explore', 'anything'), 'research'); assert.equal(department('', 'Write the docs'), 'design'); assert.equal(department('code-reviewer', 'Check it'), 'testing');
});

test('secrets never reach the papers', () => {
  for (const s of ['curl -H "Authorization: Bearer abcdefghijklmnop123"', 'export API_KEY=supersecretvalue', 'gh auth ghp_abcdefghijklmnopqrstuvwxyz0123']) assert.doesNotMatch(clean(s), /abcdefghijklmnop|supersecret/);
});

test('C4: sketches a new project, reads Claude\'s file, and explains mistakes', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'office-')); for (const f of ['web/app.tsx', 'web/b.tsx', 'api/index.ts', '.git/x']) { fs.mkdirSync(path.join(dir, path.dirname(f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), ''); }
  assert.deepEqual(sketchC4(dir).containers.nodes.map(n => n.id), ['web', 'api']); assert.equal(loadC4(dir).source, 'sketch');
  const good = { name: 'Shop', context: { nodes: [{ id: 'a', name: 'A' }] }, containers: { nodes: [{ id: 'web', name: 'Web', paths: ['web'] }], links: [] } };
  fs.mkdirSync(path.join(dir, '.office')); fs.writeFileSync(path.join(dir, '.office', 'c4.json'), JSON.stringify(good)); assert.equal(loadC4(dir).source, 'claude');
  assert.deepEqual(liveBoxes(good, [{ id: 'main', file: 'web/app.tsx' }]), { 'containers:web': ['main'] });
  assert.match(checkC4({ ...good, containers: { nodes: [], links: [{ from: 'x', to: 'y' }] } }).join(), /points to "x"/); fs.rmSync(dir, { recursive: true });
});

const project = (files = ['package.json', 'src/a.ts', 'src/b.ts', 'src/c.ts']) => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'office-')); for (const f of files) { fs.mkdirSync(path.join(dir, path.dirname(f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), 'x'); } return dir; };
const MAP = { name: 'Shop', context: { nodes: [{ id: 'pay', kind: 'external', name: 'Card payments' }] }, containers: { nodes: [{ id: 'web', name: 'Web shop', tech: 'React', paths: ['web'] }, { id: 'api', name: 'API', paths: ['api'] }], links: [{ from: 'web', to: 'api', label: 'JSON' }] } };

test('hooking in asks for a first C4 map: once at the start, and once more before finishing', () => {
  const dir = project(); const office = new Office(); const send = (n, more = {}) => office.handle({ session_id: 's', cwd: dir, hook_event_name: n, ...more }); const told = r => r?.hookSpecificOutput?.additionalContext || '';
  assert.match(told(send('SessionStart', { entrypoint: 'cli' })), /hooking in includes a quick first one.*src \(TypeScript, 3 files\)/s);
  assert.equal(send('UserPromptSubmit', { prompt: 'Fix it' }), null, 'told once, not at every prompt');
  const held = send('Stop', { last_assistant_message: 'Fixed.', background_tasks: [] }); assert.equal(held.decision, 'block'); assert.equal(office.view('s').main.status, 'thinking'); assert.equal(office.view('s').board.done.length, 0);
  assert.equal(send('Stop', { stop_hook_active: true, background_tasks: [] }), null, 'never held twice'); assert.equal(office.view('s').board.done.length, 1);
  fs.mkdirSync(path.join(dir, '.office')); fs.writeFileSync(path.join(dir, '.office', 'c4.json'), JSON.stringify(MAP)); send('PostToolUse', { tool_name: 'Write', tool_use_id: 'w', tool_input: { file_path: path.join(dir, '.office', 'c4.json') } });
  send('PreToolUse', { tool_name: 'Agent', tool_use_id: 'c', tool_input: { description: 'Check the API', prompt: 'x', subagent_type: 'Explore' } });
  assert.match(told(send('SubagentStart', { agent_id: 'a', agent_type: 'Explore' })), /API in api.*Web shop -> API \(JSON\).*Card payments/s, 'agents are handed the map'); fs.rmSync(dir, { recursive: true });
});

test('scripts, plan mode, small folders and mapped projects are left alone', () => {
  const dir = project(); const run = (more, stop = {}) => { const o = new Office(); o.handle({ session_id: 's', cwd: dir, hook_event_name: 'SessionStart', ...more }); o.handle({ session_id: 's', cwd: dir, hook_event_name: 'UserPromptSubmit', prompt: 'Hi' }); return o.handle({ session_id: 's', cwd: dir, hook_event_name: 'Stop', background_tasks: [], ...stop }); };
  assert.equal(run({ entrypoint: 'sdk-cli' }), null); assert.equal(run({ entrypoint: 'cli' }, { permission_mode: 'plan' }), null); assert.equal(run({ entrypoint: 'cli' }).decision, 'block');
  assert.equal(isProject(project(['notes.md'])), false); assert.equal(isProject(project(['a/package.json', 'a/x.ts', 'b/y.ts', 'c/z.ts'])), false, 'a folder of projects is not a project'); assert.equal(isProject(os.homedir()), false);
  assert.ok(mapText(MAP).length < 400); fs.rmSync(dir, { recursive: true });
});

test('screenshots: keeps new pictures, once each, under whoever made them', async () => {
  const dir = project(), shotsDir = path.join(dir, 'kept'), office = new Office({ shotsDir }); const say = (n, more) => office.handle({ session_id: 's', cwd: dir, hook_event_name: n, ...more }); const settle = () => new Promise(r => setTimeout(r, 80)); const names = () => office.view('s').shots.map(x => `${x.who}:${x.name}`);
  const box = c => [[2, 2, 10, 10, c]]; const old = picture(path.join(dir, 'logo.png'), 20, 20, box('aa0000')); fs.utimesSync(old, 1e9, 1e9);
  say('PostToolUse', { tool_name: 'Read', tool_use_id: '1', tool_input: { file_path: old }, tool_response: { type: 'image', file: { base64: fs.readFileSync(old).toString('base64') } } }); await settle(); assert.deepEqual(names(), [], 'an old logo is not a screenshot');
  say('PreToolUse', { tool_name: 'Bash', tool_use_id: '2', tool_input: { command: 'node shoot.mjs' } }); picture(path.join(dir, 'out', 'home page.png'), 30, 20, box('00aa00')); say('PostToolUse', { tool_name: 'Bash', tool_use_id: '2', tool_input: { command: 'node shoot.mjs' }, tool_response: { stdout: 'saved "out/home page.png" and out/missing.png' } }); await settle(); assert.deepEqual(names(), ['main:home page.png']);
  say('PostToolUse', { tool_name: 'Read', tool_use_id: '3', agent_id: 'a', agent_type: 'Explore', tool_input: { file_path: path.join(dir, 'out', 'home page.png') } }); await settle(); assert.equal(names().length, 1, 'the same picture is kept once');
  const data = fs.readFileSync(picture(path.join(dir, 'x.png'), 40, 20, box('0000aa'))).toString('base64'); say('PostToolUse', { tool_name: 'mcp__browser__take_screenshot', tool_use_id: '4', agent_id: 'a', agent_type: 'Explore', tool_input: {}, tool_response: [{ type: 'text', text: 'Done' }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data } }] }); await settle(); assert.deepEqual(names(), ['a:Used browser: take screenshot', 'main:home page.png']);
  assert.equal(fs.readdirSync(path.join(shotsDir, 's')).length, 2); office.forget(office.sessions.get('s')); await settle(); assert.equal(fs.existsSync(path.join(shotsDir, 's')), false, 'pictures go when the session is forgotten'); fs.rmSync(dir, { recursive: true });
  assert.equal(imageType(Buffer.from('<svg onload=alert(1)>')), null); assert.deepEqual(findImages({ tool_name: 'Bash', tool_input: { command: 'shot --out C:\\tmp\\a.png' }, tool_response: {} }).map(x => x.file), ['C:\\tmp\\a.png']);
});

test('no phantom agents, and no markdown marks on the papers', () => {
  const { send, see } = start(); send('UserPromptSubmit', { prompt: 'Go' }); send('SubagentStop', { agent_id: 'helper', agent_type: '', last_assistant_message: 'internal' }); assert.equal(see().agents.length + see().past.length, 0);
  assert.equal(plain('**The `FADE` change in [ink](src/ink.js) is fine.**\n- 10 bugs *elsewhere*'), 'The FADE change in ink is fine.\n• 10 bugs elsewhere'); assert.equal(plain('a * b * c and snake_case_name'), 'a * b * c and snake_case_name');
});

test('agent messages: what Claude told you, itself and its agents', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'office-')), file = path.join(dir, 't.jsonl'); let n = 0; const put = (type, content, more = {}) => fs.appendFileSync(file, `${JSON.stringify({ isSidechain: false, type, uuid: `u${++n}`, timestamp: new Date(1e12 + n * 1000).toISOString(), message: { content }, ...more })}\n`);
  const office = new Office(), send = (name, more = {}) => office.handle({ session_id: 's', cwd: dir, transcript_path: file, hook_event_name: name, ...more }), s = () => office.sessions.get('s'), letters = async () => { await office.letters.read(s()); return office.letters.all(s()); };
  send('UserPromptSubmit', { prompt: 'Go' }); put('user', 'Go'); put('assistant', [{ type: 'thinking', thinking: 'Risky bit first.' }]); put('assistant', [{ type: 'text', text: 'I will **look** first.' }]); put('assistant', [{ type: 'tool_use', id: 'c1', name: 'Agent', input: { description: 'Check login', prompt: 'Check it.\n- **all** of it' } }]);
  send('PreToolUse', { tool_name: 'Agent', tool_use_id: 'c1', tool_input: { description: 'Check login', prompt: 'Check it.' } }); send('PostToolUse', { tool_name: 'Agent', tool_use_id: 'c1', tool_input: {}, tool_response: { status: 'async_launched', agentId: 'a1' } });
  put('user', [{ type: 'tool_result', content: 'ok' }]); put('assistant', [{ type: 'text', text: 'Answer for you.' }]); put('user', '<task-notification>'); put('assistant', [{ type: 'text', text: 'Sidechain' }], { isSidechain: true }); put('assistant', [{ type: 'tool_use', id: 'c2', name: 'SendMessage', input: { to: 'a1', message: 'And logout.', summary: 'More' } }]);
  let got = await letters(); assert.deepEqual(got.list.map(m => `${m.kind}>${m.to}: ${m.text}`), ['more>a1: And logout.', 'reply>you: Answer for you.', 'brief>a1: Check it.\n- **all** of it', 'note>self: I will look first.', 'thought>self: Risky bit first.']);
  assert.deepEqual(got.people.map(p => `${p.key} ${p.name} ${p.count}`), ['you  1', 'self  2', 'a1 Nova 2']); assert.equal(office.view('s').letters, 5);
  fs.appendFileSync(file, '{"type":"assistant","uuid":"half'); assert.equal((await letters()).list.length, 5, 'half a line waits'); fs.appendFileSync(file, `","timestamp":"${new Date(2e12).toISOString()}","message":{"content":[{"type":"text","text":"Still going."}]}}\n`);
  got = await letters(); assert.equal(got.list[0].text, 'Still going.', 'what it is saying right now'); assert.equal(got.list[0].to, 'self', 'it may yet carry on'); send('PreToolUse', { tool_name: 'SendMessage', tool_use_id: 'c9', tool_input: { to: 'a1', message: 'x' } }); assert.equal(office.view('s').main.now.text, 'Messaging Nova', 'by name, not by id');
  send('Stop', { background_tasks: [{ id: 'a1', type: 'subagent' }] }); assert.equal(office.view('s').main.status, 'waiting'); got = await letters(); assert.equal(got.list.length, 6); assert.deepEqual([got.list[0].to, got.list[0].kind, got.list[0].text], ['you', 'reply', 'Still going.'], 'once it stops, that was its reply to you'); assert.equal(got.people[0].count, 2); assert.equal(office.view('s').letters, got.list.length); fs.rmSync(dir, { recursive: true });
});

test('messages to you: replies in pieces, questions, held-back and interrupted turns, but no error messages', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'office-')), file = path.join(dir, 't.jsonl'); let n = 0;
  const put = (type, content, message = {}, more = {}) => fs.appendFileSync(file, `${JSON.stringify({ type, uuid: `u${++n}`, timestamp: new Date(1e12 + n * 1000).toISOString(), message: { content, ...message }, ...more })}\n`), text = t => [{ type: 'text', text: t }], done = id => ({ id, stop_reason: 'end_turn' }), tool = { type: 'tool_use', name: 'Read', input: {} };
  const office = new Office(), send = (name, more = {}) => office.handle({ session_id: 's', cwd: dir, transcript_path: file, hook_event_name: name, ...more }), s = () => office.sessions.get('s'), fresh = async () => { await office.letters.read(s()); const { list } = office.letters.all(s()); return list.slice(0, list.length - before).map(m => `${m.kind}>${m.to}: ${m.text}`); }; let before = 0;
  const next = async want => { assert.deepEqual(await fresh(), want); before = office.view('s').letters; };
  send('UserPromptSubmit', { prompt: 'Go' }); put('user', 'Go');
  put('assistant', text('Looking.'), { id: 'm1', stop_reason: 'tool_use' }); await next(['note>self: Looking.']); put('assistant', [{ ...tool, id: 'c1' }], { id: 'm1', stop_reason: 'tool_use' });
  put('assistant', text('Part one.'), done('m2')); put('assistant', text('Part two.'), done('m2')); await next(['reply>you: Part one.\n\nPart two.']); // it is known to be the last, even before the turn ends
  put('user', 'Stop hook feedback: draw the map', {}, { isMeta: true }); put('assistant', text('Drawing it.'), { id: 'm3', stop_reason: 'tool_use' }); put('assistant', [{ ...tool, id: 'c2' }], { id: 'm3', stop_reason: 'tool_use' }); await next(['note>self: Drawing it.']);
  put('assistant', [{ type: 'tool_use', id: 'c3', name: 'AskUserQuestion', input: { questions: [{ question: 'Which colour?', header: 'Colour', options: [{ label: 'Red', description: 'Bold' }, { label: 'Blue' }] }, { question: 'How big?' }] } }]); await next(['question>you: Which colour?\n• Red: Bold\n• Blue\n\nHow big?']);
  put('assistant', text('About to read.'), { id: 'm4' }); put('assistant', [{ ...tool, id: 'c4' }], { id: 'm4' }); put('user', text('[Request interrupted by user for tool use]')); await next(['note>self: About to read.']);
  put('assistant', text("You've hit your 5-hour limit"), { model: '<synthetic>' }, { isApiErrorMessage: true }); await next([]); assert.equal(office.letters.all(s()).people[0].count, 2); fs.rmSync(dir, { recursive: true });
});

test('running out of tokens: begging rather than a wall of error text', () => {
  const hit = 'Agent terminated early due to an API error: You\'ve hit your 5-hour limit · resets 3:40pm (Europe/London) · out of usage credits (error type rate_limit, HTTP 429)';
  assert.deepEqual(outOfTokens(hit), { until: '3:40pm' }); assert.deepEqual(outOfTokens('Claude usage limit reached. Your limit will reset at 3pm.'), { until: '3pm' }); assert.equal(outOfTokens('I added a rate limit to the login page.'), null);
  const { office, send, see } = start(); send('UserPromptSubmit', { prompt: 'Swarm it' }); spawn(send, 'a1', 'c1', 'general-purpose', 'Draw the dials'); spawn(send, 'a2', 'c2', 'general-purpose', 'Write the login page');
  send('UserPromptSubmit', { prompt: `<task-notification><task-id>a1</task-id><status>failed</status><summary>Agent "Draw the dials" failed: ${hit}</summary></task-notification>` });
  const a = see().agents.find(a => a.id === 'a1'); assert.equal(a.label, 'Out of tokens'); assert.deepEqual(a.limit, { until: '3:40pm' }); assert.equal(see().board.done[0].note, 'Ran out of tokens, back at 3:40pm'); assert.equal(office.usage.five_hour.used, 100);
  send('SubagentStop', { agent_id: 'a2', last_assistant_message: 'Done. The page now says when you have hit your usage limit.' }); assert.equal(see().agents.find(a => a.id === 'a2').limit, null, 'writing about limits is not running into one');
  send('StopFailure', { agent_id: 'a9', error: 'rate_limit' }); assert.notEqual(see().main.status, 'failed', 'an agent\'s trouble is not Claude\'s');
  send('StopFailure', { error: 'rate_limit', last_assistant_message: 'You\'ve hit your 5-hour limit · resets 3:40pm (Europe/London)' }); assert.equal(see().main.label, 'Out of tokens'); assert.equal(see().main.limit.until, '3:40pm');
  send('UserPromptSubmit', { prompt: 'Carry on' }); assert.equal(see().main.limit, null);
  send('StopFailure', { error: 'server_error', last_assistant_message: 'API Error: Overloaded' }); assert.equal(see().main.label, 'Stopped'); assert.equal(see().main.limit, null);
});

test('the usage clock only believes sensible readings', () => {
  const { office } = start(); const heard = []; office.on('usage', u => heard.push(structuredClone(u)));
  office.measure([{ kind: 'five_hour', percentUsed: 47.5, resetsAt: '2030-01-01T12:00:00Z' }, { kind: 'seven_day', percentUsed: 130 }, { kind: 'spend_limit', percentUsed: 5 }]); assert.equal(heard[0].five_hour.used, 47.5); assert.equal(heard[0].five_hour.resets, Date.parse('2030-01-01T12:00:00Z')); assert.equal(heard[0].seven_day.used, 100); assert.equal(heard[0].spend_limit, undefined);
  for (const bad of [null, 'x', [{ kind: 'five_hour', percentUsed: 'lots' }], [{ kind: '__proto__', percentUsed: 1 }]]) office.measure(bad); assert.equal(heard.length, 1);
  const noon = new Date(2030, 0, 1, 12, 0); assert.equal(nextTime('3:40pm', noon), new Date(2030, 0, 1, 15, 40).getTime()); assert.equal(nextTime('9am', noon), new Date(2030, 0, 2, 9, 0).getTime()); assert.equal(nextTime('12am', noon), new Date(2030, 0, 2, 0, 0).getTime()); assert.equal(nextTime('Jan 3, 9am', noon), null);
});

test('the speech bubble: while Claude works, your words ride along with his next step', () => {
  const { office, send, see } = start(); send('UserPromptSubmit', { prompt: 'Build it' }); spawn(send, 'a1', 'c1', 'Explore', 'Find the login code');
  const words = 'Use **blue**, not `green`.\npassword=hunter22 is only a test'; assert.ok(office.tell('s1', `  ${words}  `)); assert.equal(see().talk.when, 'step'); assert.equal(see().talk.notes[0].status, 'waiting'); assert.ok(!see().talk.notes[0].text.includes('hunter22'), 'hidden on screen');
  assert.equal(send('PostToolUse', { agent_id: 'a1', tool_name: 'Read', tool_use_id: 'x1', tool_input: { file_path: 'C:\\Code\\shop\\a.ts' } }), null, 'never handed to an agent');
  const reply = send('PostToolUse', { tool_name: 'Read', tool_use_id: 'x2', tool_input: { file_path: 'C:\\Code\\shop\\b.ts' } }); assert.equal(reply.hookSpecificOutput.hookEventName, 'PostToolUse'); assert.ok(reply.hookSpecificOutput.additionalContext.endsWith(words), 'word for word');
  assert.equal(see().talk.notes[0].status, 'heard'); assert.ok(see().board.doing.some(c => c.title.startsWith('Use **blue**')) || see().board.doing.some(c => c.title.includes('blue'))); assert.equal(send('PostToolUse', { tool_name: 'Read', tool_use_id: 'x3', tool_input: {} }), null, 'only once');
  office.tell('s1', 'One more thing'); const stop = send('Stop', { last_assistant_message: 'Done.', background_tasks: [] }); assert.equal(stop.hookSpecificOutput.hookEventName, 'Stop'); assert.equal(see().main.status, 'thinking');
  assert.equal(office.tell('s1', '   '), null); assert.equal(office.tell('nobody', 'hi'), null); send('SessionEnd'); assert.equal(office.tell('s1', 'hi'), null); assert.equal(see().talk.when, 'closed');
});

test('the speech bubble: when Claude is resting, it wakes him', () => {
  const { office, send, see } = start(); send('UserPromptSubmit', { prompt: 'Build it' }); send('Stop', { background_tasks: [] }); assert.equal(see().talk.when, 'later', 'nobody is listening yet');
  office.tell('s1', 'First'); assert.equal(see().talk.notes[0].status, 'waiting'); let got = null; office.listen('s1', 'hook', n => { got = n; }); assert.equal(got.text, 'First'); assert.equal(see().talk.notes[0].status, 'handed');
  send('UserPromptSubmit', { prompt: '<task-notification><summary>Stop hook feedback</summary></task-notification><system-reminder>First</system-reminder>' }); assert.equal(see().talk.notes[0].status, 'heard'); assert.equal(see().main.job, 'First'); assert.equal(see().board.doing.length, 1);
  send('Stop', { background_tasks: [] }); let ended; office.listen('s1', 'hook', n => { ended = n; }); assert.equal(see().talk.when, 'now'); send('UserPromptSubmit', { prompt: 'Typed in Claude Code instead' }); assert.equal(ended, null, 'the wait ends when you type something there');
  office.tell('s1', 'While busy'); let early = 'not called'; office.listen('s1', 'hook', n => { early = n; }); assert.equal(early, 'not called', 'nobody is woken who is already awake');
});

test('the speech bubble: the mod goes first, and the hooks step in if it drops something', () => {
  const { office, send, see } = start(); send('UserPromptSubmit', { prompt: 'Build it' }); let got = null; const wait = () => office.listen('s1', 'mod', n => { got = n; }); wait();
  office.tell('s1', 'Mid-task'); assert.equal(got.text, 'Mid-task'); assert.equal(got.busy, true); assert.equal(send('PostToolUse', { tool_name: 'Read', tool_use_id: 'm1', tool_input: {} }), null, 'not said twice'); office.confirm('s1', { note: got.id, ok: true }); assert.equal(see().talk.notes[0].status, 'heard');
  send('Stop', { background_tasks: [] }); wait(); office.tell('s1', 'Resting now'); assert.equal(got.busy, false); send('UserPromptSubmit', { prompt: 'Resting now' }); office.confirm('s1', { note: got.id, ok: true }); assert.equal(see().board.doing.filter(c => c.title === 'Resting now').length, 1, 'one request, not two');
  send('Stop', { background_tasks: [] }); wait(); office.tell('s1', 'After Esc'); office.confirm('s1', { note: got.id, ok: false, why: 'the session was stopped and nobody has sent input since' }); got = null; wait(); assert.equal(got, null, 'held back until you type there'); assert.equal(see().talk.when, 'later');
  send('UserPromptSubmit', { prompt: 'Back again' }); assert.equal(got.text, 'After Esc'); office.confirm('s1', { note: got.id, ok: false, why: 'something else broke' }); const reply = send('PostToolUse', { tool_name: 'Read', tool_use_id: 'm2', tool_input: {} }); assert.match(reply.hookSpecificOutput.additionalContext, /After Esc$/);
});

test('C4 boards: no line ever runs behind a box, and no lane or box sits on another', () => {
  const map = text => { const links = text.split(' ').map(l => l.split('>')).map(([from, to]) => ({ from, to })); return [[...new Set(links.flatMap(l => [l.from, l.to]))].map(id => ({ id })), links]; };
  const area = { left: 48, right: 2000, top: 160, bottom: 1240 };
  for (const text of ['a>b', 'app>rec app>drv app>acc app>road rec>dev drv>ana drv>map acc>cloud app>map app>ana', 'a>b b>a b>c c>d a>d d>a a>e e>d f>c g>h b>h', 'a>b b>c c>d d>e e>f a>f a>e b>f a>c', 'a>x b>x c>x d>x e>x f>x g>x x>y x>z a>z g>y']) {
    const r = layOut(...map(text), area), boxes = Object.values(r.box), all = [...boxes, ...r.lines.flatMap(l => l.lanes)];
    for (const l of r.lines) for (const h of l.hops) for (let t = 0.04; t < 1; t += 0.04) { const [x, y] = along(h, t); assert.ok(!boxes.some(b => x > b.x + 1 && x < b.x + b.w - 1 && y > b.y && y < b.y + b.h), `${text}: ${l.link.from}>${l.link.to} runs behind a box`); }
    for (const p of all) { assert.ok(p.y > area.top - 1 && p.y + p.h < area.bottom + 1 && p.x > area.left - 1 && p.x + p.w < area.right + 1, `${text}: off the board`); for (const q of all) if (p !== q && p.i === q.i) assert.ok(p.y + p.h <= q.y + 0.01 || q.y + q.h <= p.y + 0.01, `${text}: overlapping`); }
  }
  assert.equal(Object.keys(layOut([{ id: 'a' }, { id: 'b' }, { id: 'c' }], [], area).box).length, 3); assert.equal(layOut([{ id: 'a' }], [{ from: 'a', to: 'gone' }, { from: 'a', to: 'a' }], area).lines.length, 0);
});

const OPENED = '<ide_opened_file>The user opened the file c:\\Code\\shop\\README.md in the IDE. This may or may not be related to the current task.</ide_opened_file>';
const PICKED = '<ide_selection>The user selected the lines 3 to 9 from c:\\Code\\shop\\src\\pay.ts:\nconst a = 1;\n</b>\n\nThis may or may not be related to the current task.</ide_selection>';

test('tags: what the editor adds is kept apart from your own words', () => {
  assert.deepEqual(yourWords(`${OPENED}\n${PICKED}\nfix the readme`), { text: 'fix the readme', tags: [{ kind: 'Open file', label: 'README.md', title: 'c:\\Code\\shop\\README.md' }, { kind: 'Selection', label: 'pay.ts, lines 3 to 9', title: 'c:\\Code\\shop\\src\\pay.ts' }] });
  for (const mine of ['<ide_opened_file> still shows as raw text', 'Put a <b>bold</b> <div class="x">here</div>', '<ide_selection>my own words</ide_selection>', '  two  spaces\n\n\n\nkept ']) assert.deepEqual(yourWords(mine), { text: mine, tags: [] });
  const pasted = yourWords(`I get this\n\n<pasted_content id="09">\nline 1\n</pasted_content>\n${OPENED}\n</pasted_content id="09">\n\nin my build`); assert.equal(pasted.text, 'I get this\n\nin my build'); assert.deepEqual(pasted.tags.map(t => `${t.kind} ${t.label}`), ['Pasted 3 lines'], 'a paste is one thing, whatever is in it');
  assert.equal(yourWords(OPENED).text, 'Shared README.md'); assert.equal(yourWords('<pasted_content>\nError: no such file\n</pasted_content>').text, 'Error: no such file');
  assert.deepEqual(yourWords('<browser_instruction># Chrome</browser_instruction><browser tabGroupId="1" tabId="2"></browser>@browser look<system-reminder>x</system-reminder>'), { text: '@browser look', tags: [{ kind: 'Browser', label: 'Chrome tab', title: '' }] });
  assert.equal(yourWords('<pasted_content>password=hunter2222</pasted_content>go').tags[0].title, 'password=[hidden]');
});

test('tags: never raw on the papers, the Kanban or the messages, even from an older save', () => {
  const { office, send, see } = start(); send('UserPromptSubmit', { prompt: `${OPENED}\nfix the readme`, session_title: `${OPENED} fix` });
  let v = see(); assert.equal(v.main.job, 'fix the readme'); assert.equal(v.main.tags[0].label, 'README.md'); assert.equal(v.board.doing[0].title, 'fix the readme'); assert.equal(v.board.doing[0].tags.length, 1); assert.equal(v.messages[0].text, 'fix the readme'); assert.equal(v.messages[0].tags.length, 1); assert.equal(v.title, 'fix');
  send('Stop', { background_tasks: [] }); office.listen('s1', 'mod', () => {}); office.tell('s1', 'And the tests'); send('UserPromptSubmit', { prompt: `${OPENED}\nAnd the tests` });
  v = see(); assert.equal(v.talk.notes.at(-1).status, 'heard'); assert.equal(v.board.doing.length, 1); assert.equal(v.main.job, 'And the tests');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'office-')), saveFile = path.join(dir, 'state.json'), old = (office.saveFile = saveFile, office.saveNow(), office.saveFile = null, JSON.parse(fs.readFileSync(saveFile, 'utf8'))[0]);
  delete old.agents.main.tags; old.agents.main.job = `${OPENED} review it`; old.requests = [{ id: 'r1', text: `<ide_selection>The user selected the lines 1 to 122 from c:\\Code\\shop\\a.rules:\n${'x'.repeat(300)}…`, t: 1, status: 'done' }];
  fs.writeFileSync(saveFile, JSON.stringify([old])); v = new Office({ saveFile }).view('s1'); fs.rmSync(dir, { recursive: true });
  assert.equal(v.main.job, 'review it'); assert.equal(v.main.tags[0].kind, 'Open file'); assert.equal(v.board.done[0].title, 'Shared a.rules, lines 1 to 122', 'cut short before its closing tag');
});

test('the speech bubble: screenshots you add reach Claude as files, and your words stay as typed', async () => {
  const dir = project(), office = new Office({ shotsDir: path.join(dir, 'kept') }), send = (n, more = {}) => office.handle({ session_id: 's', cwd: dir, hook_event_name: n, ...more }), see = () => office.view('s');
  const pic = c => fs.readFileSync(picture(path.join(dir, `${c}.png`), 20, 20, [[2, 2, 10, 10, c]])).toString('base64'), files = text => [...text.matchAll(/Open it with Read: (.+?)\]/g)].map(m => m[1]); let got = null;
  send('UserPromptSubmit', { prompt: 'Build it' }); send('Stop', { background_tasks: [] }); send('Stop', { stop_hook_active: true, background_tasks: [] }); office.listen('s', 'hook', n => { got = n; });
  office.tell('s', 'Why is this red?', [{ name: 'page.png', data: pic('aa0000') }]); assert.match(got.text, /^Why is this red\?\n\n\[Screenshot attached/); assert.equal(files(got.text).length, 1); assert.equal(imageType(fs.readFileSync(files(got.text)[0])), 'png', 'it is there before Claude hears of it');
  send('UserPromptSubmit', { prompt: `<system-reminder>${got.text}</system-reminder>` }); assert.equal(see().main.job, 'Why is this red?'); assert.deepEqual(see().main.tags.map(t => `${t.kind} ${t.label}`), ['Screenshot page.png']); assert.deepEqual(see().shots.map(x => `${x.who}:${x.name}`), ['you:page.png']);
  send('PostToolUse', { tool_name: 'Read', tool_use_id: 'r', tool_input: { file_path: files(got.text)[0] } }); await new Promise(r => setTimeout(r, 80)); assert.equal(see().shots.length, 1, 'opening it does not make it his');
  office.tell('s', '', [{ name: 'a.png', data: pic('00aa00') }, { name: 'b.png', data: pic('0000aa') }]); const reply = send('PostToolUse', { tool_name: 'Read', tool_use_id: 'r2', tool_input: {} }); assert.equal(files(reply.hookSpecificOutput.additionalContext).length, 2); assert.equal(see().main.job, 'Shared 2 screenshots'); assert.doesNotMatch(reply.hookSpecificOutput.additionalContext, /Shared 2/, 'words you did not type are not put in your mouth');
  send('Stop', { background_tasks: [] }); office.listen('s', 'mod', n => { got = n; }); office.tell('s', 'And this?', [{ name: 'c.png', data: pic('aaaa00') }]); send('UserPromptSubmit', { prompt: got.text }); office.confirm('s', { note: got.id, ok: true }); assert.equal(see().main.job, 'And this?'); assert.equal(see().board.doing.length, 1, 'one request, not two');
  assert.equal(office.tell('s', 'x', [{ name: 'fake.png', data: Buffer.from('<svg onload=alert(1)>').toString('base64') }]), null); assert.equal(office.tell('s', 'x', Array(7).fill({ name: 'a.png', data: pic('00aa00') })), null); assert.equal(office.tell('s', '', []), null); fs.rmSync(dir, { recursive: true });
});

test('the speech bubble: a long step does not let a second message overtake the first', t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() }); const { office, send, see } = start(); send('UserPromptSubmit', { prompt: 'Build it' });
  let got = null; office.listen('s1', 'mod', n => { got = n; }); office.tell('s1', 'First'); assert.equal(got.text, 'First'); t.mock.timers.tick(50_000); office.tell('s1', 'Second');
  assert.equal(send('PostToolUse', { tool_name: 'Bash', tool_use_id: 'x1', tool_input: { command: 'sleep 58' } }), null, 'the mod still has the first');
  assert.ok(!JSON.stringify(send('UserPromptSubmit', { prompt: 'First' }) || {}).includes('Second'), 'and has only just passed it on'); office.confirm('s1', { note: got.id, ok: true });
  office.listen('s1', 'mod', n => { got = n; }); assert.equal(got.text, 'Second'); assert.deepEqual(see().talk.notes.map(n => n.status), ['heard', 'handed']);
});

// ---- which chats are really open

const OURS = `${process.platform}:${os.hostname()}`;
/** An office with a made-up list of running chats. `look` lets time pass and checks twice, which is what it takes to believe a chat has closed. */
const block = (t, more = {}) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'office-')), folder = path.join(dir, 'sessions'), saveFile = path.join(dir, 'state.json'), up = new Set(), gone = [], file = pid => path.join(folder, `${pid}.json`); fs.mkdirSync(folder); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const open = () => { const o = new Office({ saveFile, chats: new OpenChats({ folder, running: pid => up.has(pid), booted: () => 0, ...more }) }); o.on('gone', id => gone.push(id)); return o; };
  const b = {
    office: open(), folder, up, gone, file, reopen() { b.office.saveNow(); b.office = open(); },
    chat(pid, id, extra = {}) { up.add(pid); fs.writeFileSync(file(pid), JSON.stringify({ pid, sessionId: id, cwd: ROOT, startedAt: Date.now(), kind: 'interactive', entrypoint: 'claude-vscode', pidDomain: OURS, ...extra })); },
    close(pid) { up.delete(pid); fs.rmSync(file(pid), { force: true }); },
    send: (id, hook, extra = {}) => b.office.handle({ session_id: id, cwd: `${ROOT}-${id[0]}`, hook_event_name: hook, ...extra }),
    ask: (id, pid = null, extra = {}) => b.send(id, 'UserPromptSubmit', { prompt: `Work on ${id}`, ...(pid && { claude: { pid, host: HERE } }), ...extra }),
    async look(ms = 11_000) { t.mock.timers.tick(ms); await b.office.look(); await b.office.look(); b.office.tick(); },
    floors: () => b.office.views().map(v => `${v.floor}:${v.id}`),
  };
  return b;
};

test('open chats: a floor whose chat has gone leaves the list, and only that one', async t => {
  const b = block(t); b.chat(10, 'a'); b.chat(20, 'b'); for (const id of ['stale', 'a', 'gone', 'b']) b.ask(id);
  await b.look(3000); assert.equal(b.floors().length, 4, 'just heard from, so open whatever the list says');
  t.mock.timers.tick(8000); await b.office.look(); assert.deepEqual(b.floors(), ['2:a', '4:b'], 'not on the list'); assert.deepEqual(b.gone, ['stale', 'gone']);
  b.close(10); await b.office.look(); assert.equal(b.floors().length, 2, 'one bad look is not enough'); await b.office.look(); assert.deepEqual(b.floors(), ['4:b']);
  b.up.delete(20); await b.look(); assert.deepEqual(b.floors(), [], 'its file was left behind, but nothing is running');
});

test('open chats: a floor comes back as it was, under its own number if that is free', async t => {
  const b = block(t); b.chat(10, 'a'); b.ask('b', 20); b.up.add(20); b.ask('a', 10); b.up.delete(20); await b.look(); assert.deepEqual(b.floors(), ['2:a']);
  assert.equal(b.office.tell('b', 'Are you there?'), null, 'you are told it did not get through');
  assert.equal(b.send('b', 'SessionEnd'), null); assert.deepEqual(b.floors(), ['2:a'], 'a late goodbye does not bring it back');
  b.reopen(); assert.deepEqual(b.floors(), ['2:a'], 'still hidden after a restart'); b.chat(21, 'b'); b.send('b', 'SessionStart', { source: 'resume', claude: { pid: 21, host: HERE } });
  assert.deepEqual(b.floors().sort(), ['1:b', '2:a']); let v = b.office.view('b'); assert.equal(v.ended, false); assert.equal(v.messages[0].text, 'Work on b'); assert.equal(v.board.done[0].note, 'The session closed first'); assert.equal(v.main.status, 'idle');
  b.close(21); await b.look(); b.ask('new', 10); assert.ok(b.floors().includes('1:new')); b.chat(22, 'b'); b.ask('b', 22); assert.ok(b.floors().includes('3:b'), 'someone else has the old number now'); assert.equal(b.office.view('b').board.done.length, 1);
});

test('open chats: closing properly is quick, and hidden floors are forgotten in the end', async t => {
  const b = block(t); b.chat(10, 'a'); b.ask('a', 10); b.ask('b'); b.send('b', 'SessionEnd'); b.office.tick(); assert.equal(b.floors().length, 2); assert.equal(b.office.view('b').talk.when, 'closed'); t.mock.timers.tick(6000); b.office.tick(); assert.deepEqual(b.floors(), ['1:a']);
  b.send('nobody', 'SessionEnd'); assert.deepEqual(b.floors(), ['1:a'], 'no new floor just to say goodbye'); assert.ok(b.office.hidden.has('b')); t.mock.timers.tick(25 * 3600_000); await b.office.look(); b.office.tick(); assert.equal(b.office.hidden.size, 0); assert.deepEqual(b.floors(), ['1:a'], 'open all day without a word');
  b.reopen(); assert.deepEqual(b.floors(), []); await b.office.look(); assert.deepEqual(b.floors(), ['1:a'], 'and still there when the office reopens');
  b.ask('old'); await b.look(); for (let i = 0; i < 20; i++) { b.send(`x${i}`, 'SessionStart'); b.send(`x${i}`, 'SessionEnd'); } t.mock.timers.tick(6000); b.office.tick(); assert.equal(b.office.hidden.size, 12); assert.ok(b.office.hidden.has('old'), 'chats nobody used are the first to go');
});

test('open chats: without a list it can trust, it goes by the process, and failing that it waits', async t => {
  const b = block(t); b.ask('told', 30); b.up.add(30); b.ask('dead', 31); b.ask('silent'); const all = ['1:told', '3:silent'];
  await b.look(); assert.deepEqual(b.floors(), all, 'an empty list proves nothing');
  fs.rmSync(b.folder, { recursive: true }); await b.look(); assert.deepEqual(b.floors(), all, 'nor does a missing one'); fs.mkdirSync(b.folder);
  b.chat(40, 'x', { sessionId: 7 }); await b.look(); assert.deepEqual(b.floors(), all, 'a shape we do not know');
  b.chat(40, 'x', { pidDomain: undefined }); await b.look(); assert.deepEqual(b.floors(), all);
  b.chat(41, 'y'); fs.writeFileSync(b.file(40), '{"pid":40,"sess'); await b.look(); assert.deepEqual(b.floors(), all, 'one we cannot read could be anyone');
  b.up.delete(40); await b.look(); assert.deepEqual(b.floors(), ['1:told'], 'unless nothing is running there'); b.up.delete(30); await b.look(); assert.deepEqual(b.floors(), []);
  b.ask('silent'); b.up.clear(); await b.look(12.1 * 3600_000); assert.deepEqual(b.floors(), []); assert.ok(!b.office.hidden.has('silent'), 'forgotten after half a day, as ever');
});

test('open chats: one wrongly hidden comes back at its next step, and is given longer after that', async t => {
  const b = block(t); b.chat(10, 'a'); b.ask('old'); await b.look(); assert.equal(b.office.sessions.has('old'), false); b.send('old', 'PreToolUse', { tool_name: 'Read', tool_use_id: 'r', tool_input: {} });
  const v = b.office.view('old'); assert.equal(v.board.doing.length, 1, 'its request was never closed'); assert.equal(v.main.status, 'working'); await b.look(10 * 60_000); assert.ok(b.office.sessions.has('old')); await b.look(21 * 60_000); assert.ok(!b.office.sessions.has('old'));
  b.ask('waits'); b.office.listen('waits', 'hook', () => {}); await b.look(); assert.ok(b.office.sessions.has('waits'), 'its hook is still waiting for you, so it is open');
});

test('open chats: scripts, other computers, the demo and one process with several chats', async t => {
  const b = block(t); b.chat(10, 'a'); b.ask('script', null, { entrypoint: 'sdk-cli' }); b.ask('wsl', null, { claude: { pid: 5, host: 'linux:elsewhere' } }); b.chat(6, 'box', { pidDomain: 'linux:elsewhere' }); b.up.delete(6); b.ask('box'); b.ask('demo', null, { demo: true }); await b.look(); assert.deepEqual(b.floors(), ['1:script', '2:wsl', '3:box', '4:demo'], 'none of these can be judged from here');
  b.ask('script', 50, { entrypoint: 'sdk-cli' }); b.up.add(50); await b.look(); assert.ok(b.office.sessions.has('script')); b.up.delete(50); await b.look(); assert.ok(!b.office.sessions.has('script'), 'a script is over when its process is');
  b.chat(60, 'one'); b.ask('one', 60); b.ask('twin', 61, { cwd: `${ROOT}-o` }); b.chat(61, 'twin'); await b.look(); assert.ok(b.office.sessions.has('one') && b.office.sessions.has('twin'), 'two chats in one project');
  t.mock.timers.tick(1000); b.chat(60, 'two'); b.ask('two', 60); await b.look(); assert.ok(b.office.sessions.has('two') && !b.office.sessions.has('one'), '/clear without a goodbye'); t.mock.timers.tick(1000); b.chat(60, 'one'); b.ask('one', 60); await b.look(); assert.ok(b.office.sessions.has('one') && !b.office.sessions.has('two'), '/resume, back to the first');
  t.mock.timers.tick(1000); b.ask('three', 60); await b.look(); assert.ok(b.office.sessions.has('three') && b.office.sessions.has('one'), 'if the list is behind the hooks, nobody is hidden');
  fs.rmSync(b.file(61)); await b.look(); assert.ok(!b.office.sessions.has('twin'), 'taken off the list, so whoever has its number now is someone else');
});

test('open chats: the process check, the restart check and finding the right list', async () => {
  assert.equal(isRunning(process.pid), true); const child = spawnSync(process.execPath, ['-e', '']); assert.equal(isRunning(child.pid), false);
  const kill = process.kill; try { process.kill = () => { throw Object.assign(new Error('no'), { code: 'EPERM' }); }; assert.equal(isRunning(1), true, 'there, but not ours'); } finally { process.kill = kill; }
  const chats = new OpenChats({ folder: 'here', running: () => true, booted: () => 1e12 }); assert.equal(chats.alive(1, 1e12 - 1e6), false, 'from before the computer restarted'); assert.equal(chats.alive(1, 1e12 + 1), true);
  assert.equal(chats.folderOf({}), 'here'); assert.equal(chats.folderOf({ transcript: path.join('other', 'projects', 'x', 'a.jsonl') }), path.join('other', 'sessions')); assert.equal(chats.folderOf({ transcript: path.join('odd', 'a.jsonl') }), 'here');
});
