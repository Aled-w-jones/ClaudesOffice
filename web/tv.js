// The big screen in the break room. It shows your own Stremio: the real thing, in a frame of its own that lies behind the 3D picture, bent into
// place to match the wall. The screen is a hole in the picture that you see the frame through, so whatever stands in front of it covers it properly.
// Stremio is another site's page. It stays shut in its frame: it can't move this page, read it or ask the office for anything, and nothing about you is told to it.
import * as THREE from './vendor/three.min.js';
import { FONT } from './draw.js';
import { is } from './theme.js';

export const HOME = 'http://127.0.0.1:11470/'; // Stremio's own server on this computer. It sends the frame on to its web app
const APPS = `${new URL(HOME).origin} https://app.strem.io https://web.stremio.com`; // the only pages that get to do what is in ALLOW
/** What Stremio may do in its frame. The last three are the same thing under its old and new names: reaching its own server on this computer, once you have said yes. */
export const ALLOW = ['autoplay', 'fullscreen', 'encrypted-media', 'local-network-access', 'local-network', 'loopback-network'].map(what => `${what} ${APPS}`).join('; ');
export const SANDBOX = 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox'; // "same origin" is Stremio's own, never ours. It may open a window to sign you in. It may not move this page
const GRACE = 8; // seconds it stays on after you leave the room, in case you come straight back
const SIZE = { w: 1280, h: 720 }, LEAST = 960; // how big a window Stremio thinks it has, until you walk up to it
const CSS = `
#tv-frame { position: fixed; left: 0; top: 0; border: 0; background: #000; box-shadow: 0 0 0 3px #000; transform-origin: 0 0; visibility: hidden; }
#tv-frame.seen { visibility: visible; }
body.tv-on :is(#pass, #tools, #hint, #speed, #said, #empty, #cross) { display: none !important; }
body.tv-playing #empty { display: none !important; } /* it would sit right in front of the film */
body.tv-live #view { pointer-events: none; } /* so the mouse goes through the hole to Stremio */
#tv-bar { position: fixed; left: 0; right: 0; bottom: 0; min-height: 48px; padding: 5px 12px; box-sizing: border-box; display: flex; align-items: center; justify-content: center; gap: 8px; background: #10171b; color: #fff; font-size: 14px; line-height: 1.25; }
#tv-bar p { margin: 0 8px 0 0; }
#tv-bar button { flex: none; min-height: 36px; border: 1px solid #5b6b73; border-radius: 10px; background: #222d33; color: #fff; padding: 4px 13px; }
#tv-bar button:hover { background: #33424a; }
#tv-bar .back { background: #f2b632; border-color: #f2b632; color: #16282d; font-weight: 700; }
#tv-bar .back:hover { background: #ffd06a; }
#tv-bar :focus-visible { outline: 3px solid #fff; outline-offset: 2px; }
#tv-note { position: fixed; left: 50%; bottom: 120px; transform: translateX(-50%); width: max-content; max-width: min(620px, calc(100vw - 32px)); box-sizing: border-box; margin: 0; padding: 10px 18px; border-radius: 12px; background: rgba(12, 24, 28, .92); color: #fff; font-size: 17px; text-align: center; pointer-events: none; }
@media (max-width: 760px) { #tv-bar { flex-wrap: wrap; } #tv-bar p { order: -1; flex: 1 0 100%; margin: 0; text-align: center; } }
`;
const CARDS = {
  off: ['Stremio', 'Walk up to turn it on'],
  ready: ['Stremio', 'Click to turn it on'],
  checking: ['One moment', 'Looking for Stremio on this computer'],
  missing: ['Stremio isn’t running', 'Open Stremio on this computer and it will come on here'],
  loading: ['One moment', 'Stremio is coming on'],
};

const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const smooth = k => k * k * (3 - 2 * k);

/** The CSS that lays a W by H page exactly over a flat w by h mesh, as `camera` sees it in a window of wide by high. Null if it is behind you, turned away or out of sight. */
export function lay(camera, mesh, { w, h }, { W, H }, wide, high) {
  camera.updateMatrixWorld(); mesh.updateWorldMatrix(true, false);
  const face = new THREE.Vector3(0, 0, 1).transformDirection(mesh.matrixWorld), to = new THREE.Vector3().setFromMatrixPosition(mesh.matrixWorld).sub(new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld));
  if (face.dot(to) >= -0.01) return null;
  const m = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(mesh.matrixWorld).elements;
  const X = [m[0], m[1], m[3]].map(v => v * w / W), Y = [m[4], m[5], m[7]].map(v => -v * h / H), O = [0, 1, 3].map((r, i) => m[12 + r] - X[i] * W / 2 - Y[i] * H / 2); // across, down, and the top left corner
  const px = ([x, y, d]) => [(x + d) * wide / 2, (d - y) * high / 2, d], cols = [X, Y, O].map(px);
  const corners = [[0, 0], [W, 0], [W, H], [0, H]].map(([x, y]) => cols[0].map((v, i) => v * x + cols[1][i] * y + cols[2][i]));
  const near = corners.filter(c => c[2] > 0.01); if (!near.length) return null;
  if (near.length === 4) { const xs = corners.map(c => c[0] / c[2]), ys = corners.map(c => c[1] / c[2]); if (Math.max(...xs) < 0 || Math.min(...xs) > wide || Math.max(...ys) < 0 || Math.min(...ys) > high) return null; }
  const k = 1 / Math.max(...corners.map(c => Math.abs(c[2]))), [a, b, o] = cols.map(c => c.map(v => v * k));
  return { corners: corners.map(c => [c[0] / c[2], c[1] / c[2]]), css: `matrix3d(${[a[0], a[1], 0, a[2], b[0], b[1], 0, b[2], 0, 0, 1, 0, o[0], o[1], 0, o[2]].join(',')})` };
}

export class Tv {
  /** `world` is the building, or a function that gives you the building as it is now. */
  constructor({ walk, camera, renderer, go, calm, world }) {
    Object.assign(this, { walk, camera, renderer, go, calm, on: false, state: 'off', page: null, size: { W: SIZE.w, H: SIZE.h }, away: 0, zoom: 0, tries: 0, allowed: '' });
    this.place = () => (typeof world === 'function' ? world() : world)?.tv;
    document.head.append(el('style', { textContent: CSS })); this.note = el('p', { id: 'tv-note', hidden: true }); this.note.setAttribute('role', 'status'); document.body.append(this.note);
    addEventListener('keydown', e => this.press(e), true); // before the office hears it
    addEventListener('blur', () => setTimeout(() => { if (!this.on && this.page && document.activeElement === this.page) walk.dom.focus({ preventScroll: true }); })); // Stremio only gets the keys while you're at the screen
    setInterval(() => this.minute(), 250);
  }

  // ---------------------------------------------------------------- walking up and stepping back

  enter() {
    const { walk, camera } = this; if (this.on || walk.game || !this.renderer || !this.place()) return;
    Object.assign(this, { on: true, zoom: this.calm.matches ? 1 : 0, settled: false, away: 0, had: walk.caught, pick: walk.onPick, from: { pos: camera.position.clone(), yaw: walk.yaw, pitch: walk.pitch } });
    walk.game = this; walk.trip = null; walk.keys.clear(); walk.vel.set(0, 0, 0); walk.onPick = (x, y, hover) => this.click(x, y, hover); walk.free(); walk.dom.focus({ preventScroll: true });
    this.bar = el('div', { id: 'tv-bar' }); this.bar.setAttribute('role', 'group'); this.bar.setAttribute('aria-label', 'The big screen'); document.body.append(this.bar); document.body.classList.add('tv-on');
    if (/^(off|missing)$/.test(this.state)) this.start(); else this.show();
  }

  leave(goBack = true) {
    if (!this.on) return; const { walk, camera } = this, stand = this.place()?.stand; this.on = false; clearTimeout(this.again); walk.game = null; walk.onPick = this.pick; walk.dom.style.cursor = ''; walk.keys.clear();
    this.bar.remove(); this.bar = null; document.body.classList.remove('tv-on'); if (this.state === 'missing') this.state = 'off'; this.show(); walk.dom.focus({ preventScroll: true });
    Object.assign(walk, { feet: 0, vy: 0, grounded: true, floating: true, hops: 0, peak: 0, viewing: null }); walk.vel.set(0, 0, 0); if (!stand) return;
    if (goBack) { walk.pos.copy(camera.position); walk.pitch = camera.rotation.x; walk.visit(stand); if (this.had) walk.catch(); } else { walk.pos.set(stand.x, stand.y ?? 2.05, stand.z); walk.yaw = stand.yaw || 0; walk.pitch = 0; }
  }

  press(e) {
    if (!this.on || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
    if (e.code === 'Escape' || e.code === 'KeyB') { e.preventDefault(); e.stopImmediatePropagation(); this.leave(); return; }
    if (e.target.closest?.('button')) { if (!/^(Tab|Enter|Space)$/.test(e.code)) e.stopImmediatePropagation(); return; }
    e.stopImmediatePropagation(); if (e.code === 'Enter' && !e.repeat && /^(off|missing)$/.test(this.state)) this.start(); // the office's own shortcuts wait until you step back
  }

  click(x, y, hover) { const waiting = /^(off|missing)$/.test(this.state); if (hover) this.walk.dom.style.cursor = waiting ? 'pointer' : ''; else if (waiting) this.start(); return true; }

  // ---------------------------------------------------------------- on and off

  /** Is Stremio there? If so, put it on the screen. Nothing is loaded before this. `quiet` is for looking again by itself. */
  async start(quiet = false) {
    const turn = ++this.tries; clearTimeout(this.again); if (!quiet) { this.state = 'checking'; this.show(); }
    const there = await fetch(`${HOME}heartbeat`, { mode: 'no-cors', cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout?.(4000) }).then(() => true, () => false); // all we learn is that something answered
    if (turn !== this.tries) return; if (!there) { this.state = 'missing'; if (this.on) this.again = setTimeout(() => this.start(true), 5000); this.show(); return; }
    this.state = 'loading'; await this.permission(); if (turn !== this.tries) return;
    const f = this.page = el('iframe', { id: 'tv-frame', title: 'Stremio', referrerPolicy: 'no-referrer', allow: ALLOW }); f.setAttribute('sandbox', SANDBOX);
    const ready = () => { if (this.page !== f || this.state !== 'loading') return; this.state = 'live'; this.show(); this.measure(); if (this.on && this.settled) f.focus({ preventScroll: true }); };
    f.addEventListener('load', () => { let ours = null; try { ours = f.contentDocument; } catch { /* another site's, as it should be */ } if (ours && this.page === f) this.stop('Something other than Stremio tried to open here, so the big screen is off.'); else ready(); }); setTimeout(ready, 15_000);
    f.src = HOME; this.measure(); this.walk.dom.before(f); this.show(); // it can't be moved about the page later, because that would start it again
  }

  /** Taking the frame away is the only sure way to silence another site's page. */
  stop(why = '') { this.tries++; clearTimeout(this.again); this.page?.remove(); this.page = null; document.body.classList.remove('tv-playing'); this.state = 'off'; this.away = 0; this.show(); this.say(why, 6000); }

  /** Newer browsers ask you before a website may talk to a program on this computer, and Stremio's web app has to. */
  async permission() {
    for (const name of ['loopback-network', 'local-network-access']) try {
      const p = await navigator.permissions.query({ name }); this.allowed = p.state; if (this.asked === p) return;
      p.onchange = () => { const was = this.allowed; this.allowed = p.state; if (was === 'denied' && p.state !== 'denied' && this.page) { this.stop(); this.start(); } else this.show(); }; this.asked = p; return;
    } catch { /* this browser doesn't ask, or calls it something else */ }
  }

  say(text = '', ms = 0) { clearTimeout(this.hush); if (this.note.textContent !== text) this.note.textContent = text; this.note.hidden = !text; if (text && ms) this.hush = setTimeout(() => this.say(), ms); }

  /** Four times a second: have you left the room? There's no turning another site's sound down, so it goes off. It doesn't count while this tab is hidden. */
  minute() {
    if (this.state === 'off' || document.hidden) return; this.away += 0.25; if (this.away < 0.6) return;
    if (this.state !== 'live' && this.state !== 'loading') { this.stop(); return; }
    const left = Math.ceil(GRACE - this.away); if (left > 0) this.say(`You’ve left the break room, so Stremio turns off in ${left}. Go back in to keep it on.`); else this.stop('Stremio is off. Walk up to the big screen to turn it back on.');
  }

  back() { if (this.away >= 0.6 && this.state !== 'off') this.say(); this.away = 0; }

  // ---------------------------------------------------------------- what you see

  /** Takes charge of the screen on the wall. After a change of theme it is a new one. */
  adopt() {
    const mesh = this.place()?.screen; if (!mesh) { this.mesh = null; return null; } if (mesh === this.mesh) return mesh;
    this.card?.map.dispose(); this.card?.dispose(); this.gap?.dispose(); this.mesh = mesh; mesh.geometry.computeBoundingBox(); const b = mesh.geometry.boundingBox; this.flat = { w: b.max.x - b.min.x, h: b.max.y - b.min.y };
    const canvas = el('canvas', { width: SIZE.w, height: SIZE.h }), map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; this.card = new THREE.MeshBasicMaterial({ map, toneMapped: false, fog: false });
    this.gap = new THREE.MeshBasicMaterial({ color: 0, opacity: 0, blending: THREE.NoBlending, toneMapped: false, fog: false }); // the hole: it wipes the picture clear, and is still hidden by what's in front
    this.painted = ''; this.show(); return mesh;
  }

  show() {
    const live = this.state === 'live'; if (this.mesh) { this.mesh.material = live ? this.gap : this.card; if (!live) this.paint(this.state === 'off' && this.on ? 'ready' : this.state); }
    document.body.classList.toggle('tv-live', this.on && live); if (this.on) this.hud();
  }

  paint(id) {
    if (this.painted === id) return; this.painted = id; const canvas = this.card.map.image, c = canvas.getContext('2d'), { width: W, height: H } = canvas, [big, small] = CARDS[id];
    const [dark, light, glow, ink] = is('dungeon') ? ['#120d18', '#33203a', '#ff9a3d', '#ffe7b0'] : is('fab') ? ['#171d21', '#33414a', '#f0b41e', '#ffffff'] : is('gaming') ? ['#070a08', '#18261b', '#6cae60', '#e8f1e6'] : ['#0f2a2c', '#1f5354', '#f2b632', '#fffdf4'];
    const g = c.createRadialGradient(W / 2, H * 0.4, 40, W / 2, H * 0.4, W * 0.62); g.addColorStop(0, light); g.addColorStop(1, dark); c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.strokeStyle = glow; c.lineWidth = 9; c.beginPath(); c.arc(W / 2, 235, 92, 0, 7); c.stroke(); c.fillStyle = glow; c.lineCap = 'round';
    if (id === 'missing') { c.beginPath(); c.moveTo(W / 2, 185); c.lineTo(W / 2, 236); c.stroke(); c.beginPath(); c.arc(W / 2, 235, 48, -0.9, Math.PI + 0.9); c.stroke(); } // an off switch
    else if (id === 'checking' || id === 'loading') for (const x of [-42, 0, 42]) { c.beginPath(); c.arc(W / 2 + x, 235, 12, 0, 7); c.fill(); }
    else { c.beginPath(); c.moveTo(W / 2 - 28, 187); c.lineTo(W / 2 + 52, 235); c.lineTo(W / 2 - 28, 283); c.fill(); }
    c.textAlign = 'center'; c.fillStyle = ink; c.font = `108px ${FONT.hand}`; c.fillText(big, W / 2, 468, W - 100); c.font = `40px ${FONT.text}`; c.globalAlpha = 0.86; c.fillText(small, W / 2, 548, W - 100); c.globalAlpha = 1; this.card.map.needsUpdate = true;
  }

  hud() {
    const { state } = this, button = (text, onclick, className = '') => el('button', { type: 'button', textContent: text, onclick, className }), held = this.bar.contains(document.activeElement);
    const words = { off: 'The big screen is off.', checking: 'Looking for Stremio…', missing: 'Stremio isn’t running. Open it on this computer. The screen looks again every few seconds.', loading: 'Stremio is coming on…', live: 'Stremio has the mouse and keyboard. Sign in here the first time.' };
    if (state === 'live' || state === 'loading') { if (this.allowed === 'prompt') words[state] = 'If your browser asks about apps on this device or your local network, choose Allow. Stremio can’t play without it.'; if (this.allowed === 'denied') words[state] = 'Your browser is stopping Stremio from playing. Click the icon left of the address, and allow apps on this device or your local network.'; }
    const key = `${state} ${words[state]}`; if (this.bar.dataset.key === key) return; this.bar.dataset.key = key;
    const text = el('p', { textContent: words[state] }), rest = state === 'off' ? [button('Turn it on', () => this.start())] : state === 'missing' ? [button('Try again', () => this.start())] : [button('Turn it off', () => this.stop())];
    if (state === 'live') rest.push(button('Open in its own window', () => { this.stop(); open(HOME, '_blank', 'noopener,noreferrer'); })); text.setAttribute('role', 'status');
    this.bar.replaceChildren(button('Step back', () => this.leave(), 'back'), text, ...rest); if (held) this.bar.querySelector('.back').focus();
  }

  /** Puts the frame where the screen is. Up close it sits square to the pixels, so writing is sharp. */
  measure() {
    const f = this.page, mesh = this.mesh; if (!f || !mesh) return; if (document.fullscreenElement === f) return;
    const wide = innerWidth, high = innerHeight; let at = lay(this.camera, mesh, this.flat, this.size, wide, high), css = at?.css || '';
    if (this.on && this.settled && at) {
      const [a, , c] = at.corners, w = c[0] - a[0], W = Math.max(LEAST, Math.round(w)), H = Math.round(W * this.flat.h / this.flat.w), k = Math.abs(W - w) < 1 ? 1 : w / W; this.size = { W, H }; css = `translate(${Math.round(a[0])}px, ${Math.round(a[1])}px) scale(${k})`;
    }
    const { W, H } = this.size, box = `${W} ${H}`; if (f.dataset.box !== box) { f.dataset.box = box; f.style.width = `${W}px`; f.style.height = `${H}px`; }
    const seen = !!at && this.state === 'live'; f.classList.toggle('seen', seen); document.body.classList.toggle('tv-playing', seen && !this.away); if (at && f.style.transform !== css) f.style.transform = css;
  }

  /** While you're at the screen. */
  frame(dt) {
    const { walk, camera } = this, mesh = this.adopt(); if (!mesh) { this.leave(false); return; } this.back(); mesh.updateWorldMatrix(true, false);
    const size = mesh.getWorldScale(new THREE.Vector3()), w = this.flat.w * size.x, h = this.flat.h * size.y, out = new THREE.Vector3(0, 0, 1).transformDirection(mesh.matrixWorld), room = this.bar.offsetHeight + 6;
    const far = Math.max(h / Math.max(0.3, 1 - 2 * room / innerHeight), w / Math.max(0.5, 1 - 24 / innerWidth) / camera.aspect) / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)); // far enough back that the bar never covers it
    const to = mesh.getWorldPosition(new THREE.Vector3()).addScaledVector(out, far), yaw = Math.atan2(out.x, out.z), pitch = -Math.asin(out.y), { from } = this;
    this.zoom = Math.min(1, this.zoom + dt / 0.7); const k = smooth(this.zoom), turn = Math.atan2(Math.sin(yaw - from.yaw), Math.cos(yaw - from.yaw));
    walk.yaw = from.yaw + turn * k; walk.pitch = from.pitch + (pitch - from.pitch) * k; camera.position.lerpVectors(from.pos, to, k); camera.rotation.set(walk.pitch, walk.yaw, 0);
    if (this.zoom === 1 && !this.settled) { this.settled = true; if (this.state === 'live') this.page.focus({ preventScroll: true }); } this.measure();
  }

  /** While you're about the office. `near` means you are in the room. */
  idle(dt, near) { this.adopt(); if (near) this.back(); this.measure(); }
}
