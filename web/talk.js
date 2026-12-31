// Talking to Claude without leaving the office: the box you type in, and his answers as subtitles when you are too far away to read his bubble.
import { words } from './draw.js';

const $ = s => document.querySelector(s);
const MOST = 6, MB = 1024 * 1024, KINDS = /^image\/(png|jpeg|webp|gif)$/;
const WHEN = {
  now: 'He’ll see it straight away.',
  step: 'He’s busy, so he’ll see it at his next step.',
  you: 'He’s waiting for an answer in Claude Code. He’ll see this once you’ve given it.',
  later: 'This session can’t be woken from here yet, so he’ll see it when you next send him something in Claude Code. To fix that, type /reload-plugins there once.',
  closed: 'This session has closed, so there’s nobody to hear you.',
  waiting: 'Claude hasn’t connected here yet, so there’s nobody to hear you. Open the project in VS Code and send him a message there first.',
  script: 'This session belongs to a script, which needs its answer undisturbed.',
};

export class Talk {
  /** inView() says whether his speech bubble is on screen and close enough to read. */
  constructor(go, inView) {
    Object.assign(this, { go, inView, f: null, sent: null, heard: '', hide: 0, pics: [], trouble: '' });
    const box = $('#talk'), text = $('#talk textarea');
    $('#talk-open').onclick = () => this.open();
    box.addEventListener('submit', e => { e.preventDefault(); this.send(); });
    text.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); this.send(); } });
    text.addEventListener('input', () => { this.grow(); if (this.trouble) this.explain(''); });
    box.addEventListener('paste', e => { const files = [...e.clipboardData.files]; if (files.length) { e.preventDefault(); this.add(files); } });
    $('#add-pics').onclick = () => $('#pick-pics').click(); $('#pick-pics').onchange = e => { this.add([...e.target.files]); e.target.value = ''; text.focus(); };
    addEventListener('dragover', e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); });
    addEventListener('drop', e => { const files = [...e.dataTransfer.files]; if (!files.length) return; e.preventDefault(); if ($('dialog[open]')) return; this.open(); if (this.isOpen) this.add(files); }); // otherwise the browser would leave the office to show the picture
    box.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); this.close(); } });
    $('#view').addEventListener('pointerdown', e => { if (this.isOpen && !e.button) { e.stopImmediatePropagation(); this.close(); } }, true); // clicking back into the office closes the box, and nothing else
    addEventListener('keydown', e => { if (e.code !== 'KeyT' || e.ctrlKey || e.metaKey || e.altKey || e.repeat || $('dialog[open]') || /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return; e.preventDefault(); this.open(); });
  }

  get isOpen() { return !$('#talk').hidden; }
  grow() { const t = $('#talk textarea'); t.style.height = 'auto'; t.style.height = `${Math.min(t.scrollHeight + 2, 190)}px`; }

  open() { if (this.go.elsewhere()) return; if (!this.f || this.isOpen) return; this.go.pause(); $('#talk').hidden = false; this.say(''); this.explain(''); $('#talk textarea').focus(); this.grow(); }
  close() { if (!this.isOpen) return; $('#talk').hidden = true; $('#view').focus({ preventScroll: true }); this.go.resume(); }

  /** Puts screenshots with your message, ready to send. */
  async add(files) {
    let trouble = '';
    for (const file of files) {
      if (!KINDS.test(file.type)) { trouble = 'Only pictures can be added: PNG, JPEG, WebP or GIF.'; continue; }
      if (this.pics.length >= MOST) { trouble = `You can send up to ${MOST} screenshots at a time.`; break; }
      if (this.pics.reduce((n, p) => n + p.size, file.size) > 20 * MB) { trouble = 'That’s too much for one message. Screenshots can add up to 20 MB.'; continue; }
      const pic = { name: /^image\.\w+$/.test(file.name) ? 'Pasted screenshot' : file.name, size: file.size, url: '' }; this.pics.push(pic);
      pic.url = await new Promise(done => { const r = new FileReader(); r.onload = () => done(r.result); r.onerror = () => done(''); r.readAsDataURL(file); });
      if (!pic.url) { this.pics.splice(this.pics.indexOf(pic), 1); trouble = `${pic.name} couldn’t be read.`; }
    }
    this.showPics(); this.explain(trouble);
  }

  showPics() {
    const host = $('#pics'); host.hidden = !this.pics.length;
    host.replaceChildren(...this.pics.filter(p => p.url).map(p => {
      const d = document.createElement('div'), img = document.createElement('img'), b = document.createElement('button'); img.src = p.url; img.alt = img.title = p.name; b.type = 'button'; b.textContent = '×'; b.setAttribute('aria-label', `Remove ${p.name}`);
      b.onclick = () => { this.pics.splice(this.pics.indexOf(p), 1); this.showPics(); $('#talk textarea').focus(); }; d.append(img, b); return d;
    }));
  }

  explain(trouble = this.trouble) { this.trouble = trouble; $('#talk label span').textContent = `in ${this.f.project}`; const p = $('#talk p'); p.textContent = trouble || WHEN[this.f.talk?.when || 'later']; p.classList.toggle('bad', !!trouble); $('#talk [type=submit]').disabled = ['closed', 'script', 'waiting'].includes(this.f.talk?.when); }

  async send() {
    const t = $('#talk textarea'), text = t.value.trim(), f = this.f, pics = this.pics.slice(); if (f.talk?.when === 'waiting') return; if (!(text || pics.length) || this.sending || pics.some(p => !p.url)) return;
    this.sending = true; let note = null;
    try { const r = await fetch('/api/say', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ floor: f.id, text, pictures: pics.map(p => ({ name: p.name, data: p.url.slice(p.url.indexOf(',') + 1) })) }) }); if (r.ok) note = await r.json(); } catch { /* the office is closed */ }
    this.sending = false; if (!note) { this.explain('That didn’t get through. Your message is still here, so you can try again.'); return; }
    this.sent = { id: note.id, floor: f.id, heard: false }; this.heard = words(f.main); t.value = ''; this.pics = []; this.showPics(); this.close(); this.say(WHEN[f.talk?.when || 'later'], 'Sent.', 7000);
  }

  /** A line along the bottom of the screen, like a film's subtitles. */
  say(text, who = '', ms = 9000) { const s = $('#said'), b = document.createElement('b'); clearTimeout(this.hide); s.hidden = !text; if (!text) return; b.textContent = who; s.replaceChildren(b, ` ${text}`); this.hide = setTimeout(() => { s.hidden = true; }, ms); }

  /** Follows what became of your message, and what he says back. */
  update(f) {
    if (this.isOpen && this.f && f.id !== this.f.id && f.took !== this.f.id) { $('#talk').hidden = true; $('#view').focus({ preventScroll: true }); this.say('That chat has closed, so your message wasn’t sent. Press T to see it again.', ''); } // or your words would go to a different chat
    this.f = f; if (this.isOpen) this.explain(); const m = this.sent; if (!m || !f || m.floor !== f.id || this.isOpen) return;
    if (!m.heard) { if (f.talk?.notes.find(n => n.id === m.id)?.status !== 'heard') return; m.heard = true; if (!this.inView()) this.say('has your message.', 'Claude', 5000); }
    const now = words(f.main), done = f.main.status === 'idle' || f.main.status === 'failed';
    if (now !== this.heard && (f.main.saying || done)) { this.heard = now; if (!this.inView()) this.say(now.length > 320 ? `${now.slice(0, 319).trimEnd()}…` : now, 'Claude:', done ? 16_000 : 9000); if (done) this.sent = null; }
  }
}
