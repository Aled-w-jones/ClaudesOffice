// The arcade machine in the break room. Walk up to it and your view glides into its screen; from there it has the keys and the mouse, as play.js does in a map.
// Three parts: Store keeps saved games and best scores, Cabinet is everything on the screen (the menu, the pause and the games), and Arcade joins it to the room.
// Store and Cabinet touch nothing in the page, so the tests can play them. A game that goes wrong is put out of order and never stops the machine.
import * as THREE from './vendor/three.min.js';
import GAMES from './games/index.js';

const W = 640, H = 480, SHARP = 2, KEEP = 'office-arcade', GLIDE = 0.5, SAVE_EVERY = 3, HUSH = 0.07; // SHARP: canvas dots to one dot of the picture. HUSH: how loud it gets, out of 1
const TYPE = '"Courier New", monospace', C = { back: '#0b1020', panel: '#151d36', line: '#33406b', ink: '#f2f5ff', soft: '#a9b6dc', on: '#ffd25e', dark: '#141a2e', good: '#7be0a0', bad: '#ff9a8a' };
const INKS = { g: '#5fd47a', w: '#f2f5ff', r: '#ff6b5e', p: '#c58bff', c: '#5fd3ff', o: '#ffa24d', b: '#8fa4e8', y: '#ffd25e' };
const WAYS = { ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0] };
const number = v => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0), smooth = k => k * k * (3 - 2 * k), plainObject = v => !!v && typeof v === 'object' && !Array.isArray(v);

// ---------------------------------------------------------------- what is kept

/** Saved games, best scores and whether the sound is on. `open` returns localStorage, or throws. When nothing can be written it all still works until you close the page. */
export class Store {
  constructor(open) { this.open = open; this.unsaved = new Set(); this.full = false; this.data = this.read() || { sound: true, games: new Map() }; }

  /** What is in the browser now, with anything damaged left out. Null if it can't be read at all. */
  read() {
    let raw; try { raw = JSON.parse(this.open().getItem(KEEP)); } catch { return null; } if (!plainObject(raw)) return null;
    const games = new Map(); for (const [id, g] of Object.entries(plainObject(raw.games) ? raw.games : {})) if (plainObject(g)) games.set(id, { save: plainObject(g.save) ? g.save : null, best: number(g.best) });
    return { sound: raw.sound !== false, games };
  }

  game(id) { return this.data.games.get(id) || { save: null, best: 0 }; }

  /** Keeps a game (or null, once it is over) and a score. Another tab may have written since, so its games are read again first and the better score wins. */
  keep(id, save, score = 0) {
    save = JSON.parse(JSON.stringify(save)); const mine = this.game(id), now = this.read(), best = Math.max(mine.best, number(score), now?.games.get(id)?.best || 0), same = best === mine.best && JSON.stringify(save) === JSON.stringify(mine.save);
    this.data.games.set(id, { save, best }); if (same && !this.unsaved.size) return;
    if (now) for (const [other, g] of now.games) if (other !== id && !this.unsaved.has(other)) this.data.games.set(other, g);
    this.unsaved.add(id); this.write();
  }

  set sound(on) { this.data.sound = on; this.write(); }
  get sound() { return this.data.sound; }

  write() {
    try { this.open().setItem(KEEP, JSON.stringify({ v: 1, sound: this.data.sound, games: Object.fromEntries(this.data.games) })); this.unsaved.clear(); this.full = false; } catch { this.full = true; }
  }
}

// ---------------------------------------------------------------- what is on the screen

const lines = (c, text, wide) => { const out = ['']; for (const word of String(text).split(/\s+/)) { const next = `${out.at(-1)} ${word}`.trim(); if (out.at(-1) && c.measureText(next).width > wide) out.push(word); else out[out.length - 1] = next; } return out; };
const write = (c, text, x, y, size, color = C.ink, align = 'left') => { c.font = `bold ${size}px ${TYPE}`; c.textAlign = align; c.textBaseline = 'alphabetic'; c.fillStyle = color; c.fillText(text, x, y); };
const art = (c, rows, x, y, dot) => { for (let j = 0; j < rows.length; j++) for (let i = 0; i < rows[j].length; i++) { const ink = INKS[rows[j][i]]; if (ink) { c.fillStyle = ink; c.fillRect(x + i * dot, y + j * dot, dot, dot); } } };
const score = n => Math.round(n).toLocaleString('en-GB');

/** `at` is what you are looking at: menu, loading, ready (the keys, before a game), play, pause, over or broken. */
export class Cabinet {
  constructor({ games = GAMES, store, sound = () => {}, calm = () => false, leave = () => {}, rand = Math.random }) {
    Object.assign(this, { games, store, noise: sound, calm, leave, rand, at: 'menu', entry: games[0], spec: null, game: null, t: 0, buttons: [], picked: 0, held: new Set(), pressed: new Set(), arm: null, tries: new Map(), out: new Set(), mouse: { x: W / 2, y: H / 2, seen: false } });
    this.show('menu');
  }

  blip(...a) { if (this.store.sound) this.noise(...a); }

  // -------------------------------------------------------------- getting from one thing to the next

  show(at) {
    this.at = at; this.since = 0; this.arm = null; const b = (id, name, x, y, w, h, act) => ({ id, name, x, y, w, h, act }), sound = (x, y, w, h) => b('sound', `Sound ${this.store.sound ? 'on' : 'off'}`, x, y, w, h, () => this.hush()), { entry } = this, middle = 195;
    this.buttons = {
      menu: () => [...this.games.map((g, i) => b(g.id, g.name, 20 + i % 2 * 304, 84 + Math.floor(i / 2) * 98, 296, 88, () => this.choose(g))), sound(20, 428, 296, 36), b('leave', 'Walk away', 324, 428, 296, 36, () => this.leave())],
      loading: () => [b('menu', 'Back to the games', middle, 330, 250, 40, () => this.menu())],
      ready: () => (this.store.game(entry.id).save ? [b('resume', 'Carry on', 20, 420, 190, 42, () => this.start(true)), b('new', 'New game', 225, 420, 190, 42, () => this.start(false)), b('menu', 'Back', 430, 420, 190, 42, () => this.menu())] : [b('new', 'Play', 20, 420, 292, 42, () => this.start(false)), b('menu', 'Back', 328, 420, 292, 42, () => this.menu())]),
      play: () => [],
      pause: () => [b('resume', 'Carry on', middle, 192, 250, 38, () => this.carryOn()), b('again', 'Start again', middle, 238, 250, 38, () => this.start(false)), sound(middle, 284, 250, 38), b('menu', 'Back to the games', middle, 330, 250, 38, () => this.menu())],
      over: () => [b('again', 'Play again', middle, 270, 250, 42, () => this.start(false)), b('menu', 'Back to the games', middle, 322, 250, 42, () => this.menu())],
      broken: () => [b('again', 'Try again', middle, 270, 250, 42, () => this.choose(entry)), b('menu', 'Back to the games', middle, 322, 250, 42, () => this.menu())],
    }[at](); this.picked = at === 'menu' ? Math.max(0, this.games.indexOf(entry)) : 0;
  }

  hush() { this.store.sound = !this.store.sound; for (const b of this.buttons) if (b.id === 'sound') b.name = `Sound ${this.store.sound ? 'on' : 'off'}`; this.blip(660, 0.08); }

  menu() { this.stop(); this.wait = null; this.show('menu'); }

  async choose(entry) {
    this.entry = entry; const wait = this.wait = {}; this.show('loading'); const n = this.tries.get(entry.id) || 0;
    try { const spec = (await entry.load(n)).default; if (this.wait !== wait) return; if (typeof spec?.create !== 'function') throw new Error(`${entry.id} is not a game`); this.spec = spec; this.show('ready'); } catch (e) { if (this.wait !== wait) return; this.tries.set(entry.id, n + 1); this.fail(e); }
  }

  /** A new game, or the one you left. If the one you left can't be opened you get a new one. */
  start(resume) {
    const { entry, spec, store } = this, kept = resume ? store.game(entry.id).save : null; this.game = null; this.held.clear(); this.pressed.clear();
    const make = save => { const g = spec.create({ save, sound: (...a) => { if (this.at === 'play') this.blip(...a); }, rand: this.rand, calm: !!this.calm() }); if (typeof g?.step !== 'function' || typeof g.draw !== 'function') throw new Error(`${entry.id} would not start`); return g; };
    try { let g; try { g = make(kept && structuredClone(kept)); } catch (e) { if (!kept) throw e; console.error(e); g = make(null); } this.game = g; } catch (e) { this.fail(e); return; }
    this.before = store.game(entry.id).best; this.out.delete(entry.id); this.saved = 0; this.show('play'); this.hold = kept && !spec.mouse ? 1 : 0; if (!resume) this.save();
  }

  /** Runs a bit of the game, and puts it out of order if it throws. */
  ask(what, ...args) { const g = this.game; if (typeof g?.[what] !== 'function') return null; try { return g[what](...args); } catch (e) { this.fail(e); return null; } }

  /** What was last kept of the game stays kept, so nothing is lost. */
  fail(e) { console.error(e); this.game = null; this.wait = null; this.held.clear(); this.pressed.clear(); this.out.add(this.entry.id); this.show('broken'); }

  save() { const { game, entry } = this; if (!game) return; if (game.over) { this.store.keep(entry.id, null, game.score); return; } const save = this.ask('save'); if (this.game) try { this.store.keep(entry.id, plainObject(save) ? save : null, game.score); } catch (e) { console.error(e); } }

  /** Every key and button is let go. */
  release() { this.held.clear(); this.pressed.clear(); this.arm = null; this.ask('release'); }

  pause() { if (this.at !== 'play') return; this.release(); this.save(); if (this.at === 'play') this.show('pause'); }
  carryOn() { this.show('play'); this.hold = this.spec.mouse ? 0 : 0.6; }

  /** Keeps the game and puts it away. */
  stop() { if (!this.game) return; this.release(); this.save(); this.game = null; }

  /** Escape: from a game to the list of games, and from the list back into the room. */
  back() { if (this.at === 'menu') this.leave(); else { this.blip(300, 0.07); this.menu(); } }

  // -------------------------------------------------------------- keys and pointer

  get choosing() { return this.at !== 'play' && !(this.at === 'over' && this.since < 0.7); } // a moment's grace, so that the key you were hammering doesn't choose for you
  /** M is the sound, unless the game wants it. */
  get ownsM() { return this.at === 'play' && !!this.spec.keys?.some(([k]) => /\bM\b/.test(k)); }

  key(code, down) {
    if (!down) { if (this.held.delete(code)) this.ask('key', code, false); return; }
    if (code === 'KeyB') { this.leave(); return; } if (code === 'Escape') { this.back(); return; } if (code === 'KeyM' && !this.ownsM) { this.hush(); return; }
    if (code === 'KeyP' && this.at === 'play') { this.pause(); return; }
    if (this.at === 'play') { if (code === 'KeyR') { this.pause(); if (this.at === 'pause') this.picked = 1; return; } this.held.add(code); this.ask('key', code, true); return; } // R asks first, because it sits next to the keys you play with
    if (!this.choosing) return;
    if (code === 'KeyP' && this.at === 'pause') { this.carryOn(); return; } if (code === 'KeyR') { const b = this.buttons.find(q => q.id === 'again' || q.id === 'new'); if (b) this.use(b); return; }
    if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space') { this.use(this.buttons[this.picked]); return; }
    if (WAYS[code]) this.move(...WAYS[code]);
  }

  /** The nearest button that way. */
  move(dx, dy) {
    const mid = b => [b.x + b.w / 2, b.y + b.h / 2], [x, y] = mid(this.buttons[this.picked]); let best = Infinity, to = -1;
    this.buttons.forEach((b, i) => { const [u, v] = mid(b), along = (u - x) * dx + (v - y) * dy, off = Math.abs((u - x) * dy) + Math.abs((v - y) * dx); if (along > 4 && along + off * 3 < best) { best = along + off * 3; to = i; } });
    if (to >= 0) { this.picked = to; this.blip(440, 0.04); }
  }

  use(b) { if (!b) return; this.blip(620, 0.07, { to: 880 }); b.act(); }

  /** `out` means the pointer is off the edge of the screen: then a drag goes on, but nothing new starts. */
  pointer(type, x, y, button = 0, out = false) {
    Object.assign(this.mouse, { x, y, seen: !out });
    if (this.at === 'play') {
      if (type === 'down') { if (out) return; this.pressed.add(button); } else if (type === 'up' && !this.pressed.delete(button)) return; else if (type === 'move' && out && !this.pressed.size) return;
      if (this.spec.mouse) this.ask('pointer', type, x, y, button); return;
    }
    const i = out ? -1 : this.buttons.findIndex(b => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h), b = this.buttons[i]; if (!this.choosing) return;
    if (type === 'move' && b && this.picked !== i) this.picked = i; if (button) return; // clicks count when you let go, so letting go never lands in the game that opens
    if (type === 'down') this.arm = b || null; else if (type === 'up') { const { arm } = this; this.arm = null; if (b && b === arm) { this.picked = i; this.use(b); } }
  }

  // -------------------------------------------------------------- every frame

  step(dt) {
    this.t += dt; this.since += dt; if (this.at !== 'play') return; if (this.hold > 0) { this.hold -= dt; return; }
    this.ask('step', Math.min(0.1, dt)); const { game } = this; if (!game) return;
    if (game.over) { this.release(); if (!this.game) return; this.score = number(game.score); this.record = this.score > this.before; this.won = !!game.won; this.save(); if (this.game) this.show('over'); return; }
    this.saved += dt; if (this.saved > SAVE_EVERY) { this.saved = 0; this.save(); }
  }

  /** Paints the 640 by 480 picture. */
  draw(c) {
    if (this.game) { c.save(); try { this.game.draw(c); c.restore(); } catch (e) { c.reset?.(); this.fail(e); return false; } }
    const { at } = this; if (at === 'play') { if (this.hold > 0) { c.fillStyle = 'rgba(11,16,32,.55)'; c.fillRect(0, 206, W, 64); write(c, 'Ready?', W / 2, 250, 36, C.on, 'center'); } return true; }
    if (at === 'over' && this.since < 0.7) return true;
    if (at === 'pause' || at === 'over') { c.fillStyle = 'rgba(6,9,20,.7)'; c.fillRect(0, 0, W, H); c.fillStyle = C.back; c.fillRect(150, 90, 340, 312); c.strokeStyle = C.line; c.lineWidth = 3; c.strokeRect(151.5, 91.5, 337, 309); } else { c.fillStyle = C.back; c.fillRect(0, 0, W, H); }
    this[`${at}Page`](c); for (const [i, b] of this.buttons.entries()) if (!this.games.some(g => at === 'menu' && g.id === b.id)) this.button(c, b, i === this.picked); return true;
  }

  button(c, b, on) { c.fillStyle = on ? C.on : C.panel; c.fillRect(b.x, b.y, b.w, b.h); c.strokeStyle = on ? C.on : C.line; c.lineWidth = 2; c.strokeRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2); write(c, b.name, b.x + b.w / 2, b.y + b.h / 2 + 6, 19, on ? C.dark : C.ink, 'center'); }

  menuPage(c) {
    write(c, 'Pick a game', 20, 44, 32, C.on); write(c, this.store.full ? 'This browser won’t keep your games' : 'Games save themselves', 20, 68, 16, this.store.full ? C.bad : C.soft);
    this.games.forEach((g, i) => {
      const b = this.buttons[i], on = this.picked === i, { save, best } = this.store.game(g.id), out = this.out.has(g.id), lift = on && !this.calm() ? Math.round(Math.sin(this.t * 6)) : 0;
      c.fillStyle = on ? '#24305a' : C.panel; c.fillRect(b.x, b.y, b.w, b.h); c.strokeStyle = on ? C.on : C.line; c.lineWidth = on ? 4 : 2; c.strokeRect(b.x + 2, b.y + 2, b.w - 4, b.h - 4);
      c.globalAlpha = out ? 0.35 : 1; art(c, g.art, b.x + 14, b.y + 14 + lift, 6); c.globalAlpha = 1; write(c, g.name, b.x + 88, b.y + 34, 22);
      write(c, best ? `Best ${score(best)}` : 'No score yet', b.x + 88, b.y + 55, 16, C.soft); if (out) write(c, 'Out of order', b.x + 88, b.y + 75, 16, C.bad); else if (save) write(c, 'Waiting for you', b.x + 88, b.y + 75, 16, C.good);
    });
    const g = this.games[this.picked]; write(c, g ? g.blurb : this.buttons[this.picked].id === 'sound' ? 'M does this too.' : 'Back into the break room. B does this too.', 20, 402, 18, C.ink);
  }

  loadingPage(c) { write(c, this.entry.name, W / 2, 200, 36, C.on, 'center'); write(c, 'Switching it on', W / 2, 240, 18, C.soft, 'center'); }

  /** The keys, before you start. */
  readyPage(c) {
    const { spec, entry } = this, { save, best } = this.store.game(entry.id), keys = [...(spec.keys || []), ['P', 'pause'], ['Esc', 'back to the games']];
    let size = 19, rows, tall, wide; do { c.font = `bold ${--size}px ${TYPE}`; wide = Math.max(...keys.map(([k]) => c.measureText(k).width)); rows = keys.map(([k, does]) => [k, lines(c, does, 540 - wide)]); tall = rows.reduce((n, [, l]) => n + l.length * size * 1.25 + size * 0.3, 0); } while (size > 14 && (tall > 256 || wide > 240)); // as big as will fit
    art(c, entry.art, 20, 20, 7); write(c, entry.name, 108, 52, 36, C.on); c.font = `bold 17px ${TYPE}`; lines(c, spec.blurb || entry.blurb, 510).slice(0, 3).forEach((l, i) => write(c, l, 108, 76 + i * 20, 17, C.ink));
    if (best) write(c, `Best ${score(best)}`, 620, 48, 18, C.soft, 'right'); c.fillStyle = C.panel; c.fillRect(20, 132, 600, 272);
    c.font = `bold ${size}px ${TYPE}`; const left = 320 - (wide + 20 + Math.max(...rows.flatMap(([, l]) => l.map(t => c.measureText(t).width)))) / 2 + wide; let y = 132 + (272 - tall) / 2 + size;
    for (const [key, does] of rows) { write(c, key, left, y, size, C.on, 'right'); for (const l of does) { write(c, l, left + 20, y, size); y += size * 1.25; } y += size * 0.3; } if (save) write(c, 'Your last game is waiting', 620, 122, 16, C.good, 'right');
  }

  pausePage(c) { write(c, 'Paused', W / 2, 136, 34, C.on, 'center'); const n = number(this.game.score); write(c, n ? `Score ${score(n)}` : this.entry.name, W / 2, 168, 18, C.soft, 'center'); write(c, 'B walks away', W / 2, 390, 15, C.soft, 'center'); }

  overPage(c) {
    write(c, this.won ? 'You did it!' : 'Game over', W / 2, 142, 36, this.won ? C.good : C.on, 'center'); if (this.score) write(c, `Score ${score(this.score)}`, W / 2, 180, 22, C.ink, 'center');
    const best = this.store.game(this.entry.id).best; if (this.record) { if (this.calm() || this.t % 0.8 < 0.55) write(c, 'Your best yet!', W / 2, 216, 22, C.good, 'center'); } else if (best) write(c, `Best ${score(best)}`, W / 2, 214, 18, C.soft, 'center');
  }

  brokenPage(c) { write(c, 'Out of order', W / 2, 180, 36, C.bad, 'center'); write(c, `${this.entry.name} stopped working.`, W / 2, 216, 18, C.ink, 'center'); write(c, 'The other games are fine.', W / 2, 240, 18, C.soft, 'center'); }

  /** Shown when nobody is playing. `t` stands still for people who like less movement. */
  attract(c, t) {
    c.fillStyle = C.back; c.fillRect(0, 0, W, H); const n = Math.floor(t / 3) % this.games.length, g = this.games[n], { save, best } = this.store.game(g.id);
    for (let i = 0; i < 40; i++) { c.fillStyle = i % 3 ? '#26315a' : '#4a5a94'; c.fillRect((i * 97) % W, (i * 53 + t * (12 + i % 3 * 14)) % H, 4, 4); }
    write(c, 'Time to kill?', W / 2, 88, 52, C.on, 'center'); art(c, g.art, W / 2 - 80, 122 + Math.round(Math.sin(t * 3) * 5), 16); write(c, g.name, W / 2, 344, 44, C.ink, 'center');
    write(c, save ? 'Waiting for you' : best ? `Best ${score(best)}` : 'No score yet', W / 2, 382, 26, save ? C.good : C.soft, 'center'); if (t % 1.6 < 1.1) write(c, 'Walk up to play', W / 2, 446, 32, C.on, 'center');
  }

  /** The machine's own pointer, for when the page has caught the real one. */
  arrow(c) { const { x, y } = this.mouse; c.beginPath(); for (const [u, v] of [[0, 0], [0, 19], [4.6, 15], [8, 22.5], [11.4, 21], [8, 13.8], [14, 13.4]]) c.lineTo(x + u, y + v); c.closePath(); c.fillStyle = '#fff'; c.strokeStyle = '#10152a'; c.lineWidth = 2; c.lineJoin = 'round'; c.stroke(); c.fill(); }
}

// ---------------------------------------------------------------- the machine in the room

const CSS = `
body.arcade :is(#pass, #tools, #hint, #speed, #cross, #said, #empty) { display: none !important; }
body.arcade #alert { max-width: var(--beside, 300px) !important; }
#arcade { position: fixed; display: flex; flex-direction: column; align-items: flex-start; gap: 9px; box-sizing: border-box; padding: 14px 16px; border-radius: 12px; background: rgba(14, 26, 30, .84); color: #fff; font-size: 15px; line-height: 1.3; }
#arcade.side { right: 12px; bottom: 16px; }
#arcade.below { left: 50%; bottom: 8px; transform: translateX(-50%); flex-flow: row wrap; justify-content: center; align-items: center; gap: 4px 16px; width: max-content; max-width: calc(100vw - 16px); padding: 7px 12px; }
#arcade.none { right: 6px; bottom: 4px; padding: 0; background: none; } #arcade.none span { display: none; }
#arcade.none button { padding: 3px 10px; font-size: 14px; }
#arcade span { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 8px; } #arcade kbd { max-width: 100%; margin: 0; background: #fff; color: #16282d; }
#arcade.side span { display: block; max-width: 100%; } #arcade.side kbd { display: inline-block; margin-right: 8px; white-space: normal; overflow-wrap: anywhere; }
#arcade:is(.below, .none) .game { display: none; }
#arcade button { padding: 8px 14px; border: 0; border-radius: 9px; background: #f2b632; color: #16282d; font: inherit; font-weight: 700; cursor: pointer; }
`;
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), turn = a => Math.atan2(Math.sin(a), Math.cos(a));

/** The corner of a screen where its picture starts, and its two edges, wherever it stands in the building. */
function sides(screen) {
  screen.updateWorldMatrix(true, false); const { position, uv } = screen.geometry.attributes, corner = (u, v) => { let best = 0, d = 9; for (let i = 0; i < uv.count; i++) { const e = Math.hypot(uv.getX(i) - u, uv.getY(i) - v); if (e < d) { d = e; best = i; } } return new THREE.Vector3().fromBufferAttribute(position, best).applyMatrix4(screen.matrixWorld); };
  const at = corner(0, 1); return { at, across: corner(1, 1).sub(at), down: corner(0, 0).sub(at) };
}

/** Where to stand so that a screen fills `part` of the window, by height or by width, whichever is tighter. */
export function facing(screen, camera, part = 0.92) {
  const { at, across, down } = sides(screen), out = new THREE.Vector3().crossVectors(down, across).normalize(), half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), d = Math.max(down.length() / 2 / half, across.length() / 2 / (half * camera.aspect)) / part;
  const p = at.addScaledVector(across, 0.5).addScaledVector(down, 0.5).addScaledVector(out, d); return { x: p.x, y: p.y, z: p.z, yaw: Math.atan2(out.x, out.z), pitch: -Math.asin(clamp(out.y, -1, 1)) };
}

export class Arcade {
  /** `world` is the building, or a function that returns it, because a new theme puts up a new one. */
  constructor({ walk, camera, renderer, go, calm, world, games = GAMES }) {
    let storage = () => localStorage; Object.assign(this, { walk, camera, renderer, go, calm, on: false, zoom: 0, near: null, far: null, rest: 0, buttons: 0, last: null, house: typeof world === 'function' ? world : () => world });
    this.cabinet = new Cabinet({ games, store: new Store(storage), sound: (...a) => this.sound(...a), calm: () => calm.matches, leave: () => this.leave() });
    addEventListener('keydown', e => this.press(e, true), true); addEventListener('keyup', e => this.press(e, false), true); // before the office hears them
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) walk.dom.addEventListener(type, e => this.point(e), true);
    const away = () => { if (this.on) { this.cabinet.pause(); this.cabinet.release(); this.buttons = 0; } }; addEventListener('blur', away); document.addEventListener('visibilitychange', () => { if (document.hidden) away(); });
    addEventListener('pagehide', () => { if (this.on) this.cabinet.save(); }); addEventListener('resize', () => { this.placed = ''; });
    document.addEventListener('pointerlockchange', () => this.lock());
  }

  get place() { return this.house()?.arcade || null; }
  /** You are reading or typing something, so the machine waits. */
  get blocked() { return !!document.querySelector('dialog[open], #talk:not([hidden])'); }

  // -------------------------------------------------------------- in and out

  enter() {
    const { walk, camera, place } = this; if (this.on || !this.renderer || !place) return; walk.game?.leave(false);
    if (!this.style) { this.style = el('style', { textContent: CSS }); document.head.append(this.style); }
    Object.assign(this, { on: true, zoom: this.calm.matches ? 1 : 0, from: { pos: camera.position.clone(), yaw: walk.yaw, pitch: walk.pitch }, pick: walk.onPick, caught: walk.caught, buttons: 0, last: null, placed: '', told: '' });
    walk.game = this; walk.trip = null; walk.onPick = () => true; walk.keys.clear(); walk.dom.style.cursor = ''; this.home(); document.body.classList.add('arcade'); walk.dom.focus({ preventScroll: true });
    this.keys = el('div', { id: 'arcade' }); document.body.append(this.keys); this.cabinet.menu(); Object.assign(this.cabinet.mouse, { x: W / 2, y: H / 2, seen: walk.caught });
    this.sharp ||= Object.assign(document.createElement('canvas'), { width: W * SHARP, height: H * SHARP }); this.crisp = this.texture(this.sharp); this.crisp.generateMipmaps = false; this.crisp.minFilter = THREE.LinearFilter; this.hang(this.crisp); this.paint();
  }

  /** You are really standing in front of the machine, so nothing that happens next can leave you inside it. */
  home() { const { walk, place } = this, s = place?.stand; if (s) walk.pos.set(s.x, s.y ?? 2.05, s.z); walk.vel.set(0, 0, 0); Object.assign(walk, { feet: 0, vy: 0, grounded: true, floating: true, far: false, hops: 0, peak: 0, viewing: null }); }

  /** `goBack` is false when walk.visit is already taking you somewhere else. */
  leave(goBack = true) {
    if (!this.on) return; const { walk, camera, place } = this, pose = { pos: camera.position.clone(), yaw: camera.rotation.y, pitch: camera.rotation.x }; this.on = false; this.cabinet.menu(); walk.game = null; walk.onPick = this.pick; walk.dom.style.cursor = ''; walk.keys.clear();
    this.keys.remove(); document.body.classList.remove('arcade'); this.audio?.suspend?.().catch?.(() => {}); this.home(); walk.yaw = place?.stand.yaw || 0; walk.pitch = 0;
    this.rest = 0; this.idle(0, true); this.crisp?.dispose(); this.crisp = null; if (!goBack) return;
    if (place) { walk.pos.copy(pose.pos); walk.yaw = pose.yaw; walk.pitch = pose.pitch; walk.visit(place.stand); } walk.dom.focus({ preventScroll: true }); if (this.caught && !walk.caught) walk.catch(); // you walked in looking with the mouse, so you walk out the same way
  }

  // -------------------------------------------------------------- the glass

  texture(canvas) { const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; return map; }

  /** Puts a picture on the screen that is there now. */
  hang(map) {
    const screen = this.place?.screen; if (!screen) return; if (screen.material !== this.glass) { const old = screen.material; this.glass = new THREE.MeshBasicMaterial({ toneMapped: false, fog: false }); screen.material = this.glass; for (const m of [].concat(old || [])) { m.map?.dispose(); m.dispose(); } }
    if (this.glass.map !== map) { this.glass.map = map; this.glass.needsUpdate = true; }
  }

  /** Faint lines and darker corners, like an old tube. Light enough that small letters stay easy to read. */
  tube() {
    if (this.lines) return this.lines; const s = this.lines = Object.assign(document.createElement('canvas'), { width: W * SHARP, height: H * SHARP }), c = s.getContext('2d'); c.fillStyle = 'rgba(0,0,0,.09)'; for (let y = 0; y < s.height; y += 4) c.fillRect(0, y, s.width, 2);
    const g = c.createRadialGradient(s.width / 2, s.height / 2, s.height * 0.62, s.width / 2, s.height / 2, s.height * 0.86); g.addColorStop(0, 'rgba(0,0,12,0)'); g.addColorStop(1, 'rgba(0,0,12,.2)'); c.fillStyle = g; c.fillRect(0, 0, s.width, s.height); return s;
  }

  paint() {
    const c = this.sharp.getContext('2d'), { cabinet } = this, ready = () => { c.setTransform(SHARP, 0, 0, SHARP, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; }; ready();
    if (!cabinet.draw(c)) { ready(); cabinet.draw(c); } ready(); if (this.walk.caught && (cabinet.at !== 'play' || cabinet.spec.mouse)) cabinet.arrow(c);
    c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(this.tube(), 0, 0); if (this.crisp) this.crisp.needsUpdate = true;
  }

  /** Nobody is playing: a small picture, a few times a second, and only when you are in the room. */
  idle(dt, near) {
    if (this.on || !this.place) return; const fresh = !this.far || this.place.screen.material !== this.glass || this.glass.map !== this.far.map; if (!this.far) { const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H }); this.far = { canvas, map: this.texture(canvas), t: 0 }; }
    if (fresh) this.hang(this.far.map); if (near && !this.calm.matches) this.far.t += dt; this.rest -= dt; if (!fresh && (!near || this.rest > 0 || this.calm.matches)) return; this.rest = 0.1;
    const c = this.far.canvas.getContext('2d'); this.cabinet.attract(c, this.far.t); c.drawImage(this.tube(), 0, 0, W, H); this.far.map.needsUpdate = true;
  }

  // -------------------------------------------------------------- sound

  /** One blip. Browsers only allow sound after a key or a click, which is how you got here. */
  sound(freq, seconds, { type = 'square', to = freq, volume = 1 } = {}) {
    try {
      const Audio = window.AudioContext || window.webkitAudioContext; if (!this.audio) { this.audio = new Audio(); this.voices = 0; } const a = this.audio; if (a.state === 'suspended') a.resume().catch(() => {});
      if (this.voices >= 12 || !(freq > 0) || !(seconds > 0) || !(volume > 0)) return; const o = a.createOscillator(), g = a.createGain(), t = a.currentTime, long = Math.min(seconds, 3), loud = HUSH * Math.min(1, volume) * (type === 'sine' || type === 'triangle' ? 1.8 : 1);
      o.type = ['sine', 'square', 'sawtooth', 'triangle'].includes(type) ? type : 'square'; o.frequency.setValueAtTime(clamp(freq, 20, 12_000), t); if (to > 0 && to !== freq) o.frequency.exponentialRampToValueAtTime(clamp(to, 20, 12_000), t + long);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(loud, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.004 + long); o.connect(g).connect(a.destination); this.voices++; o.onended = () => { this.voices--; g.disconnect(); }; o.start(t); o.stop(t + long + 0.02);
    } catch { /* it plays in silence */ }
  }

  // -------------------------------------------------------------- keys and mouse

  press(e, down) {
    if (!this.on) return; const { cabinet } = this; if (!down) { if (cabinet.held.has(e.code)) { e.stopImmediatePropagation(); cabinet.key(e.code, false); } return; }
    if (this.blocked || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || /^(F\d+|Tab)$/.test(e.code)) return; // Ctrl still gets you the mouse
    if (e.target.tagName === 'BUTTON' && /^(Enter|Space)$/.test(e.code)) return;
    e.preventDefault(); e.stopImmediatePropagation(); if (e.repeat) return; if (e.code === 'Escape') this.escape(); else cabinet.key(e.code, true);
  }

  /** Browsers use Escape to let go of the mouse. Some tell us about the key as well and some don't, so whichever comes first counts and the other is ignored. */
  escape() { const now = performance.now(); if (now - (this.escaped || -1e4) < 400) return; this.escaped = now; this.cabinet.key('Escape', true); }

  lock() {
    if (!this.on) return; const { walk, cabinet } = this; this.buttons = 0; cabinet.release(); if (walk.caught) { cabinet.mouse.seen = true; return; } const held = walk.held;
    setTimeout(() => { if (this.on && !held && !walk.held && !walk.caught && !this.blocked && !document.hidden && document.hasFocus()) this.escape(); }, 60); // not Escape if you held Ctrl, opened something, or went to another window
  }

  /** Where the real pointer is on the picture. */
  spot(e) {
    const ray = this.ray ||= new THREE.Raycaster(), { at, across, down } = sides(this.place.screen), normal = new THREE.Vector3().crossVectors(down, across).normalize(); this.camera.updateMatrixWorld(); ray.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1), this.camera);
    const hit = ray.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(normal, at), new THREE.Vector3()); if (!hit) return null; hit.sub(at); return [hit.dot(across) / across.lengthSq() * W, hit.dot(down) / down.lengthSq() * H];
  }

  point(e) {
    if (!this.on || this.blocked || !this.place) return; e.stopImmediatePropagation(); const { walk, cabinet } = this; let x, y;
    if (walk.caught) {
      if (e.type === 'pointermove') { const k = H / (this.tall || innerHeight * 0.92), sane = v => clamp(v || 0, -160, 160); x = cabinet.mouse.x + sane(e.movementX) * k; y = cabinet.mouse.y + sane(e.movementY) * k; } else ({ x, y } = cabinet.mouse);
    } else { const at = this.spot(e); if (!at) return; [x, y] = at; if (e.type === 'pointerdown') { walk.dom.focus({ preventScroll: true }); try { walk.dom.setPointerCapture(e.pointerId); } catch { /* it has already gone */ } } }
    const out = !walk.caught && (x < 0 || y < 0 || x > W || y > H), send = (type, button) => cabinet.pointer(type, clamp(x, 0, W), clamp(y, 0, H), button, out);
    if (e.type === 'pointercancel') { this.buttons = 0; cabinet.release(); return; }
    if (e.type === 'pointermove') send('move', 0); // a second button pressed while the first is down arrives as a move, so go by which are down now
    for (const [bit, button] of [[1, 0], [2, 2]]) {
      const is = e.buttons & bit; if (!is === !(this.buttons & bit) || !this.on) continue; this.buttons ^= bit; send(is ? 'down' : 'up', button);
      if (is || button || !this.on) continue; const now = performance.now(), l = this.last, twice = l && now - l.t < 420 && Math.hypot(x - l.x, y - l.y) < 10; this.last = twice ? null : { t: now, x, y }; if (twice) send('double', 0);
    }
  }

  // -------------------------------------------------------------- every frame

  /** The list of keys goes beside the screen if there is room, or under it. The game's own keys are on the screen too, before you start. */
  tell() {
    const { cabinet, keys, camera } = this, { at } = cabinet; if (!this.placed) { const s = sides(this.place.screen), px = v => { const p = v.clone().project(camera); return [(p.x + 1) / 2 * innerWidth, (1 - p.y) / 2 * innerHeight]; }, a = px(s.at), b = px(s.at.clone().add(s.across).add(s.down)); this.tall = b[1] - a[1]; const side = innerWidth - b[0], under = innerHeight - b[1]; this.placed = side > 175 ? 'side' : under > 62 ? 'below' : 'none'; keys.className = this.placed; keys.style.width = this.placed === 'side' ? `${Math.min(250, side - 28)}px` : ''; this.told = ''; if (this.placed === 'side') document.body.style.setProperty('--beside', `${Math.max(170, side - 24)}px`); else document.body.style.removeProperty('--beside'); }
    const now = `${at} ${cabinet.entry.id}`; if (now === this.told) return; this.told = now; const key = (k, text, more = '') => el('span', { className: more }, el('kbd', { textContent: k }), text);
    keys.replaceChildren(...(at === 'play' ? [...(cabinet.spec.keys || []).map(([k, does]) => key(k, does, 'game')), key('P', 'pause'), ...(cabinet.ownsM ? [] : [key('M', 'sound')]), key('Esc', 'games')] : [key('Arrows', 'choose'), key('Enter', at === 'menu' ? 'play' : 'select'), key('M', 'sound'), ...(at === 'menu' ? [] : [key('Esc', 'games')])]), key('B', 'walk away'), el('button', { type: 'button', textContent: 'Walk away', onclick: () => this.leave() }));
  }

  /** Called by walk.frame. */
  frame(dt) {
    const { place, camera, cabinet, walk } = this; if (!place) { this.leave(false); return; } if (this.blocked) cabinet.pause();
    if (this.zoom < 1) { this.zoom = Math.min(1, this.zoom + dt / GLIDE); if (this.zoom === 1) this.placed = ''; } const k = smooth(this.zoom), { from } = this, view = place.view || facing(place.screen, camera);
    camera.position.copy(from.pos).lerp(view, k); camera.rotation.set(from.pitch + ((view.pitch || 0) - from.pitch) * k, from.yaw + turn((view.yaw || 0) - from.yaw) * k, 0); camera.updateMatrixWorld();
    cabinet.step(dt); if (!this.on) return; this.hang(this.crisp); this.paint(); if (this.zoom === 1 || !this.placed) this.tell();
    walk.dom.style.cursor = cabinet.at === 'play' && !cabinet.spec.mouse ? 'none' : 'default';
  }
}
