// The map browsers behind the Bunnyhop and Surf doors: each finds its own kind of map, installs it and starts it. They are one window, and `kind` says which room you are in.
// Names, authors and reasons come from outside, so they only ever go in as text. Pictures and maps come through our own server (server/maps.mjs).
const $ = s => document.querySelector(s);
const PENDING = 'office-maps-pending', VIEW = 'office-maps-view', FRESH = 10 * 60_000, PAUSE = 450, QUIET = 20_000;
const CLOSED = 'The office has closed. To open it again, start a Claude Code session or run node office.mjs.';
const TABS = [['find', 'Find maps'], ['mine', 'My maps']], KIND = { bhop: 'Bunnyhop', surf: 'Surf' };
const SORTS = [['popular', 'Most popular'], ['new', 'Newest'], ['name', 'Name']];
const BUILT_IN = [{ id: 'bhop', kind: 'bhop', name: 'Bunnyhop', about: 'Eight stages, from easy hops to flat out' }, { id: 'surf', kind: 'surf', name: 'Surf', about: 'Ramps to learn on, with checkpoints' }].map(m => ({ ...m, builtIn: true }));

/** el('p.note', {title}, 'text', child) */
function el(spec, props, ...kids) {
  const [tag, ...cls] = spec.split('.'), e = document.createElement(tag); if (cls.length) e.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k in e && typeof v !== 'string') e[k] = v; else e.setAttribute(k, v);
  e.append(...kids.flat().filter(k => k !== null && k !== undefined && k !== false && k !== '')); return e;
}
const write = (e, text) => { if (e.textContent !== text) e.textContent = text; };
const words = (v, or = '') => (typeof v === 'string' && v.trim() ? v.trim() : or), number = v => (Number.isFinite(v) && v >= 0 ? v : 0);
const count = (n, one, many) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const megabytes = n => (n >= 1e6 ? `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);
/** Only a page on GameBanana itself may be linked to, and only pictures from our own server are shown. */
const page = u => { try { const l = new URL(u); return l.protocol === 'https:' && /(^|\.)gamebanana\.com$/.test(l.hostname) ? l.href : ''; } catch { return ''; } };
const picture = u => { try { const l = new URL(u, location.href); return l.origin === location.origin && l.pathname.startsWith('/api/maps/picture/') ? l.href : ''; } catch { return ''; } };

async function ask(path, body, signal) {
  const late = AbortSignal.timeout(45_000);
  try {
    const r = await fetch(`/api/maps${path}`, { signal: signal ? AbortSignal.any([signal, late]) : late, ...(body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) }), data = await r.json().catch(() => null);
    return r.ok && data ? { ok: true, data } : { ok: false, status: r.status, why: words(data?.why) };
  } catch { return { ok: false, status: 0, why: late.aborted ? 'It took too long to answer.' : CLOSED }; }
}

export class Maps {
  constructor(go) {
    Object.assign(this, { go, kind: 'bhop', tab: 'find', sort: 'popular', search: '', found: new Map(), mine: null, mineWhy: '', peeked: new Map(), jobs: new Map(), about: new Map(), cards: new Map(), files: new Map(), coming: new Map(), asking: '', turn: 0, wait: 0, stop: null });
    try { const v = JSON.parse(localStorage.getItem(VIEW)) || {}; if (SORTS.some(s => s[0] === v.sort)) this.sort = v.sort; } catch { /* fine without */ }
    try { for (const [id, about, state] of JSON.parse(localStorage.getItem(PENDING)) || []) { this.jobs.set(id, { state, part: 0, why: '', t: Date.now() }); this.about.set(id, about); } } catch { /* fine without */ } // still going when the page was refreshed
    const box = $('#maps'), search = $('#maps-search'), sort = $('#maps-sort'), list = $('#maps-list');
    $('#maps-tabs').append(...TABS.map(([id, name]) => el('button', { type: 'button', role: 'tab', id: `maps-tab-${id}`, 'aria-controls': 'maps-list', onclick: () => this.show(id) }, name)));
    $('#maps-tabs').addEventListener('keydown', e => { const at = TABS.findIndex(t => t[0] === this.tab), to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: TABS.length - 1 }[e.key]; if (to === undefined) return; e.preventDefault(); const id = TABS[(to + TABS.length) % TABS.length][0]; this.show(id); $(`#maps-tab-${id}`).focus(); });
    sort.append(...SORTS.map(([id, name]) => el('option', { value: id }, name))); sort.value = this.sort; sort.onchange = () => { this.sort = sort.value; this.remember(); this.fresh(); };
    const look = () => { clearTimeout(this.wait); const now = search.value.trim(); if (now === this.search) return; this.search = now; this.fresh(); };
    search.addEventListener('input', e => { clearTimeout(this.wait); if (!e.isComposing) this.wait = setTimeout(look, this.tab === 'mine' ? 120 : PAUSE); }); // waits until you stop typing, so GameBanana isn't asked at every letter
    search.addEventListener('compositionend', () => { clearTimeout(this.wait); this.wait = setTimeout(look, PAUSE); });
    $('#maps-find').addEventListener('submit', e => { e.preventDefault(); look(); });
    $('#maps-close').onclick = () => this.close(); $('#maps-more').onclick = () => this.more();
    new IntersectionObserver(seen => { if (seen.at(-1).isIntersecting && !this.now?.why) this.more(); }, { root: list, rootMargin: '300px' }).observe($('#maps-end'));
    // Keys pressed in here stay in here, whatever has the focus, so nothing walks, flies or jumps behind it.
    box.addEventListener('keydown', e => { e.stopPropagation(); if (e.key !== 'Escape' || e.isComposing || (e.target.tagName === 'SELECT' && CSS.supports('selector(:open)') && e.target.matches(':open'))) return; e.preventDefault(); this.close(); });
    addEventListener('keydown', e => { if (!this.isOpen || e.target.closest?.('#maps, #talk, #reader') || $('#reader').open) return; if (e.key === 'Escape') { e.preventDefault(); this.close(); } e.stopImmediatePropagation(); }, true);
    $('#view').addEventListener('pointerdown', e => { if (this.isOpen && !e.button) { e.stopImmediatePropagation(); this.close(); } }, true); // clicking back into the office closes it, and nothing else
    for (const s of ['#walls', '#staff', '#alert']) $(s).addEventListener('click', e => { const b = e.target.closest('button'); if (this.isOpen && b) this.close(false); }, true); // these take you somewhere else
    new MutationObserver(() => { if ($('#chat').open && this.isOpen) $('#maps').close(); }).observe($('#chat'), { attributes: true, attributeFilter: ['open'] }); // one big window at a time
    setInterval(() => this.check(), 5000); if (this.jobs.size) this.owned();
  }

  get isOpen() { return $('#maps').open; }
  get key() { return JSON.stringify([this.kind, this.sort, this.search]); }
  /** What has been found for the room, order and search you have now. */
  get now() { return this.found.get(this.key); }

  /** Opens the browser of one room: 'bhop' or 'surf'. */
  open(kind = this.kind) {
    if (KIND[kind] && kind !== this.kind) { this.kind = kind; $('#maps-search').value = ''; } this.tab = 'find'; write($('#maps-title'), `${KIND[this.kind]} maps`);
    if (!this.isOpen) { if ($('#chat').open) window.office?.chat.close(false); this.go.pause(); $('#maps').show(); this.owned(); }
    this.fresh(); $(`#maps-tab-${this.tab}`).focus({ preventScroll: true }); // not the search box: you may still be holding W from walking in
  }
  close(resume = true) { if (!this.isOpen) return; clearTimeout(this.wait); $('#maps').close(); $('#view').focus({ preventScroll: true }); if (resume) this.go.resume(); }
  show(tab) { if (tab === this.tab) return; this.tab = tab; if (tab === 'mine') this.owned(); this.fresh(); }
  remember() { try { localStorage.setItem(VIEW, JSON.stringify({ sort: this.sort })); } catch { /* fine without */ } }
  tell(text) { if (this.isOpen) $('#maps-status').textContent = text; }

  // ---------------------------------------------------------------- finding maps

  /** Starts the list again from the top, from what was found a moment ago if it can. */
  fresh() {
    this.turn++; this.stop?.abort(); this.stop = null; this.asking = ''; clearTimeout(this.wait); this.search = $('#maps-search').value.trim(); $('#maps-list').scrollTop = 0; const had = this.now;
    if (had && (had.why || Date.now() - had.t > FRESH)) this.found.delete(this.key); this.draw(); if (this.tab !== 'mine' && !this.now) this.more();
  }

  async more() {
    const { key, turn, tab, kind } = this, had = this.now; if (!this.isOpen || tab === 'mine' || this.asking || (had && !had.more)) return;
    this.asking = key; if (had) had.why = ''; this.stop = new AbortController(); this.draw();
    const r = await ask(`/browse?${new URLSearchParams({ kind, search: this.search, page: String((had?.page || 0) + 1), sort: this.sort })}`, null, this.stop.signal); if (turn !== this.turn) return;
    this.asking = ''; const got = r.ok && Array.isArray(r.data.maps), list = had || { maps: [], page: 0, more: true, total: 0, why: '', t: Date.now() }; this.found.set(key, list);
    if (got) {
      const known = new Set(list.maps.map(m => m.id)), next = r.data.maps.filter(m => typeof m?.id === 'string' && !known.has(m.id)); list.maps.push(...next); list.page++; list.more = !!r.data.more; list.total = number(r.data.total);
      if (list.page === 1) this.tell(list.maps.length ? `${count(list.total || list.maps.length, 'map', 'maps')} found` : 'No maps found');
    } else { list.why = r.why || 'GameBanana didn’t answer.'; list.closed = r.status === 0; this.tell(list.why); }
    this.draw(); const end = $('#maps-end').getBoundingClientRect(), box = $('#maps-list').getBoundingClientRect(); if (got && list.more && end.top < box.bottom + 300) this.more(); // a tall window can need two pages
  }

  // ---------------------------------------------------------------- what is installed

  async owned() {
    const asked = Date.now(), r = await ask(''), list = r.ok && [].concat(r.data.maps || []).filter(m => typeof m?.id === 'string');
    if (!list) this.mineWhy = r.why || 'Your maps couldn’t be listed.'; else {
      this.mineWhy = ''; this.mine = new Map(list.map(m => [m.id, m]));
      for (const [id, j] of this.jobs) if (this.mine.has(id)) this.jobs.delete(id); // here already
      const going = new Map([].concat(r.data.busy || []).filter(j => typeof j?.id === 'string').map(j => [j.id, j]));
      for (const [id, j] of going) if (!((this.jobs.get(id)?.t || 0) >= asked)) this.hear(j); // started from another tab, or before a refresh
      for (const [id, j] of this.jobs) if (this.busy(id) && j.state !== 'asking' && asked - j.t > QUIET && !going.has(id)) this.hear({ id, state: 'failed', why: 'It stopped part of the way through.' });
      this.keep();
    }
    this.draw(); return !!list;
  }

  /** The feed says how an install is getting on. */
  hear(e) {
    if (typeof e?.id !== 'string' || !['downloading', 'unpacking', 'ready', 'failed'].includes(e.state)) return; const name = this.called(e.id);
    if (e.state === 'ready') { this.jobs.set(e.id, { state: 'ready', part: 1, why: '', t: Date.now() }); this.keep(); this.tell(`${name} is ready to play`); this.owned(); } else {
      const was = this.jobs.get(e.id); this.jobs.set(e.id, { state: e.state, part: Math.min(1, number(e.part)), why: words(e.why), t: Date.now() }); this.keep();
      if (e.state === 'failed') this.tell(`${name} couldn’t be installed. ${words(e.why)}`); else if (was?.state !== e.state) this.tell(`${e.state === 'unpacking' ? 'Unpacking' : 'Downloading'} ${name}`);
    }
    this.draw();
  }
  /** What to call a map when all we have is its number. */
  called(id) { return words(this.about.get(id)?.name || this.mine?.get(id)?.name, 'The map'); }
  note(m) { if (!m.coming) this.about.set(m.id, { name: words(m.name), author: words(m.author), kind: m.kind, page: words(m.page) }); }
  busy(id) { return ['asking', 'downloading', 'unpacking'].includes(this.jobs.get(id)?.state); }
  /** Remembers what is still going, so a refresh of the page doesn't lose it. */
  keep() { const list = [...this.jobs].filter(([id]) => this.busy(id)).map(([id, j]) => [id, this.about.get(id), j.state]); try { if (list.length) localStorage.setItem(PENDING, JSON.stringify(list)); else localStorage.removeItem(PENDING); } catch { /* fine without */ } }
  /** The feed may have dropped out, or the office closed half-way: asks after any install that has gone quiet. The office mentions each one every few seconds. */
  async check() { if (this.checking || ![...this.jobs].some(([id, j]) => this.busy(id) && j.state !== 'asking' && Date.now() - j.t > QUIET)) return; this.checking = true; await this.owned(); this.checking = false; }

  async install(m) {
    if (this.busy(m.id)) return; this.note(m); const job = { state: 'asking', part: 0, why: '', t: Date.now() }; this.jobs.set(m.id, job); this.draw();
    const r = await ask('/install', { id: m.id }); if (this.jobs.get(m.id) !== job) return; // the feed got here first
    if (r.ok) { job.state = 'downloading'; job.t = Date.now(); this.keep(); this.draw(); } else this.hear({ id: m.id, state: 'failed', why: r.why || 'The office couldn’t start the download.' });
  }
  async remove(id) {
    const r = await ask('/remove', { id }), card = this.cards.get(id); if (!r.ok) { if (card) { card.sure = false; card.trouble = r.why || 'It couldn’t be removed. Try again.'; } this.draw(); return; }
    const all = this.shown(), next = all[all.findIndex(m => m.id === id) + 1]; this.mine?.delete(id); this.jobs.delete(id); for (const l of this.found.values()) for (const m of l.maps) if (m.id === id) m.installed = false;
    this.tell(`${this.called(id)} removed`); this.draw(); (this.cards.get(next?.id)?.main || $(`#maps-tab-${this.tab}`)).focus({ preventScroll: true });
  }
  play(m) {
    this.go.playMap(m.id, m.builtIn ? undefined : this.choice(this.mine?.get(m.id)), this.kind);
  }
  /** Which map of a pack to play. Undefined leaves it to the server's first one. */
  choice(own) { const all = own?.playable || []; return all.includes(this.files.get(own?.id)) ? this.files.get(own.id) : all[0]; }

  // ---------------------------------------------------------------- drawing it

  shown() {
    const q = this.search.toLowerCase(), here = m => !KIND[m.kind] || m.kind === this.kind, hit = m => here(m) && (!q || [m.name, m.author].some(s => words(s).toLowerCase().includes(q)));
    if (this.tab !== 'mine') return [...BUILT_IN.filter(hit), ...(this.now?.maps || [])];
    const own = [...(this.mine?.values() || [])].filter(hit);
    const coming = [...this.jobs].filter(([id, j]) => j.state !== 'ready' && !this.mine?.has(id)).map(([id]) => { const a = this.about.get(id); if (!this.coming.has(id) || this.coming.get(id).about !== a) this.coming.set(id, { id, name: this.called(id), ...a, about: a, coming: true }); return this.coming.get(id); }).filter(hit); // on their way, or stopped
    return [...coming, ...own.sort((a, b) => number(b.t) - number(a.t)), ...BUILT_IN.filter(hit)];
  }

  /** The most popular maps of a kind, for the big screen in the white room. */
  async peek(kind) {
    const had = this.peeked.get(kind); if (had) return had; const r = await ask(`/browse?${new URLSearchParams({ kind, search: '', page: '1', sort: 'popular' })}`), list = r.ok && Array.isArray(r.data.maps) ? r.data.maps.filter(m => typeof m?.id === 'string') : null;
    this.peekWhy = list ? '' : r.why || 'GameBanana didn’t answer.'; if (list) this.peeked.set(kind, list); return list || [];
  }

  draw() {
    this.changed?.(); if (!this.isOpen) return; const mine = this.tab === 'mine', now = this.now, host = $('#maps-grid'), list = this.shown(), found = mine ? list.filter(m => !m.builtIn).length : now?.maps.length || 0;
    for (const [id] of TABS) { const b = $(`#maps-tab-${id}`), on = id === this.tab; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; } $('#maps-order').hidden = mine; // yours are listed newest first
    $('#maps-list').setAttribute('aria-labelledby', `maps-tab-${this.tab}`);
    const waiting = mine ? !this.mine && !this.mineWhy : !!this.asking, why = mine ? this.mineWhy : now?.why; $('#maps-list').setAttribute('aria-busy', String(waiting));
    const cards = list.map(m => { const key = m.id; let c = this.cards.get(key); if (!c || c.mine !== mine || c.of !== m) { const held = c?.node.contains(document.activeElement); c = this.card(m, mine, c); if (held) this.refocus = key; this.cards.set(key, c); } this.state(c); return c.node; });
    cards.forEach((k, i) => { if (host.children[i] !== k) host.insertBefore(k, host.children[i] || null); }); while (host.children.length > cards.length) host.lastChild.remove();
    for (const [id, c] of this.cards) if (!c.node.isConnected) this.cards.delete(id); if (this.refocus) { this.cards.get(this.refocus)?.main.focus({ preventScroll: true }); this.refocus = ''; }
    const note = $('#maps-note'), [title, text] = waiting && !found ? [mine ? 'Looking for your maps' : 'Looking for maps', ''] : why ? [mine ? 'Your maps couldn’t be listed' : now.closed ? 'No connection' : found ? 'The next maps couldn’t be loaded' : 'GameBanana can’t be reached', why]
      : found ? ['', ''] : this.search ? ['Nothing found', mine ? 'None of your maps match that.' : 'Try fewer letters, or part of the map’s name.'] : mine ? ['No downloaded maps yet', 'Install one from Find maps and it will be kept here.'] : ['No maps here', ''];
    note.hidden = !title; note.classList.toggle('bad', !!why && !waiting); const key = JSON.stringify([title, text, !!why]);
    if (note.dataset.key !== key) { note.dataset.key = key; note.replaceChildren(el('b', null, title), text && el('p', null, text), why && el('button', { type: 'button', onclick: () => { $(`#maps-tab-${this.tab}`).focus({ preventScroll: true }); if (mine) { this.mineWhy = ''; this.draw(); this.owned(); } else this.more(); } }, 'Try again')); }
    const more = $('#maps-more'); more.hidden = mine || !now?.more || !!why || !found; write(more, this.asking ? 'Loading more maps' : 'Show more maps'); more.setAttribute('aria-disabled', String(!!this.asking));
  }

  /** One map. The parts that change are kept, so an update never takes the focus from under you. */
  card(m, mine, old) {
    const name = words(m.name, 'Untitled map'), by = words(m.author), link = page(m.page) || (/^gb-\d+$/.test(m.id) ? `https://gamebanana.com/mods/${m.id.slice(3)}` : ''), src = m.builtIn ? '' : picture(m.picture || (mine ? `/api/maps/picture/${encodeURIComponent(m.id)}` : '')); 
    const c = { of: m, mine, name, sure: old?.sure || false, trouble: '', bar: el('i'), label: el('span'), says: el('p.says'), pick: el('select', { 'aria-label': `Which map in ${name}`, onchange: e => this.files.set(m.id, e.target.value) }), ask: el('div.sure') };
    c.main = el('button.main', { type: 'button', onclick: () => this.press(c) }, c.bar, c.label);
    const pic = el(`div.pic.${KIND[m.kind] ? m.kind : 'other'}`, { 'aria-hidden': 'true' }, el('span', null, KIND[m.kind] || 'Map')); if (src) { const i = el('img', { alt: '', loading: 'lazy', decoding: 'async', draggable: false }); i.onload = () => i.classList.add('in'); i.onerror = () => i.remove(); i.src = src; pic.append(i); }
    const likes = number(m.likes), downloads = number(m.downloads), facts = m.builtIn ? m.about : mine ? [KIND[m.kind], number(m.size) && megabytes(m.size), /^n\/?a$/i.test(words(m.licence)) ? '' : words(m.licence)].filter(Boolean).join(', ') : downloads ? count(downloads, 'download', 'downloads') : likes ? count(likes, 'like', 'likes') : '';
    c.remove = mine && !m.builtIn && !m.coming && el('button', { type: 'button', 'aria-label': `Remove ${name}`, onclick: () => { c.sure = true; c.trouble = ''; this.state(c); c.keepIt.focus(); } }, 'Remove');
    c.keepIt = el('button', { type: 'button', onclick: () => { c.sure = false; this.state(c); c.remove.focus(); } }, 'Keep it'); c.ask.append(el('span', null, 'Remove this map?'), el('button.danger', { type: 'button', onclick: () => this.remove(m.id) }, 'Remove it'), c.keepIt);
    c.node = el('li.map', null, pic, el('div.about', null, el('h3', { title: name }, name), m.builtIn ? el('p.by', null, el('b.tag', null, 'Built in')) : by && el('p.by', { title: by }, `by ${by}`), facts && el('p.facts', null, facts)), c.says, c.pick, el('div.do', null, c.main, c.remove), c.ask,
      link && el('a', { href: link, target: '_blank', rel: 'noopener noreferrer', 'aria-label': `${name} on GameBanana, opens in a new tab` }, 'See it on GameBanana')); return c;
  }

  /** What the button does now, and what there is to say about the map. */
  what(m) {
    const j = this.jobs.get(m.id), own = this.mine?.get(m.id); if (m.builtIn) return { does: 'play', label: 'Play' };
    if (this.busy(m.id)) return j.state === 'unpacking' ? { label: 'Unpacking', part: 1 } : { label: j.part ? `Downloading ${Math.round(j.part * 100)}%` : 'Downloading', part: j.part };
    if (j?.state === 'failed') return { does: 'install', label: 'Try again', bad: `It couldn’t be installed. ${j.why}` };
    if (own && !own.playable?.length) return { label: 'Not supported yet', says: 'There’s no map in here that the office can play.' };
    if (own) return { does: 'play', label: 'Play', says: this.plain(own) };
    if (m.installed || j?.state === 'ready') return { does: 'play', label: 'Play' };
    return m.game && m.game !== 'cs16' ? { label: 'Not supported yet', says: 'The office can only play Counter-Strike 1.6 maps so far.' } : { does: 'install', label: 'Install' };
  }
  /** Which textures we couldn't get: ones the map's maker left out, and ones that come with the game. */
  plain({ missing = [], standard = [] }) {
    return [missing.length && `Some of its textures are missing (${missing.slice(0, 3).map(String).join(', ')}${missing.length > 3 ? ` and ${missing.length - 3} more` : ''}), so parts will look plain.`, standard.length && `Some ${missing.length ? 'others' : 'textures'} come with Counter-Strike itself, so they’ll look plain${missing.length ? ' too' : ''}.`].filter(Boolean).join(' ');
  }
  state(c) {
    const m = c.of, w = this.what(m), own = this.mine?.get(m.id), packs = w.does === 'play' && own?.playable?.length > 1 ? own.playable.map(String) : [], bad = c.trouble || w.bad;
    write(c.label, w.label); c.main.setAttribute('aria-label', `${w.label}: ${c.name}`); c.main.setAttribute('aria-disabled', String(!w.does)); c.main.className = `main ${w.does || (w.part === undefined ? 'never' : 'busy')}`; c.bar.style.width = `${(w.part || 0) * 100}%`;
    const says = bad || (c.mine || w.does !== 'play' ? w.says : '') || ''; write(c.says, says); c.says.hidden = !says; c.says.classList.toggle('bad', !!bad);
    const key = packs.join('\n'); if (c.key !== key) { c.key = key; c.pick.replaceChildren(...packs.map(f => el('option', { value: f }, f.replace(/\.bsp$/i, '')))); if (key) c.pick.value = this.choice(own); } c.pick.hidden = !key;
    if (c.remove) { c.remove.hidden = c.sure; c.main.hidden = c.sure; } c.ask.hidden = !c.sure;
  }
  press(c) { const { does } = this.what(c.of); if (does === 'play') this.play(c.of); else if (does === 'install') this.install(c.of); }
}
