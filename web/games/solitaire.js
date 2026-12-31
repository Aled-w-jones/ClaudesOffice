// Solitaire: Klondike, one card at a time, round the pack as often as you like. Nothing here touches the page, so Node can test it.

// ---------------------------------------------------------------- the rules, on their own
// Cards are 0 to 51: suit = card / 13 (spades, hearts, clubs, diamonds), rank = card % 13 (0 is the ace).
// Piles: 0 the stock, 1 the waste, 2 to 5 one foundation for each suit, 6 to 12 the columns. The last card of a pile is on top. down[i] counts the face-down cards of column i.
export const STOCK = 0, WASTE = 1, HOME = 2, TABLE = 6, PILES = 13;
const suit = k => k / 13 | 0, rank = k => k % 13, red = k => suit(k) & 1, top = p => p[p.length - 1];

export const layOut = pack => { const s = { piles: Array.from({ length: PILES }, () => []), down: [0, 1, 2, 3, 4, 5, 6] }; let n = 0; for (let i = 0; i < 7; i++) for (let j = 0; j <= i; j++) s.piles[TABLE + i].push(pack[n++]); s.piles[STOCK] = pack.slice(n); return s; };
export const copy = s => ({ piles: s.piles.map(p => [...p]), down: [...s.down] });
export const wonBy = s => s.piles.slice(HOME, TABLE).every(p => p.length === 13);

/** May the top `n` cards of `from` go on `to`? */
export function legal(s, from, to, n = 1) {
  const a = s.piles[from], b = s.piles[to]; if (!a || !b || from === to || n < 1 || n > a.length) return false;
  if (from === STOCK) return to === WASTE && n === 1; if (to === STOCK) return from === WASTE && !b.length && n === a.length; if (to === WASTE) return false;
  if (from >= TABLE ? n > a.length - s.down[from - TABLE] : n !== 1) return false; const k = a[a.length - n];
  if (to < TABLE) return n === 1 && suit(k) === to - HOME && rank(k) === b.length;
  return b.length ? rank(k) === rank(top(b)) - 1 && red(k) !== red(top(b)) : rank(k) === 12;
}
/** Makes a move and returns what is needed to take it back: [from, to, how many, turned a card over, score]. */
export function make(s, from, to, n = 1) {
  const a = s.piles[from], b = s.piles[to], got = a.splice(a.length - n, n); if (from === STOCK || to === STOCK) got.reverse(); b.push(...got);
  let flip = 0, pts = 0; if (from >= TABLE && a.length && s.down[from - TABLE] === a.length) { s.down[from - TABLE]--; flip = 1; pts += 5; }
  if (to >= HOME && to < TABLE) pts += 10; else if (from >= HOME && from < TABLE) pts -= 15; else if (from === WASTE && to >= TABLE) pts += 5;
  return [from, to, n, flip, pts];
}
export function unmake(s, [from, to, n, flip]) { const a = s.piles[from], b = s.piles[to], got = b.splice(b.length - n, n); if (from === STOCK || to === STOCK) got.reverse(); if (flip) s.down[from - TABLE]++; a.push(...got); }

/** Every move worth thinking about, best first. Moving cards about for no gain is left out, so following these always gets somewhere. */
export function useful(s, nerve = 0) {
  const { piles, down } = s, out = [], low = c => Math.min(...[0, 1, 2, 3].filter(q => (q & 1) !== c).map(q => piles[HOME + q].length)); // the smallest pile of the other colour
  const kings = piles[WASTE].some(k => rank(k) === 12) || piles[STOCK].some(k => rank(k) === 12) || down.some((d, i) => d && piles[TABLE + i].slice(d).some(k => rank(k) === 12));
  for (let from = WASTE; from < PILES; from++) {
    if (from >= HOME && from < TABLE || !piles[from].length) continue; const k = top(piles[from]);
    if (legal(s, from, HOME + suit(k))) { const d = from >= TABLE && down[from - TABLE] === piles[from].length - 1 && down[from - TABLE] > 0; out.push([rank(k) <= low(red(k)) + 1 ? 100 : d ? 70 : 32 + nerve * 30, from, HOME + suit(k), 1]); }
    if (from === WASTE) { for (let to = TABLE; to < PILES; to++) if (legal(s, from, to)) out.push([rank(k) === 12 ? 45 : 40, from, to, 1]); continue; }
    const d = down[from - TABLE], up = piles[from].length - d;
    for (let to = TABLE; to < PILES; to++) {
      if (legal(s, from, to, up) && (d || piles[to].length && kings)) out.push([d ? 60 + d : 38, from, to, up]);
      for (let n = 1; n < up; n++) { const under = piles[from][piles[from].length - n - 1]; if (piles[to].length && legal(s, from, to, n) && rank(under) === piles[HOME + suit(under)].length) out.push([35, from, to, n]); }
    }
  }
  return out.sort((a, b) => b[0] - a[0]);
}
/** Plays on by itself. Returns the moves if that wins, or null. `rand` makes it try something a little different each time. */
export function playOut(start, rand) {
  const s = copy(start), line = []; let idle = 0;
  for (let i = 0; i < 1500 && !wonBy(s); i++) {
    let list = useful(s, rand()); if (rand() < 0.12 && list[0]?.[0] < 100) list = list.slice(1); const best = list.filter(m => m[0] === list[0][0]);
    if (best.length) { const m = best[Math.min(best.length - 1, Math.floor(rand() * best.length))].slice(1); make(s, ...m); line.push(m); idle = 0; continue; }
    const m = s.piles[STOCK].length ? [STOCK, WASTE, 1] : [WASTE, STOCK, s.piles[WASTE].length]; if (!m[2] || ++idle > (s.piles[STOCK].length + s.piles[WASTE].length + 1) * 2) return null; make(s, ...m); line.push(m);
  }
  return wonBy(s) ? line : null;
}
export function solve(s, rand, tries) { for (let i = 0; i < tries; i++) { const line = playOut(s, rand); if (line) return line; } return null; }
/** Is there anything left to do, counting every card you could reach by going through the pack? */
export function stuck(s) {
  if (wonBy(s) || useful(s).length) return false; const pack = [...s.piles[STOCK], ...s.piles[WASTE]];
  return !pack.some(k => { const t = { piles: [...s.piles], down: s.down }; t.piles[WASTE] = [k]; return useful(t).some(m => m[1] === WASTE); });
}
const mark = s => s.piles.map(p => p.join()).join('|') + s.down;

// ---------------------------------------------------------------- the table

const CW = 82, CH = 112, GAP = 7, LEFT = 12, TOP = 8, MID = 130, BAR = 452, PITCH = CW + GAP, FAN = 27, TUCK = 9, FINISH = 5.2;
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'], INK = ['#14202e', '#c8102e'], FONT = '"Courier New", monospace', GOLD = '#ffd35c';
const BUTTONS = [{ code: 'KeyU', text: 'U Undo', x: 452, w: 84 }, { code: 'KeyH', text: 'H Hint', x: 544, w: 84 }];
const colX = i => LEFT + i * PITCH, pileX = p => p === STOCK ? colX(0) : p === WASTE ? colX(1) : p < TABLE ? colX(p + 1) : colX(p - TABLE), pileY = p => p < TABLE ? TOP : MID;
const WAYS = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down' };
const whole = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;

class Solitaire {
  constructor({ save = null, sound = () => {}, rand = Math.random, calm = false }) {
    Object.assign(this, { sound, rand, calm: !!(calm?.matches ?? calm), over: false, won: false, score: 0, moves: 0, time: 0, past: [], plan: new Map(), t: 0, drag: null, hand: null, focus: { pile: STOCK, n: 1 }, keyed: false, hover: null, hint: null, note: null, auto: 0, party: 0, notes: [], repeat: null, taps: [-1, -1], rise: 0 });
    if (!this.load(save)) this.deal();
    this.seen = Array.from({ length: 52 }, () => ({ x: colX(0), y: TOP, face: 0, still: true })); const fresh = !this.past.length && !this.moves; this.aim(); // `seen`: where each card is drawn, always on its way to where it belongs
    for (const [k, v] of this.seen.entries()) { v.wait = fresh && !this.calm ? this.order(k) * 0.03 : 0; if (!fresh || this.calm) Object.assign(v, { x: v.tx, y: v.ty, face: v.up }); }
    this.check();
  }
  order(k) { const { p, i } = this.where[k]; return p >= TABLE ? i * 7 + p - TABLE - i * (i + 1) / 2 : 0; }
  /** Deals until it finds a pack it can win itself, so there is always a way. */
  deal() {
    for (let tries = 0; tries < 60; tries++) {
      const pack = Array.from({ length: 52 }, (_, i) => i); for (let i = 51; i > 0; i--) { const j = Math.min(i, Math.floor(this.rand() * (i + 1))); [pack[i], pack[j]] = [pack[j], pack[i]]; }
      this.s = layOut(pack); const line = solve(this.s, this.rand, 4); if (line) return this.remember(line);
    }
  }
  /** Notes the winning way on from here, for the hints. */
  remember(line) { this.plan = new Map(); const s = copy(this.s); for (const m of line) { this.plan.set(mark(s), m); make(s, ...m); } }

  // ---------------------------------------------------------------- saves

  save() {
    if (this.over || !this.moves) return null; // cards in your hand are still in their pile, so a save in the middle of a drag loses nothing
    return { v: 1, piles: this.s.piles.map(p => [...p]), down: [...this.s.down], score: this.score, moves: this.moves, time: Math.round(this.time), past: this.past.map(m => [...m]) };
  }
  load(d) {
    try {
      if (d?.v !== 1 || !Array.isArray(d.piles) || d.piles.length !== PILES || !d.piles.every(Array.isArray) || !Array.isArray(d.down) || d.down.length !== 7) return false;
      const all = d.piles.flat(); if (all.length !== 52 || new Set(all).size !== 52 || !all.every(k => whole(k, 0, 51)) || !whole(d.score, -1e6, 1e6) || !whole(d.moves, 1, 1e7) || !whole(d.time, 0, 1e9)) return false;
      if (!d.piles.slice(HOME, TABLE).every((p, q) => p.every((k, i) => suit(k) === q && rank(k) === i))) return false;
      if (!d.piles.slice(TABLE).every((p, i) => whole(d.down[i], 0, Math.max(0, p.length - 1)) && p.every((k, j) => j <= d.down[i] || rank(k) === rank(p[j - 1]) - 1 && red(k) !== red(p[j - 1])))) return false;
      Object.assign(this, { s: { piles: d.piles.map(p => [...p]), down: [...d.down] }, score: d.score, moves: d.moves, time: d.time }); this.past = this.trust(d.past); return true;
    } catch { return false; }
  }
  /** Only keeps the undo list if every step of it really leads back from here. */
  trust(past) {
    try {
      const s = copy(this.s), list = past.map(m => [...m]); if (list.length > 2000) return [];
      for (let i = list.length - 1; i >= 0; i--) {
        const m = list[i], [from, to, n, flip, pts] = m; if (m.length !== 5 || !whole(from, 0, 12) || !whole(to, 0, 12) || !whole(n, 1, 24) || n > s.piles[to].length || !whole(flip, 0, 1) || !whole(pts, -100, 100)) return [];
        const now = mark(s); unmake(s, m); if (!legal(s, from, to, n) || String(make(s, from, to, n)) !== String(m) || mark(s) !== now) return []; unmake(s, m);
      }
      return list;
    } catch { return []; }
  }

  // ---------------------------------------------------------------- moves

  get busy() { return this.over || this.party > 0 || this.auto > 0; }
  go(from, to, n = 1, quiet = false) {
    if (!legal(this.s, from, to, n)) return false; const m = make(this.s, from, to, n); this.past.push(m); if (this.past.length > 2000) this.past.shift(); this.score += m[4]; this.moves++; this.hint = null; this.hand = null; this.drag = null; if (!quiet) this.note = null;
    if (to === STOCK) this.sound(200, 0.12, { type: 'triangle', to: 320, volume: 0.6 }); else if (from === STOCK) this.sound(420, 0.03, { type: 'triangle', to: 300, volume: 0.6 });
    else if (to < TABLE) this.tune([523 + this.s.piles[to].length * 40, 784 + this.s.piles[to].length * 40], 0.06); else this.sound(240, 0.045, { type: 'triangle', to: 170, volume: 0.8 });
    if (!quiet && this.keyed) this.settle(); this.aim(); this.check(); return true;
  }
  /** After each move: have you won, can it finish itself, is there nothing left? */
  check() {
    this.dead = false; this.auto = 0;
    if (wonBy(this.s)) { this.party = 0.001; this.hand = this.drag = this.hint = this.note = null; this.bonus = Math.max(0, 1200 - Math.floor(this.time)); this.tune([523, 659, 784, 1047, 784, 1047, 1319], 0.11, 'square', 0.25); this.launch(); }
    else if (this.moves && this.s.down.every(d => !d)) { this.auto = 0.35; this.tell('Finishing for you'); }
    else if (stuck(this.s)) { this.dead = true; this.sound(180, 0.25, { type: 'triangle', to: 120, volume: 0.6 }); }
  }
  undo() {
    if (this.over || this.party || this.auto) return; this.drag = this.hand = this.hint = null; const m = this.past.pop(); if (!m) return this.tell('Nothing to undo');
    unmake(this.s, m); this.score -= m[4]; this.moves++; this.note = null; this.sound(300, 0.05, { type: 'triangle', to: 420, volume: 0.5 }); if (this.keyed) this.settle(); this.aim(); this.dead = stuck(this.s);
  }
  flick() { const p = this.s.piles; if (p[STOCK].length) return this.go(STOCK, WASTE); if (p[WASTE].length) return this.go(WASTE, STOCK, p[WASTE].length); return false; }
  send(pile) { const k = pile === STOCK ? undefined : top(this.s.piles[pile]); if (k === undefined || pile >= HOME && pile < TABLE) return false; if (this.go(pile, HOME + suit(k))) return true; this.no(k); return false; }
  no(k) { if (k !== undefined) this.seen[k].shake = 0.3; this.sound(130, 0.07, { volume: 0.4 }); }
  help() {
    if (this.busy) return; this.drag = this.hand = null; let m = this.plan.get(mark(this.s)); if (!m) { const line = solve(this.s, this.rand, 120); if (line) { this.remember(line); m = line[0]; } }
    m ||= useful(this.s)[0]?.slice(1); if (!m && !stuck(this.s)) m = this.s.piles[STOCK].length ? [STOCK, WASTE, 1] : [WASTE, STOCK, 1]; if (!m) return this.tell('Looks stuck. Try undoing');
    this.hint = { from: m[0], to: m[1], n: m[2], t: 2.6 }; this.sound(660, 0.06, { type: 'triangle', to: 880, volume: 0.5 }); if (m[0] === STOCK || m[1] === STOCK) this.tell(m[0] === STOCK ? 'Turn a card' : 'Turn the pack over');
  }
  tell(text) { this.note = { text, t: 2.4 }; }

  // ---------------------------------------------------------------- where things are

  /** How far each card of a column sits below the first. Long columns close up so they always fit. */
  steps(p) { const d = this.s.down[p - TABLE], up = this.s.piles[p].length - d, room = BAR - 6 - MID - CH, tuck = d ? Math.min(TUCK, room / 14) : 0; return { d, tuck, fan: up > 1 ? Math.min(FAN, (room - d * tuck) / (up - 1)) : FAN }; }
  cardY(p, i) { if (p < TABLE) return TOP; const { d, tuck, fan } = this.steps(p); return MID + Math.min(i, d) * tuck + Math.max(0, i - d) * fan; }
  /** Tells every card where it belongs. */
  aim() {
    this.where = Array(52); const held = this.drag?.moved ? this.drag : null, hand = this.hand;
    this.s.piles.forEach((pile, p) => pile.forEach((k, i) => {
      this.where[k] = { p, i }; const v = this.seen[k], up = p === STOCK || p >= TABLE && i < this.s.down[p - TABLE] ? 0 : 1; let x = pileX(p), y = this.cardY(p, i), lift = 0; const j = i - (pile.length - (held || hand)?.n);
      if (held?.pile === p && j >= 0) { x = held.x - held.dx; y = held.y - held.dy + j * Math.min(FAN, this.steps(Math.max(TABLE, p)).fan); lift = 1; if (v.lift) { v.x = x; v.y = y; } }
      else if (hand?.pile === p && j >= 0) { lift = 1; if (this.keyed && this.focus.pile !== p) { const q = this.focus.pile, on = this.s.piles[q], { fan } = this.steps(Math.max(TABLE, p)); x = pileX(q) + 7; y = (q >= TABLE && on.length ? this.cardY(q, on.length - 1) + FAN : pileY(q) + 10) + j * fan; } else y -= 7; }
      if (v.tx !== x || v.ty !== y || v.up !== up) v.still = false; Object.assign(v, { tx: x, ty: y, up, lift });
    }));
  }
  /** What is under a point: { pile, i }, with i -1 for an empty space. Columns count all the way down. */
  at(x, y) {
    const col = Math.floor((x - LEFT + GAP / 2) / PITCH); if (col < 0 || col > 6 || y < 0 || y >= BAR) return null;
    if (y < (TOP + CH + MID) / 2) { const pile = col === 0 ? STOCK : col === 1 ? WASTE : col === 2 ? -1 : col - 1; return pile < 0 ? null : { pile, i: this.s.piles[pile].length - 1 }; }
    const pile = TABLE + col, list = this.s.piles[pile]; if (!list.length) return { pile, i: -1 }; if (y > this.cardY(pile, list.length - 1) + CH + 14) return { pile, i: -1 };
    let i = list.length - 1; while (i > 0 && y < this.cardY(pile, i)) i--; return { pile, i };
  }
  /** Where dragged cards would land: whichever pile they cover most of. A pile that takes them counts for a bit more than the one they came from. */
  land() {
    const g = this.drag, x = g.x - g.dx, y = g.y - g.dy, half = GAP / 2, best = { on: -1, size: CW * CH * 0.1 };
    for (let p = HOME; p < PILES; p++) {
      const own = p === g.pile; if (!own && !legal(this.s, g.pile, p, g.n)) continue;
      const home = p < TABLE, [l, r, t, b] = home ? [colX(3) - half, 640, -200, MID - 5] : [pileX(p) - half, pileX(p) + CW + half, MID - 5, 900];
      let size = Math.max(0, Math.min(r, x + CW) - Math.max(l, x)) * Math.max(0, Math.min(b, y + CH) - Math.max(t, y)); if (g.x >= l && g.x < r && g.y >= t && g.y < b) size += CW * CH * 0.4; if (!own) size *= 1.3;
      if (size > best.size) Object.assign(best, { on: p, size });
    }
    return best.on;
  }

  // ---------------------------------------------------------------- mouse

  pointer(type, x, y, button = 0) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return; if (this.over) return; if (this.party > 0) { if (type === 'down' && this.party > 0.6) this.finish(); return; }
    if (type === 'move') { this.keyed = false; this.hover = [x, y]; const g = this.drag; if (g) { g.x = x; g.y = y; if (!g.moved && Math.hypot(x - g.sx, y - g.sy) > 5) { g.moved = true; this.hand = null; } if (g.moved) this.aim(); } return; }
    if (this.auto) return;
    if (type === 'down') {
      this.keyed = false; this.hover = [x, y]; if (this.drag) { this.drag = null; this.aim(); if (button) return; }
      const b = !button && y >= BAR - 4 && BUTTONS.find(b => x >= b.x - 4 && x <= b.x + b.w + 4), h = this.at(x, y), k = h && h.i >= 0 ? this.s.piles[h.pile][h.i] : -1; if (!button) this.taps = [this.taps[1], h?.pile === STOCK ? -2 : k];
      if (b) return this.press(b.code); if (button === 2) { this.hand = null; if (h && h.i >= 0) this.send(h.pile); this.aim(); return; } if (button) return;
      const hand = this.hand; if (!h) { this.hand = null; return this.aim(); }
      if (hand && h.pile !== hand.pile && h.pile !== STOCK && h.pile !== WASTE) { const to = h.pile < TABLE ? HOME + suit(top(this.s.piles[hand.pile])) : h.pile; if (this.go(hand.pile, to, hand.n)) { this.taps = [-1, -1]; return; } } // clicked a card, then where it goes
      if (h.pile === STOCK) { this.hand = null; this.flick(); return this.aim(); }
      const n = this.s.piles[h.pile].length - h.i; if (h.i < 0 || h.pile >= TABLE && h.i < this.s.down[h.pile - TABLE]) { this.hand = null; return this.aim(); }
      const v = this.seen[k]; this.drag = { pile: h.pile, n, x, y, sx: x, sy: y, dx: Math.min(CW, Math.max(0, x - v.tx)), dy: Math.min(CH, Math.max(0, y - this.cardY(h.pile, h.i))), moved: false, again: hand?.pile === h.pile && hand.n === n }; this.hand = null; this.aim();
    } else if (type === 'up' && !button) {
      const g = this.drag; if (!g) return; g.x = x; g.y = y; if (!g.moved && Math.hypot(x - g.sx, y - g.sy) > 5) g.moved = true;
      if (g.moved) { const to = this.land(); this.drag = null; if (to < 0 || to === g.pile || !this.go(g.pile, to, g.n)) { this.aim(); if (to !== g.pile) this.sound(150, 0.05, { type: 'triangle', volume: 0.5 }); } }
      else { this.drag = null; this.hand = g.again ? null : { pile: g.pile, n: g.n }; this.aim(); }
    } else if (type === 'double' && !button) {
      const h = this.at(x, y), k = h && h.i >= 0 ? this.s.piles[h.pile][h.i] : -1, same = k >= 0 && this.taps[1] === k && this.taps[0] === k; this.taps = [-1, -1]; this.drag = this.hand = null; this.aim(); // both clicks must have been on this very card
      if (same && h.pile !== STOCK && h.i === this.s.piles[h.pile].length - 1) this.send(h.pile);
    }
  }

  // ---------------------------------------------------------------- keys

  key(code, down) {
    if (!down) { if (this.repeat?.code === code) this.repeat = null; return; } if (this.over) return; if (this.party > 0) { if (this.party > 0.6 && (code === 'Space' || code === 'Enter')) this.finish(); return; }
    this.press(code); if (WAYS[code]) this.repeat = { code, t: 0.38 };
  }
  press(code) {
    if (this.busy) return; const way = WAYS[code];
    if (way || code === 'Space' || code === 'Enter') { this.drag = null; if (!this.keyed) { this.keyed = true; this.settle(); if (way && !this.woke) { this.woke = true; return this.aim(); } } this.woke = true; if (way) this.walk(way); else this.pick(); this.aim(); }
    else if (code === 'KeyU' || code === 'KeyZ' || code === 'Backspace') this.undo(); else if (code === 'KeyH') { this.help(); this.aim(); }
    else if (code === 'KeyQ') { this.drag = this.hand = null; this.flick(); this.aim(); }
    else if (code === 'KeyF') { const p = this.hand?.pile ?? (this.keyed ? this.focus.pile : -1); this.drag = this.hand = null; if (p >= 0) this.send(p); else this.tell('Choose a card first'); this.aim(); }
  }
  /** Keeps the highlight on something that is there. */
  settle() { const f = this.focus, len = this.s.piles[f.pile].length, max = f.pile >= TABLE ? len - this.s.down[f.pile - TABLE] : 1; f.n = Math.max(1, Math.min(f.n, max)); }
  walk(way) {
    const f = this.focus, table = f.pile >= TABLE, row = [STOCK, WASTE, 2, 3, 4, 5], was = f.pile + ':' + f.n; let col = table ? f.pile - TABLE : f.pile < 2 ? f.pile : f.pile + 1;
    if (way === 'left' || way === 'right') { const d = way === 'left' ? -1 : 1; if (table) f.pile = TABLE + (col + d + 7) % 7; else f.pile = row[(row.indexOf(f.pile) + d + 6) % 6]; f.n = 1; }
    else if (way === 'up') { if (table) { const up = this.s.piles[f.pile].length - this.s.down[f.pile - TABLE]; if (!this.hand && f.n < up) f.n++; else { f.pile = col < 2 ? col : Math.max(2, col - 1); f.n = 1; } } }
    else if (table) { if (!this.hand && f.n > 1) f.n--; } else { f.pile = TABLE + col; f.n = Math.max(1, this.hand ? 1 : this.s.piles[f.pile].length - this.s.down[col]); }
    if (was !== f.pile + ':' + f.n) this.sound(500, 0.015, { type: 'triangle', volume: 0.25 });
  }
  pick() {
    const f = this.focus, hand = this.hand;
    if (hand) { this.hand = null; if (f.pile === hand.pile) return; const to = f.pile >= HOME && f.pile < TABLE ? HOME + suit(top(this.s.piles[hand.pile])) : f.pile; f.n = 1; if (!this.go(hand.pile, to, hand.n)) { this.hand = hand; this.no(top(this.s.piles[hand.pile])); } else f.pile = to; return; }
    if (f.pile === STOCK) { this.flick(); return; } if (!this.s.piles[f.pile].length) return this.no(); this.hand = { pile: f.pile, n: f.n }; this.sound(330, 0.03, { type: 'triangle', volume: 0.5 });
  }
  release() { this.drag = this.hand = this.repeat = this.hover = null; this.taps = [-1, -1]; this.aim(); }

  // ---------------------------------------------------------------- time

  step(dt) {
    if (!(dt > 0)) return; this.t += dt; if (this.moves && !this.busy) this.time += dt;
    for (const n of this.notes) if ((n.t -= dt) <= 0) { this.sound(n.f, n.gap * 1.5, { type: n.type, volume: 0.6 }); n.done = true; } this.notes = this.notes.filter(n => !n.done);
    if (this.note && (this.note.t -= dt) <= 0) this.note = null; if (this.hint && (this.hint.t -= dt) <= 0) this.hint = null;
    if (this.repeat && (this.repeat.t -= dt) <= 0) { this.repeat.t = 0.11; this.press(this.repeat.code); }
    if (this.auto > 0 && (this.auto -= dt) <= 0) this.tidy();
    if (this.party > 0 && !this.over) { this.party += dt; this.fly(dt); if (this.party > (this.calm ? 1.5 : FINISH)) this.finish(); return; }
    const pull = this.calm ? 1 : 1 - Math.exp(-dt * 17);
    for (const v of this.seen) {
      if (v.shake > 0) v.shake -= dt; if (v.wait > 0) { v.wait -= dt; if (v.wait <= 0) this.sound(300, 0.02, { type: 'triangle', volume: 0.3 }); continue; } if (v.still) continue;
      v.x += (v.tx - v.x) * pull; v.y += (v.ty - v.y) * pull; v.face += Math.sign(v.up - v.face) * Math.min(Math.abs(v.up - v.face), this.calm ? 1 : dt * 6.5);
      if (Math.abs(v.tx - v.x) + Math.abs(v.ty - v.y) < 0.4 && v.face === v.up) { v.x = v.tx; v.y = v.ty; v.still = true; }
    }
  }
  /** One step of finishing by itself. Everything is face up, so this always gets there. */
  tidy() { const { piles } = this.s; for (let p = WASTE; p < PILES; p++) { const k = p >= HOME && p < TABLE ? undefined : top(piles[p]); if (k !== undefined && legal(this.s, p, HOME + suit(k))) { this.go(p, HOME + suit(k), 1, true); if (this.auto) this.auto = 0.1; return; } } this.flick(); if (this.auto) this.auto = 0.04; }
  finish() { if (this.over) return; this.score += this.bonus; this.over = this.won = true; }
  /** The win: suit by suit the cards leap off their piles, bounce along the floor and away. */
  launch() { let n = 0; this.fliers = []; for (let r = 12; r >= 0; r--) for (let q = 0; q < 4; q++) { const a = this.rand(), b = this.rand(); this.fliers.push({ k: q * 13 + r, x: pileX(HOME + q), y: TOP, vx: (a < 0.7 ? -1 : 0.7) * (90 + b * 230), vy: -40 - this.rand() * 260, wait: 0.35 + n++ * 0.062, turn: 0, spin: (a - 0.5) * 7, trail: [] }); } }
  fly(dt) { if (this.calm) return; for (const f of this.fliers) { if ((f.wait -= dt) > 0) continue; if ((f.tick = (f.tick || 0) + dt) > 0.035) { f.tick = 0; f.trail.push([f.x, f.y, f.turn]); if (f.trail.length > 5) f.trail.shift(); } f.vy += 1050 * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.turn += f.spin * dt; if (f.y > 480 - CH && f.vy > 0) { f.y = 480 - CH; f.vy *= -0.78; f.spin *= -0.8; } } }
  tune(list, gap, type = 'triangle', after = 0) { list.forEach((f, i) => this.notes.push({ f, gap, type, t: after + i * gap })); }

  // ---------------------------------------------------------------- pictures

  draw(c) {
    c.save(); const g = c.createRadialGradient(320, 200, 60, 320, 240, 460); g.addColorStop(0, '#1f7a68'); g.addColorStop(1, '#0c3b3a'); c.fillStyle = g; c.fillRect(0, 0, 640, 480);
    for (const p of [STOCK, WASTE, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) this.space(c, p);
    if (this.party > 0) { this.dance(c); this.bar(c); return c.restore(); }
    const late = [], show = k => { const v = this.seen[k], x = v.x + (v.shake > 0 && !this.calm ? Math.sin(v.shake * 60) * 5 : 0); card(c, k, x, v.y, v.face, v.gap, v.lift); };
    this.s.piles.forEach((pile, p) => { let loose = false; pile.forEach((k, i) => {
      const v = this.seen[k]; v.gap = p >= TABLE && i < pile.length - 1 ? this.cardY(p, i + 1) - this.cardY(p, i) : CH; if (p >= TABLE && !v.still) loose = true; if (v.lift || !v.still || loose) { late.push([v.lift, k]); return; } // whatever lies on a moving card is drawn after it
      if (p < TABLE) for (let j = i + 1; j < pile.length; j++) if (this.seen[pile[j]].still && !this.seen[pile[j]].lift) return; show(k); // hidden under another
    }); });
    late.filter(l => !l[0] && this.seen[l[1]].wait > 0).slice(0, 1).forEach(l => show(l[1])); late.filter(l => !l[0] && !(this.seen[l[1]].wait > 0)).forEach(l => show(l[1]));
    this.marks(c); late.filter(l => l[0]).forEach(l => show(l[1])); if (this.hand) this.ring(c, this.hand.pile, this.hand.n, GOLD, 4, true); this.bar(c); c.restore();
  }
  space(c, p) {
    const x = pileX(p), y = pileY(p); c.fillStyle = 'rgba(0,0,0,.16)'; c.strokeStyle = 'rgba(255,255,255,.3)'; c.lineWidth = 2; c.beginPath(); c.roundRect(x + 1, y + 1, CW - 2, CH - 2, 9); c.fill(); c.stroke();
    if (p >= HOME && p < TABLE) { c.fillStyle = 'rgba(255,255,255,.3)'; pip(c, p - HOME, x + CW / 2, y + CH / 2, 38); } else if (p >= TABLE) { c.fillStyle = 'rgba(255,255,255,.2)'; say(c, 'K', x + CW / 2, y + CH / 2 + 12, 36); }
    else if (p === STOCK && this.s.piles[WASTE].length) { c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 6; c.beginPath(); c.arc(x + CW / 2, y + CH / 2, 18, -0.6, 4.4); c.stroke(); c.fillStyle = 'rgba(255,255,255,.75)'; c.beginPath(); c.moveTo(x + CW / 2 + 4, y + CH / 2 - 20); c.lineTo(x + CW / 2 + 27, y + CH / 2 - 14); c.lineTo(x + CW / 2 + 13, y + CH / 2 + 3); c.fill(); }
  }
  /** Outlines the top `n` cards of a pile, or its space. */
  ring(c, p, n, color, wide = 4, drawn = false) {
    const list = this.s.piles[p], i = p >= TABLE ? Math.max(0, list.length - n) : Math.max(0, list.length - 1); let x = pileX(p), y = list.length ? this.cardY(p, i) : pileY(p), h = list.length ? this.cardY(p, list.length - 1) + CH - y : CH;
    if (drawn && list.length) { const a = this.seen[list[i]], b = this.seen[top(list)]; x = a.x; y = a.y; h = b.y + CH - y; } c.strokeStyle = '#0c2b2b'; c.lineWidth = wide + 3; c.beginPath(); c.roundRect(x - 1, y - 1, CW + 2, h + 2, 10); c.stroke(); c.strokeStyle = color; c.lineWidth = wide; c.stroke();
  }
  marks(c) {
    const h = this.hint; if (h) { c.globalAlpha = this.calm ? 1 : 0.55 + 0.45 * Math.sin(h.t * 9); this.ring(c, h.to === STOCK ? STOCK : h.from, h.n, GOLD, 5); if (h.to !== STOCK && h.to !== WASTE) this.ring(c, h.to, 1, '#7dffb0', 5); c.globalAlpha = 1; return; }
    if (this.drag?.moved) { const p = this.land(); if (p >= 0 && p !== this.drag.pile) this.ring(c, p, 1, '#7dffb0', 4); return; }
    if (this.keyed) return this.ring(c, this.focus.pile, this.hand ? 1 : this.focus.n, '#fff', 4);
    const o = this.hover && !this.drag && !this.auto && this.at(...this.hover); if (o && (o.pile === STOCK || o.i >= 0 && !(o.pile >= TABLE && o.i < this.s.down[o.pile - TABLE]))) { c.globalAlpha = 0.8; this.ring(c, o.pile, this.s.piles[o.pile].length - o.i, '#fff', 2); c.globalAlpha = 1; }
  }
  bar(c) {
    c.fillStyle = '#08282a'; c.fillRect(0, BAR, 640, 28); const s = Math.floor(this.time), text = this.note?.text || (this.dead ? 'Looks stuck. U undoes, R deals again' : `Score ${this.score}  Moves ${this.moves}  ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`); c.textAlign = 'left'; c.font = `bold 17px ${FONT}`; c.fillStyle = this.note || this.dead ? GOLD : '#fff'; c.fillText(text, 14, BAR + 20);
    for (const b of BUTTONS) { const on = this.hover && this.hover[1] >= BAR - 4 && this.hover[0] >= b.x - 4 && this.hover[0] <= b.x + b.w + 4; c.fillStyle = on ? '#2f9c86' : '#17605a'; c.beginPath(); c.roundRect(b.x, BAR + 3, b.w, 22, 6); c.fill(); c.fillStyle = '#fff'; say(c, b.text, b.x + b.w / 2, BAR + 19, 16); }
  }
  dance(c) {
    if (this.calm) { for (let q = 0; q < 4; q++) card(c, q * 13 + 12, pileX(HOME + q), TOP, 1, CH, 0); }
    else {
      for (const f of [...this.fliers].reverse()) if (f.wait > 0) card(c, f.k, f.x, f.y, 1, CH, 0);
      for (const f of this.fliers) { if (f.wait > 0 || f.x < -140 || f.x > 760) continue; f.trail.forEach(([x, y, turn], i) => { c.save(); c.globalAlpha = 0.05 + i * 0.05; c.translate(x + CW / 2, y + CH / 2); c.rotate(turn); c.fillStyle = INK[red(f.k)]; c.beginPath(); c.roundRect(-CW / 2, -CH / 2, CW, CH, 9); c.fill(); c.restore(); }); c.save(); c.translate(f.x + CW / 2, f.y + CH / 2); c.rotate(f.turn); card(c, f.k, -CW / 2, -CH / 2, 1, CH, 0); c.restore(); }
    }
    c.lineJoin = 'round'; c.lineWidth = 9; c.strokeStyle = '#08282a'; c.fillStyle = GOLD; say(c, 'ALL HOME!', 320, 268, 64, true); c.lineWidth = 7; c.fillStyle = '#fff'; say(c, `Quick finish +${this.bonus}`, 320, 306, 24, true);
  }
}

function say(c, text, x, y, size, edge = false) { c.font = `bold ${size}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; if (edge) c.strokeText(text, x, y); c.fillText(text, x, y); }
/** A suit's shape, centred, `s` high, in the colour already set. */
function pip(c, q, x, y, s) {
  const u = s / 2; c.beginPath();
  if (q === 3) { c.moveTo(x, y - u); c.quadraticCurveTo(x + u * 0.3, y - u * 0.35, x + u * 0.78, y); c.quadraticCurveTo(x + u * 0.3, y + u * 0.35, x, y + u); c.quadraticCurveTo(x - u * 0.3, y + u * 0.35, x - u * 0.78, y); c.quadraticCurveTo(x - u * 0.3, y - u * 0.35, x, y - u); }
  else if (q === 1) { c.moveTo(x, y + u); c.bezierCurveTo(x - u * 0.4, y + u * 0.4, x - u, y + u * 0.1, x - u, y - u * 0.4); c.bezierCurveTo(x - u, y - u * 1.1, x - u * 0.15, y - u * 1.1, x, y - u * 0.4); c.bezierCurveTo(x + u * 0.15, y - u * 1.1, x + u, y - u * 1.1, x + u, y - u * 0.4); c.bezierCurveTo(x + u, y + u * 0.1, x + u * 0.4, y + u * 0.4, x, y + u); }
  else {
    if (q === 0) { c.moveTo(x, y - u); c.bezierCurveTo(x + u * 0.35, y - u * 0.4, x + u, y - u * 0.15, x + u, y + u * 0.3); c.bezierCurveTo(x + u, y + u * 0.85, x + u * 0.25, y + u * 0.8, x, y + u * 0.35); c.bezierCurveTo(x - u * 0.25, y + u * 0.8, x - u, y + u * 0.85, x - u, y + u * 0.3); c.bezierCurveTo(x - u, y - u * 0.15, x - u * 0.35, y - u * 0.4, x, y - u); }
    else for (const [a, b] of [[0, -0.5], [-0.5, 0.18], [0.5, 0.18], [0, 0]]) { const r = u * (a || b ? 0.47 : 0.3); c.moveTo(x + a * u + r, y + b * u); c.arc(x + a * u, y + b * u, r, 0, 7); }
    c.moveTo(x, y); c.lineTo(x + u * 0.4, y + u); c.lineTo(x - u * 0.4, y + u);
  }
  c.fill();
}
/** One card. `face` 0 to 1 turns it over; `gap` is how much of it shows above the next, so the number always fits; `lift` is for a card in your hand. */
function card(c, k, x, y, face, gap, lift) {
  const up = face > 0.5, wide = Math.abs(face * 2 - 1); c.save(); if (wide < 1) { c.translate(x + CW / 2, 0); c.scale(Math.max(0.03, wide), 1); c.translate(-x - CW / 2, 0); }
  if (lift) { c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.roundRect(x + 5, y + 7, CW, CH, 9); c.fill(); }
  c.beginPath(); c.roundRect(x + 0.75, y + 0.75, CW - 1.5, CH - 1.5, 8); c.fillStyle = up ? '#fffdf6' : '#f3e6d0'; c.fill(); c.strokeStyle = '#20302f'; c.lineWidth = 1.5; c.stroke();
  if (!up) { c.fillStyle = '#c4532d'; c.beginPath(); c.roundRect(x + 5, y + 4, CW - 10, CH - 8, 6); c.fill(); c.strokeStyle = '#f0a47c'; c.lineWidth = 2; for (const r of [10, 20, 30]) { c.beginPath(); c.moveTo(x + CW / 2, y + CH / 2 - r * 1.35); c.lineTo(x + CW / 2 + r, y + CH / 2); c.lineTo(x + CW / 2, y + CH / 2 + r * 1.35); c.lineTo(x + CW / 2 - r, y + CH / 2); c.closePath(); c.stroke(); } return c.restore(); }
  const q = suit(k), r = rank(k), size = Math.min(32, gap + 4), line = y + Math.min(25, gap * 0.5 + size * 0.31 - (r === 11 && gap < 20 ? 1.5 : 0)); c.fillStyle = INK[q & 1]; c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.font = `bold ${size}px ${FONT}`; c.strokeStyle = c.fillStyle; c.lineWidth = size / 26; c.lineJoin = 'round';
  for (const [s, dx] of r === 9 ? [['1', 1], ['0', 1 + size * 0.5]] : [[RANKS[r], 4]]) { c.fillText(s, x + dx, line); c.strokeText(s, x + dx, line); } pip(c, q, x + CW - 16, y + Math.min(15.5, gap * 0.5 + 1), Math.min(22, gap - 4));
  if (r < 10) pip(c, q, x + CW / 2, y + 70, r ? 50 : 62);
  else { c.fillStyle = q & 1 ? '#fbe3dc' : '#dfe8ee'; c.beginPath(); c.roundRect(x + 12, y + 35, CW - 24, CH - 44, 6); c.fill(); c.strokeStyle = INK[q & 1]; c.lineWidth = 2; c.stroke(); c.fillStyle = INK[q & 1]; pip(c, q, x + CW / 2, y + 83, 32); c.fillStyle = '#e0a526'; hat(c, r, x + CW / 2, y + 62); }
  c.restore();
}
/** A cap and feather for the jack, a tiara for the queen, a crown for the king. */
function hat(c, r, x, y) {
  c.strokeStyle = '#5d3f06'; c.lineWidth = 1.5; c.lineJoin = 'round'; c.beginPath();
  if (r === 10) { c.moveTo(x - 17, y); c.quadraticCurveTo(x - 14, y - 15, x + 3, y - 14); c.quadraticCurveTo(x + 15, y - 12, x + 17, y); c.closePath(); c.fill(); c.stroke(); c.beginPath(); c.moveTo(x + 5, y - 4); c.quadraticCurveTo(x + 8, y - 20, x + 22, y - 21); c.quadraticCurveTo(x + 20, y - 8, x + 5, y - 4); c.fillStyle = '#fffdf6'; }
  else if (r === 11) { c.moveTo(x - 18, y - 7); c.quadraticCurveTo(x, y + 6, x + 18, y - 7); c.quadraticCurveTo(x + 9, y - 6, x + 7, y - 13); c.quadraticCurveTo(x + 2, y - 12, x, y - 21); c.quadraticCurveTo(x - 2, y - 12, x - 7, y - 13); c.quadraticCurveTo(x - 9, y - 6, x - 18, y - 7); }
  else { c.moveTo(x - 17, y); c.lineTo(x - 20, y - 17); c.lineTo(x - 9, y - 9); c.lineTo(x, y - 21); c.lineTo(x + 9, y - 9); c.lineTo(x + 20, y - 17); c.lineTo(x + 17, y); c.closePath(); }
  c.fill(); c.stroke();
}

export default { id: 'solitaire', name: 'Solitaire', blurb: 'Build each suit from ace to king.', mouse: true,
  keys: [['Mouse', 'drag cards'], ['Double-click', 'send home'], ['Arrows', 'choose'], ['Space', 'pick up, put down'], ['F', 'send home'], ['Q', 'turn a card'], ['U', 'undo'], ['H', 'hint']], create: o => new Solitaire(o) };
