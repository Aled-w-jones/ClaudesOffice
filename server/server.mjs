// The office itself: takes hook events in, sends live updates out, and serves the 3D page. No dependencies.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { APP, DATA, PORT, ROOT, VERSION } from './boot.mjs';
import { playDemo } from './demo.mjs';
import { OpenChats } from './open.mjs';
import { Office } from './state.mjs';

const WEB = path.join(ROOT, 'web');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };
const MAX_BODY = 32 * 1024 * 1024;

const SHOTS = path.join(DATA, 'shots');
const office = new Office({ saveFile: path.join(DATA, 'state.json'), shotsDir: SHOTS, chats: new OpenChats() });
const viewers = new Set();
let lastEvent = Date.now();

// ---- live updates: at most one per floor every 100 ms
const dirty = new Set();
let flushing = null;
const send = (res, event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
office.on('change', id => {
  dirty.add(id);
  flushing ||= setTimeout(() => {
    flushing = null;
    for (const id of dirty) { const v = office.view(id); if (v) for (const res of viewers) send(res, 'floor', v); }
    dirty.clear();
  }, 100);
});
office.on('gone', id => { for (const res of viewers) send(res, 'gone', id); });
office.on('usage', u => { for (const res of viewers) send(res, 'usage', u); });

setInterval(() => { office.tick(); office.look().catch(log); }, 4000).unref();
setInterval(() => {
  for (const res of viewers) res.write(': still here\n\n');
  if (!viewers.size && Date.now() - lastEvent > 12 * 3600_000) process.exit(0); // nobody is working or watching
}, 20_000).unref();

// ---- only this computer may talk to the office, and the only web page that may is the office's own
const local = host => /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(host || '');
const allowed = req => {
  if (!local(req.headers.host)) return false;
  if (!req.headers.origin) return true;
  try { return new URL(req.headers.origin).host === req.headers.host; } catch { return false; }
};
const isPage = req => !!(req.headers.origin || req.headers['sec-fetch-site']);

function body(req) {
  return new Promise((resolve, reject) => {
    const parts = []; let size = 0;
    req.on('data', d => { size += d.length; if (size > MAX_BODY) { reject(new Error('too big')); req.destroy(); } else parts.push(d); });
    req.on('end', () => resolve(Buffer.concat(parts).toString('utf8'))).on('error', reject);
  });
}

function file(res, full, type) {
  fs.readFile(full, (err, data) => {
    if (err) { res.writeHead(404).end('Not found'); return; }
    res.writeHead(200, { 'content-type': type || TYPES[path.extname(full)] || 'application/octet-stream', 'cache-control': /[\\/](vendor|fonts|shots)[\\/]/.test(full) ? 'max-age=86400' : 'no-cache' }).end(data);
  });
}

async function answer(req, res) {
  res.setHeader('x-app', APP); res.setHeader('x-app-version', VERSION); res.setHeader('x-content-type-options', 'nosniff');
  if (!allowed(req)) { res.writeHead(403).end('This office only takes visitors from this computer.'); return; }
  const url = new URL(req.url, 'http://office');
  const json = (code, data) => res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(data));

  if (req.method === 'POST' && url.pathname === '/hook') {
    lastEvent = Date.now();
    const reply = office.handle(JSON.parse(await body(req)));
    if (reply) json(200, reply); else res.writeHead(204).end();
    return;
  }
  // What you type into the speech bubble reaches Claude, so it is only taken from the office page itself.
  if (req.method === 'POST' && url.pathname === '/api/say') {
    if (!req.headers.origin || !/^application\/json/.test(req.headers['content-type'] || '')) { json(403, {}); return; }
    const { floor, text, pictures } = JSON.parse(await body(req)), note = office.tell(floor, text, [].concat(pictures || [])); json(note ? 200 : 409, note || {}); return;
  }
  // The other end: a session waiting to hear from you. No web page may listen in.
  const ear = /^\/listen\/([\w-]+)$/.exec(url.pathname);
  if (ear) {
    if (isPage(req) || !office.sessions.has(ear[1])) { json(isPage(req) ? 403 : 404, {}); return; }
    if (req.method === 'POST') { office.confirm(ear[1], JSON.parse(await body(req))); json(200, { ok: true }); return; }
    const mod = url.searchParams.get('as') === 'mod'; let done = false, timer = null;
    const hangUp = office.listen(ear[1], mod ? 'mod' : 'hook', note => { if (done) return; done = true; clearTimeout(timer); if (note) json(200, note); else res.writeHead(204).end(); });
    if (mod && !done) timer = setTimeout(() => { done = true; hangUp(); res.writeHead(204).end(); }, 25_000);
    res.on('close', () => { done = true; clearTimeout(timer); hangUp(); }); return;
  }
  if (req.method === 'POST' && url.pathname === '/usage') { if (isPage(req)) { json(403, {}); return; } office.measure(JSON.parse(await body(req)).limits); json(200, { ok: true }); return; }
  if (req.method === 'POST' && url.pathname === '/api/demo') { playDemo(office); json(200, { ok: true }); return; }
  if (req.method === 'POST' && url.pathname === '/api/stop') { json(200, { ok: true }); office.saveNow(); setTimeout(() => process.exit(0), 100); return; }
  if (req.method !== 'GET') { res.writeHead(405).end(); return; }

  if (url.pathname === '/api/health') { json(200, { app: APP, version: VERSION, root: ROOT, pid: process.pid, floors: office.sessions.size }); return; }
  if (url.pathname === '/api/state') { json(200, office.views()); return; }
  if (url.pathname === '/feed') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
    viewers.add(res); req.on('close', () => viewers.delete(res));
    send(res, 'hello', { version: VERSION, floors: office.views(), usage: office.usage });
    return;
  }
  if (url.pathname === '/logo') {
    const found = ['svg', 'png', 'webp', 'jpg'].map(e => path.join(WEB, `logo.${e}`)).find(f => fs.existsSync(f));
    if (found) file(res, found); else res.writeHead(204).end();
    return;
  }
  const mail = /^\/api\/letters\/([\w-]+)$/.exec(url.pathname), whose = mail && office.sessions.get(mail[1]);
  if (mail) { if (!whose) { json(404, {}); return; } await office.letters.read(whose); json(200, office.letters.all(whose)); return; }
  const shot = /^\/shots\/([\w-]+)\/([\w-]+\.(?:png|jpg|webp|gif|avif))$/.exec(url.pathname);
  if (shot) { file(res, path.join(SHOTS, shot[1], shot[2])); return; }
  const full = path.normalize(path.join(WEB, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname)));
  if (!full.startsWith(WEB + path.sep)) { res.writeHead(404).end('Not found'); return; }
  file(res, full);
}

const log = err => { try { fs.mkdirSync(DATA, { recursive: true }); fs.appendFileSync(path.join(DATA, 'error.log'), `${new Date().toISOString()} ${err?.stack || err}\n`); } catch { /* nowhere to write */ } };
process.on('uncaughtException', log).on('unhandledRejection', log);

const listener = (req, res) => answer(req, res).catch(err => { log(err); if (!res.headersSent) res.writeHead(400); res.end(); });
http.createServer(listener).on('error', err => { if (err.code !== 'EADDRINUSE') log(err); process.exit(err.code === 'EADDRINUSE' ? 0 : 1); }).listen(PORT, '127.0.0.1');
http.createServer(listener).on('error', () => { /* no IPv6 on this computer */ }).listen(PORT, '::1');
