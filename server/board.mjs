// The drawing board: one for each project, where ideas are kept and split into tasks for a session to do later. It is not the Kanban on the wall, which shows what a session is doing now.
// A note, or an overview from the Consultant, is saved first, word for word. Then your own Claude program says what it means for the boards. He has no tools, and sorter.mjs checks his answer.
// Simple updates, such as finished or started, are made at once and can be undone. New tasks, dropped tasks and tidying wait until you have said so. The boards are files in the office's data folder, never in a project.
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { cleanEnv, findClaude, MISSING, trouble } from './claude.mjs';
import { Maker } from './create.mjs';
import { oneLine } from './describe.mjs';
import { KINDS, MOST_SPLIT, NEW, NEW_NAME, RULES, SCHEMA, STATES, TIDY, TIDY_SCHEMA, describe, describeTidy, fields, read, readTidy } from './sorter.mjs';

export { KINDS, NEW, NEW_NAME, STATES };
const MOST_NOTE = 16_000, MOST_IDEAS = 300, MOST_TASKS = 1000, MOST_GONE = 60; // characters in a note, ideas and tasks on a board, and titles of tasks taken off that are remembered
const QUIET = 180_000, AGAIN = [60_000, 300_000, 900_000], MOST_TRIES = 30; // how long he may take, and when a note that couldn't be sorted is tried again

/** What a session is given. It says who wrote what, because what the office passes on can arrive looking like your own words. */
export function labelled(t, idea, waits) {
  const wrote = !idea ? '' : idea.from === 'you' ? 'The note it came from is what the user typed on the board.' : 'The overview it came from was written by the Consultant, after a chat with the user.';
  return `[Passed on from the drawing board in Claude's Office. The user chose to send you this task. It is passed on by the office, not typed to you by the user. ${idea ? `Claude helped to write the task, and the user checked it. ${wrote}` : 'The user added the task to the board.'}]

Task: ${t.title}
Kind: ${t.kind}
${[t.done && `Done when: ${t.done}`, t.files.length && `Files: ${t.files.join(', ')}`, t.blocked && `Marked as blocked: ${t.blocked}`, waits.length && `It comes after these, which aren't finished yet: ${waits.join('; ')}`].filter(Boolean).join('\n')}

Do only this task. When you have finished, say what you did and how to check it. The user marks it as done.${idea ? `\n\n${idea.from === 'you' ? 'The note' : 'The overview'} it came from, for background. It may cover more than this task:\n\n${idea.title}\n\n${idea.text}` : ''}`.replace(/\n{3,}/g, '\n\n');
}

const STAMPED = ['state', 'title', 'blocked'], WHEN = { done: 'done', doing: 'doing', pause: 'ready' };
/** Puts these tasks in this order, in the places they have between them. The others stay where they are. */
function reorder(b, ids) { const all = ids.map(id => b.tasks.find(t => t.id === id)).filter(Boolean); let n = 0; b.tasks = b.tasks.map(t => (all.includes(t) ? all[n++] : t)); }

/** Makes the simple updates, and gives what is needed to undo them. */
function apply(b, updates) {
  const did = [], rev = b.rev + 1; // what this change will be numbered
  for (const u of [...updates.filter(x => !/first|last|before/.test(x.kind)), ...updates.filter(x => /first|last|before/.test(x.kind))]) {
    const t = b.tasks.find(x => x.id === u.id); if (!t) continue; const field = WHEN[u.kind] ? 'state' : u.kind === 'reword' ? 'title' : /block/.test(u.kind) ? 'blocked' : '', was = t.title;
    if (field) { const before = t[field], to = WHEN[u.kind] || (u.kind === 'unblock' ? '' : u.text); if (before === to) continue; t[field] = to; if (field === 'state') t.moved = Date.now(); did.push({ what: u.kind, id: t.id, title: was, field, before, rev, ...(u.text && { text: u.text }) }); continue; }
    const prev = b.tasks.filter(x => x.state === t.state).map(x => x.id), rest = prev.filter(x => x !== t.id), at = u.kind === 'first' ? 0 : u.kind === 'last' ? rest.length : rest.indexOf(u.text); if (at < 0) continue;
    const now = [...rest.slice(0, at), t.id, ...rest.slice(at)]; if (now.every((x, i) => x === prev[i])) continue; reorder(b, now); did.push({ what: 'order', id: t.id, title: was, state: t.state, prev, now });
  }
  return did;
}

/** Takes updates back, last first, leaving alone whatever has been changed since. Gives the titles it left. */
function revert(b, did) {
  const left = []; for (const d of did.slice().reverse()) {
    const t = b.tasks.find(x => x.id === d.id); if (!t) { left.push(d.title); continue; }
    if (d.field) { if (t.v?.[d.field] === d.rev) t[d.field] = d.before; else left.push(t.title); continue; }
    const now = b.tasks.filter(x => x.state === d.state).map(x => x.id); if (now.length === d.now.length && now.every((x, i) => x === d.now[i])) reorder(b, d.prev); else left.push(t.title);
  }
  return [...new Set(left)];
}

const same = root => (process.platform === 'win32' ? root.toLowerCase() : root);
export const idOf = root => createHash('sha256').update(same(path.resolve(root))).digest('hex').slice(0, 16);

/** Says 'board' with a whole board whenever it changes. */
export class Board extends EventEmitter {
  constructor({ office, dir, find = findClaude, quiet = QUIET, again = AGAIN }) {
    super(); Object.assign(this, { office, find, quiet, again, saves: path.join(dir, 'boards'), room: path.join(dir, 'sorting-room') });
    this.maker = new Maker(this, dir); this.boards = new Map(); this.running = null; this.due = new Map(); this.timer = null; this.closed = false; this.load();
    office.on('change', id => this.follow(id)); office.on('gone', id => this.follow(id)); setTimeout(() => this.work(), 50).unref();
  }

  get busy() { return !!this.running; }
  sessions() { return [...this.office.sessions.values()].filter(s => !s.ended && !s.demo && !s.scripted && s.root); }

  /** Every board there is: one for each project that is open or has something kept, and the one for new projects. */
  list() {
    const all = [...this.boards.values()].filter(b => b.id !== NEW).map(({ id, name, root }) => ({ id, name, root, floors: [] }));
    for (const s of this.sessions()) { const id = idOf(s.root); let b = all.find(x => x.id === id); if (!b) all.push(b = { id, name: oneLine(s.project, 80), root: s.root, floors: [] }); b.floors.push(s.id); }
    all.sort((a, b) => !!b.floors.length - !!a.floors.length || a.name.localeCompare(b.name)); all.push({ id: NEW, name: NEW_NAME, root: '', floors: [] });
    const used = new Set(); for (const b of all) { const plain = b.name; for (let n = 2; used.has(b.name); n++) b.name = `${plain} (${n})`; used.add(b.name); const kept = this.boards.get(b.id); b.ideas = kept?.ideas.length || 0; b.tasks = kept?.tasks.filter(t => t.state !== 'done').length || 0; b.file = this.file(b.id); }
    return all;
  }
  get(id) { const has = this.boards.get(id); if (has) return has; const l = this.list().find(b => b.id === id); return l ? { id, name: l.name, root: l.root, rev: 0, no: 0, ideas: [], tasks: [] } : null; }
  view(id) { const b = this.get(id); if (!b) return null; const { root, gone, ...rest } = b; return { ...rest, name: this.list().find(x => x.id === id)?.name || b.name }; }
  ofFloor(floor) { const s = this.sessions().find(x => x.id === floor); return s ? idOf(s.root) : null; }

  /** Every change goes through here. It is saved before anyone is told, and if it can't be saved, nothing has changed. */
  change(id, fn) {
    const old = typeof id === 'string' && this.get(id); if (!old) return { why: 'That board isn’t here any more.' };
    const b = structuredClone(old), said = fn(b) || {}; if (said.why) return said; b.rev++;
    const were = new Map(old.tasks.map(t => [t.id, t])); for (const t of b.tasks) { const o = were.get(t.id); for (const f of STAMPED) if (o && o[f] !== t[f]) (t.v ||= {})[f] = b.rev; } // so Undo can tell what has been touched since
    if (!this.save(b)) return { why: 'The board couldn’t be saved, so nothing was changed. Check that the disk isn’t full, then try again.' };
    this.boards.set(id, b); this.emit('board', this.view(id)); return { ok: true, board: id, ...said };
  }
  onTask(board, id, fn) { return this.change(board, b => { const t = b.tasks.find(x => x.id === id); return t ? fn(t, b) : { why: 'That task isn’t here any more.' }; }); }
  onIdea(board, id, fn, then = null) { const r = this.change(board, b => { const i = b.ideas.find(x => x.id === id); return i ? fn(i, b) : { why: 'That note isn’t here any more.' }; }); if (r.ok) then?.(r); return r; }

  /** What the page may ask for. Only these, and only the parts named here. */
  act(a) {
    const does = {
      add: () => this.add({ board: a.board, text: a.text }), note: () => this.note(a), sort: () => this.sort(a), keep: () => this.keep(a), drop: () => this.drop(a),
      put: () => this.put(a), move: () => this.move(a), remove: () => this.remove(a), send: () => this.send(a), recall: () => this.recall(a),
      undo: () => this.undo(a), seen: () => this.seen(a), tidy: () => this.tidy(a), suggest: () => this.maker.suggest(a), create: () => this.maker.create(a), again: () => this.maker.again(a),
    }; return a && Object.hasOwn(does, a.do) ? does[a.do]() : { why: 'The board can’t do that.' };
  }

  // ---------------------------------------------------------------- notes and overviews

  /** Keeps a note, then has it sorted. The same `key` is never kept twice. */
  add({ board, text, title = '', from = 'you', key = '' }) {
    if (typeof text !== 'string' || !(text = text.trim())) return { why: 'There is nothing to add.' }; if (text.length > MOST_NOTE) return { why: `That’s too long. Keep it under ${MOST_NOTE} characters.` };
    const r = this.change(board, b => {
      const had = key && b.ideas.find(i => i.key === key); if (had) return { idea: had.id }; if (b.ideas.length >= MOST_IDEAS) { const old = b.ideas.find(i => i.state === 'sorted' && i.seen && !b.tasks.some(t => t.idea === i.id)); if (!old) return { why: 'This board is full. Delete some old notes first.' }; b.ideas = b.ideas.filter(i => i !== old); }
      const id = `i${++b.no}`; b.ideas.push({ id, title: oneLine(title, 80) || oneLine(text.replace(/^[#\s]+/, '').split('\n')[0], 80), named: !!title, text, from, key, t: Date.now(), ...WAITING }); return { idea: id };
    }); this.work(); return r;
  }

  /** You changed the words of a note that hasn't been split yet. */
  note({ board, idea, text }) {
    if (typeof text !== 'string' || !(text = text.trim())) return { why: 'A note can’t be empty. You can delete it instead.' }; if (text.length > MOST_NOTE) return { why: `That’s too long. Keep it under ${MOST_NOTE} characters.` };
    const r = this.onIdea(board, idea, i => { const no = settled(i); if (no) return no; Object.assign(i, { text, ...WAITING, goes: (i.goes || 0) + 1 }, i.named ? null : { title: oneLine(text.split('\n')[0], 80) }); }); if (r.ok) this.halt(board, idea); this.work(); return r;
  }
  sort({ board, idea }) {
    const r = this.onIdea(board, idea, (i, b) => { if (i.state === 'sorting') return { why: 'Claude is already sorting it.' }; const no = i.state === 'sorted' && !b.tasks.some(t => t.idea === i.id) && !i.did?.length ? null : settled(i); if (no) return no; Object.assign(i, { ...WAITING, goes: (i.goes || 0) + 1 }); });
    if (r.ok) this.due.delete(`${board} ${idea}`); this.work(); return r;
  }
  drop({ board, idea }) {
    const back = []; const r = this.onIdea(board, idea, (i, b) => { const gone = new Set(b.tasks.filter(t => t.idea === i.id).map(t => t.id)); for (const t of b.tasks) if (gone.has(t.id)) back.push(t); b.tasks = b.tasks.filter(t => !gone.has(t.id)); for (const t of b.tasks) t.after = t.after.filter(x => !gone.has(x)); b.ideas = b.ideas.filter(x => x !== i); });
    if (r.ok) { this.halt(board, idea); back.forEach(t => this.takeBack(t)); } return r;
  }

  /** You have checked the suggestions: the ones you kept are made, just as you left them. */
  keep({ board, idea, tasks, drops, finish, order }) {
    return this.onIdea(board, idea, (i, b) => {
      if (i.state === 'sorted' || i.state === 'moved') return { why: 'This has already been dealt with.' }; if (i.state === 'sorting') return { why: 'Claude is still sorting it.' };
      const all = (Array.isArray(tasks) ? tasks : []).slice(0, MOST_SPLIT * 2).map(t => ({ key: String(t?.key ?? ''), after: [].concat(t?.after || []), ...fields(t || {}), ...(['doing', 'done'].includes(t?.state) && { state: t.state }) })).filter(t => t.title); if (b.tasks.length + all.length > MOST_TASKS) return { why: 'This board is full. Delete some old tasks first.' };
      const off = (i.drops || []).map(d => d.id).filter(id => [].concat(drops || []).includes(id)), over = (i.finish || []).filter(id => [].concat(finish || []).includes(id)), sorted = order === true && i.order; if (!all.length && !off.length && !over.length && !sorted) return { why: 'Choose at least one.' };
      const ids = new Map(); for (const t of all) { const id = `t${++b.no}`, after = [...new Set(t.after.map(k => ids.get(k)).filter(Boolean))], from = i.tidy ? i.split?.find(x => x.key === t.key)?.note : i.id; if (t.key) ids.set(t.key, id); b.tasks.push(fresh(id, { ...t, after, idea: b.ideas.some(x => x.id === from) ? from : null })); } // only ever after one above it, so they can't wait for each other
      for (const t of b.tasks) if (over.includes(t.id)) t.state = 'done'; if (sorted) reorder(b, i.order.map(x => ids.get(x) || x)); const gone = off.map(id => takeOff(b, id)).filter(Boolean);
      if (i.tidy) b.ideas = b.ideas.filter(x => x !== i); else Object.assign(i, { state: 'sorted', split: null, drops: null, why: '', question: '' }); return { gone };
    }, r => { for (const t of r.gone || []) this.takeBack(t); delete r.gone; });
  }

  /** Takes back the simple updates that a note made, except where something has changed since. */
  undo({ board, idea }) {
    return this.onIdea(board, idea, (i, b) => {
      if (!i.did?.length) return { why: 'There is nothing to undo.' }; const left = revert(b, i.did); delete i.did; delete i.left; if (i.state === 'sorted' && !b.tasks.some(t => t.idea === i.id)) Object.assign(i, { state: 'unsorted', question: 'Undone. Change the note and sort it again, or delete it.' });
      return { said: left.length ? `Undone, except what has changed since: ${left.join('; ')}.` : 'Undone.' };
    });
  }
  /** You have seen what a note did. */
  seen({ board, idea }) { return this.onIdea(board, idea, (i, b) => { if (i.state === 'moved' || (i.tidy && i.state === 'sorted')) b.ideas = b.ideas.filter(x => x !== i); else i.seen = true; if (i.make && !i.make.failed) delete i.make; }); }

  /** Has the whole board put in order. It is only a suggestion until you have checked it. */
  tidy({ board }) {
    const r = this.change(board, b => { if (b.ideas.some(i => i.tidy && i.state !== 'sorted')) return { why: 'It is already being tidied, or waiting for you to check.' }; if (!b.tasks.length && !b.ideas.length) return { why: 'There is nothing to tidy yet.' }; const id = `i${++b.no}`; b.ideas.push({ id, title: 'Tidying up', named: true, text: '', from: 'you', key: '', t: Date.now(), tidy: true, ...WAITING }); return { idea: id }; }); this.work(); return r;
  }

  // ---------------------------------------------------------------- tasks

  /** Adds a task by hand, or changes the parts of one that are given. */
  put({ board, id = null, ...a }) {
    const set = fields(a); if ((!id || a.title !== undefined) && !set.title) return { why: 'A task needs a title.' };
    const waits = (b, own) => { if (!Array.isArray(a.after)) return; const want = [...new Set(a.after)].filter(x => x !== own?.id && b.tasks.some(t => t.id === x)), seen = new Set(), loops = x => x === own?.id || (!seen.has(x) && !!seen.add(x) && (b.tasks.find(t => t.id === x)?.after || []).some(loops)); if (own && want.some(loops)) return { why: 'Those two would be waiting for each other.' }; set.after = want; };
    if (id) return this.onTask(board, id, (t, b) => waits(b, t) || void Object.assign(t, set));
    return this.change(board, b => { if (b.tasks.length >= MOST_TASKS) return { why: 'This board is full. Delete some old tasks first.' }; const no = waits(b); if (no) return no; const t = fresh(`t${++b.no}`, set); if (STATES.includes(a.state)) t.state = a.state; b.tasks.push(t); return { id: t.id }; });
  }
  /** Moves a task to a column, in front of another task or to the end. */
  move({ board, id, state, before = null }) {
    if (!STATES.includes(state)) return { why: 'There is no such column.' };
    return this.onTask(board, id, (t, b) => { if (before === id) return { why: 'It is already there.' }; b.tasks = b.tasks.filter(x => x !== t); const at = b.tasks.findIndex(x => x.id === before); b.tasks.splice(at < 0 ? b.tasks.length : at, 0, t); if (t.state !== state) { t.state = state; t.moved = Date.now(); } });
  }
  remove({ board, id }) { let was; const r = this.onTask(board, id, (t, b) => { was = takeOff(b, id); }); if (r.ok) this.takeBack(was); return r; }

  // ---------------------------------------------------------------- sending one to a session

  takeBack(t) { return t.sent?.state === 'waiting' && !!t.sent.note && this.office.takeBack(t.sent.floor, t.sent.note); }

  send({ board, id, floor }) {
    const s = this.sessions().find(x => x.id === floor); if (!s) return { why: 'That session isn’t open. Choose another.' }; let give;
    const now = this.get(board)?.tasks.find(t => t.id === id); if (now?.sent?.state === 'working') return { why: 'A session is already working on it.' }; if (now?.sent?.state === 'waiting' && (now.sent.floor === floor || !this.takeBack(now))) return { why: 'It is already on its way.' };
    const r = this.onTask(board, id, (t, b) => { if (t.state === 'done') return { why: 'It’s already done. Move it back first.' }; give = { title: t.title, from: 'board', text: labelled(t, b.ideas.find(i => i.id === t.idea), t.after.map(x => b.tasks.find(y => y.id === x)).filter(x => x && x.state !== 'done').map(x => x.title)) }; t.sent = { state: 'waiting', floor, project: s.project, note: null, t: Date.now() }; }); if (!r.ok) return r; // noted before it goes, so a crash can never send it twice
    const note = this.office.tell(floor, give.text, [], give), done = this.onTask(board, id, t => { t.sent = note ? { ...t.sent, note: note.id } : { ...t.sent, state: 'failed', why: 'The session couldn’t take it.' }; });
    if (note) this.follow(floor); return note ? done : { why: 'The session couldn’t take it.' };
  }
  recall({ board, id }) { const t = this.get(board)?.tasks.find(x => x.id === id); if (!t || t.sent?.state !== 'waiting') return { why: 'It isn’t waiting to be picked up.' }; if (!this.takeBack(t)) return { why: 'It’s too late: he has it already.' }; return this.onTask(board, id, x => { delete x.sent; }); }

  /** Works out where a task that was sent has got to. True if there is news. It is never marked as done: that is for you to say. */
  settle(t) {
    const w = t.sent, s = this.office.sessions.get(w.floor);
    if (w.state === 'waiting') {
      const note = s?.notes?.find(n => n.id === w.note);
      if (note?.status === 'heard') { Object.assign(w, { state: 'working', request: note.request || null }); if (t.state !== 'done') t.state = 'doing'; return true; }
      if (s && !s.ended && note) return false; this.office.takeBack(w.floor, w.note); /* even from a floor that has been hidden, or it would turn up later if that chat is opened again */ Object.assign(w, { state: 'failed', why: s && !s.ended ? 'The office lost track of it, so it may not have arrived. Check there before you send it again.' : 'That session closed before he read it.' }); return true;
    }
    const r = s?.requests?.find(x => x.id === w.request); if (r?.status === 'doing' && !s.ended) return false;
    Object.assign(w, { state: 'over', why: r?.status === 'done' ? '' : r?.why || 'The session closed.' }); if (t.state === 'doing') t.state = 'check'; return true;
  }
  follow(floor) {
    for (const b of [...this.boards.values()]) {
      const mine = t => t.sent && t.sent.floor === floor && (t.sent.state === 'working' || (t.sent.state === 'waiting' && t.sent.note)); if (!b.tasks.some(t => mine(t) && this.settle(structuredClone(t)))) continue;
      this.change(b.id, x => { for (const t of x.tasks) while (mine(t) && this.settle(t)); });
    }
  }

  // ---------------------------------------------------------------- having a note sorted

  halt(board, idea) { this.due.delete(`${board} ${idea}`); const r = this.running; if (r?.board === board && r.idea === idea) { r.stopped = true; r.child?.kill(); } }

  /** Sorts the notes that are waiting, one at a time, oldest first. */
  work() {
    if (this.running || this.closed) return; clearTimeout(this.timer); const now = Date.now(), due = (b, i) => this.due.get(`${b.id} ${i.id}`) || 0;
    const all = [...this.boards.values()].flatMap(b => b.ideas.filter(i => i.state === 'waiting' && i.tries < MOST_TRIES).map(i => ({ b, i, at: due(b, i) }))).sort((x, y) => x.at - y.at || x.i.t - y.i.t); if (!all.length) return;
    if (all[0].at > now) { this.timer = setTimeout(() => this.work(), all[0].at - now + 5); this.timer.unref(); return; }
    const { b, i } = all[0], run = this.running = { board: b.id, idea: i.id, child: null, stopped: false }; let failed = !this.onIdea(b.id, i.id, x => { x.state = 'sorting'; x.why = ''; }).ok;
    const wait = tries => this.due.set(`${b.id} ${i.id}`, Date.now() + this.again[Math.min(tries, this.again.length - 1)]);
    (failed ? Promise.resolve({ why: 'The board couldn’t be saved.' }) : this.ask(b, i, run)).catch(err => ({ why: trouble(err?.message) })).then(r => {
      if (run.stopped || failed) { if (failed) wait(i.tries); return; }
      const done = r.answer ? this.place(b.id, i.id, r) : this.onIdea(b.id, i.id, x => { x.state = 'waiting'; x.why = r.why; x.tries++; }); if (!r.answer || !done.ok) wait(i.tries);
      if (r.answer && !done.ok) this.onIdea(b.id, i.id, x => { x.state = 'waiting'; x.why = done.why; });
    }).finally(() => { this.running = null; this.work(); });
  }

  async ask(b, i, run) {
    const program = this.find(); if (!program) return { why: MISSING }; const now = this.get(b.id), fixed = i.from === 'consultant', all = [now, ...(fixed || i.tidy ? [] : this.list().filter(x => x.id !== b.id).map(x => ({ ...this.get(x.id), name: x.name })))].map(x => structuredClone(x)); // as they are now, to tell later whether anything has moved
    const { prompt, keys } = i.tidy ? { prompt: describeTidy(now, i.text, this.list().filter(x => x.id !== b.id && x.id !== NEW).map(x => x.name)) } : describe(i.text, all, fixed), system = i.tidy ? [TIDY, TIDY_SCHEMA] : [RULES, SCHEMA]; let r;
    for (const extra of [['--system-prompt-snapshot', 'off', '--no-session-persistence'], []]) { r = await this.run(program, system, extra, prompt, run); if (r.answer || run.stopped || !/unknown option/i.test(r.raw || '')) break; } // an older program
    return r.answer ? { ...r, all, keys, fixed } : { why: r.why || trouble(r.raw) };
  }

  /** Puts a checked answer on the boards it is about. The board it was written on comes last, so if this is cut short the note is still there and is sorted again. */
  place(home, idea, { answer, all, keys, fixed }) {
    const i = this.get(home)?.ideas.find(x => x.id === idea); if (!i) return { ok: true };
    if (i.tidy) return this.onIdea(home, idea, (x, b) => { const got = readTidy(answer, b, x.text), any = got.split.length || got.drops.length || got.finish.length || got.order; Object.assign(x, got, { state: any ? 'check' : 'sorted', why: '' }); });
    const { parts, leftover, question } = read(answer, i.text, all, keys, fixed);
    const moved = p => { const then = all.find(b => b.id === p.board), now = this.get(p.board); return id => { const a = then.tasks.find(t => t.id === id), b = now?.tasks.find(t => t.id === id); return !b || STAMPED.some(f => a[f] !== b[f] || a.v?.[f] !== b.v?.[f]); }; };
    if (!i.again && parts.some(p => [...p.updates, ...p.drops].some(u => moved(p)(u.id)))) return this.onIdea(home, idea, x => { x.state = 'waiting'; x.again = true; }); // something changed meanwhile, so he looks once more
    for (const p of parts) { const stale = moved(p), name = u => all.find(b => b.id === p.board).tasks.find(t => t.id === u.id).title; p.left = [...new Set([...p.updates, ...p.drops].filter(u => stale(u.id)).map(name))]; p.updates = p.updates.filter(u => !stale(u.id)); p.drops = p.drops.filter(u => !stale(u.id)); }
    const key = `${home} ${idea} ${i.goes || 0}`, result = (p, b) => ({ state: p.split.length || p.drops.length ? 'check' : 'sorted', split: p.split.length ? p.split : null, drops: p.drops.length ? p.drops : null, did: apply(b, p.updates), left: p.left, seen: false, why: '', again: false }), real = p => p.updates.length || p.drops.length || p.split.length || p.left.length;
    const put = (b, more) => b.ideas.push({ id: `i${++b.no}`, named: true, from: i.from, t: Date.now(), ...WAITING, ...more }), to = [];
    for (const p of parts.filter(x => x.board !== home)) {
      const r = this.change(p.board, b => { if (real(p) && !b.ideas.some(x => x.key === key)) put(b, { title: p.title || i.title, text: i.text, key, ...result(p, b) }); if (p.tidy && !b.ideas.some(x => x.tidy && x.state !== 'sorted')) put(b, { title: 'Tidying up', text: '', key: `${key} tidy`, tidy: true }); }); if (!r.ok) return r; to.push(p.board);
    }
    const mine = parts.find(x => x.board === home), names = this.list();
    return this.onIdea(home, idea, (x, b) => {
      if (mine && !x.named && mine.title) x.title = mine.title; const tidy = mine?.tidy && !b.ideas.some(y => y.tidy && y.state !== 'sorted');
      if (mine && real(mine)) { Object.assign(x, result(mine, b), { question: leftover ? '' : question }); if (leftover) put(b, { title: oneLine(leftover, 80), named: false, text: leftover, key: `${key} left`, state: 'unsorted', question: question || ASK }); if (tidy) put(b, { title: 'Tidying up', text: '', key: `${key} tidy`, tidy: true }); } else if (leftover || !(to.length || mine)) Object.assign(x, { ...(leftover && { text: leftover }), state: 'unsorted', why: '', question: question || ASK, again: false }, leftover && !x.named ? { title: oneLine(leftover, 80) } : null);
      else if (mine) { if (tidy) Object.assign(x, WAITING, { title: 'Tidying up', named: true, tidy: true }); else b.ideas = b.ideas.filter(y => y !== x); } else Object.assign(x, { state: 'moved', why: '', to: to.map(id => ({ board: id, name: names.find(n => n.id === id)?.name || '' })) });
      if (to.length && x.state !== 'moved') x.to = to.map(id => ({ board: id, name: names.find(n => n.id === id)?.name || '' }));
    });
  }

  run(program, [rules, schema], extra, text, run) {
    fs.mkdirSync(this.room, { recursive: true, mode: 0o700 }); const script = /\.[cm]?js$/i.test(program);
    const args = ['-p', '--tools', '', '--setting-sources', '', '--strict-mcp-config', '--disable-slash-commands', '--output-format', 'json', '--system-prompt', rules, '--json-schema', JSON.stringify(schema), ...extra];
    return new Promise(resolve => {
      const child = spawn(script ? process.execPath : program, script ? [program, ...args] : args, { cwd: this.room, env: { ...cleanEnv(process.env), CLAUDE_CODE_DISABLE_ATTACHMENTS: '1' }, windowsHide: true, shell: false, stdio: ['pipe', 'pipe', 'pipe'] }); run.child = child; let out = '', errors = '';
      const late = setTimeout(() => { child.kill(); resolve({ why: 'Claude took too long, so I stopped waiting.' }); }, this.quiet); late.unref();
      child.on('error', () => { clearTimeout(late); resolve({ why: MISSING }); }).on('close', () => {
        clearTimeout(late); run.child = null; let m = null; try { m = JSON.parse(out); if (Array.isArray(m)) m = m.findLast(x => x?.type === 'result'); } catch { /* said below */ }
        const good = m && !m.is_error && m.structured_output && typeof m.structured_output === 'object'; resolve(good ? { answer: m.structured_output } : { raw: [m?.is_error && m.result, ...[].concat(m?.errors || []), !m && errors].filter(x => typeof x === 'string').join(' ') });
      });
      child.stdout.setEncoding('utf8').on('data', d => { if (out.length < 4e6) out += d; }); child.stderr.setEncoding('utf8').on('data', d => { errors = (errors + d).slice(-4000); }); child.stdin.on('error', () => { /* it left early, and close says why */ }).end(text);
    });
  }

  /** The office is closing, so nothing may be left running. A note that was being sorted is sorted next time. */
  close() { this.closed = true; clearTimeout(this.timer); if (this.running) { this.running.stopped = true; this.running.child?.kill(); } }

  // ---------------------------------------------------------------- remembering across restarts

  file(id) { return path.join(this.saves, `${id}.json`); }
  save(b) { const full = this.file(b.id), part = `${full}.part`; try { fs.mkdirSync(this.saves, { recursive: true, mode: 0o700 }); fs.writeFileSync(part, JSON.stringify(b), { mode: 0o600 }); fs.renameSync(part, full); return true; } catch { return false; } }
  load() {
    let files = []; try { files = fs.readdirSync(this.saves).filter(f => /^[\w-]+\.json$/.test(f)); } catch { /* first run */ }
    for (const f of files) {
      const full = path.join(this.saves, f); let b = null; try { b = JSON.parse(fs.readFileSync(full, 'utf8')); } catch { /* seen to below */ }
      if (!b || `${b.id}.json` !== f || !Array.isArray(b.ideas) || !Array.isArray(b.tasks)) { try { fs.renameSync(full, `${full}.damaged-${randomUUID().slice(0, 8)}`); } catch { /* still there */ } continue; } // kept under another name, so a new board can't write over it
      for (const i of b.ideas) { if (i.state === 'sorting') i.state = 'waiting'; if (i.tries >= MOST_TRIES) i.tries = 0; }
      for (const t of b.tasks) if (t.sent?.state === 'waiting' && !t.sent.note) Object.assign(t.sent, { state: 'failed', why: 'The office closed while it was being sent, so it may not have arrived. Check there before you send it again.' }); else if (['waiting', 'working'].includes(t.sent?.state)) while (['waiting', 'working'].includes(t.sent.state)) { const was = t.state; if (!this.settle(t)) break; if (t.state !== was) (t.v ||= {}).state = ++b.rev; }
      this.boards.set(b.id, b);
    }
  }
}

const fresh = (id, t) => ({ id, idea: t.idea || null, title: t.title, kind: t.kind || 'feature', who: t.who || 'claude', done: t.done || '', files: t.files || [], after: t.after || [], blocked: t.blocked || '', state: t.state || 'ready', t: Date.now() });
const WAITING = { state: 'waiting', tries: 0, why: '', question: '', split: null, drops: null, again: false }, ASK = 'What would you like done here?';
/** Why a note can't be sorted afresh, or null. */
const settled = i => (i.did?.length ? { why: 'This note has already changed some tasks. Undo that first.' } : i.state === 'sorted' || i.state === 'moved' ? { why: 'This has already been dealt with.' } : null);
/** Takes a task off a board, and remembers its title so that tidying doesn't put it back. Gives the task. */
function takeOff(b, id) { const t = b.tasks.find(x => x.id === id); if (!t) return null; b.tasks = b.tasks.filter(x => x !== t); for (const x of b.tasks) x.after = x.after.filter(y => y !== id); b.gone = [...(b.gone || []), t.title].slice(-MOST_GONE); return t; }
