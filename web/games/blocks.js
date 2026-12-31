// Blocks: falling pieces, ten wide and twenty high. Fill a row to clear it. Nothing here touches the page, so Node can test it.

export const W = 10, H = 24, HIDDEN = 4; // the well, with four rows above the rim that you can't see
const TICK = 1 / 120, DAS = 0.16, ARR = 0.035, SOFT = 0.04, LOCK = 0.5, RESETS = 15, FLASH = 0.34, S = 22, X = 210, Y = 20;

// Each piece's cells when it arrives, in a box `n` wide.
export const SHAPES = {
  I: { n: 4, at: [[0, 1], [1, 1], [2, 1], [3, 1]], color: '#ff6f91', deep: '#b8325a' },
  O: { n: 2, at: [[0, 0], [1, 0], [0, 1], [1, 1]], color: '#a9d85c', deep: '#5f8a1f' },
  T: { n: 3, at: [[1, 0], [0, 1], [1, 1], [2, 1]], color: '#ffd166', deep: '#b98212' },
  S: { n: 3, at: [[1, 0], [2, 0], [0, 1], [1, 1]], color: '#5cc8ff', deep: '#1c7db0' },
  Z: { n: 3, at: [[0, 0], [1, 0], [1, 1], [2, 1]], color: '#ff9f5a', deep: '#b8561a' },
  J: { n: 3, at: [[0, 0], [0, 1], [1, 1], [2, 1]], color: '#3fd6b0', deep: '#148467' },
  L: { n: 3, at: [[2, 0], [0, 1], [1, 1], [2, 1]], color: '#c9a2ff', deep: '#7a4cc0' },
};
const KINDS = Object.keys(SHAPES);

/** The four cells of piece `t` turned `r` quarter turns clockwise. */
export const cells = (() => {
  const all = {};
  for (const t of KINDS) { let at = SHAPES[t].at; all[t] = [0, 1, 2, 3].map(() => { const now = at; at = at.map(([x, y]) => [SHAPES[t].n - 1 - y, x]); return now; }); }
  return (t, r) => all[t][r & 3];
})();

// If a turn doesn't fit, these nudges are tried in order (y is down). Keyed by the way it was facing, for a clockwise turn; the other way is the same nudges reversed.
const KICK = [[[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]], [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]], [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]], [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]]];
const LONG = [[[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]], [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]], [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]], [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]]];
export const kicks = (t, r, way) => { if (t === 'O') return [[0, 0]]; const k = t === 'I' ? LONG : KICK; return way > 0 ? k[r & 3] : k[(r + 3) & 3].map(([x, y]) => [-x || 0, -y || 0]); };

/** Seconds a piece takes to fall one row. */
export const pace = level => { const n = Math.min(level, 16) - 1; return (0.82 - n * 0.007) ** n * 0.9; };

const CODES = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowDown: 'down', KeyS: 'down', ArrowUp: 'turn', KeyW: 'turn', KeyX: 'turn', KeyZ: 'back', KeyQ: 'back', Space: 'drop', KeyC: 'hold', KeyE: 'hold' };
const PRAISE = ['', 'ONE', 'TWO', 'THREE', 'FOUR!'], WORTH = [0, 100, 300, 500, 800];
const whole = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi, real = (n, lo, hi) => Number.isFinite(n) && n >= lo && n <= hi;

class Blocks {
  constructor({ save = null, sound = () => {}, rand = Math.random, calm = false }) {
    Object.assign(this, { sound, rand, calm: !!(calm?.matches ?? calm), over: false, won: false, score: 0, lines: 0, level: 1, combo: 0, streak: false, held: false, stash: '', queue: [], piece: null,
      board: Array.from({ length: H }, () => Array(W).fill('')), clearing: [], flash: 0, acc: 0, t: 0, keys: new Set(), dir: 0, das: 0, wait: 0, ready: '', bits: [], notes: [], says: [], trail: null, shake: 0, glow: 0, shown: 0 });
    if (!this.load(save)) this.spawn();
  }

  // ---------------------------------------------------------------- saves

  save() {
    if (this.over || (!this.score && !this.lines && !this.stash && this.board.every(r => r.every(c => !c)))) return null;
    const p = this.piece;
    return { v: 1, board: this.board.map(r => r.map(c => c || '.').join('')), piece: p && { t: p.t, r: p.r, x: p.x, y: p.y, fall: p.fall, lock: p.lock, resets: p.resets, low: p.low }, flash: this.flash,
      queue: this.queue.join(''), stash: this.stash, held: this.held, score: this.score, lines: this.lines, level: this.level, combo: this.combo, streak: this.streak };
  }
  load(s) {
    try {
      if (s?.v !== 1 || !Array.isArray(s.board) || s.board.length !== H || !s.board.every(r => typeof r === 'string' && /^[.IOTSZJL]{10}$/.test(r))) return false;
      if (typeof s.queue !== 'string' || !/^[IOTSZJL]{3,20}$/.test(s.queue) || !(s.stash === '' || KINDS.includes(s.stash))) return false;
      if (!whole(s.score, 0, 1e9) || !whole(s.lines, 0, 1e6) || !whole(s.level, 1, 1e5) || !whole(s.combo, 0, 1e6)) return false;
      const board = s.board.map(r => [...r].map(c => c === '.' ? '' : c)), full = board.flatMap((r, y) => r.every(Boolean) ? [y] : []), p = s.piece;
      if (full.length ? full.length > 4 || p : !p) return false;
      if (p && (!KINDS.includes(p.t) || !whole(p.r, 0, 3) || !whole(p.x, -3, W) || !whole(p.y, -3, H) || !real(p.fall, 0, 5) || !real(p.lock, 0, 1) || !whole(p.resets, 0, 99) || !whole(p.low, -3, H) || !this.fits(p.t, p.r, p.x, p.y, board))) return false;
      Object.assign(this, { board, queue: [...s.queue], stash: s.stash, held: s.held === true, score: s.score, shown: s.score, lines: s.lines, level: s.level, combo: s.combo, streak: s.streak === true, clearing: full,
        flash: full.length ? real(s.flash, 0, FLASH) ? s.flash : FLASH : 0, piece: p ? { t: p.t, r: p.r, x: p.x, y: p.y, fall: p.fall, lock: p.lock, resets: p.resets, low: p.low } : null });
      return true;
    } catch { return false; }
  }

  // ---------------------------------------------------------------- rules

  fits(t, r, x, y, board = this.board) { return cells(t, r).every(([a, b]) => { const cx = x + a, cy = y + b; return cx >= 0 && cx < W && cy >= 0 && cy < H && !board[cy][cx]; }); }
  /** Every seven pieces hold one of each. */
  next() {
    while (this.queue.length < 7) { const bag = [...KINDS]; for (let i = 6; i > 0; i--) { const j = Math.min(i, Math.floor(this.rand() * (i + 1))); [bag[i], bag[j]] = [bag[j], bag[i]]; } this.queue.push(...bag); }
    return this.queue.shift();
  }
  spawn(t = this.next()) {
    const x = t === 'O' ? 4 : 3, y = HIDDEN - 2; this.piece = { t, r: 0, x, y, fall: 0, lock: 0, resets: 0, low: y };
    if (!this.fits(t, 0, x, y)) return this.end();
    if (this.fits(t, 0, x, y + 1)) { this.piece.y++; this.piece.low++; }
    const ready = this.ready; this.ready = ''; if (ready) this.act(ready); // a turn pressed while rows were clearing
  }
  end() { this.over = true; this.keys.clear(); this.dir = 0; this.ready = ''; this.tune([330, 262, 208, 165, 131], 0.13, 'triangle'); }
  floor() { const p = this.piece; let y = p.y; while (this.fits(p.t, p.r, p.x, y + 1)) y++; return y; }
  /** A piece that has landed gets a little longer each time you move it, up to a point. */
  stir() { const p = this.piece; if (p.lock && p.resets < RESETS) { p.lock = 0; p.resets++; } }
  shift(d) { const p = this.piece; if (!p || !this.fits(p.t, p.r, p.x + d, p.y)) return false; p.x += d; this.stir(); this.sound(190, 0.02, { type: 'triangle', volume: 0.35 }); return true; }
  turn(way) {
    const p = this.piece, r = (p.r + way + 4) & 3;
    for (const [kx, ky] of kicks(p.t, p.r, way)) if (this.fits(p.t, r, p.x + kx, p.y + ky)) { Object.assign(p, { r, x: p.x + kx, y: p.y + ky }); this.stir(); this.sound(300, 0.035, { type: 'triangle', to: 380, volume: 0.5 }); return true; }
    return false;
  }
  lower() { const p = this.piece; p.y++; p.lock = 0; if (p.y > p.low) { p.low = p.y; p.resets = 0; } }
  act(what) {
    if (this.over) return;
    if (!this.piece) { if (what === 'turn' || what === 'back' || what === 'hold') this.ready = what; return; }
    if (what === 'turn') this.turn(1); else if (what === 'back') this.turn(-1);
    else if (what === 'hold') {
      if (this.held) return this.sound(110, 0.05, { volume: 0.4 });
      const t = this.piece.t, was = this.stash; this.stash = t; this.held = true; this.spawn(was || undefined); this.sound(440, 0.05, { type: 'triangle', to: 330, volume: 0.6 });
    } else if (what === 'drop' && !this.wait) {
      const p = this.piece, y = this.floor(), from = p.y; this.score += (y - from) * 2; p.y = y;
      if (!this.calm) { this.trail = { cells: cells(p.t, p.r).map(([a, b]) => [p.x + a, from + b, y - from]), color: SHAPES[p.t].color, t: 0.18 }; this.shake = 0.12; }
      this.sound(120, 0.07, { to: 60, volume: 0.8 }); this.lock();
    }
  }
  lock(itself = false) {
    const p = this.piece, at = cells(p.t, p.r).map(([a, b]) => [p.x + a, p.y + b]); for (const [x, y] of at) this.board[y][x] = p.t;
    this.piece = null; this.held = false; this.landed = { at, t: 0.16 }; if (itself) { this.wait = 0.1; this.sound(150, 0.04, { type: 'triangle', volume: 0.6 }); } // `wait`: a drop pressed a moment too late mustn't throw away the next piece
    this.clearing = this.board.flatMap((r, y) => r.every(Boolean) ? [y] : []);
    if (this.clearing.length) return this.cheer(at);
    this.combo = 0; if (at.every(([, y]) => y < HIDDEN)) return this.end();
    this.spawn();
  }
  cheer(at) {
    const n = this.clearing.length, again = n === 4 && this.streak; let won = WORTH[n] * this.level; if (again) won = won * 1.5; won += 50 * this.combo * this.level;
    this.combo++; this.streak = n === 4; this.score += won; this.lines += n; this.flash = FLASH;
    const y = Y + (this.clearing[0] - HIDDEN) * S; this.says.push({ text: PRAISE[n] + (again ? ' AGAIN' : ''), more: `+${won}`, y: Math.max(70, y), t: 1.1, big: n === 4 });
    this.tune([[523, 659], [523, 659, 784], [523, 659, 784, 1047], [523, 659, 784, 1047, 1319, 1568]][n - 1], 0.055);
    if (!this.calm) { this.shake = 0.06 * n; for (const row of this.clearing) for (let x = 0; x < W; x++) for (let i = 0; i < (n === 4 ? 3 : 2); i++) { const a = Math.sin(row * 91 + x * 47 + i * 13) * 0.5 + 0.5; this.bits.push({ x: X + (x + 0.5) * S, y: Y + (row - HIDDEN + 0.5) * S, vx: (x - 4.5) * 34 + (a - 0.5) * 120, vy: -60 - a * 150, t: 0.5 + a * 0.4, color: SHAPES[this.board[row][x]].color }); } }
    const level = 1 + Math.floor(this.lines / 10); if (level > this.level) { this.level = level; this.glow = 1; this.says.push({ text: `LEVEL ${level}`, more: '', y: 250, t: 1.5, big: true }); this.tune([392, 523, 659, 784], 0.08, 'square', 0.3); }
  }
  collapse() { const gone = new Set(this.clearing), left = this.board.filter((_, y) => !gone.has(y)); this.board = [...Array.from({ length: gone.size }, () => Array(W).fill('')), ...left]; this.clearing = []; this.flash = 0; this.spawn(); }

  // ---------------------------------------------------------------- time and keys

  key(code, down) {
    const what = CODES[code]; if (!what || this.over) return;
    if (!down) { this.keys.delete(code); if (what === 'left' || what === 'right') { const d = this.down('right') - this.down('left'); if (d !== this.dir) { this.dir = d; this.das = 0; } } return; }
    if (this.keys.has(code)) return; this.keys.add(code);
    if (what === 'left' || what === 'right') { this.dir = what === 'left' ? -1 : 1; this.das = 0; this.shift(this.dir); }
    else if (what === 'down') { if (this.piece) this.piece.fall = SOFT; } else this.act(what);
  }
  down(what) { for (const k of this.keys) if (CODES[k] === what) return true; return false; }
  pointer() {}
  release() { this.keys.clear(); this.dir = 0; this.das = 0; this.ready = ''; }

  step(dt) { this.acc = Math.min(0.25, this.acc + (dt > 0 ? dt : 0)); while (this.acc >= TICK) { this.acc -= TICK; this.tick(); } this.fade(dt > 0 ? dt : 0); }
  tick() {
    this.t += TICK; this.wait = Math.max(0, this.wait - TICK); if (this.over) return;
    if (this.dir) { this.das = Math.min(this.das + TICK, DAS + ARR); if (this.das >= DAS && this.piece) { if (this.shift(this.dir)) this.das -= ARR; else this.das = DAS; } }
    if (this.clearing.length) { this.flash -= TICK; if (this.flash <= 0) this.collapse(); return; }
    const p = this.piece; if (!p) return; const soft = this.down('down'), every = soft ? Math.min(SOFT, pace(this.level)) : pace(this.level);
    if (this.fits(p.t, p.r, p.x, p.y + 1)) { p.fall = Math.min(p.fall, every) + TICK; while (p.fall >= every && this.fits(p.t, p.r, p.x, p.y + 1)) { p.fall -= every; this.lower(); if (soft) this.score++; } }
    else { p.fall = 0; p.lock += TICK; if (p.lock >= LOCK) this.lock(true); }
  }
  /** Notes one after another, played by step. */
  tune(list, gap, type = 'square', after = 0) { list.forEach((f, i) => this.notes.push({ f, gap, type, t: after + i * gap })); }
  fade(dt) {
    for (const n of this.notes) if ((n.t -= dt) <= 0) { this.sound(n.f, n.gap * 1.5, { type: n.type, volume: 0.7 }); n.done = true; } this.notes = this.notes.filter(n => !n.done);
    for (const b of this.bits) { b.t -= dt; b.vy += 620 * dt; b.x += b.vx * dt; b.y += b.vy * dt; } this.bits = this.bits.filter(b => b.t > 0);
    for (const s of this.says) { s.t -= dt; if (!this.calm) s.y -= 22 * dt; } this.says = this.says.filter(s => s.t > 0);
    if (this.trail && (this.trail.t -= dt) <= 0) this.trail = null; if (this.landed && (this.landed.t -= dt) <= 0) this.landed = null;
    this.shake = Math.max(0, this.shake - dt); this.glow = Math.max(0, this.glow - dt * 0.8); this.shown = this.score - this.shown < 1 ? this.score : this.shown + (this.score - this.shown) * Math.min(1, dt * 12);
  }

  // ---------------------------------------------------------------- pictures

  draw(c) {
    c.save(); const hue = (205 + (this.level - 1) * 28) % 360, g = c.createLinearGradient(0, 0, 0, 480); g.addColorStop(0, `hsl(${hue} 42% 21%)`); g.addColorStop(1, `hsl(${(hue + 40) % 360} 46% 9%)`); c.fillStyle = g; c.fillRect(0, 0, 640, 480);
    c.strokeStyle = `hsl(${hue} 55% 60% / .09)`; c.lineWidth = 10; const slip = this.calm ? 0 : (this.t * 9) % 48; for (let x = -480; x < 640; x += 48) { c.beginPath(); c.moveTo(x + slip, 480); c.lineTo(x + slip + 480, 0); c.stroke(); }
    if (this.shake > 0) c.translate(0, Math.sin(this.shake * 90) * this.shake * 22);
    c.fillStyle = '#0a0f1c'; c.beginPath(); c.roundRect(X - 7, Y - 7, W * S + 14, 20 * S + 14, 9); c.fill(); c.strokeStyle = `hsl(${hue} 60% ${this.glow ? 62 + this.glow * 28 : 62}%)`; c.lineWidth = 3; c.stroke();
    c.save(); c.beginPath(); c.rect(X, Y, W * S, 20 * S); c.clip();
    c.fillStyle = 'rgba(255,255,255,.035)'; for (let x = 0; x < W; x += 2) c.fillRect(X + x * S, Y, S, 20 * S);
    c.fillStyle = 'rgba(255,255,255,.12)'; for (let y = 1; y < 20; y++) for (let x = 1; x < W; x++) c.fillRect(X + x * S - 1, Y + y * S - 1, 2, 2);
    if (this.trail) { c.globalAlpha = this.trail.t * 2.2; c.fillStyle = this.trail.color; for (const [x, y, n] of this.trail.cells) c.fillRect(X + x * S + 2, Y + (y - HIDDEN) * S, S - 4, n * S); c.globalAlpha = 1; }
    const k = this.clearing.length ? 1 - this.flash / FLASH : 0, going = new Set(this.clearing);
    for (let y = HIDDEN; y < H; y++) for (let x = 0; x < W; x++) { const t = this.board[y][x]; if (!t) continue; const px = X + x * S, py = Y + (y - HIDDEN) * S;
      if (!going.has(y)) { tile(c, t, px, py, S, this.over); continue; }
      if (this.calm) { c.globalAlpha = 1 - k; tile(c, t, px, py, S); c.globalAlpha = 1; continue; }
      const own = Math.min(1, Math.max(0, k * 1.7 - Math.abs(x - 4.5) * 0.14)); if (own < 1) { const s = S * (1 - own); tile(c, t, px + (S - s) / 2, py + (S - s) / 2, s); c.fillStyle = `rgba(255,255,255,${0.85 - own * 0.4})`; c.fillRect(px + (S - s) / 2, py + (S - s) / 2, s, s); } }
    if (this.landed && !this.clearing.length) { c.fillStyle = `rgba(255,255,255,${this.landed.t * (this.calm ? 1 : 3)})`; for (const [x, y] of this.landed.at) c.fillRect(X + x * S + 1, Y + (y - HIDDEN) * S + 1, S - 2, S - 2); }
    const p = this.piece;
    if (p) { const at = cells(p.t, p.r), low = this.over ? p.y : this.floor();
      if (low > p.y) for (const [a, b] of at) { const px = X + (p.x + a) * S, py = Y + (low + b - HIDDEN) * S; c.globalAlpha = 0.16; c.fillStyle = SHAPES[p.t].color; c.fillRect(px + 2, py + 2, S - 4, S - 4); c.globalAlpha = 0.85; c.strokeStyle = SHAPES[p.t].color; c.lineWidth = 2; c.strokeRect(px + 3, py + 3, S - 6, S - 6); c.globalAlpha = 1; }
      for (const [a, b] of at) { tile(c, p.t, X + (p.x + a) * S, Y + (p.y + b - HIDDEN) * S, S, this.over); if (p.lock > 0) { c.fillStyle = `rgba(0,0,0,${Math.min(0.35, p.lock * 0.7)})`; c.fillRect(X + (p.x + a) * S + 1, Y + (p.y + b - HIDDEN) * S + 1, S - 2, S - 2); } } }
    c.restore();
    for (const b of this.bits) { c.globalAlpha = Math.min(1, b.t * 2.5); c.fillStyle = b.color; c.fillRect(b.x - 3, b.y - 3, 6, 6); } c.globalAlpha = 1;
    panel(c, 24, 14, 156, 104, 'HOLD'); if (this.stash) { c.globalAlpha = this.held ? 0.35 : 1; mini(c, this.stash, 102, 78, 20); c.globalAlpha = 1; }
    panel(c, 24, 134, 156, 76, 'SCORE'); words(c, Math.round(this.shown).toLocaleString('en-GB'), 102, 188, this.score > 9999999 ? 20 : 26, '#fff');
    panel(c, 24, 226, 156, 76, 'LINES'); words(c, this.lines, 102, 280, 28, '#fff');
    panel(c, 24, 318, 156, 92, 'LEVEL'); words(c, this.level, 102, 372, 32, '#fff'); c.fillStyle = 'rgba(255,255,255,.18)'; c.fillRect(44, 388, 116, 8); c.fillStyle = '#ffd166'; c.fillRect(44, 388, 11.6 * (this.lines % 10), 8);
    panel(c, 460, 14, 156, 288, 'NEXT'); this.queue.slice(0, 3).forEach((t, i) => mini(c, t, 538, [84, 170, 246][i], i ? 18 : 24));
    if (this.combo > 1) { panel(c, 460, 318, 156, 92, 'IN A ROW'); words(c, `x${this.combo}`, 538, 384, 34, '#ffd166'); }
    for (const s of this.says) { c.globalAlpha = Math.min(1, s.t * 2.5); words(c, s.text, 320, s.y, s.big ? 34 : 26, s.big ? '#ffd166' : '#fff', true); if (s.more) words(c, s.more, 320, s.y + 26, 22, '#fff', true); } c.globalAlpha = 1;
    c.restore();
  }
}

/** One glazed tile. Each kind has its own mark, so you needn't tell the colours apart. */
function tile(c, t, x, y, s, dull = false) {
  const { color, deep } = SHAPES[t], u = s / 22; c.fillStyle = dull ? '#3a4152' : deep; c.beginPath(); c.roundRect(x + 0.5, y + 0.5, s - 1, s - 1, 4 * u); c.fill(); c.fillStyle = dull ? '#737c90' : color; c.beginPath(); c.roundRect(x + 1.5 * u, y + 1 * u, s - 3 * u, s - 5 * u, 4 * u); c.fill();
  c.fillStyle = 'rgba(255,255,255,.45)'; c.fillRect(x + 4 * u, y + 2.5 * u, s - 8 * u, 2 * u); c.fillStyle = c.strokeStyle = dull ? '#4b5367' : deep; c.lineWidth = 2 * u; const m = x + s / 2, n = y + s / 2 - 0.5 * u; c.beginPath();
  if (t === 'I') c.rect(m - 5 * u, n - 1 * u, 10 * u, 3 * u); else if (t === 'O') { c.arc(m, n, 3.6 * u, 0, 7); c.stroke(); return; } else if (t === 'T') { c.moveTo(m, n - 4 * u); c.lineTo(m + 4.5 * u, n + 4 * u); c.lineTo(m - 4.5 * u, n + 4 * u); }
  else if (t === 'S') { c.moveTo(m - 4 * u, n + 4 * u); c.lineTo(m + 4 * u, n - 3 * u); c.stroke(); return; } else if (t === 'Z') { c.moveTo(m - 4 * u, n - 3 * u); c.lineTo(m + 4 * u, n + 4 * u); c.stroke(); return; }
  else if (t === 'J') c.rect(m - 3 * u, n - 3 * u, 6 * u, 6 * u); else { c.moveTo(m, n - 4.5 * u); c.lineTo(m + 4.5 * u, n); c.lineTo(m, n + 4.5 * u); c.lineTo(m - 4.5 * u, n); } c.fill();
}
/** A whole piece, centred on a spot. */
function mini(c, t, x, y, s) { const at = SHAPES[t].at, xs = at.map(a => a[0]), ys = at.map(a => a[1]), w = Math.max(...xs) + Math.min(...xs) + 1, h = Math.max(...ys) + Math.min(...ys) + 1; for (const [a, b] of at) tile(c, t, x + (a - w / 2) * s, y + (b - h / 2) * s, s); }
function panel(c, x, y, w, h, title) { c.fillStyle = 'rgba(8,12,24,.72)'; c.beginPath(); c.roundRect(x, y, w, h, 9); c.fill(); c.strokeStyle = 'rgba(255,255,255,.2)'; c.lineWidth = 2; c.stroke(); words(c, title, x + w / 2, y + 23, 17, '#b9c6e4'); }
function words(c, text, x, y, size, color, edge = false) { c.font = `bold ${size}px "Courier New", monospace`; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; if (edge) { c.lineJoin = 'round'; c.lineWidth = 6; c.strokeStyle = '#0a0f1c'; c.strokeText(String(text), x, y); } c.fillStyle = color; c.fillText(String(text), x, y); }

export default { id: 'blocks', name: 'Blocks', blurb: 'Fill the rows before the pile reaches the top.', mouse: false,
  keys: [['Left Right', 'move'], ['Up', 'turn'], ['Z', 'turn back'], ['Down', 'fall faster'], ['Space', 'drop'], ['C', 'hold a piece']], create: o => new Blocks(o) };
