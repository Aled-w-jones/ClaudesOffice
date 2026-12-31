// Runs when a session starts and before each prompt: opens the office if it's closed, then passes the event on.
// It never blocks a session. If the office can't open, it says so once, at the start, and gets out of the way.
import { ADDRESS, call, ensureUp } from '../server/boot.mjs';
import { HERE } from '../server/open.mjs';

let raw = '';
process.stdin.setEncoding('utf8');
for await (const chunk of process.stdin) raw += chunk;
let ev = {};
try { ev = JSON.parse(raw); } catch { process.exit(0); }
ev.entrypoint = process.env.CLAUDE_CODE_ENTRYPOINT; // tells a person's session from a script's
ev.claude = { pid: process.ppid, host: HERE }; // Claude Code runs this itself, with no shell between, so the office can tell when it has closed

const { up, started, why } = await ensureUp();
const answer = up ? await call('POST', '/hook', JSON.stringify(ev)) : null;
let reply = {};
try { reply = JSON.parse(answer?.body || '{}'); } catch { /* nothing to pass on */ }
if (ev.hook_event_name === 'SessionStart' && (started || !up)) reply.systemMessage = up ? `Claude's Office is open: ${ADDRESS}` : `Claude's Office couldn't open: ${why}.`;
if (Object.keys(reply).length) process.stdout.write(JSON.stringify(reply));
process.exit(0);
