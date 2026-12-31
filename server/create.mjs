// Turns an idea on the "New projects" board into a real project on this computer: a folder with a brief, a local git repo, its own board, and a Claude Code window.
// It only ever starts from a click on the office's own page, with a name and a place that you have agreed to. Nothing in a note, a file or a chat can start it.
// Each step is noted on the idea before the next one, so if one fails, what was made stays and the rest can be tried again.
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { idOf } from './board.mjs';
import { cleanEnv } from './claude.mjs';
import { oneLine } from './describe.mjs';
import { NEW } from './sorter.mjs';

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

const brief = i => `# ${i.title}\n\n${i.from === 'you' ? 'This is the note the project started from, as it was written.' : 'This is the overview the project started from. The Consultant in Claude’s Office wrote it after a chat with the user.'}\n\n---\n\n${i.text}\n`;
const guide = name => `# ${name}\n\nA new project. \`BRIEF.md\` says what it is for and what has been decided. Read it before you start.\n\n- Its tasks are on the drawing board in Claude's Office, and arrive one at a time. Do only the one you are given.\n- If the brief leaves something open, ask rather than guess.\n- The git repo is only on this computer. Don't put it anywhere else unless the user asks.\n- Once there is something to run, say here how to run it and test it. Keep this file short.\n`;

/** Runs git in a folder. Throws an error in plain words. */
export const startGit = root => new Promise((resolve, reject) => execFile('git', ['init', '--quiet'], { cwd: root, env: Object.fromEntries(Object.entries(cleanEnv(process.env)).filter(([k]) => !/^GIT_/i.test(k))), timeout: 20_000, windowsHide: true, shell: false }, (err, out, said) => {
  if (!err) resolve(); else reject(new Error(err.code === 'ENOENT' ? 'Git isn’t installed on this computer.' : oneLine(said || err.message, 200)));
}));

/** Opens a terminal in a folder with Claude Code running in it. The folder is only ever handed over as the place to start in, never as part of a command. */
export function openClaude(root, program) {
  const env = cleanEnv(process.env); for (const k of Object.keys(env)) if (/^(GIT_|ELECTRON_RUN_AS_NODE$|OFFICE_)/i.test(k)) delete env[k]; const script = /\.[cm]?js$/i.test(program); let run;
  if (WINDOWS) run = ['cmd.exe', ['/d', '/s', '/c', `"start "Claude Code" ${script ? '"%OFFICE_NODE%" ' : ''}"%OFFICE_CLAUDE%""`], { env: { ...env, OFFICE_CLAUDE: program, OFFICE_NODE: process.execPath }, windowsVerbatimArguments: true }]; // always the same words: the paths are filled in from the environment
  else if (process.platform === 'darwin') run = ['osascript', ['-e', 'on run a', '-e', 'tell application "Terminal" to do script "cd " & quoted form of (item 1 of a) & " && " & quoted form of (item 2 of a) & " " & quoted form of (item 3 of a)', '-e', 'end run', root, script ? process.execPath : '/usr/bin/env', program], { env }];
  else run = ['x-terminal-emulator', ['-e', ...(script ? [process.execPath] : []), program], { env, detached: true }];
  return new Promise((resolve, reject) => {
    const no = () => reject(new Error('A terminal couldn’t be opened.')), child = spawn(run[0], run[1], { cwd: root, stdio: 'ignore', windowsHide: true, shell: false, ...run[2] }), late = setTimeout(() => { child.unref(); resolve(); }, 5000); // still open: that's the terminal itself
    child.on('error', () => { clearTimeout(late); no(); }).on('exit', code => { clearTimeout(late); if (code) no(); else resolve(); });
  });
}

const STEPS = ['folder', 'files', 'board', 'git', 'open'], FAILED = { folder: 'The folder couldn’t be made', files: 'The brief couldn’t be written', board: 'The idea couldn’t be moved to its own board', git: 'Git couldn’t be set up', open: 'Claude Code couldn’t be opened' };

export class Maker {
  constructor(board, dir) { Object.assign(this, { board, keep: path.join(dir, 'new-projects.json'), git: startGit, open: openClaude, busy: new Set() }); }

  /** A name and a place to start from. You can change both. */
  suggest({ idea }) {
    const i = this.board.get(NEW).ideas.find(x => x.id === idea); if (!i) return { why: 'That idea isn’t here any more.' }; let place = ''; const there = p => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
    try { place = JSON.parse(fs.readFileSync(this.keep, 'utf8')).place; } catch { /* the first time */ } if (typeof place !== 'string' || !there(place)) { const s = this.board.sessions().sort((a, b) => b.seenAt - a.seenAt).map(x => path.dirname(x.root)).find(p => p !== path.dirname(os.homedir()) && there(p)); place = s || [path.join(os.homedir(), 'Documents'), os.homedir()].find(there) || ''; } // beside a project that's open
    return { ok: true, name: nameFrom(i.title), place, sep: path.sep };
  }

  /** You have agreed to a name and a place. */
  async create({ idea, name, place }) {
    const wrong = badName(name); if (wrong) return { why: wrong }; const at = checkPlace(place); if (at.why) return at; const root = path.join(at.place, name); if (root.length > LONGEST) return { why: 'That location and name are too long together. Choose a shorter one.' };
    const i = this.board.get(NEW).ideas.find(x => x.id === idea); if (!i) return { why: 'That idea isn’t here any more.' }; if (i.make) return { why: 'This one has already been started. Try the rest of it again instead.' }; if (['waiting', 'sorting'].includes(i.state) && !i.why) return { why: 'Claude is still sorting it. Wait a moment.' }; if (i.tidy || i.state === 'moved') return { why: 'That isn’t an idea for a project.' };
    if (fs.existsSync(root)) return { why: `There is already something called ${name} there. Choose another name or place.` };
    const r = this.board.onIdea(NEW, idea, x => { x.make = { name, root, did: [], failed: null }; }); if (!r.ok) return r;
    try { fs.mkdirSync(path.dirname(this.keep), { recursive: true, mode: 0o700 }); fs.writeFileSync(this.keep, JSON.stringify({ place: at.place }), { mode: 0o600 }); } catch { /* it just won't be suggested next time */ } return this.go(NEW, idea);
  }

  /** Does whatever is left, after something failed. */
  async again({ board, idea }) { const i = this.board.get(board)?.ideas.find(x => x.id === idea); return i?.make ? this.go(board, idea) : { why: 'There is nothing left to do.' }; }

  async go(board, idea) {
    const key = `${board} ${idea}`; if (this.busy.has(key)) return { why: 'It’s being made already.' }; this.busy.add(key);
    try {
      for (const step of STEPS) {
        const i = this.board.get(board)?.ideas.find(x => x.id === idea), { root, name, did } = i?.make || {}; if (!i?.make) return { why: 'That idea isn’t here any more.' }; if (did.includes(step)) continue; let to = null, why = '';
        try {
          if (step === 'folder') { try { fs.mkdirSync(root); } catch (err) { if (err.code !== 'EEXIST') throw err; this.board.onIdea(board, idea, x => { delete x.make; }); return { why: `There is already something called ${name} there. Choose another name or place.` }; } } // fails if there is anything there, so nothing is ever written over
          else if (step === 'files') this.write(root, { 'BRIEF.md': brief(i), 'CLAUDE.md': guide(name) });
          else if (step === 'board') { to = this.move(idea, root, name); if (to.why) throw new Error(to.why); }
          else if (step === 'git') await this.git(root);
          else { const program = this.board.find(); if (!program) throw new Error('The Claude program isn’t on this computer.'); await this.open(root, program); }
        } catch (err) { why = `${FAILED[step]}. ${said(err)}`; }
        if (to?.idea) { ({ board, idea } = to); }
        const done = this.board.onIdea(board, idea, x => { if (!x.make) return; if (why) x.make.failed = { step, why }; else { if (!x.make.did.includes(step)) x.make.did.push(step); if (x.make.failed?.step === step) x.make.failed = null; } }); if (!done.ok) return done;
        if (why && step !== 'git') break; // without git the rest still works
      }
      const i = this.board.get(board)?.ideas.find(x => x.id === idea); return { ok: true, board, idea, root: i?.make?.root, failed: i?.make?.failed?.why || '' };
    } finally { this.busy.delete(key); }
  }

  /** Writes new files only. One that fails half way is taken away again, so trying again starts it afresh. */
  write(root, files) {
    for (const [name, text] of Object.entries(files)) { const full = path.join(root, name); let f; try { f = fs.openSync(full, 'wx'); } catch (err) { if (err.code === 'EEXIST') continue; throw err; } try { fs.writeFileSync(f, text); fs.closeSync(f); } catch (err) { try { fs.closeSync(f); } catch { /* already */ } fs.rmSync(full, { force: true }); throw err; } }
  }

  /** Moves an idea and its tasks to the project's own board. They are saved there before anything is taken off the old one. */
  move(idea, root, name) {
    const from = this.board.get(NEW), i = from.ideas.find(x => x.id === idea), own = from.tasks.filter(t => t.idea === idea), id = idOf(root), key = `${NEW} ${idea} ${i.t}`; let now;
    if (!this.board.boards.has(id)) this.board.boards.set(id, { id, name, root, rev: 0, no: 0, ideas: [], tasks: [] });
    const r = this.board.change(id, b => {
      const had = b.ideas.find(x => x.key === key); if (had) { now = had.id; return; } now = `i${++b.no}`; const ids = new Map(own.map(t => [t.id, `t${++b.no}`])), { did, left, to, ...rest } = structuredClone(i);
      b.ideas.push({ ...rest, id: now, key, drops: null, split: rest.split?.map(t => ({ ...t, same: '' })) || null, ...(rest.state === 'check' && !rest.split && { state: 'sorted' }), make: { ...rest.make, did: [...rest.make.did, 'board'] } }); b.tasks.push(...own.map(({ v, ...t }) => ({ ...structuredClone(t), id: ids.get(t.id), idea: now, after: t.after.map(x => ids.get(x)).filter(Boolean) })));
    }); if (!r.ok) { if (!this.board.boards.get(id).rev) this.board.boards.delete(id); return r; }
    this.board.change(NEW, b => { const gone = new Set(b.tasks.filter(t => t.idea === idea).map(t => t.id)); b.ideas = b.ideas.filter(x => x.id !== idea); b.tasks = b.tasks.filter(t => !gone.has(t.id)); for (const t of b.tasks) t.after = t.after.filter(x => !gone.has(x)); }); return { board: id, idea: now };
  }
}

const said = err => ({ ENOSPC: 'The disk is full.', EACCES: 'Windows won’t let the office write there.', EPERM: 'Windows won’t let the office write there.', ENOENT: 'The folder isn’t there any more.' }[err?.code] || oneLine(err?.message, 200));
