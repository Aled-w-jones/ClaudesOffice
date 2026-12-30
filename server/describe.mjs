// Turns a raw tool call into plain words for a sheet of paper, and an agent's job into a department.

const SECRET = [
  /\b(sk|pk|rk|ghp|gho|ghs|github_pat|xox[abp]|AKIA|glpat)[-_A-Za-z0-9]{12,}/g,
  /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{12,}/gi,
  /((?:password|passwd|secret|token|api[-_]?key)["']?\s*[=:]\s*["']?)[^\s"'&]{4,}/gi,
];

export function clean(text, max = 400) {
  let s = String(text ?? '').replace(/\r/g, '');
  s = s.replace(SECRET[0], '[hidden]').replace(SECRET[1], '$1 [hidden]').replace(SECRET[2], '$1[hidden]');
  s = s.trim();
  return s.length > max ? s.slice(0, max - 1).trimEnd() + '…' : s;
}

/** Markdown marks are noise on a sheet of paper, so take them off. */
export const plain = text => String(text ?? '').replace(/^\s*```.*$/gm, '').replace(/^\s{0,3}#{1,6}\s+/gm, '').replace(/(\*\*|__)(?=\S)(.+?)\1/gs, '$2').replace(/(^|[\s(])[*_](?=\S)([^*_\n]+)[*_](?=$|[\s).,;:!?])/gm, '$1$2').replace(/`([^`\n]+)`/g, '$1').replace(/\[([^\]\n]+)\]\((?:[^()\n]|\([^()\n]*\))+\)/g, '$1').replace(/^(\s*)[-*]\s+/gm, '$1• ');

export const oneLine = (text, max = 120) => clean(String(text ?? '').replace(/\s+/g, ' '), max);

// ---- what Claude Code and the editor wrap round your words, such as the file you have open

const file = path => path.split(/[\\/]/).filter(Boolean).at(-1) || path;
const attr = (name, attrs) => new RegExp(`\\b${name}="([^"]*)"`).exec(attrs || '')?.[1] || '';
/** Each gives a tag to show, or false to leave out something that was never meant for you, or null if this isn't the wrapper it looks like. */
const WRAPPERS = {
  ide_opened_file: body => { const m = /^\s*The user opened (?:the )?file (.+?)(?: in (?:the )?(?:IDE|editor)\b[\s\S]*|\.?\s*)$/.exec(body); return m && { kind: 'Open file', label: file(m[1]), title: m[1] }; },
  ide_selection: body => {
    const m = /^\s*The user selected (?:the )?(?:lines? (\d+)(?: to (\d+))? )?from (.+?)(?::(?=\s|$)|\n|$)/.exec(body); if (!m) return null;
    const [, from, to, path] = m; return { kind: 'Selection', label: file(path) + (!from ? '' : !to || to === from ? `, line ${from}` : `, lines ${from} to ${to}`), title: path };
  },
  ide_diagnostics: body => { if (!/^\s*\[/.test(body)) return null; const n = body.match(/"message"\s*:/g)?.length || 0; return { kind: 'Problems', label: n === 1 ? '1 from your editor' : `${n || 'Some'} from your editor`, title: [...body.matchAll(/"message"\s*:\s*"((?:[^"\\]|\\.)*)"/g)].map(m => m[1]).join('\n') }; },
  terminal: (body, attrs) => (attr('name', attrs) ? { kind: 'Terminal', label: attr('name', attrs), title: body.trim() } : null),
  browser: (body, attrs) => (/tabId=/.test(attrs) ? { kind: 'Browser', label: body.trim() || 'Chrome tab', title: body.trim() } : null),
  pasted_content: body => { const n = body.trim().split('\n').length; return { kind: 'Pasted', label: n === 1 ? '1 line' : `${n} lines`, title: body.trim() }; },
  browser_instruction: () => false, 'system-reminder': () => false,
};
const names = Object.keys(WRAPPERS).filter(n => n !== 'pasted_content').join('|');
// A paste ends at the closing tag with its own id, so whatever is inside it is left alone.
const WRAPPED = new RegExp(`<(pasted_content)(\\s[^<>]*)?>([\\s\\S]*?)</\\1\\2>|<(${names})(\\s[^<>]*)?>([\\s\\S]*?)</\\4>`, 'g');
// The same, for a saved copy that was shortened before it reached the closing tag.
const CUT = new RegExp(`<(pasted_content|${names})(\\s[^<>]*)?>([^]*)…$`);

/**
 * Splits a prompt into your own words and tags for what was wrapped round them. Anything else in angle brackets is yours, and stays as you typed it.
 * @returns {{text: string, tags: {kind: string, label: string, title: string}[]}} `text` is never empty unless the prompt was, or `bare` is set
 */
export function yourWords(prompt, { cut = false, bare = false } = {}) {
  const tags = [], raw = String(prompt ?? ''); let paste = '', found = false;
  const swap = (all, name, attrs, body) => {
    const t = WRAPPERS[name](body, attrs); if (t === null) return all;
    found = true; if (t) tags.push({ kind: t.kind, label: oneLine(t.label, 80), title: clean(t.title, 400) }); if (name === 'pasted_content') paste ||= body.trim(); return '';
  };
  let text = raw.replace(WRAPPED, (all, p, pa, pb, n, na, nb) => swap(all, p || n, p ? pa : na, p ? pb : nb));
  if (cut) text = text.replace(CUT, swap);
  if (!found) return { text: raw, tags };
  text = text.replace(/[ \t]*\n(?:[ \t]*\n)+/g, '\n\n').trim();
  return { text: text || (bare ? '' : paste || (tags.length ? `Shared ${tags.map(t => t.label).join(' and ')}` : '')), tags };
}

/** Path relative to the project, with forward slashes, on any OS. */
export function shortPath(file, root = '') {
  // An agent in its own worktree is still working on the same project, so drop that part of the path.
  const f = String(file || '').replace(/\\/g, '/').replace(/^(.*)\/\.claude\/worktrees\/[^/]+\//, '$1/');
  const r = String(root || '').replace(/\\/g, '/').replace(/\/+$/, '');
  if (r && f.toLowerCase().startsWith(r.toLowerCase() + '/')) return f.slice(r.length + 1);
  const parts = f.split('/').filter(Boolean);
  return parts.length > 3 ? '…/' + parts.slice(-3).join('/') : f;
}

const DOUBLE = new Set('run get set stop commit plan put cut begin scan grep strip trim drop map swap plot ship submit skip zip wrap tag dig log debug spin'.split(' '));

/** Whether something stopped because the tokens ran out and, if it says, when they come back. */
export function outOfTokens(text) {
  const s = String(text || ''); if (!/(hit|reached) your [\w\s-]{0,24}limit|usage limit|out of (usage )?credits|rate_limit/i.test(s)) return null;
  return { until: /resets?(?:\s+(?:at|in))?\s+([^()·|\n.]{2,40}?)\s*(?=[(·|\n.]|$)/i.exec(s)?.[1] || '' };
}

/** "3:40pm" as the next moment the clock says so, or null if it reads some other way. */
export function nextTime(text, now = new Date()) {
  const m = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/i.exec(String(text || '').trim()); if (!m) return null;
  const d = new Date(now); d.setHours(+m[1] % 12 + (/pm/i.test(m[3]) ? 12 : 0), +(m[2] || 0), 0, 0); if (d < now) d.setDate(d.getDate() + 1); return d.getTime();
}

/** "Run the unit tests" becomes "Running the unit tests". Anything that isn't an instruction is left alone. */
export function doing(phrase) {
  const m = /^([A-Z]?[a-z]+)\b(.*)$/s.exec(phrase.trim());
  if (!m) return phrase;
  const [, verb, rest] = m;
  const v = verb.toLowerCase();
  if (v.endsWith('ing') && v.length > 5) return phrase;
  let ing;
  if (DOUBLE.has(v)) ing = verb + verb.at(-1) + 'ing';
  else if (v.endsWith('ie')) ing = verb.slice(0, -2) + 'ying';
  else if (v.endsWith('e') && !/(ee|oe|ye)$/.test(v)) ing = verb.slice(0, -1) + 'ing';
  else ing = verb + 'ing';
  return ing[0].toUpperCase() + ing.slice(1) + rest;
}

const fileKind = f =>
  /(^|[/._-])(tests?|specs?|__tests__)([/._-]|$)/i.test(f) ? 'test'
    : /\.(md|mdx|txt|rst|adoc|docx?)$/i.test(f) ? 'docs'
      : /\.(css|scss|sass|less|svg|png|figma)$/i.test(f) ? 'design'
        : 'code';

const commandKind = c =>
  /\b(test|jest|vitest|pytest|mocha|playwright|cypress|xunit|nunit|ctest|lint|eslint|tsc|typecheck)\b/i.test(c) ? 'test'
    : /^\s*(git|gh)\b/.test(c) ? 'git'
      : /\b(npm|pnpm|yarn|pip|uv|cargo|dotnet|nuget|brew|apt)\b.*\b(install|add|restore|ci)\b/i.test(c) ? 'install'
        : /\b(build|compile|webpack|vite|msbuild|make|docker)\b/i.test(c) ? 'build'
          : /^\s*(ls|dir|cat|head|tail|find|grep|rg|type|Get-ChildItem|Get-Content)\b/i.test(c) ? 'read'
            : 'shell';

/** What the employee board says someone is doing. */
export const ACTIVITY = {
  read: 'Reading code', search: 'Searching the code', web: 'Researching online', code: 'Writing code',
  test: 'Testing', docs: 'Writing docs', design: 'Styling', git: 'Working in git', install: 'Installing packages',
  build: 'Building', shell: 'Running commands', plan: 'Planning', brief: 'Briefing agents', talk: 'Sending a message', ask: 'Waiting for you',
  tool: 'Using a tool', look: 'Checking a picture', think: 'Thinking',
};

const words = s => String(s).replace(/[_-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().trim();
const preview = (s, n = 3) => String(s ?? '').split('\n').filter(l => l.trim()).slice(0, n).join('\n');
const firstChange = (a, b) => {
  const A = String(a ?? '').split('\n'), B = String(b ?? '').split('\n');
  let i = 0; while (i < A.length && i < B.length && A[i] === B[i]) i++;
  return [A[i] !== undefined && `- ${A[i].trim()}`, B[i] !== undefined && `+ ${B[i].trim()}`].filter(Boolean).join('\n');
};

/** @returns {{now:string, did:string, detail:string, kind:string, file?:string}} */
export function describe(tool, input = {}, root = '') {
  const f = shortPath(input.file_path || input.notebook_path || input.path, root);
  const out = (now, did, kind, detail = '', file) => ({ now: oneLine(now, 160), did: oneLine(did, 160), kind, detail: clean(detail, 360), file });

  switch (tool) {
    case 'Read': return /\.(png|jpe?g|webp|gif|avif|svg)$/i.test(f) ? out(`Looking at ${f}`, `Looked at ${f}`, 'look') : out(`Reading ${f}`, `Read ${f}`, 'read', '', f);
    case 'Write': return out(`Writing ${f}`, `Wrote ${f}`, fileKind(f), preview(input.content), f);
    case 'Edit': case 'MultiEdit': {
      const e = input.edits?.[0] || input;
      return out(`Editing ${f}`, `Edited ${f}`, fileKind(f), firstChange(e.old_string, e.new_string), f);
    }
    case 'NotebookEdit': return out(`Editing ${f}`, `Edited ${f}`, 'code', preview(input.new_source), f);
    case 'Bash': case 'PowerShell': {
      const cmd = String(input.command || '');
      const label = input.description || `Run ${oneLine(cmd, 70)}`;
      return out(doing(label), label, commandKind(cmd), `$ ${cmd}`);
    }
    case 'Grep': return out(`Searching for “${input.pattern}”`, `Searched for “${input.pattern}”`, 'search', f && `in ${f}`);
    case 'Glob': return out(`Looking for files like ${input.pattern}`, `Looked for files like ${input.pattern}`, 'search', f && `in ${f}`);
    case 'WebSearch': return out(`Searching the web for “${input.query}”`, `Searched the web for “${input.query}”`, 'web');
    case 'WebFetch': {
      const u = String(input.url || '').replace(/^https?:\/\/(www\.)?/, '').split(/[?#]/)[0];
      return out(`Reading ${u}`, `Read ${u}`, 'web', input.prompt);
    }
    case 'Agent': case 'Task': return out(`Briefing an agent: ${input.description || 'new job'}`, `Briefed an agent: ${input.description || 'new job'}`, 'brief', input.prompt);
    case 'SendMessage': {
      const to = input.to || input.recipient || 'an agent', who = to === 'main' ? 'Claude' : to;
      return out(`Messaging ${who}`, `Messaged ${who}`, 'talk', typeof input.message === 'string' ? input.message : input.content ?? input.summary);
    }
    case 'Workflow': return out('Running a workflow of agents', 'Started a workflow of agents', 'brief', input.name || input.description);
    case 'TaskCreate': return out(`Adding a card: ${input.subject}`, `Added a card: ${input.subject}`, 'plan', input.description);
    case 'TaskUpdate': return out(`Updating card ${input.taskId}`, `Moved card ${input.taskId}${input.status ? ` to ${words(input.status)}` : ''}`, 'plan');
    case 'TaskList': case 'TaskGet': return out('Checking the board', 'Checked the board', 'plan');
    case 'TodoWrite': return out('Updating the to-do list', 'Updated the to-do list', 'plan');
    case 'EnterPlanMode': return out('Starting a plan', 'Started a plan', 'plan');
    case 'ExitPlanMode': return out('Showing you the plan', 'Showed you the plan', 'ask', preview(input.plan, 5));
    case 'AskUserQuestion': {
      const q = input.questions?.[0]?.question || 'a question';
      return out(`Asking you: ${q}`, `Asked you: ${q}`, 'ask', (input.questions?.[0]?.options || []).map(o => `• ${o.label}`).join('\n'));
    }
    case 'Skill': return out(`Using the ${input.skill || input.command} skill`, `Used the ${input.skill || input.command} skill`, 'tool', input.args);
    case 'ToolSearch': return out('Looking for the right tool', 'Looked for the right tool', 'tool', input.query);
    case 'Monitor': case 'TaskOutput': case 'BashOutput': return out('Watching a background job', 'Watched a background job', 'shell', input.description);
    case 'TaskStop': case 'KillShell': return out('Stopping a background job', 'Stopped a background job', 'shell');
    case 'EnterWorktree': return out('Making a separate copy of the code', 'Made a separate copy of the code', 'git', input.name);
    case 'ExitWorktree': return out('Leaving the separate copy', 'Left the separate copy', 'git');
    case 'ScheduleWakeup': case 'CronCreate': return out('Setting a timer', 'Set a timer', 'plan', input.reason || input.prompt);
  }
  const mcp = /^mcp__(.+?)__(.+)$/.exec(tool || '');
  const args = Object.entries(input).filter(([, v]) => typeof v !== 'object').slice(0, 4).map(([k, v]) => `${words(k)}: ${oneLine(v, 60)}`).join('\n');
  if (mcp) return out(`Using ${words(mcp[1])}: ${words(mcp[2])}`, `Used ${words(mcp[1])}: ${words(mcp[2])}`, 'tool', args);
  return out(`Using ${words(tool || 'a tool')}`, `Used ${words(tool || 'a tool')}`, 'tool', args);
}

export const DEPARTMENTS = {
  planning: { name: 'Planning', role: 'Planner' },
  engineering: { name: 'Engineering', role: 'Engineer' },
  research: { name: 'Research', role: 'Researcher' },
  testing: { name: 'Testing', role: 'Tester' },
  design: { name: 'Design & docs', role: 'Designer' },
  operations: { name: 'Operations', role: 'Operator' },
};

const DEPT_RULES = [
  ['testing', /\b(tests?|testing|qa|verif\w*|validat\w*|reviews?|reviewer|audit\w*|debug\w*|reproduce|regression|lint)\b/i],
  ['planning', /\b(plan|planner|planning|architect\w*|roadmap|scope|break down|proposal|spec)\b/i],
  ['design', /\b(design\w*|ui|ux|css|styl(e|es|ing)|layout|frontend|front-end|theme|colou?rs?|docs?|documentation|readme|changelog|copywrit\w*|tutorial)\b/i],
  ['operations', /\b(deploy\w*|release|ci|cd|pipelines?|docker|kubernetes|infra\w*|devops|migrat\w*|database|backup|commit|merge|rebase|branch|git|install\w*|upgrade|dependenc\w*|configure|monitor\w*)\b/i],
  ['research', /\b(explor\w*|research\w*|find|search\w*|investigat\w*|look (up|into|for|at)|discover|map out|understand|analy[sz]\w*|compare|read|locate|survey|audit|gather|list)\b/i],
  ['engineering', /\b(build|implement\w*|add|create|write|fix\w*|refactor\w*|change|update|rename|remove|replace|wire|integrat\w*|port|make)\b/i],
];
// "Write the tests" is testing and "Write the docs" is docs, even though both start with writing.
const DEPT_PHRASES = [
  ['testing', /^\W*(write|add|create|update|fix|run)\b.*\b(tests?|specs?)\b/i],
  ['design', /^\W*(write|add|create|update|fix)\b.*\b(docs?|documentation|readme|guide|changelog|tutorial)\b/i],
];
const TYPE_DEPT = { explore: 'research', plan: 'planning', 'statusline-setup': 'operations', 'claude-code-guide': 'research' };

/** Which department a job belongs to. Otherwise, the word that comes first in the job title wins. */
export function department(type = '', job = '', prompt = '') {
  const t = String(type).toLowerCase();
  if (TYPE_DEPT[t]) return TYPE_DEPT[t];
  for (const text of [/^(general-purpose|claude|workflow.*|)$/.test(t) ? '' : words(type), job, String(prompt).slice(0, 200)]) {
    if (!text) continue;
    const phrase = DEPT_PHRASES.find(([, re]) => re.test(text)); if (phrase) return phrase[0];
    const hits = DEPT_RULES.map(([d, re]) => [d, text.search(re)]).filter(([, i]) => i >= 0).sort((a, b) => a[1] - b[1]);
    if (hits.length) return hits[0][0];
  }
  return 'engineering';
}
