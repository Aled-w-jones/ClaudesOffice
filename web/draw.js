// Everything drawn on a flat surface: desk papers, whiteboards, name tags and signs.
export const FONT = {
  hand: '"Patrick Hand", "Segoe Print", cursive',
  text: 'Atkinson, "Segoe UI", system-ui, sans-serif',
  mono: '"Atkinson Mono", Consolas, monospace',
};
export const INK = '#16282d', SOFT = '#5d6f74', LINE = '#c9d3d4', PAPER = '#fdfcf8';
export const RED = '#c93a28', GREEN = '#23804f', BLUE = '#1f63b5', AMBER = '#f2b632';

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
const clock = t => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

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
  if (p?.id === 'main') { c.beginPath(); c.fillStyle = AMBER; const k = r * 0.5, b = -r * 0.82; c.moveTo(-k, b); c.lineTo(-k * 1.1, b - r * 0.5); c.lineTo(-k * 0.5, b - r * 0.22); c.lineTo(0, b - r * 0.62); c.lineTo(k * 0.5, b - r * 0.22); c.lineTo(k * 1.1, b - r * 0.5); c.lineTo(k, b); c.fill(); }
  c.restore();
}

// ---------------------------------------------------------------- desk papers

const STATUS = {
  working: ['Working', GREEN, '#fff'], thinking: ['Thinking', '#dfe9ea', INK], 'needs-you': ['Needs you', RED, '#fff'], waiting: ['Waiting for the team', '#dfe9ea', INK],
  idle: ['Free', '#dfe9ea', INK], done: ['Finished', GREEN, '#fff'], failed: ['Stopped', RED, '#fff'],
};

function pill(c, x, y, status, size) {
  const [text, bg, fg] = STATUS[status] || STATUS.idle; set(c, size, FONT.text, fg, 700); const w = c.measureText(text).width + size * 1.3;
  c.fillStyle = bg; round(c, x - w, y - size * 1.18, w, size * 1.72, size); c.fill(); c.fillStyle = fg; c.fillText(text, x - w + size * 0.65, y);
  return w;
}

function step(c, st, x, y, w, size) {
  set(c, size, FONT.text, st.ok ? GREEN : RED, 700); c.fillText(st.ok ? '✓' : '✕', x, y);
  c.fillStyle = st.ok ? SOFT : RED; c.font = `${size}px ${FONT.text}`; c.fillText(fit(c, st.ok ? st.text : `${st.text}: ${st.err || 'it failed'}`, w - size * 1.4), x + size * 1.4, y);
}

/** The big sheet on a desk. `k` scales the type: Claude's own sheet is larger. */
export function drawPaper(c, W, H, p, floor) {
  const main = p.id === 'main', k = main ? 1.36 : 1.08, m = 54 * k, w = W - m * 2, need = p.status === 'needs-you', now = Date.now();
  c.fillStyle = need ? '#ffe9a6' : PAPER; c.fillRect(0, 0, W, H);
  c.fillStyle = main ? INK : colorOf(p); c.fillRect(0, 0, W, 18 * k);

  let y = 98 * k;
  const pw = pill(c, W - m, y - 6, p.status, 32 * k);
  set(c, 78 * k, FONT.hand); c.fillText(p.name, m, y); const nw = c.measureText(p.name).width;
  set(c, 32 * k, FONT.text, SOFT); c.fillText(fit(c, main ? p.model || '' : [p.role, p.model].filter(Boolean).join(', '), w - nw - pw - 60), m + nw + 24, y - 4);

  set(c, 38 * k, FONT.text, INK, 700); y += 14 * k;
  y = block(c, main ? p.job || 'No request yet. Type one in your Claude session.' : p.job, m, y, w, 2, 48 * k) + 26 * k;
  c.fillStyle = need ? '#dcb84a' : LINE; c.fillRect(m, y, w, 3); y += 12;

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

  if (over && !main) {
    set(c, 37 * k, FONT.text, INK); y = block(c, p.result || (p.status === 'done' ? 'Finished without a written report.' : 'Stopped early.'), m, y, w, Math.floor((foot - y - 60) / (47 * k)), 47 * k) + 14;
    set(c, 30 * k, FONT.text, SOFT); c.fillText(`${p.count} steps in ${ago(p.startedAt, p.endedAt || now)}`, m, foot);
    return;
  }
  set(c, 62 * k, FONT.hand, need ? '#7a2417' : BLUE); y = block(c, head, m, y, w, 2, 66 * k);
  const long = p.now && now - p.now.t > 20_000 && !need;
  if (long) { set(c, 28 * k, FONT.text, SOFT); y += 36 * k; c.fillText(`On this step for ${ago(p.now.t, now)}`, m, y); }
  if (detail) { set(c, 29 * k, FONT.mono, '#33484e'); y = block(c, detail, m, y + 8 * k, w, main ? 4 : 3, 39 * k); }
  if (quote) { set(c, 40 * k, FONT.hand, SOFT); y = block(c, need ? quote : `“${quote.replace(/\s+/g, ' ')}”`, m, y + 8 * k, w, main ? 3 : detail ? 1 : 2, 46 * k); }

  const row = 42 * k, rows = Math.min(p.steps.length, main ? 6 : 5, Math.floor((foot - y - 26 * k) / row));
  if (rows > 0) { let sy = foot - (rows - 1) * row; c.fillStyle = need ? '#dcb84a' : LINE; c.fillRect(m, sy - 44 * k, w, 3); for (const s of p.steps.slice(0, rows)) { step(c, s, m, sy, w, 30 * k); sy += row; } }
}

// ---------------------------------------------------------------- boards

function board(c, W, H, title, note = '') {
  c.fillStyle = '#fcfefe'; c.fillRect(0, 0, W, H);
  set(c, 78, FONT.hand); c.fillText(title, 48, 92); const w = c.measureText(title).width;
  if (note) { set(c, 34, FONT.text, SOFT); c.fillText(fit(c, note, W - w - 150), 48 + w + 32, 90); }
}

const COLS = [['todo', 'To do', SOFT], ['doing', 'Doing', BLUE], ['you', 'Needs you', RED], ['done', 'Done', GREEN]];

export function drawKanban(c, W, H, f) {
  const people = everyone(f); const total = Object.values(f.board).reduce((n, l) => n + l.length, 0);
  board(c, W, H, 'Kanban', total ? '' : 'Cards appear here as soon as you ask for something.');
  const pad = 40, cw = (W - pad * 2) / 4, top = 130, nw = (cw - 60) / 2, nh = 210, rows = Math.floor((H - top - 72) / (nh + 16));
  COLS.forEach(([key, name, color], i) => {
    const x = pad + i * cw, cards = f.board[key];
    if (i) { c.fillStyle = LINE; c.fillRect(x - 6, top - 6, 3, H - top - 24); }
    set(c, 50, FONT.hand, color); c.fillText(name, x + 16, top + 42); const tw = c.measureText(name).width;
    set(c, 34, FONT.text, SOFT); c.fillText(String(cards.length), x + 32 + tw, top + 40);
    const max = rows * 2, shown = cards.length > max ? cards.slice(0, max - 1) : cards;
    shown.forEach((card, n) => sticky(c, x + 14 + (n % 2) * (nw + 16), top + 66 + Math.floor(n / 2) * (nh + 16), nw, nh, card, people[card.who], key));
    if (cards.length > max) { const n = max - 1; set(c, 40, FONT.hand, SOFT); c.fillText(`and ${cards.length - n} more`, x + 30 + (n % 2) * (nw + 16), top + 180 + Math.floor(n / 2) * (nh + 16)); }
  });
}

function sticky(c, x, y, w, h, card, who, col) {
  const tilt = ((card.id.charCodeAt(card.id.length - 1) * 7) % 5 - 2) * 0.006;
  c.save(); c.translate(x + w / 2, y + h / 2); c.rotate(tilt); c.translate(-w / 2, -h / 2);
  c.shadowColor = 'rgba(20,40,45,.22)'; c.shadowBlur = 10; c.shadowOffsetY = 5;
  c.fillStyle = who && who.id !== 'main' ? tint(colorOf(who), 0.72) : '#fff1b5'; c.fillRect(0, 0, w, h); c.shadowColor = 'transparent';
  if (col === 'done') { c.fillStyle = 'rgba(255,255,255,.45)'; c.fillRect(0, 0, w, h); }
  set(c, 31, FONT.text, card.bad ? RED : INK, 700); const y2 = block(c, card.title, 16, 10, w - 32, 3, 35);
  const left = Math.floor((h - y2 - 50) / 29); if (card.note && left > 0) { set(c, 25, FONT.text, SOFT); block(c, card.note, 16, y2 + 3, w - 32, left, 29); }
  if (who) { drawFace(c, 34, h - 28, 18, who); set(c, 28, FONT.hand, INK); c.fillText(who.name, 62, h - 18); }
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
    c.fillStyle = need ? '#ffe9a6' : over ? '#f0f4f4' : '#fff'; round(c, x, y, w, h, 18); c.fill(); c.lineWidth = 4; c.strokeStyle = need ? '#d9a21b' : p.id === 'main' ? INK : colorOf(p); c.stroke();
    drawFace(c, x + 66 * k, y + (p.id === 'main' ? 78 : 66) * k, 42 * k, p);
    set(c, 54 * k, FONT.hand); c.fillText(fit(c, p.name, w - 150 * k), x + 126 * k, y + 62 * k);
    set(c, 28 * k, FONT.text, SOFT); c.fillText(fit(c, p.role, w - 150 * k), x + 126 * k, y + 100 * k);
    let yy = y + 128 * k; const iw = w - 44 * k, bottom = y + h - 22 * k;
    if (p.id !== 'main') { set(c, 28 * k, FONT.text, INK, 700); yy = block(c, p.job, x + 22 * k, yy, iw, dense ? 1 : 2, 34 * k) + 6; }
    set(c, 36 * k, FONT.hand, need ? RED : over ? GREEN : BLUE); yy = block(c, p.label, x + 22 * k, yy, iw, 1, 40 * k);
    set(c, 27 * k, FONT.text, SOFT); const more = need ? p.ask?.text : over ? p.result : p.now?.text || p.saying; if (more) block(c, more.replace(/\s+/g, ' '), x + 22 * k, yy + 2, iw, Math.max(0, Math.floor((bottom - yy - 4) / (33 * k))), 33 * k);
  });
  if (staff.length > cols * rows) { set(c, 34, FONT.text, SOFT); c.textAlign = 'right'; c.fillText(`and ${staff.length - cols * rows} more at work`, W - 48 - side, 90); }
  if (!earlier) return;
  const x = W - side + 6; set(c, 44, FONT.hand, SOFT); c.fillText('Finished earlier', x, top + 34);
  f.past.slice(0, 8).forEach((p, i) => { const y = top + 92 + i * 80; drawFace(c, x + 24, y, 22, p, 'done'); set(c, 30, FONT.text, INK, 700); c.fillText(fit(c, p.name, 460), x + 60, y - 2); set(c, 26, FONT.text, SOFT); c.fillText(fit(c, p.job, side - 130), x + 60, y + 30); });
}

export function drawMessages(c, W, H, f) {
  const people = { ...everyone(f), you: { id: 'you', name: 'You' } }; const list = f.messages.filter(m => m.text).slice().reverse();
  board(c, W, H, 'Messages', list.length ? '' : 'What Claude and its agents tell each other shows up here.');
  let y = 140;
  for (const m of list) {
    const from = people[m.from], to = people[m.to]; set(c, 31, FONT.text, INK); const lines = wrap(c, m.text.replace(/\s+/g, ' '), W - 180, 2); const h = 56 + lines.length * 39 + 20;
    if (y + h > H - 16) break;
    if (from && from.id !== 'you') drawFace(c, 82, y + 44, 30, from, m.kind === 'report' ? 'done' : 'working'); else { c.beginPath(); c.arc(82, y + 44, 30, 0, 7); c.fillStyle = '#dfe9ea'; c.fill(); set(c, 26, FONT.text, INK, 700); c.textAlign = 'center'; c.fillText('You', 82, y + 53); }
    set(c, 42, FONT.hand, m.kind === 'stopped' ? RED : INK); const t = `${from?.name || m.from} to ${to?.name || m.to}`; c.fillText(t, 132, y + 42); const tw = c.measureText(t).width;
    set(c, 26, FONT.text, SOFT); c.fillText(clock(m.t), 132 + tw + 20, y + 40);
    set(c, 31, FONT.text, INK); lines.forEach((l, i) => c.fillText(l, 132, y + 84 + i * 39));
    y += h; c.fillStyle = '#e6ecec'; c.fillRect(132, y - 8, W - 180, 2);
  }
}

// ---------------------------------------------------------------- C4

const KIND = { person: ['#fff4d2', '#a77406'], system: ['#d9e9fb', BLUE], external: ['#eceff0', '#66787d'], container: ['#e4effc', BLUE], database: ['#e3f4ea', GREEN], component: ['#efeafd', '#6a4fd0'] };

function arrange(nodes, links) {
  const ids = nodes.map(n => n.id), rank = Object.fromEntries(ids.map(i => [i, 0])), out = {}, seen = {};
  for (const l of links) if (rank[l.from] !== undefined && rank[l.to] !== undefined && l.from !== l.to) (out[l.from] ||= []).push(l.to);
  const keep = []; const visit = (u) => { seen[u] = 1; for (const v of out[u] || []) { if (seen[v] === 1) continue; keep.push([u, v]); if (!seen[v]) visit(v); } seen[u] = 2; }; // skips links that would loop back
  const into = new Set(links.map(l => l.to)); for (const i of [...ids.filter(i => !into.has(i)), ...ids]) if (!seen[i]) visit(i);
  for (let n = 0; n < ids.length; n++) for (const [u, v] of keep) rank[v] = Math.max(rank[v], rank[u] + 1);
  const cols = []; for (const n of nodes) (cols[rank[n.id]] ||= []).push(n);
  return cols.filter(Boolean);
}

export function drawC4(c, W, H, f, level) {
  const c4 = f.c4, L = c4.data[level] || { nodes: [] }, links = L.links || [], nodes = (L.nodes || []).slice(0, 12), people = everyone(f), problem = c4.problems?.[0];
  const title = { context: 'C4: context', containers: 'C4: containers', components: `C4: components${L.of ? ` of ${L.of}` : ''}` }[level];
  board(c, W, H, title, problem ? '' : c4.source === 'sketch' ? 'A rough sketch from your folders. Ask Claude to “draw the C4” for the real one.' : '');
  if (problem) { set(c, 32, FONT.text, RED); c.fillText(fit(c, `Couldn't read .office/c4.json: ${problem}`, W - 96), 48, 134); }
  if (!nodes.length) { set(c, 44, FONT.hand, SOFT); c.fillText('Nothing to show at this level yet.', 48, 220); return; }

  let cols = links.length ? arrange(nodes, links) : null;
  if (!cols) { const n = nodes.length <= 4 ? nodes.length : Math.ceil(nodes.length / 2); cols = Array.from({ length: n }, (_, i) => nodes.filter((_, j) => j % n === i)); }
  const tallest = Math.max(...cols.map(l => l.length)), top = 160, gapX = links.length ? Math.max(120, Math.min(230, (W - 96) / cols.length * 0.36)) : 50;
  const bw = Math.min(430, (W - 96 - gapX * (cols.length - 1)) / cols.length), bh = Math.min(190, (H - top - 40) / tallest - 34);
  const x0 = (W - (cols.length * bw + (cols.length - 1) * gapX)) / 2, box = {};
  // put each column in the order that keeps its lines short
  cols.forEach((col, i) => { if (i) col.sort((a, b) => mid(a) - mid(b)); const gap = Math.min(70, (H - top - 40 - col.length * bh) / col.length), h = col.length * bh + (col.length - 1) * gap; col.forEach((n, j) => { box[n.id] = { x: x0 + i * (bw + gapX), y: top + (H - top - 40 - h) / 2 + j * (bh + gap), i }; }); });
  function mid(n) { const from = links.filter(l => l.to === n.id && box[l.from]).map(l => box[l.from].y); return from.length ? from.reduce((a, b) => a + b, 0) / from.length : 1e4; }

  const labels = [], at = (p, u, v, q, t) => [0, 1].map(i => (1 - t) ** 3 * p[i] + 3 * (1 - t) ** 2 * t * u[i] + 3 * (1 - t) * t * t * v[i] + t ** 3 * q[i]);
  let detours = 0;
  for (const l of links) {
    const a = box[l.from], b = box[l.to]; if (!a || !b || a === b) continue;
    const active = c4.live[`${level}:${l.from}`] && c4.live[`${level}:${l.to}`];
    c.strokeStyle = c.fillStyle = active ? INK : '#8b9da2'; c.lineWidth = active ? 6 : 4;
    let p, q, u, v, room = gapX - 14; // start, end, the two bend points, and how wide a label may be
    if (a.i < b.i) { p = [a.x + bw, a.y + bh / 2]; q = [b.x - 6, b.y + bh / 2]; const d = (q[0] - p[0]) / 2; u = [p[0] + d, p[1]]; v = [q[0] - d, q[1]]; } else if (a.i > b.i) { p = [a.x, a.y + bh * 0.75]; q = [b.x + bw + 6, b.y + bh * 0.75]; const d = (p[0] - q[0]) / 2; u = [p[0] - d, p[1] + 30]; v = [q[0] + d, q[1] + 30]; } else { const down = a.y < b.y; p = [a.x + bw / 2, down ? a.y + bh : a.y]; q = [b.x + bw / 2, down ? b.y - 6 : b.y + bh + 6]; const d = (q[1] - p[1]) / 2; u = [p[0], p[1] + d]; v = [q[0], q[1] - d]; room = bw; }
    // a line that would cut through another box goes round it instead, under the first time and over the next
    const inWay = Object.values(box).filter(o => o !== a && o !== b), cuts = [1, 2, 3, 4, 5, 6, 7, 8, 9].some(t => { const [x, y] = at(p, u, v, q, t / 10); return inWay.some(o => x > o.x - 8 && x < o.x + bw + 8 && y > o.y - 8 && y < o.y + bh + 8); });
    if (cuts) {
      const under = detours++ % 2 === 0, between = inWay.filter(o => o.i >= Math.min(a.i, b.i) && o.i <= Math.max(a.i, b.i)), edge = under ? Math.max(...between.map(o => o.y + bh), a.y + bh, b.y + bh) + 54 : Math.min(...between.map(o => o.y), a.y, b.y) - 54;
      p = [a.x + bw / 2, under ? a.y + bh : a.y]; q = [b.x + bw / 2, under ? b.y + bh + 6 : b.y - 6]; const bend = (Math.min(H - 40, Math.max(150, edge)) * 8 - p[1] - q[1]) / 6; u = [p[0] + (q[0] - p[0]) * 0.12, bend]; v = [q[0] - (q[0] - p[0]) * 0.12, bend]; room = bw;
    }
    c.beginPath(); c.moveTo(...p); c.bezierCurveTo(...u, ...v, ...q); c.stroke();
    const from = at(p, u, v, q, 0.93), ang = Math.atan2(q[1] - from[1], q[0] - from[0]); c.beginPath(); c.moveTo(...q); for (const s of [-0.42, 0.42]) c.lineTo(q[0] - Math.cos(ang + s) * 26, q[1] - Math.sin(ang + s) * 26); c.fill();
    if (l.label) labels.push([l.label, ...at(p, u, v, q, 0.5), Math.max(100, room)]);
  }
  for (const n of nodes) {
    const b = box[n.id], who = (c4.live[`${level}:${n.id}`] || []).map(i => people[i]).filter(Boolean), [fill, line] = KIND[n.kind] || KIND.container;
    c.save(); if (who.length) { c.shadowColor = AMBER; c.shadowBlur = 46; }
    c.fillStyle = fill; round(c, b.x, b.y, bw, bh, n.kind === 'person' ? bh / 2.4 : 16); c.fill(); c.restore();
    c.lineWidth = who.length ? 8 : 4; c.strokeStyle = who.length ? '#d9940b' : line; if (n.kind === 'external') c.setLineDash([16, 10]); c.stroke(); c.setLineDash([]);
    if (n.kind === 'database') { c.lineWidth = 4; c.strokeStyle = line; c.beginPath(); c.moveTo(b.x + 6, b.y + 18); c.bezierCurveTo(b.x + bw * 0.3, b.y + 34, b.x + bw * 0.7, b.y + 34, b.x + bw - 6, b.y + 18); c.stroke(); }
    const cx = b.x + bw / 2, inner = bw - 36, k = Math.min(1, bh / 150), rows = [];
    rows.push([n.name, 46 * k, FONT.hand, INK]); if (n.tech && bh > 96) rows.push([`[${n.tech}]`, 26 * k, FONT.mono, line]);
    set(c, 27 * k, FONT.text); if (n.desc && bh > 80) for (const l of wrap(c, n.desc, inner, bh > 140 ? 2 : 1)) rows.push([l, 27 * k, FONT.text, SOFT]);
    let y = b.y + (bh - rows.reduce((s, r) => s + r[1] * 1.22, 0)) / 2 + (n.kind === 'database' ? 8 : 0);
    for (const [t, size, font, color] of rows) { set(c, size, font, color); c.textAlign = 'center'; y += size * 1.22; c.fillText(fit(c, t, inner), cx, y - size * 0.24); }
    who.slice(0, 4).forEach((p, i) => drawFace(c, b.x + bw - 26 - i * 48, b.y - 6, 27, p, 'working'));
  }
  for (const [text, x, y, max] of labels) {
    set(c, 27, FONT.text, INK); const lines = wrap(c, text, max, 2), w = Math.max(...lines.map(l => c.measureText(l).width)), h = lines.length * 32; c.fillStyle = 'rgba(252,254,254,.95)'; round(c, x - w / 2 - 7, y - h / 2 - 3, w + 14, h + 6, 8); c.fill();
    c.fillStyle = INK; c.textAlign = 'center'; lines.forEach((l, i) => c.fillText(l, x, y - h / 2 + 24 + i * 32));
  }
}

// ---------------------------------------------------------------- signs and tags

export function drawTag(c, W, H, p) {
  c.clearRect(0, 0, W, H); const need = p.status === 'needs-you';
  set(c, 58, FONT.hand); const a = Math.min(W - 40, c.measureText(p.name).width); set(c, 34, FONT.text); const label = fit(c, p.label, W - 50), b = c.measureText(label).width, w = Math.max(a, b) + 56, x = (W - w) / 2;
  c.fillStyle = need ? AMBER : 'rgba(22,40,45,.88)'; round(c, x, 6, w, H - 12, 26); c.fill();
  set(c, 58, FONT.hand, need ? INK : '#fff'); c.textAlign = 'center'; c.fillText(p.name, W / 2, 66); set(c, 34, FONT.text, need ? INK : '#cfdfe0'); c.textAlign = 'center'; c.fillText(label, W / 2, 114);
}

export function drawSign(c, W, H, f) {
  c.clearRect(0, 0, W, H); c.textAlign = 'center';
  const busy = f.agents.filter(a => !['done', 'failed', 'idle'].includes(a.status)).length;
  set(c, 170, FONT.hand, '#fdf6df'); c.textAlign = 'center'; c.fillText(fit(c, f.project, W - 40), W / 2, 190);
  set(c, 62, FONT.text, '#a9cbc9'); c.textAlign = 'center'; c.fillText(f.ended ? 'This session has closed' : busy ? `Claude and ${busy} agent${busy === 1 ? '' : 's'} at work` : f.main.status === 'idle' ? 'Waiting for your next request' : 'Claude is working alone', W / 2, 290);
}

export function drawDept(c, W, H, d, n) {
  c.fillStyle = tint(d.color, 0.28); c.fillRect(0, 0, W, H); set(c, 92, FONT.hand); c.fillText(d.name, 40, 102);
  if (n) { const t = `${n} here`; set(c, 50, FONT.text, INK, 700); c.textAlign = 'right'; c.fillText(t, W - 40, 96); }
}
