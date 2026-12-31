// Snake: eat, grow, and don't bump into the wall or yourself.
// The snake lives on a grid and moves a whole square at a time. Drawing slides it between squares, so it looks smooth.
export const WIDE = 26, TALL = 17;
const CELL = 24, LEFT = 8, TOP = 62, TICK = 1 / 120, GROW = 2, BONUS_EVERY = 5, BONUS_TIME = 8, GRACE = 0.13, DYING = 0.9;
const WAYS = [[1, 0], [0, 1], [-1, 0], [0, -1]], KEYS = { ArrowRight: 0, KeyD: 0, ArrowDown: 1, KeyS: 1, ArrowLeft: 2, KeyA: 2, ArrowUp: 3, KeyW: 3 };
const FONT = '"Courier New", monospace', whole = (n, a, b) => Number.isInteger(n) && n >= a && n <= b, between = (n, a, b) => Number.isFinite(n) && n >= a && n <= b;
const noise = n => { const v = Math.sin(n * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v); }; // for looks only, so that `rand` is kept for the game itself

/** Seconds for one square, after eating this many. */
export const pace = eaten => Math.max(0.075, 0.165 * 0.985 ** eaten);

/** The square next to this one, or -1 for a wall. */
const next = (at, way) => { const x = at % WIDE + WAYS[way][0], y = Math.floor(at / WIDE) + WAYS[way][1]; return x < 0 || y < 0 || x >= WIDE || y >= TALL ? -1 : y * WIDE + x; };
const wayTo = (from, to) => WAYS.findIndex((_, w) => next(from, w) === to);

const fresh = () => { const row = 8 * WIDE; return { v: 1, body: [6, 5, 4, 3].map(x => row + x), tail: row + 2, turns: [], food: -1, bonus: null, grow: 0, eaten: 0, score: 0, t: 0, acc: 0, late: false, dying: 0 }; };

/** An earlier save, if every bit of it makes sense. */
function read(s) {
  try {
    const last = WIDE * TALL - 1, ok = s && s.v === 1 && Array.isArray(s.body) && s.body.length > 2 && s.body.length <= last + 1 && s.body.every(n => whole(n, 0, last)) && new Set(s.body).size === s.body.length
      && s.body.every((n, i) => !i || wayTo(n, s.body[i - 1]) >= 0) && whole(s.tail, 0, last) && (s.tail === s.body.at(-1) || wayTo(s.tail, s.body.at(-1)) >= 0) && Array.isArray(s.turns) && s.turns.length <= 3 && s.turns.every(w => whole(w, 0, 3))
      && whole(s.food, 0, last) && !s.body.includes(s.food) && whole(s.grow, 0, 99) && whole(s.eaten, 0, 9999) && whole(s.score, 0, 1e7) && between(s.t, 0, 1) && between(s.acc, 0, 0.1) && typeof s.late === 'boolean' && between(s.dying, 0, DYING)
      && (s.bonus === null || (whole(s.bonus?.at, 0, last) && s.bonus.at !== s.food && !s.body.includes(s.bonus.at) && between(s.bonus.left, 0, BONUS_TIME)));
    if (!ok) return null;
    let way = wayTo(s.body[1], s.body[0]); for (const w of s.turns) { if (w % 2 === way % 2) return null; way = w; }
    const { v, body, tail, turns, food, bonus, grow, eaten, score, t, acc, late, dying } = s;
    return { v, body: [...body], tail, turns: [...turns], food, bonus: bonus && { at: bonus.at, left: bonus.left }, grow, eaten, score, t, acc, late, dying };
  } catch { return null; }
}

class Snake {
  constructor({ save = null, sound = () => {}, rand = Math.random, calm = false }) {
    Object.assign(this, { sound, rand, calm, over: false, won: false, clock: 0, bits: [], words: [], lumps: [], flash: 0 });
    this.s = read(save); if (!this.s) { this.s = fresh(); this.s.food = this.spare(); }
  }
  get score() { return this.s.score; }
  get still() { return this.calm === true || !!this.calm?.matches; }
  get way() { return wayTo(this.s.body[1], this.s.body[0]); }

  /** A random empty square, or -1 if there are none. */
  spare() {
    const { body, food, bonus } = this.s, full = new Set([...body, food, bonus?.at]), free = []; for (let i = 0; i < WIDE * TALL; i++) if (!full.has(i)) free.push(i);
    return free.length ? free[Math.min(free.length - 1, Math.floor(this.rand() * free.length))] : -1;
  }

  key(code, down) {
    const way = KEYS[code], { s } = this; if (!down || way === undefined || this.over || s.dying) return;
    const last = s.turns.at(-1) ?? this.way; if (way % 2 === last % 2 || s.turns.length >= 3) return; // already going that way, or straight back into its own neck
    s.turns.push(way);
  }
  pointer() {}
  release() {}

  step(dt) {
    this.clock += dt; this.flash = Math.max(0, this.flash - dt * 3);
    for (const b of this.bits) { b.age += dt; b.x += b.vx * dt; b.y += b.vy * dt; b.vy += 260 * dt; } this.bits = this.bits.filter(b => b.age < 0.6);
    for (const w of this.words) w.age += dt; this.words = this.words.filter(w => w.age < 1);
    for (const l of this.lumps) l.at += dt * 22; this.lumps = this.lumps.filter(l => l.at < this.s.body.length - 1);
    if (this.over) return; const { s } = this; s.acc += dt;
    while (s.acc >= TICK && !this.over) { s.acc -= TICK; this.tick(); }
    if (this.over) s.acc = 0;
  }

  tick() {
    const { s } = this;
    if (s.dying) { s.dying = Math.max(0, s.dying - TICK); if (!s.dying) this.over = true; return; }
    if (s.bonus && (s.bonus.left -= TICK) <= 0) { s.bonus = null; this.sound(300, 0.12, { to: 180, volume: 0.4 }); }
    const each = pace(s.eaten); s.t += TICK;
    if (s.t < each || (s.late && !s.turns.length && s.t < each + GRACE)) return;
    const way = s.turns[0] ?? this.way, to = next(s.body[0], way), hit = to < 0 || (s.body.includes(to) && (s.grow > 0 || to !== s.body.at(-1)));
    if (hit && !s.late) { s.late = true; if (!s.turns.length) return; } // about to bump: a moment longer to turn away
    if (hit) { if (s.turns.length > 1) { s.turns.shift(); return; } return this.crash(); }
    s.turns.shift(); s.t = s.late ? 0 : s.t - each; s.late = false;
    s.body.unshift(to); s.tail = s.body.at(-1); if (s.grow) s.grow--; else s.body.pop();
    if (to === s.food) this.eat(); else if (to === s.bonus?.at) this.treat();
  }

  eat() {
    const { s } = this, was = s.food; s.eaten++; s.score += 10; s.grow += GROW; this.burst(was, '#ff6b5e', 9); this.say(was, '+10', '#ffd9d2'); this.lumps.push({ at: 0 });
    this.sound(420 + s.eaten % 8 * 40, 0.09, { to: 640 + s.eaten % 8 * 50, volume: 0.7 });
    s.food = -1; s.food = this.spare(); if (s.food < 0 && s.bonus) { s.food = s.bonus.at; s.bonus = null; }
    if (s.food < 0) { this.over = this.won = true; [523, 659, 784, 1047].forEach((f, i) => this.sound(f, 0.16 + i * 0.09, { type: 'triangle' })); return; }
    if (s.eaten % BONUS_EVERY === 0 && !s.bonus) { const at = this.spare(); if (at >= 0) { s.bonus = { at, left: BONUS_TIME }; this.sound(880, 0.14, { type: 'triangle', to: 1320, volume: 0.6 }); } }
  }
  /** The star: worth more the sooner you get to it, and it doesn't make you longer. */
  treat() {
    const { s } = this, points = 20 + 10 * Math.ceil(s.bonus.left / BONUS_TIME * 8); s.score += points; this.burst(s.bonus.at, '#ffd23e', 18); this.say(s.bonus.at, `+${points}`, '#ffe98a'); this.lumps.push({ at: 0 }); s.bonus = null; this.flash = 1;
    this.sound(660, 0.22, { type: 'triangle', to: 1760 });
  }
  crash() { const { s } = this; s.dying = DYING; s.turns = []; s.t = pace(s.eaten); this.flash = 1; this.burst(s.body[0], '#ffffff', 14); this.sound(240, 0.5, { type: 'sawtooth', to: 50 }); }

  burst(at, color, many) { const { x, y } = spot(at); for (let i = 0; i < (this.still ? 0 : many); i++) { const a = noise(i + at) * 6.28, v = 50 + noise(i * 7 + at) * 130; this.bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, age: 0, color, size: 3 + Math.floor(noise(i * 3) * 3) }); } }
  say(at, text, color) { const { x, y } = spot(at); this.words.push({ x: Math.min(600, Math.max(40, x)), y: Math.max(TOP + 26, y - 10), text, color, age: 0 }); }

  save() { return this.over || (this.s.score === 0 && !this.s.dying) ? null : JSON.parse(JSON.stringify(this.s)); }

  // ---------------------------------------------------------------- the picture

  draw(c) {
    const { s, clock, still } = this, dead = s.dying > 0 || (this.over && !this.won), W = WIDE * CELL, H = TALL * CELL;
    c.globalAlpha = 1; c.fillStyle = '#0c1c22'; c.fillRect(0, 0, 640, 480);
    c.font = `bold 24px ${FONT}`; c.textBaseline = 'middle'; c.textAlign = 'left'; c.fillStyle = '#dff6e4'; c.fillText(`SCORE ${s.score}`, LEFT + 6, 32);
    c.textAlign = 'right'; c.fillText(`LENGTH ${s.body.length}`, LEFT + W - 6, 32);
    if (s.bonus) { const k = s.bonus.left / BONUS_TIME; star(c, 262, 31, 11, '#ffd23e'); c.fillStyle = '#24434a'; c.fillRect(280, 26, 100, 10); c.fillStyle = k < 0.3 ? '#ff8a4a' : '#ffd23e'; c.fillRect(280, 26, 100 * k, 10); }
    c.fillStyle = dead ? '#8c3b3b' : '#3d7f74'; c.fillRect(LEFT - 5, TOP - 5, W + 10, H + 10); c.fillStyle = '#143038'; c.fillRect(LEFT, TOP, W, H);
    c.fillStyle = '#18383f'; c.beginPath(); for (let y = 0; y < TALL; y++) for (let x = y % 2; x < WIDE; x += 2) c.rect(LEFT + x * CELL, TOP + y * CELL, CELL, CELL); c.fill();

    if (s.food >= 0) { // a berry
      const { x, y } = spot(s.food), r = 8.5 + (still ? 0 : Math.sin(clock * 5) * 0.8); disc(c, x, y + 1, r + 2, '#5c1c24'); disc(c, x, y + 1, r, '#ff5648'); disc(c, x - 3, y - 2, 2.4, '#ffc2b5');
      c.strokeStyle = '#7ed957'; c.lineWidth = 3; c.lineCap = 'round'; c.beginPath(); c.moveTo(x, y - 7); c.quadraticCurveTo(x + 1, y - 11, x + 6, y - 11); c.stroke();
    }
    if (s.bonus) { const { x, y } = spot(s.bonus.at), k = s.bonus.left / BONUS_TIME; if (k > 0.25 || still || Math.sin(clock * 22) > -0.5) star(c, x, y, 11 + (still ? 0 : Math.sin(clock * 7) * 1.5), '#ffd23e'); c.strokeStyle = '#ffe98a'; c.lineWidth = 2.5; c.lineCap = 'butt'; c.beginPath(); c.arc(x, y, 16, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k); c.stroke(); }

    this.snake(c, dead);
    for (const b of this.bits) { c.globalAlpha = 1 - b.age / 0.6; c.fillStyle = b.color; c.fillRect(b.x - b.size / 2, b.y - b.size / 2, b.size, b.size); }
    c.textAlign = 'center'; c.font = `bold 20px ${FONT}`; for (const w of this.words) { c.globalAlpha = Math.min(1, 2 - w.age * 2); c.fillStyle = w.color; c.fillText(w.text, w.x, w.y - (still ? 8 : w.age * 26)); }
    if (this.flash && !still) { c.globalAlpha = this.flash * 0.16; c.fillStyle = dead ? '#ff5648' : '#ffd23e'; c.fillRect(LEFT, TOP, W, H); }
    c.globalAlpha = 1;
  }

  snake(c, dead) {
    const { s } = this, k = dead ? 1 : Math.min(1, s.t / pace(s.eaten)), mix = (a, b, k) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }), cells = s.body.map(spot);
    const line = [mix(cells[1], cells[0], k), ...cells.slice(1)]; if (s.tail !== s.body.at(-1)) line.push(mix(spot(s.tail), cells.at(-1), k));
    const path = () => { c.beginPath(); c.moveTo(line[0].x, line[0].y); for (let i = 1; i < line.length - 1; i++) { const a = line[i - 1], b = line[i], d = line[i + 1]; c.arcTo(b.x, b.y, d.x, d.y, Math.min(CELL * 0.48, Math.hypot(a.x - b.x, a.y - b.y), Math.hypot(d.x - b.x, d.y - b.y))); } c.lineTo(line.at(-1).x, line.at(-1).y); };
    const skin = dead ? ['#4a2a2e', '#b5686a', '#cf8a86'] : ['#0b3a26', '#54cf5e', '#9cf07a']; c.lineJoin = 'round'; c.lineCap = 'round';
    path(); c.strokeStyle = skin[0]; c.lineWidth = 21; c.stroke(); for (const l of this.lumps) disc(c, ...at(cells, l.at), 13.5, skin[0]);
    path(); c.strokeStyle = skin[1]; c.lineWidth = 16; c.stroke(); for (const l of this.lumps) disc(c, ...at(cells, l.at), 11, skin[1]);
    path(); c.strokeStyle = skin[2]; c.lineWidth = 5; c.setLineDash([1, 15]); c.lineDashOffset = -14; c.stroke(); c.setLineDash([]);
    // the head turns towards where it is going, and looks at the berry
    const { x, y } = line[0], to = WAYS[this.way], was = s.body.length > 2 ? WAYS[wayTo(s.body[2], s.body[1])] : to, q = Math.min(1, k * 1.8), a = Math.atan2(was[1] + (to[1] - was[1]) * q, was[0] + (to[0] - was[0]) * q), cos = Math.cos(a), sin = Math.sin(a), put = (f, l) => [x + cos * f - sin * l, y + sin * f + cos * l];
    const near = [s.food, s.bonus?.at].some(f => f >= 0 && Math.hypot(spot(f).x - x, spot(f).y - y) < CELL * 2.2);
    disc(c, ...put(1, 0), 13, skin[0]); disc(c, ...put(1, 0), 10.8, skin[1]);
    if (near && !dead) { disc(c, ...put(8, 0), 5.5, '#0b3a26'); disc(c, ...put(9, 0), 3, '#ff7d8a'); }
    for (const side of [-1, 1]) {
      const [ex, ey] = put(3, side * 6.2); disc(c, ex, ey, 5, '#ffffff');
      if (dead) { c.strokeStyle = '#30181b'; c.lineWidth = 2; c.beginPath(); c.moveTo(ex - 3, ey - 3); c.lineTo(ex + 3, ey + 3); c.moveTo(ex + 3, ey - 3); c.lineTo(ex - 3, ey + 3); c.stroke(); } else disc(c, ex + cos * 1.8, ey + sin * 1.8, 2.6, '#10231a');
    }
  }
}

const spot = at => ({ x: LEFT + (at % WIDE + 0.5) * CELL, y: TOP + (Math.floor(at / WIDE) + 0.5) * CELL });
const at = (cells, d) => { const i = Math.min(cells.length - 2, Math.floor(d)), k = Math.min(1, d - i), a = cells[i], b = cells[i + 1]; return [a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k]; };
const disc = (c, x, y, r, color) => { c.fillStyle = color; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); };
const star = (c, x, y, r, color) => { c.fillStyle = color; c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, d = i % 2 ? r * 0.48 : r; c.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d); } c.closePath(); c.fill(); };

export default { id: 'snake', name: 'Snake', blurb: 'Eat, grow, and mind your own tail', mouse: false, keys: [['Arrows', 'turn']], create: options => new Snake(options ?? {}) };
