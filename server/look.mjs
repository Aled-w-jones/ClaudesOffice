// The Consultant's reading glasses: lets him list, search and read files in the projects open in the office, and read the drawing boards, and nothing else. There is no way to write or run anything in here.
// The Claude program starts this and talks to it over stdin and stdout (MCP). Every check is made here, so it doesn't matter what he, or something written in a file, asks for.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const LIMITS = { file: 1024 * 1024, lines: 400, chars: 40_000, wide: 400, listed: 400, hits: 60, searched: 6000, time: 8000, goes: 80 };
const SKIP = new Set(['node_modules', '.venv', 'venv', '__pycache__', 'dist', 'build', 'out', 'target', 'coverage', '.next', '.cache']); // too much, and nobody wrote it by hand

// ---------------------------------------------------------------- what is private

const PRIVATE_FOLDER = /^(\.git|\.ssh|\.aws|\.azure|\.gnupg|\.kube|\.docker|\.gcloud|\.password-store|secrets?|credentials?|private[-_]?keys?)$/i;
const PRIVATE_FILE = /^(\.env.*|.*\.env|\.envrc|\.npmrc|\.yarnrc(\.yml)?|\.netrc|_netrc|\.pypirc|\.git-credentials|\.gitconfig|\.htpasswd|\.pgpass|\.my\.cnf|\.dev\.vars|id_(rsa|dsa|ecdsa|ed25519).*|.*\.(pem|key|p8|p12|pfx|jks|keystore|kdbx?|ppk|asc|gpg|ovpn|tfstate|tfvars|mobileprovision|sqlite3?|db)|.*\.tfstate\.backup|client_secret.*|service[-_]?account.*|google-services\.json|wallet\.dat|cookies?(\.\w+)?|local\.settings\.json|.*_history)$/i;
const NAMED_PRIVATE = /(^|[-_. ])(secrets?|passwords?|passwd|credentials?|tokens?|api[-_]?keys?|private[-_]?keys?)([-_. ]|$)/i;
const CODE = /\.(m?[jt]sx?|cjs|vue|svelte|py|rb|php|go|rs|java|kt|cs|c|h|cpp|hpp|swift|css|scss|html|md)$/i; // passwords.js may well be code about passwords: it can be read, with anything that looks like one hidden

/** Whether any part of a path is somewhere he may not look. */
export const isPrivate = rel => { const parts = rel.split(/[\\/]+/).filter(Boolean), last = parts.at(-1) || ''; return parts.some(p => PRIVATE_FOLDER.test(p)) || PRIVATE_FILE.test(last) || (NAMED_PRIVATE.test(last) && !CODE.test(last)); };

const KEY = '(?:pass(?:word|wd|phrase)?|pwd|secret|token|api[-_]?key|access[-_]?key|private[-_]?key|account[-_]?key|client[-_]?secret|credentials?|auth(?:orization)?|connection[-_]?string)';
const HIDE = [
  [/\b(?:sk|pk|rk|ghp|gho|ghu|ghs|ghr|github_pat|xox[abeoprs]|glpat|npm|hf|whsec|shpat)[-_][-_A-Za-z0-9]{12,}/g, '[hidden]'], [/\b(?:AKIA|ASIA)[A-Z0-9]{12,}/g, '[hidden]'], [/\bAIza[-_A-Za-z0-9]{20,}/g, '[hidden]'],
  [/\beyJ[-_A-Za-z0-9]{8,}\.[-_A-Za-z0-9]{8,}(?:\.[-_A-Za-z0-9]*)?/g, '[hidden]'], [/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{12,}/gi, '$1 [hidden]'], [/(\b[a-z][a-z0-9+.-]{1,20}:\/\/[^\s:/@"']{0,100}:)[^\s@/"']{1,200}@/gi, '$1[hidden]@'],
  [new RegExp(`([\\w-]{0,40}${KEY}[\\w-]{0,40}["'\`]?\\s{0,20}(?:[:=]|=>|:=)\\s{0,20})(["'\`])(?!\\2)[^\\n]{3,}?\\2`, 'gi'), '$1$2[hidden]$2'],
];
const PLAIN = new RegExp(`^([ \\t]*(?:export[ \\t]+|set[ \\t]+|-[ \\t]+)?["']?[\\w.-]{0,40}${KEY}[\\w.-]{0,40}["']?[ \\t]*[:=][ \\t]*)(?!["'\`]|\\[hidden)[^\\s#][^\\n]{2,}$`, 'gim'); // settings files don't put quotes round things

/** Takes anything that looks like a password or a key out of some writing. The lines stay where they were. */
export function hide(text, code = false) {
  let s = text.replace(/-----BEGIN [A-Z0-9 ]*PRIVATE KEY[A-Z0-9 ]*-----[\s\S]*?(?:-----END [A-Z0-9 ]*-----|$)/g, all => `[hidden]${'\n'.repeat(all.split('\n').length - 1)}`);
  for (const [find, put] of HIDE) s = s.replace(find, put); return code ? s : s.replace(PLAIN, '$1[hidden]');
}

// ---------------------------------------------------------------- the projects he may look in

const same = (a, b) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b), inside = (dir, full) => { const r = path.relative(dir, full); return r === '' || (!path.isAbsolute(r) && r !== '..' && !r.startsWith(`..${path.sep}`)); };

/** A folder is only a project if it isn't far too much: a whole drive, your home folder, or anything your home folder is in. Private folders are never one either. */
export function mayOpen(root, home = os.homedir()) {
  try { if (!path.isAbsolute(root)) return false; const real = fs.realpathSync.native(root), at = fs.realpathSync.native(home); return fs.statSync(real).isDirectory() && !same(path.parse(real).root, real) && !inside(real, at) && !real.split(path.sep).some(p => PRIVATE_FOLDER.test(p)); } catch { return false; }
}

class No extends Error {}
const became = i => `started as the project ${String(i.started.name ?? '').replace(/\s+/g, ' ').trim() || i.title}`;
const COLUMNS = { ideas: 'Ideas (not ready to start)', ready: 'Ready', doing: 'In progress', check: 'To check (the user has to confirm it)', done: 'Done' };
/** The one board with this full name. Capitals don't matter, and " counts as ', because he can't write one in the block he ends with. Two that fit, or only a project's name when it has several boards, is no answer: then `among` has the ones it could be. */
export function called(boards, asked) {
  const plain = s => String(s ?? '').replaceAll('"', "'").trim(), low = s => plain(s).toLowerCase(), want = plain(asked); let hits = want ? boards.filter(b => plain(b.name) === want) : [];
  if (want && hits.length !== 1) hits = boards.filter(b => low(b.name) === low(want) || low(b.project) === low(want)); const at = hits.length === 1 && low(hits[0].name) === low(want) ? hits[0] : null; return { at, among: at ? [] : hits };
}
/** A drawing board as text, or the whole of one note on it. An idea that became a project says which, but never where its folder is. */
export function boardText(b, idea = '') {
  if (idea) { const i = b.ideas.find(x => x.id === idea); return i ? `${i.title}${i.started ? `\n(${became(i)}. Its tasks are on that project’s own board.)` : ''}\n\n${i.text}${i.note && i.note !== i.text ? `\n\nThe whole note it was cut from:\n\n${i.note}` : ''}` : null; }
  const master = b.id === 'new', out = [], says = { waiting: 'waiting to be sorted', sorting: 'being sorted', check: 'has suggestions that the user hasn’t checked yet', unsorted: 'couldn’t be sorted' };
  for (const [state, name] of Object.entries(COLUMNS)) {
    const all = b.tasks.filter(t => t.state === state), shown = state === 'done' ? all.slice(-15) : all; if (!all.length) continue; out.push(`${name}: ${all.length}${shown.length < all.length ? `, the last ${shown.length} shown` : ''}`);
    for (const t of shown) { const waits = t.after.map(id => b.tasks.find(x => x.id === id)).filter(x => x && x.state !== 'done').map(x => x.id); out.push(`- ${t.id}: ${t.title} (${[t.kind, t.who === 'you' ? 'for the user' : 'for Claude', t.idea && `from ${t.idea}`, waits.length && `waits for ${waits.join(', ')}`, t.blocked && `blocked: ${t.blocked}`].filter(Boolean).join('; ')})${t.done && state !== 'done' ? `\n  Done when: ${t.done.replace(/\s+/g, ' ')}` : ''}`); }
  }
  const notes = b.ideas.filter(i => i.state !== 'moved' && !i.tidy); if (notes.length) {
    const list = [master ? 'Ideas, and the projects they became. Ask with idea to read one in full:' : 'Notes and overviews. Ask with idea to read one in full:']; for (const i of notes) { const state = i.started ? became(i) : [master && 'an idea, not started yet', says[i.state] && `${says[i.state]}${i.question ? `. Question: ${i.question}` : ''}`].filter(Boolean).join('; '); list.push(`- ${i.id}: ${i.title}${state ? ` (${state})` : ''}`); }
    if (master) out.unshift(...list, ...(out.length ? ['', 'Tasks of the ideas that haven’t been started:'] : [])); else out.push(...list);
  }
  return out.join('\n') || 'Nothing on it yet.';
}
/** The tools, for a list of { name, root }. Each gives text, or throws No with the reason. */
export function reader(projects, limits = LIMITS, boards = []) {
  const home = ({ project }) => { const all = projects.filter(p => p.name === project), p = all[0] || (projects.length === 1 && !project ? projects[0] : null); if (!p) throw new No(`There is no open project called that. Open now: ${projects.map(p => p.name).join(', ') || 'none'}.`); return fs.realpathSync.native(p.root); };
  /** Finds what was asked for, following every link to where it truly is, and refuses anything outside the project or private. */
  const find = (root, asked) => {
    const rel = String(asked ?? '').trim().replace(/^\.[\\/]/, ''); if (rel.length > 1000 || /[\0:]/.test(rel) || path.isAbsolute(rel) || /^[\\/~]/.test(rel) || rel.split(/[\\/]/).includes('..')) throw new No('Give a path inside the project, such as src/main.js.');
    if (isPrivate(rel)) throw new No('That is private, so it stays closed.');
    let real; try { real = fs.realpathSync.native(path.join(root, rel)); } catch { throw new No('There is nothing there.'); }
    if (!inside(root, real)) throw new No('That is outside the project.'); if (isPrivate(path.relative(root, real))) throw new No('That is private, so it stays closed.'); return real;
  };
  const name = (root, full) => path.relative(root, full).split(path.sep).join('/');
  /** Every file under a folder that he may see. Never follows a link. */
  function* walk(root, dir, deep, folders = false) {
    let all; try { all = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of all.sort((a, b) => a.isDirectory() - b.isDirectory() || a.name.localeCompare(b.name))) {
      const full = path.join(dir, e.name); if (e.isSymbolicLink() || isPrivate(name(root, full))) continue;
      if (e.isDirectory()) { if (SKIP.has(e.name.toLowerCase())) { if (folders) yield `${name(root, full)}/ (not shown)`; } else if (deep > 1) yield* walk(root, full, deep - 1, folders); else if (folders) yield `${name(root, full)}/`; } else if (e.isFile()) yield folders ? name(root, full) : full;
    }
  }
  const open = (root, full) => {
    const s = fs.statSync(full); if (!s.isFile()) throw new No('That is a folder. Use list_files.'); if (s.size > limits.file) throw new No('That file is too big to read.');
    const b = fs.readFileSync(full); if (b.includes(0)) throw new No('That isn’t a text file.'); return hide(b.toString('utf8').replace(/\r\n?/g, '\n'), CODE.test(full)).split('\n');
  };
  const cut = l => (l.length > limits.wide ? `${l.slice(0, limits.wide)}… (cut)` : l), whole = (n, low, high, or) => (Number.isFinite(Number(n)) && n !== null && n !== '' ? Math.min(high, Math.max(low, Math.floor(Number(n)))) : or);
  return {
    read_board(a) {
      const { at, among } = called(boards, a.project), b = at || (boards.length === 1 && !a.project ? boards[0] : null); if (!b && among.length) throw new No(`Which board? Give one full name: ${among.map(x => x.name).join('; ')}.`); if (!b) throw new No(`There is nothing on a board called that. Boards with something on them: ${boards.map(x => x.name).join('; ') || 'none'}.`);
      let text; try { text = boardText(JSON.parse(fs.readFileSync(b.file, 'utf8')), a.idea); } catch { throw new No('That board couldn’t be read.'); } if (text === null) throw new No('There is no note with that id on the board.'); return hide(text.slice(0, limits.chars), true);
    },
    list_files(a) {
      const root = home(a), dir = find(root, a.folder); if (!fs.statSync(dir).isDirectory()) throw new No('That is a file. Use read_file.'); const out = [];
      for (const f of walk(root, dir, whole(a.depth, 1, 8, 3), true)) { if (out.length >= limits.listed) { out.push('(There are more. Ask for one folder at a time.)'); break; } out.push(f); } return out.join('\n') || 'Nothing here that can be shown.';
    },
    search(a) {
      const root = home(a), from = find(root, a.folder), want = String(a.text ?? '').toLowerCase(), only = String(a.name ?? '').toLowerCase(), end = Date.now() + limits.time, out = []; if (want.trim().length < 2) throw new No('Give at least two characters to look for.'); let n = 0, more = false;
      for (const full of fs.statSync(from).isFile() ? [from] : walk(root, from, 20)) {
        if (++n > limits.searched || Date.now() > end || out.length >= limits.hits) { more = true; break; } if (only && !name(root, full).toLowerCase().includes(only)) continue;
        let lines; try { lines = open(root, full); } catch { continue; } let here = 0; for (let i = 0; i < lines.length && here < 8 && out.length < limits.hits; i++) if (lines[i].toLowerCase().includes(want)) { here++; out.push(`${name(root, full)}:${i + 1}: ${cut(lines[i].trim()).slice(0, 240)}`); }
      }
      return `${out.join('\n') || 'Not found.'}${more ? '\n(Stopped early. Narrow it down with folder or name.)' : ''}`;
    },
    read_file(a) {
      const root = home(a), lines = open(root, find(root, a.path)), from = whole(a.from, 1, Math.max(1, lines.length), 1), out = []; let size = 0, i = from - 1;
      for (const last = Math.min(lines.length, i + whole(a.lines, 1, limits.lines, limits.lines)); i < last && size < limits.chars; i++) { const l = `${i + 1}\t${cut(lines[i])}`; size += l.length; out.push(l); }
      return `${out.join('\n')}${i < lines.length ? `\n(Lines ${from} to ${i} of ${lines.length}. Ask again with from: ${i + 1} for more.)` : ''}`;
    },
  };
}

// ---------------------------------------------------------------- talking to the Claude program

const string = description => ({ type: 'string', description }), number = description => ({ type: 'integer', description }), project = string('The project’s name, exactly as you were given it');
const tool = (name, description, properties, required) => ({ name, description, inputSchema: { type: 'object', properties: { project, ...properties }, required: ['project', ...required], additionalProperties: false }, annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false } });
export const TOOLS = [
  tool('list_files', 'Lists the files in a project, or in one of its folders. Private files are left out.', { folder: string('A folder inside the project. Leave out for the whole project'), depth: number('How many folders deep, 1 to 8. Normally 3') }, []),
  tool('search', 'Finds the lines in a project’s files that contain some exact text. Capitals don’t matter.', { text: string('The text to look for'), folder: string('Only look in this folder'), name: string('Only look in files whose path contains this, such as .css') }, ['text']),
  tool('read_file', `Reads a text file, up to ${LIMITS.lines} lines at a time. Passwords and keys are replaced with [hidden].`, { path: string('The file, from the top of the project'), from: number('The first line to read'), lines: number('How many lines') }, ['path']),
  tool('read_board', 'Shows one drawing board. A project’s board has its tasks by column, in the user’s own order, and the notes they came from. The master board has the ideas for new projects, and which of them became a project.', { project: string('The board’s full name, exactly as you were given it'), idea: string('The id of a note, such as i3, to read all of it instead') }, []),
];

/** Answers one message, or gives null when none is wanted. */
export function answer(m, tools, state = { goes: 0 }) {
  const ok = result => ({ jsonrpc: '2.0', id: m.id, result }), said = (text, isError = false) => ok({ content: [{ type: 'text', text }], isError }); if (m?.id === undefined || m.id === null) return null;
  if (m.method === 'initialize') return ok({ protocolVersion: typeof m.params?.protocolVersion === 'string' ? m.params.protocolVersion : '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'office', version: '1' } });
  if (m.method === 'ping') return ok({}); if (m.method === 'tools/list') return ok({ tools: TOOLS });
  if (m.method !== 'tools/call' || !TOOLS.some(t => t.name === m.params?.name)) return { jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'There is no such thing here.' } };
  if (++state.goes > LIMITS.goes) return said('That is enough looking for one answer. Work with what you have, and say what you didn’t get to.', true);
  try { return said(tools[m.params.name](m.params.arguments || {})); } catch (err) { return said(err instanceof No ? err.message : 'That couldn’t be opened.', true); }
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  let projects = []; try { projects = JSON.parse(process.env.OFFICE_PROJECTS || '[]').filter(p => mayOpen(p.root)); } catch { /* then there is nothing to see */ }
  let boards = []; try { boards = JSON.parse(process.env.OFFICE_BOARDS || '[]'); } catch { /* none, then */ }
  const tools = reader(projects, LIMITS, boards), state = { goes: 0 }; let left = '';
  process.stdin.setEncoding('utf8').on('data', d => { const lines = (left + d).split('\n'); left = lines.pop(); for (const l of lines) { let m; try { m = JSON.parse(l); } catch { continue; } const r = answer(m, tools, state); if (r) process.stdout.write(`${JSON.stringify(r)}\n`); } }).on('end', () => process.exit(0));
}
