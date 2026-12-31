// Everything drawn on a flat surface: desk papers, whiteboards, name tags and signs.
import { along, layOut } from './layout.js';
import { is } from './theme.js';

export const FONT = {
  hand: '"Patrick Hand", "Segoe Print", cursive',
  text: 'Atkinson, "Segoe UI", system-ui, sans-serif',
  mono: '"Atkinson Mono", Consolas, monospace',
};
export const INK = '#16282d', SOFT = '#5d6f74', LINE = '#c9d3d4', PAPER = '#fdfcf8';
export const RED = '#c93a28', GREEN = '#23804f', BLUE = '#1f63b5', AMBER = '#f2b632';

/** What the boards are written in: pens on white, chalk on dark purple slate, or light on a dark screen. */
const PENS = { back: '#fcfefe', ink: INK, soft: SOFT, line: LINE, red: RED, green: GREEN, blue: BLUE, card: '#fff', over: '#f0f4f4', need: '#ffe9a6', thin: '#e6ecec', you: '#dfe9ea', label: 'rgba(252,254,254,.95)', wire: '#8b9da2', lid: '#c3e5d0', note: '#fff1b5' };
const CHALK = { back: '#2d2042', ink: '#fbf9f4', soft: '#d5cde2', line: 'rgba(251,249,244,.5)', red: '#ffc9bd', green: '#fbf9f4', blue: '#fbf9f4', card: '#382950', over: '#271b39', need: '#6a4a1c', thin: 'rgba(251,249,244,.28)', you: '#574575', label: 'rgba(45,32,66,.95)', wire: '#b9aecb', lid: '#4a3a66', note: '#3b2b54' };
const GLOW = { back: '#0f1411', ink: '#e8f1e6', soft: '#9fb09d', line: 'rgba(110,165,100,.28)', red: '#ff8a7a', green: '#86c17b', blue: '#a9d6bc', card: '#18201b', over: '#121814', need: '#473a10', thin: 'rgba(232,241,230,.13)', you: '#2a372e', label: 'rgba(15,20,17,.95)', wire: '#5d7a5c', lid: '#22382a', note: '#1a231d' };
export const boardColours = () => (is('dungeon') ? CHALK : is('gaming') ? GLOW : PENS);
const on = boardColours, dark = () => is('dungeon') || is('gaming'); // boards that are dark, so nothing on them can be a pale tint

/** The same for what people hold and read up close: the papers on the desks, and the usage clock. In the gaming den they are screens. */
const SHEET = { paper: PAPER, ink: INK, soft: SOFT, line: LINE, red: RED, green: GREEN, blue: BLUE, mono: '#33484e', need: '#ffe9a6', needLine: '#dcb84a', needInk: '#7a2417', beg: '#8a5200', quiet: '#dfe9ea', onColour: '#fff', chip: '#e1ecec', chipInk: '#23605f', bar: INK, button: '#23605f', buttonEdge: '#0c2c2d', buttonInk: '#fff', tick: '#a9b9bc', track: '#e1e9e9', blank: '#9aabaf', warn: '#d9940b' };
const PARCHMENT = { ...SHEET, paper: '#f0e2bf' };
const SCREEN = { paper: '#101512', ink: '#e8f1e6', soft: '#9fb09d', line: '#2b3a2e', red: '#ff8a7a', green: '#86c17b', blue: '#a3cf99', mono: '#c3d3c1', need: '#3a300f', needLine: '#8a6f1c', needInk: '#ffd873', beg: '#ffd873', quiet: '#27322a', onColour: '#0a120a', chip: '#1c2820', chipInk: '#a3cf99', bar: '#58a34c', button: '#1f3d1d', buttonEdge: '#58a34c', buttonInk: '#e8f1e6', tick: '#4c5f4e', track: '#1f2a22', blank: '#6f826f', warn: '#f2b632' };
const sheetColours = () => (is('dungeon') ? PARCHMENT : is('gaming') ? SCREEN : SHEET);

/** Goes over a finished slate, so the writing looks rubbed on rather than printed. */
let grain = null;
export function chalkDust(c, W, H) {
  if (!grain) { grain = Object.assign(document.createElement('canvas'), { width: 512, height: 512 }); const g = grain.getContext('2d'); for (let i = 0; i < 9000; i++) { g.fillStyle = i % 9 ? `rgba(45,32,66,${0.25 + Math.random() * 0.45})` : 'rgba(255,255,255,.07)'; g.fillRect(Math.random() * 512, Math.random() * 512, 1 + Math.random() * 2.4, 1 + Math.random() * 1.6); } }
  c.fillStyle = c.createPattern(grain, 'repeat'); c.fillRect(0, 0, W, H);
}

export const DEPTS = {
  planning: { name: 'Planning', color: '#8b72ea' },
  research: { name: 'Research', color: '#3d92dc' },
  engineering: { name: 'Engineering', color: '#ea6540' },
  testing: { name: 'Testing', color: '#37a970' },
  design: { name: 'Design & docs', color: '#e57fae' },
  operations: { name: 'Operations', color: '#eaae26' },
};
export const MAIN_COLOR = '#f6f1e4';

/** Agents wear their department's colour, a little lighter or darker by desk so neighbours differ. */
export function colorOf(p) {
  if (!p || p.id === 'main') return MAIN_COLOR;
  const base = DEPTS[p.dept]?.color || '#8aa0a5'; const shift = [0, 0.16, -0.12, 0.28][(p.desk?.seat || 0) % 4];
  return '#' + [1, 3, 5].map(i => { const v = parseInt(base.slice(i, i + 2), 16); return Math.round(shift > 0 ? v + (255 - v) * shift : v * (1 + shift)).toString(16).padStart(2, '0'); }).join('');
}

export const fonts = () => Promise.all([`40px ${FONT.hand}`, `40px Atkinson`, `700 40px Atkinson`, `40px "Atkinson Mono"`].map(f => document.fonts.load(f, 'Aa'))).catch(() => {});

let logo = null;
export const setLogo = img => { logo = img; };

// ---------------------------------------------------------------- text

const set = (c, size, font = FONT.text, color = INK, weight = '') => { c.font = `${weight} ${size}px ${font}`.trim(); c.fillStyle = color; c.textBaseline = 'alphabetic'; c.textAlign = 'left'; };

function fit(c, s, w) {
  if (c.measureText(s).width <= w) return s;
  let lo = 0, hi = s.length;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (c.measureText(s.slice(0, mid).trimEnd() + '…').width <= w) lo = mid; else hi = mid - 1; }
  return s.slice(0, lo).trimEnd() + '…';
}

/** Breaks text into at most `max` lines, splitting long paths and commands where they don't fit. */
function wrap(c, text, w, max) {
  const lines = []; let line = '';
  outer: for (const para of String(text ?? '').split('\n')) {
    line = '';
    for (let word of para.split(/(?<=\s)/)) {
      while (word) {
        if (c.measureText((line + word).trimEnd()).width <= w) { line += word; break; }
        if (line) { lines.push(line.trimEnd()); line = ''; if (lines.length >= max) { lines[max - 1] += '…'; break outer; } continue; }
        let n = word.length; while (n > 1 && c.measureText(word.slice(0, n)).width > w) n--;
        lines.push(word.slice(0, n)); word = word.slice(n); if (lines.length >= max) { if (word) lines[max - 1] += '…'; break outer; }
      }
    }
    if (lines.length < max) { if (line.trim() || para === '') lines.push(line.trimEnd()); } else break;
  }
  const out = lines.slice(0, max);
  if (out.length) out[out.length - 1] = fit(c, out.at(-1), w);
  return out.filter((l, i) => l || (i && i < out.length - 1));
}

/** Draws wrapped text and returns the y just below it. */
function block(c, text, x, y, w, max, lh) { for (const l of wrap(c, text, w, max)) { y += lh; c.fillText(l, x, y); } return y; }

function round(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }

export const ago = (t, now = Date.now()) => { const s = Math.max(0, Math.round((now - t) / 1000)); return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.floor(s % 3600 / 60)} min`; };
export const clock = t => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export function drawFace(c, x, y, r, p, mood = p?.status) {
  c.save(); c.translate(x, y);
  c.beginPath(); c.arc(0, 0, r, 0, 7); c.fillStyle = colorOf(p); c.fill();
  c.lineWidth = Math.max(2, r * 0.05); c.strokeStyle = 'rgba(22,40,45,.35)'; c.stroke();
  if (p?.id === 'main' && logo) { c.clip(); const s = r * 1.3; c.drawImage(logo, -s / 2, -s / 2, s, s); c.restore(); return; }
  c.fillStyle = INK; c.strokeStyle = INK; c.lineWidth = r * 0.09; c.lineCap = 'round';
  for (const side of [-1, 1]) {
    c.beginPath();
    if (mood === 'done') { c.arc(side * r * 0.33, -r * 0.02, r * 0.14, Math.PI * 1.1, Math.PI * 1.9); c.stroke(); } else { c.ellipse(side * r * 0.33, -r * 0.08, r * 0.1, r * 0.15, 0, 0, 7); c.fill(); }
  }
  c.beginPath();
  if (mood === 'needs-you') { c.arc(0, r * 0.38, r * 0.12, 0, 7); c.fill(); } else if (mood === 'failed') { c.arc(0, r * 0.58, r * 0.22, Math.PI * 1.2, Math.PI * 1.8); c.stroke(); } else { c.arc(0, r * 0.2, r * 0.26, Math.PI * 0.2, Math.PI * 0.8); c.stroke(); }
  if (p?.id === 'main' && is('dungeon')) { // a white beard, and a crown of fire
    c.fillStyle = '#fff'; c.strokeStyle = 'rgba(22,40,45,.35)'; c.lineWidth = Math.max(1, r * 0.04); c.beginPath(); c.moveTo(-r * 0.62, r * 0.3); c.quadraticCurveTo(0, r * 0.72, r * 0.62, r * 0.3); c.quadraticCurveTo(r * 0.6, r * 0.95, 0, r * 1.3); c.quadraticCurveTo(-r * 0.6, r * 0.95, -r * 0.62, r * 0.3); c.fill(); c.stroke();
    for (const [color, k] of [['#ff5a14', 1], ['#ffc04a', 0.55]]) { c.fillStyle = color; for (const [x, h] of [[-0.42, 0.42], [0, 0.6], [0.42, 0.42]]) { c.beginPath(); c.moveTo(x * r - r * 0.24 * k, -r * 0.78); c.quadraticCurveTo(x * r - r * 0.2 * k, -r * (0.8 + h * 0.5 * k), x * r, -r * (0.8 + h * k)); c.quadraticCurveTo(x * r + r * 0.2 * k, -r * (0.8 + h * 0.5 * k), x * r + r * 0.24 * k, -r * 0.78); c.fill(); } }
  } else if (is('fab') && p?.id === 'main') { // his welding mask, flipped up
    c.fillStyle = '#2b3238'; c.beginPath(); c.moveTo(-r * 0.98, -r * 0.3); c.quadraticCurveTo(-r * 1.05, -r * 1.42, 0, -r * 1.5); c.quadraticCurveTo(r * 1.05, -r * 1.42, r * 0.98, -r * 0.3); c.quadraticCurveTo(0, -r * 0.92, -r * 0.98, -r * 0.3); c.fill(); c.fillStyle = '#3f8f64'; c.beginPath(); c.roundRect(-r * 0.42, -r * 1.27, r * 0.84, r * 0.3, r * 0.08); c.fill();
  } else if (is('fab') && p?.dept) { // goggles
    c.fillStyle = '#1a1c1e'; c.fillRect(-r * 0.97, -r * 0.16, r * 1.94, r * 0.14); for (const s of [-1, 1]) { c.beginPath(); c.arc(s * r * 0.36, -r * 0.09, r * 0.28, 0, 7); c.fillStyle = '#b98f3c'; c.fill(); c.beginPath(); c.arc(s * r * 0.36, -r * 0.09, r * 0.2, 0, 7); c.fillStyle = '#14432f'; c.fill(); }
  } else if (is('gaming') && (p?.id === 'main' || p?.dept)) { // a headset, and ears on Claude's
    if (p.id === 'main') for (const s of [-1, 1]) for (const [color, k] of [['#1a211c', 1], ['#58a34c', 0.52]]) { c.fillStyle = color; c.beginPath(); c.moveTo(s * r * (0.56 - 0.28 * k), -r * (0.94 + 0.05 * (1 - k))); c.lineTo(s * r * (0.62 + 0.06 * k), -r * (1.02 + 0.44 * k)); c.lineTo(s * r * (0.58 + 0.28 * k), -r * (0.76 + 0.2 * (1 - k))); c.fill(); }
    c.strokeStyle = '#1a211c'; c.lineCap = 'butt'; c.lineWidth = r * 0.17; c.beginPath(); c.arc(0, 0, r * 0.99, Math.PI * 1.03, Math.PI * 1.97); c.stroke(); for (const s of [-1, 1]) { c.fillStyle = '#1a211c'; round(c, s * r * 0.98 - r * 0.17, -r * 0.34, r * 0.34, r * 0.68, r * 0.15); c.fill(); c.fillStyle = '#58a34c'; round(c, s * r * 1.0 - r * 0.06, -r * 0.19, r * 0.12, r * 0.38, r * 0.06); c.fill(); }
  } else if (p?.id === 'main') { c.beginPath(); c.fillStyle = AMBER; const k = r * 0.5, b = -r * 0.82; c.moveTo(-k, b); c.lineTo(-k * 1.1, b - r * 0.5); c.lineTo(-k * 0.5, b - r * 0.22); c.lineTo(0, b - r * 0.62); c.lineTo(k * 0.5, b - r * 0.22); c.lineTo(k * 1.1, b - r * 0.5); c.lineTo(k, b); c.fill(); }
  c.restore();
}

// ---------------------------------------------------------------- desk papers

const statuses = v => ({
  working: ['Working', v.green, v.onColour], thinking: ['Thinking', v.quiet, v.ink], 'needs-you': ['Needs you', v.red, v.onColour], waiting: ['Waiting for the team', v.quiet, v.ink],
  idle: ['Free', v.quiet, v.ink], done: ['Finished', v.green, v.onColour], failed: ['Stopped', v.red, v.onColour], broke: ['Out of tokens', AMBER, INK],
});

function pill(c, x, y, status, size) {
  const all = statuses(sheetColours()), [text, bg, fg] = all[status] || all.idle; set(c, size, FONT.text, fg, 700); const w = c.measureText(text).width + size * 1.3;
  c.fillStyle = bg; round(c, x - w, y - size * 1.18, w, size * 1.72, size); c.fill(); c.fillStyle = fg; c.fillText(text, x - w + size * 0.65, y);
  return w;
}

/** A row of tags for what came with your request, such as the file you had open. As many as fit. Returns the y just below them. */
function chips(c, tags, x, y, w, size) {
  const v = sheetColours(), pad = size * 0.6, h = size * 1.6, base = y + size * 1.12, end = x + w;
  for (const [i, t] of tags.entries()) {
    const left = tags.length - i - 1; set(c, size, FONT.text, v.soft); const kw = c.measureText(t.kind).width + size * 0.4, room = end - x - pad * 2 - kw - (left ? size * 2.6 : 0);
    if (i && room < size * 5) { c.fillText(`+${left + 1}`, x, base); break; }
    c.font = `700 ${size}px ${FONT.text}`; const label = fit(c, t.label, room), bw = pad * 2 + kw + c.measureText(label).width;
    c.fillStyle = v.chip; round(c, x, y, bw, h, size * 0.45); c.fill();
    c.fillStyle = v.chipInk; c.fillText(label, x + pad + kw, base); set(c, size, FONT.text, v.soft); c.fillText(t.kind, x + pad, base); x += bw + size * 0.5;
  }
  return y + h;
}

function step(c, st, x, y, w, size) {
  const v = sheetColours(); set(c, size, FONT.text, st.ok ? v.green : v.red, 700); c.fillText(st.ok ? '✓' : '✕', x, y);
  c.fillStyle = st.ok ? v.soft : v.red; c.font = `${size}px ${FONT.text}`; c.fillText(fit(c, st.ok ? st.text : `${st.text}: ${st.err || 'it failed'}`, w - size * 1.4), x + size * 1.4, y);
}

/** The big sheet on a desk. `k` scales the type: Claude's own sheet is larger. Returns where its buttons are, so a click can find them. */
export function drawPaper(c, W, H, p, floor) {
  const v = sheetColours(), main = p.id === 'main', k = main ? 1.36 : 1.08, m = 54 * k, w = W - m * 2, need = p.status === 'needs-you', now = Date.now();
  c.fillStyle = need ? v.need : v.paper; c.fillRect(0, 0, W, H);
  c.fillStyle = main ? v.bar : colorOf(p); c.fillRect(0, 0, W, 18 * k);

  let y = 98 * k;
  let pw = pill(c, W - m, y - 6, p.limit ? 'broke' : p.status, 32 * k); const spots = [];
  if (main) {
    const size = 32 * k, label = `Agent messages${floor?.letters ? ` (${floor.letters})` : ''}`; set(c, size, FONT.text, v.buttonInk, 700);
    const bw = c.measureText(label).width + size * 1.3, bh = size * 1.72, bx = W - m - pw - 24 - bw, by = y - 6 - size * 1.18;
    c.fillStyle = v.buttonEdge; round(c, bx, by + 7, bw, bh, 14); c.fill(); c.fillStyle = v.button; round(c, bx, by, bw, bh, 14); c.fill(); c.fillStyle = v.buttonInk; c.fillText(label, bx + size * 0.65, y - 6);
    spots.push({ x: bx - 6, y: by - 6, w: bw + 12, h: bh + 19, open: { type: 'letters', to: 'all' } }); pw += bw + 24;
  }
  set(c, 78 * k, FONT.hand, v.ink); c.fillText(p.name, m, y); const nw = c.measureText(p.name).width;
  set(c, 32 * k, FONT.text, v.soft); c.fillText(fit(c, main ? p.model || '' : [p.role, p.model].filter(Boolean).join(', '), w - nw - pw - 60), m + nw + 24, y - 4);

  set(c, 38 * k, FONT.text, v.ink, 700); y += 14 * k;
  y = block(c, main ? p.job || 'No request yet. Type one in your Claude session.' : p.job, m, y, w, 2, 48 * k) + (main && p.tags?.length ? 16 : 26) * k;
  if (main && p.tags?.length) y = chips(c, p.tags, m, y, w, 28 * k) + 20 * k;
  c.fillStyle = need ? v.needLine : v.line; c.fillRect(m, y, w, 3); y += 12;

  // what is happening this second
  const over = p.status === 'done' || p.status === 'failed';
  const foot = H - 34 * k;
  let head, detail = '', quote = '';
  if (need) { head = p.ask?.text || 'Waiting for your answer'; detail = p.ask?.detail; quote = 'Answer in your Claude session.'; }
  else if (over) { head = ''; }
  else if (p.now) { head = p.now.text + (p.now.more > 0 ? ` (and ${p.now.more} more)` : ''); detail = p.now.detail; quote = p.saying; }
  else if (p.status === 'waiting') { head = `Waiting for ${p.team === 1 ? 'one agent' : `${p.team} agents`} to report back`; quote = p.saying; }
  else if (p.status === 'idle') { head = main ? 'Ready for your next request' : 'Taking a break'; quote = p.saying; }
  else if (p.status === 'failed') { head = p.ask?.text; detail = p.ask?.detail; }
  else { head = 'Thinking about the next step'; quote = p.saying; }

  if (p.limit) { // nobody reads an error message, so say it plainly and keep the small print small
    set(c, 60 * k, FONT.hand, v.beg); y = block(c, '“Please, sir, may I have some more… tokens?”', m, y + 6 * k, w, 2, 64 * k);
    set(c, 38 * k, FONT.text, v.ink, 700); y = block(c, p.limit.until ? `Your limit resets at ${p.limit.until}.` : 'Your usage limit has been reached.', m, y + 10 * k, w, 1, 50 * k);
    set(c, 27 * k, FONT.text, v.soft); block(c, (main ? p.ask?.detail : p.result) || '', m, y + 14 * k, w, Math.max(0, Math.floor((foot - y - 70 * k) / (36 * k))), 36 * k); c.fillText(`${p.count} steps in ${ago(p.startedAt, p.endedAt || now)} before the tokens ran out`, m, foot); return spots;
  }
  if (over && !main) {
    set(c, 37 * k, FONT.text, v.ink); y = block(c, p.result || (p.status === 'done' ? 'Finished without a written report.' : 'Stopped early.'), m, y, w, Math.floor((foot - y - 60) / (47 * k)), 47 * k) + 14;
    set(c, 30 * k, FONT.text, v.soft); c.fillText(`${p.count} steps in ${ago(p.startedAt, p.endedAt || now)}`, m, foot);
    return spots;
  }
  set(c, 62 * k, FONT.hand, need ? v.needInk : v.blue); y = block(c, head, m, y, w, 2, 66 * k);
  const long = p.now && now - p.now.t > 20_000 && !need;
  if (long) { set(c, 28 * k, FONT.text, v.soft); y += 36 * k; c.fillText(`On this step for ${ago(p.now.t, now)}`, m, y); }
  if (detail) { set(c, 29 * k, FONT.mono, v.mono); y = block(c, detail, m, y + 8 * k, w, main ? 4 : 3, 39 * k); }
  if (quote) { set(c, 40 * k, FONT.hand, v.soft); y = block(c, need ? quote : `“${quote.replace(/\s+/g, ' ')}”`, m, y + 8 * k, w, main ? 3 : detail ? 1 : 2, 46 * k); }

  const row = 42 * k, rows = Math.min(p.steps.length, main ? 6 : 5, Math.floor((foot - y - 26 * k) / row));
  if (rows > 0) { let sy = foot - (rows - 1) * row; c.fillStyle = need ? v.needLine : v.line; c.fillRect(m, sy - 44 * k, w, 3); for (const s of p.steps.slice(0, rows)) { step(c, s, m, sy, w, 30 * k); sy += row; } }
  return spots;
}

// ---------------------------------------------------------------- boards

function board(c, W, H, title, note = '') {
  c.fillStyle = on().back; c.fillRect(0, 0, W, H); if (is('dungeon')) for (const [x, y, w] of [[0.2, 0.3, 0.4], [0.7, 0.7, 0.5], [0.85, 0.2, 0.3]]) { const g = c.createRadialGradient(x * W, y * H, 0, x * W, y * H, w * W); g.addColorStop(0, 'rgba(255,255,255,.05)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, W, H); } // where it was last wiped
  set(c, 78, FONT.hand, on().ink); c.fillText(title, 48, 92); const w = c.measureText(title).width;
  if (note) { set(c, 34, FONT.text, on().soft); c.fillText(fit(c, note, W - w - 150), 48 + w + 32, 90); }
}

const COLS = [['todo', 'To do', 'soft'], ['doing', 'Doing', 'blue'], ['you', 'Needs you', 'red'], ['done', 'Done', 'green']];

/** The master board on the Consultant's wall: each idea, and the project it has become. Click it to use it. */
export function drawIdeas(c, W, H, b) {
  const ideas = (b?.ideas || []).filter(i => !i.tidy && i.state !== 'moved').reverse(), all = [...ideas.filter(i => !i.started), ...ideas.filter(i => i.started)], look = ideas.filter(i => ['check', 'unsorted'].includes(i.state)).length;
  board(c, W, H, 'Master board', all.length ? 'Ideas, and the projects they have become' : 'Nothing here yet. Click to add an idea, or ask the Consultant to put one up.');
  const pad = 40, across = 4, cw = (W - pad * 2) / across, top = 138, nh = 192, rows = Math.floor((H - top - 60) / (nh + 16)), most = across * rows, more = all.length > most;
  all.slice(0, more ? most - 1 : most).forEach((i, n) => {
    const x = pad + (n % across) * cw + 8, y = top + Math.floor(n / across) * (nh + 16), w = cw - 16, own = b.tasks.filter(t => t.idea === i.id).length, wants = ['check', 'unsorted'].includes(i.state);
    c.fillStyle = i.started && !dark() ? on().lid : on().note; c.fillRect(x, y, w, nh); if (dark()) { c.strokeStyle = on().line; c.lineWidth = 2; c.strokeRect(x, y, w, nh); } c.fillStyle = i.started ? on().green : wants ? on().red : AMBER; c.fillRect(x, y, 8, nh);
    set(c, 31, FONT.text, on().ink, 700); block(c, i.title, x + 24, y + 8, w - 40, 3, 36);
    set(c, 31, FONT.hand, i.started ? on().green : wants ? on().red : on().soft); c.fillText(fit(c, i.started ? `Project: ${i.started.name}` : wants ? 'Have a look at this one' : ['waiting', 'sorting'].includes(i.state) ? 'Claude is sorting it' : own ? `${own} ${own === 1 ? 'task' : 'tasks'}` : 'An idea', w - 40), x + 24, y + nh - 20);
  });
  if (more) { set(c, 40, FONT.hand, on().soft); c.fillText(`and ${all.length - most + 1} more`, pad + (across - 1) * cw + 32, top + (rows - 1) * (nh + 16) + 108); }
  if (look) { set(c, 32, FONT.hand, on().red); c.fillText(`${look} ${look === 1 ? 'idea is' : 'ideas are'} waiting for you to look at`, pad + 12, H - 24); }
}

export function drawKanban(c, W, H, f) {
  const people = everyone(f); const total = Object.values(f.board).reduce((n, l) => n + l.length, 0);
  board(c, W, H, 'Kanban', total ? '' : 'Cards appear here as soon as you ask for something.');
  const pad = 40, cw = (W - pad * 2) / 4, top = 130, nw = (cw - 60) / 2, nh = 210, rows = Math.floor((H - top - 72) / (nh + 16));
  COLS.forEach(([key, name, color], i) => {
    const x = pad + i * cw, cards = f.board[key];
    if (i) { c.fillStyle = on().line; c.fillRect(x - 6, top - 6, 3, H - top - 24); }
    set(c, 50, FONT.hand, on()[color]); c.fillText(name, x + 16, top + 42); const tw = c.measureText(name).width;
    set(c, 34, FONT.text, on().soft); c.fillText(String(cards.length), x + 32 + tw, top + 40);
    const max = rows * 2, shown = cards.length > max ? cards.slice(0, max - 1) : cards;
    shown.forEach((card, n) => sticky(c, x + 14 + (n % 2) * (nw + 16), top + 66 + Math.floor(n / 2) * (nh + 16), nw, nh, card, people[card.who], key));
    if (cards.length > max) { const n = max - 1; set(c, 40, FONT.hand, on().soft); c.fillText(`and ${cards.length - n} more`, x + 30 + (n % 2) * (nw + 16), top + 180 + Math.floor(n / 2) * (nh + 16)); }
  });
}

function sticky(c, x, y, w, h, card, who, col) {
  const tilt = ((card.id.charCodeAt(card.id.length - 1) * 7) % 5 - 2) * 0.006;
  c.save(); c.translate(x + w / 2, y + h / 2); c.rotate(tilt); c.translate(-w / 2, -h / 2);
  c.shadowColor = 'rgba(20,40,45,.22)'; c.shadowBlur = 10; c.shadowOffsetY = 5;
  const slate = dark(), edge = is('gaming') && who && who.id !== 'main' ? colorOf(who) : on().ink; c.fillStyle = slate ? on().note : who && who.id !== 'main' ? tint(colorOf(who), 0.72) : on().note; c.fillRect(0, 0, w, h); c.shadowColor = 'transparent';
  if (slate) { c.strokeStyle = is('gaming') && edge === on().ink ? on().line : edge; c.lineWidth = 3; c.globalAlpha = col === 'done' ? 0.45 : 0.9; c.strokeRect(2, 2, w - 4, h - 4); c.globalAlpha = 1; }
  if (col === 'done' && !slate) { c.fillStyle = 'rgba(255,255,255,.45)'; c.fillRect(0, 0, w, h); }
  set(c, 31, FONT.text, card.bad ? on().red : on().ink, 700); const y2 = block(c, card.title, 16, 10, w - 32, 3, 35);
  const left = Math.floor((h - y2 - 50) / 29); if (card.note && left > 0) { set(c, 25, FONT.text, on().soft); block(c, card.note, 16, y2 + 3, w - 32, left, 29); }
  if (who) { drawFace(c, 34, h - 28, 18, who); set(c, 28, FONT.hand, on().ink); c.fillText(who.name, 62, h - 18); }
  c.restore();
}

export const tint = (hex, k) => '#' + [1, 3, 5].map(i => { const v = parseInt(hex.slice(i, i + 2), 16); return Math.round(v + (255 - v) * k).toString(16).padStart(2, '0'); }).join('');
export const everyone = f => Object.fromEntries([f.main, ...f.past, ...f.agents].map(p => [p.id, p]));

export function drawTeam(c, W, H, f) {
  const staff = [f.main, ...f.agents], earlier = f.past.length;
  board(c, W, H, 'Who does what', staff.length === 1 ? (earlier ? '' : 'Claude is working alone. Say “swarm it” to bring in a team.') : '');
  const side = earlier ? 560 : 0, dense = staff.length > 8, cols = dense ? 6 : 4, rows = dense ? 3 : 2, gap = 24, top = 130;
  const w = (W - 96 - side - gap * (cols - 1)) / cols, h = (H - top - 40 - gap * (rows - 1)) / rows, k = dense ? 0.74 : 1;
  staff.slice(0, cols * rows).forEach((p, i) => {
    const x = 48 + (i % cols) * (w + gap), y = top + Math.floor(i / cols) * (h + gap), need = p.status === 'needs-you', over = p.status === 'done' || p.status === 'failed';
    c.fillStyle = need ? on().need : over ? on().over : on().card; round(c, x, y, w, h, 18); c.fill(); c.lineWidth = 4; c.strokeStyle = need ? '#d9a21b' : p.id === 'main' ? on().ink : colorOf(p); c.stroke();
    drawFace(c, x + 66 * k, y + (p.id === 'main' ? 78 : 66) * k, 42 * k, p);
    set(c, 54 * k, FONT.hand, on().ink); c.fillText(fit(c, p.name, w - 150 * k), x + 126 * k, y + 62 * k);
    set(c, 28 * k, FONT.text, on().soft); c.fillText(fit(c, p.role, w - 150 * k), x + 126 * k, y + 100 * k);
    let yy = y + 128 * k; const iw = w - 44 * k, bottom = y + h - 22 * k;
    if (p.id !== 'main') { set(c, 28 * k, FONT.text, on().ink, 700); yy = block(c, p.job, x + 22 * k, yy, iw, dense ? 1 : 2, 34 * k) + 6; }
    set(c, 36 * k, FONT.hand, need ? on().red : over ? on().green : on().blue); yy = block(c, p.label, x + 22 * k, yy, iw, 1, 40 * k);
    set(c, 27 * k, FONT.text, on().soft); const more = need ? p.ask?.text : over ? p.result : p.now?.text || p.saying; if (more) block(c, more.replace(/\s+/g, ' '), x + 22 * k, yy + 2, iw, Math.max(0, Math.floor((bottom - yy - 4) / (33 * k))), 33 * k);
  });
  if (staff.length > cols * rows) { set(c, 34, FONT.text, on().soft); c.textAlign = 'right'; c.fillText(`and ${staff.length - cols * rows} more at work`, W - 48 - side, 90); }
  if (!earlier) return;
  const x = W - side + 6; set(c, 44, FONT.hand, on().soft); c.fillText('Finished earlier', x, top + 34);
  f.past.slice(0, 8).forEach((p, i) => { const y = top + 92 + i * 80; drawFace(c, x + 24, y, 22, p, 'done'); set(c, 30, FONT.text, on().ink, 700); c.fillText(fit(c, p.name, 460), x + 60, y - 2); set(c, 26, FONT.text, on().soft); c.fillText(fit(c, p.job, side - 130), x + 60, y + 30); });
}

export function drawMessages(c, W, H, f) {
  const people = { ...everyone(f), you: { id: 'you', name: 'You' } }; const list = f.messages.filter(m => m.text).slice().reverse();
  board(c, W, H, 'Messages', list.length ? '' : 'What Claude and its agents tell each other shows up here.');
  let y = 140;
  for (const m of list) {
    const from = people[m.from], to = people[m.to]; set(c, 31, FONT.text, on().ink); const lines = wrap(c, m.text.replace(/\s+/g, ' '), W - 180, 2); const h = 56 + lines.length * 39 + 20;
    if (y + h > H - 16) break;
    if (from && from.id !== 'you') drawFace(c, 82, y + 44, 30, from, m.kind === 'report' ? 'done' : 'working'); else { c.beginPath(); c.arc(82, y + 44, 30, 0, 7); c.fillStyle = on().you; c.fill(); set(c, 26, FONT.text, on().ink, 700); c.textAlign = 'center'; c.fillText('You', 82, y + 53); }
    set(c, 42, FONT.hand, m.kind === 'stopped' ? on().red : on().ink); const t = `${from?.name || m.from} to ${to?.name || m.to}`; c.fillText(t, 132, y + 42); const tw = c.measureText(t).width;
    set(c, 26, FONT.text, on().soft); c.fillText(clock(m.t), 132 + tw + 20, y + 40);
    set(c, 31, FONT.text, on().ink); lines.forEach((l, i) => c.fillText(l, 132, y + 84 + i * 39));
    y += h; c.fillStyle = on().thin; c.fillRect(132, y - 8, W - 180, 2);
  }
}

/** Everyone with a heading on the screenshots board: whoever is here, plus anyone who left pictures behind. */
export const photographers = f => { const has = new Set((f.shots || []).map(x => x.who)); return [f.main, ...[...f.agents, ...f.past.filter(p => has.has(p.id))].sort((a, b) => a.startedAt - b.startedAt)].map(p => [p, (f.shots || []).filter(x => x.who === p.id)]); };

/** Draws the board and returns where each picture landed, so a click can find it. `thumb(shot)` gives a small canvas once it has loaded. */
export function drawShots(c, W, H, f, thumb) {
  let people = photographers(f); const any = people.some(([, list]) => list.length), spots = [];
  board(c, W, H, 'Screenshots', any ? 'Newest first. Click one to see it full size.' : 'Pictures that Claude and its agents take or open appear here.');
  let more = 0; if (people.length > 9) { const keep = new Set([...people].sort((a, b) => !!b[1].length - !!a[1].length).slice(0, 9)); more = people.length - 9; people = people.filter(p => keep.has(p)); }
  if (more) { set(c, 34, FONT.text, on().soft); c.textAlign = 'right'; c.fillText(`and ${more} more without pictures`, W - 48, 90); }
  const pad = 40, top = 130, parts = people.reduce((n, [, list]) => n + (list.length ? 2.4 : 1), 0); let x = pad;
  people.forEach(([p, list], i) => {
    const cw = (W - pad * 2) * (list.length ? 2.4 : 1) / parts, iw = cw - 32, y0 = top + 124;
    if (i) { c.fillStyle = on().line; c.fillRect(x - 2, top - 4, 3, H - top - 26); }
    const count = list.length ? `${list.length} picture${list.length === 1 ? '' : 's'}` : 'None yet';
    if (cw > 270) { drawFace(c, x + 50, top + 46, 32, p); set(c, 48, FONT.hand, on().ink); c.fillText(fit(c, p.name, iw - 92), x + 98, top + 44); set(c, 26, FONT.text, on().soft); c.fillText(count, x + 98, top + 80); } else { // narrow columns stack the heading, so the whole name still fits
      drawFace(c, x + cw / 2, top + 40, 32, p); set(c, 46, FONT.hand, on().ink); c.textAlign = 'center'; c.fillText(fit(c, p.name, cw - 12), x + cw / 2, top + 118); set(c, 25, FONT.text, on().soft); c.textAlign = 'center'; c.fillText(count, x + cw / 2, top + 152); }
    if (list.length) {
      const across = Math.max(1, Math.min(4, list.length, Math.round(iw / 400))), room = H - y0 - 34, down = Math.min(3, Math.ceil(list.length / across)), gap = 22, w = (iw - gap * (across - 1)) / across, h = Math.min((room - gap * (down - 1)) / down, w * 1.15 + 46);
      list.slice(0, across * down).forEach((s, n) => photo(c, x + 16 + (n % across) * (w + gap), y0 + Math.floor(n / across) * (h + gap), w, h, s, thumb(s), spots));
    }
    x += cw;
  });
  return spots;
}

function photo(c, x, y, w, h, s, img, spots) {
  const roomH = h - 44, k = img ? Math.min((w - 20) / img.width, (roomH - 20) / img.height) : 1, iw = img ? img.width * k : w - 20, ih = img ? img.height * k : roomH - 20, px = x + (w - iw) / 2, py = y + 10;
  c.save(); c.shadowColor = 'rgba(20,40,45,.28)'; c.shadowBlur = 14; c.shadowOffsetY = 5; c.fillStyle = '#fff'; c.fillRect(px - 9, py - 9, iw + 18, ih + 18); c.restore();
  if (img) c.drawImage(img, px, py, iw, ih); else { c.fillStyle = '#e6ecec'; c.fillRect(px, py, iw, ih); }
  c.lineWidth = 2; c.strokeStyle = '#c2cccd'; c.strokeRect(px - 9, py - 9, iw + 18, ih + 18); c.beginPath(); c.arc(x + w / 2, py - 7, 11, 0, 7); c.fillStyle = on().red; c.fill();
  set(c, 24, FONT.text, on().soft); const t = clock(s.t), tw = c.measureText(t).width; set(c, 25, FONT.text, on().ink); const name = fit(c, s.name, Math.max(60, w - tw - 16)), nw = c.measureText(name).width, tx = x + (w - nw - 12 - tw) / 2, ty = py + ih + 40;
  c.fillText(name, tx, ty); set(c, 24, FONT.text, on().soft); c.fillText(t, tx + nw + 12, ty);
  spots.push({ id: s.id, x: px - 9, y: py - 9, w: iw + 18, h: ih + 62 });
}

// ---------------------------------------------------------------- C4

const KIND = { person: ['#fff4d2', '#a77406'], system: ['#d9e9fb', BLUE], external: ['#eceff0', '#66787d'], container: ['#e4effc', BLUE], database: ['#e3f4ea', GREEN], component: ['#efeafd', '#6a4fd0'] };

/** The outline of a box. Databases are drawn as the usual can. */
const lid = h => Math.min(20, h * 0.13);
function outline(c, { x, y, w, h }, kind) {
  if (kind !== 'database') { round(c, x, y, w, h, kind === 'person' ? h / 2.4 : 16); return; }
  const r = lid(h); c.beginPath(); c.ellipse(x + w / 2, y + r, w / 2, r, 0, Math.PI, Math.PI * 2); c.ellipse(x + w / 2, y + h - r, w / 2, r, 0, 0, Math.PI); c.closePath();
}

export function drawC4(c, W, H, f, level) {
  const c4 = f.c4, L = c4.data[level] || { nodes: [] }, nodes = (L.nodes || []).slice(0, 12), people = everyone(f), problem = c4.problems?.[0];
  const title = { context: 'C4: context', containers: 'C4: containers', components: `C4: components${L.of ? ` of ${L.of}` : ''}` }[level];
  board(c, W, H, title, problem ? '' : c4.source === 'sketch' ? 'A rough sketch from your folders. Ask Claude to “draw the C4” for the real one.' : '');
  if (problem) { set(c, 32, FONT.text, on().red); c.fillText(fit(c, `Couldn't read .office/c4.json: ${problem}`, W - 96), 48, 134); }
  if (!nodes.length) { set(c, 44, FONT.hand, on().soft); c.fillText('Nothing to show at this level yet.', 48, 220); return; }
  const { box, lines, gapX, w: bw, h: bh } = layOut(nodes, L.links || [], { left: 48, right: W - 48, top: 160, bottom: H - 40 }), live = id => c4.live[`${level}:${id}`];

  for (const { link, way, hops, lanes } of lines) {
    const active = live(link.from) && live(link.to), end = hops.at(-1).q; c.strokeStyle = c.fillStyle = active ? on().ink : on().wire; c.lineWidth = active ? 6 : 4;
    c.beginPath(); hops.forEach(({ p, q }, i) => { const stop = i < hops.length - 1 ? q[0] : q[0] - way * 22, m = (p[0] + q[0]) / 2; if (i) c.lineTo(...p); else c.moveTo(...p); c.bezierCurveTo(m, p[1], m, q[1], stop, q[1]); }); c.stroke();
    const tip = end[0] - way * 5; c.beginPath(); c.moveTo(tip, end[1]); c.lineTo(tip - way * 25, end[1] - 11); c.lineTo(tip - way * 25, end[1] + 11); c.fill();
  }
  for (const n of nodes) {
    const b = box[n.id], who = (live(n.id) || []).map(i => people[i]).filter(Boolean), [fill, line] = is('dungeon') ? [on().card, on().ink] : is('gaming') ? [on().card, n.kind === 'external' ? on().soft : on().green] : KIND[n.kind] || KIND.container, can = n.kind === 'database';
    c.save(); if (who.length) { c.shadowColor = AMBER; c.shadowBlur = 46; } c.fillStyle = fill; outline(c, b, n.kind); c.fill(); c.restore();
    c.lineWidth = who.length ? 8 : 4; c.strokeStyle = who.length ? '#d9940b' : line; if (n.kind === 'external') c.setLineDash([16, 10]); outline(c, b, n.kind); c.stroke(); c.setLineDash([]);
    if (can) { c.fillStyle = on().lid; c.beginPath(); c.ellipse(b.x + bw / 2, b.y + lid(bh), bw / 2, lid(bh), 0, 0, Math.PI * 2); c.fill(); c.stroke(); }
    const cx = b.x + bw / 2, inner = bw - 36, k = Math.min(1, bh / (can ? 172 : 150)), rows = [];
    rows.push([n.name, 46 * k, FONT.hand, on().ink]); if (n.tech && bh > 96) rows.push([`[${n.tech}]`, 26 * k, FONT.mono, line]);
    set(c, 27 * k, FONT.text, on().ink); if (n.desc && bh > 80) for (const l of wrap(c, n.desc, inner, bh > 140 && !can ? 2 : 1)) rows.push([l, 27 * k, FONT.text, on().soft]);
    let y = b.y + (bh - rows.reduce((s, r) => s + r[1] * 1.22, 0)) / 2 + (can ? lid(bh) * 0.75 : 0);
    for (const [t, size, font, color] of rows) { set(c, size, font, color); c.textAlign = 'center'; y += size * 1.22; c.fillText(fit(c, t, inner), cx, y - size * 0.24); }
    who.slice(0, 4).forEach((p, i) => drawFace(c, b.x + bw - 26 - i * 48, b.y - 6, 27, p, 'working'));
  }
  // labels go in the line's lane if it has one, on a sloping line, or just above a level one, and never on top of each other
  const taken = [];
  for (const { link, hops, lanes } of lines) {
    if (!link.label) continue; set(c, 27, FONT.text, on().ink);
    const text = wrap(c, link.label, Math.max(100, lanes.length ? bw - 50 : gapX - 64), 2), w = Math.max(...text.map(l => c.measureText(l).width)) + 14, h = text.length * 32 + 6, hop = hops[0], rise = Math.abs(hop.q[1] - hop.p[1]), [mx, my] = along(hop, 0.5);
    const spots = lanes.length ? [[lanes[0].x + bw / 2, lanes[0].y + lanes[0].h / 2]] : rise < h + 14 ? [-1, 1].map(s => [mx - 8, my + s * (h / 2 + 7 + rise * 0.42)]) : [0.5, 0.57, 0.43, 0.63, 0.37].map(t => along(hop, t));
    const free = ([x, y]) => !taken.some(o => Math.abs(o.x - x) * 2 < o.w + w && Math.abs(o.y - y) * 2 < o.h + h), [x, y] = spots.find(free) || spots[0]; taken.push({ x, y, w, h });
    c.fillStyle = on().label; round(c, x - w / 2, y - h / 2, w, h, 8); c.fill(); c.fillStyle = on().ink; c.textAlign = 'center'; text.forEach((l, i) => c.fillText(l, x, y - h / 2 + 27 + i * 32));
  }
}

// ---------------------------------------------------------------- the speech bubble and the usage clock

/** What Claude would say if you looked at him now. */
export const words = p => (p.limit ? 'Please, sir, may I have some more… tokens?' : p.status === 'needs-you' ? `I need you in Claude Code. ${p.ask?.text || ''}` : p.status === 'failed' ? `I had to stop. ${p.ask?.detail || ''}` : p.saying || p.result || (p.status === 'idle' ? 'Hello! What shall we build?' : 'Let me think…')).replace(/\s+/g, ' ').trim();

/** Claude's speech bubble: your last message to him, if it is recent, and the latest thing he said. */
export function drawWords(c, W, H, p, talk) {
  const v = sheetColours(), den = is('gaming'), foot = H - 66, m = 58, w = W - m * 2, note = talk?.notes.at(-1), mine = note && (note.status !== 'heard' || Date.now() - note.t < 600_000);
  c.clearRect(0, 0, W, H); c.beginPath(); c.roundRect(10, 10, W - 20, foot - 10, 54); c.moveTo(118, foot - 6); c.lineTo(30, H - 8); c.lineTo(224, foot - 6); c.fillStyle = c.strokeStyle = den ? '#3b7a33' : v.ink; c.lineWidth = 14; c.lineJoin = 'round'; c.stroke(); c.fillStyle = den ? v.paper : '#fff'; c.fill(); c.fillRect(112, foot - 22, 118, 18);
  let y = 36;
  if (mine) {
    const heard = note.status === 'heard', state = heard ? 'heard' : 'on its way'; set(c, 32, FONT.text, heard ? v.green : v.beg, 700); const sw = c.measureText(state).width; c.textAlign = 'right'; c.fillText(state, W - m, y + 38);
    set(c, 34, FONT.text, v.soft); c.fillText(fit(c, `You: ${note.text.replace(/\s+/g, ' ')}`, w - sw - 26), m, y + 38); y += 62; c.fillStyle = v.line; c.fillRect(m, y - 6, w, 3);
  }
  set(c, 58, FONT.hand, p.status === 'needs-you' || p.limit ? v.beg : v.ink); block(c, words(p), m, y + 4, w, mine ? 3 : 4, 64);
  set(c, 30, FONT.text, v.soft); c.textAlign = 'right'; c.fillText('T to talk to me', W - m, foot - 26);
}

/** Looks like a clock, but the outer ring shows how much of your 5-hour limit has gone, and the small gauge in the middle how much of your weekly one. */
export function drawUsage(c, W, H, usage) {
  const v = sheetColours(), R = W / 2, G = R + 74; // G is how far down the weekly gauge sits
  const read = l => { const late = !!l?.resets && l.resets < Date.now(), known = !!l && !late, n = known ? Math.round(l.used) : 0; return { late, known, n, resets: l?.resets, color: n >= 90 ? v.red : n >= 70 ? v.warn : v.green, ink: !known ? v.blank : n >= 90 ? v.red : v.ink }; };
  const five = read(usage?.five_hour), week = read(usage?.seven_day);
  const at = (a, r) => [R + Math.sin(a) * r, R - Math.cos(a) * r], text = (s, size, y, font = FONT.text, ink = v.soft, weight = '') => { set(c, size, font, ink, weight); c.textAlign = 'center'; c.fillText(s, R, y); };
  const ring = (l, y, r, thick) => { c.lineWidth = thick; c.strokeStyle = v.track; c.beginPath(); c.arc(R, y, r, 0, Math.PI * 2); c.stroke(); if (!l.n) return; c.strokeStyle = l.color; c.lineCap = l.n < 100 ? 'round' : 'butt'; c.beginPath(); c.arc(R, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * l.n / 100); c.stroke(); c.lineCap = 'butt'; };
  c.fillStyle = v.paper; c.fillRect(0, 0, W, H);
  for (let i = 0; i < 60; i++) { const a = i * Math.PI / 30, big = i % 5 === 0; c.strokeStyle = big ? v.ink : v.tick; c.lineWidth = big ? 9 : 4; c.beginPath(); c.moveTo(...at(a, R - 16)); c.lineTo(...at(a, R - (big ? 42 : 30))); c.stroke(); }
  ring(five, R, R - 76, 46); ring(week, G, 114, 28);
  text(five.known ? `${five.n}%` : '?', 122, R - 108, FONT.hand, five.ink); text(`5 hours · ${five.resets ? `${five.late ? 'reset' : 'resets'} ${clock(five.resets)}` : five.known ? 'used' : 'no reading yet'}`, 28, R - 74);
  text(week.known ? `${week.n}%` : '?', 88, G + 20, FONT.hand, week.ink); text('this week', 30, G + 58);
}

// ---------------------------------------------------------------- signs and tags

export function drawTag(c, W, H, p) {
  c.clearRect(0, 0, W, H); const need = p.status === 'needs-you';
  set(c, 58, FONT.hand); const a = Math.min(W - 40, c.measureText(p.name).width); set(c, 34, FONT.text); const label = fit(c, p.label, W - 50), b = c.measureText(label).width, w = Math.max(a, b) + 56, x = (W - w) / 2;
  const den = is('gaming'); c.fillStyle = need ? AMBER : den ? 'rgba(12,17,14,.92)' : 'rgba(22,40,45,.88)'; round(c, x, 6, w, H - 12, 26); c.fill(); if (den && !need) { c.strokeStyle = 'rgba(110,165,100,.4)'; c.lineWidth = 3; c.stroke(); }
  set(c, 58, FONT.hand, need ? INK : '#fff'); c.textAlign = 'center'; c.fillText(p.name, W / 2, 66); set(c, 34, FONT.text, need ? INK : den ? '#a9d8a0' : '#cfdfe0'); c.textAlign = 'center'; c.fillText(label, W / 2, 114);
}

export function drawSign(c, W, H, f) {
  c.clearRect(0, 0, W, H); c.textAlign = 'center';
  const busy = f.agents.filter(a => !['done', 'failed', 'idle'].includes(a.status)).length;
  set(c, 170, FONT.hand, '#fdf6df'); c.textAlign = 'center'; c.fillText(fit(c, f.project, W - 40), W / 2, 190);
  set(c, 62, FONT.text, is('gaming') ? '#8fc285' : '#a9cbc9'); c.textAlign = 'center'; c.fillText(f.waiting ? 'Waiting for Claude' : f.ended ? 'This session has closed' : busy ? `Claude and ${busy} agent${busy === 1 ? '' : 's'} at work` : f.main.status === 'idle' ? 'Waiting for your next request' : 'Claude is working alone', W / 2, 290);
}

/** Weathered wood, the same each time for the same `seed`. */
function oldWood(c, W, H, seed) {
  let s = seed * 7717 + 3; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  c.fillStyle = `hsl(${28 + rnd() * 5} 42% ${25 + rnd() * 5}%)`; c.fillRect(0, 0, W, H); c.lineCap = 'round';
  for (let i = 0; i < 46; i++) { const y = rnd() * H, x = rnd() * W * 0.6 - W * 0.1, l = W * (0.3 + rnd() * 0.8); c.strokeStyle = rnd() > 0.35 ? `rgba(22,10,2,${0.12 + rnd() * 0.25})` : `rgba(255,205,140,${0.04 + rnd() * 0.08})`; c.lineWidth = 1 + rnd() * 3.5; c.beginPath(); c.moveTo(x, y); c.bezierCurveTo(x + l * 0.3, y + rnd() * 16 - 8, x + l * 0.6, y + rnd() * 16 - 8, x + l, y + rnd() * 8 - 4); c.stroke(); }
  for (const end of [0, 1]) for (let i = 0; i < 2; i++) { const y = H * (0.15 + rnd() * 0.7), l = 50 + rnd() * 110, x = end ? W : 0, way = end ? -1 : 1; c.fillStyle = 'rgba(14,6,1,.8)'; c.beginPath(); c.moveTo(x, y - 4); c.lineTo(x + way * l * 0.5, y + rnd() * 6 - 3); c.lineTo(x + way * l, y + rnd() * 10 - 5); c.lineTo(x + way * l * 0.5, y + 5); c.lineTo(x, y + 5); c.fill(); } // splits running in from the ends
  for (const x of [0.07, 0.93]) { c.fillStyle = '#15110f'; c.beginPath(); c.arc(W * x, 24, 8, 0, 7); c.fill(); c.fillStyle = 'rgba(255,255,255,.25)'; c.beginPath(); c.arc(W * x - 2, 21, 2.5, 0, 7); c.fill(); } // nails
}

/** Words for a plasma cutter: holes in the plate, scorched at the edges. Letters with a middle keep it on a bridge, as a stencil does, or it would drop out. */
function cutOut(c, text, x, y, size) {
  c.font = `700 ${size}px ${FONT.text}`; c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.lineJoin = 'round';
  for (const [color, wide] of [['rgba(60,66,120,.55)', 0.17], ['rgba(160,96,40,.75)', 0.07]]) { c.strokeStyle = color; c.lineWidth = size * wide; c.strokeText(text, x, y); }
  c.save(); c.globalCompositeOperation = 'destination-out'; c.fillStyle = '#000'; c.fillText(text, x, y); c.restore();
  [...text].forEach((ch, i) => { if (!/[abdegopqABDOPQR04689&]/.test(ch)) return; const left = c.measureText(text.slice(0, i)).width, w = c.measureText(ch).width; c.fillStyle = '#5b646b'; c.fillRect(x + left + w / 2 - size * 0.035, y - size * 0.79, size * 0.07, size * (/[gpqQ]/.test(ch) ? 1.02 : 0.83)); });
}
function plateSteel(c, W, H, r) {
  c.clearRect(0, 0, W, H); const g = c.createLinearGradient(0, 0, W * 0.3, H); g.addColorStop(0, '#68727a'); g.addColorStop(0.5, '#566068'); g.addColorStop(1, '#5f6971'); c.fillStyle = g; c.beginPath(); c.roundRect(3, 3, W - 6, H - 6, r); c.fill(); c.save(); c.clip();
  let s = 77; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 160; i++) { c.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,.05)' : 'rgba(10,16,20,.07)'; c.fillRect(rnd() * W - 60, rnd() * H, 60 + rnd() * 400, 1 + rnd() * 2); } c.restore();
  c.save(); c.globalCompositeOperation = 'destination-out'; for (const x of [r + 6, W - r - 6]) for (const y of H > 200 ? [r + 6, H - r - 6] : [r + 2]) { c.beginPath(); c.arc(x, y, H > 200 ? 13 : 8, 0, 7); c.fill(); } c.restore(); // bolt holes
}
/** The project's name, cut out of the big plate over the aisle. */
export function drawPlate(c, W, H, f) {
  plateSteel(c, W, H, 30); let size = 176; c.font = `700 ${size}px ${FONT.text}`; const wide = c.measureText(f.project).width; if (wide > W - 170) size = Math.max(70, size * (W - 170) / wide); c.font = `700 ${size}px ${FONT.text}`; const name = fit(c, f.project, W - 170); cutOut(c, name, (W - c.measureText(name).width) / 2, H / 2 + size * 0.36, size);
}

export function drawDept(c, W, H, d, n) {
  if (is('fab')) { plateSteel(c, W, H, 20); c.save(); c.globalCompositeOperation = 'source-atop'; c.fillStyle = d.color; c.fillRect(0, H - 15, W, 15); c.restore(); cutOut(c, d.name, 52, 104, 96); if (n) { const t = `${n} here`; c.font = `700 58px ${FONT.text}`; cutOut(c, t, W - 52 - c.measureText(t).width, 98, 58); } return; }
  if (is('gaming')) { // a dark panel, lit along the bottom
    c.fillStyle = '#121814'; c.fillRect(0, 0, W, H); c.fillStyle = d.color; c.fillRect(0, 0, 16, H); c.fillStyle = '#58a34c'; c.fillRect(16, H - 7, W - 16, 7); set(c, 92, FONT.hand, '#e8f1e6'); c.fillText(d.name, 52, 100);
    if (n) { set(c, 50, FONT.text, '#8fc285', 700); c.textAlign = 'right'; c.fillText(`${n} here`, W - 40, 94); } return;
  }
  const wood = is('dungeon'), ink = wood ? '#f7ebcd' : INK, side = wood ? 84 : 40; if (wood) oldWood(c, W, H, d.name.length + d.name.charCodeAt(0)); else { c.fillStyle = tint(d.color, 0.28); c.fillRect(0, 0, W, H); } set(c, wood ? 86 : 92, FONT.hand, ink);
  if (wood) { const w = c.measureText(d.name).width; c.strokeStyle = d.color; c.lineWidth = 8; c.beginPath(); c.moveTo(side, 121); c.bezierCurveTo(side + w * 0.3, 115, side + w * 0.6, 125, side + w + 14, 118); c.stroke(); } // a lick of the department's paint
  c.fillText(d.name, side, wood ? 98 : 102);
  if (n) { const t = `${n} here`; set(c, 50, FONT.text, ink, 700); c.textAlign = 'right'; c.fillText(t, W - side, wood ? 92 : 96); }
}
