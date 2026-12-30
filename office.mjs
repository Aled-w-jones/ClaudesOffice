#!/usr/bin/env node
// The front door: node office.mjs [open | hook-in | unhook | demo | tasks on|off | stop]
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ADDRESS, APP, ROOT, call, ensureUp } from './server/boot.mjs';

const [command = 'open', option] = process.argv.slice(2);
const PLUGIN = `${APP}@${APP}`;

function openBrowser(url) {
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true }).on('error', () => {}).unref();
}

async function up({ show = true } = {}) {
  const r = await ensureUp();
  if (!r.up) { console.error(`The office couldn't open: ${r.why}.`); process.exit(1); }
  console.log(`The office is open: ${ADDRESS}`);
  if (show) openBrowser(ADDRESS);
}

/** Runs the Claude Code this session is using, or else the one on PATH (which on Windows can be a .cmd, so it needs a shell). */
function claude(...args) {
  const read = r => ({ ok: r.status === 0, text: `${r.stdout || ''}${r.stderr || ''}`.trim() || r.error?.message || '' });
  const opts = { cwd: ROOT, encoding: 'utf8', windowsHide: true };
  const exe = process.env.CLAUDE_CODE_EXECPATH;
  if (exe && fs.existsSync(exe) && !/(^|[\\/])node(\.exe)?$|\.[cm]?js$/i.test(exe)) { const r = read(spawnSync(exe, args, opts)); if (r.ok || r.text) return r; }
  return read(spawnSync(['claude', ...args.map(a => (/[\s"]/.test(a) ? `"${a}"` : a))].join(' '), { ...opts, shell: true }));
}

function must(what, r, fine = /already/i) {
  if (r.ok || fine.test(r.text)) { console.log(`✓ ${what}`); return; }
  console.error(`✗ ${what}\n${r.text}`); process.exit(1);
}

const settingsFile = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'settings.json');
function setTasks(on) {
  let settings = {};
  if (fs.existsSync(settingsFile)) {
    const raw = fs.readFileSync(settingsFile, 'utf8');
    try { settings = JSON.parse(raw); } catch { console.error(`${settingsFile} isn't valid JSON, so I left it alone.`); process.exit(1); }
    fs.writeFileSync(`${settingsFile}.before-office`, raw);
  }
  settings.env = { ...settings.env };
  if (on) settings.env.CLAUDE_CODE_ENABLE_TODO_TOOLS = '1'; else delete settings.env.CLAUDE_CODE_ENABLE_TODO_TOOLS;
  if (!Object.keys(settings.env).length) delete settings.env;
  fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
  fs.writeFileSync(settingsFile, JSON.stringify(settings, null, 2) + '\n');
  console.log(on ? '✓ Claude will keep a task list in new sessions, which fills the To do column.' : '✓ Back to Claude Code\'s own default for the task list.');
}

switch (command) {
  case 'open': await up(); break;
  case 'hook-in':
    if (process.env.CLAUDE_CODE_REMOTE === 'true') {
      console.error(`This session runs in the cloud, so it can't reach an office on your computer.\nOpen a terminal in this folder on your own computer and run: node office.mjs hook-in`);
      process.exit(1);
    }
    {
      const found = claude('plugin', 'marketplace', 'add', ROOT);
      must('Found the office plugin', found.ok || /already/i.test(found.text) ? found : claude('plugin', 'marketplace', 'add', './'));
    }
    must('Hooked in: every session on this computer now shows up in the office', claude('plugin', 'install', PLUGIN, '--scope', 'user'));
    await up();
    break;
  case 'unhook':
    must('Unhooked', claude('plugin', 'uninstall', PLUGIN), /not (installed|found)/i);
    must('Forgot the plugin', claude('plugin', 'marketplace', 'remove', APP), /not (found|configured)|no marketplace/i);
    break;
  case 'demo': await up(); await call('POST', '/api/demo'); console.log('A pretend session is now working on its own floor. Stop it with: node office.mjs stop'); break;
  case 'tasks':
    if (!['on', 'off'].includes(option)) { console.error('Use: node office.mjs tasks on   (or off)'); process.exit(1); }
    setTasks(option === 'on'); break;
  case 'stop': {
    const was = (await call('POST', '/api/stop'))?.ours; for (let i = 0; was && i < 40 && await call('GET', '/api/health'); i++) await new Promise(r => setTimeout(r, 50)); // it takes a moment to leave
    console.log(was ? 'The office is closed. It opens again with your next session.' : 'The office was already closed.'); break;
  }
  default:
    console.log(`Use: node office.mjs <command>

  open          open the office in your browser (the default)
  hook-in       connect every Claude Code session on this computer
  unhook        disconnect them again
  demo          watch a pretend session at work
  tasks on|off  have Claude keep a task list, which fills the To do column
  stop          close the office`);
    if (!['help', '--help', '-h'].includes(command)) process.exit(1);
}
