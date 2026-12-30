// Run with: npm test. Feeds the office the same events Claude Code sends and checks what you'd see.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { checkC4, liveBoxes, loadC4, sketchC4 } from '../server/c4.mjs';
import { clean, department, describe, doing, shortPath } from '../server/describe.mjs';
import { Office, modelName } from '../server/state.mjs';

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
