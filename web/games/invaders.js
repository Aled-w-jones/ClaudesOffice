// Invaders: rows of aliens march down on you, faster as they thin out. Shoot them before they land.
// `s` holds the whole game as plain JSON, so saving is copying it. Bits, flashes and words are only for looks and aren't saved.
export const COLS = 10, ROWS = 5, SHIP_Y = 432;
const TICK = 1 / 120, GAP_X = 46, GAP_Y = 33, AW = 30, AH = 22, SIDE = 16, STRIDE = 8, DROP = 12, LAND = 424, SHIP_W = 34, SHIP_H = 18, RUN = 250, SHOT = 540, RELOAD = 0.26, SHOTS = 2, MAX_LIVES = 5, EXTRA = 2500;
const CUBE = 3, SW = 22, SH = 15, SHIELD_Y = 356, SHIELD_X = [74, 216, 358, 500], SAUCER = { y: 52, w: 44, h: 18, speed: 105 }, READY = 1.5, HURT = 1.5, SAFE = 2;
const FONT = '"Courier New", monospace', MARCH = [98, 123, 82, 110], KIND = [0, 1, 1, 2, 2], POINTS = [30, 20, 10], COLOR = ['#ff7ac8', '#ffc14d', '#5fe3c0'], DARK = ['#a63a80', '#b0721c', '#248a78'];
const noise = n => { const v = Math.sin(n * 91.7 + 1.3) * 43758.5453; return v - Math.floor(v); };

// ---------------------------------------------------------------- pixel art. The left half, with the middle column last. # body, + shade, o eye, a space or dot is nothing
const ART = [
  [ // a one-eyed jelly
    ['.....###', '...#####', '..######', '.####ooo', '.###oo..', '.###oo..', '.####ooo', '..++++++', '..#..#.#', '.#..#..#', '.#...#..'],
    ['.....###', '...#####', '..######', '.####ooo', '.###oo..', '.###oo..', '.####ooo', '..++++++', '..#.#..#', '...#.#.#', '..#..#..'],
  ],
  [ // a moth with its wings up, then down
    ['##...#..', '###...#.', '####..##', '####.###', '.#######', '.+##oo##', '..+#o.##', '...#####', '....++##', '.....+++', '......+.'],
    ['.....#..', '......#.', '......##', '..##.###', '.#######', '####oo##', '####o.##', '###.####', '++..++##', '.....+++', '.......+'],
  ],
  [ // a stomping pot with a lid
    ['.......#', '....####', '..######', '.+++++++', '.#######', '##oo####', '##o.####', '########', '.#######', '..++.+++', '.###....'],
    ['......##', '....####', '..######', '.+++++++', '########', '#.oo####', '#.o.####', '.#######', '.#######', '..++.+++', '....###.'],
  ],
];
const SHIP = ['.......o', '.......#', '......##', '......##', '..#..###', '..#.####', '.#######', '########', '++++++++'], UFO = ['......####', '....######', '..++++++++', '.#########', '##o##o##o#', '.#########', '...+++.+++', '....+.....'];
/** Joins pixels into strips, one list for each letter used. */
const strips = rows => { const out = {}; rows.forEach((half, y) => { const row = half + [...half.slice(0, -1)].reverse().join(''); for (let x = 0; x < row.length;) { const k = row[x]; let e = x; while (row[e] === k) e++; if (k !== '.') (out[k] ??= []).push([x, y, e - x]); x = e; } }); return out; };
const ALIEN = ART.map(k => k.map(strips)), SHIP_ART = strips(SHIP), UFO_ART = strips(UFO);
const trace = (c, art, x, y, size) => { for (const [px, py, long] of art ?? []) c.rect(x + px * size, y + py * size, long * size, size); };
const paint = (c, art, x, y, size, colors) => { for (const k in colors) { c.fillStyle = colors[k]; c.beginPath(); trace(c, art[k], x, y, size); c.fill(); } };

// ---------------------------------------------------------------- a wave

/** Who is in a wave: a full block, then other shapes, over and over. */
const SHAPES = [() => 1, (r, c) => (r + c) % 4 !== 3, (r, c) => r > 0 || (c > 1 && c < 8), (r, c) => c !== 4 && c !== 5, (r, c) => Math.abs(c - 4.5) + r < 7];
const troop = wave => Array.from({ length: ROWS }, (_, r) => Array.from({ length: COLS }, (_, c) => (SHAPES[(wave - 1) % SHAPES.length](r, c) ? 1 : 0)));
const count = rows => rows.flat().reduce((a, b) => a + b, 0), startY = wave => 84 + Math.min(wave - 1, 6) * 12;
/** Seconds between steps of the march. */
export const beat = (left, all, wave) => Math.max(0.04, (0.045 + 0.55 * left / all) * Math.max(0.55, 0.94 ** (wave - 1)));
const shield = () => Array.from({ length: SH }, (_, y) => { let bits = 0; for (let x = 0; x < SW; x++) { const m = Math.min(x, SW - 1 - x), arch = y > 9 && m > 6 - (y > 10 ? 1 : 0); if (m + y >= 5 && !arch) bits |= 1 << x; } return bits; });

const fresh = () => ({ v: 1, wave: 1, score: 0, lives: 3, extra: EXTRA, mode: 'ready', wait: READY, rows: troop(1), x: (640 - (COLS - 1) * GAP_X - AW) / 2, y: startY(1), dir: 1, t: 0, foot: 0, ship: 320, safe: 0, reload: 0, shots: [], bolts: [], bolt: 1.2, shields: SHIELD_X.map(shield), saucer: null, visit: 14, acc: 0 });

/** An earlier save, if every bit of it makes sense. */
function read(s) {
  const num = (n, a, b) => Number.isFinite(n) && n >= a && n <= b, whole = (n, a, b) => Number.isInteger(n) && n >= a && n <= b, list = (l, most, test) => Array.isArray(l) && l.length <= most && l.every(test), at = (p, a, b) => p && num(p.x, -60, 700) && num(p.y, a, b);
  try {
    const ok = s && s.v === 1 && whole(s.wave, 1, 9999) && whole(s.score, 0, 1e8) && whole(s.lives, 0, MAX_LIVES) && whole(s.extra, EXTRA, 2e8) && ['ready', 'play', 'hurt', 'lost'].includes(s.mode) && num(s.wait, 0, 5)
      && Array.isArray(s.rows) && s.rows.length === ROWS && s.rows.every(r => list(r, COLS, n => n === 0 || n === 1) && r.length === COLS) && count(s.rows) > 0 && num(s.x, -500, 700) && num(s.y, 0, 480) && (s.dir === 1 || s.dir === -1) && num(s.t, 0, 1) && whole(s.foot, 0, 3)
      && num(s.ship, 0, 640) && num(s.safe, 0, SAFE) && num(s.reload, 0, RELOAD) && list(s.shots, SHOTS, p => at(p, -40, 480)) && list(s.bolts, 8, p => at(p, 0, 480) && (p.kind === 0 || p.kind === 1)) && num(s.bolt, 0, 5)
      && Array.isArray(s.shields) && s.shields.length === SHIELD_X.length && s.shields.every(h => list(h, SH, n => whole(n, 0, 2 ** SW - 1)) && h.length === SH)
      && (s.saucer === null || (num(s.saucer?.x, -60, 700) && (s.saucer.dir === 1 || s.saucer.dir === -1))) && num(s.visit, 0, 60) && num(s.acc, 0, 0.1) && (s.lives > 0 || s.mode === 'lost');
    if (!ok) return null; const out = {}; for (const k in fresh()) out[k] = s[k]; return JSON.parse(JSON.stringify(out));
  } catch { return null; }
}

class Invaders {
  constructor({ save = null, sound = () => {}, rand = Math.random, calm = false }) {
    Object.assign(this, { sound, rand, calm, over: false, won: false, s: read(save) ?? fresh(), left: false, right: false, last: 0, fire: false, tap: 0, clock: 0, bits: [], words: [], shake: 0, hum: 0 }); this.all = count(troop(this.s.wave));
  }
  get score() { return this.s.score; }
  get still() { return this.calm === true || !!this.calm?.matches; }

  key(code, down) {
    if (code === 'ArrowLeft' || code === 'KeyA') { this.left = down; if (down) this.last = -1; }
    else if (code === 'ArrowRight' || code === 'KeyD') { this.right = down; if (down) this.last = 1; }
    else if (code === 'Space' || code === 'ArrowUp' || code === 'KeyW') { this.fire = down; if (down) this.tap = 0.18; } // a quick tap still counts if the gun isn't ready yet
  }
  pointer() {}
  release() { this.left = this.right = this.fire = false; this.tap = 0; }
  save() { return this.over || (this.s.mode === 'ready' && this.s.wave === 1 && !this.s.score) ? null : JSON.parse(JSON.stringify(this.s)); }

  step(dt) {
    this.clock += dt; this.shake = Math.max(0, this.shake - dt * 2.2);
    for (const b of this.bits) { b.age += dt; b.x += b.vx * dt; b.y += b.vy * dt; b.vy += 120 * dt; } this.bits = this.bits.filter(b => b.age < b.life);
    for (const w of this.words) w.age += dt; this.words = this.words.filter(w => w.age < 1);
    const { s } = this; if (this.over) return; s.acc += dt; while (s.acc >= TICK && !this.over) { s.acc -= TICK; this.tick(); }
  }

  tick() {
    const { s } = this; if (s.mode !== 'play') { s.wait = Math.max(0, s.wait - TICK); }
    if (s.mode === 'lost') { if (!s.wait) this.over = true; return; }
    if (s.mode === 'hurt') { this.shots(); if (!s.wait) Object.assign(s, { mode: 'play', ship: 320, safe: SAFE }); return; }
    const go = this.left && this.right ? this.last : this.right - this.left; s.ship = Math.min(640 - SIDE - SHIP_W / 2, Math.max(SIDE + SHIP_W / 2, s.ship + go * RUN * TICK));
    s.reload = Math.max(0, s.reload - TICK); s.safe = Math.max(0, s.safe - TICK); this.tap = Math.max(0, this.tap - TICK);
    if ((this.fire || this.tap) && !s.reload && s.shots.length < SHOTS && s.mode === 'play') { s.shots.push({ x: s.ship, y: SHIP_Y - 6 }); s.reload = RELOAD; this.tap = 0; this.sound(920, 0.11, { to: 260, volume: 0.45 }); }
    this.shots();
    if (s.mode === 'ready') { if (!s.wait) s.mode = 'play'; return; }
    this.visitor(); this.enemyFire(); if (s.mode === 'play') this.march();
  }

  // ---------------------------------------------------------------- them

  each(f) { const { rows, x, y } = this.s; for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (rows[r][c]) f(x + c * GAP_X, y + r * GAP_Y, r, c); }

  march() {
    const { s } = this, left = count(s.rows); if (!left) return; s.t += TICK; const every = beat(left, this.all, s.wave); if (s.t < every) return; s.t = 0; s.foot = (s.foot + 1) % 4;
    let low = 999, high = -999, floor = 0; this.each((x, y) => { low = Math.min(low, x); high = Math.max(high, x + AW); floor = Math.max(floor, y + AH); });
    if (s.dir > 0 ? high + STRIDE > 640 - SIDE : low - STRIDE < SIDE) { s.dir = -s.dir; s.y += DROP; floor += DROP; } else s.x += STRIDE * s.dir;
    this.sound(MARCH[s.foot], 0.07, { type: 'triangle', volume: 0.55 });
    if (floor > SHIELD_Y) this.each((x, y) => { if (y + AH > SHIELD_Y) this.trample(x, y); });
    if (floor >= LAND) { s.lives = 0; this.lose(); }
  }
  trample(x, y) { this.s.shields.forEach((rows, i) => { for (let r = 0; r < SH; r++) { const cy = SHIELD_Y + r * CUBE; if (cy < y || cy > y + AH) continue; for (let q = 0; q < SW; q++) { const cx = SHIELD_X[i] + q * CUBE; if (cx + CUBE > x && cx < x + AW) rows[r] &= ~(1 << q); } } }); }

  enemyFire() {
    const { s } = this, speed = Math.min(300, 160 + 14 * (s.wave - 1)); s.bolt -= TICK;
    if (s.bolt <= 0) {
      s.bolt = (0.5 + this.rand() * 0.9) * Math.max(0.45, 1.35 * 0.88 ** (s.wave - 1)); const cols = []; for (let c = 0; c < COLS; c++) { let r = ROWS - 1; while (r >= 0 && !s.rows[r][c]) r--; if (r >= 0) cols.push([s.x + c * GAP_X + AW / 2, s.y + r * GAP_Y + AH, r]); }
      if (cols.length && s.bolts.length < Math.min(6, 2 + Math.floor(s.wave / 2))) { const aim = this.rand() < 0.4, one = aim ? cols.reduce((a, b) => (Math.abs(b[0] - s.ship) < Math.abs(a[0] - s.ship) ? b : a)) : cols[Math.min(cols.length - 1, Math.floor(this.rand() * cols.length))]; if (one[1] < LAND - 60) s.bolts.push({ x: one[0], y: one[1], kind: one[2] % 2 }); }
    }
    s.bolts = s.bolts.filter(b => {
      b.y += speed * TICK; if (this.chip(b.x, b.y + 10, 1)) return false;
      if (b.y > 455) { this.burst(b.x, 460, '#ffb27a', 5, 60); return false; }
      if (!s.safe && s.mode === 'play' && b.y + 10 > SHIP_Y + 3 && b.y < SHIP_Y + SHIP_H && Math.abs(b.x - s.ship) < SHIP_W / 2 - 3) { this.hurt(); return false; }
      return true;
    });
    if (s.mode !== 'play') s.bolts = [];
  }

  visitor() {
    const { s } = this;
    if (!s.saucer) { s.visit -= TICK; if (s.visit <= 0) { const dir = this.rand() < 0.5 ? 1 : -1; s.saucer = { x: dir > 0 ? -SAUCER.w : 640, dir }; s.visit = 16 + this.rand() * 12; } return; }
    s.saucer.x += s.saucer.dir * SAUCER.speed * TICK; this.hum += TICK; if (this.hum > 0.2) { this.hum = 0; this.sound(520, 0.09, { type: 'sine', to: 680, volume: 0.35 }); }
    if (s.saucer.x < -SAUCER.w - 2 || s.saucer.x > 642) s.saucer = null;
  }

  // ---------------------------------------------------------------- you

  shots() {
    const { s } = this;
    s.shots = s.shots.filter(p => {
      p.y -= SHOT * TICK; if (p.y < 42) return false; if (this.chip(p.x, p.y, -1)) return false;
      const met = s.bolts.findIndex(b => Math.abs(b.x - p.x) < 6 && p.y < b.y + 12 && p.y > b.y - 8); if (met >= 0) { const b = s.bolts[met]; s.bolts.splice(met, 1); this.burst(b.x, b.y, '#fff2b0', 6, 90); this.sound(700, 0.05, { to: 900, volume: 0.4 }); return false; }
      if (s.saucer && p.x > s.saucer.x - 2 && p.x < s.saucer.x + SAUCER.w + 2 && p.y < SAUCER.y + SAUCER.h && p.y > SAUCER.y - 4) {
        const points = [100, 150, 200, 300][Math.min(3, Math.floor(this.rand() * 4))], x = s.saucer.x + SAUCER.w / 2; s.saucer = null; this.burst(x, SAUCER.y + 9, '#ff6b6b', 26, 190); this.say(x, SAUCER.y + 14, `+${points}`, '#ffd0d0'); this.sound(300, 0.4, { to: 1400 }); this.gain(points); return false;
      }
      const c = Math.floor((p.x - s.x + 2) / GAP_X), r = Math.floor((p.y - s.y) / GAP_Y); // two pixels kinder than it looks at each side
      for (const row of [r, r + 1]) { const x = s.x + c * GAP_X, y = s.y + row * GAP_Y; if (s.rows[row]?.[c] && p.x >= x - 2 && p.x <= x + AW + 2 && p.y <= y + AH && p.y + 10 >= y) { this.pop(row, c, x, y); return false; } }
      return true;
    });
  }
  pop(r, c, x, y) {
    const { s } = this, kind = KIND[r]; s.rows[r][c] = 0; this.burst(x + AW / 2, y + AH / 2, COLOR[kind], 16, 150); this.words.push({ boom: true, x: x + AW / 2, y: y + AH / 2, age: 0.72, color: COLOR[kind] }); this.sound(260 - kind * 40, 0.16, { type: 'sawtooth', to: 60, volume: 0.7 }); this.gain(POINTS[kind]);
    if (!count(s.rows)) this.nextWave();
  }
  gain(points) {
    const { s } = this; s.score += points;
    if (s.score >= s.extra) { s.extra += EXTRA; if (s.lives < MAX_LIVES) { s.lives++; this.say(s.ship, SHIP_Y - 16, 'EXTRA SHIP', '#a9f5ff'); this.sound(660, 0.3, { type: 'triangle', to: 1320 }); } }
  }
  nextWave() {
    const { s } = this, wave = s.wave + 1; Object.assign(s, { wave, mode: 'ready', wait: READY, rows: troop(wave), x: fresh().x, y: startY(wave), dir: wave % 2 ? 1 : -1, t: 0, bolts: [], bolt: 1, shots: [], shields: SHIELD_X.map(shield), saucer: null }); this.all = count(s.rows);
    [392, 523, 659].forEach((f, i) => this.sound(f, 0.14 + i * 0.1, { type: 'triangle', volume: 0.7 }));
  }
  hurt() {
    const { s } = this; s.lives--; this.wreck(); if (!s.lives) return this.lose(); s.mode = 'hurt'; s.wait = HURT;
  }
  wreck() { this.burst(this.s.ship, SHIP_Y + 8, '#8df0ff', 24, 210); this.burst(this.s.ship, SHIP_Y + 8, '#ff9a4a', 22, 150); this.shake = 1; this.sound(180, 0.7, { type: 'sawtooth', to: 30 }); }
  lose() { const { s } = this; if (!this.shake) this.wreck(); s.mode = 'lost'; s.wait = HURT; s.bolts = []; s.shots = []; }

  /** Does something at this spot hit a shield? If so, a lump of it goes. `way` is 1 for falling, -1 for rising. */
  chip(x, y, way) {
    if (y < SHIELD_Y - 1 || y > SHIELD_Y + SH * CUBE + 6) return false; const row = Math.floor((y - SHIELD_Y) / CUBE);
    for (let i = 0; i < SHIELD_X.length; i++) {
      const col = Math.floor((x - SHIELD_X[i]) / CUBE), rows = this.s.shields[i]; if (col < 0 || col >= SW || !((rows[row] >> col) & 1)) continue;
      const big = way > 0 ? 3.1 : 2.1; for (let r = 0; r < SH; r++) for (let q = 0; q < SW; q++) { const d = Math.hypot(q - col, (r - row - way) * 0.8); if (d < big - this.rand() * 1.3) rows[r] &= ~(1 << q); } rows[row] &= ~(1 << col);
      this.burst(x, y, '#8fd46a', 7, 80); this.sound(140, 0.05, { type: 'sawtooth', to: 80, volume: 0.35 }); return true;
    }
    return false;
  }

  burst(x, y, color, many, push) { if (this.still) many = Math.ceil(many / 4); for (let i = 0; i < many; i++) { const n = i + x + y, a = noise(n) * 6.28, v = push * (0.25 + noise(n * 1.7)); this.bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 30, age: 0, life: 0.3 + noise(n * 2.3) * 0.5, color, size: 2 + Math.floor(noise(n * 3.1) * 3) }); } }
  say(x, y, text, color) { this.words.push({ x: Math.min(570, Math.max(70, x)), y, text, color, age: 0 }); }

  // ---------------------------------------------------------------- the picture

  draw(c) {
    const { s, clock, still } = this, blink = (rate, t = clock) => still || Math.floor(t * rate) % 2 === 0; c.globalAlpha = 1; c.fillStyle = '#080a1c'; c.fillRect(0, 0, 640, 480); c.save(); if (this.shake && !still) c.translate(Math.sin(clock * 90) * this.shake * 5, Math.cos(clock * 77) * this.shake * 4);
    for (let i = 0; i < 70; i++) { const deep = i % 3; c.fillStyle = ['#2b3160', '#4a5290', '#8a92cc'][deep]; const y = 44 + (noise(i * 5.3) * 420 + (still ? 0 : clock * (2 + deep * 3))) % 420; c.fillRect(noise(i) * 640, y, deep === 2 ? 2 : 1.5, deep === 2 ? 2 : 1.5); }
    c.fillStyle = '#3a2f6b'; c.fillRect(-10, 462, 660, 30); c.fillStyle = '#7b62d6'; c.fillRect(-10, 462, 660, 3);
    // shields
    c.fillStyle = '#6cc04a'; c.beginPath(); s.shields.forEach((rows, i) => rows.forEach((bits, r) => { for (let q = 0; q < SW;) { if (!((bits >> q) & 1)) { q++; continue; } let e = q; while (e < SW && (bits >> e) & 1) e++; c.rect(SHIELD_X[i] + q * CUBE, SHIELD_Y + r * CUBE, (e - q) * CUBE, CUBE); q = e; } })); c.fill();
    c.fillStyle = '#a8ec7c'; c.beginPath(); s.shields.forEach((rows, i) => rows.forEach((bits, r) => { const top = bits & ~(rows[r - 1] ?? 0); for (let q = 0; q < SW; q++) if ((top >> q) & 1) c.rect(SHIELD_X[i] + q * CUBE, SHIELD_Y + r * CUBE, CUBE, CUBE); })); c.fill();
    // aliens, a colour at a time
    const pose = s.foot % 2, drop = s.mode === 'ready' && !still ? -((s.wait / READY) ** 3) * 260 : 0;
    c.save(); c.beginPath(); c.rect(-10, 42, 660, 440); c.clip();
    for (let k = 0; k < 3; k++) for (const [part, color] of [['#', COLOR[k]], ['+', DARK[k]], ['o', '#ffffff']]) { c.fillStyle = color; c.beginPath(); this.each((x, y, r, q) => { if (KIND[r] === k) trace(c, ALIEN[k][(pose + q) % 2][part], x, y + drop, 2); }); c.fill(); }
    c.restore();
    if (s.saucer) paint(c, UFO_ART, s.saucer.x + 3, SAUCER.y, 2, { '#': '#ff6b6b', '+': '#a83250', o: blink(6) ? '#fff2b0' : '#ffb03a' });
    if (s.mode === 'play' || s.mode === 'ready') if (!s.safe || blink(9, s.safe)) paint(c, SHIP_ART, s.ship - 15, SHIP_Y, 2, { '#': '#7de8ff', '+': '#3a86c8', o: s.reload ? '#ff9a4a' : '#ffffff' });
    for (const p of s.shots) { c.fillStyle = '#ffffff'; c.fillRect(p.x - 1.5, p.y, 3, 12); c.fillStyle = '#7de8ff'; c.fillRect(p.x - 1.5, p.y + 12, 3, 5); }
    for (const b of s.bolts) { c.fillStyle = b.kind ? '#ff8c5a' : '#fff07a'; for (let i = 0; i < 4; i++) { const sway = b.kind ? [-2, 0, 2, 0][(i + Math.floor(b.y / 12)) % 4] : 0; c.fillRect(b.x - 2 + sway, b.y + i * 3, 4, 3); } if (!b.kind) c.fillRect(b.x - 5, b.y + Math.floor(b.y / 8) % 3 * 3, 10, 3); }
    for (const b of this.bits) { c.globalAlpha = Math.max(0, 1 - b.age / b.life); c.fillStyle = b.color; c.fillRect(b.x - b.size / 2, b.y - b.size / 2, b.size, b.size); }
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `bold 20px ${FONT}`;
    for (const w of this.words) { c.globalAlpha = Math.min(1, 2 - w.age * 2); c.fillStyle = w.color; if (!w.boom) { c.fillText(w.text, w.x, w.y - (still ? 0 : w.age * 14)); continue; } const d = 6 + (w.age - 0.72) * 40; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; c.fillRect(w.x + Math.cos(a) * d - 2, w.y + Math.sin(a) * d - 2, 4, 4); } }
    c.globalAlpha = 1; c.restore();
    // the top line
    c.fillStyle = '#080a1c'; c.fillRect(0, 0, 640, 40); c.fillStyle = '#7b62d6'; c.fillRect(0, 40, 640, 2); c.font = `bold 24px ${FONT}`; c.fillStyle = '#f0edff'; c.textAlign = 'left'; c.fillText(`SCORE ${s.score}`, SIDE, 21); c.textAlign = 'center'; c.fillText(`WAVE ${s.wave}`, 350, 21);
    for (let i = 0; i < s.lives; i++) paint(c, SHIP_ART, 640 - SIDE - 30 - i * 36, 11, 2, { '#': '#7de8ff', '+': '#3a86c8', o: '#ffffff' });
    if (s.mode === 'ready') { c.font = `bold 40px ${FONT}`; c.fillStyle = '#fff2b0'; c.fillText(`WAVE ${s.wave}`, 320, 310); }
  }
}

export default { id: 'invaders', name: 'Invaders', blurb: 'Hold them off before they land', mouse: false, keys: [['Left and right', 'move'], ['Space', 'fire']], create: options => new Invaders(options ?? {}) };
