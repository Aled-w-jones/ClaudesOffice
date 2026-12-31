// The photographs outside the windows. They come from Poly Haven, a free collection, and only the ones listed in web/views.js can be asked for.
// Each is fetched the first time you pick it, then kept on this computer.
import fsp from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { VIEWS } from '../web/views.js';

const MB = 1024 * 1024, AGENT = 'ClaudesOffice', HEAD = { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=604800' };
export const LIMITS = { photo: 64 * MB, small: 2 * MB, kept: 700 * MB, wait: 120_000 };
const from = (id, small) => (small ? `https://cdn.polyhaven.com/asset_img/primary/${id}.png?width=480&format=jpg` : `https://dl.polyhaven.org/file/ph-assets/HDRIs/extra/Tonemapped%20JPG/${id}.jpg`);

export class Scenery {
  constructor({ dir, fetch = globalThis.fetch, log = () => {} }) { Object.assign(this, { dir: path.join(dir, 'scenery'), fetch, log, coming: new Map() }); }

  /** Answers with a photograph. While one is still on its way from Poly Haven it is passed straight on, so the page can show how far it has got. */
  async send(res, id, small) {
    if (!VIEWS.has(id)) { res.writeHead(404).end('Not found'); return; }
    const full = path.join(this.dir, `${id}${small ? '-small' : ''}.jpg`); if (await this.kept(res, full)) return;
    const already = this.coming.get(full); if (already) { await already.catch(() => {}); if (!(await this.kept(res, full))) res.writeHead(502).end(); return; }
    const job = this.bring(res, id, small, full); this.coming.set(full, job);
    try { await job; } catch (err) { this.log(err); if (res.headersSent) res.destroy(); else res.writeHead(502).end(); } finally { this.coming.delete(full); }
  }

  async kept(res, full) {
    const f = await fsp.open(full).catch(() => null); if (!f) return false; const { size } = await f.stat(), now = new Date(); fsp.utimes(full, now, now).catch(() => {}); // the ones you look at most are kept longest
    res.writeHead(200, { ...HEAD, 'content-length': size }); const s = f.createReadStream(); s.on('error', () => res.destroy()); res.on('close', () => s.destroy()); s.pipe(res); return true;
  }

  async bring(res, id, small, full) {
    const most = small ? LIMITS.small : LIMITS.photo, r = await this.fetch(from(id, small), { redirect: 'error', credentials: 'omit', headers: { 'user-agent': AGENT, accept: 'image/jpeg' }, signal: AbortSignal.timeout(LIMITS.wait) });
    const size = Number(r.headers.get('content-length')) || 0; if (r.status !== 200 || size > most) { await r.body?.cancel?.(); throw new Error(`Poly Haven answered ${r.status} for ${id}`); }
    await fsp.mkdir(this.dir, { recursive: true, mode: 0o700 }); const piece = `${full}.${randomUUID()}`, out = await fsp.open(piece, 'wx', 0o600); let got = 0;
    try {
      for await (const d of r.body) {
        const b = Buffer.from(d); if (!got) { if (b[0] !== 0xff || b[1] !== 0xd8) throw new Error(`That isn't a photograph: ${id}`); res.writeHead(200, { ...HEAD, ...(size && { 'content-length': size }) }); }
        if ((got += b.length) > most) throw new Error(`Too big: ${id}`); await out.writeFile(b); if (!res.destroyed) res.write(b); // it is kept even if the page has gone
      }
      if (!got || (size && got !== size)) throw new Error(`Only part of ${id} came`);
      await out.close(); await fsp.rename(piece, full); res.end(); this.trim(full);
    } catch (err) { await out.close().catch(() => {}); await fsp.rm(piece, { force: true }); throw err; }
  }

  /** Forgets the ones you haven't looked at for longest once they take up too much room. */
  async trim(keep) {
    try {
      const all = []; for (const f of await fsp.readdir(this.dir)) { if (!f.endsWith('.jpg')) continue; const full = path.join(this.dir, f), s = await fsp.stat(full); all.push({ full, size: s.size, t: s.mtimeMs }); }
      let left = LIMITS.kept; for (const f of all.sort((a, b) => (b.full === keep) - (a.full === keep) || b.t - a.t)) if ((left -= f.size) < 0) await fsp.rm(f.full, { force: true });
    } catch (err) { this.log(err); }
  }
}
