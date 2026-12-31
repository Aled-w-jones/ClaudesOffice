// Community maps from GameBanana: looking through them, installing one when you ask for it, and keeping the ones you have.
// Everything that arrives is treated as hostile. Nothing from an archive is ever run, and the unpacking tool never writes to the disk: it hands us
// the bytes of one file at a time, and we save them under names of our own.
import { execFile, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import dns from 'node:dns';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import https from 'node:https';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';

const fsp = fs.promises, MB = 1024 * 1024, MINUTE = 60_000, WINDOWS = process.platform === 'win32';
export const LIMITS = {
  download: 150 * MB, one: 128 * MB, all: 384 * MB, // an archive, one file out of it, and everything out of it
  entries: 5000, maps: 20, wads: 30, nested: 3, // names in an archive, and how many of them we take
  downloadTime: 20 * MINUTE, unpackTime: 5 * MINUTE, listTime: 30_000, fileTime: MINUTE,
  queue: 12, json: 6 * MB, picture: 3 * MB, pictures: 600, // installs waiting, one answer from the API, one picture, pictures kept
  listFresh: 10 * MINUTE, pictureFresh: 30 * 24 * 60 * MINUTE, beat: 5000,
};
const AGENT = 'ClaudesOffice/1.4', API = 'https://gamebanana.com/apiv11/Mod/', GAME = 4254, PER_PAGE = 24;
const KINDS = { bhop: 5507, surf: 5501 }, SORTS = { popular: 'Generic_MostDownloaded', new: 'Generic_Newest', name: 'Generic_Alphabetically' };
const ID = /^gb-([1-9]\d{0,9})$/, SAFE = /^[A-Za-z0-9_][A-Za-z0-9_.+-]{0,79}$/;

/** A problem you can be told about just as it is. */
export class Plain extends Error {}
/** One that ends the whole install, rather than leaving out a single file. */
class Enough extends Plain {}
const plainly = (err, or) => (err instanceof Plain ? err.message : or);

/** Text from outside as one line of plain text: no tags, no entities, and none of the characters that hide or reverse others. */
export function plain(text, most = 120) {
  const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  const s = String(text ?? '').slice(0, 20_000).replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>/gi, ' ').replace(/<\/?[a-z!][^<>]*>/gi, '')
    .replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(amp|lt|gt|quot|apos|nbsp));/gi, (all, d, x, n) => { if (n) return named[n.toLowerCase()]; const c = d ? +d : parseInt(x, 16); return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : ''; })
    .replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, ' ').replace(/[\p{Cf}\p{Cs}\p{Co}]/gu, '').trim();
  return s.length > most ? `${[...s].slice(0, most - 1).join('').trim()}…` : s;
}

// ---------------------------------------------------------------- the internet

const PRIVATE = new net.BlockList();
for (const [a, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]]) PRIVATE.addSubnet(a, n, 'ipv4');
/** Is this an address out on the internet, rather than on this computer or its own network? In IPv6 that is only 2000::/3, less the parts that wrap up an IPv4 address or are for examples. */
export function outside(address) {
  if (net.isIPv4(address)) return !PRIVATE.check(address, 'ipv4');
  if (!net.isIPv6(address)) return false;
  const a = address.toLowerCase(), v4 = /^(?:::ffff:|64:ff9b::)(\d+\.\d+\.\d+\.\d+)$/.exec(a); if (v4) return !PRIVATE.check(v4[1], 'ipv4');
  return /^[23][\da-f]{3}:/.test(a) && !/^(2002:|2001:(0{0,3}:|:|0?db8:))/.test(a);
}
/** Looks a name up and only gives addresses that are out on the internet. The connection is made to what this gives, so the name can't change its mind afterwards. */
export function lookup(host, options, done, find = dns.lookup) {
  if (typeof options === 'function') [options, done] = [{}, options];
  find(host, { ...options, all: true }, (err, found) => {
    if (err) { done(err); return; }
    if (!found.length || !found.every(f => outside(f.address))) { done(new Plain('GameBanana’s address points inside your own network, so the office left it alone.')); return; }
    if (options.all) done(null, found); else done(null, found[0].address, found[0].family);
  });
}
/** Only GameBanana's own servers, over https. */
export function trusted(url) {
  let u; try { u = new URL(url); } catch { return null; }
  return u.protocol === 'https:' && !u.port && !u.username && !u.password && /^(?:[a-z0-9-]+\.)*gamebanana\.com$/.test(u.hostname) ? u : null;
}

/** One request and no more: redirects are for the caller to judge. Sends no cookies and says nothing about you. */
export const request = (url, { signal, accept = '*/*' } = {}) => new Promise((resolve, reject) => {
  const req = https.get(url, { signal, lookup, headers: { 'user-agent': AGENT, accept } }, res => resolve({ status: res.statusCode, headers: res.headers, body: res }));
  req.setTimeout(30_000, () => req.destroy(new Plain('GameBanana stopped answering. Try again in a minute.'))).on('error', reject);
});

/** Runs `go` with a signal that ends when the time is up or when `parent` does, and fails with the reason why. */
async function within(ms, why, parent, go) {
  const c = new AbortController(), up = () => c.abort(parent.reason), late = setTimeout(() => c.abort(new Enough(why)), ms);
  if (parent?.aborted) up(); else parent?.addEventListener('abort', up, { once: true });
  try { c.signal.throwIfAborted(); return await go(c.signal); } catch (err) { throw c.signal.aborted ? c.signal.reason : err; } finally { clearTimeout(late); parent?.removeEventListener('abort', up); }
}

/** Everything the office asks GameBanana goes through here, two at a time. */
class Source {
  constructor(fetch) { this.fetch = fetch; this.free = 2; this.line = []; this.quiet = 0; }

  /** `first` goes ahead of the pictures. */
  async turn(go, first = true) {
    if (this.free > 0) this.free--; else await new Promise(r => { if (first) this.line.unshift(r); else this.line.push(r); });
    try { return await go(); } finally { const next = this.line.shift(); if (next) next(); else this.free++; }
  }

  /** Follows redirects, checking each one, and gives an answer that worked. */
  async open(url, options) {
    if (this.quiet > Date.now()) throw this.busy();
    for (let hop = 0; hop < 5; hop++) {
      const to = trusted(url); if (!to) throw new Plain('GameBanana sent the office to another site, so it stopped there.');
      let r; try { r = await this.fetch(to.href, options); } catch (err) { if (err instanceof Plain || options?.signal?.aborted) throw err; throw new Plain('GameBanana couldn’t be reached. Check your internet connection and try again.'); }
      if (r.status === 200) return r;
      r.body?.destroy?.();
      if ([301, 302, 303, 307, 308].includes(r.status) && r.headers.location) { try { url = new URL(r.headers.location, to).href; } catch { url = ''; } continue; }
      if (r.status === 429) { this.quiet = Date.now() + Math.min(600, Math.max(5, Number(r.headers['retry-after']) || 60)) * 1000; throw this.busy(); }
      if (r.status === 404 || r.status === 410) throw new Plain('That isn’t on GameBanana any more.');
      if (r.status === 401 || r.status === 403) throw new Plain('GameBanana turned the request down. Try again later.');
      throw new Plain(`GameBanana is having trouble just now (error ${r.status}). Try again later.`);
    }
    throw new Plain('GameBanana kept sending the office somewhere else, so it gave up.');
  }
  busy() { const s = Math.max(1, Math.ceil((this.quiet - Date.now()) / 1000)); return new Plain(`GameBanana is busy and asked us to wait. Try again in ${s > 90 ? `${Math.ceil(s / 60)} minutes` : `${s} seconds`}.`); }

  async bytes(url, most, { signal, accept, first } = {}) {
    return this.turn(() => within(40_000, 'GameBanana took too long to answer. Try again in a minute.', signal, async signal => {
      const r = await this.open(url, { signal, accept }), parts = []; let size = 0;
      for await (const d of r.body) { size += d.length; if (size > most) throw new Plain('GameBanana’s answer was too big.'); parts.push(d); }
      return Buffer.concat(parts);
    }), first);
  }
  async json(url, signal) {
    const text = (await this.bytes(url, LIMITS.json, { signal, accept: 'application/json' })).toString('utf8');
    try { const j = JSON.parse(text); if (j && typeof j === 'object' && !j._sErrorCode) return j; } catch { /* not what we asked for */ }
    throw new Plain('GameBanana sent something the office couldn’t read. Try again later.');
  }
}

/** The files worth having: checked by the site and found clean. A wrong ending on the name is all right, because we look at the contents ourselves. */
const good = f => f && f._sAvResult === 'clean' && ['ok', 'mime_mismatch'].includes(f._sAnalysisResult) && !f._bIsArchived && f._nFilesize > 0 && f._nFilesize <= LIMITS.download && /^[\da-f]{32}$/i.test(f._sMd5Checksum || '') && !!trusted(f._sDownloadUrl);
const filesOf = m => (Array.isArray(m?._aFiles) ? m._aFiles : Object.values(m?._aFiles || {}));
const hidden = r => (r._sInitialVisibility && r._sInitialVisibility !== 'show') || r._bHasContentRatings || r._bIsTrashed || r._bIsWithheld || r._bIsPrivate;
const pictureOf = r => {
  const p = r._aPreviewMedia?._aImages?.[0], name = p && [p._sFile530, p._sFile220, p._sFile, p._sFile100].find(f => typeof f === 'string' && /^[\w.-]+$/.test(f));
  return name ? trusted(`${p._sBaseUrl}/${name}`)?.href || '' : '';
};
const typeOf = b => (b[0] === 0xff && b[1] === 0xd8 ? 'image/jpeg' : b.toString('latin1', 0, 8) === '\x89PNG\r\n\x1a\n' ? 'image/png' : /^GIF8[79]a/.test(b.toString('latin1', 0, 6)) ? 'image/gif' : b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' ? 'image/webp' : null);

// ---------------------------------------------------------------- unpacking

/** The unpacking tool. It has to be libarchive's tar, which Windows and macOS come with, because it reads zip, rar and 7z alike. Gives its path, or null. */
export async function findTar() {
  const places = WINDOWS ? [path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe')] : ['/usr/bin/bsdtar', '/usr/local/bin/bsdtar', '/opt/homebrew/opt/libarchive/bin/bsdtar', '/usr/bin/tar'];
  for (const f of places) if (await new Promise(r => execFile(f, ['--version'], { timeout: 5000, windowsHide: true }, (err, out) => r(!err && /bsdtar/.test(out))))) return f;
  return null;
}
const NO_TAR = WINDOWS ? 'Windows’ own unpacking tool (tar.exe) is missing. It comes with Windows 10 and 11, so updating Windows should bring it back.' : 'This computer has nothing the office can unpack maps with. Install bsdtar (the package is often called libarchive-tools), then try again.';
const DAMAGED = 'The download is damaged or isn’t a kind of archive the office can open.';
const unpackTrouble = err => (/passphrase|encrypt|crypt/i.test(err) ? 'This archive has a password, so the office can’t open it.' : /unsupported|unavailable|unrecognized/i.test(err) ? 'The office can’t open this kind of archive.' : DAMAGED);
const tarEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(TAR_|TAPE$|LC_|LANG$)/i.test(k)).concat([['LC_ALL', 'C']]));

/** Runs the tool and hands its output to `take`. Gives { code, err }. */
async function runTar(tar, args, { signal, ms, take }) {
  return within(ms, 'Unpacking took too long, so the office stopped.', signal, async signal => {
    const child = spawn(tar, args, { windowsHide: true, shell: false, stdio: ['ignore', 'pipe', 'pipe'], env: tarEnv() }), stop = () => child.kill('SIGKILL'); let err = '';
    const ended = new Promise((resolve, reject) => child.on('error', () => reject(new Enough(NO_TAR))).on('close', resolve)); ended.catch(() => { /* seen below */ });
    child.stderr.setEncoding('latin1').on('data', d => { if (err.length < 4000) err += d; });
    signal.addEventListener('abort', stop, { once: true });
    try { await take(child.stdout, signal); const code = await ended; signal.throwIfAborted(); return { code: code ?? 1, err }; } catch (e) { stop(); await ended.catch(why => { throw why; }); throw e; } finally { signal.removeEventListener('abort', stop); }
  });
}

/** What is in an archive, just as the tool writes it: odd characters come as \ooo and the like, and accents in whatever alphabet it uses. */
async function list(tar, archive, signal) {
  const parts = []; let size = 0;
  const { code, err } = await runTar(tar, ['-tf', archive, '--passphrase', 'none'], { signal, ms: LIMITS.listTime, take: async out => { for await (const d of out) { size += d.length; if (size > 2 * MB) throw new Enough('There are far too many files in this archive.'); parts.push(d); } } });
  const names = Buffer.concat(parts).toString('latin1').split(/\r?\n/).filter(Boolean);
  if (names.length > LIMITS.entries) throw new Enough('There are far too many files in this archive.');
  if (code && !names.length) throw new Plain(unpackTrouble(err));
  return names;
}

/** How to ask the tool for one file by name. Anything that could mean something to it becomes a wildcard, so a name can never be taken for an option. */
export function pattern(name) {
  const p = name.replace(/^(?:[A-Za-z]:)?[./]+/, '*').replace(/\\(?:[0-7]{3}|.)|[^\x20-\x7e]+/g, '*').replace(/[^\w./ *-]/g, '?').replace(/^-/, '?').replace(/\*[*?]*/g, '*');
  return p.split('*').length > 4 ? p.slice(p.lastIndexOf('*')) : p; // a name full of wildcards would be slow to match
}
/** Would asking for names[i] really give that one? The tool gives the first match. */
export function clear(names, i) {
  const p = pattern(names[i]); if (!/\w/.test(p)) return false;
  const like = new RegExp(`^${p.replace(/[.+^$()[\]{}|\\/-]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}(?:/.*)?$`, 'is');
  return names.findIndex(n => like.test(n)) === i;
}

/** Saves one file out of an archive, and gives its size. `room` is the most it may be. */
async function takeOut(tar, archive, name, to, room, signal) {
  let size = 0; const most = Math.min(LIMITS.one, room);
  const { code, err } = await runTar(tar, ['-xOqf', archive, '--passphrase', 'none', '--', pattern(name)], {
    signal, ms: LIMITS.fileTime,
    take: (out, signal) => pipeline(out, async function* (from) { for await (const d of from) { size += d.length; if (size > most) throw new Enough('This map unpacks to something far too big, so the office stopped.'); yield d; } }, fs.createWriteStream(to, { flags: 'wx', mode: 0o600 }), { signal }),
  });
  if (code) { await fsp.rm(to, { force: true }); throw new Plain(unpackTrouble(err)); }
  return size;
}

/** A name of our own for a file, close to the one it came with. */
export function safeName(name) {
  const base = String(name).replace(/\\(?:[0-7]{3}|[abfnrtv0])/g, '\x01').split(/[\\/]/).at(-1), dot = base.lastIndexOf('.'), end = base.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5);
  let stem = base.slice(0, dot).replace(/[^A-Za-z0-9_.+-]+/g, '_').replace(/^[.+-]+|[.]+$/g, '').slice(0, 60) || 'map';
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(stem)) stem = `map_${stem}`; // names Windows keeps for itself
  return `${stem}.${end}`;
}

// ---------------------------------------------------------------- looking inside maps

async function part(file, at, size) { const b = Buffer.alloc(size), { bytesRead } = await file.read(b, 0, size, at); return b.subarray(0, bytesRead); }
const reading = async (full, go) => { const f = await fsp.open(full, 'r'); try { return await go(f, (await f.stat()).size); } finally { await f.close(); } };
const text16 = (b, at) => b.toString('latin1', at, at + 16).split('\0')[0].toLowerCase();

/** What kind of file this is, from its first bytes. */
const kindOf = full => reading(full, async f => {
  const b = await part(f, 0, 16), s = b.toString('latin1'); if (b.length < 8) return 'nothing';
  if (s.startsWith('PK\x03\x04')) return 'zip'; if (s.startsWith('Rar!\x1a\x07')) return 'rar'; if (s.startsWith("7z\xbc\xaf'\x1c")) return '7z';
  if (s.startsWith('IBSP')) return 'quake'; if (s.startsWith('VBSP')) return 'source';
  return { 30: 'cs16', 29: 'quake' }[b.readInt32LE(0)] || 'other';
});
const OTHER_GAMES = { quake: 'This map is for Quake, which isn’t supported yet.', source: 'This map is for Counter-Strike: Source or a newer game, which isn’t supported yet.' };

/** Which WADs a map names, and which textures it leaves for them to supply. */
export const inspect = full => reading(full, async (f, size) => {
  const h = await part(f, 0, 124), bad = new Plain('This map is damaged.'); if (h.length < 124 || h.readInt32LE(0) !== 30) throw bad;
  const lump = async (n, most) => { const at = h.readUInt32LE(4 + n * 8), len = h.readUInt32LE(8 + n * 8); if (at + len > size) throw bad; return part(f, at, Math.min(len, most)); };
  const world = (await lump(0, 256 * 1024)).toString('latin1').split('}')[0], wads = /"wad"[ \t]+"([^"]*)"/i.exec(world)?.[1] || '';
  const t = await lump(2, LIMITS.one), n = t.length >= 4 ? t.readInt32LE(0) : 0, needs = new Set(); if (n < 0 || 4 + n * 4 > t.length) throw bad;
  for (let i = 0; i < n; i++) { const at = t.readInt32LE(4 + i * 4); if (at >= 0 && at + 40 <= t.length && !t.readUInt32LE(at + 24)) needs.add(text16(t, at)); }
  return { wads: [...new Set(wads.split(';').map(w => w.trim()).filter(w => /[^\\/]\.wad$/i.test(w)).map(w => safeName(w).toLowerCase()))].slice(0, 64), needs };
});

/** The textures in a WAD, or null if it isn't one. */
export const wadNames = full => reading(full, async (f, size) => {
  const h = await part(f, 0, 12); if (h.length < 12 || !/^WAD[23]/.test(h.toString('latin1', 0, 4))) return null;
  const n = h.readUInt32LE(4), at = h.readUInt32LE(8); if (n > 100_000 || at + n * 32 > size) return null;
  const d = await part(f, at, n * 32), names = new Set(); for (let i = 0; i + 32 <= d.length; i += 32) names.add(text16(d, i + 16)); return names;
});

/** The WADs that come with Half-Life and Counter-Strike. They belong to Valve, so we can't supply them. */
const STANDARD = new Set('halflife liquids xeno decals spraypaint cached gfx fonts tempdecal pldecal cstrike cstraining cs_dust cs_assault cs_747 cs_office cs_bdog cs_cbble cs_havana cs_thunder de_aztec de_airstrip de_piranesi de_storm de_vegas de_vostok prodigy itsitaly jos chateau as_tundra ajawad n0th1ng torntextures tswad'.split(' ').map(n => `${n}.wad`));
const TOOLS = new Set(['zhlt.wad', 'sdhlt.wad', 'hlt.wad', 'null.wad']); // only for making maps

/** The game's own folders, if you have it through Steam. They are only ever read. */
export async function findGame({ home = os.homedir(), env = process.env, ask = true } = {}) {
  const roots = WINDOWS ? [path.join(env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Steam')] : ['.steam/steam', '.local/share/Steam', 'Library/Application Support/Steam'].map(d => path.join(home, d)), libraries = new Set();
  if (WINDOWS && ask) { const said = await new Promise(r => execFile(path.join(env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe'), ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'], { timeout: 4000, windowsHide: true }, (err, out) => r(err ? '' : out))), at = /REG_SZ\s+(.+?)\s*$/m.exec(said); if (at) roots.unshift(at[1]); }
  const here = p => (WINDOWS ? /^[A-Za-z]:[\\/]/.test(p) : p.startsWith('/')); // never a folder on another computer
  for (const root of roots.filter(here)) {
    libraries.add(path.resolve(root));
    try { const f = path.join(root, 'steamapps', 'libraryfolders.vdf'); if ((await fsp.stat(f)).size < MB) for (const [, p] of (await fsp.readFile(f, 'utf8')).matchAll(/"path"\s+"((?:[^"\\]|\\.)*)"/g)) { const dir = p.replace(/\\(.)/g, '$1'); if (here(dir)) libraries.add(path.resolve(dir)); } } catch { /* no Steam there */ }
  }
  const found = [];
  for (const lib of [...libraries].slice(0, 20)) for (const dir of ['cstrike', 'valve', 'cstrike_downloads', 'valve_downloads']) try { const full = await fsp.realpath(path.join(lib, 'steamapps', 'common', 'Half-Life', dir)); if ((await fsp.stat(full)).isDirectory() && !found.includes(full)) found.push(full); } catch { /* not there */ }
  return found;
}

// ---------------------------------------------------------------- the store

/** Says 'map' with { id, state, part, why? } as an install gets on. */
export class Maps extends EventEmitter {
  constructor({ dir, fetch = request, tar = findTar, game = findGame, log = () => {} }) {
    super(); Object.assign(this, { dir: path.join(dir, 'maps'), findTar: tar, findGame: game, log, source: new Source(fetch) }); this.work = path.join(this.dir, '.work'); this.pictures = path.join(this.dir, '.pictures');
    this.have = new Map(); // id -> what its map.json says
    this.jobs = new Map(); // id -> an install that is waiting or going on, oldest first
    this.lists = new Map(); this.asking = new Map(); this.looks = new Map(); // answers from before, questions being asked now, and where each map's picture is
    this.ready = null; this.game = null; this.gameAt = 0;
  }

  get busy() { return this.jobs.size > 0; }

  /** Finds the maps you have and clears up after an install that was cut short. The server only does this once it holds the port, or a second office could clear up after the first one. */
  open() {
    return this.ready ||= (async () => {
      await fsp.rm(this.work, { recursive: true, force: true }).catch(() => {});
      let dirs = []; try { dirs = await fsp.readdir(this.dir); } catch { /* none yet */ }
      for (const id of dirs.filter(d => ID.test(d))) try {
        const m = JSON.parse(await fsp.readFile(path.join(this.dir, id, 'map.json'), 'utf8')); if (m.id !== id || !Array.isArray(m.files) || !Array.isArray(m.wants) || !m.files.every(f => SAFE.test(f.name) && ['bsp', 'wad'].includes(f.type))) continue;
        for (const f of m.files) if ((await fsp.lstat(path.join(this.dir, id, f.name))).size !== f.size) throw new Error('changed');
        this.have.set(id, m);
      } catch { /* damaged: it isn't listed, and can be installed again */ }
    })();
  }

  /** The office is closing, so nothing may be left running. */
  close() { clearInterval(this.beat); for (const j of this.jobs.values()) j.stop.abort(new Plain('The office closed.')); }

  // ---------------------------------------------------------------- looking through GameBanana

  /** Asks once, however many are waiting for the answer. */
  once(key, go) { let p = this.asking.get(key); if (!p) { p = go().finally(() => this.asking.delete(key)); this.asking.set(key, p); } return p; }

  /** One page of maps. Throws a Plain error if it can't be had. */
  async browse({ kind, search = '', page = 1, sort = 'popular' } = {}) {
    await this.open();
    if (!Object.hasOwn(KINDS, kind)) throw new Plain('Choose bunnyhop or surf maps.');
    search = plain(search, 60).replace(/[,%…]+/g, ' ').trim(); page = Math.min(500, Math.max(1, Math.floor(Number(page)) || 1)); if (!Object.hasOwn(SORTS, sort)) sort = 'popular'; // a comma or a % means something to the API
    const key = JSON.stringify([kind, search.toLowerCase(), page, sort]), old = this.lists.get(key); let found = old;
    if (!old || Date.now() - old.t > LIMITS.listFresh) try { found = await this.once(key, () => this.look(kind, search, page, sort)); this.lists.delete(key); this.lists.set(key, found); if (this.lists.size > 200) this.lists.delete(this.lists.keys().next().value); } catch (err) { if (!old) throw err; } // an old list is better than none
    return { maps: found.maps.map(m => ({ ...m, installed: this.have.has(m.id) })), page, more: found.more, total: found.total };
  }

  async look(kind, search, page, sort) {
    const q = new URLSearchParams({ _nPage: page, _nPerpage: PER_PAGE, '_aFilters[Generic_Category]': KINDS[kind], _sSort: SORTS[sort] }); if (search) q.set('_aFilters[Generic_Name]', `contains,${search}`);
    const r = await this.source.json(`${API}Index?${q}`), rows = (Array.isArray(r._aRecords) ? r._aRecords : []).filter(m => Number.isSafeInteger(m?._idRow) && ID.test(`gb-${m._idRow}`) && m._bHasFiles && !hidden(m) && m._aGame?._idRow === GAME).slice(0, PER_PAGE);
    // The list doesn't say which files are safe, so ask about the whole page at once.
    const more = rows.length ? await this.source.json(`${API}Multi?${new URLSearchParams({ _csvRowIds: rows.map(m => m._idRow).join(','), _csvProperties: '_idRow,_nDownloadCount,_aFiles' })}`) : [], about = new Map((Array.isArray(more) ? more : []).map(m => [m?._idRow, m]));
    const maps = rows.filter(m => filesOf(about.get(m._idRow)).some(good)).map(m => {
      const id = `gb-${m._idRow}`, look = pictureOf(m), downloads = about.get(m._idRow)._nDownloadCount; this.looks.set(id, look); if (this.looks.size > 2000) this.looks.delete(this.looks.keys().next().value);
      return { id, name: plain(m._sName, 80) || 'A map with no name', author: plain(m._aSubmitter?._sName, 60), kind, game: 'cs16', picture: look ? `/api/maps/picture/${id}` : '', ...(Number.isFinite(downloads) && { downloads }), likes: Number(m._nLikeCount) || 0, date: (Number(m._tsDateAdded) || 0) * 1000, page: `https://gamebanana.com/mods/${m._idRow}` };
    });
    const total = Number(r._aMetadata?._nRecordCount) || 0; return { t: Date.now(), maps, total, more: r._aMetadata?._bIsComplete !== true && page * PER_PAGE < total };
  }

  /** A map's picture as { type, data }, or null. Kept on the disk for a month. */
  async picture(id) {
    if (!ID.test(id)) return null; const full = path.join(this.pictures, id), read = async () => { const data = await fsp.readFile(full), type = typeOf(data); return type && { type, data }; };
    const age = await fsp.stat(full).then(s => Date.now() - s.mtimeMs, () => Infinity); if (age < LIMITS.pictureFresh) return read();
    return this.once(`picture ${id}`, async () => {
      try {
        let url = this.looks.get(id);
        if (url === undefined) { url = pictureOf(await this.source.json(`${API}${id.slice(3)}/ProfilePage`)); this.looks.set(id, url); }
        if (!url) return null;
        const data = await this.source.bytes(url, LIMITS.picture, { accept: 'image/*', first: false }), type = typeOf(data); if (!type) return null;
        const piece = `${full}.${randomUUID()}`; await fsp.mkdir(this.pictures, { recursive: true, mode: 0o700 }); await fsp.writeFile(piece, data, { mode: 0o600 }); await fsp.rename(piece, full).catch(() => fsp.rm(piece, { force: true })); this.trim();
        return { type, data };
      } catch (err) { if (age < Infinity) return read(); if (err instanceof Plain) return null; throw err; }
    });
  }

  /** Forgets the oldest pictures once there are too many, but not those of maps you have. */
  async trim() {
    this.saved = (this.saved || 0) + 1; if (this.saved % 50 !== 1) return;
    try { const all = []; for (const f of await fsp.readdir(this.pictures)) if (!this.have.has(f)) all.push([f, (await fsp.stat(path.join(this.pictures, f))).mtimeMs]); for (const [f] of all.sort((a, b) => b[1] - a[1]).slice(LIMITS.pictures)) await fsp.rm(path.join(this.pictures, f), { force: true }); } catch { /* next time */ }
  }

  // ---------------------------------------------------------------- what you have

  /** The WADs a map still wants, looked for in the game on this computer: { found: [{ name, size, full }], missing, standard }. */
  async wanted(m) {
    if (!m.wants.length) return { found: [], missing: [], standard: [] };
    if (!this.game || Date.now() - this.gameAt > 5 * MINUTE) { this.gameAt = Date.now(); this.game = this.findGame().catch(() => []); }
    const found = [], lost = [], dirs = await this.game;
    for (const name of m.wants) { let hit = null; if (SAFE.test(name)) for (const dir of dirs) try { const full = await fsp.realpath(path.join(dir, name)), s = await fsp.stat(full); if (path.dirname(full) === dir && s.isFile() && s.size <= LIMITS.one) { hit = { name, size: s.size, full }; break; } } catch { /* not there */ } if (hit) found.push(hit); else lost.push(name); }
    return { found, missing: lost.filter(n => !STANDARD.has(n)), standard: lost.filter(n => STANDARD.has(n)) };
  }

  /** `missing` are WADs the map's maker left out. `standard` are the game's own, which come with Half-Life or Counter-Strike. */
  async view(id) {
    await this.open(); const m = this.have.get(id); if (!m) return null; const { wants, files, ...shown } = m, { found, missing, standard } = await this.wanted(m);
    return { ...shown, size: files.reduce((n, f) => n + f.size, 0), missing, standard, files: [...files, ...found.map(f => ({ name: f.name, size: f.size, type: 'wad', from: 'game' }))] };
  }
  async list() {
    await this.open(); const maps = [];
    for (const id of [...this.have.values()].sort((a, b) => b.t - a.t).map(m => m.id)) { const v = await this.view(id); if (v) { const { files, ...m } = v; maps.push(m); } }
    return { maps, busy: [...this.jobs.values()].map(j => j.now) };
  }
  /** Where one of a map's files is, as { full, size }, or null. Only a name we know will do. */
  async file(id, name) {
    await this.open(); const m = this.have.get(id), f = m?.files.find(f => f.name === name); if (f) return { full: path.join(this.dir, id, f.name), size: f.size };
    return (m && m.wants.includes(name) && (await this.wanted(m)).found.find(f => f.name === name)) || null;
  }

  /** Takes a map away, or stops it being installed. */
  async remove(id) {
    await this.open(); const job = this.jobs.get(id); if (job) { job.stop.abort(new Plain('You stopped it.')); if (job.going) await job.done; else this.finish(job, 'failed', 0, 'You stopped it.'); }
    if (!this.have.has(id)) return job ? { id } : { why: 'That map isn’t here any more.' };
    try { await this.discard(id); } catch { return { why: 'It couldn’t be removed just now. Close anything that is using it and try again.' }; }
    return { id };
  }
  /** Out of sight in one move, then deleted. */
  async discard(id) { await fsp.mkdir(this.work, { recursive: true, mode: 0o700 }); const gone = path.join(this.work, randomUUID()); await move(path.join(this.dir, id), gone); this.have.delete(id); await fsp.rm(gone, { recursive: true, force: true, maxRetries: 3 }).catch(() => {}); }

  // ---------------------------------------------------------------- installing

  tell(job, state, part, why) { job.now = { id: job.id, state, part: Math.round(part * 1000) / 1000, ...(why && { why }) }; job.told = Date.now(); this.emit('map', job.now); }

  /** Puts a map in the queue. Gives { id }, or { why } if it can't be taken. The rest follows as events, whether or not a page is open. */
  async install(id) {
    await this.open(); if (typeof id !== 'string' || !ID.test(id)) return { why: 'The office doesn’t know that map.' };
    if (this.have.has(id)) { setImmediate(() => this.emit('map', { id, state: 'ready', part: 1 })); return { id }; }
    if (this.jobs.has(id)) return { id };
    if (this.jobs.size >= LIMITS.queue) return { why: 'There are already plenty of maps on their way. Wait for one to finish.' };
    const job = { id, stop: new AbortController(), now: null, told: 0, going: false, done: null }; this.jobs.set(id, job); this.tell(job, 'downloading', 0);
    job.done = (this.last || Promise.resolve()).then(() => this.run(job)); this.last = job.done;
    this.beat ||= setInterval(() => { for (const j of this.jobs.values()) if (Date.now() - j.told > LIMITS.beat - 500) { j.told = Date.now(); this.emit('map', j.now); } }, LIMITS.beat).unref(); // so a page can tell waiting from forgotten
    return { id };
  }

  async run(job) {
    if (this.jobs.get(job.id) !== job) return; job.going = true; // you may have stopped it while it waited
    const room = path.join(this.work, randomUUID()), { signal } = job.stop; let end;
    try { signal.throwIfAborted(); await fsp.mkdir(path.join(room, 'out'), { recursive: true, mode: 0o700 }); await this.bring(job, room, signal); end = ['ready', 1]; } catch (err) {
      const e = signal.aborted ? signal.reason : err; if (!(e instanceof Plain)) this.log(e);
      end = ['failed', 0, plainly(e, e?.code === 'ENOSPC' ? 'There isn’t enough room on the disk.' : 'Something went wrong while it was being installed. Try again.')];
    }
    await fsp.rm(room, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
    this.finish(job, ...end);
  }
  finish(job, ...end) { this.jobs.delete(job.id); if (!this.jobs.size) { clearInterval(this.beat); this.beat = null; } this.tell(job, ...end); }

  async bring(job, room, signal) {
    const m = await this.source.json(`${API}${job.id.slice(3)}/ProfilePage`, signal), kind = Object.keys(KINDS).find(k => KINDS[k] === m._aCategory?._idRow), files = filesOf(m);
    if (`gb-${m._idRow}` !== job.id || m._aGame?._idRow !== GAME || !kind) throw new Plain('That isn’t a bunnyhop or surf map for Counter-Strike 1.6.');
    if (hidden(m)) throw new Plain('GameBanana has taken this map down or hidden it.');
    const rules = m._aLicenseChecklist || {}, says = k => [].concat(rules[k] || []).some(r => /download and install/i.test(r)); if (says('no') || says('ask')) throw new Plain('Its author asks people not to download it without permission.');
    const file = files.filter(good).sort((a, b) => b._tsDateAdded - a._tsDateAdded)[0];
    if (!file) throw new Plain(!files.length ? 'This map has no files to download.' : files.some(f => f._nFilesize > LIMITS.download) ? `This map is too big. The office takes downloads up to ${LIMITS.download / MB} MB.` : 'GameBanana’s virus check hasn’t passed this file, so the office won’t download it.');
    const disk = await fsp.statfs(room).catch(() => null); if (disk && disk.bavail * disk.bsize < file._nFilesize + LIMITS.all) throw new Plain('There isn’t enough room on the disk.');

    const archive = path.join(room, 'download'), out = path.join(room, 'out'); await this.download(job, file, archive, signal);
    this.tell(job, 'unpacking', 0);
    const found = await within(LIMITS.unpackTime, 'Unpacking took too long, so the office stopped.', signal, s => this.unpack(job, archive, file, room, out, s));
    signal.throwIfAborted();
    const name = plain(m._sName, 80) || 'A map with no name', like = s => s.toLowerCase().replace(/\.bsp$/, '').replace(/[^a-z0-9]/g, ''), own = like(name), rank = f => (like(f) === own ? 0 : like(f).includes(own) || own.includes(like(f)) ? 1 : 2);
    const about = { id: job.id, name, author: plain(m._aSubmitter?._sName, 60), kind, game: 'cs16', licence: plain(m._sLicense, 300).replace(/^This work is licensed under an? /i, '').replace(/\.$/, '').replace(/^n\/a$/i, ''), page: `https://gamebanana.com/mods/${m._idRow}`, t: Date.now(), playable: found.files.filter(f => f.type === 'bsp').map(f => f.name).sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : 1)), files: found.files, wants: found.wants };
    await fsp.writeFile(path.join(out, 'map.json'), JSON.stringify(about), { mode: 0o600, flush: true });
    const home = path.join(this.dir, job.id); if (await fsp.stat(home).then(() => true, () => false)) await this.discard(job.id); // a damaged one from before
    signal.throwIfAborted(); await move(out, home); this.have.set(job.id, about);
  }

  async download(job, file, to, signal) {
    const sum = createHash('md5'), whole = file._nFilesize; let size = 0;
    await this.source.turn(() => within(LIMITS.downloadTime, 'The download took too long, so the office stopped.', signal, async signal => {
      const r = await this.source.open(file._sDownloadUrl, { signal }), tell = () => { if (Date.now() - job.told > 250) this.tell(job, 'downloading', Math.min(1, size / whole)); };
      if (Number(r.headers['content-length']) > LIMITS.download) { r.body.destroy?.(); throw new Plain('The download is bigger than GameBanana said, so the office stopped.'); }
      try { await pipeline(r.body, async function* (from) { for await (const d of from) { size += d.length; if (size > whole || size > LIMITS.download) throw new Plain('The download is bigger than GameBanana said, so the office stopped.'); sum.update(d); tell(); yield d; } }, fs.createWriteStream(to, { flags: 'wx', mode: 0o600 }), { signal }); } catch (err) { if (err instanceof Plain || signal.aborted || err?.code === 'ENOSPC') throw err; throw new Plain('The download was cut off. Try again.'); }
    }));
    if (size !== whole || sum.digest('hex') !== file._sMd5Checksum.toLowerCase()) throw new Plain('The download arrived damaged (its checksum doesn’t match). Try again.');
  }

  /** Takes the maps and WADs out of a download. Gives { files, wants }. */
  async unpack(job, archive, file, room, out, signal) {
    const files = [], used = new Set(), sets = [], maps = []; let left = LIMITS.all, trouble = null, tar;
    const name = (from, dir) => { const n = safeName(from), dot = n.lastIndexOf('.'); let to = n; for (let i = 2; used.has(to.toLowerCase()); i++) to = `${n.slice(0, dot)}-${i}${n.slice(dot)}`; used.add(to.toLowerCase()); return { to, full: path.join(dir, to) }; };
    /** Keeps a file if it is what its name says. */
    const keep = async (to, full, size) => {
      const type = /\.wad$/.test(to) ? 'wad' : 'bsp', drop = why => { if (type === 'bsp') trouble ||= why; return fsp.rm(full, { force: true }); };
      if (type === 'wad') { const names = await wadNames(full); if (!names) return drop(); sets.push(names); } else {
        const kind = await kindOf(full); if (kind !== 'cs16') return drop(OTHER_GAMES[kind] || 'The map in this download isn’t one the office can read.');
        try { maps.push(await inspect(full)); } catch (err) { return drop(plainly(err, DAMAGED)); }
      }
      files.push({ name: to, size, type });
    };
    const open = async (from, deep) => {
      tar ||= await this.findTar(); if (!tar) throw new Enough(NO_TAR);
      const names = await list(tar, from, signal), pick = ends => names.map((n, i) => ({ n, i })).filter(({ n }) => ends.test(n) && !/(^|\/)(__MACOSX\/|\._)/.test(n));
      let wads = pick(/\.wad$/i); const bsps = pick(/\.bsp$/i), inner = bsps.length || deep ? [] : pick(/\.(zip|rar|7z)$/i), seen = new Set();
      wads = wads.filter(({ n }) => { const s = safeName(n).toLowerCase(); return !used.has(s) && !seen.has(s) && seen.add(s); }); // the same WAD in two folders is only needed once
      if (!bsps.length && !inner.length) { trouble ||= 'There is no map in this download.'; return; }
      if (bsps.length > LIMITS.maps || wads.length > LIMITS.wads || inner.length > LIMITS.nested) throw new Enough('This is a big pack of maps, which the office can’t install yet.');
      const all = [...bsps, ...wads, ...inner]; let done = 0;
      for (const { n, i } of all) {
        const { to, full } = inner.length && /\.(zip|rar|7z)$/i.test(n) ? name(n, room) : name(n, out);
        try {
          if (!clear(names, i)) throw new Plain('Two files in this download have names the office can’t tell apart.');
          const size = await takeOut(tar, from, n, full, left, signal); left -= size;
          if (path.dirname(full) !== room) await keep(to, full, size); else if (['zip', 'rar', '7z'].includes(await kindOf(full))) { await open(full, true); await fsp.rm(full, { force: true }); }
        } catch (err) { if (!(err instanceof Plain) || err instanceof Enough || signal.aborted) throw err; await fsp.rm(full, { force: true }); if (!/\.wad$/i.test(n)) trouble = err.message; }
        if (!deep) this.tell(job, 'unpacking', ++done / all.length);
      }
    };
    const kind = await kindOf(archive);
    if (['zip', 'rar', '7z'].includes(kind)) await open(archive, false);
    else if (OTHER_GAMES[kind]) throw new Plain(OTHER_GAMES[kind]);
    else if (kind === 'cs16') { const { to, full } = name(/\.bsp$/i.test(file._sFile || '') ? file._sFile : 'map.bsp', out), { size } = await fsp.stat(archive); if (size > LIMITS.one) throw new Plain('This map is far too big.'); await fsp.rename(archive, full); await keep(to, full, size); } else throw new Plain(DAMAGED);
    if (!maps.length) throw new Plain(trouble || 'There is no map in this download.');
    const wants = new Set(), have = new Set(files.map(f => f.name.toLowerCase())); // a WAD is only missed if a texture is
    for (const m of maps) if ([...m.needs].some(t => !sets.some(s => s.has(t)))) for (const w of m.wads) if (!have.has(w) && !TOOLS.has(w)) wants.add(w);
    return { files, wants: [...wants] };
  }
}

/** Moves a folder. A virus checker on Windows may hold on to new files for a moment, so it tries a few times. */
async function move(from, to) {
  for (let go = 0; ; go++) try { await fsp.rename(from, to); return; } catch (err) { if (go >= 8 || !['EPERM', 'EACCES', 'EBUSY'].includes(err.code)) throw err; await new Promise(r => setTimeout(r, 60 * 2 ** Math.min(go, 5))); }
}
