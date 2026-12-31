// The chat with the Consultant. He is ordinary Claude, not Claude Code: he talks a project through with you, and passes the finished plan to one of your open sessions when you say so.
// Everything he or a session wrote goes in as text. The formatting is built from DOM nodes, never HTML.
import { ago } from './draw.js';

const $ = s => document.querySelector(s);
const MOST = 8000, KEEP = 'office-chat';
const CLOSED = 'The office has closed. To open it again, start a Claude Code session or run node office.mjs.';
const STARTERS = [
  ['Plan something new', 'I want to build '],
  ['Break a big job into steps', 'Help me break this into steps: '],
  ['Talk through a problem', 'I’m stuck on something. '],
];

/** el('p.note', {title}, 'text', child) */
export function el(spec, props, ...kids) {
  const [tag, ...cls] = spec.split('.'), e = document.createElement(tag); if (cls.length) e.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k in e && typeof v !== 'string') e[k] = v; else e.setAttribute(k, v);
  e.append(...kids.flat().filter(k => k !== null && k !== undefined && k !== false && k !== '')); return e;
}

// ---------------------------------------------------------------- formatting

const FENCE = /^\s*(`{3,}|~{3,})\s*([\w+#.-]*)[^`]*$/, HEAD = /^ {0,3}(#{1,6})\s+(.+)$/, RULE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/, QUOTE = /^ {0,3}> ?/;
const ITEM = /^([ \t]*)([-*+]|\d{1,9}[.)])(?:[ \t]+(.*)|)$/, DASHES = /^[ \t]*\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;
const width = s => { let n = 0; for (const c of s) { if (c === ' ') n++; else if (c === '\t') n += 4; else break; } return n; };
const outdent = (s, n) => { let i = 0; while (n > 0 && (s[i] === ' ' || s[i] === '\t')) n -= s[i++] === '\t' ? 4 : 1; return s.slice(i); };
const isTable = (a, b) => a.includes('|') && b !== undefined && b.includes('|') && DASHES.test(b);
const starts = (l, next) => FENCE.test(l) || HEAD.test(l) || RULE.test(l) || QUOTE.test(l) || ITEM.test(l) || isTable(l, next);
const cells = l => l.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/).map(c => c.trim().replaceAll('\\|', '|'));

const INLINE = new RegExp([
  /\\(?<esc>[\\`*_{}[\]()#+\-.!|~>])/, /(?<!`)(?<tick>`{1,3})(?!`)(?<code>[^\n]{1,1500}?)(?<!`)\k<tick>(?!`)/,
  /\*\*(?=\S)(?<bold>[^]{0,1500}?\S)\*\*(?!\*)/, /(?<!\w)__(?=\S)(?<bold2>[^]{0,1500}?\S)__(?!\w)/,
  /(?<![\w*])\*(?![\s*])(?<it>[^*]{0,1500}?[^\s*])\*(?![\w*])/, /(?<!\w)_(?![\s_])(?<it2>[^_]{0,1500}?[^\s_])_(?!\w)/, /~~(?=\S)(?<gone>[^~]{1,1500}?)~~/,
  /\[(?<label>[^[\]\n]{1,500})\]\((?<to>[^\s()]{1,1500}(?:\([^\s()]{0,300}\)[^\s()]{0,300})?)(?:[ \t]+"[^"\n]{0,300}")?\)/, /(?<!\w)(?<url>https?:\/\/[^\s<>"'`]{1,1500})/,
].map(r => r.source).join('|'), 'g');
const address = s => { try { const u = new URL(s); return /^https?:$/.test(u.protocol) ? u.href : ''; } catch { return ''; } };
const link = (href, kids) => el('a', { href, title: href, target: '_blank', rel: 'noopener noreferrer' }, kids);

/** Bold, italics, code and links inside a line. Anything else stays exactly as it was written. */
function inline(text, deep = 0, linked = false) {
  if (deep > 5 || text.length > 12_000) return [text];
  const out = []; let at = 0; const more = s => inline(s, deep + 1, linked);
  for (const m of text.matchAll(INLINE)) {
    const g = m.groups; let node = null, end = m.index + m[0].length;
    if (g.esc) node = g.esc;
    else if (g.code) node = el('code', null, g.code.length > 2 && /^ .* $/.test(g.code) ? g.code.slice(1, -1) : g.code);
    else if (g.bold || g.bold2) node = el('strong', null, more(g.bold || g.bold2));
    else if (g.it || g.it2) node = el('em', null, more(g.it || g.it2));
    else if (g.gone) node = el('s', null, more(g.gone));
    else if (g.to) { const href = !linked && address(g.to); if (href) node = link(href, inline(g.label, deep + 1, true)); }
    else if (g.url && !linked) { let u = g.url.replace(/[.,;:!?*_~\]]+$/, ''); if (u.endsWith(')') && !u.includes('(')) u = u.replace(/\)+[.,;:!?*_~\]]*$/, ''); const href = address(u); if (href) { node = link(href, u); end = m.index + u.length; } }
    if (!node) continue;
    out.push(text.slice(at, m.index), node); at = end;
  }
  out.push(text.slice(at)); return out;
}

function codeBlock(lang, text) {
  const b = el('button', { type: 'button', 'aria-label': 'Copy this code' }, 'Copy');
  b.onclick = async () => {
    try { await navigator.clipboard.writeText(text); b.textContent = 'Copied'; } catch { getSelection().selectAllChildren(b.closest('.code').querySelector('code')); b.textContent = 'Now press Ctrl+C'; }
    setTimeout(() => { b.textContent = 'Copy'; }, 2000);
  };
  return el('div.code', null, el('div', null, el('span', null, lang), b), el('pre', { tabindex: '0', 'aria-label': lang ? `Code, ${lang}` : 'Code' }, el('code', null, text)));
}

/** Cuts his writing into blocks: { key, make }. The key is the text it came from, so while he writes only the last block needs making again. */
export function blocks(source, deep = 0) {
  const lines = String(source).replace(/\r\n?/g, '\n').split('\n'), out = []; let i = 0;
  while (i < lines.length) {
    const l = lines[i], from = i, add = make => out.push({ key: lines.slice(from, i).join('\n'), make }); let m;
    if (!l.trim()) { i++; continue; }
    if (deep > 7) { i = lines.length; add(() => el('p', null, lines.slice(from).join('\n'))); break; }
    if ((m = FENCE.exec(l))) {
      const [, mark, lang] = m, pad = width(l), code = []; i++;
      while (i < lines.length && !(lines[i].trim().length >= mark.length && lines[i].trim() === mark[0].repeat(lines[i].trim().length))) code.push(outdent(lines[i++], pad));
      i = Math.min(i + 1, lines.length); add(() => codeBlock(lang, code.join('\n')));
    } else if ((m = HEAD.exec(l))) { i++; const text = m[2].trim().replace(/(^|\s)#+$/, ''), n = Math.min(6, m[1].length + 2); add(() => el(`h${n}`, null, inline(text)));
    } else if (RULE.test(l)) { i++; add(() => el('hr'));
    } else if (QUOTE.test(l)) {
      const inner = []; while (i < lines.length && QUOTE.test(lines[i])) inner.push(lines[i++].replace(QUOTE, ''));
      add(() => el('blockquote', null, blocks(inner.join('\n'), deep + 1).map(b => b.make())));
    } else if (isTable(l, lines[i + 1])) {
      const head = cells(l), rows = []; i += 2; while (i < lines.length && lines[i].trim() && lines[i].includes('|')) rows.push(cells(lines[i++]));
      add(() => el('div.table', { tabindex: '0', role: 'group', 'aria-label': 'Table' }, el('table', null, el('thead', null, el('tr', null, head.map(c => el('th', { scope: 'col' }, inline(c))))), el('tbody', null, rows.map(r => el('tr', null, head.map((_, n) => el('td', null, inline(r[n] || '')))))))));
    } else if ((m = ITEM.exec(l))) {
      const base = width(l), numbered = /\d/.test(m[2]), first = parseInt(m[2], 10), items = []; let item = null, blank = false;
      for (; i < lines.length; i++) {
        const line = lines[i], pad = width(line);
        if (!line.trim()) { blank = true; item.lines.push(''); continue; }
        const it = RULE.test(line) ? null : ITEM.exec(line);
        if (it && pad >= base && pad < base + 2) { if (/\d/.test(it[2]) !== numbered) break; item = { lines: [it[3] || ''], pad: pad + it[2].length + 1 }; items.push(item); } else if (pad > base) { item.strip ??= Math.min(item.pad, pad); item.lines.push(outdent(line, item.strip)); } else if (!blank && !starts(line, lines[i + 1])) item.lines.push(line); else break;
        blank = false;
      }
      while (i > from && !lines[i - 1].trim()) i--;
      add(() => el(numbered ? 'ol' : 'ul', numbered && first !== 1 ? { start: first } : null, items.map(x => el('li', null, blocks(x.lines.join('\n'), deep + 1).flatMap((b, n) => { const e = b.make(); return n === 0 && e.tagName === 'P' ? [...e.childNodes] : [e]; })))));
    } else {
      do i++; while (i < lines.length && lines[i].trim() && !starts(lines[i], lines[i + 1]));
      const text = lines.slice(from, i).map(s => s.trim()).join('\n'); add(() => el('p', null, inline(text)));
    }
  }
  return out;
}

/** Shows some writing in a box, leaving the blocks that haven't changed alone, so you can select or copy while he is still going. */
export function write(host, text) {
  const next = blocks(text), had = host.parts || []; let n = 0; while (n < next.length && had[n]?.key === next[n].key) n++;
  for (const p of had.slice(n)) p.node.remove();
  host.parts = next.map((b, k) => (k < n ? had[k] : { key: b.key, node: b.make() })); host.append(...host.parts.slice(n).map(p => p.node));
}

// ---------------------------------------------------------------- talking to the office

async function ask(path, body) {
  try {
    const r = await fetch(`/api/chat${path}`, { signal: AbortSignal.timeout(20_000), ...(body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) }), data = await r.json().catch(() => null);
    return r.ok && data ? { ok: true, data } : { ok: false, status: r.status, why: typeof data?.why === 'string' ? data.why : '' };
  } catch { return { ok: false, status: 0, why: CLOSED }; }
}

export class Chat {
  /** office() gives { current, floors }. */
  constructor(go, office) {
    Object.assign(this, { go, office, id: null, all: new Map(), pending: null, turn: 0, choice: null, note: '', failed: '', loading: false, stopping: null, passing: new Map(), open_: new Set(), rows: new Map(), heardAt: 0, timer: 0, list: null, options: '' });
    try { this.id = localStorage.getItem(KEEP); } catch { /* fine without */ }
    const box = $('#chat'), text = $('#to-planner'), log = $('#chat-log');
    $('#chat-close').onclick = () => this.close(); $('#chat-new').onclick = () => this.show(null); $('#chat-list').onclick = () => (this.list ? this.shut() : this.browse());
    $('#chat-form').addEventListener('submit', e => { e.preventDefault(); this.send(); }); $('#chat-stop').onclick = () => this.stop();
    text.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); this.send(); } });
    text.addEventListener('input', () => { this.note = ''; this.grow(); this.foot(); });
    $('#chat-floor').onchange = e => { this.choose(e.target.value); this.draw(); };
    // Stays at the end when the message box grows, as it does while you type.
    log.addEventListener('scroll', () => { this.low = this.atBottom(); this.jump(); }, { passive: true }); new ResizeObserver(() => { if (this.low) this.bottom(); }).observe(log); $('#chat-jump').onclick = () => { this.bottom(); text.focus({ preventScroll: true }); };
    $('#chat-start').append(...STARTERS.map(([name, words]) => el('button', { type: 'button', onclick: () => { text.value = words; text.focus(); text.setSelectionRange(words.length, words.length); this.note = ''; this.grow(); this.foot(); } }, name)));
    // Keys pressed in the chat stay in the chat, whatever has the focus, so nothing walks, flies or jumps behind it.
    box.addEventListener('keydown', e => { e.stopPropagation(); if (e.key !== 'Escape' || e.isComposing || (e.target.tagName === 'SELECT' && CSS.supports('selector(:open)') && e.target.matches(':open'))) return; e.preventDefault(); this.close(); });
    addEventListener('keydown', e => { if (!this.isOpen || e.target.closest?.('#chat, #talk, #reader') || $('#reader').open) return; if (e.key === 'Escape') { e.preventDefault(); this.close(); } e.stopImmediatePropagation(); }, true);
    $('#view').addEventListener('pointerdown', e => { if (this.isOpen && !e.button) { e.stopImmediatePropagation(); this.close(); } }, true); // clicking back into the office closes the chat, and nothing else
    for (const s of ['#walls', '#staff', '#alert']) $(s).addEventListener('click', e => { if (this.isOpen && e.target.closest('button')) this.close(false); }, true); // these take you somewhere else
    setInterval(() => this.tick(), 1000);
  }

  get isOpen() { return $('#chat').open; }
  /** Whether he is thinking or answering, in any chat. */
  get busy() { if (this.pending) return true; for (const c of this.all.values()) if (c.busy) return true; return false; }
  get now() { return this.id ? this.all.get(this.id) : null; }
  get waiting() { return this.pending?.turn === this.turn ? this.pending : null; }

  open() {
    if (this.isOpen) return; this.go.pause(); if (this.choice && this.choice.at !== this.office().current?.id) this.choice = null; // you have been to another floor since
    this.shut(); $('#chat').show(); this.draw(); this.bottom(); this.grow(); $('#to-planner').focus({ preventScroll: true });
    if (this.id) this.load(this.id);
  }
  close(resume = true) { if (!this.isOpen) return; $('#chat').close(); $('#view').focus({ preventScroll: true }); if (resume) this.go.resume(); }

  // ---- what he says

  hear(c) {
    if (!c?.id || !Array.isArray(c.messages)) return; this.heardAt = Date.now(); const was = this.all.get(c.id); this.all.set(c.id, c);
    if (c.id !== this.id) { if (this.list) this.browse(); return; }
    const p = this.waiting; if (p && c.messages.length > p.count) this.pending = null;
    if (was?.busy && !c.busy) { this.stopping = null; const last = c.messages.at(-1); this.tell(c.trouble || (last?.who === 'claude' ? `Claude: ${last.text.slice(0, 1500)}` : '')); }
    this.later();
  }

  bit({ id, message, text }) {
    this.heardAt = Date.now(); const c = this.all.get(id); if (!c) { if (id === this.id) this.load(id); return; }
    let m = c.messages.find(x => x.id === message); if (!m) { m = { id: message, who: 'claude', text: '', t: Date.now() }; c.messages.push(m); }
    m.text += text; if (id === this.id) this.later();
  }

  /** Takes in a conversation we asked for. While he is answering, that copy can be a little behind the pieces already here. (What the feed sends is always in order.) */
  keep(c) {
    const old = this.all.get(c.id);
    if (old && c.busy) for (const m of old.messages) { if (m.who !== 'claude') continue; const now = c.messages.find(x => x.id === m.id); if (!now) { if (old.busy && m === old.messages.at(-1) && c.messages.length < old.messages.length) c.messages.push(m); } else if (m.text.length > now.text.length && m.text.startsWith(now.text)) now.text = m.text; }
    this.all.set(c.id, c);
  }

  async load(id) {
    const turn = this.turn; this.loading = !this.all.has(id); this.failed = ''; this.heardAt = Date.now(); this.later();
    const r = await ask(`/${encodeURIComponent(id)}`); if (r.ok && r.data.messages) this.keep(r.data);
    if (turn !== this.turn || id !== this.id) return; this.loading = false;
    if (r.status === 404) { this.all.delete(id); this.show(null); return; }
    if (!r.ok) this.failed = r.why || 'That chat couldn’t be opened.';
    this.draw();
  }

  /** Goes to a chat, or starts a new one. */
  show(id) {
    this.turn++; this.id = id; this.failed = ''; this.note = ''; this.loading = false; this.stopping = null; this.remember(); this.shut(); this.draw(); this.bottom(); $('#to-planner').focus({ preventScroll: true }); if (id) this.load(id);
  }
  remember() { try { if (this.id) localStorage.setItem(KEEP, this.id); else localStorage.removeItem(KEEP); } catch { /* fine without */ } }

  // ---- what you say

  async send(again = '') {
    const box = $('#to-planner'), text = (again || box.value).trim(), c = this.now; if (!text || this.pending || c?.busy || this.loading) return;
    const p = this.pending = { turn: this.turn, text, count: c?.messages.length || 0, stop: false }, floor = this.target(); if (floor) this.choose(floor);
    if (!again) box.value = ''; this.note = ''; this.failed = ''; this.grow(); this.shut(); this.draw(); this.bottom(); this.tell('Sent. Claude is thinking.');
    const r = await ask('', { id: this.id, text, floor }), here = p.turn === this.turn;
    if (!r.ok || !r.data.id) {
      if (this.pending === p) this.pending = null; if (!again) box.value = [text, box.value].filter(s => s.trim()).join('\n\n').slice(0, MOST);
      this.note = `${r.why || 'That didn’t get through.'} Your message is still here, so you can try again.`; this.grow(); this.draw(); box.focus({ preventScroll: true }); return;
    }
    if (here) { this.id = r.data.id; this.remember(); }
    if (!(this.all.get(r.data.id)?.messages.length > p.count)) { const got = await ask(`/${encodeURIComponent(r.data.id)}`); if (got.ok && got.data.messages) this.keep(got.data); }
    if (this.pending === p) this.pending = null; if (p.stop && here) this.stop(); this.draw();
  }

  async stop() {
    $('#to-planner').focus({ preventScroll: true }); if (this.waiting) { this.waiting.stop = true; this.foot(); return; } // he hasn't got it yet, so stop him as soon as he has
    const id = this.id; if (!this.now?.busy || this.stopping === id) return; this.stopping = id; this.foot();
    const r = await ask('/stop', { id }); if (!r.ok) { this.stopping = null; this.note = r.why || 'He couldn’t be stopped. Try again.'; } else setTimeout(() => { if (this.stopping === id) { this.stopping = null; this.foot(); } }, 4000); this.foot();
  }

  /** Puts an overview on the board again, if it didn't get there. */
  async putUp(message) {
    const id = this.id; if (this.passing.get(message) === true) return; this.passing.set(message, true); this.draw();
    const r = await ask('/board', { id, message, floor: this.target() }); if (r.ok) { this.passing.delete(message); if (id === this.id) await this.load(id); } else { this.passing.set(message, r.why || 'That didn’t get through.'); this.draw(); }
  }

  async pass(message) {
    const floor = this.target(), id = this.id; if (!floor || this.passing.get(message) === true) return; this.passing.set(message, true); this.draw();
    const r = await ask('/pass', { id, message, floor }); if (r.ok) { this.passing.delete(message); if (id === this.id) await this.load(id); } else { this.passing.set(message, r.why || 'That didn’t get through.'); this.draw(); }
  }

  // ---- which session a plan goes to

  /** The sessions that can take a plan: open ones, not the pretend one, and not a script's. */
  sessions() { return this.office().floors.filter(f => !f.ended && !f.demo && !f.waiting && f.talk?.when !== 'script'); }
  choose(id) { this.choice = id ? { id, at: this.office().current?.id } : null; }
  /** Never swaps your choice for another project: if that session closes, you choose again. */
  target() { const all = this.sessions(), has = id => all.some(f => f.id === id), now = this.office().current?.id; return this.choice ? (has(this.choice.id) ? this.choice.id : null) : has(now) ? now : all.length === 1 ? all[0].id : null; }

  picker() {
    const all = this.sessions(), target = this.target(), pick = $('#chat-floor'), rows = all.map(f => [f.id, `${f.floor}. ${f.project}${f.title && f.title !== f.project ? `: ${f.title.length > 60 ? `${f.title.slice(0, 59)}…` : f.title}` : ''}`]);
    const key = JSON.stringify([rows, target, !!this.choice]); if (key === this.options) return false; this.options = key;
    $('#chat-to').hidden = !all.length; $('#chat-nobody').hidden = all.length > 0;
    pick.replaceChildren(...(target ? [] : [el('option', { value: '' }, this.choice ? 'That session has closed. Choose another' : 'Choose a session')]), ...rows.map(([id, name]) => el('option', { value: id }, name))); pick.value = target || ''; pick.classList.toggle('unset', !target); return true;
  }

  tick() {
    if (this.isOpen && this.picker()) this.draw();
    if (Date.now() - this.heardAt > 12_000) for (const [id, c] of this.all) if (c.busy) { this.heardAt = Date.now(); ask(`/${encodeURIComponent(id)}`).then(r => { if (r.ok && r.data.messages) { this.keep(r.data); if (id === this.id) this.later(); } else if (r.status === 404) this.all.delete(id); }); } // the feed may have dropped out
  }

  // ---- drawing it

  tell(text) { if (this.isOpen) $('#chat-status').textContent = text; }
  grow() { const t = $('#to-planner'); t.style.height = 'auto'; t.style.height = `${Math.min(t.scrollHeight + 2, 200)}px`; }
  atBottom() { const l = $('#chat-log'); return l.scrollHeight - l.scrollTop - l.clientHeight < 48; }
  bottom() { const l = $('#chat-log'); l.scrollTop = l.scrollHeight; this.low = true; this.jump(); }
  jump() { $('#chat-jump').hidden = !!this.list || this.atBottom(); }
  later() { if (this.isOpen) this.timer ||= setTimeout(() => this.draw(), 50); }

  foot() {
    const busy = !!(this.waiting || this.now?.busy), left = MOST - $('#to-planner').value.length, n = $('#chat-note'); $('#chat-send').hidden = busy; $('#chat-stop').hidden = !busy;
    const stopping = !!(this.waiting?.stop || (this.stopping && this.stopping === this.id)); $('#chat-stop').disabled = stopping; $('#chat-stop').textContent = stopping ? 'Stopping' : 'Stop';
    $('#chat-send').disabled = !$('#to-planner').value.trim() || !!this.pending; if (n.textContent !== this.note) n.textContent = this.note; n.hidden = !this.note;
    $('#chat-left').textContent = left > 500 ? '' : left > 0 ? `${left} characters left` : 'That’s as long as a message can be';
  }

  draw() {
    clearTimeout(this.timer); this.timer = 0; if (!this.isOpen) return;
    const c = this.now, p = this.waiting, log = $('#chat-log'), host = $('#chat-messages'), stay = this.atBottom(), messages = c?.messages || [], last = messages.at(-1), kids = [];
    this.picker(); $('#chat h2').textContent = c?.title || 'New chat'; this.foot(); if (this.list) return;
    for (const m of messages) if (m.text || m.plan || m.idea || m.looked?.length) kids.push(this.row(m));
    if (p) kids.push(this.row({ id: 'pending', who: 'you', text: p.text }));
    const seen = p ? null : last?.looked?.at(-1), doing = !seen ? 'Thinking' : seen.how === 'read' ? `Reading ${seen.what}` : seen.how === 'board' ? 'Looking at the drawing board' : seen.how === 'searched' ? `Searching ${seen.project}` : `Looking through ${seen.what || seen.project}`;
    if (p || (c?.busy && !(last?.who === 'claude' && last.text))) kids.push(this.one('thinking', doing, () => el('div.thinking', null, el('i'), el('i'), el('i'), el('span', null, doing))));
    if (this.loading) kids.push(this.one('loading', '', () => el('p.quiet', null, 'Opening your chat')));
    const bad = p || c?.busy || this.loading ? '' : this.failed || c?.trouble; if (bad) kids.push(this.one('trouble', JSON.stringify([bad, !!this.failed, last?.id]), () => this.trouble(bad)));
    kids.forEach((k, i) => { if (host.children[i] !== k) host.insertBefore(k, host.children[i] || null); }); while (host.children.length > kids.length) host.lastChild.remove();
    for (const [id, r] of this.rows) if (!r.node.isConnected) this.rows.delete(id);
    $('#chat-empty').hidden = kids.length > 0; if (stay) this.bottom(); else this.jump();
  }

  /** Something that is made once, and made again only when its key changes. */
  one(id, key, make) { const r = this.rows.get(id); if (r?.key === key) return r.node; const node = make(); this.rows.set(id, { key, node }); return node; }

  row(m) {
    let r = this.rows.get(m.id); if (!r) { const you = m.who === 'you', text = el('div.text'); r = { node: el(`div.msg.${you ? 'you' : 'claude'}`, null, el('span.unseen', null, you ? 'You: ' : 'Claude: '), text), text, plan: null, planKey: '' }; this.rows.set(m.id, r); }
    if (r.shown !== m.text) { r.shown = m.text; if (m.who === 'you') r.text.textContent = m.text; else write(r.text, m.text || ''); } r.text.hidden = !m.text;
    if (m.looked?.length && r.looks !== m.looked.length) { r.looks = m.looked.length; const node = this.looked(m); if (r.seen) r.seen.replaceWith(node); else r.text.before(node); r.seen = node; }
    if (m.idea) { const tried = this.passing.get(m.id), key = JSON.stringify([m.idea, tried]); if (key !== r.ideaKey) { r.ideaKey = key; const node = this.idea(m, tried); if (r.idea) r.idea.replaceWith(node); else r.text.after(node); r.idea = node; } }
    if (m.plan) {
      const p = m.plan, live = this.office().floors.find(f => f.id === p.floor && !f.ended), to = p.state === 'failed' ? this.sessions().find(f => f.id === this.target()) : null, tried = this.passing.get(m.id), key = JSON.stringify([p, live?.id, to?.id, to?.project, tried]);
      if (key !== r.planKey) { r.planKey = key; const held = r.plan?.contains(document.activeElement), node = this.plan(m, live, to, tried); if (r.plan) r.plan.replaceWith(node); else r.node.append(node); r.plan = node; if (held) $('#to-planner').focus({ preventScroll: true }); }
    }
    return r.node;
  }

  /** What he opened to answer you. The names come from him, so they go in as text. */
  looked(m) {
    const files = new Set(m.looked.flatMap(l => (l.how === 'read' ? [l.what] : l.files || []).map(f => `${l.project}/${f}`))).size, key = `looks ${m.id}`, many = new Set(m.looked.map(l => l.project)).size > 1;
    const all = el('details.looks', { ontoggle: e => { if (e.target.open) this.open_.add(key); else this.open_.delete(key); } }, el('summary', null, files ? `Looked in ${files} file${files === 1 ? '' : 's'}` : m.looked.some(l => l.how !== 'board') ? 'Looked through the files' : 'Looked at the drawing board'),
      el('ul', null, m.looked.map(l => l.how === 'board' ? el('li', null, 'Read the drawing board', l.project && ` for ${l.project}`) : el('li', null, l.how === 'read' ? 'Read ' : l.how === 'searched' ? 'Searched for ' : 'Listed ', el('b', null, l.what || 'all of it'), many && l.project ? ` in ${l.project}` : '', l.how === 'searched' && (l.files?.length ? `, and saw lines from ${l.files.join(', ')}` : ', and found nothing'))))); if (this.open_.has(key)) all.open = true; return all;
  }

  /** An overview he put on the drawing board. */
  idea(m, tried) {
    const i = m.idea, failed = i.state === 'failed', busy = tried === true, key = `idea ${m.id}`, text = el('div.text'), show = () => { if (!text.parts) write(text, i.text || ''); }, all = el('details', { ontoggle: e => { if (e.target.open) { this.open_.add(key); show(); } else this.open_.delete(key); } }, el('summary', null, 'Read the whole overview'), text); if (this.open_.has(key)) { show(); all.open = true; }
    return el(`section.plan.${failed ? 'failed' : 'sent'}`, { 'aria-label': 'Put on the drawing board' }, el('h3', null, i.title || 'Overview'), el('p.state', null, failed ? 'This didn’t get onto the board' : i.at === 'new' ? 'On the master board' : `On the drawing board for ${i.board}`), el('p.why', null, failed ? (typeof tried === 'string' ? tried : i.why) : 'Claude splits it into tasks, and you check them there.'), all,
      el('div.do', null, failed ? el('button.strong', { type: 'button', disabled: busy, onclick: () => this.putUp(m.id) }, busy ? 'Putting it up' : 'Try again') : el('button', { type: 'button', onclick: () => this.go.drawing(i.at, i.idea) }, 'Open the drawing board')));
  }

  plan(m, live, to, tried) {
    const p = m.plan, failed = p.state === 'failed', sending = tried === true, where = p.project || 'your session';
    const state = sending ? 'Sending it again' : failed ? 'This plan wasn’t passed on' : p.state === 'waiting' ? `Sent to Claude in ${where}. Waiting for him to pick it up` : `Passed to Claude in ${where}`, why = sending ? '' : typeof tried === 'string' ? tried : p.why || (failed ? 'It didn’t get through.' : '');
    const text = el('div.text'), all = el('details', { ontoggle: e => { if (e.target.open) { this.open_.add(m.id); if (!text.parts) write(text, p.text || ''); } else this.open_.delete(m.id); } }, el('summary', null, 'Read the whole plan'), text); if (this.open_.has(m.id)) { write(text, p.text || ''); all.open = true; }
    return el(`section.plan.${sending ? 'waiting' : failed ? 'failed' : p.state === 'waiting' ? 'waiting' : 'sent'}`, { 'aria-label': 'Plan' }, el('h3', null, p.title || 'Plan'), el('p.state', null, state), why && el('p.why', null, why), all,
      failed && el('div.do', null, to || sending ? el('button.strong', { type: 'button', disabled: sending, onclick: () => this.pass(m.id) }, sending ? 'Sending' : `Send again to ${to.project}`) : el('p.why', null, this.sessions().length ? 'Choose a session under the message box, then send it again.' : 'Open a Claude Code session, then send it again from here.')),
      !failed && live && el('div.do', null, el('button', { type: 'button', onclick: () => { this.close(); this.go.floor(live.id); this.go.person('main'); } }, p.state === 'waiting' ? 'Go to his floor' : 'Go and see him start')));
  }

  trouble(why) {
    const mine = this.failed ? '' : this.now?.messages.findLast(m => m.who === 'you')?.text;
    return el('div.trouble', null, el('b', null, this.failed ? 'That chat didn’t open' : 'Claude couldn’t finish his answer'), el('p', null, why),
      (this.failed || mine) && el('button', { type: 'button', onclick: () => (this.failed ? this.load(this.id) : this.send(mine)) }, this.failed ? 'Try again' : 'Send my last message again'));
  }

  // ---- earlier chats

  async browse() {
    const opening = !this.list, host = $('#chat-old'); this.list ||= []; $('#chat').classList.add('listing'); host.hidden = false; $('#chat-list').setAttribute('aria-expanded', 'true'); this.jump(); if (opening) host.replaceChildren(el('p.quiet', null, 'Looking for your chats'));
    const r = await ask(''); if (!this.list) return; const chats = r.ok ? r.data.chats || [] : [], held = document.activeElement?.dataset?.chat;
    host.replaceChildren(el('h3', null, 'Earlier chats'), ...(chats.length ? chats.map(c => el('button', { type: 'button', 'data-chat': c.id, 'aria-current': String(c.id === this.id), onclick: () => this.show(c.id) }, el('span', null, c.title || 'New chat'), el('small', null, this.all.get(c.id)?.busy ? 'Answering' : since(c.t)))) : [el('p.quiet', null, r.ok ? 'None yet. Your chats will be kept here.' : r.why || 'Your chats couldn’t be listed.')]));
    if (opening || held) (host.querySelector(held ? `[data-chat="${CSS.escape(held)}"]` : '[data-chat]') || $('#chat-list')).focus({ preventScroll: true });
  }
  shut() { if (!this.list) return; this.list = null; $('#chat').classList.remove('listing'); $('#chat-old').hidden = true; $('#chat-list').setAttribute('aria-expanded', 'false'); this.draw(); this.bottom(); }
}

const since = t => (Date.now() - t < 60_000 ? 'Just now' : Date.now() - t < 86_400_000 ? `${ago(t)} ago` : new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short' }));
