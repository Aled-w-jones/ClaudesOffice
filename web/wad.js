// Reads Half-Life's textures: the ones inside a map, and the WAD3 files that maps share. No DOM and no three.js, so the tests can use it too.
const MOST = 4096; // the widest or tallest a texture may be
const letters = (bytes, at, most) => { let s = ''; for (let i = 0; i < most && bytes[at + i]; i++) s += String.fromCharCode(bytes[at + i]); return s; };

/** What sort of surface a texture's name makes it. */
export function kindOf(name) {
  const n = name.toLowerCase();
  if (/^(clip(hull\d|bevel\w*|more|less)?|origin|null|aaatrigger|skip|hint|solidhint|bevel\w*|noclip|boundingbox|contentempty|splitface)$/.test(n)) return 'hidden';
  return n.startsWith('sky') ? 'sky' : /^([!*]|water)/.test(n) ? 'water' : n[0] === '{' ? 'cutout' : 'none';
}

/** The start of a texture: its name and size, and where its picture is. Null if it makes no sense. `end` is where its data must stop. */
export function textureHead(bytes, at, end = bytes.length) {
  if (!(at >= 0) || at + 40 > end || end > bytes.length) return null;
  const v = new DataView(bytes.buffer, bytes.byteOffset + at, 40), width = v.getUint32(16, true), height = v.getUint32(20, true);
  if (!width || !height || width > MOST || height > MOST) return null;
  return { name: letters(bytes, at, 16), width, height, first: v.getUint32(24, true), last: v.getUint32(36, true) };
}

/** A texture's biggest picture as { name, width, height, rgba }, top row first. Null if its picture isn't there, which is usual in a map: it means "look in the WADs". */
export function readTexture(bytes, at, end = bytes.length) {
  const head = textureHead(bytes, at, end); if (!head || !head.first) return null;
  const { name, width, height } = head, size = width * height, from = at + head.first; if (from + size > end) return null;
  // The palette comes after the smallest of the four pictures: two bytes for how many colours, then the colours.
  let pal = at + head.last + (width >> 3) * (height >> 3) + 2; if (!head.last || pal + 3 > end) pal = from + size + (size >> 2) + (size >> 4) + (size >> 6) + 2; if (pal + 3 > end) return null;
  const rgba = new Uint8Array(size * 4), colours = Math.min(256, Math.floor((end - pal) / 3)), cutout = kindOf(name) === 'cutout'; let r = 0, g = 0, b = 0, seen = 0;
  for (let i = 0; i < size; i++) {
    const c = bytes[from + i], p = pal + c * 3, o = i * 4; if (cutout && c === 255) continue; if (c < colours) { rgba[o] = bytes[p]; rgba[o + 1] = bytes[p + 1]; rgba[o + 2] = bytes[p + 2]; } rgba[o + 3] = 255;
    if (cutout) { r += rgba[o]; g += rgba[o + 1]; b += rgba[o + 2]; seen++; }
  }
  // See-through parts get the picture's own average colour, or its edges would have dark rims when smoothed.
  if (cutout && seen) for (let o = 0; o < rgba.length; o += 4) if (!rgba[o + 3]) { rgba[o] = r / seen; rgba[o + 1] = g / seen; rgba[o + 2] = b / seen; }
  return { name, width, height, rgba };
}

/** Opens a WAD: `has(name)` and `get(name)`, which reads one texture when it is asked for. Capitals don't matter in names. */
export function readWad(buffer) {
  const bytes = new Uint8Array(buffer), v = new DataView(buffer), found = new Map();
  if (bytes.length < 12 || !/^WAD[23]$/.test(letters(bytes, 0, 4))) throw new Error('This is not a texture file (WAD) from Half-Life.');
  const count = v.getUint32(4, true), dir = v.getUint32(8, true); if (count > 65536 || dir + count * 32 > bytes.length) throw new Error('This texture file (WAD) is damaged or incomplete.');
  for (let i = 0; i < count; i++) {
    const e = dir + i * 32, at = v.getUint32(e, true), size = v.getUint32(e + 4, true), name = letters(bytes, e + 16, 16).toLowerCase();
    if (bytes[e + 12] === 0x43 && !bytes[e + 13] && at + size <= bytes.length && !found.has(name)) found.set(name, [at, at + size]);
  }
  return { names: [...found.keys()], has: name => found.has(name.toLowerCase()), get(name) { const e = found.get(name.toLowerCase()); return e ? readTexture(bytes, ...e) : null; } };
}

/** Stands in for a texture nobody has: plain tiles, in a quiet colour that goes with the name, so that surfaces still look different. */
export function placeholder(name) {
  let h = 7; for (const c of name.toLowerCase()) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const base = [0, 8, 16].map(s => 105 + ((h >>> s) & 63)), rgba = new Uint8Array(64 * 64 * 4);
  for (let i = 0; i < 4096; i++) { const x = i & 63, y = i >> 6, k = !(x & 31) || !(y & 31) ? 0.7 : ((x >> 5) ^ (y >> 5)) & 1 ? 0.94 : 1.06; for (let c = 0; c < 3; c++) rgba[i * 4 + c] = base[c] * k; rgba[i * 4 + 3] = 255; }
  return { name, width: 64, height: 64, rgba };
}
