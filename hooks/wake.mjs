// Runs when a session starts and before each prompt: opens the office if it's closed, then passes the event on.
// It never blocks a session. If the office can't open, it says so once, at the start, and gets out of the way.
import { ADDRESS, call, ensureUp } from '../server/boot.mjs';

let raw = '';
process.stdin.setEncoding('utf8');
for await (const chunk of process.stdin) raw += chunk;
let ev = {};
try { ev = JSON.parse(raw); } catch { process.exit(0); }

const starting = ev.hook_event_name === 'SessionStart';
let first = await call('POST', '/hook', raw);
let note = '';
if (!first?.ours) {
  const { up, started, why } = await ensureUp();
  if (up) first = await call('POST', '/hook', raw);
  if (starting) note = up ? (started ? `Claude's Office is open: ${ADDRESS}` : '') : `Claude's Office couldn't open: ${why}.`;
}

if (starting) {
  const out = {};
  if (note) out.systemMessage = note;
  if (first?.ours) out.hookSpecificOutput = {
    hookEventName: 'SessionStart',
    additionalContext: `The user is watching this session live in Claude's Office. It reports each step by itself, so don't narrate for it or mention it. Work alone unless the user says "swarm it" or asks for several agents. When you do start agents, give each a short, specific description: it becomes the job title on that agent's desk. If you add, remove or reconnect a major part of this project, update .office/c4.json using the claudes-office:c4 skill.`,
  };
  if (Object.keys(out).length) process.stdout.write(JSON.stringify(out));
}
process.exit(0);
