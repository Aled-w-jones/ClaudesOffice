// What the drawing board's tests share: a pretend Claude program, and an office to try it in.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Board } from '../server/board.mjs';
import { Office } from '../server/state.mjs';

export const wait = ms => new Promise(r => setTimeout(r, ms));
// It answers with whatever is in answer.json beside it, and notes how it was started in log.jsonl. Boards are given by the project's name there, for its first one, or by their full name. Plain tasks go to the project the note was written on.
export const FAKE = `
import fs from 'node:fs'; const at = f => new URL(f, import.meta.url); let text = ''; for await (const d of process.stdin.setEncoding('utf8')) text += d;
fs.appendFileSync(at('./log.jsonl'), JSON.stringify({ args: process.argv.slice(2), text, cwd: process.cwd(), pid: process.pid }) + '\\n'); const a = JSON.parse(fs.readFileSync(at('./answer.json'), 'utf8'));
if (a.old && process.argv.includes('--no-session-persistence')) { console.error("error: unknown option '--no-session-persistence'"); process.exit(1); }
if (a.hang) await new Promise(r => setTimeout(r, 60000)); if (a.crash) { console.error('Something odd'); process.exit(3); }
if (a.pause) while (!fs.existsSync(at('./go'))) await new Promise(r => setTimeout(r, 10)); const q = JSON.parse(text); if (a.tasks && !a.order) { a.projects = [{ id: q.written_on, title: a.title, updates: [], tasks: a.tasks }]; a.leftover = ''; } for (const p of a.projects || []) p.id ||= q.projects?.find(x => x.project === p.name || \`\${x.project} / \${x.board}\` === p.name)?.id;
if (a.wrong) process.stdout.write('not json'); else process.stdout.write(JSON.stringify(a.error ? { type: 'result', is_error: true, result: a.error } : { type: 'result', is_error: false, structured_output: a }));
`;
export const TWO = { title: 'A basket', tasks: [{ title: 'Add a basket', kind: 'feature', done: 'It adds up', who: 'claude', after: [], files: ['src/a.js', 'src/made-up.js'], same: '' }, { title: 'Pick the colour', kind: 'investigate', done: '', who: 'you', after: [1], files: [], same: '' }], question: '' };

export function setUp({ answer = TWO, sessions = ['s1'], ...more } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'drawing-')), fake = path.join(dir, 'fake.mjs'), data = path.join(dir, 'data'); fs.writeFileSync(fake, FAKE);
  const says = a => fs.writeFileSync(path.join(dir, 'answer.json'), JSON.stringify(a)); says(answer);
  const office = new Office(), send = (hook_event_name, x = {}) => office.handle({ session_id: 's1', cwd: 'C:\\Code\\shop', hook_event_name, ...x }); for (const id of sessions) send('SessionStart', { session_id: id, cwd: `C:\\Code\\${id === 's1' ? 'shop' : id}` });
  const make = (o = office) => new Board({ office: o, dir: data, find: () => fake, again: [40], ...more }), board = make(), shop = board.ofFloor('s1');
  const until = async (id, ...states) => { for (let i = 0; i < 500; i++) { const x = board.view(shop).ideas.find(y => y.id === id); if (states.includes(x?.state)) return x; await wait(10); } assert.fail(`never ${states}: ${JSON.stringify(board.view(shop).ideas)}`); };
  const log = () => { try { return fs.readFileSync(path.join(dir, 'log.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l)); } catch { return []; } };
  const task = id => board.view(shop).tasks.find(t => t.id === id), has = async () => { const { idea } = board.add({ board: shop, text: 'A basket in src/a.js' }), i = await until(idea, 'check'); board.keep({ board: shop, idea, tasks: i.split }); return board.view(shop).tasks; };
  return { dir, data, says, office, send, make, board, shop, until, log, task, has, done: () => { board.close(); try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 50 }); } catch (err) { if (!['EPERM', 'EBUSY'].includes(err.code)) throw err; } /* Windows can hold on to a folder for a moment after a program in it was stopped */ } };
}

export const say = (name, updates = [], tasks = [], title = 'News') => ({ name, title, updates: updates.map(([kind, task, text = '']) => ({ kind, task, text })), tasks }), note = (...projects) => ({ projects, leftover: '', question: '' });
export const after = async (x, answer, text, board = x.shop) => { x.says(answer); const { idea } = x.board.add({ board, text }); for (let i = 0; i < 500; i++) { const y = x.board.view(board).ideas.find(z => z.id === idea); if (!y || !['waiting', 'sorting'].includes(y.state)) return y; await wait(10); } assert.fail('never sorted'); };
