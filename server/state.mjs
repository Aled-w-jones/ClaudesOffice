// Keeps track of every session and agent by listening to Claude Code's hook events.
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ACTIVITY, DEPARTMENTS, clean, department, describe, nextTime, oneLine, outOfTokens, plain, yourWords } from './describe.mjs';
import { C4_FILE, c4Stamp, isProject, liveBoxes, loadC4, mapText, projectRoot } from './c4.mjs';
import { Letters } from './letters.mjs';
import { isPid } from './open.mjs';
import { Shots, folderName } from './shots.mjs';

const NAMES = 'Nova Pip Juno Otis Wren Kit Fern Rudy Tess Moss Zed Uma Bo Nell Vic Sol Iris Gus Mabel Finn Dot Hugo Ziggy Olive Ned Lark Bea Rex Poppy Tock'.split(' ');
const SEATS = 4; // desks per department
const MIN = 60_000;
const QUIET = 10_000; // a session heard from this recently is open, whatever anyone says
const DOUBTED = 30 * MIN; // the same, for one we have wrongly judged closed before
const HIDDEN_FOR = 24 * 60 * MIN, MOST_HIDDEN = 12; // closed floors, kept in case their chats are opened again
const PATIENCE = 90_000; // how long Claude may take to connect before a floor says what to do
const GENERIC = /^(general-purpose|claude|explore|plan|workflow.*|)$/i;
// Prompts Claude Code sends itself, such as an agent reporting back. They aren't requests from you.
const MACHINE = /^\s*<(task-notification|teammate-message|system-reminder|local-command|command-name|command-message|bash-|cross-session|channel|agent-)/i;
const tag = (name, s) => new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(s)?.[1]?.trim();
const same = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const NOTE = `The user is watching this session live in Claude's Office. It reports each step by itself, so don't narrate for it or mention it. Work alone unless the user says "swarm it" or asks for several agents. When you do start agents, give each a short, specific description: it becomes the job title on that agent's desk.`;
const MAP_FIRST = `Before you finish: this project still has no C4 map, and the user has made a quick first one part of hooking in. Write ${C4_FILE} now, using the "First map" part of the claudes-office:c4 skill. If the user has told you to skip it, just finish. End with one short line, because your answer is already on screen.`;
const MOST_PICTURES = 6; // with one message
const FROM_YOU = 'The user typed this to you in your speech bubble in Claude\'s Office, the 3D view of this session:';
const FROM_PLANNER = 'This was passed on from the Consultant\'s room in Claude\'s Office, the 3D view of this session:';
const FROM_BOARD = 'This was passed on from the drawing board in Claude\'s Office, the 3D view of this session:';
const MOST_TEXT = 8000, MOST_PLAN = 24_000; // characters you may type, and characters in a plan from the Consultant's room
const isOver = a => a.status === 'done' || a.status === 'failed', isFree = a => ['idle', 'waiting', 'failed'].includes(a.status);

export const modelName = id => {
  const m = /(opus|sonnet|haiku|fable|mythos)[-_ ]?([\d.-]*)/i.exec(id || '');
  if (!m) return id || '';
  const v = m[2].replace(/-?\d{8}.*$/, '').replace(/-/g, '.').replace(/^\.+|\.+$/g, '');
  return (m[1][0].toUpperCase() + m[1].slice(1).toLowerCase() + ' ' + v).trim();
};

/** Older versions saved your prompts with the editor's own tags still in the text. */
function tidy(s) {
  const fix = (o, k) => { if (!o || o.tags) return; const { text, tags } = yourWords(o[k], { cut: true }); if (text !== o[k]) Object.assign(o, { [k]: text, tags }); };
  fix(s.agents?.main, 'job'); for (const r of s.requests || []) fix(r, 'text'); for (const m of s.messages || []) if (m.from === 'you') fix(m, 'text');
  s.title = oneLine(yourWords(s.title, { cut: true, bare: true }).text, 60); return s;
}

const fold = p => { const full = path.resolve(p || '.'); return process.platform === 'win32' ? full.toLowerCase() : full; }, sameFolder = (a, b) => fold(a) === fold(b); // VS Code writes c: where a terminal has C:

export class Office extends EventEmitter {
  constructor({ saveFile = null, shotsDir = null, chats = null, patience = PATIENCE } = {}) {
    super(); this.patience = patience;
    this.sessions = new Map();
    this.waiting = new Map(); // floors of projects that Claude hasn't connected from yet. They are kept apart, so nothing can be sent to one as if he were there
    this.hidden = new Map(); // floors whose chats have closed. Nobody sees them, but the next event brings one back as it was
    this.chats = chats; this.strikes = new WeakMap(); // who to ask which chats are open, and how many times running each was said to be closed
    this.saveFile = saveFile;
    this.letters = new Letters();
    this.ears = new Map(); // who in each session is waiting to hear from you
    this.usage = {}; // how much of your limits you have used: { five_hour: { used, resets, at }, seven_day }
    this.load(); if (this.saveFile) this.loadWaiting();
    for (const s of this.sessions.values()) this.catchUp(s);
    this.shots = shotsDir && new Shots(shotsDir); this.shots?.tidy([...this.sessions.keys(), ...this.hidden.keys()]);
  }

  // ---------------------------------------------------------------- people

  session(ev) {
    let s = this.sessions.get(ev.session_id) || this.show(this.hidden.get(ev.session_id), ev);
    if (!s) {
      const root = projectRoot(ev.cwd);
      // A new session in a project takes over the floor its closed one had.
      for (const x of this.sessions.values()) if (x.ended && x.root === root) this.hide(x);
      s = {
        id: ev.session_id, floor: this.freeFloor(), root, project: root.split(/[\\/]/).filter(Boolean).at(-1) || root, title: '', model: '', demo: !!ev.demo,
        startedAt: Date.now(), seenAt: Date.now(), ended: false, n: 0,
        agents: {}, past: [], requests: [], tasks: {}, messages: [], spawns: {}, shots: [], c4: loadC4(root),
      };
      s.agents.main = this.newAgent(s, 'main', 'main');
      this.sessions.set(s.id, s);
    }
    s.seenAt = Date.now(); s.shots ||= [];
    if (ev.entrypoint) s.scripted = /^sdk/.test(ev.entrypoint); // claude -p and the SDK: someone else is reading the answer
    if (this.waiting.size && ev.hook_event_name !== 'SessionEnd') this.moveIn(s, ev.cwd);
    if (isPid(ev.claude?.pid) && typeof ev.claude.host === 'string') { const { pid, host } = ev.claude; s.proc = { pid, host, at: Date.now(), listed: s.proc?.pid === pid && s.proc.host === host && s.proc.listed }; } // from hooks/wake.mjs
    if (ev.transcript_path) s.transcript = ev.transcript_path;
    if (ev.session_title) s.title = oneLine(yourWords(ev.session_title, { cut: true, bare: true }).text, 60);
    return s;
  }

  /** A step in plain words, with agents called by name rather than by id. */
  words(s, ev) {
    const input = ev.tool_input || {}, to = ev.tool_name === 'SendMessage' && this.find(s, input.to || input.recipient);
    return describe(ev.tool_name, to ? { ...input, to: to.id === 'main' ? 'main' : to.name } : input, s.root);
  }

  /** Picks up anything new Claude has told you, itself or its agents. */
  catchUp(s) { this.letters.read(s).then(fresh => { if (fresh) this.changed(s); }).catch(() => {}); }

  freeFloor(wanted = 0) { const used = new Set([...this.sessions.values(), ...this.waiting.values()].map(x => x.floor)); if (wanted && !used.has(wanted)) return wanted; let floor = 1; while (used.has(floor)) floor++; return floor; }

  /** Its chat has closed, so the floor leaves the list. Anyone still waiting to hear from you is left waiting, in case we are wrong. */
  hide(s) {
    this.sessions.delete(s.id); this.hidden.set(s.id, s); s.hiddenAt = Date.now(); this.strikes.delete(s); this.letters.drop(s.id); this.emit('gone', s.id); this.save();
    // Editors open and drop chats nobody ever used, so those are the first to go when there are too many.
    const used = x => x.requests.length > 0; for (const x of [...this.hidden.values()].sort((a, b) => used(b) - used(a) || b.hiddenAt - a.hiddenAt).slice(MOST_HIDDEN)) this.forget(x);
    if (s.wait && !s.requests.length) this.expect({ ...s.wait, floor: s.floor, step: 'closed' }); // it was opened for a new project and closed again before you had asked for anything, so the floor waits as it did before
  }

  // ---------------------------------------------------------------- floors that are waiting for Claude

  /** Gives a project its floor before Claude has connected, or says how opening it is going. `project` is what the drawing board calls it. Null if he is there already. */
  expect({ root, name, project, floor = 0, step = 'opening', why = '' }) {
    const here = [...this.sessions.values()].filter(s => !s.demo && !s.scripted && sameFolder(s.root, root)); if (here.some(s => !s.ended)) return null; for (const s of here) { delete s.wait; this.hide(s); }
    let w = this.expected(root); if (!w) {
      w = { id: randomUUID(), floor: this.freeFloor(floor), root, project: name, title: '', model: '', demo: false, startedAt: Date.now(), seenAt: Date.now(), ended: false, agents: {}, past: [], requests: [], tasks: {}, messages: [], shots: [], c4: loadC4(root) };
      w.agents.main = this.newAgent(w, 'main', 'main'); this.waiting.set(w.id, w);
    }
    w.wait = { project, step, why, since: Date.now(), late: false }; this.keepWaiting(); this.emit('change', w.id); return w;
  }
  expected(root) { return [...this.waiting.values()].find(w => sameFolder(w.root, root)) || null; }
  /** You don't want the floor any more. The project and its boards are left alone. */
  dismiss(id) { if (!this.waiting.delete(id)) return false; this.keepWaiting(); this.emit('gone', id); return true; }

  /** Claude has connected from a project whose floor was waiting, so it is his now. The page is told by `took`, and follows him. */
  moveIn(s, cwd) {
    if (s.demo || s.scripted) return; const w = [...this.waiting.values()].find(x => sameFolder(x.root, s.root) || (cwd && sameFolder(x.root, cwd))); if (!w) return;
    this.waiting.delete(w.id); Object.assign(s, { floor: w.floor, took: w.id, wait: { root: w.root, name: w.project, project: w.wait.project } }); this.keepWaiting();
  }

  /** What a waiting floor tells you to do next. */
  advice({ step, why, late }) {
    if (step === 'failed') return why; if (step === 'opening') return 'Opening the project in VS Code.'; if (step === 'closed') return 'Claude closed before you had asked him for anything. Press Open in VS Code to bring him back.';
    return late ? `Claude hasn’t connected yet. In VS Code, answer any question it’s asking. If Claude isn’t open there, press Start Claude. Then send him a message, because that’s when he connects. If he still doesn’t show up, type /reload-plugins there.${why ? ` ${why}` : ''}`
      : why || 'VS Code is opening. It may ask whether you trust the folder, and whether a link may open Claude Code. Once Claude is open, send him a message: that’s when he connects here.';
  }

  /** These are kept in a file of their own, because they aren't sessions. */
  get waitFile() { return this.saveFile && path.join(path.dirname(this.saveFile), 'waiting-floors.json'); }
  keepWaiting() { if (this.waitFile) try { fs.mkdirSync(path.dirname(this.waitFile), { recursive: true }); fs.writeFileSync(this.waitFile, JSON.stringify([...this.waiting.values()].map(w => ({ root: w.root, name: w.project, floor: w.floor, ...w.wait })))); } catch { /* the office still works without a memory */ } }
  loadWaiting() {
    let all = []; try { all = JSON.parse(fs.readFileSync(this.waitFile, 'utf8')); } catch { /* none */ }
    for (const w of Array.isArray(all) ? all : []) if (typeof w?.root === 'string' && typeof w.name === 'string' && fs.existsSync(w.root)) this.expect({ ...w, step: w.step === 'opening' ? 'open' : w.step });
  }

  /** Brings a hidden floor back, under its old number if nobody has taken it. */
  show(s, ev) {
    if (!s) return;
    this.hidden.delete(s.id); s.floor = this.freeFloor(s.floor); delete s.hiddenAt; this.sessions.set(s.id, s); this.catchUp(s);
    const reopened = ev?.hook_event_name === 'SessionStart' && ev.source !== 'compact';
    if (reopened && !s.ended) this.onSessionEnd(s); // it did close, without saying so, and whatever was running then isn't now
    s.doubted = !reopened && !s.ended; // a chat that carries on had never closed, so be slower to believe it next time
    return s;
  }

  forget(s) { const seen = !this.hidden.delete(s.id); const ear = this.ears.get(s.id); if (ear) { this.hangUp(ear, 'hook'); this.hangUp(ear, 'mod'); this.ears.delete(s.id); } this.sessions.delete(s.id); this.letters.drop(s.id); this.shots?.drop(s.id); if (seen) this.emit('gone', s.id); this.save(); }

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
    if (a.vague) { a.job = ''; a.prompt = ''; }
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
    a.vague = !a.job && !a.prompt; // nothing to go on yet, so look again at its next step
    if (!a.job) a.job = oneLine(a.prompt, 90) || 'Working out what to do';
    this.seat(s, a);
    if (s.spawns[a.spawn]) Object.assign(s.spawns[a.spawn], { called: a.name, dept: a.dept, desk: a.desk }); // so its letters keep its name after it has gone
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
      if (a.id === 'main') this.catchUp(s);
      for (const line of this.tail(s, a, 98_304)) {
        if (!line.includes('"assistant"') || !line.includes('"text"')) continue;
        let m; try { m = JSON.parse(line); } catch { continue; }
        const text = m.type === 'assistant' && m.message?.content?.filter?.(b => b.type === 'text').map(b => b.text).join('\n').trim();
        if (!text) continue;
        const t = clean(plain(text), 600); if (t !== a.saying) { a.saying = t; this.changed(s); }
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

  message(s, from, to, text, kind = 'note', tags = []) {
    const last = s.messages.at(-1);
    if (last && last.from === from && last.to === to && last.text === clean(from === 'you' ? text : plain(text), 1200)) return;
    s.messages.push({ id: `${s.id.slice(0, 4)}-${s.messageNo = (s.messageNo || 0) + 1}`, t: Date.now(), from, to, text: clean(from === 'you' ? text : plain(text), 1200), kind, ...(tags.length && { tags }) });
    if (s.messages.length > 60) s.messages.shift();
  }

  // ---------------------------------------------------------------- events

  /** Takes one hook event. Returns a reply for Claude Code, or null to say nothing. */
  handle(ev) {
    if (!ev?.session_id || !ev.hook_event_name) return null;
    if (ev.hook_event_name === 'SessionEnd' && !this.sessions.has(ev.session_id)) { const s = this.hidden.get(ev.session_id); if (s && !s.ended) { this.onSessionEnd(s); this.hangUp(this.ears.get(s.id) || {}, 'hook'); this.save(); } return null; } // no need for a floor just to say goodbye
    const s = this.session(ev);
    const on = this['on' + ev.hook_event_name];
    let reply = on ? on.call(this, s, ev) : null;
    if (ev.hook_event_name !== 'SessionEnd') s.ended = false;
    if (!reply && !ev.agent_id && /^(PostToolUse|PostToolUseFailure|Stop|UserPromptSubmit)$/.test(ev.hook_event_name)) reply = this.slip(s, ev.hook_event_name);
    if (/^(UserPromptSubmit|SessionEnd)$/.test(ev.hook_event_name)) { const ear = this.ears.get(s.id); if (ear) { ear.stopped = false; this.hangUp(ear, 'hook'); } } // no need to wake anyone
    this.passOn(s); this.changed(s);
    return reply || null;
  }

  onSessionStart(s, ev) {
    if (ev.model) s.model = s.agents.main.model = modelName(ev.model);
    s.c4 = loadC4(s.root);
    return this.brief(s, ev);
  }

  /** What a session is told once, at the start (or at its first prompt, if it was hooked in halfway through). */
  brief(s, ev) {
    s.briefed = true; let more = `Once this project has a few parts, draw its C4 map with the claudes-office:c4 skill.`;
    if (s.c4.source === 'claude') more = `Your agents are given the map below when they start, so keep it true: if you add, remove or reconnect a major part, update ${C4_FILE} with the claudes-office:c4 skill.\n\n${mapText(s.c4.data)}`;
    else if (this.needsMap(s)) more = `This project has no C4 map yet, and hooking in includes a quick first one. Draw it as you get to know the code for this request, before you start any agents, using the "First map" part of the claudes-office:c4 skill. Folders so far: ${s.c4.data.containers.nodes.map(n => `${n.id} (${[n.tech, n.desc].filter(Boolean).join(', ')})`).join(', ')}.`;
    return { hookSpecificOutput: { hookEventName: ev.hook_event_name, additionalContext: `${NOTE} ${more}` } };
  }

  needsMap(s) { return s.c4.source !== 'claude' && !s.demo && !s.scripted && isProject(s.root); }

  onUserPromptSubmit(s, ev) {
    const main = s.agents.main; const text = String(ev.prompt || '');
    const midTurn = ['working', 'thinking', 'waiting', 'needs-you'].includes(main.status); // you added something while it was busy
    main.ask = null; main.status = 'thinking'; if (!midTurn) main.live.steps = {};
    const typed = same(yourWords(text).text), told = (s.notes || []).filter(n => n.status === 'handed' && (n.by === 'mod' ? [same(text), typed].includes(same(n.give || n.text)) : MACHINE.test(text))); // from the speech bubble
    if (MACHINE.test(text)) {
      for (const n of told) this.heard(s, n, midTurn);
      const a = s.agents[tag('task-id', text)];
      if (a && !isOver(a)) this.finish(s, a, /fail|kill|error/i.test(tag('status', text) || '') ? 'failed' : 'done', tag('result', text) || tag('summary', text));
      return;
    }
    for (const n of told) { n.status = 'heard'; const ear = this.ears.get(s.id); if (ear && n.by === 'mod') ear.seen = Date.now(); } // it was only waiting for a long step to end
    const asked = this.request(s, told[0]?.text ?? text, midTurn, told[0]?.pics); for (const n of told) n.request = asked;
    if (!s.briefed) return this.brief(s, ev);
  }

  /** You asked for something: it goes on the Kanban and on Claude's paper. Gives its id there. */
  request(s, prompt, midTurn, pics = []) {
    const main = s.agents.main, { text, tags } = yourWords(prompt); tags.push(...pics.map(p => ({ kind: 'Screenshot', label: p.name, title: p.name, shot: p.id }))); if (!midTurn) this.closeRequest(s, 'stopped', 'This one never finished');
    s.requests.push({ id: `r${s.requestNo = (s.requestNo || 0) + 1}`, text: clean(text, 4000), tags, t: Date.now(), status: 'doing', endedAt: null });
    if (s.requests.length > 40) s.requests.shift();
    main.job = clean(text, 4000); main.tags = tags; main.saying = ''; main.result = ''; main.startedAt = Date.now(); main.endedAt = null;
    this.message(s, 'you', 'main', text, 'request', tags);
    for (const a of Object.values(s.agents)) if (a.id !== 'main' && isOver(a)) this.retire(s, a);
    return `r${s.requestNo}`;
  }

  // ---------------------------------------------------------------- the speech bubble

  /** Something you typed into Claude's speech bubble, with any screenshots you added: [{ name, data }], in base64. It is passed on at the first chance there is.
   * A `plan` ({ title, text }) comes from server/chat.mjs instead, or from server/board.mjs, which adds from: 'board': `text` says so to Claude, and he is never told that you typed it. */
  tell(id, text, pictures = [], plan = null) {
    const s = this.sessions.get(id); text = String(text || '').trim(); if (!s || s.ended || s.scripted || !(text || pictures.length) || text.length > (plan ? MOST_PLAN : MOST_TEXT) || pictures.length > MOST_PICTURES) return null; // cutting in on a script would spoil its answer
    const pics = pictures.length ? this.shots?.attach(s, pictures) : []; if (!pics) return null;
    // Only text can be passed on, so Claude is told where each picture is. `give` is what he gets, and `text` is what the office shows.
    const give = [text, pics.map(p => `[Screenshot attached. Open it with Read: ${p.path}]`).join('\n')].filter(Boolean).join('\n\n');
    const note = { id: `n${s.noteNo = (s.noteNo || 0) + 1}`, text: plan?.from === 'board' ? `Task from the drawing board: ${plan.title}` : plan ? `Plan from the Consultant's room: ${plan.title}\n\n${plan.text}` : text || (pics.length === 1 ? 'Shared a screenshot' : `Shared ${pics.length} screenshots`), give, pics: pics.map(({ id, name }) => ({ id, name })), t: Date.now(), status: 'waiting', ...(plan && { plan: plan.from || true }) }; s.notes = [...(s.notes || []), note].slice(-20);
    if (s.demo) setTimeout(() => { this.heard(s, note, true); s.agents.main.saying = 'I heard you! But this shop is only pretend, so nothing will come of it. Hook a real session in and tell me again.'; this.changed(s); }, 1500).unref();
    else this.passOn(s);
    this.changed(s); return note;
  }

  /** Takes back a note that nobody has been given yet. False if it's too late. */
  takeBack(id, noteId) {
    const s = this.sessions.get(id) || this.hidden.get(id), i = s?.notes?.findIndex(n => n.id === noteId && n.status === 'waiting') ?? -1; if (i < 0) return false;
    s.notes.splice(i, 1); if (s.hiddenAt) this.save(); else this.changed(s); return true; // a hidden floor may come back, and must not bring it along
  }

  /**
   * Someone in a session is waiting to hear from you: `mod` is the mod in mods/office-link, and `hook` is hooks/listen.mjs, which waits only while Claude is idle.
   * `give(note)` ends the wait, with a note to pass on or with null. Call what this returns if they hang up.
   */
  listen(id, by, give) {
    const ear = this.ears.get(id) || {}, s = this.sessions.get(id); this.hangUp(ear, by); ear[by] = give; if (by === 'mod') ear.seen = Date.now(); this.ears.set(id, ear);
    if (s) { this.passOn(s); this.changed(s); }
    return () => { if (ear[by] === give) { ear[by] = null; if (s) this.changed(s); } };
  }

  hangUp(ear, by) { const give = ear[by]; ear[by] = null; give?.(null); }

  /** The mod speaks for you best, so it goes first. It asks again every few seconds, and is left out if it ever lets a message drop. */
  modHere(s) { const ear = this.ears.get(s.id); return !!ear && !ear.dropped && (!!ear.mod || Date.now() - ear.seen < 45_000 || s.notes?.some(n => n.status === 'handed' && n.by === 'mod')); }

  passOn(s) {
    const ear = this.ears.get(s.id), note = s.notes?.find(n => n.status === 'waiting'), free = isFree(s.agents.main); if (!ear || !note || ear.stopped) return;
    const by = this.modHere(s) ? 'mod' : free ? 'hook' : null, give = by && ear[by]; if (!give) return;
    Object.assign(note, { status: 'handed', by, at: Date.now() }); ear[by] = null; give({ id: note.id, text: note.give || note.text, from: note.plan === 'board' ? FROM_BOARD : note.plan ? FROM_PLANNER : FROM_YOU, busy: !free });
  }

  /** While Claude works, a message rides along with the answer to one of his hooks, so he sees it at his next step. */
  slip(s, hook) {
    const notes = (s.notes || []).filter(n => n.status === 'waiting'); if (!notes.length || this.modHere(s)) return null;
    for (const n of notes) this.heard(s, n, true);
    return { hookSpecificOutput: { hookEventName: hook, additionalContext: [[FROM_YOU, notes.filter(n => !n.plan)], [FROM_PLANNER, notes.filter(n => n.plan && n.plan !== 'board')], [FROM_BOARD, notes.filter(n => n.plan === 'board')]].filter(([, some]) => some.length).map(([from, some]) => `${from}\n\n${some.map(n => n.give || n.text).join('\n\n')}`).join('\n\n') } };
  }

  heard(s, note, midTurn = false) { if (note.status === 'heard') return; note.status = 'heard'; note.request = this.request(s, note.text, midTurn, note.pics); s.agents.main.status = 'thinking'; }

  /** The mod says what became of a note. Claude Code refuses them after you press Esc, until you next type something there. */
  confirm(id, { note: noteId, ok, why }) {
    const s = this.sessions.get(id), note = s?.notes?.find(n => n.id === noteId); if (!note || note.status !== 'handed') return;
    if (ok) this.heard(s, note, !isFree(s.agents.main)); else { note.status = 'waiting'; const ear = this.ears.get(id); if (/stopped|removed from the queue/.test(why || '')) ear.stopped = true; else ear.dropped = true; }
    this.passOn(s); this.changed(s);
  }

  /** When a message you send now would reach Claude. */
  talk(s) {
    const main = s.agents.main, ear = this.ears.get(s.id), awake = ear && !ear.stopped && (this.modHere(s) || ear.hook);
    return { when: s.ended ? 'closed' : s.scripted ? 'script' : s.demo ? 'now' : main.status === 'needs-you' ? 'you' : !isFree(main) ? 'step' : awake ? 'now' : 'later', notes: (s.notes || []).slice(-3).map(({ id, text, t, status }) => ({ id, text: clean(text, 400), t, status })) };
  }

  // ---------------------------------------------------------------- your limits

  /** How much of your limits you have used. The mod reports this, and running into a limit tells us too. */
  measure(limits) {
    let news = false;
    for (const l of [].concat(limits || [])) if (/^(five_hour|seven_day)$/.test(l?.kind) && Number.isFinite(l.percentUsed)) { this.usage[l.kind] = { used: Math.max(0, Math.min(100, l.percentUsed)), resets: Date.parse(l.resetsAt) || null, at: Date.now() }; news = true; }
    if (news) this.emit('usage', this.usage);
  }

  spent(limit, why) {
    const kind = /week|seven|7-day/i.test(why) ? 'seven_day' : 'five_hour', t = nextTime(limit.until), sane = t && (kind === 'seven_day' || t - Date.now() < 5.5 * 60 * MIN);
    this.measure([{ kind, percentUsed: 100, resetsAt: sane ? new Date(t).toISOString() : null }]);
  }

  // ---------------------------------------------------------------- more events

  onMessageDisplay(s, ev) {
    const main = s.agents.main;
    if (main.live.msg !== ev.message_id) { main.live.msg = ev.message_id; main.live.text = ''; }
    main.live.text = ((main.live.text || '') + (ev.delta || '')).slice(-4000);
    main.saying = clean(plain(main.live.text), 600);
  }

  onPreToolUse(s, ev) {
    const a = this.agent(s, ev); const d = this.words(s, ev);
    const input = ev.tool_input || {};
    this.wake(s, a); if (a.vague) this.link(s, a);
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
    this.shots?.take(s, a.id, ev, step.t, step.did).then(kept => { if (kept.length) this.changed(s); }).catch(() => {});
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
    const a = this.agent(s, ev); const d = this.words(s, ev);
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
    if (a.briefed) return;
    a.briefed = true; this.message(s, a.parent, a.id, '', 'brief');
    if (s.c4.source === 'claude') return { hookSpecificOutput: { hookEventName: 'SubagentStart', additionalContext: `${mapText(s.c4.data)}\nUse it to find your way. If it and the code disagree, trust the code.` } };
  }

  onSubagentStop(s, ev) {
    // Claude Code's own helpers finish without ever having started. They aren't anyone's agent, so they get no desk.
    if (!s.agents[ev.agent_id] && !this.readMeta(s, { id: ev.agent_id })?.description) return;
    const a = this.agent(s, ev); if (a.vague) this.link(s, a);
    this.finish(s, a, 'done', ev.last_assistant_message);
  }

  onTaskCreated(s, ev) { this.task(s, String(ev.task_id), { title: ev.task_subject, desc: ev.task_description, owner: this.find(s, ev.teammate_name)?.id }); }
  onTaskCompleted(s, ev) { this.task(s, String(ev.task_id), { title: ev.task_subject, status: 'done' }); }
  onTeammateIdle(s, ev) { const a = s.agents[ev.agent_id] || this.find(s, ev.teammate_name); if (a && a.id !== 'main') { a.status = 'idle'; a.live.steps = {}; } }

  onPreCompact(s, ev) { const a = this.agent(s, ev); a.status = 'working'; (a.live.steps ||= {}).compact = { now: 'Tidying up its notes', did: 'Tidied up its notes', detail: 'The conversation got long, so it is being summarised.', kind: 'think', t: Date.now() }; }
  onPostCompact(s, ev) { this.endStep(s, this.agent(s, ev), { tool_use_id: 'compact' }, true); }

  onStop(s, ev) {
    const main = s.agents.main; const running = (ev.background_tasks || []).filter(t => t.type === 'subagent').map(t => t.id);
    // Anyone who isn't on Claude Code's own list of running agents has finished, even if we missed the news.
    if (ev.background_tasks) for (const a of Object.values(s.agents)) if (a.id !== 'main' && !isOver(a) && a.status !== 'idle' && !running.includes(a.id) && Date.now() - a.startedAt > 3000) this.finish(s, a, 'done', '');
    const busy = this.busy(s), hold = !busy.length && !ev.stop_hook_active && !s.mapAsked && ev.permission_mode !== 'plan' && this.needsMap(s); // plan mode can't write files
    main.live.steps = {}; main.ask = null; main.status = busy.length ? 'waiting' : hold ? 'thinking' : 'idle';
    if (ev.last_assistant_message) { main.saying = clean(plain(ev.last_assistant_message), 600); main.result = clean(plain(ev.last_assistant_message), 4000); this.message(s, 'main', 'you', ev.last_assistant_message, 'reply'); }
    this.hear(s, main);
    if (hold) { s.mapAsked = true; return { decision: 'block', reason: MAP_FIRST }; } // asked once per session, never twice
    if (!busy.length) this.closeRequest(s, 'done');
  }

  onStopFailure(s, ev) {
    const why = clean(ev.last_assistant_message || ev.error_details || ev.error, 300), limit = outOfTokens([ev.last_assistant_message, ev.error_details, ev.error].filter(Boolean).join(' · '));
    if (ev.agent_id) { const a = s.agents[ev.agent_id]; if (a && !isOver(a)) this.finish(s, a, 'failed', why); return; } // an agent's trouble, not Claude's
    if (limit) this.spent(limit, why);
    const main = s.agents.main; main.live.steps = {}; main.status = 'failed'; main.limit = limit; main.endedAt = Date.now();
    main.ask = { text: limit ? 'Out of tokens' : 'Stopped by an error', detail: why };
  }

  onInterrupt(s) { const main = s.agents.main; main.live.steps = {}; main.ask = null; main.status = 'idle'; this.closeRequest(s, 'stopped', 'You stopped this one'); }

  onSessionEnd(s) {
    s.ended = true; s.endedAt = Date.now();
    for (const a of Object.values(s.agents)) { a.live.steps = {}; a.ask = null; if (a.id === 'main') a.status = 'idle'; else if (!isOver(a)) this.finish(s, a, 'failed', 'The session closed first.'); }
    this.closeRequest(s, 'stopped', 'The session closed first');
  }

  // ---------------------------------------------------------------- helpers

  busy(s) { return Object.values(s.agents).filter(a => a.id !== 'main' && !isOver(a) && a.status !== 'idle'); }
  find(s, name) { return name && (s.agents[name] || [...Object.values(s.agents), ...s.past].find(a => a.id === name || same(a.name) === same(name))); }

  wake(s, a) {
    if (isOver(a) || a.status === 'idle') { a.endedAt = null; a.result = ''; }
    const r = s.requests.at(-1);
    if (a.id === 'main' && r && r.status === 'done') { r.status = 'doing'; r.endedAt = null; }
  }

  closeRequest(s, status, why = '') {
    for (const r of s.requests) if (r.status === 'doing') { r.status = status; r.why = why; r.endedAt = s.agents.main.endedAt = Date.now(); }
  }

  endStep(s, a, ev, ok) {
    const key = ev.tool_use_id || 'x'; const step = a.live.steps?.[key] || { ...this.words(s, ev), t: Date.now() - (ev.duration_ms || 0) };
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
    if (result) a.result = clean(plain(result), 4000);
    a.limit = outOfTokens(a.result); if (a.limit && /^(you['’]ve (hit|reached) your|claude (ai )?usage limit|api error|agent terminated early)/i.test(a.result)) status = a.status = 'failed'; // it stopped, whatever the news said
    if (a.limit && status === 'failed') this.spent(a.limit, a.result);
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
    for (const s of this.hidden.values()) if (now - s.hiddenAt > HIDDEN_FOR) this.forget(s);
    for (const w of this.waiting.values()) if (w.wait.step === 'open' && !w.wait.late && now - w.wait.since > this.patience) { w.wait.late = true; this.emit('change', w.id); }
    for (const s of this.sessions.values()) {
      for (const a of Object.values(s.agents)) if (a.id !== 'main' && isOver(a) && now - a.endedAt > 10 * MIN) { this.retire(s, a); this.changed(s); }
      for (const n of s.notes || []) if (n.status === 'handed' && now - n.at > 20_000 && isFree(s.agents.main)) { n.status = 'waiting'; const ear = this.ears.get(s.id); if (ear && n.by === 'mod') ear.dropped = true; this.passOn(s); this.changed(s); } // nothing came of it, so try another way
      if (s.ended && now - s.endedAt > 5000) { this.hide(s); continue; } // long enough to see it say so
      if (now - Math.max(s.seenAt, s.listedAt || 0) > 12 * 60 * MIN) { this.forget(s); continue; }
      if (now - s.seenAt < 10 * MIN) {
        const stamp = c4Stamp(s.root);
        if (stamp !== s.c4.stamp || (s.resketch && s.c4.source === 'sketch' && now - (s.sketchedAt || 0) > 20_000)) { s.c4 = loadC4(s.root); s.resketch = false; s.sketchedAt = now; this.changed(s); }
      }
    }
  }

  /** Runs every few seconds: checks which chats are really open, and hides the floors of those that aren't. */
  async look() {
    const judged = () => [...this.sessions.values(), ...this.hidden.values()].filter(s => !s.demo && !s.ended); // the demo has no chat, and the ended have already told us
    if (!this.chats || this.looking || !judged().length) return;
    this.looking = true;
    try {
      const lists = await this.chats.read(judged()), everyone = [...this.sessions.values(), ...this.hidden.values()], now = Date.now();
      for (const s of judged()) {
        const ear = this.ears.get(s.id), verdict = this.chats.judge(s, everyone, lists, { listening: !!(ear?.hook || ear?.mod) });
        if (verdict === 'listed') { s.listedAt = now; if (s.hiddenAt) { this.show(s); this.moveIn(s); this.changed(s); } }
        if (s.hiddenAt) continue;
        const strikes = verdict === 'closed' ? (this.strikes.get(s) || 0) + 1 : 0; this.strikes.set(s, strikes);
        if (strikes > 1 && now - s.seenAt > (s.doubted ? DOUBTED : QUIET)) this.hide(s); // twice running, so a file caught mid-change costs nobody their floor
      }
    } finally { this.looking = false; }
  }

  // ---------------------------------------------------------------- what the browser sees

  viewAgent(a, s) {
    const steps = Object.values(a.live.steps || {}).sort((x, y) => y.t - x.t); const now = steps[0];
    const kind = a.status === 'needs-you' ? 'ask' : now?.kind || (a.status === 'thinking' ? 'think' : a.steps.at(-1)?.kind) || 'think';
    const limit = a.status === 'failed' ? a.limit || null : null;
    const label = limit ? 'Out of tokens' : { done: 'Finished', failed: 'Stopped', idle: a.id === 'main' ? 'Waiting for your next request' : 'On a break', waiting: 'Waiting for the team', 'needs-you': 'Needs you' }[a.status] || ACTIVITY[kind];
    return {
      id: a.id, name: a.name, type: a.type, role: a.role, dept: a.dept, desk: a.desk, limit, parent: a.parent, job: a.job, tags: a.tags || [], prompt: a.prompt, status: a.status, label, kind,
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
      col[where].push({ id: `a${a.id}`, title: a.job, who: a.id, kind: 'job', t: a.endedAt || a.startedAt, bad: a.status === 'failed', note: where !== 'done' ? noteFor(a) : a.status === 'failed' && a.limit ? `Ran out of tokens${a.limit.until ? `, back at ${a.limit.until}` : ''}` : oneLine(a.result, 90) });
    }
    const main = s.agents.main; const total = tasks.length; const done = tasks.filter(t => t.status === 'done').length;
    for (const r of s.requests) {
      const where = r.status !== 'doing' ? 'done' : main.status === 'needs-you' ? 'you' : 'doing';
      const note = where === 'done' ? r.why || '' : main.status === 'waiting' ? 'Waiting for the team' : noteFor(main);
      col[where].push({ id: r.id, title: oneLine(r.text, 140), tags: r.tags || [], who: 'main', kind: 'request', t: r.endedAt || r.t, bad: r.status === 'stopped', note: total && where !== 'done' ? `${done} of ${total} cards done. ${note || ''}`.trim() : note });
    }
    for (const c of Object.values(col)) c.sort((a, b) => b.t - a.t);
    const rank = { request: 0, task: 1, job: 2 }; col.doing.sort((a, b) => rank[a.kind] - rank[b.kind] || b.t - a.t);
    col.todo.reverse();
    for (const k in col) col[k] = col[k].slice(0, 40);
    return col;
  }

  view(id) {
    const s = this.sessions.get(id) || this.waiting.get(id); if (!s) return null; const w = this.waiting.has(id) && s.wait, text = w && this.advice(w);
    const now = Date.now(); const all = Object.values(s.agents);
    const names = Object.fromEntries([...all, ...s.past].map(a => [a.id, a]));
    return {
      id: s.id, floor: s.floor, project: s.project, root: s.root, title: s.title, model: s.model, demo: s.demo, ended: s.ended, startedAt: s.startedAt, seenAt: s.seenAt,
      main: { ...this.viewAgent(s.agents.main, s), ...(w && { label: 'Waiting for Claude', saying: text }) }, ...(w && { waiting: { project: w.project, step: w.step, text } }), ...(s.took && { took: s.took }),
      agents: all.filter(a => a.id !== 'main').map(a => this.viewAgent(a, s)),
      past: s.past.map(a => ({ id: a.id, name: a.name, role: a.role, dept: a.dept, job: a.job, status: a.status, startedAt: a.startedAt, endedAt: a.endedAt, result: a.result, count: a.count, files: a.files, steps: a.steps.slice(-20).reverse(), prompt: a.prompt, model: a.model })),
      board: this.board(s),
      letters: w ? 0 : this.letters.count(s), talk: w ? { when: 'waiting', notes: [] } : this.talk(s),
      shots: (s.shots || []).slice().reverse().map(x => ({ ...x, url: `/shots/${folderName(s.id)}/${x.file}` })),
      messages: s.messages.slice(-40).map(m => m.kind === 'brief' ? { ...m, text: names[m.to]?.job || '', full: names[m.to]?.prompt || '' } : m),
      c4: { source: s.c4.source, problems: s.c4.problems, data: s.c4.data, live: liveBoxes(s.c4.data, all.filter(a => a.touch && now - a.touch.t < 90_000 && !isOver(a)).map(a => ({ id: a.id, file: a.touch.file }))) },
    };
  }

  views() { return [...this.sessions.keys(), ...this.waiting.keys()].map(id => this.view(id)); }

  // ---------------------------------------------------------------- remembering across restarts

  save() { if (this.saveFile) this.saving ||= setTimeout(() => this.saveNow(), 1500).unref(); }

  saveNow() {
    if (!this.saveFile) return;
    clearTimeout(this.saving); this.saving = null;
    const data = [...this.sessions.values(), ...this.hidden.values()].filter(s => !s.demo).map(s => ({ ...s, agents: Object.fromEntries(Object.entries(s.agents).map(([k, a]) => [k, { ...a, live: {} }])), past: s.past.map(a => ({ ...a, live: {} })) }));
    try { fs.mkdirSync(path.dirname(this.saveFile), { recursive: true }); fs.writeFileSync(this.saveFile, JSON.stringify(data)); } catch { /* the office still works without a memory */ }
  }

  load() {
    if (!this.saveFile) return;
    try {
      const now = Date.now();
      for (const s of JSON.parse(fs.readFileSync(this.saveFile, 'utf8'))) {
        if (!s.hiddenAt && now - s.seenAt >= 6 * 60 * MIN) s.hiddenAt = now; // too old to show, unless its chat turns out to be open
        if (!s.hiddenAt) this.sessions.set(s.id, tidy(s)); else if (now - s.hiddenAt < HIDDEN_FOR) this.hidden.set(s.id, tidy(s));
      }
    } catch { /* first run */ }
  }
}

