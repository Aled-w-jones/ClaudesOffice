// Where the boxes and lines go on a C4 board. Nothing here draws, so it can be tested without a browser.

const mean = list => list.reduce((a, b) => a + b, 0) / list.length, middle = o => o.y + o.h / 2;

/** Which column each box belongs in: one to the right of everything that points at it. Links that would loop back are left out of the sum. */
function columnOf(nodes, links) {
  const ids = nodes.map(n => n.id), rank = Object.fromEntries(ids.map(i => [i, 0])), out = {}, seen = {}, keep = [];
  for (const l of links) (out[l.from] ||= []).push(l.to);
  const visit = u => { seen[u] = 1; for (const v of out[u] || []) { if (seen[v] === 1) continue; keep.push([u, v]); if (!seen[v]) visit(v); } seen[u] = 2; };
  const into = new Set(links.map(l => l.to)); for (const i of [...ids.filter(i => !into.has(i)), ...ids]) if (!seen[i]) visit(i);
  for (let n = 0; n < ids.length; n++) for (const [u, v] of keep) rank[v] = Math.max(rank[v], rank[u] + 1);
  return rank;
}

/**
 * Puts boxes in columns. A line that skips a column gets a lane of its own to run along between the boxes there, so no line ever passes behind one.
 * Gives back the box size, the boxes by id, and for each link the hops it is drawn as and the lanes it runs along.
 */
export function layOut(nodes, links, { left, right, top, bottom }) {
  const W = right - left, H = bottom - top, box = {}, cols = [];
  links = links.filter(l => l.from !== l.to && nodes.some(n => n.id === l.from) && nodes.some(n => n.id === l.to));
  const rank = columnOf(nodes, links), across = nodes.length <= 4 ? nodes.length : Math.ceil(nodes.length / 2);
  nodes.forEach((n, k) => { const i = links.length ? rank[n.id] : k % across; (cols[i] ||= []).push(box[n.id] = { id: n.id, i, near: [] }); });
  const lines = links.map((link, order) => {
    const a = box[link.from], b = box[link.to], way = Math.sign(b.i - a.i), stops = [a];
    for (let i = a.i + way; way && i !== b.i; i += way) { const lane = { lane: true, i, near: [] }; cols[i].push(lane); stops.push(lane); }
    return { link, order, way, stops: [...stops, b] };
  });

  // ---- the order down each column that crosses the fewest lines
  const pairs = lines.flatMap(l => l.stops.slice(1).map((b, k) => (l.way > 0 ? [l.stops[k], b] : [b, l.stops[k]])));
  for (const [a, b] of pairs) { a.near.push(b); b.near.push(a); }
  const number = col => col.forEach((o, j) => { o.j = j; }), copy = () => cols.map(col => [...col]);
  const crossings = () => { let n = 0; pairs.forEach(([a, b], i) => { for (let k = 0; k < i; k++) { const [c, d] = pairs[k]; if (a.i === c.i && (a.j - c.j) * (b.j - d.j) < 0) n++; } }); return n; };
  cols.forEach(number); let best = { n: crossings(), cols: copy() };
  for (let pass = 0; pass < 16 && best.n; pass++) {
    const side = pass % 2 ? 1 : -1;
    for (const col of pass % 2 ? cols.slice(0, -1).reverse() : cols.slice(1)) {
      const pull = new Map(col.map(o => { const near = o.near.filter(p => p.i === o.i + side); return [o, near.length ? mean(near.map(p => (p.j + 0.5) / cols[p.i].length)) : (o.j + 0.5) / col.length]; }));
      col.sort((a, b) => pull.get(a) - pull.get(b)); number(col);
    }
    const n = crossings(); if (n < best.n) best = { n, cols: copy() };
  }

  // ---- sizes, then heights that keep the lines as level as they can be
  const n = cols.length, w = Math.min(430, (W - (links.length ? Math.max(120, Math.min(230, W / n * 0.36)) : 50) * (n - 1)) / n);
  const gapX = n > 1 ? Math.min(links.length ? 330 : 50, (W - w * n) / (n - 1)) : 0, x0 = left + (W - w * n - gapX * (n - 1)) / 2;
  const tall = (lane, gap) => Math.min(190, ...cols.map(col => { const b = col.filter(o => !o.lane).length; return b ? (H - (col.length - b) * lane - (col.length - 1) * gap) / b : 190; }));
  let lane = 48, gap = 34, h = tall(lane, gap); if (h < 110) { lane = 36; gap = 16; h = Math.max(50, tall(lane, gap)); }
  const place = (col, want) => { // each as near as possible to where it wants to be, in order, without touching
    const down = [], up = [], last = col.length - 1;
    col.forEach((o, j) => { down[j] = j ? Math.max(want[j], down[j - 1] + col[j - 1].h + gap) : want[j]; });
    for (let j = last; j >= 0; j--) up[j] = j < last ? Math.min(want[j], up[j + 1] - gap - col[j].h) : want[j];
    col.forEach((o, j) => { o.y = Math.max((down[j] + up[j]) / 2, j ? col[j - 1].y + col[j - 1].h + gap : top); });
    for (let j = last; j >= 0; j--) col[j].y = Math.min(col[j].y, (j < last ? col[j + 1].y - gap : bottom) - col[j].h);
  };
  best.cols.forEach((col, i) => { let y = 0; for (const o of col) { Object.assign(o, { x: x0 + i * (w + gapX), y, w, h: o.lane ? lane : h }); y += o.h + gap; } for (const o of col) o.y += top + (H - y + gap) / 2; });
  for (let pass = 0; pass < 10; pass++) for (const col of pass % 2 ? [...best.cols].reverse() : best.cols) place(col, col.map(o => (o.near.length ? mean(o.near.map(middle)) - o.h / 2 : o.y)));
  const all = best.cols.flat(), shift = (top + bottom - Math.min(...all.map(o => o.y)) - Math.max(...all.map(o => o.y + o.h))) / 2; for (const o of all) o.y += shift;

  // ---- lines leave and arrive spread along the side of a box, in the order of where they are going
  const sides = new Map(), dock = (o, side, other, order, put) => { if (o.lane) { put(middle(o)); return; } const key = `${o.id} ${side}`; if (!sides.has(key)) sides.set(key, { o, ends: [] }); sides.get(key).ends.push({ y: middle(other), order, put }); };
  for (const l of lines) l.hops = l.stops.slice(1).map((b, k) => {
    const a = l.stops[k], hop = { p: [a.x + (l.way > 0 ? w : 0), 0], q: [b.x + (l.way > 0 ? 0 : w), 0] };
    dock(a, l.way, b, l.order, y => { hop.p[1] = y; }); dock(b, -l.way, a, l.order, y => { hop.q[1] = y; }); return hop;
  });
  for (const { o, ends } of sides.values()) { ends.sort((a, b) => a.y - b.y || a.order - b.order); ends.forEach((e, k) => e.put(o.y + 20 + (o.h - 40) * (k + 1) / (ends.length + 1))); }
  return { w, h, gapX, box, crossings: best.n, lines: lines.map(l => ({ link: l.link, way: l.way, hops: l.hops, lanes: l.stops.slice(1, -1) })) };
}

/** A point part of the way along a hop, which is drawn as a gentle S. */
export const along = ({ p, q }, t) => { const m = (p[0] + q[0]) / 2, u = 1 - t; return [u ** 3 * p[0] + 3 * u * t * m + t ** 3 * q[0], (u ** 3 + 3 * u * u * t) * p[1] + (3 * u * t * t + t ** 3) * q[1]]; };
