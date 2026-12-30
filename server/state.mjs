// Keeps track of every session and agent by listening to Claude Code's hook events.
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { ACTIVITY, DEPARTMENTS, clean, department, describe, oneLine } from './describe.mjs';
import { C4_FILE, c4Stamp, liveBoxes, loadC4, projectRoot } from './c4.mjs';

const NAMES = 'Nova Pip Juno Otis Wren Kit Fern Rudy Tess Moss Zed Uma Bo Nell Vic Sol Iris Gus Mabel Finn Dot Hugo Ziggy Olive Ned Lark Bea Rex Poppy Tock'.split(' ');
const SEATS = 4; // desks per department
const MIN = 60_000;
const GENERIC = /^(general-purpose|claude|explore|plan|workflow.*|)$/i;
// Prompts Claude Code sends itself, such as an agent reporting back. They aren't requests from you.
const MACHINE = /^\s*<(task-notification|teammate-message|system-reminder|local-command|command-name|command-message|bash-|cross-session|channel|agent-)/i;
const tag = (name, s) => new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(s)?.[1]?.trim();
const same = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const isOver = a => a.status === 'done' || a.status === 'failed';

export const modelName = id => {
  const m = /(opus|sonnet|haiku|fable|mythos)[-_ ]?([\d.-]*)/i.exec(id || '');
  if (!m) return id || '';
  const v = m[2].replace(/-?\d{8}.*$/, '').replace(/-/g, '.').replace(/^\.+|\.+$/g, '');
  return (m[1][0].toUpperCase() + m[1].slice(1).toLowerCase() + ' ' + v).trim();
};

export class Office extends EventEmitter {
  constructor({ saveFile = null } = {}) {
    super();
    this.sessions = new Map();
    this.saveFile = saveFile;
    this.load();
  }

  // ---------------------------------------------------------------- people

  session(ev) {
    let s = this.sessions.get(ev.session_id);
    if (!s) {
      const root = projectRoot(ev.cwd);
      // A new session in a project takes over the floor its closed one had.
      for (const x of this.sessions.values()) if (x.ended && x.root === root) { this.sessions.delete(x.id); this.emit('gone', x.id); }
      const used = new Set([...this.sessions.values()].map(x => x.floor));
      let floor = 1; while (used.has(floor)) floor++;
      s = {
        id: ev.session_id, floor, root, project: root.split(/[\\/]/).filter(Boolean).at(-1) || root, title: '', model: '', demo: !!ev.demo,
        startedAt: Date.now(), seenAt: Date.now(), ended: false, n: 0,
        agents: {}, past: [], requests: [], tasks: {}, messages: [], spawns: {}, c4: loadC4(root),
      };
      s.agents.main = this.newAgent(s, 'main', 'main');
      this.sessions.set(s.id, s);
    }
    s.seenAt = Date.now();
    if (ev.transcript_path) s.transcript = ev.transcript_path;
    if (ev.session_title) s.title = oneLine(ev.session_title, 60);
    return s;
  }

  newAgent(s, id, type) {
    return {
      id, type, name: id === 'main' ? 'Claude' : null, role: id === 'main' ? 'Runs the office' : '', dept: null, desk: null,
      parent: 'main', job: '', prompt: '', status: id === 'main' ? 'idle' : 'thinking', live: {}, ask: null, saying: '', steps: [], files: [],
      model: '', startedAt: Date.now(), endedAt: null, result: '', count: 0, touch: null, spawn: null,
    };
  }

  agent(s, ev) {
    const id = ev.agent_id || 'main';
    let a = s.agents[id];
    if (!a) {
      const old = s.past.findIndex(p => p.id === id);
      a = old >= 0 ? s.past.splice(old, 1)[0] : this.newAgent(s, id, ev.agent_type || '');
      s.agents[id] = a;
      if (!a.name) a.name = NAMES[s.n++ % NAMES.length] + (s.n > NAMES.length ? ` ${Math.ceil(s.n / NAMES.length)}` : '');
      this.link(s, a);
    }
    if (ev.model) { a.model = modelName(ev.model); if (id === 'main') s.model = a.model; }
    return a;
  }

  /** Works out which job an agent was started for. Claude Code records it beside the agent's transcript. */
  link(s, a, spawnId = null) {
    const meta = this.readMeta(s, a);
    const free = Object.entries(s.spawns).find(([, sp]) => !sp.agentId && (sp.type === a.type || !sp.type));
    const key = spawnId || meta?.toolUseId || (!a.spawn && free?.[0]) || a.spawn;
    const sp = key && s.spawns[key];
    if (sp) {
      const other = sp.agentId && sp.agentId !== a.id && s.agents[sp.agentId];
      if (a.spawn && a.spawn !== key && s.spawns[a.spawn]?.agentId === a.id) s.spawns[a.spawn].agentId = null;
      sp.agentId = a.id; a.spawn = key;
      a.job = sp.job; a.prompt = sp.prompt; a.parent = sp.parent;
      if (sp.name) a.name = sp.name;
      if (other) { other.spawn = null; this.link(s, other); }
    } else if (meta?.description) a.job = oneLine(meta.description, 140);
    if (!a.prompt) a.prompt = this.firstPrompt(s, a);
    if (!a.job) a.job = oneLine(a.prompt, 90) || 'Working out what to do';
    this.seat(s, a);
  }

  seat(s, a) {
    const dept = department(a.type, a.job, a.prompt);
    a.role = GENERIC.test(a.type) ? DEPARTMENTS[dept].role : oneLine(a.type.replace(/^.*:/, '').replace(/[-_]+/g, ' ').replace(/^./, c => c.toUpperCase()), 24);
    if (a.dept === dept && a.desk) return;
    a.dept = dept;
    const taken = new Set(Object.values(s.agents).filter(x => x !== a && x.desk).map(x => `${x.desk.dept}:${x.desk.seat}`));
    const free = d => { for (let i = 0; i < SEATS; i++) if (!taken.has(`${d}:${i}`)) return i; return -1; };
    for (const d of [dept, ...Object.keys(DEPARTMENTS)]) { const i = free(d); if (i >= 0) { a.desk = { dept: d, seat: i }; return; } }
    let i = 0; while (taken.has(`lobby:${i}`)) i++;
    a.desk = { dept: 'lobby', seat: i };
  }

  agentFile(s, a, ext) {
    if (!s.transcript) return null;
    if (a.id === 'main') return s.transcript;
    return path.join(path.dirname(s.transcript), s.id, 'subagents', `agent-${a.id}${ext}`);
  }

  readMeta(s, a) {
    if (a.id === 'main') return null;
    try { return JSON.parse(fs.readFileSync(this.agentFile(s, a, '.meta.json'), 'utf8')); } catch { return null; }
  }

  firstPrompt(s, a) {
    try {
      const fd = fs.openSync(this.agentFile(s, a, '.jsonl'), 'r'); const buf = Buffer.alloc(32_768);
      const n = fs.readSync(fd, buf, 0, buf.length, 0); fs.closeSync(fd);
      const c = JSON.parse(buf.toString('utf8', 0, n).split('\n')[0]).message?.content;
      return clean(typeof c === 'string' ? c : c?.find(b => b.type === 'text')?.text, 4000);
    } catch { return ''; }
  }

  /** The newest lines of an agent's transcript, latest first. The transcript is a bonus: without it the office still works. */
  tail(s, a, bytes) {
    try {
      const file = this.agentFile(s, a, '.jsonl'); const size = fs.statSync(file).size; const len = Math.min(size, bytes);
      const fd = fs.openSync(file, 'r'); const buf = Buffer.alloc(len); fs.readSync(fd, buf, 0, len, size - len); fs.closeSync(fd);
      return buf.toString('utf8').split('\n').reverse();
    } catch { return []; }
  }

  /** Picks up the last thing an agent said out loud. */
  hear(s, a) {
    clearTimeout(a.live.timer);
    a.live.timer = setTimeout(() => {
      for (const line of this.tail(s, a, 98_304)) {
        if (!line.includes('"assistant"') || !line.includes('"text"')) continue;
        let m; try { m = JSON.parse(line); } catch { continue; }
        const text = m.type === 'assistant' && m.message?.content?.filter?.(b => b.type === 'text').map(b => b.text).join('\n').trim();
        if (!text) continue;
        const t = clean(text, 600); if (t !== a.saying) { a.saying = t; this.changed(s); }
        return;
      }
    }, 120);
    a.live.timer.unref?.();
  }

  /** No hook fires when you approve a step, but the transcript notes the moment it starts. */
  watchApproval(s, a, key) {
    a.live.asking = key;
    const look = () => {
      if (a.live.asking !== key || a.status !== 'needs-you') return;
      if (this.tail(s, a, 32_768).some(l => l.includes('"call-started"') && l.includes(key))) { a.live.asking = null; a.ask = null; a.status = 'working'; if (a.live.steps?.[key]) a.live.steps[key].t = Date.now(); this.changed(s); return; }
      setTimeout(look, 700).unref?.();
    };
    setTimeout(look, 400).unref?.();
  }

  message(s, from, to, text, kind = 'note') {
    const last = s.messages.at(-1);
    if (last && last.from === from && last.to === to && last.text === text) return;
    s.messages.push({ id: `${s.id.slice(0, 4)}-${s.messageNo = (s.messageNo || 0) + 1}`, t: Date.now(), from, to, text: clean(text, 1200), kind });
    if (s.messages.length > 60) s.messages.shift();
  }

  // ---------------------------------------------------------------- events

  /** Takes one hook event. Returns a reply for Claude Code, or null to say nothing. */
  handle(ev) {
    if (!ev?.session_id || !ev.hook_event_name) return null;
    const s = this.session(ev);
    const on = this['on' + ev.hook_event_name];
    const reply = on ? on.call(this, s, ev) : null;
    if (ev.hook_event_name !== 'SessionEnd') s.ended = false;
    this.changed(s);
    return reply || null;
  }

  onSessionStart(s, ev) {
    if (ev.model) s.model = s.agents.main.model = modelName(ev.model);
    s.c4 = loadC4(s.root);
  }

  onUserPromptSubmit(s, ev) {
    const main = s.agents.main; const text = String(ev.prompt || '');
    const midTurn = ['working', 'thinking', 'waiting', 'needs-you'].includes(main.status); // you added something while it was busy
    main.ask = null; main.status = 'thinking'; if (!midTurn) main.live.steps = {};
    if (MACHINE.test(text)) {
      const a = s.agents[tag('task-id', text)];
      if (a && !isOver(a)) this.finish(s, a, /fail|kill|error/i.test(tag('status', text) || '') ? 'failed' : 'done', tag('result', text) || tag('summary', text));
      return;
    }
    if (!midTurn) this.closeRequest(s, 'stopped', 'This one never finished');
    s.requests.push({ id: `r${s.requestNo = (s.requestNo || 0) + 1}`, text: clean(text, 4000), t: Date.now(), status: 'doing', endedAt: null });
    if (s.requests.length > 40) s.requests.shift();
    main.job = clean(text, 4000); main.saying = ''; main.result = ''; main.startedAt = Date.now(); main.endedAt = null;
    this.message(s, 'you', 'main', text, 'request');
    for (const a of Object.values(s.agents)) if (a.id !== 'main' && isOver(a)) this.retire(s, a);
  }

  onMessageDisplay(s, ev) {
    const main = s.agents.main;
    if (main.live.msg !== ev.message_id) { main.live.msg = ev.message_id; main.live.text = ''; }
    main.live.text = ((main.live.text || '') + (ev.delta || '')).slice(-4000);
    main.saying = clean(main.live.text, 600);
  }

  onPreToolUse(s, ev) {
    const a = this.agent(s, ev); const d = describe(ev.tool_name, ev.tool_input, s.root);
    const input = ev.tool_input || {};
    this.wake(s, a);
    (a.live.steps ||= {})[ev.tool_use_id || 'x'] = { ...d, tool: ev.tool_name, t: Date.now() };
    a.status = d.kind === 'ask' ? 'needs-you' : 'working';
    a.ask = d.kind === 'ask' ? { text: d.now, detail: d.detail } : null;
    if (d.file) a.touch = { file: d.file.toLowerCase(), t: Date.now() };
    if (ev.tool_name === 'Agent' || ev.tool_name === 'Task') {
      s.spawns[ev.tool_use_id] = { job: oneLine(input.description || input.prompt, 140), prompt: clean(input.prompt, 4000), type: input.subagent_type || '', name: input.name || '', parent: a.id, t: Date.now(), agentId: null };
    }
    this.hear(s, a);
  }

  onPostToolUse(s, ev) {
    const a = this.agent(s, ev); const out = ev.tool_response; const input = ev.tool_input || {};
    const step = this.endStep(s, a, ev, true);
    switch (ev.tool_name) {
      case 'Agent': case 'Task': {
        const id = out?.agentId;
        if (id && (s.agents[id] || out.status !== 'completed')) {
          const b = this.agent(s, { agent_id: id, agent_type: input.subagent_type, model: out.resolvedModel });
          if (b.spawn !== ev.tool_use_id) this.link(s, b, ev.tool_use_id);
        }
        break;
      }
      case 'SendMessage': {
        const to = this.find(s, input.to || input.recipient);
        this.message(s, a.id, to?.id || String(input.to || input.recipient || 'someone'), typeof input.message === 'string' ? input.message : input.content || input.summary || '', 'note');
        break;
      }
      case 'TaskCreate': {
        const id = String(out?.task?.id ?? /#(\d+)/.exec(typeof out === 'string' ? out : '')?.[1] ?? '');
        if (id) this.task(s, id, { title: input.subject, desc: input.description, by: a.id });
        break;
      }
      case 'TaskUpdate': {
        const status = { pending: 'todo', in_progress: 'doing', completed: 'done', deleted: 'gone' }[input.status];
        this.task(s, String(input.taskId), { ...(status && { status }), ...(input.subject && { title: input.subject }), ...(input.owner && { owner: this.find(s, input.owner)?.id }), ...(status === 'doing' && !input.owner && { owner: a.id }) });
        break;
      }
      case 'TodoWrite': {
        for (const k of Object.keys(s.tasks)) if (k.startsWith(`todo:${a.id}:`)) delete s.tasks[k];
        (input.todos || []).forEach((t, i) => this.task(s, `todo:${a.id}:${i}`, { title: t.content, status: { pending: 'todo', in_progress: 'doing', completed: 'done' }[t.status] || 'todo', owner: a.id }));
        break;
      }
      case 'TaskStop': { const b = s.agents[input.task_id || input.taskId]; if (b && b.id !== 'main') this.finish(s, b, 'failed', 'Stopped early.'); break; }
      case 'Write': case 'Edit': case 'MultiEdit': case 'NotebookEdit': {
        const f = step.file;
        if (f) a.files = [f, ...a.files.filter(x => x !== f)].slice(0, 30);
        if (f?.toLowerCase().endsWith(C4_FILE)) {
          s.c4 = loadC4(s.root);
          if (s.c4.problems.length) return { decision: 'block', reason: `Claude's Office can't draw ${C4_FILE} yet:\n- ${s.c4.problems.join('\n- ')}` };
        } else if (ev.tool_name === 'Write') s.resketch = true;
      }
    }
  }

  onPostToolUseFailure(s, ev) { this.endStep(s, this.agent(s, ev), ev, false); }

  onPermissionRequest(s, ev) {
    const a = this.agent(s, ev); const d = describe(ev.tool_name, ev.tool_input, s.root);
    a.status = 'needs-you';
    a.ask = d.kind === 'ask' ? { text: d.now, detail: d.detail } : { text: `Can I go ahead? ${d.now}`, detail: d.detail };
    const pending = Object.entries(a.live.steps || {}).reverse().find(([, step]) => step.tool === ev.tool_name && step.detail === d.detail);
    if (d.kind !== 'ask' && pending) this.watchApproval(s, a, pending[0]);
  }

  onPermissionDenied(s, ev) { this.endStep(s, this.agent(s, ev), { ...ev, error: 'Not allowed' }, false); }

  onNotification(s, ev) {
    const a = this.agent(s, ev);
    if (/permission|elicitation|input/i.test(ev.notification_type || '') && a.status !== 'needs-you') { a.status = 'needs-you'; a.ask = { text: oneLine(ev.message, 200), detail: '' }; }
  }

  onSubagentStart(s, ev) {
    const known = s.agents[ev.agent_id]; const a = this.agent(s, ev);
    if (known && !isOver(known) && known.status !== 'idle' && known.briefed) return;
    a.status = 'thinking'; a.endedAt = null; a.result = '';
    if (!a.briefed) { a.briefed = true; this.message(s, a.parent, a.id, '', 'brief'); }
  }

  onSubagentStop(s, ev) { this.finish(s, this.agent(s, ev), 'done', ev.last_assistant_message); }

  onTaskCreated(s, ev) { this.task(s, String(ev.task_id), { title: ev.task_subject, desc: ev.task_description, owner: this.find(s, ev.teammate_name)?.id }); }
  onTaskCompleted(s, ev) { this.task(s, String(ev.task_id), { title: ev.task_subject, status: 'done' }); }
  onTeammateIdle(s, ev) { const a = s.agents[ev.agent_id] || this.find(s, ev.teammate_name); if (a && a.id !== 'main') { a.status = 'idle'; a.live.steps = {}; } }

  onPreCompact(s, ev) { const a = this.agent(s, ev); a.status = 'working'; (a.live.steps ||= {}).compact = { now: 'Tidying up its notes', did: 'Tidied up its notes', detail: 'The conversation got long, so it is being summarised.', kind: 'think', t: Date.now() }; }
  onPostCompact(s, ev) { this.endStep(s, this.agent(s, ev), { tool_use_id: 'compact' }, true); }

  onStop(s, ev) {
    const main = s.agents.main; const running = (ev.background_tasks || []).filter(t => t.type === 'subagent').map(t => t.id);
    // Anyone who isn't on Claude Code's own list of running agents has finished, even if we missed the news.
    if (ev.background_tasks) for (const a of Object.values(s.agents)) if (a.id !== 'main' && !isOver(a) && a.status !== 'idle' && !running.includes(a.id) && Date.now() - a.startedAt > 3000) this.finish(s, a, 'done', '');
    const busy = this.busy(s);
    main.live.steps = {}; main.ask = null; main.status = busy.length ? 'waiting' : 'idle';
    if (ev.last_assistant_message) { main.saying = clean(ev.last_assistant_message, 600); main.result = clean(ev.last_assistant_message, 4000); this.message(s, 'main', 'you', ev.last_assistant_message, 'reply'); }
    if (!busy.length) this.closeRequest(s, 'done');
  }

  onStopFailure(s, ev) {
    const main = s.agents.main; main.live.steps = {}; main.status = 'failed';
    main.ask = { text: 'Stopped by an error', detail: clean(ev.last_assistant_message || ev.error_details || ev.error, 300) };
  }

  onInterrupt(s) { const main = s.agents.main; main.live.steps = {}; main.ask = null; main.status = 'idle'; this.closeRequest(s, 'stopped', 'You stopped this one'); }

  onSessionEnd(s) {
    s.ended = true; s.endedAt = Date.now();
    for (const a of Object.values(s.agents)) { a.live.steps = {}; a.ask = null; if (a.id === 'main') a.status = 'idle'; else if (!isOver(a)) this.finish(s, a, 'failed', 'The session closed first.'); }
    this.closeRequest(s, 'stopped', 'The session closed first');
  }

  // ---------------------------------------------------------------- helpers

  busy(s) { return Object.values(s.agents).filter(a => a.id !== 'main' && !isOver(a) && a.status !== 'idle'); }
  find(s, name) { return name && (s.agents[name] || Object.values(s.agents).find(a => same(a.name) === same(name))); }

  wake(s, a) {
    if (isOver(a) || a.status === 'idle') { a.endedAt = null; a.result = ''; }
    const r = s.requests.at(-1);
    if (a.id === 'main' && r && r.status === 'done') { r.status = 'doing'; r.endedAt = null; }
  }

  closeRequest(s, status, why = '') {
    for (const r of s.requests) if (r.status === 'doing') { r.status = status; r.why = why; r.endedAt = s.agents.main.endedAt = Date.now(); }
  }

  endStep(s, a, ev, ok) {
    const key = ev.tool_use_id || 'x'; const step = a.live.steps?.[key] || { ...describe(ev.tool_name, ev.tool_input, s.root), t: Date.now() - (ev.duration_ms || 0) };
    if (a.live.steps) delete a.live.steps[key];
    a.steps.push({ text: step.did, kind: step.kind, ok, err: ok ? '' : oneLine(ev.error, 160), t: Date.now(), ms: ev.duration_ms ?? Date.now() - step.t });
    if (a.steps.length > 40) a.steps.shift();
    a.count++;
    if (!isOver(a)) { const more = Object.keys(a.live.steps || {}).length; a.status = more ? 'working' : 'thinking'; if (!more || a.ask) a.ask = null; }
    this.hear(s, a);
    return step;
  }

  finish(s, a, status, result) {
    if (a.id === 'main') return;
    clearTimeout(a.live.timer);
    a.status = status; a.endedAt = Date.now(); a.live.steps = {}; a.ask = null;
    if (result) a.result = clean(result, 4000);
    this.message(s, a.id, a.parent, a.result || (status === 'done' ? 'Finished.' : 'Stopped.'), status === 'done' ? 'report' : 'stopped');
  }

  retire(s, a) { delete s.agents[a.id]; a.desk = null; s.past.unshift(a); s.past.length = Math.min(s.past.length, 30); }

  task(s, id, patch) {
    if (patch.status === 'gone') { delete s.tasks[id]; return; }
    const t = s.tasks[id] ||= { id, title: '', desc: '', status: 'todo', owner: null, t: Date.now() };
    for (const k in patch) if (patch[k] !== undefined && patch[k] !== null) t[k] = k === 'title' ? oneLine(patch[k], 140) : k === 'desc' ? clean(patch[k], 600) : patch[k];
    t.t = Date.now();
  }

  changed(s) { this.emit('change', s.id); this.save(); }

  /** Runs every few seconds: sends finished agents home, forgets old sessions, notices C4 edits. */
  tick() {
    const now = Date.now();
    for (const s of this.sessions.values()) {
      for (const a of Object.values(s.agents)) if (a.id !== 'main' && isOver(a) && now - a.endedAt > 10 * MIN) { this.retire(s, a); this.changed(s); }
      if ((s.ended && now - s.endedAt > 30 * MIN) || now - s.seenAt > 12 * 60 * MIN) { this.sessions.delete(s.id); this.emit('gone', s.id); this.save(); continue; }
      if (now - s.seenAt < 10 * MIN) {
        const stamp = c4Stamp(s.root);
        if (stamp !== s.c4.stamp || (s.resketch && s.c4.source === 'sketch' && now - (s.sketchedAt || 0) > 20_000)) { s.c4 = loadC4(s.root); s.resketch = false; s.sketchedAt = now; this.changed(s); }
      }
    }
  }

  // ---------------------------------------------------------------- what the browser sees

  viewAgent(a, s) {
    const steps = Object.values(a.live.steps || {}).sort((x, y) => y.t - x.t); const now = steps[0];
    const kind = a.status === 'needs-you' ? 'ask' : now?.kind || (a.status === 'thinking' ? 'think' : a.steps.at(-1)?.kind) || 'think';
    const label = { done: 'Finished', failed: 'Stopped', idle: a.id === 'main' ? 'Waiting for your next request' : 'On a break', waiting: 'Waiting for the team', 'needs-you': 'Needs you' }[a.status] || ACTIVITY[kind];
    return {
      id: a.id, name: a.name, type: a.type, role: a.role, dept: a.dept, desk: a.desk, parent: a.parent, job: a.job, prompt: a.prompt, status: a.status, label, kind,
      now: now ? { text: now.now, detail: now.detail, t: now.t, more: steps.length - 1 } : null,
      ask: a.ask, saying: a.saying, steps: a.steps.slice(-20).reverse(), files: a.files, model: a.model, startedAt: a.startedAt, endedAt: a.endedAt, result: a.result, count: a.count,
      team: a.id === 'main' ? this.busy(s).length : 0,
    };
  }

  board(s) {
    const col = { todo: [], doing: [], you: [], done: [] }; const everyone = [...Object.values(s.agents), ...s.past].filter(a => a.id !== 'main');
    const tasks = Object.values(s.tasks); const claimed = new Set();
    const noteFor = a => a && (a.ask?.text || Object.values(a.live.steps || {}).at(-1)?.now || (a.status === 'thinking' ? 'Thinking' : ''));
    for (const t of tasks) {
      const twin = everyone.find(a => same(a.job) === same(t.title)); if (twin) claimed.add(twin.id);
      const who = twin?.id || t.owner || null; const a = who && (s.agents[who] || twin);
      const where = t.status === 'doing' && a?.status === 'needs-you' ? 'you' : t.status;
      col[where]?.push({ id: `t${t.id}`, title: t.title, who, kind: 'task', t: t.t, note: where === 'done' || where === 'todo' ? '' : noteFor(a) });
    }
    for (const a of everyone) if (!claimed.has(a.id)) {
      const where = isOver(a) ? 'done' : a.status === 'needs-you' ? 'you' : 'doing';
      col[where].push({ id: `a${a.id}`, title: a.job, who: a.id, kind: 'job', t: a.endedAt || a.startedAt, bad: a.status === 'failed', note: where === 'done' ? oneLine(a.result, 90) : noteFor(a) });
    }
    const main = s.agents.main; const total = tasks.length; const done = tasks.filter(t => t.status === 'done').length;
    for (const r of s.requests) {
      const where = r.status !== 'doing' ? 'done' : main.status === 'needs-you' ? 'you' : 'doing';
      const note = where === 'done' ? r.why || '' : main.status === 'waiting' ? 'Waiting for the team' : noteFor(main);
      col[where].push({ id: r.id, title: oneLine(r.text, 140), who: 'main', kind: 'request', t: r.endedAt || r.t, bad: r.status === 'stopped', note: total && where !== 'done' ? `${done} of ${total} cards done. ${note || ''}`.trim() : note });
    }
    for (const c of Object.values(col)) c.sort((a, b) => b.t - a.t);
    const rank = { request: 0, task: 1, job: 2 }; col.doing.sort((a, b) => rank[a.kind] - rank[b.kind] || b.t - a.t);
    col.todo.reverse();
    for (const k in col) col[k] = col[k].slice(0, 40);
    return col;
  }

  view(id) {
    const s = this.sessions.get(id); if (!s) return null;
    const now = Date.now(); const all = Object.values(s.agents);
    const names = Object.fromEntries([...all, ...s.past].map(a => [a.id, a]));
    return {
      id: s.id, floor: s.floor, project: s.project, root: s.root, title: s.title, model: s.model, demo: s.demo, ended: s.ended, startedAt: s.startedAt, seenAt: s.seenAt,
      main: this.viewAgent(s.agents.main, s),
      agents: all.filter(a => a.id !== 'main').map(a => this.viewAgent(a, s)),
      past: s.past.map(a => ({ id: a.id, name: a.name, role: a.role, dept: a.dept, job: a.job, status: a.status, startedAt: a.startedAt, endedAt: a.endedAt, result: a.result, count: a.count, files: a.files, steps: a.steps.slice(-20).reverse(), prompt: a.prompt, model: a.model })),
      board: this.board(s),
      messages: s.messages.slice(-40).map(m => m.kind === 'brief' ? { ...m, text: names[m.to]?.job || '', full: names[m.to]?.prompt || '' } : m),
      c4: { source: s.c4.source, problems: s.c4.problems, data: s.c4.data, live: liveBoxes(s.c4.data, all.filter(a => a.touch && now - a.touch.t < 90_000 && !isOver(a)).map(a => ({ id: a.id, file: a.touch.file }))) },
    };
  }

  views() { return [...this.sessions.keys()].map(id => this.view(id)); }

  // ---------------------------------------------------------------- remembering across restarts

  save() {
    if (!this.saveFile || this.saving) return;
    this.saving = setTimeout(() => {
      this.saving = null;
      const data = [...this.sessions.values()].filter(s => !s.demo).map(s => ({ ...s, agents: Object.fromEntries(Object.entries(s.agents).map(([k, a]) => [k, { ...a, live: {} }])), past: s.past.map(a => ({ ...a, live: {} })) }));
      try { fs.mkdirSync(path.dirname(this.saveFile), { recursive: true }); fs.writeFileSync(this.saveFile, JSON.stringify(data)); } catch { /* the office still works without a memory */ }
    }, 1500);
    this.saving.unref?.();
  }

  load() {
    if (!this.saveFile) return;
    try {
      for (const s of JSON.parse(fs.readFileSync(this.saveFile, 'utf8'))) if (Date.now() - s.seenAt < 6 * 60 * MIN) this.sessions.set(s.id, s);
    } catch { /* first run */ }
  }
}

