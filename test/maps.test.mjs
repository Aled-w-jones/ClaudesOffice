// The map store, with a pretend GameBanana and tiny archives made here. Run with: npm test. Nothing here uses the internet.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { crc32 as crc, deflateRawSync } from 'node:zlib';
import { LIMITS, Maps, clear, findGame, findTar, lookup, outside, pattern, plain, safeName, trusted } from '../server/maps.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), wait = ms => new Promise(r => setTimeout(r, ms));
const tar = await findTar(), skip = tar ? false : 'needs bsdtar';
const crc32 = crc || (b => { let c = ~0; for (const x of b) { c ^= x; for (let i = 0; i < 8; i++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; } return ~c >>> 0; }); // older Node has none

/** A map with nothing in it but its texture names. `outer` ones have to come from a WAD. */
function bsp({ version = 30, wad = '', outer = [], pad = 0 } = {}) {
  const ents = Buffer.from(`{\n"classname" "worldspawn"\n"wad" "${wad}"\n}\n\0`, 'latin1'), tex = Buffer.alloc(4 + outer.length * 44); tex.writeInt32LE(outer.length, 0);
  outer.forEach((n, i) => { const at = 4 + outer.length * 4 + i * 40; tex.writeInt32LE(at, 4 + i * 4); tex.write(n, at, 'latin1'); });
  const h = Buffer.alloc(124); h.writeInt32LE(version, 0); h.writeUInt32LE(124, 4); h.writeUInt32LE(ents.length, 8); h.writeUInt32LE(124 + ents.length, 20); h.writeUInt32LE(tex.length, 24);
  return Buffer.concat([h, ents, tex, Buffer.alloc(pad)]);
}
function wad(...names) { const b = Buffer.alloc(12 + names.length * 32); b.write('WAD3', 0); b.writeUInt32LE(names.length, 4); b.writeUInt32LE(12, 8); names.forEach((n, i) => b.write(n, 12 + i * 32 + 16, 'latin1')); return b; }
/** A zip, written by hand so that names can be as nasty as we like. `flags` 1 says it has a password. */
function zip(entries) {
  const parts = [], index = []; let at = 0;
  for (const [name, data, flags = 0] of entries) {
    const n = Buffer.from(name, 'latin1'), z = deflateRawSync(data), h = Buffer.alloc(26); h.writeUInt16LE(20, 0); h.writeUInt16LE(flags, 2); h.writeUInt16LE(8, 4); h.writeUInt32LE(crc32(data) >>> 0, 10); h.writeUInt32LE(z.length, 14); h.writeUInt32LE(data.length, 18); h.writeUInt16LE(n.length, 22);
    const local = Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), h, n, z]), c = Buffer.alloc(14); c.writeUInt32LE(at, 10); index.push(Buffer.concat([Buffer.from('PK\x01\x02\x14\0', 'latin1'), h, c, n])); parts.push(local); at += local.length;
  }
  const dir = Buffer.concat(index), end = Buffer.alloc(18); end.writeUInt16LE(entries.length, 4); end.writeUInt16LE(entries.length, 6); end.writeUInt32LE(dir.length, 8); end.writeUInt32LE(at, 12);
  return Buffer.concat([...parts, dir, Buffer.from('PK\x05\x06', 'latin1'), end]);
}

const tidy = []; test.after(() => { for (const d of tidy) fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });
const temp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'maps-')); tidy.push(d); return d; };

/** A GameBanana with these maps: number -> { data, file?, mod?, kind? }. `odd` may answer a request itself. */
function setUp(mods = {}, { odd = () => null, dir = temp(), ...more } = {}) {
  const asked = [], events = []; let open = 0, most = 0;
  const record = ([n, m]) => ({ _idRow: +n, _sName: `map_${n}`, _bHasFiles: true, _sInitialVisibility: 'show', _nLikeCount: 3, _tsDateAdded: 1700000000, _aSubmitter: { _sName: 'Someone' }, _aGame: { _idRow: 4254 }, _aCategory: { _idRow: m.kind === 'surf' ? 5501 : 5507 }, _aPreviewMedia: { _aImages: [{ _sBaseUrl: 'https://images.gamebanana.com/img/ss/mods', _sFile: `${n}.jpg`, _sFile220: `220-90_${n}.jpg` }] }, _nDownloadCount: 7, _sLicense: '<a href="x"><img src="y"/></a><br />This work is licensed under a <a href="z">Creative Commons Licence</a>.', _aLicenseChecklist: { yes: ['Download and install this Mod'] }, _aFiles: m.data ? [{ _idRow: +n, _sFile: `${n}.zip`, _nFilesize: m.data.length, _sMd5Checksum: createHash('md5').update(m.data).digest('hex'), _sAvResult: 'clean', _sAnalysisResult: 'ok', _bIsArchived: false, _tsDateAdded: 1, _sDownloadUrl: `https://gamebanana.com/dl/${n}`, ...m.file }] : [], ...m.mod });
  const all = Object.entries(mods).map(record), body = x => { const b = Buffer.isBuffer(x) ? x : Buffer.from(JSON.stringify(x)), s = Readable.from((function* () { for (let i = 0; i < b.length; i += 65536) yield b.subarray(i, i + 65536); })()); open++; most = Math.max(most, open); s.once('close', () => open--); return { status: 200, headers: {}, body: s }; };
  const fetch = async (url, options) => {
    asked.push(url); const u = new URL(url), strange = await odd(u, options, body); if (strange) return strange;
    if (u.pathname.endsWith('/Index')) return body({ _aMetadata: { _nRecordCount: 60, _bIsComplete: false }, _aRecords: all });
    if (u.pathname.endsWith('/Multi')) return body(all.filter(m => u.searchParams.get('_csvRowIds').split(',').includes(String(m._idRow))));
    if (u.hostname === 'images.gamebanana.com') return body(Buffer.from([0xff, 0xd8, 0xff, 1, 2]));
    const page = /Mod\/(\d+)\/ProfilePage/.exec(u.pathname), dl = /^\/dl\/(\d+)/.exec(u.pathname), f = /^\/mods\/(\d+)/.exec(u.pathname);
    if (page) { const m = all.find(m => m._idRow === +page[1]); return m ? body(m) : { status: 404, headers: {} }; }
    if (dl) return { status: 302, headers: { location: `https://files.gamebanana.com/mods/${dl[1]}` } };
    return body(mods[f[1]].data);
  };
  const maps = new Maps({ dir, fetch, game: async () => [], ...more }); maps.on('map', e => events.push(e));
  const end = async id => { for (let i = 0; i < 1500; i++) { const e = events.findLast(e => e.id === id); if (e && ['ready', 'failed'].includes(e.state)) return e; await wait(10); } throw new Error(`${id} never finished`); };
  const install = async n => { const r = await maps.install(`gb-${n}`); assert.deepEqual(r, { id: `gb-${n}` }); return end(`gb-${n}`); };
  /** Nothing is left from an install but the maps themselves. */
  const clean = (...ids) => { const at = path.join(dir, 'maps'); assert.deepEqual(fs.existsSync(at) ? fs.readdirSync(at).filter(f => !f.startsWith('.')).sort() : [], ids.sort()); assert.deepEqual(fs.existsSync(path.join(at, '.work')) ? fs.readdirSync(path.join(at, '.work')) : [], []); };
  return { maps, asked, events, end, install, clean, dir, most: () => most };
}
const refused = async (data, why, more = {}, options) => { const s = setUp({ 5: { data, ...more } }, options), e = await s.install(5); assert.equal(e.state, 'failed'); assert.match(e.why, why); s.clean(); assert.equal((await s.maps.list()).maps.length, 0); return s; };

test('text from GameBanana becomes one plain line', () => {
  assert.equal(plain('<b>surf</b>_&lt;i&gt; &amp;\n\u202eevil\u0007 &#x202e;x<script>bad()</script>'), 'surf_<i> & evil x');
  assert.equal(plain(null), ''); assert.ok(plain('x'.repeat(500), 80).length <= 80);
});

test('file names are our own, and none can be taken for an option', () => {
  for (const [from, to] of [['cstrike/maps/bhop_a.BSP', 'bhop_a.bsp'], ['../../..\\\\x.bsp', 'x.bsp'], ['-rf.bsp', 'rf.bsp'], ['@list.bsp', '_list.bsp'], ['con.bsp', 'map_con.bsp'], ['a b;c.wad', 'a_b_c.wad'], ['.bsp', 'map.bsp'], ['caf\\303\\251.bsp', 'caf_.bsp']]) assert.equal(safeName(from), to);
  for (const n of ['-C', '-rf.bsp', '--use-compress-program=calc.bsp', '@x.bsp', '^a$.bsp', 'a[1]*?.bsp', '\\-x.bsp']) assert.match(pattern(n), /^[\w./ *?-]+$/), assert.doesNotMatch(pattern(n), /^[-@]/);
  assert.equal(clear(['a?.bsp', 'ab.bsp'], 0), true); assert.equal(clear(['ab.bsp', 'a?.bsp'], 1), false);
  const t = Date.now(); clear(Array(5000).fill('\\303a'.repeat(60)), 4999); assert.ok(Date.now() - t < 2000);
});

test('only GameBanana, over https, and never an address inside your own network', async () => {
  for (const u of ['https://gamebanana.com/dl/1', 'https://files.gamebanana.com/x']) assert.ok(trusted(u));
  for (const u of ['http://gamebanana.com/', 'https://gamebanana.com.evil.com/', 'https://evilgamebanana.com/', 'https://a@gamebanana.com/', 'https://gamebanana.com:8443/', 'https://127.0.0.1/', 'file:///c:/x', '', undefined]) assert.equal(trusted(u), null);
  for (const a of ['127.0.0.1', '10.1.2.3', '192.168.1.1', '172.20.0.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', '::', 'fe80::1', 'fd00::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '2002:7f00:1::', '64:ff9b::10.0.0.1', 'nonsense']) assert.equal(outside(a), false, a);
  for (const a of ['104.18.1.1', '2606:4700::1', '::ffff:104.18.1.1']) assert.equal(outside(a), true, a);
  const ask = (found, options) => new Promise(r => lookup('gamebanana.com', options, (err, a) => r(err || a), (h, o, done) => done(null, found)));
  assert.match((await ask([{ address: '104.18.1.1', family: 4 }, { address: '10.0.0.1', family: 4 }], {})).message, /own network/);
  assert.equal(await ask([{ address: '104.18.1.1', family: 4 }], {}), '104.18.1.1');
});

test('browsing gives plain cards, leaves out what is unsafe, and remembers the answer', async () => {
  const data = Buffer.from('x'), s = setUp({ 1: { data, mod: { _sName: '<b>bhop</b>_one' } }, 2: { data, file: { _sAvResult: 'infected' } }, 3: {}, 4: { data, mod: { _sInitialVisibility: 'hide' } }, 5: { data, file: { _nFilesize: LIMITS.download + 1 } }, 6: { data, file: { _sAnalysisResult: 'bad' } }, 7: { data, file: { _sDownloadUrl: 'https://evil.com/x' } } });
  const r = await s.maps.browse({ kind: 'bhop', search: 'a,b%', page: '2', sort: 'name' });
  assert.deepEqual(r, { maps: [{ id: 'gb-1', name: 'bhop_one', author: 'Someone', kind: 'bhop', game: 'cs16', picture: '/api/maps/picture/gb-1', downloads: 7, likes: 3, date: 1700000000000, page: 'https://gamebanana.com/mods/1', installed: false }], page: 2, more: true, total: 60 });
  const q = new URL(s.asked[0]).searchParams; assert.equal(q.get('_aFilters[Generic_Category]'), '5507'); assert.equal(q.get('_aFilters[Generic_Name]'), 'contains,a b'); assert.equal(q.get('_nPage'), '2'); assert.equal(q.get('_sSort'), 'Generic_Alphabetically');
  const n = s.asked.length; await s.maps.browse({ kind: 'bhop', search: 'a,b%', page: '2', sort: 'name' }); assert.equal(s.asked.length, n);
  await assert.rejects(s.maps.browse({ kind: 'constructor' }), /Choose/); assert.ok(!s.asked.some(u => u.includes('/dl/')));
});

test('GameBanana being busy or broken is said plainly, and it is then left alone', async () => {
  const s = setUp({}, { odd: () => ({ status: 429, headers: { 'retry-after': '120' } }) });
  await assert.rejects(s.maps.browse({ kind: 'surf' }), /asked us to wait. Try again in 2 minutes/); await assert.rejects(s.maps.browse({ kind: 'bhop' }), /busy/); assert.equal(s.asked.length, 1);
  await assert.rejects(setUp({}, { odd: () => ({ status: 503, headers: {} }) }).maps.browse({ kind: 'surf' }), /trouble just now \(error 503\)/);
  await assert.rejects(setUp({}, { odd: () => { throw new Error('ENOTFOUND'); } }).maps.browse({ kind: 'surf' }), /internet connection/);
  await assert.rejects(setUp({}, { odd: (u, o, body) => body(Buffer.from('<html>')) }).maps.browse({ kind: 'surf' }), /couldn’t read/);
});

test('pictures are fetched two at a time, once each, and only if they are pictures', async () => {
  const mods = Object.fromEntries(Array.from({ length: 9 }, (x, i) => [i + 1, { data: Buffer.from('x') }])), s = setUp(mods, { odd: async u => { if (u.hostname.startsWith('images')) await wait(10); return u.pathname.endsWith('_9.jpg') ? { status: 200, headers: {}, body: Readable.from([Buffer.from('<svg onload=x>')]) } : null; } });
  await s.maps.browse({ kind: 'bhop' }); const got = await Promise.all([...Object.keys(mods), 1, 1].map(n => s.maps.picture(`gb-${n}`)));
  assert.equal(got[0].type, 'image/jpeg'); assert.equal(got[8], null); assert.ok(s.most() <= 2); assert.equal(s.asked.filter(u => u.endsWith('220-90_1.jpg')).length, 1);
  await s.maps.picture('gb-1'); assert.equal(s.asked.filter(u => u.endsWith('220-90_1.jpg')).length, 1); assert.equal(await s.maps.picture('../x'), null);
});

test('a map is installed from nested folders, with its WADs, and is there after a restart', { skip }, async () => {
  const one = bsp({ wad: '\\half-life\\cstrike\\cstrike.wad;\\x\\mine.wad;c:\\y\\gone.wad;zhlt.wad', outer: ['CRATE', 'brick'] });
  const s = setUp({ 5: { data: zip([['readme.exe', Buffer.from('MZ')], ['cstrike/maps/other.bsp', bsp()], ['cstrike/maps/map_5.bsp', one], ['cstrike/mine.wad', wad('crate')], ['copy/MINE.wad', wad('crate')], ['bad.wad', Buffer.from('not a wad at all')], ['__MACOSX/._map_5.bsp', Buffer.from('x')]]) } });
  assert.equal((await s.install(5)).state, 'ready'); s.clean('gb-5');
  const v = await s.maps.view('gb-5'); assert.deepEqual(v.playable, ['map_5.bsp', 'other.bsp']); assert.deepEqual(v.files.map(f => f.name).sort(), ['map_5.bsp', 'mine.wad', 'other.bsp']); assert.deepEqual([v.missing, v.standard, v.licence, v.kind], [['gone.wad'], ['cstrike.wad'], 'Creative Commons Licence', 'bhop']);
  assert.deepEqual(fs.readdirSync(path.join(s.dir, 'maps', 'gb-5')).sort(), ['map.json', 'map_5.bsp', 'mine.wad', 'other.bsp']);
  assert.deepEqual(fs.readFileSync((await s.maps.file('gb-5', 'map_5.bsp')).full), one);
  for (const n of ['map.json', '../gb-5/map_5.bsp', 'MAP_5.bsp', 'constructor']) assert.equal(await s.maps.file('gb-5', n), null);
  assert.deepEqual(s.events.map(e => e.state).filter((x, i, a) => x !== a[i - 1]), ['downloading', 'unpacking', 'ready']);
  fs.mkdirSync(path.join(s.dir, 'maps', '.work', 'half'), { recursive: true }); fs.mkdirSync(path.join(s.dir, 'maps', 'gb-8')); fs.writeFileSync(path.join(s.dir, 'maps', 'gb-8', 'map.json'), '{"id":');
  const again = setUp({ 8: { data: zip([['a.bsp', bsp()]]) } }, { dir: s.dir }); assert.deepEqual((await again.maps.list()).maps.map(m => m.id), ['gb-5']); assert.ok(!fs.existsSync(path.join(s.dir, 'maps', '.work', 'half')));
  assert.equal((await again.install(8)).state, 'ready'); // over the damaged one
  assert.deepEqual(await again.maps.remove('gb-5'), { id: 'gb-5' }); again.clean('gb-8'); assert.ok((await again.maps.remove('gb-5')).why);
});

test('nasty names stay inside the folder', { skip }, async () => {
  const names = ['../../../up.bsp', '/root.bsp', 'C:/abs.bsp', '-rf.bsp', '@list.bsp', '--help.bsp', 'a[1]*.bsp', 'caf\xe9.bsp', 'x\ny.bsp', 'nul.bsp', 'same.bsp', 'deep/same.bsp'], s = setUp({ 5: { data: zip(names.map((n, i) => [n, bsp({ pad: i })])) } });
  assert.equal((await s.install(5)).state, 'ready'); s.clean('gb-5'); const v = await s.maps.view('gb-5'); assert.equal(v.playable.length, names.length); for (const f of v.playable) assert.match(f, /^\w[\w.+-]*\.bsp$/);
  assert.equal(new Set(v.files.map(f => f.size)).size, names.length); // each came from its own entry
  assert.deepEqual(fs.readdirSync(s.dir), ['maps']);
});

test('a plain .bsp, a tar.exe-made 7z and one archive inside another all work', { skip }, async () => {
  const dir = temp(); fs.mkdirSync(path.join(dir, 'maps')); fs.writeFileSync(path.join(dir, 'maps', 'seven.bsp'), bsp());
  const made = spawnSync(tar, ['-cf', path.join(dir, 'a.7z'), '--format', '7zip', '-C', dir, 'maps']).status === 0, s = setUp({ 1: { data: bsp(), file: { _sFile: 'surf_x.bsp' }, kind: 'surf' }, 2: { data: zip([['in.zip', zip([['maps/deep.bsp', bsp()]])]]) }, 3: { data: made ? fs.readFileSync(path.join(dir, 'a.7z')) : zip([['seven.bsp', bsp()]]) } });
  for (const [n, f] of [[1, 'surf_x.bsp'], [2, 'deep.bsp'], [3, 'seven.bsp']]) { assert.equal((await s.install(n)).state, 'ready'); assert.deepEqual((await s.maps.view(`gb-${n}`)).playable, [f]); }
  s.clean('gb-1', 'gb-2', 'gb-3'); assert.equal((await s.maps.view('gb-1')).kind, 'surf');
});

test('archives that can’t be used say why and leave nothing behind', { skip }, async () => {
  const map = zip([['a.bsp', bsp()]]);
  await refused(zip([['readme.txt', Buffer.from('hello')]]), /no map/);
  await refused(zip([['a.bsp', bsp(), 1]]), /password/);
  await refused(zip([['big.bsp', Buffer.concat([bsp(), Buffer.alloc(3000, 7)])]]).fill(0x55, 45, 60), /damaged|can’t open/);
  await refused(Buffer.from('#mtree\na.bsp type=file contents=C:/Windows/win.ini\n'), /damaged/);
  await refused(Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), Buffer.alloc(200, 9)]), /damaged|can’t open|no map/);
  for (const [v, why] of [[29, /Quake/], [31, /can read/]]) await refused(zip([['a.bsp', bsp({ version: v })]]), why);
  await refused(zip([['a.bsp', Buffer.concat([Buffer.from('VBSP'), Buffer.alloc(200)])]]), /Source.*supported yet/);
  await refused(zip([['a.bsp', bsp().subarray(0, 130)]]), /damaged/);
  await refused(zip([['a.zip', zip([['b.zip', map]])]]), /no map/);
  await refused(zip(Array.from({ length: 21 }, (x, i) => [`${i}.bsp`, bsp()])), /big pack/);
  await refused(map, /tar|bsdtar/, {}, { tar: async () => null }); await refused(map, /tar|bsdtar/, {}, { tar: async () => path.join(temp(), 'nothing') });
});

test('zip bombs are stopped by what comes out, not by what they claim', { skip }, async () => {
  const keep = { ...LIMITS }; try {
    LIMITS.one = 100_000; await refused(zip([['a.bsp', bsp({ pad: 5_000_000 })]]), /far too big/);
    LIMITS.one = 60_000; LIMITS.all = 100_000; await refused(zip([['a.bsp', bsp({ pad: 50_000 })], ['b.bsp', bsp({ pad: 51_000 })]]), /far too big/);
    LIMITS.entries = 50; await refused(zip(Array.from({ length: 60 }, (x, i) => [`${i}.txt`, Buffer.from('x')])), /too many files/);
    LIMITS.unpackTime = 1; await refused(zip([['a.bsp', bsp()]]), /too long/);
  } finally { Object.assign(LIMITS, keep); }
});

test('downloads are checked: size, checksum, virus check, licence, game and every redirect', async () => {
  const data = zip([['a.bsp', bsp()]]), dl = to => ({ odd: u => (u.pathname.startsWith('/dl/') ? { status: 302, headers: { location: to } } : null) });
  await refused(data, /checksum/, { file: { _sMd5Checksum: '0'.repeat(32) } }); await refused(data, /bigger than/, { file: { _nFilesize: 20 } }); await refused(data, /damaged/, { file: { _nFilesize: data.length + 1 } });
  const s = await refused(data, /virus check/, { file: { _sAvResult: 'infected' } }); assert.ok(!s.asked.some(u => u.includes('/dl/')));
  await refused(data, /too big/, { file: { _nFilesize: LIMITS.download + 1 } }); await refused(data, /permission/, { mod: { _aLicenseChecklist: { no: ['Download and install this Mod'] } } });
  await refused(data, /isn’t a bunnyhop or surf map/, { mod: { _aGame: { _idRow: 2 } } }); await refused(data, /taken this map down/, { mod: { _bIsTrashed: true } }); await refused(null, /no files/);
  for (const to of ['http://files.gamebanana.com/x', 'https://127.0.0.1/x', 'https://evil.com/x', 'file:///c:/x']) { const s = await refused(data, /another site/, {}, dl(to)); assert.ok(!s.asked.includes(to)); }
  await refused(data, /somewhere else/, {}, dl('https://gamebanana.com/dl/5'));
  await refused(data, /cut off/, {}, { odd: u => (u.hostname.startsWith('files') ? { status: 200, headers: {}, body: Readable.from((async function* () { yield data.subarray(0, 9); throw new Error('ECONNRESET'); })()) } : null) });
  assert.match((await setUp().maps.install('gb-../x')).why, /doesn’t know/); assert.match((await setUp().install(404)).why, /isn’t on GameBanana/);
});

test('two clicks install once, one goes at a time, and any can be stopped', { skip }, async () => {
  const data = zip([['a.bsp', bsp()]]); let hold; const held = new Promise(r => { hold = r; });
  const s = setUp({ 1: { data }, 2: { data }, 3: { data } }, { odd: async u => { if (u.hostname.startsWith('files')) await held; return null; } });
  await Promise.all([1, 1, 2, 3].map(n => s.maps.install(`gb-${n}`))); await s.maps.install('gb-1'); assert.equal((await s.maps.list()).busy.length, 3); for (let i = 0; i < 100 && !s.asked.some(u => u.includes('files.')); i++) await wait(10);
  assert.ok(!s.asked.some(u => u.includes('/2/'))); assert.deepEqual(await s.maps.remove('gb-2'), { id: 'gb-2' }); assert.match((await s.end('gb-2')).why, /stopped/);
  hold(); assert.equal((await s.end('gb-1')).state, 'ready'); assert.equal((await s.end('gb-3')).state, 'ready'); assert.equal(s.asked.filter(u => u.endsWith('/dl/1')).length, 1); s.clean('gb-1', 'gb-3'); assert.equal(s.maps.busy, false);
  await s.maps.install('gb-1'); await wait(20); assert.equal(s.asked.filter(u => u.endsWith('/dl/1')).length, 1);
  const slow = setUp({ 1: { data } }, { odd: (u, { signal }) => (u.hostname.startsWith('files') ? { status: 200, headers: {}, body: new Readable({ signal, read() { if (!this.begun) { this.begun = true; this.push(data.subarray(0, 9)); } } }) } : null) });
  await slow.maps.install('gb-1'); for (let i = 0; i < 100 && !slow.asked.some(u => u.includes('files.')); i++) await wait(10); await wait(20); await slow.maps.remove('gb-1'); assert.match((await slow.end('gb-1')).why, /stopped/); slow.clean();
});

test('WADs come from the game on this computer if it is there', { skip }, async () => {
  const lib = temp(), home = temp(), game = path.join(lib, 'steamapps', 'common', 'Half-Life'), steam = process.platform === 'win32' ? path.join(home, 'Steam') : path.join(home, '.steam', 'steam');
  fs.mkdirSync(path.join(game, 'cstrike'), { recursive: true }); fs.writeFileSync(path.join(game, 'cstrike', 'cstrike.wad'), wad('crate')); fs.writeFileSync(path.join(game, 'secret.wad'), 'x');
  fs.mkdirSync(path.join(steam, 'steamapps'), { recursive: true }); fs.writeFileSync(path.join(steam, 'steamapps', 'libraryfolders.vdf'), `"libraryfolders" { "0" { "path" "${lib.replaceAll('\\', '\\\\')}" } "1" { "path" "\\\\\\\\server\\\\share" } }`);
  const dirs = await findGame({ home, env: { ...process.env, 'ProgramFiles(x86)': home }, ask: false }); assert.deepEqual(dirs, [fs.realpathSync(path.join(game, 'cstrike'))]);
  const s = setUp({ 5: { data: zip([['a.bsp', bsp({ wad: 'cstrike.wad;halflife.wad;..\\secret.wad', outer: ['crate'] })]]) } }, { game: async () => dirs }); await s.install(5);
  const v = await s.maps.view('gb-5'); assert.deepEqual([v.missing, v.standard], [['secret.wad'], ['halflife.wad']]); assert.deepEqual(v.files[1], { name: 'cstrike.wad', size: 44, type: 'wad', from: 'game' }); assert.equal((await s.maps.file('gb-5', 'cstrike.wad')).full, path.join(dirs[0], 'cstrike.wad')); assert.equal(await s.maps.file('gb-5', 'secret.wad'), null);
});

test('the server only takes installs from the office’s own page, and only serves files it knows', async () => {
  const root = temp(), home = temp(), port = await new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
  for (const d of ['server', 'hooks', '.claude-plugin', 'web/views.js']) fs.cpSync(path.join(ROOT, d), path.join(root, d), { recursive: true }); fs.writeFileSync(path.join(root, 'package.json'), '{"type":"module"}');
  const hooks = path.join(root, 'hooks', 'hooks.json'); fs.writeFileSync(hooks, fs.readFileSync(hooks, 'utf8').replaceAll(':4777', `:${port}`));
  const at = path.join(home, '.claudes-office', 'maps', 'gb-5'), data = bsp(); fs.mkdirSync(at, { recursive: true }); fs.writeFileSync(path.join(at, 'a.bsp'), data); fs.writeFileSync(path.join(at, 'map.json'), JSON.stringify({ id: 'gb-5', name: 'A', author: 'B', kind: 'bhop', game: 'cs16', licence: '', page: '', t: 1, playable: ['a.bsp'], files: [{ name: 'a.bsp', size: data.length, type: 'bsp' }], wants: [] }));
  const child = spawn(process.execPath, [path.join(root, 'server', 'server.mjs')], { env: { ...process.env, HOME: home, USERPROFILE: home }, stdio: 'ignore' });
  const ask = (method, url, headers = {}, body = '') => new Promise((resolve, reject) => http.request({ host: '127.0.0.1', port, path: url, method, headers }, res => { const p = []; res.on('data', d => p.push(d)).on('end', () => resolve({ status: res.statusCode, data: Buffer.concat(p) })); }).on('error', reject).end(body));
  try {
    for (let i = 0; ; i++) try { await ask('GET', '/api/health'); break; } catch (err) { if (i > 100) throw err; await wait(50); }
    assert.equal(JSON.parse((await ask('GET', '/api/maps')).data).maps[0].id, 'gb-5'); assert.deepEqual((await ask('GET', '/api/maps/gb-5/file/a.bsp')).data, data);
    for (const f of ['map.json', '..%2f..%2fstate.json', 'b.bsp']) assert.equal((await ask('GET', `/api/maps/gb-5/file/${f}`)).status, 404); assert.equal((await ask('GET', '/api/maps/gb-6')).status, 404);
    const json = { 'content-type': 'application/json' }, mine = { ...json, origin: `http://127.0.0.1:${port}` };
    assert.equal((await ask('POST', '/api/maps/remove', json, '{"id":"gb-5"}')).status, 403); assert.equal((await ask('POST', '/api/maps/remove', { ...json, origin: 'http://evil.com' }, '{"id":"gb-5"}')).status, 403); assert.equal((await ask('GET', '/api/maps/browse?kind=bhop', { 'sec-fetch-site': 'cross-site' })).status, 403);
    assert.equal((await ask('POST', '/api/maps/install', mine, '{"id":"no"}')).status, 409); assert.equal((await ask('GET', '/api/maps/browse?kind=no')).status, 502); assert.equal((await ask('POST', '/api/maps/remove', mine, '{"id":"gb-5"}')).status, 200); assert.ok(!fs.existsSync(at));
  } finally { child.kill(); await new Promise(r => child.once('exit', r)); }
});
