// Finding and starting the Claude program on this computer, for the Consultant (chat.mjs) and the drawing board (board.mjs).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { oneLine, outOfTokens } from './describe.mjs';

const WINDOWS = process.platform === 'win32';

const isFile = f => { try { return fs.statSync(f).isFile(); } catch { return false; } };
const newest = (a, b) => { const n = s => (/claude-code-([\d.]+)/.exec(s)?.[1] || '').split('.').map(Number), x = n(a), y = n(b); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (y[i] || 0) - (x[i] || 0); return 0; };

/** Where the Claude program is, or null. */
export function findClaude(env = process.env, home = os.homedir()) {
  if (env.CLAUDES_OFFICE_CLAUDE) return isFile(env.CLAUDES_OFFICE_CLAUDE) ? env.CLAUDES_OFFICE_CLAUDE : null; // for tests
  const exe = WINDOWS ? 'claude.exe' : 'claude', places = [env.CLAUDE_CODE_EXECPATH, path.join(home, '.local', 'bin', exe)];
  for (const dir of (env.PATH || env.Path || '').split(path.delimiter).map(d => d.replace(/^"|"$/g, ''))) if (path.isAbsolute(dir)) {
    places.push(path.join(dir, exe));
    if (WINDOWS && isFile(path.join(dir, 'claude.cmd'))) for (const f of ['bin/claude.exe', 'cli.js']) places.push(path.join(dir, 'node_modules/@anthropic-ai/claude-code', f)); // npm's claude.cmd needs a shell, so use what it points to
  }
  for (const editor of ['.vscode', '.vscode-insiders', '.cursor']) {
    const dir = path.join(home, editor, 'extensions'); let found = []; try { found = fs.readdirSync(dir).filter(d => d.startsWith('anthropic.claude-code-')).sort(newest); } catch { /* not installed */ }
    places.push(...found.map(d => path.join(dir, d, 'resources', 'native-binary', exe)));
  }
  return places.find(f => f && isFile(f)) || null;
}

/** The office may have been opened by a Claude Code session, whose settings must not leak into this chat. */
export const cleanEnv = env => Object.fromEntries(Object.entries(env).filter(([k]) => !/^CLAUDE/i.test(k) || /^CLAUDE_CONFIG_DIR$/i.test(k)));

/** What went wrong, in plain words. */
export function trouble(why) {
  const s = String(why || ''), limit = outOfTokens(s);
  if (limit || /credit balance|quota/i.test(s)) return `You're out of Claude usage for now.${limit?.until ? ` It comes back at ${limit.until}.` : ' Try again later.'}`;
  if (/not logged in|\/login|log ?in again|invalid api key|authenticat|unauthori[sz]ed|oauth|\b401\b/i.test(s)) return 'Claude is signed out on this computer. Run "claude" in a terminal, sign in, then try again.';
  if (/overloaded|\b(429|5\d\d)\b|rate.?limit/i.test(s)) return 'Claude is very busy just now. Try again in a minute.';
  if (/ENOTFOUND|ECONN|ETIMEDOUT|network|connection|fetch failed/i.test(s)) return "Claude couldn't be reached. Check your internet connection and try again.";
  return s.trim() ? `Claude couldn't answer: ${oneLine(s, 200)}` : "Claude stopped without answering. Try again.";
}
export const MISSING = "I can't find the Claude program on this computer. Install Claude Code, then try again.";
