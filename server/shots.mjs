// Screenshots: spots pictures in what an agent opened, made or was handed, and keeps a copy for the whiteboard.
// It copies them because agents reuse file names and tidy up after themselves.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { oneLine, shortPath } from './describe.mjs';

const EXT = 'png|jpe?g|webp|gif|avif', MAX_BYTES = 20 * 1024 * 1024, MAX_KEPT = 80, DAY = 86_400_000;
export const isImage = f => new RegExp(`\\.(${EXT})$`, 'i').test(f || '');
const QUOTED = new RegExp(`["'\`]([^"'\`\\n]+\\.(?:${EXT}))["'\`]`, 'gi');
const BARE = new RegExp(`(?:\\b[A-Za-z]:)?[^\\s"'\`<>|*?:(),;=\\[\\]{}]+\\.(?:${EXT})(?![\\w.])`, 'gi');
const NAMED_LIKE_ONE = /screen|shot|snap|capture|preview|render/i;
export const folderName = id => String(id).replace(/[^\w-]/g, '');

/** What the bytes really are, whatever the file is called. */
export function imageType(b) {
  if (!b || b.length < 12) return null;
  const s = (from, to) => b.toString('latin1', from, to);
  return s(1, 4) === 'PNG' ? 'png' : b[0] === 0xff && b[1] === 0xd8 ? 'jpg' : s(0, 4) === 'GIF8' ? 'gif' : s(0, 4) === 'RIFF' && s(8, 12) === 'WEBP' ? 'webp' : s(4, 12) === 'ftypavif' ? 'avif' : null;
}

/** Every piece of text and every embedded picture inside a tool's answer. */
function unpack(value, out = { text: [], data: [] }, depth = 0) {
  if (typeof value === 'string') { if (value.length < 200_000) out.text.push(value); } else if (value && typeof value === 'object' && depth < 6) {
    const data = value.type === 'image' && (value.source?.data || value.data || value.file?.base64);
    if (data) out.data.push(data); else for (const v of Object.values(value)) unpack(v, out, depth + 1);
  }
  return out;
}

/** @returns {{file?:string, data?:string, opened?:boolean}[]} pictures this step may have produced */
export function findImages(ev) {
  const input = ev.tool_input || {};
  if (ev.tool_name === 'Read') return isImage(input.file_path) ? [{ file: input.file_path, opened: true, data: ev.tool_response?.file?.base64 }] : [];
  const got = unpack(ev.tool_response), files = new Set();
  for (const text of [...unpack(input).text, ...got.text]) { for (const m of text.matchAll(QUOTED)) files.add(m[1]); for (const m of text.replace(QUOTED, ' ').matchAll(BARE)) files.add(m[0]); }
  return [...[...files].slice(0, 40).map(file => ({ file })), ...got.data.slice(0, 6).map(data => ({ data }))];
}

/** Where a path really points: relative to the agent's folder, in the home folder, or written the Git Bash way (/c/Code). */
export function locate(file, ...bases) {
  let f = file.replace(/^~(?=[\\/])/, () => os.homedir());
  if (process.platform === 'win32') f = f.replace(/^\/([a-z])\//i, '$1:/').replace(/^\/tmp\//, () => `${os.tmpdir()}/`);
  return path.isAbsolute(f) ? f : bases.filter(Boolean).map(b => path.resolve(b, f)).find(p => fs.existsSync(p)) || null;
}

export class Shots {
  constructor(dir) { this.dir = dir; }

  /** Looks at one finished step and keeps any new pictures. `since` is when the step began. */
  async take(s, who, ev, since, label) {
    const kept = []; let fromFile = false;
    for (const found of findImages(ev)) {
      if (found.data && !found.file && fromFile) break; // the same picture as a file is sharper than the copy in the answer
      const file = found.file && locate(found.file, ev.cwd, s.root); let buf = null;
      if (file) {
        if (/[\\/]image-cache[\\/]/.test(file) || s.requests.some(r => r.text.includes(found.file))) continue; // a picture you sent
        const st = await fs.promises.stat(file).catch(() => null);
        if (st) {
          const wanted = st.isFile() && st.size <= MAX_BYTES && (found.opened ? st.mtimeMs > Date.now() - DAY || NAMED_LIKE_ONE.test(file) : st.mtimeMs >= since - 2000);
          if (!wanted) continue; // an old logo or icon, not something made just now
          buf = await fs.promises.readFile(file).catch(() => null);
        }
      }
      if (!buf && found.data) buf = Buffer.from(found.data, 'base64');
      const type = imageType(buf); if (!type || buf.length > MAX_BYTES) continue;
      const id = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 16); if (file) fromFile = true;
      if (s.shots.some(x => x.id === id)) continue;
      const shot = { id, who, name: file ? path.basename(file) : label, from: file ? shortPath(file, s.root) : '', file: `${id}.${type}`, t: Date.now() };
      s.shots.push(shot); kept.push(shot);
      const dir = path.join(this.dir, folderName(s.id)); await fs.promises.mkdir(dir, { recursive: true }); await fs.promises.writeFile(path.join(dir, shot.file), buf);
      while (s.shots.length > MAX_KEPT) fs.promises.unlink(path.join(dir, s.shots.shift().file)).catch(() => {});
    }
    return kept;
  }

  /** Keeps pictures you attached to a message, before it is passed on. @returns {{id:string, name:string, path:string}[]|null} null if one of them isn't a picture Claude can open */
  attach(s, pictures) {
    const found = pictures.map(p => { const buf = Buffer.from(String(p?.data || ''), 'base64'); return { buf, type: imageType(buf), name: oneLine(p?.name, 60) || 'Screenshot' }; });
    if (found.some(p => !p.type || p.type === 'avif' || p.buf.length > MAX_BYTES)) return null;
    const dir = path.join(this.dir, folderName(s.id)); fs.mkdirSync(dir, { recursive: true });
    return found.map(({ buf, type, name }) => {
      const id = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 16), file = `${id}.${type}`; fs.writeFileSync(path.join(dir, file), buf);
      if (!s.shots.some(x => x.id === id)) s.shots.push({ id, who: 'you', name, from: '', file, t: Date.now() });
      return { id, name, path: path.join(dir, file) };
    });
  }

  drop(id) { fs.promises.rm(path.join(this.dir, folderName(id)), { recursive: true, force: true }).catch(() => {}); }

  /** Clears out pictures from sessions the office no longer remembers. */
  tidy(ids) { const keep = new Set([...ids].map(folderName)); try { for (const d of fs.readdirSync(this.dir)) if (!keep.has(d)) this.drop(d); } catch { /* none yet */ } }
}
