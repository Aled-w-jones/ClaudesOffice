// Runs in the background each time Claude finishes, so that a message typed into his speech bubble can wake him.
// It waits for the office to hand one over, then prints it and exits with code 2, which is how a hook wakes a session.
import http from 'node:http';
import { PORT } from '../server/boot.mjs';

let raw = '';
process.stdin.setEncoding('utf8');
for await (const chunk of process.stdin) raw += chunk;
let ev = {};
try { ev = JSON.parse(raw); } catch { process.exit(0); }
if (!ev.session_id || /^sdk/.test(process.env.CLAUDE_CODE_ENTRYPOINT || '')) process.exit(0); // a script's session is over once it has its answer

const wait = ms => new Promise(r => setTimeout(r, ms));
const claude = process.ppid;
setInterval(() => { try { process.kill(claude, 0); } catch (e) { if (e.code === 'ESRCH') process.exit(0); } }, 15_000); // Claude Code has closed, so there is no one to wake

/** Asks the office for your next message. It answers when there is one, or says 204 when Claude is busy again. */
const ask = () => new Promise(resolve => {
  http.get({ host: '127.0.0.1', port: PORT, path: `/listen/${encodeURIComponent(ev.session_id)}` }, res => {
    let s = '';
    res.setEncoding('utf8').on('data', d => { s += d; }).on('end', () => resolve({ status: res.statusCode, body: s })).on('error', () => resolve(null));
  }).on('error', () => resolve(null));
});

const until = Date.now() + 12 * 3600_000;
while (Date.now() < until) {
  const r = await ask();
  if (r?.status === 204) process.exit(0);
  if (r?.status === 200) { const { from, text } = JSON.parse(r.body); await new Promise(done => process.stderr.write(`${from}\n\n${text}\n`, done)); process.exit(2); }
  await wait(3000); // the office is closed or restarting
}
process.exit(0);
