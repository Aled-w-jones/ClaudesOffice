// Turns an idea on the master board into a real project on this computer: a folder with a brief, a local git repo, its own board, and a floor in the office, opened in VS Code. The idea stays on the master board, with a link to its project.
// It only ever starts from a click on the office's own page, with a name and a place that you have agreed to. Nothing in a note, a file or a chat can start it.
// Each step is noted on the idea before the next one, so if one fails, what was made stays and the rest can be tried again.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { mark, recycle } from './bin.mjs';
import { ROOT } from './boot.mjs';
import { cleanEnv } from './claude.mjs';
import { oneLine } from './describe.mjs';
import { NEW } from './sorter.mjs';
import { Editor } from './vscode.mjs';

const WINDOWS = process.platform === 'win32', LONGEST = 200; // characters in the whole path, which leaves room for what goes in the folder
const DEVICES = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(\..*)?$/i;

/** Why a folder can't have this name, in plain words, or ''. The same everywhere, so a project can move between computers. */
export function badName(name) {
  if (typeof name !== 'string' || !name.trim()) return 'Give the project a name.'; if (name.length > 80) return 'That name is too long. Keep it under 80 characters.';
  const odd = /[<>:"/\\|?*]/.exec(name); if (odd) return `A folder’s name can’t have ${odd[0]} in it.`; if (/[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/.test(name)) return 'That name has a hidden character in it. Type it again.';
  if (/^\s|\s$/.test(name)) return 'A folder’s name can’t start or end with a space.'; if (/^[.-]/.test(name)) return `A project’s name can’t start with a ${name[0] === '.' ? 'full stop' : 'dash'}.`; if (name.endsWith('.')) return 'A folder’s name can’t end with a full stop.';
  if (DEVICES.test(name)) return `Windows keeps the name ${name} for itself. Choose another.`; return '';
}

/** A name for the folder, made from an idea's title. */
export function nameFrom(title) { const s = oneLine(String(title || '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' '), 200).replace(/^[\s.-]+/, '').slice(0, 50).replace(/\s+\S*$/, m => (String(title).length > 50 ? '' : m)).replace(/[\s.…]+$/, ''); return badName(s) ? 'New project' : s; }

/** Checks where it is to go. Gives { place }, as the computer itself spells it, or { why }. */
export function checkPlace(place) {
  if (typeof place !== 'string' || !(place = place.trim())) return { why: 'Say which folder to put it in.' }; if (/[\u0000-\u001f]/.test(place) || !path.isAbsolute(place) || (WINDOWS && !/^[a-z]:[\\/]/i.test(place))) return { why: `Give the whole location, such as ${path.join(os.homedir(), 'Documents')}.` };
  let real; try { real = fs.realpathSync.native(place); if (!fs.statSync(real).isDirectory()) return { why: 'That location is a file, not a folder.' }; } catch { return { why: 'There is no folder at that location. Check it, or make it first.' }; }
  if (WINDOWS && !/^[a-z]:\\/i.test(real)) return { why: 'That location is on another computer. Choose one on this computer.' }; return { place: real };
}

const brief = i => `# ${i.title}\n\n${i.from === 'you' ? `This is ${i.note ? 'the part of a longer note that' : 'the note'} the project started from, as it was written.` : 'This is the overview the project started from. The Consultant in Claude’s Office wrote it after a chat with the user.'}\n\n---\n\n${i.text}\n`;
const guide = name => `# ${name}\n\nA new project. \`BRIEF.md\` says what it is for and what has been decided. Read it before you start.\n\n- Its tasks are on the drawing board in Claude's Office, and arrive one at a time. Do only the one you are given.\n- If the brief leaves something open, ask rather than guess.\n- The git repo is only on this computer. Don't put it anywhere else unless the user asks.\n- Once there is something to run, say here how to run it and test it. Keep this file short.\n`;

/** Runs git in a folder. Throws an error in plain words. */
export const startGit = root => new Promise((resolve, reject) => execFile('git', ['init', '--quiet'], { cwd: root, env: Object.fromEntries(Object.entries(cleanEnv(process.env)).filter(([k]) => !/^GIT_/i.test(k))), timeout: 20_000, windowsHide: true, shell: false }, (err, out, said) => {
  if (!err) resolve(); else reject(new Error(err.code === 'ENOENT' ? 'Git isn’t installed on this computer.' : oneLine(said || err.message, 200)));
}));

const STEPS = ['folder', 'files', 'board', 'git', 'open'], FAILED = { folder: 'The folder couldn’t be made', files: 'The brief couldn’t be written', board: 'The tasks couldn’t be moved to the project’s own board', git: 'Git couldn’t be set up', open: 'The project couldn’t be opened in VS Code' };
const NO_CLAUDE = 'Claude Code’s extension isn’t in VS Code yet. Open Extensions there, search for Claude Code and install it. Then open Claude and send him a message: that’s when he connects here.';
const STARTED = 'This is a project now. Its tasks are on its own board.';

export class Maker {
  constructor(board, dir) { Object.assign(this, { board, keep: path.join(dir, 'new-projects.json'), made: path.join(dir, 'made-folders.json'), dir, bin: recycle, git: startGit, editor: new Editor(), busy: new Set() }); }

  // ---------------------------------------------------------------- deleting a project

  /** Notes which folder was just made. Only a folder that is still that very one can go to the Recycle Bin later. */
  own() { try { const all = JSON.parse(fs.readFileSync(this.made, 'utf8')); return Array.isArray(all) ? all : []; } catch { return []; } }
  note(root) { const id = mark(root); if (id) try { fs.writeFileSync(this.made, JSON.stringify([...this.own().filter(x => x.id !== id), { root, id }].slice(-500)), { mode: 0o600 }); } catch { /* then it's never offered for deleting */ } }

  /** Why a folder must be left alone, or ''. It has to be one the office made, still in its place, with nothing else you have inside it. */
  hands(root) {
    const id = mark(root), no = 'The office can’t be sure that it made this folder, so it leaves it alone. You can delete it yourself.'; if (!id || !this.own().some(x => x.id === id && same(x.root, root))) return no; let real; try { real = fs.realpathSync.native(root); } catch { return no; } if (!same(real, root)) return no;
    const { office, boards } = this.board, others = [...[...office.sessions.values(), ...office.hidden.values(), ...office.waiting.values()].filter(s => !s.demo).map(s => s.root), ...[...boards.values()].flatMap(b => [b.root, ...b.ideas.map(i => i.started?.root || i.make?.root)])].filter(p => p && !same(p, root));
    return path.parse(real).root === real || [os.homedir(), ROOT, this.dir].some(p => within(p, real)) || others.some(p => within(p, real)) ? 'Something else you have is inside this folder, so the office leaves it alone.' : '';
  }

  /** The project an idea became, and everything that belongs to it. */
  project(idea) {
    const { office } = this.board, i = this.board.get(NEW).ideas.find(x => x.id === idea); if (!i?.started) return null; const { root, name, board } = i.started, w = office.expected(root), here = b => b.id !== NEW && b.id.slice(0, 16) === board.slice(0, 16);
    return { i, root, name, w, boards: [...this.board.boards.values()].filter(here), ideas: this.board.get(NEW).ideas.filter(x => x.started && x.started.board.slice(0, 16) === board.slice(0, 16)), open: [...office.sessions.values()].some(s => !s.ended && !s.demo && within(s.root, root)) };
  }

  /** What would go if you deleted a project. Nothing is touched. */
  scrapping({ idea }) {
    const p = this.project(idea); if (!p) return { why: 'That project isn’t on the master board any more.' }; const tasks = p.boards.flatMap(b => b.tasks), there = fs.existsSync(p.root), why = there ? this.hands(p.root) : '';
    return { ok: true, name: p.name, path: p.root, there, mine: there && !why, leave: why, boards: p.boards.length, tasks: tasks.filter(t => t.state !== 'done').length, floor: !!p.w, open: p.open };
  }

  /** Deletes a project that you have agreed to delete: its folder first, if you said so, because that is the part that can fail. Its overview goes last, so until everything else has gone you can always try again. With `again` the overview stays, as a fresh idea. */
  async scrap({ idea, folder, again }) {
    const p = this.project(idea); if (!p) return { why: 'That project isn’t on the master board any more.' }; if (p.open) return { why: OPEN }; const { root, name } = p, key = `code ${root}`; if (this.busy.has(key) || p.boards.some(b => b.ideas.some(i => this.busy.has(`${b.id} ${i.id}`)))) return { why: 'It’s being opened, made or deleted already. Wait a moment.' }; this.busy.add(key); const gone = [];
    const stop = why => ({ why: `${why}${gone.length ? ` Already gone: ${gone.join(', ')}. The rest is still here, so you can press Delete again.` : ' Nothing was deleted.'}` });
    try {
      if (folder === true && fs.existsSync(root)) { const no = this.hands(root); if (no) return stop(no); try { await this.bin(root); } catch (err) { return stop(said(err)); } if (fs.existsSync(root)) return stop('The folder is still there.'); gone.push('its folder, which is in the Recycle Bin'); }
      const now = this.project(idea); if (!now) return { why: 'That project isn’t on the master board any more.' }; if (now.open) return stop(OPEN); const old = now.boards.flatMap(b => (b.id === now.i.started.board ? b.tasks.filter(t => t.idea === now.i.started.idea) : [])).map(t => structuredClone(t)).sort((a, b) => a.id.slice(1) - b.id.slice(1)); // someone may have opened it meanwhile
      if (again === true && !this.board.onIdea(NEW, idea, x => { x.spare = old.length ? old : x.spare || []; }).ok) return stop('The board couldn’t be saved.'); // its tasks are safe on the master before its boards go
      for (const b of now.boards) { const r = this.board.discard({ board: b.id, sure: true }); if (r.why) return stop(r.why); } if (now.boards.length) gone.push('its boards');
      if (now.w && this.board.office.dismiss(now.w.id)) gone.push('its floor');
      const r = this.board.change(NEW, b => {
        const x = b.ideas.find(y => y.id === idea); if (!x) return; b.ideas = b.ideas.filter(y => y === x || !now.ideas.some(z => z.id === y.id)); if (again !== true) { b.ideas = b.ideas.filter(y => y !== x); return; }
        const own = x.spare || [], ids = new Map(own.map(t => [t.id, `t${++b.no}`])); for (const k of ['started', 'spare', 'did', 'left', 'to']) delete x[k]; Object.assign(x, { t: Date.now(), seen: true, tries: 0, why: '', question: '', split: null, drops: null, state: own.length ? 'sorted' : 'waiting' }); // with no tasks left it is sorted again, like any new idea
        b.tasks.push(...own.map(({ v, sent, moved, ...t }) => ({ ...t, id: ids.get(t.id), idea: x.id, state: t.state === 'ideas' ? 'ideas' : 'ready', after: t.after.map(y => ids.get(y)).filter(Boolean) })));
      }); if (!r.ok) return stop(r.why); this.board.work(); return { ok: true, board: NEW, name, idea, kept: fs.existsSync(root), again: again === true };
    } finally { this.busy.delete(key); }
  }

  // ---------------------------------------------------------------- opening a project in VS Code

  /** Opens a project you clicked on, or with `start`, Claude in the window it has. The page says which by a board or by a waiting floor, and never by its folder. */
  async code({ board, floor, start }) {
    const { office } = this.board, w = typeof floor === 'string' && office.waiting.get(floor), b = !w && board !== NEW && this.board.get(board); if (!w && !b) return { why: 'That project isn’t here any more.' };
    const root = (w || b).root, key = `code ${root}`; if (this.busy.has(key)) return { why: 'It’s being opened already.' }; this.busy.add(key);
    try {
      try { if (!root || !fs.statSync(root).isDirectory()) throw new Error(); } catch { return { why: 'The project’s folder isn’t there any more. It may have been moved or deleted.' }; }
      await this.show(root, w ? w.project : b.name, start === true); const home = this.board.kin(this.board.home(root)); // so a project that was made while VS Code was missing doesn't go on asking
      for (const x of home) for (const i of x.ideas) if (i.make?.failed?.step === 'open') this.board.onIdea(x.id, i.id, y => { y.make.did.push('open'); y.make.failed = null; }); return { ok: true, ...(b && { board }) };
    } catch (err) { return { why: said(err) }; } finally { this.busy.delete(key); }
  }

  /** Puts the floor up first, so it is there whatever happens next. A window that opens isn't Claude connecting: only a session does that. */
  async show(root, name, start = false) {
    const { office } = this.board, w = this.expect(root, name), still = () => !!w && office.waiting.get(w.id) === w, note = (step, why = '') => { if (still()) office.expect({ root, name, project: w.wait.project, step, why }); };
    try { if (start) await this.editor.start(root); else await this.editor.open(root, still); note('open', this.editor.hasClaude ? '' : NO_CLAUDE); } catch (err) { note('failed', said(err)); throw err; }
  }
  expect(root, name) { return this.board.office.expect({ root, name, project: this.board.home(root).slice(0, 16) }); }
  /** Takes a waiting floor off the list. Its project and boards stay. */
  hide({ floor }) { return this.board.office.dismiss(floor) ? { ok: true } : { why: 'That floor isn’t waiting any more.' }; }

  /** A name and a place to start from. You can change both. */
  suggest({ idea }) {
    const i = this.board.get(NEW).ideas.find(x => x.id === idea); if (!i) return { why: 'That idea isn’t here any more.' }; if (i.started) return { why: STARTED }; let place = ''; const there = p => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
    try { place = JSON.parse(fs.readFileSync(this.keep, 'utf8')).place; } catch { /* the first time */ } if (typeof place !== 'string' || !there(place)) { const s = this.board.sessions().sort((a, b) => b.seenAt - a.seenAt).map(x => path.dirname(x.root)).find(p => p !== path.dirname(os.homedir()) && there(p)); place = s || [path.join(os.homedir(), 'Documents'), os.homedir()].find(there) || ''; } // beside a project that's open
    return { ok: true, name: nameFrom(i.title), place, sep: path.sep };
  }

  /** You have agreed to a name and a place. */
  async create({ idea, name, place }) {
    const wrong = badName(name); if (wrong) return { why: wrong }; const at = checkPlace(place); if (at.why) return at; const root = path.join(at.place, name); if (root.length > LONGEST) return { why: 'That location and name are too long together. Choose a shorter one.' };
    const i = this.board.get(NEW).ideas.find(x => x.id === idea); if (!i) return { why: 'That idea isn’t here any more.' }; if (i.started) return { why: STARTED }; if (i.make) return { why: 'This one has already been started. Try the rest of it again instead.' }; if (['waiting', 'sorting'].includes(i.state) && !i.why) return { why: 'Claude is still sorting it. Wait a moment.' }; if (i.tidy || i.state === 'moved') return { why: 'That isn’t an idea for a project.' };
    if (fs.existsSync(root)) return { why: `There is already something called ${name} there. Choose another name or place.` };
    const r = this.board.onIdea(NEW, idea, x => { x.make = { name, root, did: [], failed: null }; }); if (!r.ok) return r;
    try { fs.mkdirSync(path.dirname(this.keep), { recursive: true, mode: 0o700 }); fs.writeFileSync(this.keep, JSON.stringify({ place: at.place }), { mode: 0o600 }); } catch { /* it just won't be suggested next time */ } return this.go(NEW, idea);
  }

  /** Does whatever is left, after something failed or the office was closed half way. */
  async again({ board, idea }) {
    const i = this.board.get(board)?.ideas.find(x => x.id === idea); if (!i?.make) return { why: i?.started ? STARTED : 'There is nothing left to do.' };
    const old = board !== NEW && this.board.get(NEW).ideas.find(x => x.make && keyOf(x) === i.key); if (old) this.move(old.id, i.make.root, i.make.name); /* it got here, but the master board wasn't told */ return this.go(board, idea);
  }

  async go(board, idea) {
    const key = `${board} ${idea}`; if (this.busy.has(key)) return { why: 'It’s being made already.' }; const mine = [key]; this.busy.add(key);
    try {
      for (const step of STEPS) {
        const i = this.board.get(board)?.ideas.find(x => x.id === idea), { root, name, did } = i?.make || {}; if (!i?.make) return { why: 'That idea isn’t here any more.' }; if (did.includes(step)) continue; let to = null, why = '';
        try {
          if (step === 'folder') { try { fs.mkdirSync(root); this.note(root); } catch (err) { if (err.code !== 'EEXIST') throw err; this.board.onIdea(board, idea, x => { delete x.make; }); return { why: `There is already something called ${name} there. Choose another name or place.` }; } } // fails if there is anything there, so nothing is ever written over
          else if (step === 'files') this.write(root, { 'BRIEF.md': brief(i), 'CLAUDE.md': guide(name) });
          else if (step === 'board') { to = this.move(idea, root, name); if (to.why) throw new Error(to.why); }
          else if (step === 'git') { this.expect(root, name); await this.git(root); } // its floor is there from now on
          else await this.show(root, name);
        } catch (err) { why = `${FAILED[step]}. ${said(err)}`; }
        if (to?.idea) { ({ board, idea } = to); const k = `${board} ${idea}`; if (this.busy.has(k)) return { why: 'It’s being made already.' }; mine.push(k); this.busy.add(k); if (to.over) return { ok: true, board, idea, root, failed: '' }; }
        const done = this.board.onIdea(board, idea, x => { if (!x.make) return; if (why) x.make.failed = { step, why }; else { if (!x.make.did.includes(step)) x.make.did.push(step); if (x.make.failed?.step === step) x.make.failed = null; } }); if (!done.ok) return done;
        if (why && step !== 'git') break; // without git the rest still works
      }
      const i = this.board.get(board)?.ideas.find(x => x.id === idea); return { ok: true, board, idea, root: i?.make?.root, failed: i?.make?.failed?.why || '' };
    } finally { for (const k of mine) this.busy.delete(k); }
  }

  /** Writes new files only. One that fails half way is taken away again, so trying again starts it afresh. */
  write(root, files) {
    for (const [name, text] of Object.entries(files)) { const full = path.join(root, name); let f; try { f = fs.openSync(full, 'wx'); } catch (err) { if (err.code === 'EEXIST') continue; throw err; } try { fs.writeFileSync(f, text); fs.closeSync(f); } catch (err) { try { fs.closeSync(f); } catch { /* already */ } fs.rmSync(full, { force: true }); throw err; } }
  }

  /** Puts a copy of an idea, with its tasks, on the project's own board. Only once that is saved are the tasks taken off the master board, where the idea stays with a link. Cut short in between, doing it again finishes it. */
  move(idea, root, name) {
    const from = this.board.get(NEW), i = from.ideas.find(x => x.id === idea), own = from.tasks.filter(t => t.idea === idea), key = keyOf(i), { boards } = this.board; let now, over = false;
    const id = [...boards.values()].find(b => b.id !== NEW && b.ideas.some(x => x.key === key))?.id || this.board.home(root); if (!boards.has(id)) boards.set(id, { id, name, root, title: '', made: Date.now(), rev: 0, no: 0, ideas: [], tasks: [] });
    const r = this.board.change(id, b => {
      let had = b.ideas.find(x => x.key === key); const late = had ? own.filter(t => (had.took ? !had.took.includes(t.id) : !b.tasks.some(x => x.idea === had.id && x.title === t.title))) : own; // any you added after it was cut short
      if (!had) { const { did, left, to, ...rest } = structuredClone(i); b.ideas.push(had = { ...rest, id: `i${++b.no}`, key, drops: null, split: rest.split?.map(t => ({ ...t, same: '' })) || null, ...(rest.state === 'sorting' && { state: 'waiting' }), ...(rest.state === 'check' && !rest.split && { state: 'sorted' }), make: { ...rest.make, did: [...rest.make.did, 'board'], failed: null } }); } else if (late.length && i.state === 'sorted') Object.assign(had, { state: 'sorted', split: null, drops: null });
      now = had.id; over = !had.make; had.took = own.map(t => t.id); const ids = new Map(late.map(t => [t.id, `t${++b.no}`])); b.tasks.push(...late.map(({ v, ...t }) => ({ ...structuredClone(t), id: ids.get(t.id), idea: now, after: t.after.map(x => ids.get(x)).filter(Boolean) })));
    }); if (!r.ok) { if (!boards.get(id).rev) boards.delete(id); return r; }
    const done = this.board.onIdea(NEW, idea, (x, b) => {
      const gone = new Set(own.map(t => t.id)); b.tasks = b.tasks.filter(t => !gone.has(t.id)); for (const t of b.tasks) t.after = t.after.filter(y => !gone.has(y));
      for (const k of ['make', 'did', 'left', 'to']) delete x[k]; Object.assign(x, { state: 'sorted', seen: true, split: null, drops: null, why: '', question: '', again: false, started: { board: id, idea: now, name, root, t: Date.now() } });
    }); if (!done.ok) return done; this.board.halt(NEW, idea); this.board.work(); return { board: id, idea: now, over }; // one still to be sorted is sorted there instead
  }
}

const fold = p => { const full = path.resolve(p); return WINDOWS ? full.toLowerCase() : full; }, same = (a, b) => fold(a) === fold(b);
/** Is `p` this folder, or somewhere in it? */
const within = (p, folder) => { const r = path.relative(fold(folder), fold(p)); return !r || (r !== '..' && !r.startsWith(`..${path.sep}`) && !path.isAbsolute(r)); };
const OPEN = 'Claude is still open in this project. Close that chat first, then try again.';

/** How a project's copy of an idea is known again. The board looks for it too, for projects made before ideas stayed on the master board. */
const keyOf = i => `${NEW} ${i.id} ${i.t}`;
const said = err => ({ ENOSPC: 'The disk is full.', EACCES: 'Windows won’t let the office write there.', EPERM: 'Windows won’t let the office write there.', ENOENT: 'The folder isn’t there any more.' }[err?.code] || oneLine(err?.message, 200));
