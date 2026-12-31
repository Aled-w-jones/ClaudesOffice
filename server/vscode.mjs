// Opens a project in VS Code, and Claude Code in it. It is only ever asked to by a click on the office's own page.
// VS Code is started directly, with the folder as one plain argument, so nothing in a project's name can turn into a command.
// The questions VS Code asks, such as whether you trust the folder or let a link open Claude Code, are always left for you.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cleanEnv } from './claude.mjs';

const WINDOWS = process.platform === 'win32', MAC = process.platform === 'darwin';
const TAB = 'vscode://anthropic.claude-code/open'; // Claude Code's own link for this. It opens in the VS Code window that was used last: https://code.claude.com/docs/en/vs-code-settings
export const NO_CODE = 'I can’t find VS Code on this computer. Install it from code.visualstudio.com, then try again.';

const isFile = f => { try { return fs.statSync(f).isFile(); } catch { return false; } };

/** Where VS Code is, or null. On Windows this is the program itself, as its `code` command is a script that needs a shell. */
export function findCode(env = process.env, home = os.homedir()) {
  if (env.OFFICE_VSCODE) return isFile(env.OFFICE_VSCODE) ? env.OFFICE_VSCODE : null; // for tests
  const dirs = (env.PATH || env.Path || '').split(path.delimiter).map(d => d.replace(/^"|"$/g, '')).filter(d => path.isAbsolute(d));
  if (WINDOWS) return [...[env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs'), env.ProgramFiles, env['ProgramFiles(x86)']].filter(Boolean).map(d => path.join(d, 'Microsoft VS Code', 'Code.exe')), ...dirs.filter(d => isFile(path.join(d, 'code.cmd'))).map(d => path.join(d, '..', 'Code.exe'))].find(isFile) || null;
  const apps = MAC ? ['/Applications', path.join(home, 'Applications')].map(d => path.join(d, 'Visual Studio Code.app/Contents/Resources/app/bin/code')) : [];
  return [...apps, ...dirs.map(d => path.join(d, 'code')), '/usr/bin/code', '/snap/bin/code'].find(isFile) || null;
}

/** What VS Code is started with: none of the office's own settings, nor those of a VS Code window that the office may have been opened from. */
export const codeEnv = env => Object.fromEntries(Object.entries(cleanEnv(env)).filter(([k]) => !/^(VSCODE_|ELECTRON_|GIT_|OFFICE_)/i.test(k)));

export class Editor {
  constructor({ find = findCode, home = os.homedir(), settle = 4000, every = 700, patience = 180_000 } = {}) { Object.assign(this, { find, home, settle, every, patience, watching: new Map() }); }

  /** Is Claude Code's own extension there? Without it VS Code opens, but Claude isn't in it. */
  get hasClaude() { try { return fs.readdirSync(path.join(this.home, '.vscode', 'extensions')).some(d => d.startsWith('anthropic.claude-code-')); } catch { return false; } }

  /** Opens a folder in a window of its own, or brings that window forward. Then opens Claude there as soon as VS Code is ready, if `wanted()` still says so. */
  async open(root, wanted = () => false) {
    clearInterval(this.watching.get(root)); this.watching.delete(root); const before = this.marks(); await this.run('--new-window', root);
    const from = Date.now(), t = setInterval(() => {
      const stop = () => { clearInterval(t); if (this.watching.get(root) === t) this.watching.delete(root); }; if (!wanted() || Date.now() - from > this.patience) { stop(); return; }
      if ([...this.marks()].some(([f, at]) => before.get(f) !== at)) { stop(); this.start(root).catch(() => { /* the floor says what to do */ }); }
    }, this.every); t.unref(); this.watching.set(root, t);
  }
  /** Opens a Claude Code tab in a folder's window. The link goes to the window used last, so that window is brought forward first. */
  async start(root) { await this.run('--new-window', root); await this.run('--open-url', '--', TAB); }

  /** Claude Code's extension leaves a file here once it is running in a window, which is only after you have trusted the folder. Its name and time are all we look at, as there is a secret inside. That isn't documented, so if it ever changes you open Claude yourself. */
  marks() {
    const dir = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(this.home, '.claude'), 'ide'), all = new Map(); let names = []; try { names = fs.readdirSync(dir).filter(f => f.endsWith('.lock')); } catch { /* none yet */ }
    for (const f of names) try { all.set(f, fs.statSync(path.join(dir, f)).mtimeMs); } catch { /* it has just gone */ } return all;
  }

  run(...args) {
    const program = this.find(); if (!program) return Promise.reject(new Error(NO_CODE)); const script = /\.[cm]?js$/i.test(program); // only a pretend one is
    return new Promise((resolve, reject) => {
      const no = () => reject(new Error('VS Code didn’t start. Try again, or open the folder there yourself.')), child = spawn(script ? process.execPath : program, script ? [program, ...args] : args, { env: codeEnv(process.env), detached: true, stdio: 'ignore', windowsHide: script, shell: false });
      const late = setTimeout(() => { child.unref(); resolve(); }, this.settle); // still going: that's VS Code itself, which stays open
      child.on('error', () => { clearTimeout(late); no(); }).on('exit', code => { clearTimeout(late); if (code) no(); else resolve(); });
    });
  }

  close() { for (const t of this.watching.values()) clearInterval(t); this.watching.clear(); }
}
