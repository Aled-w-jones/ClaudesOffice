// Everything Claude has told you, itself and its agents. It is read from the session's own transcript, so it goes back to the start.
import fs from 'node:fs';
import { clean, oneLine, plain } from './describe.mjs';

const CHUNK = 1 << 20, MOST = 1000, LONG = 16_000;
const same = s => String(s || '').toLowerCase().trim();
const toYou = letter => ({ ...letter, to: 'you', kind: 'reply' });
/** What Claude asked you, with the answers it offered. */
const asked = input => [].concat(input.questions || []).map(q => [q?.question, ...[].concat(q?.options || []).map(o => `• ${[o?.label, o?.description].filter(Boolean).join(': ')}`)].filter(Boolean).join('\n')).join('\n\n');

export class Letters {
  constructor() { this.books = new Map(); }
  drop(id) { this.books.delete(id); }

  /** Reads what was added to the transcript since last time. Resolves to true if there is something new to show. */
  read(s) {
    if (!s.transcript) return Promise.resolve(false);
    let b = this.books.get(s.id);
    if (b?.file !== s.transcript) this.books.set(s.id, b = { file: s.transcript, at: 0, rest: Buffer.alloc(0), list: [], ids: new Set(), open: null, busy: null });
    return b.busy ||= this.more(b).catch(() => false).finally(() => { b.busy = null; });
  }

  async more(b) {
    const state = () => `${b.ids.size}:${b.open?.id}`, before = state(), file = await fs.promises.open(b.file, 'r');
    try {
      const { size } = await file.stat();
      if (size < b.at) Object.assign(b, { at: 0, rest: Buffer.alloc(0), list: [], ids: new Set(), open: null });
      while (b.at < size) { // in pieces, so a long session never keeps a hook waiting
        const { bytesRead, buffer } = await file.read(Buffer.alloc(Math.min(CHUNK, size - b.at)), 0, null, b.at);
        if (!bytesRead) break;
        b.at += bytesRead;
        const all = Buffer.concat([b.rest, buffer.subarray(0, bytesRead)]), end = all.lastIndexOf(10);
        b.rest = Buffer.from(all.subarray(end + 1));
        if (end >= 0) for (const line of all.toString('utf8', 0, end).split('\n')) this.line(b, line);
      }
    } finally { await file.close(); }
    return before !== state();
  }

  line(b, line) {
    const spoke = line.includes('"type":"assistant"');
    if (!spoke && (!line.includes('"type":"user"') || line.includes('"tool_result"'))) return;
    let m; try { m = JSON.parse(line); } catch { return; }
    if (m.isSidechain || m.agentId) return; // older versions log an agent's own talk here too
    const add = letter => { b.ids.add(letter.id); b.list.push(letter); if (b.list.length > MOST) b.list.shift(); };
    // Its latest words wait in `open` until it's clear who they were for: you if the turn ended there, or itself if it carried on working.
    const settle = over => { if (b.open) add(over || b.open.last ? toYou(b.open) : b.open); b.open = null; };
    if (m.type === 'user') { if (!m.isMeta || /stop hook/i.test(line)) settle(true); return; } // the turn was over, even if a hook then held it back
    if (m.type !== 'assistant' || !Array.isArray(m.message?.content) || m.isApiErrorMessage || m.message.model === '<synthetic>') return; // an error message isn't Claude talking
    const t = Date.parse(m.timestamp) || Date.now(), from = m.message.id || m.uuid, why = m.message.stop_reason, last = !!why && !/^(tool_use|pause_turn)$/.test(why); // older versions don't say why it stopped
    m.message.content.forEach((c, i) => {
      const id = c.id || `${m.uuid || t}-${i}`, input = c.input || {}; if (b.ids.has(id)) return;
      const text = c.type === 'text' ? c.text : c.type === 'thinking' ? c.thinking : null;
      if (c.type !== 'tool_use' && !text?.trim()) return;
      if (c.type === 'text' && b.open && b.open.from === from) { b.ids.add(id); b.open.text = clean(`${b.open.text}\n\n${plain(text)}`, LONG); return; } // one message in several pieces
      settle(false);
      if (c.type === 'text') { b.ids.add(id); b.open = { id, t, to: 'self', kind: 'note', text: clean(plain(text), LONG), from, last }; }
      else if (c.type === 'thinking') add({ id, t, to: 'self', kind: 'thought', text: clean(plain(text), LONG) });
      else if (c.name === 'Agent' || c.name === 'Task') add({ id, t, to: id, kind: 'brief', title: oneLine(input.description, 140), text: clean(input.prompt, LONG) });
      else if (c.name === 'SendMessage') add({ id, t, to: String(input.to || input.recipient || ''), kind: 'more', title: oneLine(input.summary, 140), text: clean(typeof input.message === 'string' ? input.message : input.content || JSON.stringify(input.message ?? ''), LONG) });
      else if (c.name === 'AskUserQuestion') { if (asked(input)) add({ id, t, to: 'you', kind: 'question', text: clean(asked(input), LONG) }); }
      else if (c.name === 'ScheduleWakeup' || c.name === 'CronCreate') add({ id, t, to: 'self', kind: 'reminder', title: oneLine(input.reason || (input.delaySeconds ? `In ${Math.round(input.delaySeconds / 60)} min` : input.schedule), 140), text: clean(input.prompt, LONG) });
    });
  }

  sent(s) {
    const b = this.books.get(s.id), midway = ['working', 'thinking', 'needs-you'].includes(s.agents.main.status) && !s.ended; // otherwise its latest words were for you
    // Agents that a workflow started for Claude have a brief too, but it isn't in Claude's own log.
    const others = [...Object.values(s.agents), ...s.past].filter(a => a.id !== 'main' && a.parent === 'main' && !a.spawn && !a.vague && a.prompt);
    return [...(b?.list || []), ...(b?.open ? [midway && !b.open.last ? b.open : toYou(b.open)] : []), ...others.map(a => ({ id: `brief-${a.id}`, t: a.startedAt, to: a.id, kind: 'brief', title: a.job, text: a.prompt }))];
  }

  count(s) { return this.sent(s).length; }

  /** @returns {{people:object[], list:object[]}} newest first, each addressed to someone by name where the office knows them */
  all(s) {
    const list = this.sent(s), staff = [...Object.values(s.agents), ...s.past].filter(a => a.id !== 'main'), people = new Map();
    const named = list.map(m => {
      const spawn = s.spawns[m.to] || Object.values(s.spawns).find(x => x.agentId === m.to || (x.name && same(x.name) === same(m.to))), id = spawn?.agentId || m.to;
      const a = !['self', 'you'].includes(m.to) && staff.find(x => x.id === id || same(x.name) === same(m.to)), key = a ? a.id : id;
      const p = people.get(key) || { key, count: 0, last: 0, name: a?.name || spawn?.called || '', dept: a?.dept || spawn?.dept || null, desk: a?.desk || spawn?.desk || null, status: a?.status || 'done', job: '' };
      p.count++; p.last = Math.max(p.last, m.t); if (!p.job && m.kind === 'brief') p.job = m.title; people.set(key, p);
      return { ...m, to: key };
    }).sort((x, y) => y.t - x.t);
    const rank = p => ['you', 'self'].indexOf(p.key) + 1 || 3;
    return { people: [...people.values()].sort((x, y) => rank(x) - rank(y) || y.last - x.last), list: named.map(({ from, last, ...m }) => m) };
  }
}
