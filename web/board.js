// The drawing board's window. The master board has your ideas, and every project with its boards. Each project has one board or more: notes at the top, waiting to be split into tasks, and the tasks in five columns below.
// server/board.mjs keeps it all. Everything on it goes in as text, never HTML.
import { el, write } from './chat.js';
import { drawIdeas } from './draw.js';
import { theme } from './theme.js';

const $ = s => document.querySelector(s);
export const MASTER = 'new'; // the id of the master board
const COLUMNS = [['ideas', 'Ideas'], ['ready', 'Ready'], ['doing', 'In progress'], ['check', 'To check'], ['done', 'Done']], KINDS = { feature: 'Feature', bug: 'Bug', improvement: 'Improvement', investigate: 'Investigate', chore: 'Chore' }, WHO = { claude: 'Claude', you: 'You' };
const CLOSED = 'The office has closed. To open it again, start a Claude Code session or run node office.mjs.';
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The boards you have looked at, the latest first, so that each project opens at the one you used last. */
const recent = () => { try { const l = JSON.parse(localStorage.getItem('office-boards')); return Array.isArray(l) ? l : []; } catch { return []; } }, remember = id => { try { localStorage.setItem('office-boards', JSON.stringify([id, ...recent().filter(x => x !== id)].slice(0, 200))); } catch { /* it opens at the first board instead */ } };
const last = boards => recent().map(id => boards.find(b => b.id === id)).find(Boolean) || boards[0];

export async function ask(path, body, wait = 40_000) {
  try { const r = await fetch(`/api/board${path}`, { signal: AbortSignal.timeout(wait), ...(body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) }), data = await r.json().catch(() => null); return r.ok && data ? data : { why: data?.why || 'That didn’t work. Try again.', gone: r.status === 404 }; } catch { return { why: CLOSED }; }
}

/** What a note did by itself, in a few words. */
const told = did => did.map(d => ({ done: `Finished: ${d.title}`, doing: `Started: ${d.title}`, pause: `Paused: ${d.title}`, block: `Blocked: ${d.title} (${d.text})`, unblock: `No longer blocked: ${d.title}`, reword: `Reworded: ${d.title} is now ${d.text}`, order: `Moved: ${d.title}` }[d.what])).join('. ');

const pick = (all, value, props = {}) => { const s = el('select', props, Object.entries(all).map(([id, name]) => el('option', { value: id }, name))); s.value = value; return s; };
const field = (name, input) => el('label.field', null, el('span', null, name), input);
const area = (value, props) => { const t = el('textarea', props); t.value = value || ''; return t; }, line = (value, props) => { const i = el('input', { type: 'text', ...props }); i.value = value || ''; return i; };

export class DrawingBoard {
  /** office() gives { current, floors }. */
  constructor(go, office) {
    Object.assign(this, { go, office, list: [], all: new Map(), id: null, page: { at: 'board' }, drafts: new Map(), typed: new Map(), dirty: false, dragging: null, sure: '', key: '', painted: '', floorsKey: '', busy: false, form: '', shown: '', closing: null });
    const box = $('#drawing'); $('#drawing-close').onclick = () => this.close(); $('#drawing-master').onclick = () => this.show(MASTER); $('#drawing-pick').onchange = e => this.show(last(this.projects().find(p => p.boards[0].id === e.target.value).boards).id);
    // Keys pressed in here stay in here, so nothing walks or jumps behind it.
    box.addEventListener('keydown', e => { e.stopPropagation(); if (e.key !== 'Escape' || e.isComposing || (e.target.tagName === 'SELECT' && CSS.supports('selector(:open)') && e.target.matches(':open'))) return; e.preventDefault(); if (e.target.closest('#drawing-tabs form')) this.naming(''); else if (this.page.at === 'board') this.close(); else this.leave(); });
    addEventListener('keydown', e => { if (!this.isOpen || e.target.closest?.('#drawing, #talk, #reader') || $('#reader').open) return; if (e.key === 'Escape') { e.preventDefault(); this.close(); } e.stopImmediatePropagation(); }, true);
    $('#view').addEventListener('pointerdown', e => { if (this.isOpen && !e.button) { e.stopImmediatePropagation(); this.close(); } }, true);
    for (const s of ['#walls', '#staff', '#alert']) $(s).addEventListener('click', e => { if (this.isOpen && e.target.closest('button')) this.close(false); }, true);
    for (const s of ['#chat', '#maps']) new MutationObserver(() => { if ($(s).open && this.isOpen) $('#drawing').close(); }).observe($(s), { attributes: true, attributeFilter: ['open'] }); // one big window at a time
    setInterval(() => this.tick(), 1000);
  }

  get isOpen() { return $('#drawing').open; }
  get now() { return this.all.get(this.id); }
  /** The board you last used in the project of the floor you're on. */
  get mine() { const at = this.office().current; return last(this.list.filter(b => b.floors.includes(at?.id) || (at?.waiting && b.id.startsWith(at.waiting.project)))); }
  /** Every project, with its boards. The list has them side by side. */
  projects() { const all = []; for (const b of this.list) if (!b.master) { if (all.at(-1)?.name !== b.project) all.push({ name: b.project, boards: [] }); all.at(-1).boards.push(b); } return all; }

  async open(id = null, idea = null) {
    if ($('#chat').open) window.office?.chat.close(false); if ($('#maps').open) window.office?.maps.close(false);
    if (!this.isOpen) { this.go.pause(); this.say(''); $('#drawing').show(); $('#drawing .sheet').focus({ preventScroll: true }); }
    const at = this.office().current?.id, stay = this.dirty && this.floor === at && this.id; this.floor = at; // a page you were changing is still there, unless you have been to another floor
    await this.refresh(); const has = x => this.list.some(b => b.id === x); if (id && this.list.length && !has(id)) { await this.show(MASTER); this.say('That board has been deleted, so this is the master board.'); return; }
    this.show(id || (stay && has(stay) ? stay : (this.mine || this.list[0])?.id), idea);
  }
  close(resume = true) { if (!this.isOpen) return; this.dragging = null; $('#drawing').close(); $('#view').focus({ preventScroll: true }); if (resume) this.go.resume(); }

  async refresh() { const r = await ask(''); if (r.why) { this.say(r.why); return; } this.list = r.boards; this.choices(); if (this.id === MASTER) this.draw(); }
  choices() {
    const b = this.list.find(x => x.id === this.id), all = this.projects(), own = all.find(p => p.boards.includes(b)), s = $('#drawing-pick'), key = JSON.stringify([this.list.map(x => [x.id, x.project, x.title, x.tasks]), this.id]);
    if (key !== this.chosen) {
      this.chosen = key; for (const [e, now] of [[$('#drawing-master'), b?.master], [s, own]]) if (now) e.setAttribute('aria-current', 'true'); else e.removeAttribute('aria-current'); $('#drawing-projects').hidden = !all.length;
      s.replaceChildren(...(own ? [] : [el('option', { value: '', disabled: true }, 'Open a project')]), ...all.map(p => { const n = p.boards.reduce((x, y) => x + y.tasks, 0); return el('option', { value: p.boards[0].id }, n ? `${p.name} (${n})` : p.name); })); s.value = own?.boards[0].id || '';
    }
    this.tabs(b, own);
  }

  /** The boards in the project you're in. The form for a new one, or for a new name, opens beside them and is left alone while you type. */
  tabs(b, own) {
    const nav = $('#drawing-tabs'), form = `${this.id} ${this.form}`, key = JSON.stringify([own?.boards.map(x => [x.id, x.title, x.tasks]), form]); nav.hidden = !own; if (key === this.shown || (own && this.form && nav.dataset.form === form)) return; this.shown = key; nav.dataset.form = form;
    const held = nav.contains(document.activeElement) && document.activeElement.dataset.k, button = (name, k, act, kind = '') => el(`button${kind}`, { type: 'button', 'data-k': k, onclick: act }, name); if (!own) { nav.replaceChildren(); return; }
    const name = this.form && line(this.form === 'name' ? b.title : '', { maxlength: '40', 'aria-label': this.form === 'name' ? 'Name of this board' : 'Name of the new board', placeholder: 'Name, such as Phone app' }), save = this.form && el('button.strong', { type: 'submit' }, this.form === 'name' ? 'Save name' : 'Add board'); if (name) { const can = () => { save.disabled = !name.value.trim(); }; name.addEventListener('input', can); can(); }
    nav.replaceChildren(...own.boards.map(x => { const t = button(x.title, `tab ${x.id}`, () => this.show(x.id), '.tab'); if (x === b) t.setAttribute('aria-current', 'true'); if (x.tasks) t.append(' ', el('small', null, `(${x.tasks})`)); return t; }), ...(!this.form ? [button('New board', 'new board', () => this.naming('new')), button('Rename or delete', 'name board', () => this.naming('name'), '.faint')]
      : [el('form', { onsubmit: e => { e.preventDefault(); if (name.value.trim()) this.saveName(name.value.trim()); } }, name, save, button('Cancel', 'cancel', () => this.naming('')), this.form === 'name' && button('Delete this board', 'delete board', e => this.scrap(b, own, e.target), '.risky'))]));
    if (held) nav.querySelector(`[data-k="${CSS.escape(held)}"]`)?.focus({ preventScroll: true });
  }
  /** Opens the form beside the tabs, or closes it again. */
  naming(form) { const was = this.form; this.form = form; this.sure = ''; this.say(''); this.choices(); if (form) $('#drawing-tabs input').select(); else $(`#drawing-tabs [data-k="${was} board"]`)?.focus({ preventScroll: true }); }
  async saveName(title) {
    const old = this.form === 'name', r = await this.do(old ? 'rename' : 'open', { title }); if (!r) { $('#drawing-tabs input')?.focus(); return; } this.form = ''; await this.refresh(); if (!old) await this.show(r.board); this.tell(old ? 'Renamed.' : `${title} has been added.`); $('#drawing-tabs [aria-current]')?.focus({ preventScroll: true });
  }
  /** Deletes this board. The first click says what would go with it. */
  async scrap(b, own, button) {
    const now = this.now, n = now?.tasks.filter(t => t.state !== 'done').length || 0, notes = now?.ideas.filter(i => !['sorted', 'moved'].includes(i.state)).length || 0, words = n || notes ? `Sure? ${[n && count(n, 'task'), notes && count(notes, 'note')].filter(Boolean).join(' and ')} will go too` : 'Sure? It can’t be brought back'; if (this.sure !== words) { this.sure = words; button.textContent = words; button.classList.add('sure'); return; }
    if (this.busy) return; this.busy = true; this.closing = b.id; this.say(''); const r = await ask('', { do: 'close', board: b.id, sure: n + notes > 0 }); this.busy = false; if (r.why) { this.closing = null; this.sure = ''; button.textContent = 'Delete this board'; button.classList.remove('sure'); this.say(r.why); this.fetch(b.id); return; }
    await this.gone(b.id, own.boards); this.closing = null; this.tell(`${b.title} has been deleted.`); $('#drawing-tabs [aria-current], #drawing-master[aria-current]')?.focus({ preventScroll: true });
  }
  /** The board you were on has gone, so on to another in the same project, or else the master board. */
  async gone(id, boards) { const words = this.typed.get(id); this.typed.delete(id); this.all.delete(id); Object.assign(this, { id: null, dragging: null, page: { at: 'board' }, dirty: false, form: '' }); await this.refresh(); this.fetch(MASTER); if (this.id) return; const left = this.list.filter(b => !b.master && (boards.some(x => x.id === b.id) || id.startsWith(b.id))); const to = left.length ? last(left).id : MASTER; if (words?.trim() && !this.typed.get(to)?.trim()) this.typed.set(to, words); await this.show(to); }
  async fetch(id) { const b = await ask(`/${encodeURIComponent(id)}`); if (b.gone) { this.hear({ id, deleted: true }); return; } if (!b.why) { this.take(b); if (id === this.id) this.draw(); } }

  async show(id, idea = null) {
    if (!id) { this.draw(true); return; } const other = id !== this.id; this.id = id; if (other) this.dragging = null; if (other || idea) { this.page = { at: 'board' }; this.dirty = false; this.sure = ''; this.form = ''; this.say(''); } if (id !== MASTER) remember(id);
    this.choices(); this.draw(true); const r = await ask(`/${encodeURIComponent(id)}`); if (r.gone && id !== MASTER) { if (id === this.id) { this.all.delete(id); await this.show(MASTER); this.say('That board has been deleted, so this is the master board.'); this.refresh(); } return; } if (r.why) { this.say(r.why); return; } this.take(r); if (id !== this.id) return;
    if (other) $('#drawing-main').scrollTop = 0; if (this.isOpen && document.activeElement === document.body) $('#drawing .sheet').focus({ preventScroll: true }); /* what you clicked has gone */ const i = idea && r.ideas.find(x => x.id === idea); if (i?.make || i?.state === 'moved') this.draw(true); else if (i) this.turn(i.state === 'check' ? { at: 'split', id: idea } : { at: 'idea', id: idea }); else this.draw(true);
  }
  take(b) { const old = this.all.get(b.id); if (!old || b.rev >= old.rev || (b.made || 0) > (old.made || 0)) this.all.set(b.id, b); }
  /** The office was out of reach for a while, so whatever is here may be old. */
  again() { for (const b of this.all.values()) b.rev = -1; this.refresh(); this.fetch(MASTER); if (this.id && this.id !== MASTER) this.fetch(this.id); }

  /** The office says a board has changed, or has been deleted. */
  hear(b) {
    if (!b?.id) return; if (b.deleted) { if (this.closing === b.id) return; if (this.isOpen && this.id === b.id) { this.gone(b.id, this.projects().find(p => p.boards.some(x => x.id === b.id))?.boards || []).then(() => this.say('That board has been deleted.')); return; } this.all.delete(b.id); if (this.id === b.id) this.id = null; this.refresh(); this.fetch(MASTER); return; }
    this.take(b); if (this.isOpen && b.id === this.id) this.draw(); const l = this.list.find(x => x.id === b.id); if (!l || (l.title || '') !== (b.title || '')) { this.refresh(); return; } l.tasks = b.tasks.filter(t => t.state !== 'done').length; this.choices(); if (this.id === MASTER && b.id !== MASTER) this.draw();
  }

  /** Does something to a board, then shows how it went. Tasks on different boards can have the same id, so each page and card says which board it is on: you may have opened another by now. */
  async do(what, more = {}) {
    const board = more.board || this.id; if (this.busy) return null; this.busy = true; this.say(''); const r = await ask('', { ...more, do: what, board }, what === 'scrap' ? 150_000 : 40_000); this.busy = false; if (r.why) { this.say(r.why); return null; }
    const b = await ask(`/${encodeURIComponent(r.board || board)}`); if (!b.why) this.take(b); this.sure = ''; return r;
  }
  say(text) { const n = $('#drawing-note'); n.textContent = text; n.hidden = !text; }
  tell(text) { $('#drawing-status').textContent = text; }
  /** Turns to a page. Does nothing if you have left the board it is for. */
  turn(page, board = this.id) { if (board !== this.id) return; this.page = page; this.dirty = false; this.sure = ''; this.say(''); this.draw(true); $('#drawing-main').scrollTop = 0; $('#drawing-main :is(h3, textarea)')?.focus({ preventScroll: true }); }
  leave(board = this.id) { if (board !== this.id) return; const { id, from } = this.page; this.turn(from && this.now?.ideas.some(i => i.id === from) ? { at: 'idea', id: from } : { at: 'board' }); $(`#drawing [data-k="${CSS.escape(id || '')}"]`)?.focus({ preventScroll: true }); }

  sessions() { return this.office().floors.filter(f => !f.ended && !f.demo && !f.waiting && f.talk?.when !== 'script'); }
  /** Is Claude at work in the project that a board is in? */
  there(board) { return !!this.list.find(b => b.id === board)?.floors.length; }
  /** Opens a project in VS Code. Its floor is in the list from then on, waiting for Claude. */
  code(board, kind = '') { return el(`button${kind}`, { type: 'button', 'data-k': `code ${board}`, onclick: async e => { e.target.disabled = true; if (await this.do('code', { board })) this.tell('Opening in VS Code. Its floor is in the list.'); e.target.disabled = false; this.draw(true); } }, 'Open in VS Code'); }
  /** A session working in this project, the one you're on if it is. */
  worker() { const here = this.list.find(b => b.id === this.id)?.floors || [], all = this.sessions().filter(f => here.includes(f.id)), at = this.office().current?.id; return all.find(f => f.id === at) || all[0] || null; }

  tick() {
    const key = JSON.stringify(this.office().floors.map(f => [f.id, f.ended])); if (key !== this.floorsKey) { this.floorsKey = key; this.refresh().then(() => { if (!this.all.has(MASTER)) this.fetch(MASTER); if (this.isOpen) this.draw(); }); }
  }
  /** Draws the master board on the wall, when there is news. `wall` is a sheet, and there's a new one with each theme. */
  hang(wall) {
    const now = performance.now(); if (!wall || (wall === this.wall && now - (this.hung || 0) < 500)) return; this.hung = now; const b = this.all.get(MASTER), key = JSON.stringify([theme().id, b?.rev]);
    if (wall === this.wall && key === this.painted) return; this.wall = wall; this.painted = key; wall.paint((c, W, H) => drawIdeas(c, W, H, b));
  }

  // ---------------------------------------------------------------- drawing it

  draw(now = false) {
    if (!this.isOpen || this.dragging) return; const b = this.now, main = $('#drawing-main'), { at, id } = this.page; $('#drawing').dataset.page = at;
    if (!b) { main.replaceChildren(el('p.quiet', null, 'Opening the board')); this.key = ''; return; }
    if (at === 'board') { if (b.id === MASTER) this.master(b, main); else this.front(b, main); return; }
    const thing = (at === 'task' ? b.tasks : b.ideas).find(x => x.id === id); if (at !== 'new' && !thing) { this.turn({ at: 'board' }); return; } if ((at === 'split' && thing.state !== 'check') || (at === 'make' && (b.id !== MASTER || thing.make || thing.started)) || (at === 'scrap' && !thing.started)) { this.turn({ at: 'board' }); return; }
    const key = JSON.stringify([at, id, thing, this.worker()?.id, thing?.started && this.there(thing.started.board)]); if (!now && (this.dirty || key === this.key)) return; this.key = key; // never pulls a page from under you while you're changing it
    main.replaceChildren(at === 'split' ? this.split(b, thing) : at === 'make' ? this.make(b, thing) : at === 'scrap' ? this.scrapping(b, thing) : at === 'idea' ? this.idea(b, thing) : this.task(b, thing));
  }

  /** The box you write in. `more` goes under its button. */
  writing(placeholder, name, more = null) {
    const text = area(this.typed.get(this.id), { rows: '2', maxlength: '16000', 'aria-label': 'New note', placeholder }), add = el('button.strong', { type: 'submit' }, name); text.addEventListener('input', () => { this.typed.set(this.id, text.value); add.disabled = !text.value.trim(); }); add.disabled = !text.value.trim();
    const form = el('form', { onsubmit: async e => { e.preventDefault(); const words = text.value.trim(); const at = this.id; if (!words || this.busy) return; add.disabled = true; if (await this.do('add', { text: words })) { if (this.typed.get(at)?.trim() === words) { this.typed.delete(at); if (at === this.id) text.value = ''; } this.tell('Added. Claude is sorting it.'); this.draw(true); } add.disabled = !text.value.trim(); text.focus(); } }, text, el('div', null, add, more));
    text.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } }); form.dataset.board = this.id; return form;
  }
  /** The box stays when you go to another board, but what you were writing belongs to the one you wrote it on. */
  swap(main) { const form = main.querySelector('.front > form'), text = form.querySelector('textarea'); if (form.dataset.board === this.id) return; form.dataset.board = this.id; text.value = this.typed.get(this.id) || ''; form.querySelector('[type=submit]').disabled = !text.value.trim(); }

  /** The master board: your ideas, then every project with its boards. */
  master(b, main) {
    this.key = ''; if (main.firstChild?.dataset?.front !== 'master') main.replaceChildren(el('div.front.master', { 'data-front': 'master' }, this.writing('What do you want to make? Write down one idea, or several at once.', 'Add idea'), ['Ideas', 'Tasks without an idea', 'Projects'].map((name, n) => el('section', { 'aria-label': name }, el('h3', null, name), el('p.quiet', null, ['No ideas yet. Write one above, or ask the Consultant to put one up.', '', 'No projects yet. Press Create project on an idea, or start Claude Code in a folder you have.'][n]), el(`ul.${['notes.cards', 'plain', 'homes'][n]}`)))));
    this.swap(main); const held = main.contains(document.activeElement) && document.activeElement.dataset.k, new_ = b.ideas.slice().reverse(), open = new_.filter(i => !i.started), begun = new_.filter(i => i.started), loose = b.tasks.filter(t => !b.ideas.some(i => i.id === t.idea)), all = this.projects(), lost = begun.filter(i => !all.some(p => p.boards.some(x => x.id === i.started.board)));
    const button = (words, k, act, kind = '') => el(`button${kind}`, { type: 'button', 'data-k': k, onclick: act }, words), from = i => button(`From your idea: ${i.title}`, i.id, () => this.turn({ at: 'idea', id: i.id }), '.link'), scrap = i => i && button('Delete project', `scrap ${i.id}`, () => this.turn({ at: 'scrap', id: i.id }), '.risky');
    [open.map(i => this.noteRow(i)), loose.map(t => el('li', null, button(t.title, t.id, () => this.turn({ at: 'task', id: t.id })))),
      [...all.map(p => el('li', null, el('div', null, el('b', null, p.name), begun.filter(i => p.boards.some(x => x.id === i.started.board)).map(from)), el('div.set', null, p.boards.map(x => { const o = button(x.title, `to ${x.id}`, () => this.show(x.id)); o.setAttribute('aria-label', `Open ${p.name}, ${x.title}${x.tasks ? `, ${count(x.tasks, 'task')}` : ''}`); if (x.tasks) o.append(' ', el('small', null, count(x.tasks, 'task'))); return o; }), !p.boards[0].floors.length && this.code(p.boards[0].id)), scrap(begun.find(i => p.boards.some(x => x.id === i.started.board))))), ...lost.map(i => el('li', null, el('div', null, el('b', null, i.started.name), from(i)), el('small', null, 'Its boards have been deleted'), scrap(i)))],
    ].forEach((rows, n) => { const part = main.querySelectorAll('section')[n]; part.querySelector('ul').replaceChildren(...rows); part.querySelector('p').hidden = rows.length > 0; part.hidden = n === 1 && !rows.length; });
    if (held) main.querySelector(`[data-k="${CSS.escape(held)}"]`)?.focus({ preventScroll: true });
  }

  front(b, main) {
    this.key = ''; if (main.firstChild?.dataset?.front !== 'project') {
      const form = this.writing('What have you done, what are you doing, or what needs doing?', 'Add and sort', el('div.pair', null, el('button', { type: 'button', onclick: () => this.turn({ at: 'new' }) }, 'Add a task'), el('button', { type: 'button', title: 'Finds jobs buried in the notes, spots doubles and suggests an order', onclick: async () => { if (await this.do('tidy')) this.tell('Claude is looking through the board.'); this.draw(true); } }, 'Tidy up')));
      main.replaceChildren(el('div.front', { 'data-front': 'project' }, form, el('ul.notes'), el('div.columns', null, COLUMNS.map(([key, name]) => { const col = el(`section`, { 'data-col': key, 'aria-label': name }, el('h3', null, name, ' ', el('small')), el('ul')); this.drops(col, key); return col; })), el('details.kept', null, el('summary', null, 'Earlier notes'), el('ul'))));
    }
    this.swap(main); const held = main.contains(document.activeElement) && document.activeElement.dataset.k, open = b.ideas.filter(i => i.state !== 'sorted' || i.make || (!i.seen && (i.did?.length || i.left?.length || i.to || i.tidy)) || !(i.seen || b.tasks.some(t => t.idea === i.id))), kept = b.ideas.filter(i => !open.includes(i));
    main.querySelector('.notes').replaceChildren(...open.map(i => this.noteRow(i)));
    for (const [key] of COLUMNS) { const col = main.querySelector(`[data-col="${key}"]`), all = b.tasks.filter(t => t.state === key); col.querySelector('small').textContent = all.length; const ul = col.querySelector('ul'), at = ul.scrollTop; ul.replaceChildren(...(key === 'done' ? all.slice().reverse() : all).map(t => this.card(b, t))); ul.scrollTop = at; }
    const old = main.querySelector('.kept'); old.hidden = !kept.length; old.querySelector('ul').replaceChildren(...kept.map(i => el('li', null, el('button', { type: 'button', 'data-k': i.id, onclick: () => this.turn({ at: 'idea', id: i.id }) }, i.title), el('small', null, i.did?.length ? told(i.did) : count(b.tasks.filter(t => t.idea === i.id).length, 'task')))));
    if (held) main.querySelector(`[data-k="${CSS.escape(held)}"]`)?.focus({ preventScroll: true });
  }

  noteRow(i) {
    const board = this.id, k = i.state, fresh = !i.seen, did = fresh && i.did?.length ? `${told(i.did)}.` : '', left = fresh && i.left?.length ? `Left alone, because you changed it meanwhile: ${i.left.join('; ')}.` : '', to = fresh && i.to?.length ? `${k === 'moved' ? 'This was about' : 'Some of it was about'} ${i.to.map(x => x.name).join(' and ')}.` : '', n = (i.split?.length || 0) + (i.drops?.length || 0) + (i.finish?.length || 0) + (i.order ? 1 : 0), own = this.now.tasks.filter(t => t.idea === i.id).length, m = i.make;
    const says = { waiting: i.why ? `Kept, but not sorted yet. ${i.why}` : i.tidy ? 'Waiting to be tidied' : 'Waiting to be sorted', sorting: i.tidy ? 'Claude is looking through the board' : 'Claude is working out what it means', check: i.tidy || i.drops ? `${count(n, 'suggestion')} for you to check` : `Split into ${count(n, 'task')}. Check ${n === 1 ? 'it' : 'them'} before saving`, unsorted: i.question || 'Not sorted', sorted: did || left || to ? '' : i.tidy ? 'Nothing needed tidying' : this.id === MASTER ? (own ? count(own, 'task') : 'No tasks yet') : own ? `Split into ${count(own, 'task')}` : 'It has no tasks left', moved: '' }[k];
    const button = (name, act, strong = '', key = `${name} ${i.id}`) => el(`button${strong}`, { type: 'button', 'data-k': key, onclick: act }, name), act = (what, more = {}) => async () => { const r = await this.do(what, { board, idea: i.id, ...more }); if (r?.said && r.said !== 'Undone.') this.say(r.said); this.draw(true); };
    return el(`li.${k}`, null, el('div', null, el('b', null, i.title), this.id === MASTER && this.gist(i), [did, left, to, says].filter(Boolean).map(s => el('span', null, s)), m && el(`span${m.failed ? '.bad' : ''}`, null, m.failed ? `${m.failed.why} The folder is called ${m.name}, in the place you chose.` : m.did.includes('open') ? this.there(board) ? `The folder ${m.name} has been made, and Claude has connected.` : `The folder ${m.name} has been made. Claude hasn’t connected yet. Open it in VS Code and send him a message there.` : `Making the folder ${m.name}`)),
      m?.failed ? button('Try again', act('again'), '.strong') : m && !m.did.includes('open') && !this.busy && button('Finish making it', act('again')), m && !m.failed && m.did.includes('open') && !this.there(board) && this.code(board, '.strong'), k === 'waiting' && i.why && button('Try now', act('sort')), did && button('Undo', act('undo')),
      fresh && (k === 'moved' || k === 'sorted') && (i.to || []).filter(x => x.board).map(x => button(`Open ${x.name}`, () => this.show(x.board), '', `to ${x.board} ${i.id}`)), this.id === MASTER && !m && ['check', 'unsorted', 'sorted'].includes(k) && !i.tidy && button('Create project', () => this.turn({ at: 'make', id: i.id })),
      k === 'check' ? button(i.tidy || i.drops ? 'Check them' : 'Check the tasks', () => this.turn({ at: 'split', id: i.id }), '.strong', i.id) : k === 'unsorted' || k === 'waiting' || k === 'sorting' ? !i.tidy && button(k === 'unsorted' ? 'Answer' : 'Open', () => this.turn({ at: 'idea', id: i.id }), '', i.id) : !did && !left && !to && !i.tidy && !m ? button('Open', () => this.turn({ at: 'idea', id: i.id }), '', i.id) : null,
      ((k === 'moved' || k === 'sorted') && fresh && (did || left || to || i.tidy) || (m && !m.failed && m.did.includes('open'))) && button('OK', act('seen'), '', `ok ${i.id}`));
  }

  /** The start of an idea's words, without its title. */
  gist(i) { const plain = (i.from === 'you' ? i.text : i.text.replace(/^\s*[#>*-]+\s*|[*`]/gm, '')).replace(/\s+/g, ' ').trim(), more = plain.startsWith(i.title) && !/^\w/.test(plain.slice(i.title.length)) ? plain.slice(i.title.length).replace(/^[\s.,:;!?-]+/, '') : plain; return more ? el('p', null, more.slice(0, 400)) : null; }

  waits(b, t) { return t.after.map(id => b.tasks.find(x => x.id === id)).filter(x => x && x.state !== 'done'); }
  sent(t) { const s = t.sent; return !s ? '' : { waiting: `On its way to Claude in ${s.project}`, working: `Claude is on it in ${s.project}`, failed: `Not sent. ${s.why || ''}`, over: s.why ? `He stopped. ${s.why}` : 'He has finished' }[s.state]; }

  card(b, t) {
    const waits = this.waits(b, t), sent = t.state === 'done' || (t.sent?.state === 'over' && t.state !== 'check') ? '' : this.sent(t), worker = this.worker(), free = !['waiting', 'working'].includes(t.sent?.state);
    const li = el(`li.card${t.blocked ? '.blocked' : ''}`, { draggable: true, 'data-id': t.id }, el('button.title', { type: 'button', 'data-k': t.id, onclick: () => this.turn({ at: 'task', id: t.id }) }, t.title), el('p', null, el(`i.${t.kind}`, null, KINDS[t.kind] || t.kind), el(`i.who-${t.who}`, null, t.who === 'you' ? 'For you' : 'For Claude')),
      t.blocked && el('p.bad', null, `Blocked: ${t.blocked}`), waits.length > 0 && t.state !== 'done' && el('p', null, `Waits for: ${waits.map(x => x.title).join('; ')}`), sent && el(`p${t.sent.state === 'failed' ? '.bad' : ''}`, null, sent),
      t.state === 'ready' && t.who === 'claude' && free && !t.blocked && !waits.length && worker && el('button', { type: 'button', 'data-k': `send ${t.id}`, onclick: () => this.send(b.id, t.id, worker.id) }, 'Send to Claude'),
      t.state === 'check' && el('button.strong', { type: 'button', 'data-k': `done ${t.id}`, onclick: () => this.do('move', { board: b.id, id: t.id, state: 'done' }).then(() => this.draw()) }, 'It’s done'));
    li.addEventListener('dragstart', e => { this.dragging = { board: b.id, id: t.id }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', t.title); li.classList.add('held'); }); li.addEventListener('dragend', () => { this.dragging = null; for (const x of document.querySelectorAll('#drawing .over')) x.classList.remove('over'); this.draw(); }); return li;
  }
  /** Lets a column take a card that you drag onto it, above the card you drop it on. */
  drops(col, state) {
    const over = y => [...col.querySelectorAll('.card:not(.held)')].find(c => { const r = c.getBoundingClientRect(); return y < r.top + r.height / 2; });
    col.addEventListener('dragover', e => { if (!this.dragging) return; e.preventDefault(); for (const x of document.querySelectorAll('#drawing .over')) x.classList.remove('over'); (over(e.clientY) || col).classList.add('over'); });
    col.addEventListener('drop', e => { const held = this.dragging; if (!held) return; e.preventDefault(); const to = over(e.clientY); this.dragging = null; this.do('move', { ...held, state, before: state === 'done' ? null : to?.dataset.id || null }).then(() => this.draw()); });
  }

  async send(board, id, floor) { const f = this.sessions().find(x => x.id === floor); if (await this.do('send', { board, id, floor })) this.tell(`Sent to Claude in ${f?.project || 'your session'}.`); this.draw(true); }

  /** A button that asks again before it deletes anything. */
  delete(key, name, sure, act) { const at = this.id, b = el('button.risky', { type: 'button', onclick: async () => { if (this.sure !== key) { this.sure = key; b.textContent = sure; b.classList.add('sure'); return; } if (await act()) this.leave(at); } }, this.sure === key ? sure : name); b.classList.toggle('sure', this.sure === key); return b; }
  back(title) { return el('div.top', null, el('button', { type: 'button', onclick: () => this.leave() }, 'Back'), el('h3', { tabindex: '-1' }, title)); }
  overview(i, open = false) { if (!i) return null; const text = el('div.text'); if (i.from === 'you') { text.textContent = i.text; text.classList.add('plain'); } else write(text, i.text); const d = el('details.overview', null, el('summary', null, i.from !== 'you' ? 'The Consultant’s overview' : i.note ? 'This part of your note, as you wrote it' : 'Your note, as you wrote it'), text); d.open = open; return i.note ? [d, el('details.overview', null, el('summary', null, 'The whole note'), el('div.text.plain', null, i.note))] : d; }

  // ---- checking how a note was split

  split(b, i) {
    const key = `${b.id} ${i.id}`, stamp = JSON.stringify([i.split, i.drops, i.finish, i.order]), old = id => b.tasks.find(t => t.id === id); let d = this.drafts.get(key); if (d?.stamp !== stamp) this.drafts.set(key, d = { stamp, tasks: (i.split || []).map(t => ({ ...t, take: !t.same })), drops: new Set((i.drops || []).map(x => x.id)), finish: new Set(i.finish || []), order: !!i.order });
    const list = el('ol.split'), save = el('button.strong', { type: 'button' }), show = () => { const n = d.tasks.filter(t => t.take && t.title.trim()).length, more = d.drops.size + d.finish.size + d.order; save.textContent = n && !more ? `Save ${count(n, 'task')}` : 'Save'; save.disabled = !n && !more; };
    const row = (t, n) => {
      const same = t.same && b.tasks.find(x => x.id === t.same), change = (k, input) => { input.addEventListener('input', () => { t[k] = input.value; this.dirty = true; show(); }); return input; }, take = el('input', { type: 'checkbox', 'aria-label': `Keep task ${n + 1}`, onchange: () => { t.take = take.checked; li.classList.toggle('out', !t.take); this.dirty = true; show(); } }); take.checked = t.take;
      const names = t.after.map(k => d.tasks.findIndex(x => x.key === k)).filter(x => x >= 0).map(x => d.tasks[x].title), li = el(`li${t.take ? '' : '.out'}`, null, take, el('div', null, change('title', line(t.title, { maxlength: '140', 'aria-label': 'Task' })), change('done', area(t.done, { rows: '2', maxlength: '1500', 'aria-label': 'Done when', placeholder: 'How will you know it’s done?' })),
        el('div.set', null, change('kind', pick(KINDS, t.kind, { 'aria-label': 'Kind' })), change('who', pick({ claude: 'For Claude', you: 'For you' }, t.who, { 'aria-label': 'Who does it' })), t.files.length > 0 && el('span', null, t.files.join(', '))),
        t.state && el('p', null, t.state === 'done' ? 'You’ve done this already, so it goes in Done' : 'You’re on this now, so it goes in In progress'), names.length > 0 && el('p', null, `Waits for: ${names.join('; ')}`), same && el('p.warn', null, `Looks like one you already have: ${same.title}`), t.odd?.length > 0 && el('p.warn', null, `Not in your note, so check it: ${t.odd.join(', ')}`)));
      return li;
    };
    const fill = () => { list.replaceChildren(...d.tasks.map(row)); show(); }; fill();
    save.onclick = async () => { save.disabled = true; const r = await this.do('keep', { board: b.id, idea: i.id, tasks: d.tasks.filter(t => t.take).map(({ key: k, title, done, kind, who, files, after, state }) => ({ key: k, title, done, kind, who, files, after, state })), drops: [...d.drops], finish: [...d.finish], order: d.order }); if (r) { this.drafts.delete(key); this.tell('Saved to the board.'); this.turn({ at: 'board' }, b.id); } else show(); };
    const ticks = (title, ids, set, words) => ids.length > 0 && el('fieldset', null, el('legend', null, title), ids.map(id => { const c = el('input', { type: 'checkbox', onchange: () => { if (c.checked) set.add(id); else set.delete(id); this.dirty = true; show(); } }); c.checked = set.has(id); return el('label', null, c, el('span', null, words(id))); }));
    const drops = ticks('Take off the board', (i.drops || []).map(x => x.id).filter(old), d.drops, id => { const twin = old(i.drops.find(x => x.id === id).same); return twin ? `${old(id).title} (the same as: ${twin.title})` : old(id).title; }), finish = ticks('Mark as done', (i.finish || []).filter(old), d.finish, id => old(id).title);
    const tick = i.order && el('input', { type: 'checkbox', onchange: () => { d.order = tick.checked; this.dirty = true; show(); } }); if (tick) tick.checked = d.order; const order = i.order && el('fieldset', null, el('legend', null, 'Order'), el('label', null, tick, el('span', null, 'Put the tasks in this order')), el('ol.order', null, i.order.map(x => old(x)?.title || i.split?.find(t => t.key === x)?.title).filter(Boolean).map(x => el('li', null, x))));
    if (i.tidy) return el('div.page', null, this.back(i.title), el('p', null, 'This is how Claude would tidy the board. Untick what you don’t want. Nothing changes until you save.'), d.tasks.length > 0 && el('h4', null, 'Jobs that were buried in your notes'), list, drops, finish, order, el('div.do', null, save, this.delete(`idea ${i.id}`, 'Leave the board as it is', 'Sure?', () => this.do('drop', { board: b.id, idea: i.id }))));
    return el('div.page', null, this.back(i.title), el('p', null, 'This is what Claude would do with it. Change what you like. Nothing here is saved until you say so.'), i.did?.length > 0 && el('p', null, `Already done: ${told(i.did)}`), i.question && el('p.warn', null, `He asks: ${i.question}`), list, drops, el('div.do', null, save, el('button', { type: 'button', onclick: () => { d.tasks.push({ key: `m${d.tasks.length + 1}`, title: '', done: '', kind: 'feature', who: 'claude', files: [], after: [], take: true }); this.dirty = true; fill(); list.lastChild.querySelector('input[type=text]').focus(); } }, 'Add another'), !i.did?.length && el('button', { type: 'button', onclick: () => this.turn({ at: 'idea', id: i.id }) }, 'Change the note'), this.delete(`idea ${i.id}`, 'Delete it all', 'Sure? The note goes too', () => this.do('drop', { board: b.id, idea: i.id }))), this.overview(i));
  }

  // ---- a note

  idea(b, i) {
    if (i.started) return this.started(b, i); const top = b.id === MASTER;
    const own = b.tasks.filter(t => t.idea === i.id), fixed = i.state === 'sorted' && (own.length > 0 || i.did?.length > 0), text = area(i.text, { rows: '10', maxlength: '16000', 'aria-label': 'The note' }), save = el('button.strong', { type: 'button', onclick: async () => { const said = text.value.trim() === i.text ? await this.do('sort', { board: b.id, idea: i.id }) : await this.do('note', { board: b.id, idea: i.id, text: text.value }); if (said) this.turn({ at: 'board' }, b.id); } }, 'Sort it again'); text.addEventListener('input', () => { this.dirty = true; });
    const drop = this.delete(`idea ${i.id}`, top ? 'Delete the idea' : 'Delete the note', own.length ? `Sure? Its ${count(own.length, 'task')} will go too` : 'Sure? It can’t be brought back', () => this.do('drop', { board: b.id, idea: i.id }));
    if (fixed) return el('div.page', null, this.back(i.title), this.overview(i, true), i.did?.length > 0 && el('p', null, `It changed these. ${told(i.did)}.`), own.length > 0 && el('h4', null, 'Its tasks'), el('ul.plain', null, own.map(t => el('li', null, el('button', { type: 'button', 'data-k': t.id, onclick: () => this.turn({ at: 'task', id: t.id, ...(top && { from: i.id }) }) }, t.title), (!top || t.state === 'done') && el('small', null, COLUMNS.find(c => c[0] === t.state)[1])))), el('div.do', null, top && !i.make && el('button.strong', { type: 'button', onclick: () => this.turn({ at: 'make', id: i.id }) }, 'Create project'), i.did?.length > 0 && el('button', { type: 'button', onclick: async () => { const r = await this.do('undo', { board: b.id, idea: i.id }); if (r) { this.turn({ at: 'board' }, b.id); if (r.said !== 'Undone.') this.say(r.said); } } }, 'Undo'), drop));
    return el('div.page', null, this.back(i.title), i.question && el('p.warn', null, `${i.question} Add the answer to the note, then sort it again.`), i.why && el('p.warn', null, i.why), i.state === 'sorting' && el('p', null, 'Claude is splitting it into tasks. You can still change it.'), text,
      el('div.do', null, i.state === 'sorting' ? el('button.strong', { type: 'button', onclick: async () => { if (text.value.trim() === i.text || await this.do('note', { board: b.id, idea: i.id, text: text.value })) this.turn({ at: 'board' }, b.id); } }, 'Save') : save, !['sorting', 'sorted'].includes(i.state) && el('button', { type: 'button', onclick: async () => { if (text.value.trim() !== i.text) { this.say('You have changed the note. Sort it again, or undo your changes first.'); return; } if (await this.do('keep', { board: b.id, idea: i.id, tasks: [{ title: i.title }] })) this.turn({ at: 'board' }, b.id); } }, 'Make it one task'), drop));
  }

  /** An idea that has become a project. */
  started(b, i) {
    const { board, name } = i.started; return el('div.page', null, this.back(i.title), el('p', null, board ? `This is a project now: ${name}. Its tasks are on its own board.` : `This became a project: ${name}. Its boards have been deleted.`),
      el('div.do', null, board && el('button.strong', { type: 'button', onclick: () => this.show(board) }, `Open ${name}`), board && !this.there(board) && this.code(board), el('button.risky', { type: 'button', 'data-k': `scrap ${i.id}`, onclick: () => this.turn({ at: 'scrap', id: i.id }) }, 'Delete project')), this.overview(i, true));
  }

  /** One page that says everything that will go, before any of it does. */
  scrapping(b, i) {
    this.dirty = true; const box = el('div'), name = i.started.name; box.append(el('p.quiet', null, 'Checking what there is')); // it isn't redrawn while you're choosing
    const fill = r => {
      const bin = el('input', { type: 'checkbox', onchange: () => draw() }), list = el('ul.goes'), note = el('p'), buttons = [], act = (words, again, kind) => { const x = el(`button${kind}`, { type: 'button', onclick: async () => {
        if (this.busy) return; for (const y of buttons) y.disabled = true; x.textContent = 'Deleting'; const done = await this.do('scrap', { board: b.id, idea: i.id, folder: r.mine && bin.checked, again }); if (!done) { const why = $('#drawing-note').textContent, now = await ask('', { do: 'scrapping', idea: i.id }); if (!now.why && box.isConnected) { fill(now); this.say(why); } else { for (const y of buttons) y.disabled = false; x.textContent = words; } return; }
        await this.refresh(); this.turn(again && this.all.get(MASTER)?.ideas.find(y => y.id === i.id)?.state === 'sorted' ? { at: 'make', id: i.id } : { at: 'board' }, b.id); this.tell(again ? `${name} has been deleted. Its overview is a fresh idea again.` : `${name} has been deleted.`);
      } }, words); buttons.push(x); return x; };
      const draw = () => { const goes = r.mine && bin.checked; list.replaceChildren(...[r.boards && `${count(r.boards, 'board')}${r.tasks ? `, with ${count(r.tasks, 'unfinished task')}` : ''}`, 'Its idea on the master board', r.floor && 'Its floor, which is waiting for Claude', goes && `Its folder, to the Recycle Bin: ${r.path}`].filter(Boolean).map(x => el('li', null, x))); note.textContent = !r.there ? `Its folder isn’t at ${r.path} any more, so there’s nothing to do there.` : goes ? '' : `Its folder stays where it is: ${r.path}. ${r.leave ? `${r.leave} ` : ''}To make the project again with the same name and place, that folder has to go first.`; note.hidden = !note.textContent; };
      bin.checked = r.mine; draw();
      box.replaceChildren(r.open ? el('p.warn', null, 'Claude is still open in this project. Close that chat first, then come back here.') : '', el('p', null, 'This will go:'), list, r.mine ? el('label.tick', null, bin, el('span', null, 'Move the folder to the Recycle Bin too. Close its VS Code window first.')) : '', note,
        el('div.do', null, act('Delete it', false, '.risky.sure'), act('Delete it and make it again', true, '.strong'), el('button', { type: 'button', onclick: () => this.leave(b.id) }, 'Cancel')), el('p.quiet', null, 'Make it again keeps the overview, ready for Create project.')); for (const x of buttons) x.disabled = r.open;
    };
    ask('', { do: 'scrapping', idea: i.id }).then(r => { if (r.why) { this.say(r.why); this.fetch(MASTER); } else fill(r); }); return el('div.page', null, this.back(`Delete ${name}?`), box);
  }

  // ---- a new project

  make(b, i) {
    const key = `make ${i.id}`, d = this.drafts.get(key) || { name: '', place: '', sep: '/' }, name = line(d.name, { maxlength: '80', spellcheck: 'false' }), place = line(d.place, { maxlength: '200', spellcheck: 'false' }), full = el('p.path'), go = el('button.strong', { type: 'submit' }, 'Create this project'), own = b.tasks.filter(t => t.idea === i.id).length;
    const show = () => { const p = place.value.trim(), n = name.value.trim(); full.textContent = p && n ? `It will be made at ${p}${/[\\/]$/.test(p) ? '' : d.sep}${n}` : ''; go.disabled = !p || !n; }; for (const [k, input] of [['name', name], ['place', place]]) input.addEventListener('input', () => { d[k] = input.value; this.dirty = true; this.say(''); show(); }); show(); this.dirty = true; // it isn't redrawn while you're choosing
    if (!this.drafts.has(key)) { this.drafts.set(key, d); ask('', { do: 'suggest', idea: i.id }).then(r => { if (r.why) { this.say(r.why); return; } d.sep = r.sep; if (!name.value) name.value = d.name = r.name; if (!place.value) place.value = d.place = r.place; show(); }); }
    return el('div.page', null, this.back(`Create a project from “${i.title}”`), el('form', { onsubmit: async e => { e.preventDefault(); if (this.busy) return; go.disabled = true; go.textContent = 'Making it'; const r = await this.do('create', { board: b.id, idea: i.id, name: name.value.trim(), place: place.value.trim() }); go.textContent = 'Create this project'; show(); if (!r) return; this.drafts.delete(key); await this.refresh(); this.show(r.board, r.idea); this.tell(r.failed || 'The project has been made.'); } },
      field('Name', name), field('Location', place), full, el('p', null, `This makes a new folder with ${i.from === 'you' ? 'your note' : 'the overview'} in it as a brief, and a git repo that stays on this computer. ${own ? `Its ${count(own, 'task')} ${own === 1 ? 'goes' : 'go'} on the project’s own board, and the idea stays on the master board.` : 'The project gets its own board, and the idea stays on the master board.'} It then opens in VS Code, with a floor in the office that waits for Claude. Nothing is sent to him: that’s up to you.`), el('div.do', null, go)), this.overview(i));
  }

  // ---- a task

  task(b, t) {
    const v = t || { title: '', done: '', kind: 'feature', who: 'claude', after: [], files: [], blocked: '', state: 'ready' }, dirty = x => { x.addEventListener('input', () => { this.dirty = true; }); return x; };
    const title = dirty(line(v.title, { maxlength: '140' })), done = dirty(area(v.done, { rows: '3', maxlength: '1500' })), kind = dirty(pick(KINDS, v.kind)), who = dirty(pick(WHO, v.who)), state = dirty(pick(Object.fromEntries(COLUMNS), v.state)), blocked = dirty(line(v.blocked, { maxlength: '300', placeholder: 'Leave empty if nothing is' })), files = dirty(line(v.files.join(', '), { maxlength: '2000', placeholder: 'Separate them with commas' }));
    const top = b.id === MASTER, near = top ? b.tasks.filter(x => x.idea === v.idea) : b.tasks, others = near.filter(x => x !== t && (x.state !== 'done' || v.after.includes(x.id))), waits = others.map(x => { const c = dirty(el('input', { type: 'checkbox', value: x.id })); c.checked = v.after.includes(x.id); return el('label', null, c, x.title); });
    const save = async () => { const r = await this.do('put', { board: b.id, id: t?.id || null, title: title.value, done: done.value, kind: kind.value, who: who.value, blocked: blocked.value, files: files.value.split(',').map(s => s.trim()).filter(Boolean), after: waits.map(l => l.firstChild).filter(c => c.checked).map(c => c.value), ...(!t && { state: state.value }) }); if (!r) return false; if (this.id === b.id) this.dirty = false; return !t || state.value === t.state || !!await this.do('move', { board: b.id, id: t.id, state: state.value }); };
    const all = near.filter(x => x.state === v.state), at = all.indexOf(t), shift = by => async () => { if (this.dirty) { this.say('Save your changes first.'); return; } const to = by < 0 ? all[at - 1]?.id : all[at + 2]?.id || null; if (await this.do('move', { board: b.id, id: t.id, state: t.state, before: to })) this.draw(true); };
    return el('div.page', null, this.back(t ? t.title : 'New task'), el('form', { onsubmit: async e => { e.preventDefault(); if (await save()) { this.tell('Saved.'); this.leave(b.id); } } }, field('Task', title), field('Done when', done), el('div.row', null, field('Kind', kind), field('Who does it', who), !top && field('Column', state)), field('Blocked by', blocked), field('Files', files),
      others.length > 0 && el('fieldset', null, el('legend', null, 'Waits for'), waits), el('div.do', null, el('button.strong', { type: 'submit' }, 'Save'), t && at > 0 && el('button', { type: 'button', onclick: shift(-1) }, 'Move up'), t && at < all.length - 1 && el('button', { type: 'button', onclick: shift(1) }, 'Move down'), t && this.delete(`task ${t.id}`, 'Delete', 'Sure? It can’t be brought back', () => this.do('remove', { board: b.id, id: t.id })))),
      t && t.state !== 'done' && !top && this.sending(b, t, save), t && this.overview(b.ideas.find(i => i.id === t.idea), true));
  }

  sending(b, t, save) {
    const all = this.sessions(), mine = this.worker(), s = t.sent?.state, now = this.sent(t); if (s === 'working') return el('section.sending', null, el('p', null, now));
    if (s === 'waiting') return el('section.sending', null, el('p', null, `${now}. Waiting for him to pick it up.`), el('div.do', null, el('button', { type: 'button', onclick: async () => { if (await this.do('recall', { board: b.id, id: t.id })) this.draw(true); } }, 'Take it back')));
    const to = pick({ ...(!mine && { '': 'Choose a session' }), ...Object.fromEntries(all.map(f => [f.id, `${f.floor}. ${f.project}`])) }, mine?.id || '', { 'aria-label': 'Session' }), go = el('button', { type: 'button', onclick: async () => { if (!to.value) { this.say('Choose a session to send it to.'); return; } if (this.dirty && !await save()) return; await this.send(b.id, t.id, to.value); } }, 'Send');
    return el('section.sending', null, el('h4', null, 'Send it to a session'), now && el(`p${s === 'failed' ? '.warn' : ''}`, null, now), all.length ? el('div.do', null, to, go) : el('p', null, 'No Claude Code session is open. Open this project in VS Code and send Claude a message there. Then you can send him this.'), !this.there(b.id) && el('div.do', null, this.code(b.id)), all.length > 0 && el('p.quiet', null, 'He gets the task with the whole overview.'));
  }
}
