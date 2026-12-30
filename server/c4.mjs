// The C4 boards. Reads .office/c4.json from the project, or sketches one from its folders until Claude has written it.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const C4_FILE = '.office/c4.json';
export const LEVELS = ['context', 'containers', 'components'];
const KINDS = new Set(['person', 'system', 'external', 'container', 'database', 'component']);
const SKIP = /^(\..*|node_modules|dist|build|out|bin|obj|target|vendor|coverage|__pycache__|venv|env|packages\.lock|tmp|temp|logs?)$/i;
const LANG = {
  js: 'JavaScript', mjs: 'JavaScript', cjs: 'JavaScript', jsx: 'React', ts: 'TypeScript', tsx: 'React + TypeScript', vue: 'Vue', svelte: 'Svelte',
  py: 'Python', ipynb: 'Notebooks', cs: 'C#', fs: 'F#', java: 'Java', kt: 'Kotlin', go: 'Go', rs: 'Rust', rb: 'Ruby', php: 'PHP', swift: 'Swift',
  c: 'C', h: 'C', cpp: 'C++', hpp: 'C++', sql: 'SQL', html: 'HTML', css: 'CSS', scss: 'CSS', sh: 'Shell', ps1: 'PowerShell', lua: 'Lua', dart: 'Dart',
  md: 'Docs', json: 'Data', yaml: 'Config', yml: 'Config', csv: 'Data', geojson: 'Map data',
};

/** The project folder a session belongs to: the nearest git repo, but never the home folder itself. */
export function projectRoot(cwd) {
  if (cwd && !path.isAbsolute(cwd)) return cwd;
  const home = path.resolve(os.homedir());
  let dir = path.resolve(cwd || '.');
  for (let i = 0; i < 12; i++) {
    if (dir.toLowerCase() === home.toLowerCase()) break;
    if (fs.existsSync(path.join(dir, '.office')) || fs.existsSync(path.join(dir, '.git'))) return dir;
    const up = path.dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  return path.resolve(cwd || '.');
}

/** @returns {string[]} problems a person (or Claude) can fix */
export function checkC4(c4) {
  const bad = [];
  if (!c4 || typeof c4 !== 'object') return ['The file must hold one JSON object.'];
  if (!c4.name) bad.push('"name" is missing: put the system\'s name there.');
  for (const level of LEVELS) {
    const L = c4[level];
    if (!L) { if (level !== 'components') bad.push(`"${level}" is missing.`); continue; }
    if (!Array.isArray(L.nodes)) { bad.push(`"${level}.nodes" must be a list.`); continue; }
    const ids = new Set();
    for (const n of L.nodes) {
      if (!n?.id || !n?.name) bad.push(`A box in "${level}" has no id or name.`);
      else if (ids.has(n.id)) bad.push(`"${level}" uses the id "${n.id}" twice.`);
      if (n?.kind && !KINDS.has(n.kind)) bad.push(`"${n.id}" has kind "${n.kind}". Use one of: ${[...KINDS].join(', ')}.`);
      ids.add(n?.id);
    }
    if (L.nodes.length > 12) bad.push(`"${level}" has ${L.nodes.length} boxes. Keep it to 12 so the board stays readable.`);
    for (const l of L.links || []) for (const end of [l.from, l.to]) if (!ids.has(end)) bad.push(`A link in "${level}" points to "${end}", which isn't a box on that level.`);
  }
  return bad.slice(0, 8);
}

/** Counts files by language, without going deep or following odd folders. */
function survey(dir, depth = 3, budget = { n: 1500 }) {
  const langs = {}; let files = 0;
  let list = []; try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return { files, langs }; }
  for (const e of list) {
    if (budget.n-- <= 0) break;
    if (SKIP.test(e.name)) continue;
    if (e.isDirectory()) {
      if (depth > 0) { const s = survey(path.join(dir, e.name), depth - 1, budget); files += s.files; for (const k in s.langs) langs[k] = (langs[k] || 0) + s.langs[k]; }
    } else if (e.isFile()) {
      const lang = LANG[path.extname(e.name).slice(1).toLowerCase()];
      files++; if (lang) langs[lang] = (langs[lang] || 0) + (/(Docs|Data|Config)/.test(lang) ? 0.2 : 1);
    }
  }
  return { files, langs };
}

const top = langs => Object.entries(langs).sort((a, b) => b[1] - a[1])[0]?.[0] || '';

function boxes(root, dir, kind, max = 8) {
  let list = []; try { list = fs.readdirSync(path.join(root, dir), { withFileTypes: true }); } catch { return []; }
  return list.filter(e => e.isDirectory() && !SKIP.test(e.name)).map(e => {
    const rel = dir ? `${dir}/${e.name}` : e.name; const s = survey(path.join(root, rel));
    return { id: rel, kind, name: e.name, tech: top(s.langs), desc: `${s.files} file${s.files === 1 ? '' : 's'}`, paths: [rel], files: s.files };
  }).filter(b => b.files).sort((a, b) => b.files - a.files).slice(0, max);
}

export function sketchC4(root) {
  const name = path.basename(root) || 'This project';
  const all = survey(root, 2);
  let containers = boxes(root, '', 'container');
  const only = containers.length === 1 ? containers[0] : null; // a lone src/ says nothing, so look inside it
  if (only) { const inner = boxes(root, only.id, 'container'); if (inner.length > 1) containers = inner; }
  if (!containers.length) containers = [{ id: '.', kind: 'container', name, tech: top(all.langs), desc: `${all.files} files`, paths: [''] }];
  const biggest = containers[0];
  const parts = biggest?.id && biggest.id !== '.' ? boxes(root, biggest.id, 'component') : [];
  return {
    name,
    context: { nodes: [{ id: 'you', kind: 'person', name: 'You' }, { id: 'system', kind: 'system', name, tech: top(all.langs), paths: [''] }], links: [{ from: 'you', to: 'system', label: 'uses' }] },
    containers: { nodes: containers, links: [] },
    components: { of: biggest?.name, nodes: parts, links: [] },
  };
}

/** @returns {{source:'claude'|'sketch', problems:string[], data:object, stamp:number}} */
export function loadC4(root) {
  const file = path.join(root, C4_FILE);
  let problems = [];
  try {
    const stamp = fs.statSync(file).mtimeMs;
    try {
      const data = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
      problems = checkC4(data);
      if (!problems.length) return { source: 'claude', problems, data, stamp };
    } catch (e) { problems = [`It isn't valid JSON: ${e.message}`]; }
    return { source: 'sketch', problems, data: sketchC4(root), stamp };
  } catch { return { source: 'sketch', problems, data: sketchC4(root), stamp: 0 }; }
}

export const c4Stamp = root => { try { return fs.statSync(path.join(root, C4_FILE)).mtimeMs; } catch { return 0; } };

/** Which boxes someone is working in right now: { "containers:web": ["main", "a1"] } */
export function liveBoxes(c4, touches) {
  const live = {};
  for (const level of LEVELS) for (const n of c4?.[level]?.nodes || []) {
    const paths = [].concat(n.paths ?? []).map(p => String(p).replace(/\\/g, '/').replace(/^\.?\//, '').replace(/\/?\*.*$/, '').replace(/\/$/, '').toLowerCase());
    if (!paths.length) continue;
    const who = touches.filter(t => paths.some(p => p === '' || t.file === p || t.file.startsWith(p + '/'))).map(t => t.id);
    if (who.length) live[`${level}:${n.id}`] = [...new Set(who)];
  }
  return live;
}
