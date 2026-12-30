// The flat parts: the visitor card in the corner, alerts, and the close-up reader. All text goes in as text, never as HTML.
import { AMBER, DEPTS, ago, colorOf, drawC4, drawFace, everyone } from './draw.js';
import { BOARDS } from './world.js';

const $ = s => document.querySelector(s);
/** el('p.note', {title}, 'text', child) */
function el(spec, props, ...kids) {
  const [tag, ...cls] = spec.split('.'), e = document.createElement(tag); e.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k in e && typeof v !== 'string') e[k] = v; else e.setAttribute(k, v);
  e.append(...kids.flat().filter(k => k !== null && k !== undefined && k !== false && k !== '')); return e;
}
const face = (p, size = 40) => { const c = el('canvas.face', { width: size * 2, height: size * 2, 'aria-hidden': 'true' }); c.style.width = c.style.height = `${size}px`; drawFace(c.getContext('2d'), size, p.id === 'main' ? size * 1.14 : size, size * (p.id === 'main' ? 0.72 : 0.9), p); return c; };
const line = p => (p.status === 'needs-you' ? p.ask?.text || 'Needs you' : p.now?.text || p.label);
const when = t => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const took = ms => (ms >= 1000 ? `${ms < 10_000 ? (ms / 1000).toFixed(1) : Math.round(ms / 1000)}s` : '');

export class Panel {
  constructor(go) {
    this.go = go; this.open = null; this.level = 'context'; this.asked = '';
    $('#fold').onclick = () => { const f = document.body.classList.toggle('folded'); $('#fold').textContent = f ? 'Show' : 'Hide'; $('#fold').setAttribute('aria-expanded', String(!f)); go.fit(); };
    $('#above').onclick = () => go.above(); $('#keys').onclick = () => this.show({ type: 'keys' }); $('#mouse').onclick = () => go.mouse(); $('#demo').onclick = () => fetch('/api/demo', { method: 'POST' });
    const d = $('#reader'); d.addEventListener('click', e => { if (e.target === d) d.close(); }); d.addEventListener('close', () => { this.open = null; $('#view').focus(); });
    addEventListener('keydown', e => { if (e.ctrlKey || e.metaKey || e.altKey || d.open || /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return; if (e.code === 'KeyV') go.above(); if (e.code === 'KeyM') go.mouse(); if (e.code === 'KeyH') $('#fold').click(); if (e.code === 'KeyF') go.pick(); const n = /^Digit([1-9])$/.exec(e.code)?.[1]; if (n) go.nth(+n - 1); });
    $('#walls').append(...[['kanban', 'Kanban'], ['context', 'C4'], ['team', 'Who does what'], ['messages', 'Messages']].map(([id, name]) => el('button', { type: 'button', onclick: () => go.board(id) }, name)));
  }

  floors(all, current) {
    $('#floors').replaceChildren(...all.map(f => { const busy = f.agents.filter(a => !['done', 'failed', 'idle'].includes(a.status)).length, need = [f.main, ...f.agents].some(p => p.status === 'needs-you'), free = ['idle', 'failed'].includes(f.main.status) && !busy, quiet = !free && !f.ended && Date.now() - f.seenAt > 600_000;
      return el('button.floor', { type: 'button', 'aria-pressed': String(f.id === current?.id), onclick: () => this.go.floor(f.id) }, el('b', null, String(f.floor)), el('span', null, f.project, f.demo ? ' (demo)' : ''), el(`i${need ? '.need' : ''}`, null, need ? 'Needs you' : f.ended ? 'Closed' : quiet ? `Quiet for ${ago(f.seenAt)}` : busy ? `${busy + 1} working` : free ? 'Free' : 'Working')); }));
    $('#empty').hidden = all.length > 0; if ($('#pass').hidden === all.length > 0) { $('#pass').hidden = !all.length; this.go.fit?.(); }
  }

  staff(f) {
    const rows = [f.main, ...f.agents].map(p => el(`button.who${p.status === 'needs-you' ? '.need' : ''}${['done', 'failed'].includes(p.status) ? '.over' : ''}`, { type: 'button', onclick: () => this.go.person(p.id) }, face(p, 34), el('span', null, el('b', null, p.name), el('small', null, line(p)))));
    $('#staff').replaceChildren(...rows);
    const asking = [f.main, ...f.agents].find(p => p.status === 'needs-you'), key = asking ? `${asking.id}:${asking.ask?.text}` : ''; if (key !== this.asked) { this.asked = key; $('#alert').replaceChildren(...(asking ? [el('button', { type: 'button', onclick: () => this.go.person(asking.id) }, face(asking, 34), el('span', null, el('b', null, `${asking.name} needs you`), el('small', null, asking.ask?.text || '')))] : [])); }
    document.title = `${asking ? '(!) ' : ''}${f.project}: Claude’s Office`;
  }

  status(text) { $('#lost').hidden = !text; $('#lost').textContent = text || ''; }

  show(what) { this.open = what; this.last = ''; this.fill(this.f); if (!$('#reader').open) $('#reader').showModal(); $('#reader .body').scrollTop = 0; }

  /** Redraws the reader, but only when what it shows has changed, and without losing your place. */
  fill(f) {
    this.f = f; if (!this.open) return; const o = this.open, body = $('#reader .body');
    if (o.type !== 'keys' && !f) return;
    const p = o.type === 'person' ? everyone(f)[o.id] : null; if (o.type === 'person' && !p) { $('#reader').close(); return; }
    const key = JSON.stringify(o.type === 'person' ? [p, Math.floor(Date.now() / 10_000)] : o.type === 'keys' ? 0 : [o.id, this.level, f.board, f.c4, f.messages, f.main.label, f.agents.map(a => [a.label, a.now, a.ask])]); if (key === this.last) return; this.last = key;
    const top = body.scrollTop, opened = new Set([...body.querySelectorAll('details[open]')].map(d => d.dataset.k));
    const [title, kids] = o.type === 'person' ? this.person(p, f) : o.type === 'keys' ? this.keys() : this[{ kanban: 'kanban', team: 'team', messages: 'messages' }[o.id] || 'c4'](f, o.id);
    $('#reader h2').replaceChildren(...[].concat(title)); body.replaceChildren(...kids.flat().filter(Boolean)); for (const d of body.querySelectorAll('details')) if (opened.has(d.dataset.k)) d.open = true; body.scrollTop = top; this.after?.(); this.after = null;
  }

  person(p, f) {
    const main = p.id === 'main', over = ['done', 'failed'].includes(p.status);
    return [[face(p, 46), el('span', null, p.name, el('small', null, [main ? p.role : `${p.role} in ${DEPTS[p.dept]?.name || 'the lobby'}`, p.model].filter(Boolean).join(', ')))], [
      el('section', null, el('h3', null, main ? 'Your request' : 'The job'), el('p', null, p.job || 'Nothing yet.'), !main && p.prompt && p.prompt !== p.job && el('details', { 'data-k': 'brief' }, el('summary', null, 'Read the full brief'), el('p.pre', null, p.prompt))),
      p.status === 'needs-you' ? el('section.now.need', null, el('h3', null, 'Needs you'), el('p', null, p.ask?.text), p.ask?.detail && el('pre', null, p.ask.detail), el('p.soft', null, 'Answer in your Claude session.'))
        : p.now ? el('section.now', null, el('h3', null, 'Right now'), el('p', null, p.now.text, el('span.soft', null, ` for ${ago(p.now.t)}`)), p.now.detail && el('pre', null, p.now.detail)) : !over && el('section.now', null, el('h3', null, 'Right now'), el('p', null, p.ask?.text || p.label)),
      p.saying && !over && !(main && p.result?.startsWith(p.saying.replace(/…$/, ''))) && el('section', null, el('h3', null, 'Last thing it said'), el('p.pre', null, p.saying)),
      p.result && (over || main) && el('section', null, el('h3', null, main ? 'Last reply to you' : p.status === 'failed' ? 'Why it stopped' : 'What it reported'), el('p.pre', null, p.result)),
      p.steps?.length > 0 && el('section', null, el('h3', null, `Latest steps (${p.count} in total)`), el('ol.steps', null, p.steps.map(s => el(`li${s.ok ? '' : '.bad'}`, null, el('span', null, s.text, s.err && el('em', null, s.err)), el('time', null, `${when(s.t)}${took(s.ms) ? `, ${took(s.ms)}` : ''}`))))),
      p.files?.length > 0 && el('section', null, el('h3', null, 'Files changed'), el('ul.files', null, p.files.map(x => el('li', null, x)))),
    ]];
  }

  kanban(f) {
    const people = everyone(f);
    return ['Kanban', [el('div.cols', null, [['todo', 'To do'], ['doing', 'Doing'], ['you', 'Needs you'], ['done', 'Done']].map(([k, name]) => el('section', null, el('h3', null, `${name} (${f.board[k].length})`), f.board[k].map(c => { const w = people[c.who], card = el(`button.card${c.bad ? '.bad' : ''}`, { type: 'button', disabled: !w, onclick: () => this.show({ type: 'person', id: c.who }) }, el('b', null, c.title), c.note && el('small', null, c.note), w && el('i', null, face(w, 22), w.name)); card.style.borderColor = !w ? '' : w.id === 'main' ? AMBER : colorOf(w); return card; })))), !f.board.todo.length && el('p.soft', null, 'To do fills up when Claude keeps a task list. Newer models have that switched off by default; “node office.mjs tasks on” switches it on.')]];
  }

  team(f) {
    const row = p => el('tr', null, el('td', null, el('button.link', { type: 'button', onclick: () => this.show({ type: 'person', id: p.id }) }, face(p, 30), p.name)), el('td', null, p.role), el('td', null, p.job), el('td', null, p.label || (p.status === 'failed' ? 'Stopped' : 'Finished'), el('small', null, p.ask?.text || p.now?.text || (p.endedAt ? p.result : ''))), el('td', null, String(p.count)), el('td', null, ago(p.startedAt, p.endedAt || Date.now())));
    return ['Who does what', [el('div.scroll', null, el('table', null, el('thead', null, el('tr', null, ['Name', 'Role', 'Job', 'Doing', 'Steps', 'Time'].map(h => el('th', { scope: 'col' }, h)))), el('tbody', null, [f.main, ...f.agents].map(row), f.past.length > 0 && el('tr.gap', null, el('th', { colSpan: 6 }, 'Finished earlier')), f.past.map(row))))]];
  }

  messages(f) {
    const people = { ...everyone(f), you: { name: 'You' } }, list = f.messages.filter(m => m.text).slice().reverse();
    return ['Messages', list.length ? list.map(m => el('article', null, el('h3', null, `${people[m.from]?.name || m.from} to ${people[m.to]?.name || m.to}`, el('time', null, when(m.t))), el('p.pre', null, m.text), m.full && el('details', { 'data-k': m.id }, el('summary', null, 'Read the full brief'), el('p.pre', null, m.full)))) : [el('p.soft', null, 'Nothing yet.')]];
  }

  c4(f, id) {
    if (this.boardId !== id) { this.boardId = id; this.level = id; } const b = BOARDS[this.level], c = el('canvas.c4', { width: b.px[0], height: b.px[1], role: 'img', 'aria-label': `${b.name} diagram of ${f.project}` }); drawC4(c.getContext('2d'), b.px[0], b.px[1], f, this.level);
    const live = Object.entries(f.c4.live).filter(([k]) => k.startsWith(`${this.level}:`)), names = Object.fromEntries((f.c4.data[this.level]?.nodes || []).map(n => [n.id, n.name])), people = everyone(f);
    return ['C4 architecture', [el('div.tabs', { role: 'group', 'aria-label': 'C4 level' }, ['context', 'containers', 'components'].map(l => el('button', { type: 'button', 'aria-pressed': String(l === this.level), onclick: () => { this.level = l; this.last = ''; this.fill(this.f); } }, l[0].toUpperCase() + l.slice(1)))), c, live.length > 0 && el('p', null, `Being worked on now: ${live.map(([k, who]) => `${names[k.slice(this.level.length + 1)]} (${who.map(w => people[w]?.name).join(', ')})`).join('; ')}`), f.c4.problems.length > 0 && el('section.now.need', null, el('h3', null, 'Something in .office/c4.json needs fixing'), el('ul', null, f.c4.problems.map(x => el('li', null, x))))]];
  }

  keys() {
    const rows = [['W A S D', 'Walk (hold Shift to run)'], ['Drag', 'Look around'], ['← →', 'Turn'], ['Scroll', 'Step forward or back'], ['Click', 'Read a paper or a board'], ['1 to 9', 'Go to Claude (1) or an agent'], ['V', 'See the whole floor from above'], ['M', 'Look with the mouse, without holding the button. Esc lets go.'], ['H', 'Hide the card in the corner'], ['Esc', 'Close what you’re reading']];
    return ['Getting around', [el('dl.keys', null, rows.flatMap(([k, t]) => [el('dt', null, k), el('dd', null, t)]))]];
  }
}
