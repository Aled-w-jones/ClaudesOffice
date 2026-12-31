// The drawing board's window. One board for each project: notes at the top, waiting to be split into tasks, and the tasks in five columns below.
// server/board.mjs keeps it all. Everything on it goes in as text, never HTML.
import { el, write } from './chat.js';
import { drawIdeas } from './draw.js';
import { theme } from './theme.js';

const $ = s => document.querySelector(s);
const COLUMNS = [['ideas', 'Ideas'], ['ready', 'Ready'], ['doing', 'In progress'], ['check', 'To check'], ['done', 'Done']], KINDS = { feature: 'Feature', bug: 'Bug', improvement: 'Improvement', investigate: 'Investigate', chore: 'Chore' }, WHO = { claude: 'Claude', you: 'You' };
const CLOSED = 'The office has closed. To open it again, start a Claude Code session or run node office.mjs.';
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

async function ask(path, body) {
  try { const r = await fetch(`/api/board${path}`, { signal: AbortSignal.timeout(40_000), ...(body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) }), data = await r.json().catch(() => null); return r.ok && data ? data : { why: data?.why || 'That didn’t work. Try again.' }; } catch { return { why: CLOSED }; }
}

/** What a note did by itself, in a few words. */
const told = did => did.map(d => ({ done: `Finished: ${d.title}`, doing: `Started: ${d.title}`, pause: `Paused: ${d.title}`, block: `Blocked: ${d.title} (${d.text})`, unblock: `No longer blocked: ${d.title}`, reword: `Reworded: ${d.title} is now ${d.text}`, order: `Moved: ${d.title}` }[d.what])).join('. ');

const pick = (all, value, props = {}) => { const s = el('select', props, Object.entries(all).map(([id, name]) => el('option', { value: id }, name))); s.value = value; return s; };
const field = (name, input) => el('label.field', null, el('span', null, name), input);
const area = (value, props) => { const t = el('textarea', props); t.value = value || ''; return t; }, line = (value, props) => { const i = el('input', { type: 'text', ...props }); i.value = value || ''; return i; };

export class DrawingBoard {
  /** office() gives { current, floors }. */
  constructor(go, office) {
    Object.assign(this, { go, office, list: [], all: new Map(), id: null, page: { at: 'board' }, drafts: new Map(), typed: '', dirty: false, dragging: null, sure: '', key: '', painted: '', floorsKey: '', busy: false });
    const box = $('#drawing'); $('#drawing-close').onclick = () => this.close(); $('#drawing-pick').onchange = e => { this.picked = this.office().current?.id; this.show(e.target.value); };
    // Keys pressed in here stay in here, so nothing walks or jumps behind it.
    box.addEventListener('keydown', e => { e.stopPropagation(); if (e.key !== 'Escape' || e.isComposing || (e.target.tagName === 'SELECT' && CSS.supports('selector(:open)') && e.target.matches(':open'))) return; e.preventDefault(); if (this.page.at === 'board') this.close(); else this.leave(); });
    addEventListener('keydown', e => { if (!this.isOpen || e.target.closest?.('#drawing, #talk, #reader') || $('#reader').open) return; if (e.key === 'Escape') { e.preventDefault(); this.close(); } e.stopImmediatePropagation(); }, true);
    $('#view').addEventListener('pointerdown', e => { if (this.isOpen && !e.button) { e.stopImmediatePropagation(); this.close(); } }, true);
    for (const s of ['#walls', '#staff', '#alert']) $(s).addEventListener('click', e => { if (this.isOpen && e.target.closest('button')) this.close(false); }, true);
    for (const s of ['#chat', '#maps']) new MutationObserver(() => { if ($(s).open && this.isOpen) $('#drawing').close(); }).observe($(s), { attributes: true, attributeFilter: ['open'] }); // one big window at a time
    setInterval(() => this.tick(), 1000);
  }

  get isOpen() { return $('#drawing').open; }
  get now() { return this.all.get(this.id); }
  /** The board of the floor you're on. */
  get mine() { const at = this.office().current?.id; return this.list.find(b => b.floors.includes(at)); }

  async open(id = null, idea = null) {
    if ($('#chat').open) window.office?.chat.close(false); if ($('#maps').open) window.office?.maps.close(false);
    if (!this.isOpen) { this.go.pause(); this.say(''); $('#drawing').show(); $('#drawing .sheet').focus({ preventScroll: true }); if (!id && this.picked !== this.office().current?.id) this.id = null; } // you have been to another floor since
    await this.refresh(); this.show(id || (this.id && this.list.some(b => b.id === this.id) ? this.id : (this.mine || this.list[0])?.id), idea);
  }
  close(resume = true) { if (!this.isOpen) return; this.dragging = null; $('#drawing').close(); $('#view').focus({ preventScroll: true }); if (resume) this.go.resume(); }

  async refresh() { const r = await ask(''); if (r.why) { this.say(r.why); return; } this.list = r.boards; this.choices(); }
  choices() { const s = $('#drawing-pick'), key = JSON.stringify([this.list.map(b => [b.id, b.name, b.tasks]), this.id]); if (key === this.chosen) return; this.chosen = key; s.replaceChildren(...this.list.map(b => el('option', { value: b.id }, b.tasks ? `${b.name} (${b.tasks})` : b.name))); s.value = this.id || ''; }

  async show(id, idea = null) {
    if (!id) { this.draw(true); return; } const other = id !== this.id; this.id = id; if (other || idea) { this.page = { at: 'board' }; this.dirty = false; this.sure = ''; this.say(''); }
    this.choices(); this.draw(true); const r = await ask(`/${encodeURIComponent(id)}`); if (r.why) { this.say(r.why); return; } this.take(r); if (id !== this.id) return;
    const i = idea && r.ideas.find(x => x.id === idea); if (i?.make || i?.state === 'moved') this.draw(true); else if (i) this.turn(i.state === 'check' ? { at: 'split', id: idea } : { at: 'idea', id: idea }); else this.draw(true);
  }
  take(b) { const old = this.all.get(b.id); if (!old || b.rev >= old.rev) this.all.set(b.id, b); }

  /** The office says a board has changed. */
  hear(b) { if (!b?.id) return; this.take(b); if (this.isOpen && b.id === this.id) this.draw(); const l = this.list.find(x => x.id === b.id); if (l) { l.tasks = b.tasks.filter(t => t.state !== 'done').length; this.choices(); } else this.refresh(); }

  /** Does something to the board, then shows how it went. */
  async do(what, more = {}) {
    if (this.busy) return null; this.busy = true; this.say(''); const r = await ask('', { do: what, board: this.id, ...more }); this.busy = false; if (r.why) { this.say(r.why); return null; }
    const b = await ask(`/${encodeURIComponent(r.board || this.id)}`); if (!b.why) this.take(b); this.sure = ''; return r;
  }
  say(text) { const n = $('#drawing-note'); n.textContent = text; n.hidden = !text; }
  tell(text) { $('#drawing-status').textContent = text; }
  turn(page) { this.page = page; this.dirty = false; this.sure = ''; this.say(''); this.draw(true); $('#drawing-main').scrollTop = 0; $('#drawing-main :is(h3, textarea)')?.focus({ preventScroll: true }); }
  leave() { const id = this.page.id; this.turn({ at: 'board' }); $(`#drawing [data-k="${CSS.escape(id || '')}"]`)?.focus({ preventScroll: true }); }

  sessions() { return this.office().floors.filter(f => !f.ended && !f.demo && f.talk?.when !== 'script'); }
  /** A session working in this project, the one you're on if it is. */
  worker() { const here = this.list.find(b => b.id === this.id)?.floors || [], all = this.sessions().filter(f => here.includes(f.id)), at = this.office().current?.id; return all.find(f => f.id === at) || all[0] || null; }

  tick() {
    const key = JSON.stringify(this.office().floors.map(f => [f.id, f.ended])); if (key !== this.floorsKey) { this.floorsKey = key; this.refresh().then(() => { const m = this.mine; if (m && !this.all.has(m.id)) ask(`/${m.id}`).then(b => { if (!b.why) this.take(b); }); if (this.isOpen) this.draw(); }); }
  }
  /** Draws the one on the wall, when there is news. `wall` is a sheet, and there's a new one with each theme. */
  hang(wall) {
    const now = performance.now(); if (!wall || (wall === this.wall && now - (this.hung || 0) < 500)) return; this.hung = now; const m = this.mine, b = m ? this.all.get(m.id) || { name: m.name } : null, key = JSON.stringify([theme().id, m?.id, b?.rev, !!b?.tasks, m?.name]);
    if (wall === this.wall && key === this.painted) return; this.wall = wall; this.painted = key; wall.paint((c, W, H) => drawIdeas(c, W, H, b, COLUMNS));
  }

  // ---------------------------------------------------------------- drawing it

  draw(now = false) {
    if (!this.isOpen || this.dragging) return; const b = this.now, main = $('#drawing-main'), { at, id } = this.page; $('#drawing').dataset.page = at;
    if (!b) { main.replaceChildren(el('p.quiet', null, 'Opening the board')); this.key = ''; return; }
    if (at === 'board') { this.front(b, main); return; }
    const thing = (at === 'task' ? b.tasks : b.ideas).find(x => x.id === id); if (at !== 'new' && !thing) { this.turn({ at: 'board' }); return; } if ((at === 'split' && thing.state !== 'check') || (at === 'make' && (b.id !== 'new' || thing.make))) { this.turn({ at: 'board' }); return; }
    const key = JSON.stringify([at, id, thing, this.worker()?.id]); if (!now && (this.dirty || key === this.key)) return; this.key = key; // never pulls a page from under you while you're changing it
    main.replaceChildren(at === 'split' ? this.split(b, thing) : at === 'make' ? this.make(b, thing) : at === 'idea' ? this.idea(b, thing) : this.task(b, thing));
  }

  front(b, main) {
    this.key = ''; if (!main.querySelector('.front')) {
      const text = area(this.typed, { rows: '2', maxlength: '16000', 'aria-label': 'New note', placeholder: 'What have you done, what are you doing, or what needs doing?' }), add = el('button.strong', { type: 'submit' }, 'Add and sort'); text.addEventListener('input', () => { this.typed = text.value; add.disabled = !text.value.trim(); }); add.disabled = !this.typed.trim();
      const form = el('form', { onsubmit: async e => { e.preventDefault(); const words = text.value.trim(); if (!words || this.busy) return; add.disabled = true; if (await this.do('add', { text: words })) { if (text.value.trim() === words) { text.value = ''; this.typed = ''; } this.tell('Added. Claude is sorting it.'); this.draw(true); } add.disabled = !text.value.trim(); text.focus(); } }, text, el('div', null, add, el('div.pair', null, el('button', { type: 'button', onclick: () => this.turn({ at: 'new' }) }, 'Add a task'), el('button', { type: 'button', title: 'Finds jobs buried in the notes, spots doubles and suggests an order', onclick: async () => { if (await this.do('tidy')) this.tell('Claude is looking through the board.'); this.draw(true); } }, 'Tidy up'))));
      text.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });
      main.replaceChildren(el('div.front', null, form, el('ul.notes'), el('div.columns', null, COLUMNS.map(([key, name]) => { const col = el(`section`, { 'data-col': key, 'aria-label': name }, el('h3', null, name, ' ', el('small')), el('ul')); this.drops(col, key); return col; })), el('details.kept', null, el('summary', null, 'Earlier notes'), el('ul'))));
    }
    const held = main.contains(document.activeElement) && document.activeElement.dataset.k, open = b.ideas.filter(i => i.state !== 'sorted' || i.make || b.id === 'new' || (!i.seen && (i.did?.length || i.left?.length || i.to || i.tidy)) || !(i.seen || b.tasks.some(t => t.idea === i.id))), kept = b.ideas.filter(i => !open.includes(i));
    main.querySelector('.notes').replaceChildren(...open.map(i => this.noteRow(i)));
    for (const [key] of COLUMNS) { const col = main.querySelector(`[data-col="${key}"]`), all = b.tasks.filter(t => t.state === key); col.querySelector('small').textContent = all.length; const ul = col.querySelector('ul'), at = ul.scrollTop; ul.replaceChildren(...(key === 'done' ? all.slice().reverse() : all).map(t => this.card(b, t))); ul.scrollTop = at; }
    const old = main.querySelector('.kept'); old.hidden = !kept.length; old.querySelector('ul').replaceChildren(...kept.map(i => el('li', null, el('button', { type: 'button', 'data-k': i.id, onclick: () => this.turn({ at: 'idea', id: i.id }) }, i.title), el('small', null, i.did?.length ? told(i.did) : count(b.tasks.filter(t => t.idea === i.id).length, 'task')))));
    if (held) main.querySelector(`[data-k="${CSS.escape(held)}"]`)?.focus({ preventScroll: true });
  }

  noteRow(i) {
    const k = i.state, fresh = !i.seen, did = fresh && i.did?.length ? `${told(i.did)}.` : '', left = fresh && i.left?.length ? `Left alone, because you changed it meanwhile: ${i.left.join('; ')}.` : '', to = fresh && i.to?.length ? `${k === 'moved' ? 'This was about' : 'Some of it was about'} ${i.to.map(x => x.name).join(' and ')}.` : '', n = (i.split?.length || 0) + (i.drops?.length || 0) + (i.finish?.length || 0) + (i.order ? 1 : 0), own = this.now.tasks.filter(t => t.idea === i.id).length, m = i.make;
    const says = { waiting: i.why ? `Kept, but not sorted yet. ${i.why}` : i.tidy ? 'Waiting to be tidied' : 'Waiting to be sorted', sorting: i.tidy ? 'Claude is looking through the board' : 'Claude is working out what it means', check: i.tidy || i.drops ? `${count(n, 'suggestion')} for you to check` : `Split into ${count(n, 'task')}. Check ${n === 1 ? 'it' : 'them'} before saving`, unsorted: i.question || 'Not sorted', sorted: did || left || to ? '' : i.tidy ? 'Nothing needed tidying' : own ? `Split into ${count(own, 'task')}` : 'It has no tasks left', moved: '' }[k];
    const button = (name, act, strong = '', key = `${name} ${i.id}`) => el(`button${strong}`, { type: 'button', 'data-k': key, onclick: act }, name), act = (what, more = {}) => async () => { const r = await this.do(what, { idea: i.id, ...more }); if (r?.said && r.said !== 'Undone.') this.say(r.said); this.draw(true); };
    return el(`li.${k}`, null, el('div', null, el('b', null, i.title), [did, left, to, says].filter(Boolean).map(s => el('span', null, s)), m && el(`span${m.failed ? '.bad' : ''}`, null, m.failed ? `${m.failed.why} The folder is ${m.root}.${m.failed.step === 'open' ? ' You can open a terminal there yourself and run: claude' : ''}` : m.did.includes('open') ? `Made in ${m.root}. Claude Code has opened in its own window, and may ask whether you trust the folder. Its floor appears once it has started.` : `Being made in ${m.root}`)),
      m?.failed ? button('Try again', act('again'), '.strong') : m && !m.did.includes('open') && !this.busy && button('Finish making it', act('again')), k === 'waiting' && i.why && button('Try now', act('sort')), did && button('Undo', act('undo')),
      fresh && (k === 'moved' || k === 'sorted') && (i.to || []).map(x => button(`Open ${x.name}`, () => this.show(x.board), '', `to ${x.board} ${i.id}`)), this.id === 'new' && !m && ['check', 'unsorted', 'sorted'].includes(k) && !i.tidy && button('Create project', () => this.turn({ at: 'make', id: i.id })),
      k === 'check' ? button(i.tidy || i.drops ? 'Check them' : 'Check the tasks', () => this.turn({ at: 'split', id: i.id }), '.strong', i.id) : k === 'unsorted' || k === 'waiting' || k === 'sorting' ? !i.tidy && button(k === 'unsorted' ? 'Answer' : 'Open', () => this.turn({ at: 'idea', id: i.id }), '', i.id) : !did && !left && !to && !i.tidy && !m ? button('Open', () => this.turn({ at: 'idea', id: i.id }), '', i.id) : null,
      ((k === 'moved' || k === 'sorted') && fresh && (did || left || to || i.tidy) || (m && !m.failed && m.did.includes('open'))) && button('OK', act('seen'), '', `ok ${i.id}`));
  }

  waits(b, t) { return t.after.map(id => b.tasks.find(x => x.id === id)).filter(x => x && x.state !== 'done'); }
  sent(t) { const s = t.sent; return !s ? '' : { waiting: `On its way to Claude in ${s.project}`, working: `Claude is on it in ${s.project}`, failed: `Not sent. ${s.why || ''}`, over: s.why ? `He stopped. ${s.why}` : 'He has finished' }[s.state]; }

  card(b, t) {
    const waits = this.waits(b, t), sent = t.state === 'done' || (t.sent?.state === 'over' && t.state !== 'check') ? '' : this.sent(t), worker = this.worker(), free = !['waiting', 'working'].includes(t.sent?.state);
    const li = el(`li.card${t.blocked ? '.blocked' : ''}`, { draggable: true, 'data-id': t.id }, el('button.title', { type: 'button', 'data-k': t.id, onclick: () => this.turn({ at: 'task', id: t.id }) }, t.title), el('p', null, el(`i.${t.kind}`, null, KINDS[t.kind] || t.kind), el(`i.who-${t.who}`, null, t.who === 'you' ? 'For you' : 'For Claude')),
      t.blocked && el('p.bad', null, `Blocked: ${t.blocked}`), waits.length > 0 && t.state !== 'done' && el('p', null, `Waits for: ${waits.map(x => x.title).join('; ')}`), sent && el(`p${t.sent.state === 'failed' ? '.bad' : ''}`, null, sent),
      t.state === 'ready' && t.who === 'claude' && free && !t.blocked && !waits.length && worker && el('button', { type: 'button', 'data-k': `send ${t.id}`, onclick: () => this.send(t.id, worker.id) }, 'Send to Claude'),
      t.state === 'check' && el('button.strong', { type: 'button', 'data-k': `done ${t.id}`, onclick: () => this.do('move', { id: t.id, state: 'done' }).then(() => this.draw()) }, 'It’s done'));
    li.addEventListener('dragstart', e => { this.dragging = t.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', t.title); li.classList.add('held'); }); li.addEventListener('dragend', () => { this.dragging = null; for (const x of document.querySelectorAll('#drawing .over')) x.classList.remove('over'); this.draw(); }); return li;
  }
  /** Lets a column take a card that you drag onto it, above the card you drop it on. */
  drops(col, state) {
    const over = y => [...col.querySelectorAll('.card:not(.held)')].find(c => { const r = c.getBoundingClientRect(); return y < r.top + r.height / 2; });
    col.addEventListener('dragover', e => { if (!this.dragging) return; e.preventDefault(); for (const x of document.querySelectorAll('#drawing .over')) x.classList.remove('over'); (over(e.clientY) || col).classList.add('over'); });
    col.addEventListener('drop', e => { const id = this.dragging; if (!id) return; e.preventDefault(); const to = over(e.clientY); this.dragging = null; this.do('move', { id, state, before: state === 'done' ? null : to?.dataset.id || null }).then(() => this.draw()); });
  }

  async send(id, floor) { const f = this.sessions().find(x => x.id === floor); if (await this.do('send', { id, floor })) this.tell(`Sent to Claude in ${f?.project || 'your session'}.`); this.draw(true); }

  /** A button that asks again before it deletes anything. */
  delete(key, name, sure, act) { const b = el('button.risky', { type: 'button', onclick: async () => { if (this.sure !== key) { this.sure = key; b.textContent = sure; return; } if (await act()) this.leave(); } }, this.sure === key ? sure : name); return b; }
  back(title) { return el('div.top', null, el('button', { type: 'button', onclick: () => this.leave() }, 'Back'), el('h3', { tabindex: '-1' }, title)); }
  overview(i, open = false) { if (!i) return null; const text = el('div.text'); if (i.from === 'you') { text.textContent = i.text; text.classList.add('plain'); } else write(text, i.text); const d = el('details.overview', null, el('summary', null, i.from === 'you' ? 'Your note, as you wrote it' : 'The Consultant’s overview'), text); d.open = open; return d; }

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
    save.onclick = async () => { save.disabled = true; const r = await this.do('keep', { idea: i.id, tasks: d.tasks.filter(t => t.take).map(({ key: k, title, done, kind, who, files, after, state }) => ({ key: k, title, done, kind, who, files, after, state })), drops: [...d.drops], finish: [...d.finish], order: d.order }); if (r) { this.drafts.delete(key); this.tell('Saved to the board.'); this.turn({ at: 'board' }); } else show(); };
    const ticks = (title, ids, set, words) => ids.length > 0 && el('fieldset', null, el('legend', null, title), ids.map(id => { const c = el('input', { type: 'checkbox', onchange: () => { if (c.checked) set.add(id); else set.delete(id); this.dirty = true; show(); } }); c.checked = set.has(id); return el('label', null, c, el('span', null, words(id))); }));
    const drops = ticks('Take off the board', (i.drops || []).map(x => x.id).filter(old), d.drops, id => { const twin = old(i.drops.find(x => x.id === id).same); return twin ? `${old(id).title} (the same as: ${twin.title})` : old(id).title; }), finish = ticks('Mark as done', (i.finish || []).filter(old), d.finish, id => old(id).title);
    const tick = i.order && el('input', { type: 'checkbox', onchange: () => { d.order = tick.checked; this.dirty = true; show(); } }); if (tick) tick.checked = d.order; const order = i.order && el('fieldset', null, el('legend', null, 'Order'), el('label', null, tick, el('span', null, 'Put the tasks in this order')), el('ol.order', null, i.order.map(x => old(x)?.title || i.split?.find(t => t.key === x)?.title).filter(Boolean).map(x => el('li', null, x))));
    if (i.tidy) return el('div.page', null, this.back(i.title), el('p', null, 'This is how Claude would tidy the board. Untick what you don’t want. Nothing changes until you save.'), d.tasks.length > 0 && el('h4', null, 'Jobs that were buried in your notes'), list, drops, finish, order, el('div.do', null, save, this.delete(`idea ${i.id}`, 'Leave the board as it is', 'Sure?', () => this.do('drop', { idea: i.id }))));
    return el('div.page', null, this.back(i.title), el('p', null, 'This is what Claude would do with it. Change what you like. Nothing here is saved until you say so.'), i.did?.length > 0 && el('p', null, `Already done: ${told(i.did)}`), i.question && el('p.warn', null, `He asks: ${i.question}`), list, drops, el('div.do', null, save, el('button', { type: 'button', onclick: () => { d.tasks.push({ key: `m${d.tasks.length + 1}`, title: '', done: '', kind: 'feature', who: 'claude', files: [], after: [], take: true }); this.dirty = true; fill(); list.lastChild.querySelector('input[type=text]').focus(); } }, 'Add another'), !i.did?.length && el('button', { type: 'button', onclick: () => this.turn({ at: 'idea', id: i.id }) }, 'Change the note'), this.delete(`idea ${i.id}`, 'Delete it all', 'Sure? The note goes too', () => this.do('drop', { idea: i.id }))), this.overview(i));
  }

  // ---- a note

  idea(b, i) {
    const own = b.tasks.filter(t => t.idea === i.id), fixed = i.state === 'sorted' && (own.length > 0 || i.did?.length > 0), text = area(i.text, { rows: '10', maxlength: '16000', 'aria-label': 'The note' }), save = el('button.strong', { type: 'button', onclick: async () => { const said = text.value.trim() === i.text ? await this.do('sort', { idea: i.id }) : await this.do('note', { idea: i.id, text: text.value }); if (said) this.turn({ at: 'board' }); } }, 'Sort it again'); text.addEventListener('input', () => { this.dirty = true; });
    const drop = this.delete(`idea ${i.id}`, 'Delete the note', own.length ? `Sure? Its ${count(own.length, 'task')} will go too` : 'Sure? It can’t be brought back', () => this.do('drop', { idea: i.id }));
    if (fixed) return el('div.page', null, this.back(i.title), this.overview(i, true), i.did?.length > 0 && el('p', null, `It changed these. ${told(i.did)}.`), own.length > 0 && el('h4', null, 'Its tasks'), el('ul.plain', null, own.map(t => el('li', null, el('button', { type: 'button', onclick: () => this.turn({ at: 'task', id: t.id }) }, t.title), el('small', null, COLUMNS.find(c => c[0] === t.state)[1])))), el('div.do', null, i.did?.length > 0 && el('button', { type: 'button', onclick: async () => { const r = await this.do('undo', { idea: i.id }); if (r) { this.turn({ at: 'board' }); if (r.said !== 'Undone.') this.say(r.said); } } }, 'Undo'), drop));
    return el('div.page', null, this.back(i.title), i.question && el('p.warn', null, `${i.question} Add the answer to the note, then sort it again.`), i.why && el('p.warn', null, i.why), i.state === 'sorting' && el('p', null, 'Claude is splitting it into tasks. You can still change it.'), text,
      el('div.do', null, i.state === 'sorting' ? el('button.strong', { type: 'button', onclick: async () => { if (text.value.trim() === i.text || await this.do('note', { idea: i.id, text: text.value })) this.turn({ at: 'board' }); } }, 'Save') : save, !['sorting', 'sorted'].includes(i.state) && el('button', { type: 'button', onclick: async () => { if (text.value.trim() !== i.text) { this.say('You have changed the note. Sort it again, or undo your changes first.'); return; } if (await this.do('keep', { idea: i.id, tasks: [{ title: i.title }] })) this.turn({ at: 'board' }); } }, 'Make it one task'), drop));
  }

  // ---- a new project

  make(b, i) {
    const key = `make ${i.id}`, d = this.drafts.get(key) || { name: '', place: '', sep: '/' }, name = line(d.name, { maxlength: '80', spellcheck: 'false' }), place = line(d.place, { maxlength: '200', spellcheck: 'false' }), full = el('p.path'), go = el('button.strong', { type: 'submit' }, 'Create this project'), own = b.tasks.filter(t => t.idea === i.id).length;
    const show = () => { const p = place.value.trim(), n = name.value.trim(); full.textContent = p && n ? `It will be made at ${p}${/[\\/]$/.test(p) ? '' : d.sep}${n}` : ''; go.disabled = !p || !n; }; for (const [k, input] of [['name', name], ['place', place]]) input.addEventListener('input', () => { d[k] = input.value; this.dirty = true; this.say(''); show(); }); show(); this.dirty = true; // it isn't redrawn while you're choosing
    if (!this.drafts.has(key)) { this.drafts.set(key, d); ask('', { do: 'suggest', idea: i.id }).then(r => { if (r.why) { this.say(r.why); return; } d.sep = r.sep; if (!name.value) name.value = d.name = r.name; if (!place.value) place.value = d.place = r.place; show(); }); }
    return el('div.page', null, this.back(`Create a project from “${i.title}”`), el('form', { onsubmit: async e => { e.preventDefault(); if (this.busy) return; go.disabled = true; go.textContent = 'Making it'; const r = await this.do('create', { idea: i.id, name: name.value.trim(), place: place.value.trim() }); go.textContent = 'Create this project'; show(); if (!r) return; this.drafts.delete(key); await this.refresh(); this.show(r.board, r.idea); this.tell(r.failed || 'The project has been made.'); } },
      field('Name', name), field('Location', place), full, el('p', null, `This makes a new folder with ${i.from === 'you' ? 'your note' : 'the overview'} in it as a brief, and a git repo that stays on this computer. The idea${own ? ` and its ${count(own, 'task')} move` : ' moves'} to the project’s own board, and Claude Code opens there in a new window. Nothing is sent to it: that’s up to you.`), el('div.do', null, go)), this.overview(i));
  }

  // ---- a task

  task(b, t) {
    const v = t || { title: '', done: '', kind: 'feature', who: 'claude', after: [], files: [], blocked: '', state: 'ready' }, dirty = x => { x.addEventListener('input', () => { this.dirty = true; }); return x; };
    const title = dirty(line(v.title, { maxlength: '140' })), done = dirty(area(v.done, { rows: '3', maxlength: '1500' })), kind = dirty(pick(KINDS, v.kind)), who = dirty(pick(WHO, v.who)), state = dirty(pick(Object.fromEntries(COLUMNS), v.state)), blocked = dirty(line(v.blocked, { maxlength: '300', placeholder: 'Leave empty if nothing is' })), files = dirty(line(v.files.join(', '), { maxlength: '2000', placeholder: 'Separate them with commas' }));
    const others = b.tasks.filter(x => x !== t && (x.state !== 'done' || v.after.includes(x.id))), waits = others.map(x => { const c = dirty(el('input', { type: 'checkbox', value: x.id })); c.checked = v.after.includes(x.id); return el('label', null, c, x.title); });
    const save = async () => { const r = await this.do('put', { id: t?.id || null, title: title.value, done: done.value, kind: kind.value, who: who.value, blocked: blocked.value, files: files.value.split(',').map(s => s.trim()).filter(Boolean), after: waits.map(l => l.firstChild).filter(c => c.checked).map(c => c.value), ...(!t && { state: state.value }) }); if (!r) return false; this.dirty = false; return !t || state.value === t.state || !!await this.do('move', { id: t.id, state: state.value }); };
    const all = b.tasks.filter(x => x.state === v.state), at = all.indexOf(t), shift = by => async () => { if (this.dirty) { this.say('Save your changes first.'); return; } const to = by < 0 ? all[at - 1]?.id : all[at + 2]?.id || null; if (await this.do('move', { id: t.id, state: t.state, before: to })) this.draw(true); };
    return el('div.page', null, this.back(t ? t.title : 'New task'), el('form', { onsubmit: async e => { e.preventDefault(); if (await save()) { this.tell('Saved.'); this.turn({ at: 'board' }); } } }, field('Task', title), field('Done when', done), el('div.row', null, field('Kind', kind), field('Who does it', who), field('Column', state)), field('Blocked by', blocked), field('Files', files),
      others.length > 0 && el('fieldset', null, el('legend', null, 'Waits for'), waits), el('div.do', null, el('button.strong', { type: 'submit' }, 'Save'), t && at > 0 && el('button', { type: 'button', onclick: shift(-1) }, 'Move up'), t && at < all.length - 1 && el('button', { type: 'button', onclick: shift(1) }, 'Move down'), t && this.delete(`task ${t.id}`, 'Delete', 'Sure? It can’t be brought back', () => this.do('remove', { id: t.id })))),
      t && t.state !== 'done' && this.sending(b, t, save), t && this.overview(b.ideas.find(i => i.id === t.idea), true));
  }

  sending(b, t, save) {
    const all = this.sessions(), mine = this.worker(), s = t.sent?.state, now = this.sent(t); if (s === 'working') return el('section.sending', null, el('p', null, now));
    if (s === 'waiting') return el('section.sending', null, el('p', null, `${now}. Waiting for him to pick it up.`), el('div.do', null, el('button', { type: 'button', onclick: async () => { if (await this.do('recall', { id: t.id })) this.draw(true); } }, 'Take it back')));
    const to = pick({ ...(!mine && { '': 'Choose a session' }), ...Object.fromEntries(all.map(f => [f.id, `${f.floor}. ${f.project}`])) }, mine?.id || '', { 'aria-label': 'Session' }), go = el('button', { type: 'button', onclick: async () => { if (!to.value) { this.say('Choose a session to send it to.'); return; } if (this.dirty && !await save()) return; await this.send(t.id, to.value); } }, 'Send');
    return el('section.sending', null, el('h4', null, 'Send it to a session'), now && el(`p${s === 'failed' ? '.warn' : ''}`, null, now), all.length ? el('div.do', null, to, go) : el('p', null, 'No Claude Code session is open. Start one, and you can send this to it.'), all.length > 0 && el('p.quiet', null, 'He gets the task with the whole overview.'));
  }
}
