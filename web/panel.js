// The flat parts: the visitor card in the corner, alerts, and the close-up reader. All text goes in as text, never as HTML.
import { AMBER, DEPTS, ago, clock, colorOf, drawC4, drawFace, everyone, photographers } from './draw.js';
import { kindOf, small, view } from './scenery.js';
import { THEMES, theme } from './theme.js';
import { KINDS } from './views.js';
import { BOARDS } from './world.js';

const $ = s => document.querySelector(s);
/** el('p.note', {title}, 'text', child) */
function el(spec, props, ...kids) {
  const [tag, ...cls] = spec.split('.'), e = document.createElement(tag); e.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k in e && typeof v !== 'string') e[k] = v; else e.setAttribute(k, v);
  e.append(...kids.flat().filter(k => k !== null && k !== undefined && k !== false && k !== '')); return e;
}
const face = (p, size = 40) => { const c = el('canvas.face', { width: size * 2, height: size * 2, 'aria-hidden': 'true' }); c.style.width = c.style.height = `${size}px`; drawFace(c.getContext('2d'), size, p.id === 'main' ? size * 1.14 : size, size * (p.id === 'main' ? 0.72 : 0.9), p); return c; };
/** You, for the messages Claude sends you. */
const you = size => { const c = el('canvas.face', { width: size * 2, height: size * 2, 'aria-hidden': 'true' }), g = c.getContext('2d'), r = size * 0.9; c.style.width = c.style.height = `${size}px`; g.translate(size, size); g.beginPath(); g.arc(0, 0, r, 0, 7); g.fillStyle = '#1f5fbf'; g.fill(); g.clip(); g.fillStyle = '#fff'; g.beginPath(); g.arc(0, -r * 0.24, r * 0.33, 0, 7); g.fill(); g.beginPath(); g.ellipse(0, r * 0.84, r * 0.62, r * 0.6, 0, 0, 7); g.fill(); return c; };
/** A small picture of a theme: its wall, floor, a board, a desk and Claude behind it. */
function swatch([wall, floor, board, desk, glow]) {
  const c = el('canvas', { width: 480, height: 240, 'aria-hidden': 'true' }), g = c.getContext('2d'), fill = (color, ...r) => { g.fillStyle = color; g.beginPath(); g.roundRect(...r); g.fill(); };
  fill(wall, 0, 0, 480, 150, 0); fill(floor, 0, 150, 480, 90, 0); fill(glow, 0, 146, 480, 5, 0); for (const x of [36, 304]) { fill('rgba(0,0,0,.28)', x - 5, 23, 150, 86, 7); fill(board, x, 28, 140, 76, 4); fill(glow, x + 12, 42, 52, 7, 3); for (const y of [60, 76]) fill('rgba(128,140,134,.6)', x + 12, y, y === 60 ? 112 : 84, 5, 2); }
  g.fillStyle = '#f6f1e4'; g.beginPath(); g.arc(240, 122, 40, 0, 7); g.fill(); g.fillStyle = '#16282d'; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(240 + s * 13, 118, 4, 7, 0, 0, 7); g.fill(); }
  fill('rgba(0,0,0,.25)', 146, 206, 188, 14, 7); fill(desk, 140, 158, 200, 15, 5); for (const x of [152, 316]) fill(desk, x, 170, 12, 42, 2); fill(glow, 140, 173, 200, 4, 2); return c;
}
const line = p => (p.status === 'needs-you' ? p.ask?.text || 'Needs you' : p.now?.text || p.label);
const when = t => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const took = ms => (ms >= 1000 ? `${ms < 10_000 ? (ms / 1000).toFixed(1) : Math.round(ms / 1000)}s` : '');

/** What came with your words, such as the file you had open. Rest the mouse on one to see all of it. */
const chips = tags => tags?.length > 0 && el('span.chips', null, tags.map(t => el('span.chip', { title: t.title || t.label }, el('i', null, t.kind), ' ', el('b', null, t.label))));

/** Replaces a list without losing your place in it. */
function swap(host, kids) { const k = host.contains(document.activeElement) && document.activeElement.dataset.k; host.replaceChildren(...kids); if (k) host.querySelector(`[data-k="${CSS.escape(k)}"]`)?.focus({ preventScroll: true }); }

export class Panel {
  constructor(go) {
    this.pressed = 0; this.waiting = new Map();
    const release = () => { if (this.pressed) setTimeout(() => { this.pressed = 0; const draws = [...this.waiting.values()]; this.waiting.clear(); for (const draw of draws) draw(); }); };
    addEventListener('pointerdown', e => { this.pressed = e.target.closest?.('#pass, #alert, #reader') ? Date.now() : 0; }, true); addEventListener('pointerup', release, true); addEventListener('pointercancel', release, true); addEventListener('blur', release);
    this.go = go; this.open = null; this.level = 'context'; this.asked = ''; this.mail = null; this.wide = new Set();
    $('#fold').onclick = () => { const f = document.body.classList.toggle('folded'); $('#fold').textContent = f ? 'Show' : 'Hide'; $('#fold').setAttribute('aria-expanded', String(!f)); };
    $('#above').onclick = () => go.above(); $('#keys').onclick = () => this.show({ type: 'keys' }); $('#mouse').onclick = () => go.mouse(); $('#games').onclick = () => go.games(); $('#demo').onclick = () => fetch('/api/demo', { method: 'POST' });
    const d = $('#reader'); d.addEventListener('click', e => { if (e.target === d) d.close(); }); d.addEventListener('close', () => { this.open = null; $('#view').focus(); go.resume(); });
    for (const s of ['#pass', '#tools', '#alert']) $(s).addEventListener('click', e => { if (e.detail) $('#view').focus({ preventScroll: true }); }); // so Space jumps, rather than pressing the button again
    addEventListener('keydown', e => { if (e.ctrlKey || e.metaKey || e.altKey || d.open || go.busy() || /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return; if (e.code === 'KeyV') go.above(); if (e.code === 'KeyM') go.mouse(); if (e.code === 'KeyH') $('#fold').click(); if (e.code === 'KeyF') go.pick(); if (e.code === 'KeyG') go.games(); const n = /^Digit([1-9])$/.exec(e.code)?.[1]; if (n) go.nth(+n - 1); });
    $('#walls').append(...[['shots', 'Screenshots'], ['kanban', 'Kanban'], ['context', 'C4'], ['team', 'Who does what'], ['messages', 'Messages']].map(([id, name]) => el('button', { type: 'button', id: `to-${id}`, onclick: () => go.board(id) }, name)));
    const room = ([id, name]) => el('button', { type: 'button', id: `to-room-${id}`, onclick: () => (id === 'bhop' || id === 'surf' ? go.maps(id) : id === 'drawing' ? go.drawing() : go.room(id)) }, name);
    this.rooms = el('div.rooms', { role: 'group', 'aria-label': 'Rooms', hidden: true }, [['office', 'Back to the office'], ['break', 'Break room'], ['bhop', 'Bunnyhop'], ['surf', 'Surf']].map(room)); $('#walls').append(room(['chat', 'Consultant']), room(['drawing', 'Drawing board']), this.rooms);
    // On the window rather than the reader: flipping replaces the button you clicked, and the reader would stop hearing keys.
    addEventListener('keydown', e => { const n = { ArrowRight: 1, ArrowLeft: -1 }[e.code]; if (!n || !d.open || this.open?.type !== 'shot' || e.ctrlKey || e.metaKey || e.altKey) return; e.preventDefault(); this.flip(n); });
  }

  /** A click is lost if its button is swapped for a new one between pressing and letting go, so redraws wait for you. */
  later(name, draw) { const wait = Date.now() - this.pressed < 5000; if (wait) this.waiting.set(name, draw); return wait; }

  floors(all, current) {
    if (this.later('floors', () => this.floors(all, current))) return;
    swap($('#floors'), all.map(f => { const busy = f.agents.filter(a => !['done', 'failed', 'idle'].includes(a.status)).length, need = [f.main, ...f.agents].some(p => p.status === 'needs-you'), free = ['idle', 'failed'].includes(f.main.status) && !busy, quiet = !free && !f.ended && Date.now() - f.seenAt > 600_000;
      return el('button.floor', { type: 'button', 'data-k': f.id, 'aria-pressed': String(f.id === current?.id), onclick: () => this.go.floor(f.id) }, el('b', null, String(f.floor)), el('span', null, f.project, f.demo ? ' (demo)' : ''), el(`i${need ? '.need' : ''}`, null, f.waiting ? 'Waiting for Claude' : need ? 'Needs you' : f.ended ? 'Closed' : quiet ? `Quiet for ${ago(f.seenAt)}` : busy ? `${busy + 1} working` : free ? 'Free' : 'Working')); }));
    $('#empty').hidden = all.length > 0; $('#pass').hidden = !all.length;
  }

  /** On a floor that Claude hasn't connected from yet: what to do next, and the buttons to do it with. */
  waits(f) {
    if (this.later('waits', () => this.waits(f))) return; const box = $('#waiting'), w = f?.waiting; this.on = f; box.hidden = !w; if (!w) { this.stuck = null; box.replaceChildren(); return; }
    if (this.stuck?.id !== f.id) this.stuck = { id: f.id, why: '' }; const at = this.stuck, act = (name, body, strong = '') => el(`button${strong}`, { type: 'button', 'data-k': name, disabled: !!at.busy, onclick: async () => { Object.assign(at, { busy: true, why: '' }); this.waits(this.on); const r = await this.go.waiting({ ...body, floor: f.id }); at.busy = false; at.why = r.why || ''; if (this.on?.id === f.id) this.waits(this.on); } }, name);
    swap(box, [el('p', null, w.text), at.why && at.why !== w.text && el('p.bad', null, at.why), el('div', null, act('Open in VS Code', { do: 'code' }, '.strong'), w.step === 'open' && act('Start Claude', { do: 'code', start: true }), act('Hide this floor', { do: 'hide' }))].filter(Boolean));
  }

  staff(f) {
    this.waits(f);
    if (this.later('staff', () => this.staff(f))) return;
    const rows = [f.main, ...f.agents].map(p => el(`button.who${p.status === 'needs-you' ? '.need' : ''}${['done', 'failed'].includes(p.status) ? '.over' : ''}`, { type: 'button', 'data-k': p.id, onclick: () => this.go.person(p.id) }, face(p, 34), el('span', null, el('b', null, p.name), el('small', null, line(p)))));
    swap($('#staff'), f.waiting ? [] : rows); $('#to-shots').textContent = `Screenshots${f.shots?.length ? ` (${f.shots.length})` : ''}`;
    const asking = [f.main, ...f.agents].find(p => p.status === 'needs-you'), key = asking ? `${asking.id}:${asking.ask?.text}` : ''; if (key !== this.asked) { this.asked = key; $('#alert').replaceChildren(...(asking ? [el('button', { type: 'button', onclick: () => this.go.person(asking.id) }, face(asking, 34), el('span', null, el('b', null, `${asking.name} needs you`), el('small', null, asking.ask?.text || '')))] : [])); }
    document.title = `${asking ? '(!) ' : ''}Claude’s Office: ${f.project} Floor`;
  }

  status(text) { $('#lost').hidden = !text; $('#lost').textContent = text || ''; }

  show(what) { this.go.pause(); this.open = what; this.last = ''; this.fill(this.f, true); if (!$('#reader').open) $('#reader').showModal(); $('#reader .body').scrollTop = 0; }

  /** Redraws the reader, but only when what it shows has changed, and without losing your place. */
  fill(f, now = false) {
    this.f = f; if (!this.open || (!now && this.later('reader', () => this.fill(this.f)))) return; const o = this.open, body = $('#reader .body');
    if (!['keys', 'usage', 'theme', 'scenery'].includes(o.type) && !f) return;
    const p = o.type === 'person' ? everyone(f)[o.id] : null; if (o.type === 'person' && !p) { $('#reader').close(); return; }
    if (o.type === 'letters') this.getMail(f);
    const key = JSON.stringify(o.type === 'letters' ? [o.to, this.mail?.floor === f.id && this.mail.stamp, [...this.wide]] : o.type === 'person' ? [p, Math.floor(Date.now() / 10_000), f.shots?.length, p.id === 'main' && f.letters] : o.type === 'keys' ? 0 : o.type === 'theme' ? theme().id : o.type === 'scenery' ? view()?.id || '' : o.type === 'usage' ? [this.limits, Math.floor(Date.now() / 60_000)] : o.type === 'shot' || o.id === 'shots' ? [o.id, (f.shots || []).map(s => s.id), photographers(f).map(([p]) => p.name)] : [o.id, this.level, f.board, f.c4, f.messages, f.main.label, f.agents.map(a => [a.label, a.now, a.ask])]); if (key === this.last) return; this.last = key;
    const top = body.scrollTop, held = document.activeElement?.closest?.('#reader .body [data-k]')?.dataset.k, opened = new Set([...body.querySelectorAll('details[open]')].map(d => d.dataset.k));
    const [title, kids] = o.type === 'person' ? this.person(p, f) : o.type === 'keys' ? this.keys() : o.type === 'theme' ? this.themes() : o.type === 'scenery' ? this.scenery() : o.type === 'usage' ? this.usagePage() : o.type === 'letters' ? this.letters(f, o.to) : o.type === 'shot' ? this.shot(f, o.id) : o.id === 'shots' ? this.shots(f) : this[{ kanban: 'kanban', team: 'team', messages: 'messages' }[o.id] || 'c4'](f, o.id);
    $('#reader h2').replaceChildren(...[].concat(title)); body.replaceChildren(...kids.flat().filter(Boolean)); for (const d of body.querySelectorAll('details')) if (opened.has(d.dataset.k)) d.open = true; body.scrollTop = top; if (held) body.querySelector(`[data-k="${CSS.escape(held)}"]`)?.focus({ preventScroll: true }); $('#reader').classList.toggle('steady', o.type === 'shot');
  }

  /** The menu on the button by the door. A new theme turns up here by itself once it is in the list in theme.js. */
  themes() {
    const pick = t => { $('#reader').close(); this.go.theme(t); };
    return ['Choose a theme', [el('div.themes', null, THEMES.map(t => { const on = t === theme(); return el('button.theme', { type: 'button', 'data-k': t.id, 'aria-pressed': String(on), autofocus: on, onclick: () => pick(t) }, swatch(t.look), el('b', null, t.name, on && el('i', null, 'On now')), el('small', null, t.about)); }))]];
  }

  /** The other rooms are only listed once you are through the double doors. */
  beyond(yes) { if (this.rooms.hidden === yes) this.rooms.hidden = !yes; }

  /** The menu on the tablet: the kinds of scenery, then every view of the kind you have on. */
  scenery() {
    const on = view(), kind = kindOf(on), pic = id => el('img', { src: small(id), alt: '', loading: 'lazy' }), done = go => () => { $('#reader').close(); go(); };
    const link = el('a', { href: 'https://polyhaven.com', target: '_blank', rel: 'noopener noreferrer' }, 'Poly Haven');
    const own = el('button.theme', { type: 'button', 'data-k': 'own', 'aria-pressed': String(!on), autofocus: !on, onclick: done(() => this.go.view('')) }, el('b', null, 'The theme’s own', !on && el('i', null, 'On now')), el('small', null, 'Drawn, so there is nothing to fetch.'));
    return ['Choose the view', [el('div.themes', null, own, KINDS.map(k => el('button.theme', { type: 'button', 'data-k': k.id, 'aria-pressed': String(k === kind), autofocus: k === kind, onclick: done(() => this.go.scenery(k.id)) }, pic(k === kind ? on.id : k.views[0][0]), el('b', null, k.name, k === kind && el('i', null, 'On now')), el('small', null, k === kind ? 'Press again for the next one.' : `${k.views.length} views`)))),
      kind && el('h3.more-views', null, `${kind.name} views`), kind && el('div.themes', null, kind.views.map(([id, name, by]) => el('button.theme', { type: 'button', 'data-k': id, 'aria-pressed': String(id === on.id), onclick: done(() => this.go.view(id)) }, pic(id), el('b', null, name, id === on.id && el('i', null, 'On now')), el('small', null, `Photo by ${by}`)))),
      el('p.soft', null, 'Real places, photographed all the way round. They come from ', link, ', a free collection. Each is fetched the first time you pick it, then kept on this computer.')]];
  }

  /** Your limits have changed. */
  usage(limits) { this.limits = limits; if (this.open?.type === 'usage') this.fill(this.f); }

  usagePage() {
    const row = (l, name, day) => { if (!l) return null; const late = l.resets && l.resets < Date.now(), day_ = day && l.resets ? `${new Date(l.resets).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })}, ` : ''; return el('section.now', null, el('h3', null, name), el('p', null, late ? 'It has reset since the last reading' : `${Math.round(l.used)}% used`), el('p.soft', null, l.resets ? `${late ? 'Reset' : 'Resets'} at ${day_}${clock(l.resets)}. ` : '', `Last reading at ${clock(l.at)}.`)); };
    const five = row(this.limits?.five_hour, '5-hour limit', false), week = row(this.limits?.seven_day, 'Weekly limit', true);
    return ['Your usage limits', [five, week, !five && el('section', null, el('p', null, 'No reading yet.'), el('p.soft', null, 'Claude Code only shares this number with a mod. The office comes with one, in mods/office-link, and README.md says how to switch it on. If you run into your limit, the clock goes to 100% by itself.'))]];
  }

  person(p, f) {
    if (f.waiting) return [[face(p, 46), el('span', null, p.name, el('small', null, 'Waiting for Claude'))], [el('section.now', null, el('h3', null, 'He hasn’t connected yet'), el('p', null, f.waiting.text)), el('p.soft', null, 'The buttons are on the card in the corner.')]];
    const main = p.id === 'main', over = ['done', 'failed'].includes(p.status), mine = (f.shots || []).filter(s => s.who === p.id), sent = (f.shots || []).filter(s => main && p.tags?.some(t => t.shot === s.id));
    return [[face(p, 46), el('span', null, p.name, el('small', null, [main ? p.role : `${p.role} in ${DEPTS[p.dept]?.name || 'the lobby'}`, p.model].filter(Boolean).join(', ')))], [
      main && el('div.tabs', null, el('button.strong', { type: 'button', onclick: () => { $('#reader').close(); this.go.talk(); } }, 'Talk to Claude'), el('button', { type: 'button', 'data-k': 'letters', onclick: () => this.show({ type: 'letters', to: 'all' }) }, `Agent messages${f.letters ? ` (${f.letters})` : ''}`)),
      el('section', null, el('h3', null, main ? 'Your request' : 'The job'), el(`p${main ? '.pre' : ''}`, null, p.job || 'Nothing yet.'), main && chips(p.tags?.filter(t => !t.shot)), main && sent.length > 0 && this.gallery(sent), !main && p.prompt && p.prompt !== p.job && el('details', { 'data-k': 'brief' }, el('summary', null, 'Read the full brief'), el('p.pre', null, p.prompt))),
      p.status === 'needs-you' ? el('section.now.need', null, el('h3', null, 'Needs you'), el('p', null, p.ask?.text), p.ask?.detail && el('pre', null, p.ask.detail), el('p.soft', null, 'Answer in your Claude session.'))
        : p.now ? el('section.now', null, el('h3', null, 'Right now'), el('p', null, p.now.text, el('span.soft', null, ` for ${ago(p.now.t)}`)), p.now.detail && el('pre', null, p.now.detail)) : !over && el('section.now', null, el('h3', null, 'Right now'), el('p', null, p.ask?.text || p.label)),
      p.saying && !over && !(main && p.result?.startsWith(p.saying.replace(/…$/, ''))) && el('section', null, el('h3', null, 'Last thing it said'), el('p.pre', null, p.saying)),
      p.limit && el('section.now.broke', null, el('h3', null, 'Out of tokens'), el('p', null, '“Please, sir, may I have some more… tokens?”'), el('p.soft', null, `${p.limit.until ? `Your limit resets at ${p.limit.until}` : 'Your usage limit has been reached'}. ${main ? 'After that, send your message again.' : 'After that, ask Claude to pick this job up again.'}`), el('details', { 'data-k': 'why' }, el('summary', null, 'What the error said'), el('p.pre', null, main ? p.ask?.detail : p.result))),
      main && p.status === 'failed' && !p.limit && p.ask && el('section', null, el('h3', null, 'Why it stopped'), el('p.pre', null, p.ask.detail || p.ask.text)),
      p.result && (main || (over && !p.limit)) && el('section', null, el('h3', null, main ? 'Last reply to you' : p.status === 'failed' ? 'Why it stopped' : 'What it reported'), el('p.pre', null, p.result)),
      mine.length > 0 && el('section', null, el('h3', null, `Screenshots (${mine.length})`), this.gallery(mine)),
      p.steps?.length > 0 && el('section', null, el('h3', null, `Latest steps (${p.count} in total)`), el('ol.steps', null, p.steps.map(s => el(`li${s.ok ? '' : '.bad'}`, null, el('span', null, s.text, s.err && el('em', null, s.err)), el('time', null, `${when(s.t)}${took(s.ms) ? `, ${took(s.ms)}` : ''}`))))),
      p.files?.length > 0 && el('section', null, el('h3', null, 'Files changed'), el('ul.files', null, p.files.map(x => el('li', null, x)))),
    ]];
  }

  /** Fetches Claude's messages. They can be long, so they only travel when someone is reading them. */
  getMail(f) {
    if (this.mail?.from === f) return; // nothing has happened since
    if (this.fetching || (this.mail?.floor === f.id && Date.now() - this.mail.at < 1500)) { this.mailTimer ||= setTimeout(() => { this.mailTimer = null; if (this.open?.type === 'letters') this.getMail(this.f); }, 1600); return; }
    this.fetching = fetch(`/api/letters/${f.id}`).then(r => (r.ok ? r.json() : { people: [], list: [], old: true })).then(data => {
      this.mail = { floor: f.id, from: f, at: Date.now(), data, stamp: JSON.stringify([data.list[0]?.id, data.list[0]?.text.length, data.people.map(p => [p.key, p.name, p.count])]) }; if (this.open?.type === 'letters') this.fill(this.f);
    }).catch(() => {}).finally(() => { this.fetching = null; });
  }

  letters(f, to) {
    const mail = this.mail?.floor === f.id && this.mail.data; if (!mail) return ['Agent messages', [el('p.soft', null, 'Fetching them…')]];
    if (!mail.list.length) return ['Agent messages', [el('p.soft', null, mail.old ? 'This needs the updated office, which opens with your next message in a hooked-in session.' : 'Claude hasn’t written to anyone yet. What it tells you, itself and its agents appears here.')]];
    const people = Object.fromEntries(mail.people.map(p => [p.key, p])), me = f.main, pick = people[to] ? to : 'all', called = p => (p.key === 'you' ? 'you' : p.key === 'self' ? 'itself' : p.name || 'an earlier agent'), look = (p, size) => (p.key === 'you' ? you(size) : face(p.key === 'self' ? me : { id: p.key, dept: p.dept, desk: p.desk, status: p.status }, size));
    const row = (key, name, count, job, who) => el('button.who', { type: 'button', 'data-k': `to-${key}`, 'aria-pressed': String(key === pick), onclick: () => this.show({ type: 'letters', to: key }) }, who, el('span', null, el('b', null, name, el('i', null, String(count))), job && el('small', null, job)));
    const kinds = { reply: 'Reply', question: 'Question', brief: 'Job', more: 'Follow-up', thought: 'Thinking', reminder: 'Reminder' };
    return ['Agent messages', [el('div.mail', null,
      el('nav.to', { 'aria-label': 'Who the messages are to' }, row('all', 'Everyone', mail.list.length, 'Newest first'), mail.people.map(p => { const name = called(p); return row(p.key, name[0].toUpperCase() + name.slice(1), p.count, p.key === 'you' ? 'Its replies and questions' : p.key === 'self' ? 'What it says as it works' : p.job, look(p, 34)); })),
      el('div.letters', null, mail.list.filter(m => pick === 'all' || m.to === pick).map(m => {
        const p = people[m.to], long = m.text.length > 620, open = this.wide.has(m.id);
        return el('article', null, el('h3.by', null, look(p, 28), `To ${called(p)}`, el('time', null, [kinds[m.kind], when(m.t)].filter(Boolean).join(', '))), m.title && el('p', null, el('b', null, m.title)), el(`p.pre${long && !open ? '.short' : ''}`, null, m.text),
          long && el('button.more', { type: 'button', 'data-k': `more-${m.id}`, 'aria-expanded': String(open), onclick: () => { if (open) this.wide.delete(m.id); else this.wide.add(m.id); this.fill(this.f); } }, open ? 'Show less' : 'Read it all'));
      })))]];
  }

  gallery(list) { return el('div.shots', null, list.map(s => el('button.shot', { type: 'button', title: s.from || s.name, onclick: () => this.show({ type: 'shot', id: s.id }) }, el('img', { src: s.url, alt: s.name, loading: 'lazy' }), el('span', null, s.name, el('time', null, when(s.t)))))); }

  shots(f) {
    const all = photographers(f), none = all.filter(([, list]) => !list.length).map(([p]) => p.name);
    const sent = (f.shots || []).filter(s => s.who === 'you');
    return ['Screenshots', [...all.filter(([, list]) => list.length).map(([p, list]) => el('section', null, el('h3.by', null, face(p, 30), p.name, el('small', null, p.job && p.id !== 'main' ? p.job : '')), this.gallery(list))), sent.length > 0 && el('section', null, el('h3.by', null, you(30), 'You', el('small', null, 'Sent to Claude from here')), this.gallery(sent)), (f.shots || []).length ? none.length > 0 && el('p.soft', null, `No pictures yet from ${none.join(', ')}.`) : el('p.soft', null, 'A picture appears here when Claude or an agent takes a screenshot, or opens one to check its work.')]];
  }

  /** Every picture in the order the wall shows them: person by person, newest first. */
  album(f) { const by = photographers(f).flatMap(([, list]) => list); return [...by, ...(f.shots || []).filter(s => !by.includes(s))]; }

  flip(n) { const all = this.album(this.f), i = all.findIndex(s => s.id === this.open?.id); if (i >= 0 && all[i + n]) this.show({ type: 'shot', id: all[i + n].id }); }

  shot(f, id) {
    const all = this.album(f), i = all.findIndex(s => s.id === id), s = all[i], p = s && everyone(f)[s.who]; if (!s) return ['Screenshots', [el('p.soft', null, 'That picture has gone.')]];
    const arrow = (n, side, name) => el(`button.arrow.${side}`, { type: 'button', 'data-k': side, disabled: !all[i + n], 'aria-label': name, title: `${name} (${side} arrow key)`, onclick: () => this.flip(n) });
    for (const near of [all[i + 1], all[i - 1]]) if (near) new Image().src = near.url; // ready before you ask for it
    return [[p && face(p, 46), el('span', null, s.name, el('small', null, `${p ? `${p.name}, ` : s.who === 'you' ? 'You, ' : ''}${when(s.t)}${s.from ? `, ${s.from}` : ''}`))].filter(Boolean), [el('div.tabs.flip', null, arrow(-1, 'left', 'Previous screenshot'), arrow(1, 'right', 'Next screenshot'), el('span.soft', null, `${i + 1} of ${all.length}`), el('button', { type: 'button', onclick: () => this.show({ type: 'board', id: 'shots' }) }, 'All screenshots')), el('a.full', { href: s.url, target: '_blank', title: 'Open at full size in a new tab' }, el('img', { src: s.url, alt: s.name }))]];
  }

  kanban(f) {
    const people = everyone(f);
    return ['Kanban', [el('div.cols', null, [['todo', 'To do'], ['doing', 'Doing'], ['you', 'Needs you'], ['done', 'Done']].map(([k, name]) => el('section', null, el('h3', null, `${name} (${f.board[k].length})`), f.board[k].map(c => { const w = people[c.who], card = el(`button.card${c.bad ? '.bad' : ''}`, { type: 'button', disabled: !w, onclick: () => this.show({ type: 'person', id: c.who }) }, el('b', null, c.title), chips(c.tags), c.note && el('small', null, c.note), w && el('i', null, face(w, 22), w.name)); card.style.borderColor = !w ? '' : w.id === 'main' ? AMBER : colorOf(w); return card; })))), !f.board.todo.length && el('p.soft', null, 'To do fills up when Claude keeps a task list. Newer models have that switched off by default; “node office.mjs tasks on” switches it on.')]];
  }

  team(f) {
    const row = p => el('tr', null, el('td', null, el('button.link', { type: 'button', onclick: () => this.show({ type: 'person', id: p.id }) }, face(p, 30), p.name)), el('td', null, p.role), el('td', null, p.job), el('td', null, p.label || (p.status === 'failed' ? 'Stopped' : 'Finished'), el('small', null, p.ask?.text || p.now?.text || (p.endedAt ? p.result : ''))), el('td', null, String(p.count)), el('td', null, ago(p.startedAt, p.endedAt || Date.now())));
    return ['Who does what', [el('div.scroll', null, el('table', null, el('thead', null, el('tr', null, ['Name', 'Role', 'Job', 'Doing', 'Steps', 'Time'].map(h => el('th', { scope: 'col' }, h)))), el('tbody', null, [f.main, ...f.agents].map(row), f.past.length > 0 && el('tr.gap', null, el('th', { colSpan: 6 }, 'Finished earlier')), f.past.map(row))))]];
  }

  messages(f) {
    const people = { ...everyone(f), you: { name: 'You' } }, list = f.messages.filter(m => m.text).slice().reverse();
    return ['Messages', list.length ? list.map(m => el('article', null, el('h3', null, `${people[m.from]?.name || m.from} to ${people[m.to]?.name || m.to}`, el('time', null, when(m.t))), el('p.pre', null, m.text), chips(m.tags), m.full && el('details', { 'data-k': m.id }, el('summary', null, 'Read the full brief'), el('p.pre', null, m.full)))) : [el('p.soft', null, 'Nothing yet.')]];
  }

  c4(f, id) {
    if (this.boardId !== id) { this.boardId = id; this.level = id; } const b = BOARDS[this.level], c = el('canvas.c4', { width: b.px[0], height: b.px[1], role: 'img', 'aria-label': `${b.name} diagram of ${f.project}` }); drawC4(c.getContext('2d'), b.px[0], b.px[1], f, this.level);
    const live = Object.entries(f.c4.live).filter(([k]) => k.startsWith(`${this.level}:`)), names = Object.fromEntries((f.c4.data[this.level]?.nodes || []).map(n => [n.id, n.name])), people = everyone(f);
    return ['C4 architecture', [el('div.tabs', { role: 'group', 'aria-label': 'C4 level' }, ['context', 'containers', 'components'].map(l => el('button', { type: 'button', 'aria-pressed': String(l === this.level), onclick: () => { this.level = l; this.last = ''; this.fill(this.f); } }, l[0].toUpperCase() + l.slice(1)))), c, live.length > 0 && el('p', null, `Being worked on now: ${live.map(([k, who]) => `${names[k.slice(this.level.length + 1)]} (${who.map(w => people[w]?.name).join(', ')})`).join('; ')}`), f.c4.problems.length > 0 && el('section.now.need', null, el('h3', null, 'Something in .office/c4.json needs fixing'), el('ul', null, f.c4.problems.map(x => el('li', null, x))))]];
  }

  keys() {
    const rows = [['W A S D', 'Walk (hold Shift to run)'], ['Mouse', 'Look around. Click the office first, and Esc lets go.'], ['Hold Ctrl', 'Get the mouse back to use the menu. Careful: Ctrl+W still closes the tab, though it asks first.'], ['Space', 'Jump. Hold it to keep hopping, and swing the mouse with A or D to build up speed.'], ['← →', 'Turn, or flip through the screenshots when one is open'], ['Scroll', 'Step forward or back'], ['Click', 'Open what the dot is on'], ['T', 'Say something to Claude'], ['1 to 9', 'Go to Claude (1) or an agent'], ['V', 'See the whole floor from above'], ['G', 'Go to the games room. Click a game to play it, and walk away to stop.'], ['Rooms', 'Walk up to the double doors and they open. Plan a project with Claude in the Consultant’s room, or walk into the Bunnyhop or Surf door: click the big screen to find maps, and walk through a portal to play one.'], ['Break room', 'Walk up to the arcade machine to play, or to the big screen to watch something. Claude can still call you over.'], ['R', 'In a map: start again'], ['B', 'In a map: go back to the rows of maps. From there, back to the corridor'], ['Shift or C', 'In a downloaded map: crouch'], ['E', 'In a downloaded map: press a button'], ['F, then G', 'In a downloaded map: F saves the spot you’re on, and G takes you back to it'], ['M', 'Switch between looking with the mouse and dragging'], ['H', 'Hide the card in the corner'], ['Esc', 'Close what you’re reading']];
    return ['Getting around', [el('dl.keys', null, rows.flatMap(([k, t]) => [el('dt', null, k), el('dd', null, t)]))]];
  }
}
