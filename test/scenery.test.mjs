import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { Scenery, LIMITS } from '../server/scenery.mjs';
import { KINDS, VIEWS } from '../web/views.js';

const photo = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(300_000, 7)]);
/** An office with a pretend Poly Haven behind it. */
async function office(t, answer) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'view-')), asked = [], s = new Scenery({ dir, fetch: async (url, o) => { asked.push([url, o]); return answer(url); } });
  const server = http.createServer((q, r) => { const [, id, small] = q.url.split('/'); s.send(r, id, !!small); }); await new Promise(r => server.listen(0, '127.0.0.1', r)); t.after(() => { server.close(); server.closeAllConnections(); fs.rmSync(dir, { recursive: true, force: true }); });
  return { s, asked, files: () => { try { return fs.readdirSync(path.join(dir, 'scenery')); } catch { return []; } }, get: p => fetch(`http://127.0.0.1:${server.address().port}/${p}`) };
}
const good = () => new Response(photo, { headers: { 'content-length': String(photo.length) } });

test('every kind has views, each listed once, with a photographer and a way to face', () => {
  assert.deepEqual(KINDS.map(k => k.id), ['city', 'beach', 'forest', 'mountains', 'desert', 'snow', 'lake', 'night']); assert.equal(VIEWS.size, KINDS.reduce((n, k) => n + k.views.length, 0));
  for (const v of VIEWS.values()) { assert.match(v.id, /^\w+$/); assert.ok(v.name && v.by && v.turn >= 0 && v.turn < 1, v.id); }
});
test('a photograph is fetched once, then kept', async t => {
  const o = await office(t, good), a = Buffer.from(await (await o.get('goegap')).arrayBuffer()); assert.ok(a.equals(photo)); await new Promise(r => setTimeout(r, 50));
  const b = await o.get('goegap'); assert.ok(Buffer.from(await b.arrayBuffer()).equals(photo)); assert.equal(b.headers.get('content-type'), 'image/jpeg'); assert.equal(o.asked.length, 1); assert.deepEqual(o.files(), ['goegap.jpg']);
  const [url, opts] = o.asked[0]; assert.match(url, /^https:\/\/dl\.polyhaven\.org\//); assert.equal(opts.redirect, 'error'); assert.equal(opts.headers['user-agent'], 'ClaudesOffice');
});
test('two asking at once only fetch it once', async t => { const o = await office(t, async () => { await new Promise(r => setTimeout(r, 60)); return good(); }), r = await Promise.all([o.get('goegap'), o.get('goegap')]); for (const x of r) assert.equal((await x.arrayBuffer()).byteLength, photo.length); assert.equal(o.asked.length, 1); });
test('nothing that isn’t on the list can be asked for', async t => { const o = await office(t, good); for (const p of ['nope', '..%2f..%2fstate', 'constructor', 'goegap.jpg']) assert.equal((await o.get(p)).status, 404); assert.equal(o.asked.length, 0); });
test('a web page, a refusal, half a photograph or a huge one is never kept', async t => {
  for (const bad of [() => new Response('<html>'), () => new Response('', { status: 404 }), () => new Response(photo.subarray(0, 900), { headers: { 'content-length': '5000' } }), () => new Response(photo, { headers: { 'content-length': String(LIMITS.photo + 1) } }), () => { throw new Error('offline'); }]) {
    const o = await office(t, bad), r = await o.get('goegap').then(async r => { await r.arrayBuffer(); return r.status; }).catch(() => 'cut off'); assert.ok(r === 502 || r === 'cut off', String(r)); await new Promise(r => setTimeout(r, 30)); assert.deepEqual(o.files(), []);
  }
});
test('the ones you haven’t looked at for longest go when there are too many', async t => {
  const o = await office(t, good), was = LIMITS.kept; LIMITS.kept = photo.length * 2.5; t.after(() => { LIMITS.kept = was; });
  for (const id of ['goegap', 'misty_pines', 'canary_wharf']) { await (await o.get(id)).arrayBuffer(); await new Promise(r => setTimeout(r, 60)); } assert.deepEqual(o.files().sort(), ['canary_wharf.jpg', 'misty_pines.jpg']);
});
