// Reads a Counter-Strike 1.6 map (GoldSrc BSP, version 30) and answers "how far can I go?" exactly as the game does. No DOM and no three.js: it also runs in a worker and in the tests.
// Maps come from strangers, so every number is checked before use, and a damaged file ends in a plain message.
// The game: 40 units to the metre, z up. Ours: metres, y up. A point [x, y, z] of theirs is [x, z, -y] / 40.
import { kindOf, placeholder, readTexture, readWad, textureHead } from './wad.js';

const UNITS = 40, EPSILON = 0.03125, DEEPEST = 3000, PATIENCE = 200000;
const LUMPS = ['entities', 'planes', 'textures', 'points', 'seen', 'nodes', 'texinfo', 'faces', 'light', 'clips', 'leaves', 'marks', 'edges', 'surfedges', 'models'];
const SIZES = { planes: 20, points: 12, nodes: 24, texinfo: 40, faces: 20, clips: 8, leaves: 28, edges: 4, surfedges: 4, models: 64 };
const EMPTY = -1, SOLID = -2, WHAT = { [-1]: 'empty', [-2]: 'solid', [-3]: 'water', [-4]: 'slime', [-5]: 'lava', [-6]: 'sky', [-15]: 'empty', [-16]: 'ladder' }; // -9 to -14 are flowing water

const damaged = what => new Error(`This map file is damaged: ${what}.`);
const f32 = Math.fround, rad = d => d * Math.PI / 180;

/** The map as plain data that can be posted from a worker (the shape is in the comments below). `name` is only passed through. Throws an Error in plain English. */
export function readMap(buffer, { wads = [], name = '' } = {}) {
  const lumps = open(buffer), solid = readSolid(lumps), entities = readEntities(lumps.entities, solid.models), world = entities.find(e => e.classname === 'worldspawn')?.raw ?? {};
  const { textures, scale, missing } = readTextures(lumps, wads), { models, light } = readModels(lumps, textures, scale);
  const map = {
    kind: 'cs16', name, title: world.message ?? '', sky: world.skyname ?? '',
    wads: [...new Set((world.wad ?? '').split(';').map(w => w.trim().split(/[\\/]/).pop().toLowerCase()).filter(Boolean))], // the WADs the map says it uses
    textures,  // [{ name, width, height, rgba, missing, clear }], top row first: draw them without flipping
    models,    // [{ faces: [{ texture, positions, uvs, lightUvs, indices, normal }], min, max }]. 0 is the world
    light,     // { width, height, rgba } or null: every lightmap in one picture, not to be flipped either
    entities, missing, solid
  };
  // Functions can't be posted, so these are left out when the map is. solids(map.solid) makes them again.
  for (const [key, value] of Object.entries(solids(solid))) Object.defineProperty(map, key, { value, writable: true, configurable: true });
  return map;
}

/** Cuts the file into its parts, and checks that each one is really there. */
function open(buffer) {
  const size = buffer?.byteLength ?? 0; if (size < 4) throw new Error('This map file is empty.');
  const v = new DataView(buffer), first = v.getUint32(0, true);
  if (first === 0x50534256) throw new Error('This map is for a newer game (Counter-Strike: Source or CS:GO). Only Counter-Strike 1.6 maps work here.');
  if (first === 0x50534249) throw new Error('This map is for Quake. Only Counter-Strike 1.6 maps work here.');
  if (first !== 30) throw new Error(first === 29 ? 'This map is for the first Quake or an early Half-Life. Only Counter-Strike 1.6 maps work here.' : 'This is not a Counter-Strike 1.6 map.');
  if (size < 124) throw damaged('it stops too early');
  const at = LUMPS.map((_, i) => [v.getUint32(4 + i * 8, true), v.getUint32(8 + i * 8, true)]);
  for (const [i, [from, length]] of at.entries()) if (from + length > size) throw damaged(LUMPS[i] === 'seen' ? 'part of it is missing' : `part of it is missing (${LUMPS[i]})`);
  // Blue Shift's maps have the first two parts the other way round.
  const brace = ([from, length]) => { for (let i = from; i < from + Math.min(length, 64); i++) { const c = v.getUint8(i); if (c > 32) return c === 123; } return false; };
  if (!brace(at[0]) && brace(at[1])) [at[0], at[1]] = [at[1], at[0]];
  const lumps = {};
  LUMPS.forEach((key, i) => {
    const [from, length] = at[i], each = SIZES[key] ?? 1; if (length % each) throw damaged(`its ${key} are the wrong size`);
    lumps[key] = { count: length / each, bytes: new Uint8Array(buffer, from, length), v: new DataView(buffer, from, length) };
  });
  for (const key of ['planes', 'points', 'nodes', 'texinfo', 'faces', 'leaves', 'edges', 'surfedges', 'models']) if (!lumps[key].count) throw damaged(`it has no ${key}`);
  if (lumps.models.count > 4096) throw damaged('it has too many models');
  return lumps;
}

const number = (v, at) => { const n = v.getFloat32(at, true); if (!(Math.abs(n) < 1e6)) throw damaged('it has a number that makes no sense'); return n; };

// ---- What is solid ----

/** Everything the collision needs, as numbers in typed arrays, still in the game's own units:
 *  planes (normal, distance), types (0 to 2: along x, y or z), nodes and clips (plane, front, back: below 0 is what's there), heads (for each model: node, standing clip, crouched clip), boxes (min, max). */
function readSolid({ planes, nodes, leaves, clips, models }) {
  const out = { models: models.count, planes: new Float32Array(planes.count * 4), types: new Uint8Array(planes.count), nodes: new Int32Array(nodes.count * 3), clips: new Int32Array(clips.count * 3), heads: new Int32Array(models.count * 3), boxes: new Float32Array(models.count * 6) };
  for (let i = 0; i < planes.count; i++) {
    for (let k = 0; k < 4; k++) out.planes[i * 4 + k] = number(planes.v, i * 20 + k * 4); const n = out.planes.subarray(i * 4, i * 4 + 3);
    if (Math.abs(Math.hypot(...n) - 1) > 0.05) throw damaged('it has a surface facing nowhere'); out.types[i] = n[0] === 1 ? 0 : n[1] === 1 ? 1 : n[2] === 1 ? 2 : 3;
  }
  const plane = p => { if (!(p >= 0 && p < planes.count)) throw damaged('it points to a plane that is not there'); return p; };
  for (let i = 0; i < nodes.count; i++) {
    out.nodes[i * 3] = plane(nodes.v.getInt32(i * 24, true));
    for (let s = 0; s < 2; s++) {
      const c = nodes.v.getInt16(i * 24 + 4 + s * 2, true); if (c >= nodes.count || ~c >= leaves.count) throw damaged('its tree points outside itself');
      out.nodes[i * 3 + 1 + s] = c >= 0 ? c : inside(leaves, ~c);
    }
  }
  for (let i = 0; i < clips.count; i++) {
    out.clips[i * 3] = plane(clips.v.getInt32(i * 8, true));
    // Some big maps have more clip nodes than the number was made for, so it is read without its sign, and only the very end counts as "what's there".
    for (let s = 0; s < 2; s++) { let c = clips.v.getUint16(i * 8 + 4 + s * 2, true); if (c >= clips.count || c > 65500) c -= 65536; if (c < -64) throw damaged('its collision tree points outside itself'); out.clips[i * 3 + 1 + s] = c; }
  }
  for (let m = 0; m < models.count; m++) {
    for (let k = 0; k < 6; k++) out.boxes[m * 6 + k] = number(models.v, m * 64 + k * 4);
    const h = [0, 1, 3].map(k => models.v.getInt32(m * 64 + 36 + k * 4, true));
    if (h[0] >= nodes.count || ~h[0] >= leaves.count) throw damaged('a model points outside its tree'); out.heads[m * 3] = h[0] >= 0 ? h[0] : inside(leaves, ~h[0]);
    for (const k of [1, 2]) { if (h[k] >= clips.count || h[k] < -64) { if (!m) throw new Error('This map has no collision of its own, so you would fall straight through it.'); h[k] = EMPTY; } out.heads[m * 3 + k] = h[k]; }
  }
  sound(out.nodes); sound(out.clips); return out;
}
const inside = (leaves, i) => { const c = leaves.v.getInt32(i * 28, true); if (c >= 0) throw damaged('part of it is made of nothing known'); return c; };

/** Makes sure that a tree never comes back to itself and isn't too deep to walk. Two branches may share a twig: some map tools save space that way. */
function sound(tree) {
  const count = tree.length / 3, deep = new Int32Array(count), stack = []; // 0 not seen, -1 being looked at, otherwise how deep it goes
  for (let i = 0; i < count; i++) {
    if (deep[i]) continue; stack.push(i);
    while (stack.length) {
      const n = stack[stack.length - 1]; if (deep[n] > 0) { stack.pop(); continue; }
      const a = tree[n * 3 + 1], b = tree[n * 3 + 2];
      if (deep[n] === 0) { deep[n] = -1; for (const c of [a, b]) if (c >= 0) { if (deep[c] < 0) throw damaged('its tree goes round in a circle'); if (!deep[c]) stack.push(c); } }
      else { stack.pop(); deep[n] = 1 + Math.max(a >= 0 ? deep[a] : 0, b >= 0 ? deep[b] : 0); if (deep[n] > DEEPEST) throw damaged('its tree is far too deep'); }
    }
  }
}

/** The collision itself, made from `map.solid` alone. Points are ours, in metres; feet are the middle of your soles; a model is wherever it was built.
 *  trace(model, a, b, crouched) -> { t, n, stuck }. contents(point, model = 0) -> 'empty', 'solid', 'water'... touches(model, feet, crouched) -> bool */
export function solids({ models, planes, types, nodes, clips, heads, boxes }) {
  // One trace at a time, so its working numbers live here and the recursion makes no rubbish.
  let tree = clips, top = 0, allSolid = true, startSolid = false, fraction = 1, hit = -1, flip = false, patience = 0;

  const away = (p, x, y, z) => { const t = types[p], o = p * 4; return (t === 0 ? x : t === 1 ? y : t === 2 ? z : planes[o] * x + planes[o + 1] * y + planes[o + 2] * z) - planes[o + 3]; };
  const point = (at, x, y, z) => { while (at >= 0) at = tree[at * 3 + (away(tree[at * 3], x, y, z) < 0 ? 2 : 1)]; return at; };

  /** The game's SV_RecursiveHullCheck, line for line. False once something was hit. */
  function check(at, f1, f2, x1, y1, z1, x2, y2, z2) {
    for (;;) {
      if (at < 0) { if (at === SOLID) startSolid = true; else allSolid = false; return true; }
      if (--patience < 0) { fraction = f1; return false; } // only a map made to annoy gets here
      const p = tree[at * 3], t1 = away(p, x1, y1, z1), t2 = away(p, x2, y2, z2);
      if (t1 >= 0 && t2 >= 0) { at = tree[at * 3 + 1]; continue; } if (t1 < 0 && t2 < 0) { at = tree[at * 3 + 2]; continue; }
      // The crossing point goes a hair on the near side.
      const side = t1 < 0 ? 1 : 0; let k = (side ? t1 + EPSILON : t1 - EPSILON) / (t1 - t2); k = k < 0 ? 0 : k > 1 ? 1 : k;
      let f = f1 + (f2 - f1) * k, x = x1 + (x2 - x1) * k, y = y1 + (y2 - y1) * k, z = z1 + (z2 - z1) * k;
      if (!check(tree[at * 3 + 1 + side], f1, f, x1, y1, z1, x, y, z)) return false;
      const far = tree[at * 3 + 2 - side]; if (point(far, x, y, z) !== SOLID) { at = far; f1 = f; x1 = x; y1 = y; z1 = z; continue; }
      if (allSolid) return false; // never got out of the solid part
      hit = p; flip = side === 1;
      while (point(top, x, y, z) === SOLID) { k -= 0.1; if (k < 0) break; f = f1 + (f2 - f1) * k; x = x1 + (x2 - x1) * k; y = y1 + (y2 - y1) * k; z = z1 + (z2 - z1) * k; }
      fraction = f; return false;
    }
  }

  const real = m => m >= 0 && m < models;
  return {
    trace(model, a, b, crouched = false) {
      const up = crouched ? 18 : 36, x1 = a[0] * UNITS, y1 = -a[2] * UNITS, z1 = a[1] * UNITS + up, x2 = b[0] * UNITS, y2 = -b[2] * UNITS, z2 = b[1] * UNITS + up, o = model * 6;
      if (!real(model)) return { t: 1, n: null, stuck: false };
      if (model && (Math.min(x1, x2) - 18 > boxes[o + 3] || Math.max(x1, x2) + 18 < boxes[o] || Math.min(y1, y2) - 18 > boxes[o + 4] || Math.max(y1, y2) + 18 < boxes[o + 1] || Math.min(z1, z2) - up - 2 > boxes[o + 5] || Math.max(z1, z2) + up + 2 < boxes[o + 2])) return { t: 1, n: null, stuck: false };
      tree = clips; top = heads[model * 3 + (crouched ? 2 : 1)]; allSolid = true; startSolid = false; fraction = 1; hit = -1; flip = false; patience = PATIENCE;
      check(top, 0, 1, x1, y1, z1, x2, y2, z2); if (allSolid || startSolid) return { t: 0, n: null, stuck: true };
      if (hit < 0) return { t: fraction, n: null, stuck: false }; const s = flip ? -1 : 1, p = hit * 4; return { t: fraction, n: [planes[p] * s, planes[p + 2] * s, -planes[p + 1] * s], stuck: false };
    },
    contents(p, model = 0) { if (!real(model)) return 'empty'; tree = nodes; const c = point(heads[model * 3], p[0] * UNITS, -p[2] * UNITS, p[1] * UNITS); return WHAT[c] ?? (c <= -9 && c >= -14 ? 'water' : 'empty'); },
    touches(model, feet, crouched = false) {
      const up = crouched ? 18 : 36, x = feet[0] * UNITS, y = -feet[2] * UNITS, z = feet[1] * UNITS + up, o = model * 6; if (!real(model)) return false;
      if (x - 19 > boxes[o + 3] || x + 19 < boxes[o] || y - 19 > boxes[o + 4] || y + 19 < boxes[o + 1] || z - up - 3 > boxes[o + 5] || z + up + 3 < boxes[o + 2]) return false;
      tree = clips; return point(heads[model * 3 + (crouched ? 2 : 1)], x, y, z) === SOLID;
    }
  };
}

// ---- Entities ----

/** The map's list of things. Real files have stray quotes, missing brackets and odd letters, so this takes what it can and never complains. */
function readEntities({ bytes }, models) {
  let end = bytes.indexOf(0); if (end < 0) end = bytes.length; let text; const part = bytes.subarray(0, end);
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(part); } catch { text = new TextDecoder('windows-1252').decode(part); }
  const list = [], token = /\/\/[^\n]*|"([^"]*)(?:"|$)|([{}])|[^\s"{}]+/g; let now = null, key = null, m;
  const done = () => { if (now && Object.keys(now).length) list.push(now); now = key = null; };
  while ((m = token.exec(text))) {
    if (m[2] === '{') { done(); now = Object.create(null); continue; } if (m[2] === '}') { done(); continue; } if (m[0].startsWith('//') || !now) continue;
    const word = m[1] ?? m[0]; if (key === null) { key = word.trim(); continue; } if (key && key !== '__proto__') now[key] = word; key = null;
  }
  done();
  return list.map(raw => {
    const e = { classname: (raw.classname ?? '').trim(), targetname: raw.targetname ?? '', raw: { ...raw } }, nums = s => (s ?? '').trim().split(/[\s,]+/).map(parseFloat);
    const o = nums(raw.origin); if (o.length >= 3 && o.slice(0, 3).every(n => Math.abs(n) < 1e6)) e.origin = [o[0] / UNITS, o[2] / UNITS, -o[1] / UNITS];
    const turn = raw.angles !== undefined ? nums(raw.angles)[1] : nums(raw.angle)[0]; if (Number.isFinite(turn) && !(raw.angles === undefined && turn < 0 && turn >= -2)) e.yaw = rad(turn - 90); // a lone -1 or -2 means up or down
    const n = /^\s*\*(\d+)/.exec(raw.model ?? ''); if (n && +n[1] > 0 && +n[1] < models) e.model = +n[1]; return e;
  });
}

// ---- What it looks like ----

/** Every texture, from the map itself or else from the WADs. `scale` is the size each had when the map was made. */
function readTextures({ textures: { bytes, v }, texinfo, faces }, wads) {
  if (bytes.length < 4) throw damaged('its textures are missing');
  const count = v.getUint32(0, true); if (count > 8192 || 4 + count * 4 > bytes.length) throw damaged('it says it has more textures than fit in it');
  const used = new Set(), textures = [], scale = [], missing = [], books = []; let total = 0;
  for (const w of wads) try { books.push(readWad(w.buffer)); } catch { /* a bad WAD only costs its textures, and those are listed */ }
  for (let i = 0; i < faces.count; i++) { const t = faces.v.getUint16(i * 20 + 10, true); if (t < texinfo.count) used.add(texinfo.v.getUint32(t * 40 + 32, true)); }
  for (let i = 0; i < count; i++) {
    const at = v.getInt32(4 + i * 4, true), head = at < 0 ? null : textureHead(bytes, at), name = head?.name || `texture ${i}`, clear = kindOf(name); let got = null;
    if (at > 0 && !head && at + 40 > bytes.length) throw damaged('a texture is outside it');
    if (head && clear !== 'hidden') got = readTexture(bytes, at) ?? books.find(b => b.has(name))?.get(name) ?? null;
    if (got) { total += got.width * got.height; if (total > 64e6) throw new Error('This map has far more textures than a real one, so it was not opened.'); }
    scale.push(got ?? head ?? { width: 64, height: 64 }); if (!got && clear !== 'hidden' && clear !== 'sky' && used.has(i) && !missing.includes(name)) missing.push(name);
    textures.push({ ...(got ?? placeholder(name)), name, missing: !got && clear !== 'hidden', clear });
  }
  return { textures, scale: scale.map(({ width, height }) => [width, height]), missing };
}

/** The surfaces of the world and of every moving part, with all their lightmaps packed into one picture. */
function readModels({ models, faces, planes, points, texinfo, edges, surfedges, light }, textures, scale) {
  const info = [], total = { faces: 0, corners: 0 }, lit = light.count > 0;
  for (let i = 0; i < texinfo.count; i++) info.push({ s: [0, 1, 2, 3].map(k => number(texinfo.v, i * 40 + k * 4)), t: [0, 1, 2, 3].map(k => number(texinfo.v, i * 40 + 16 + k * 4)), texture: texinfo.v.getUint32(i * 40 + 32, true), plain: texinfo.v.getUint32(i * 40 + 36, true) & 1 });
  const spans = [];
  for (let m = 0; m < models.count; m++) {
    const from = models.v.getInt32(m * 64 + 56, true), n = models.v.getInt32(m * 64 + 60, true); if (n < 0 || (n && (from < 0 || from + n > faces.count))) throw damaged('a model has surfaces that are not there');
    spans.push([from, n]); total.faces += n; if (total.faces > faces.count * 2) throw damaged('its models share too many surfaces');
    for (let f = from; f < from + n; f++) { total.corners += faces.v.getUint16(f * 20 + 8, true); if (total.corners > surfedges.count * 2) throw damaged('its surfaces have too many corners'); }
  }
  // Each kind of number for all the faces sits in one long array, and a face has its own window on it: quick to make, and to post.
  const positions = new Float32Array(total.corners * 3), uvs = new Float32Array(total.corners * 2), lightUvs = new Float32Array(total.corners * 2), fans = new Map(), blocks = new Map(), waiting = []; let at = 0;
  const fan = n => { let f = fans.get(n); if (!f) { f = new Uint16Array((n - 2) * 3); for (let i = 0; i < n - 2; i++) f.set([0, i + 1, i + 2], i * 3); fans.set(n, f); } return f; };
  const block = (ofs, w, h) => { const key = `${ofs} ${w} ${h}`; let b = blocks.get(key); if (!b) blocks.set(key, b = { ofs, w, h, x: 0, y: 0 }); return b; };
  const bright = block(-1, 1, 1), dark = block(-2, 1, 1);

  const out = spans.map(([from, count], m) => {
    const list = [];
    for (let f = from; f < from + count; f++) {
      const o = f * 20, p = faces.v.getUint16(o, true), back = faces.v.getUint16(o + 2, true), first = faces.v.getInt32(o + 4, true), n = faces.v.getUint16(o + 8, true), look = info[faces.v.getUint16(o + 10, true)];
      if (p >= planes.count || !look || look.texture >= textures.length || first < 0 || first + n > surfedges.count) throw damaged('a surface points to something that is not there'); if (n < 3) continue;
      const xyz = []; let s0 = Infinity, s1 = -Infinity, t0 = Infinity, t1 = -Infinity;
      for (let i = 0; i < n; i++) {
        const e = surfedges.v.getInt32((first + i) * 4, true), edge = Math.abs(e); if (edge >= edges.count) throw damaged('a surface has an edge that is not there');
        const c = edges.v.getUint16(edge * 4 + (e < 0 ? 2 : 0), true); if (c >= points.count) throw damaged('an edge has a corner that is not there'); xyz.push([0, 4, 8].map(k => number(points.v, c * 12 + k)));
      }
      const sign = back ? -1 : 1, normal = [0, 1, 2].map(k => number(planes.v, p * 20 + k * 4) * sign);
      // The game winds its surfaces clockwise. Ours go anticlockwise, seen from the front.
      let turn = 0; for (let i = 1; i < n - 1; i++) { const a = xyz[0], b = xyz[i], c = xyz[i + 1], u = b.map((q, k) => q - a[k]), w = c.map((q, k) => q - a[k]); turn += normal[0] * (u[1] * w[2] - u[2] * w[1]) + normal[1] * (u[2] * w[0] - u[0] * w[2]) + normal[2] * (u[0] * w[1] - u[1] * w[0]); }
      if (turn < 0) xyz.reverse();
      const st = xyz.map(c => [look.s, look.t].map(a => f32(f32(f32(f32(c[0] * a[0]) + f32(c[1] * a[1])) + f32(c[2] * a[2])) + a[3]))), [tw, th] = scale[look.texture];
      for (const [s, t] of st) { s0 = Math.min(s0, s); s1 = Math.max(s1, s); t0 = Math.min(t0, t); t1 = Math.max(t1, t); }
      // Lightmaps have a dot every 16 units of the texture, rounded outwards. The rounding to single numbers above is the map tools' own: without it a few lightmaps come out a dot too big.
      const ls = Math.floor(s0 / 16), lt = Math.floor(t0 / 16), w = Math.ceil(s1 / 16) - ls + 1, h = Math.ceil(t1 / 16) - lt + 1, ofs = faces.v.getInt32(o + 16, true), style = faces.v.getUint8(o + 12);
      const plain = look.plain || !lit || ['sky', 'water', 'hidden'].includes(textures[look.texture].clear), has = !plain && style !== 255 && ofs >= 0 && w > 0 && h > 0 && w <= 256 && h <= 256 && ofs + w * h * 3 <= light.count, b = has ? block(ofs, w, h) : plain ? bright : dark;
      for (let i = 0; i < n; i++) { positions.set([xyz[i][0] / UNITS, xyz[i][2] / UNITS, -xyz[i][1] / UNITS], (at + i) * 3); uvs[(at + i) * 2] = st[i][0] / tw; uvs[(at + i) * 2 + 1] = st[i][1] / th; }
      if (lit) waiting.push([b, at, has ? st.map(([s, t]) => [s / 16 - ls + 0.5, t / 16 - lt + 0.5]) : st.map(() => [0.5, 0.5])]);
      list.push({ texture: look.texture, positions: positions.subarray(at * 3, (at + n) * 3), uvs: uvs.subarray(at * 2, (at + n) * 2), lightUvs: lightUvs.subarray(at * 2, (at + n) * 2), indices: fan(n), normal: [normal[0], normal[2], -normal[1]] }); at += n;
    }
    const b = [0, 1, 2, 3, 4, 5].map(k => number(models.v, m * 64 + k * 4) / UNITS); return { faces: list, min: [b[0], b[2], -b[4]], max: [b[3], b[5], -b[1]] };
  });
  if (!lit) return { models: out, light: null };

  // Pack: tallest first, in rows, each with a rim of its own edge so that smoothing never picks up a neighbour.
  const order = [...blocks.values()].sort((a, b) => b.h - a.h || b.w - a.w), area = order.reduce((s, b) => s + (b.w + 2) * (b.h + 2), 0); if (area > 14e6) throw damaged('it has more light than a real map could');
  let width = 256; while (width < 4096 && width * width < area) width *= 2; let x = 0, y = 0, row = 0;
  for (const b of order) { if (x + b.w + 2 > width) { x = 0; y += row; row = 0; } b.x = x + 1; b.y = y + 1; x += b.w + 2; row = Math.max(row, b.h + 2); }
  let height = 4; while (height < y + row) height *= 2; if (height > 4096) height = y + row; const rgba = new Uint8Array(width * height * 4);
  for (const b of order) for (let j = -1; j <= b.h; j++) for (let i = -1; i <= b.w; i++) {
    const to = ((b.y + j) * width + b.x + i) * 4, fromAt = b.ofs + (Math.max(0, Math.min(b.h - 1, j)) * b.w + Math.max(0, Math.min(b.w - 1, i))) * 3;
    for (let c = 0; c < 3; c++) rgba[to + c] = b.ofs >= 0 ? light.bytes[fromAt + c] : b.ofs === -1 ? 255 : 0; rgba[to + 3] = 255;
  }
  for (const [b, first, st] of waiting) st.forEach(([s, t], i) => { lightUvs[(first + i) * 2] = (b.x + s) / width; lightUvs[(first + i) * 2 + 1] = (b.y + t) / height; });
  return { models: out, light: { width, height, rgba } };
}
