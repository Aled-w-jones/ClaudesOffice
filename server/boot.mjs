// Where the office lives, and how to make sure it is running. Used by the hook script and by office.mjs.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA = path.join(os.homedir(), '.claudes-office');
export const APP = 'claudes-office';
export const VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, '.claude-plugin', 'plugin.json'), 'utf8')).version;

// hooks/hooks.json holds the address Claude Code reports to, so it is the one place the port is set.
const hooks = JSON.parse(fs.readFileSync(path.join(ROOT, 'hooks', 'hooks.json'), 'utf8')).hooks;
export const PORT = Number(new URL(hooks.PreToolUse[0].hooks[0].url).port);
export const ADDRESS = `http://localhost:${PORT}`;

/** Sends one request to the office. Resolves to { ours, current, status, body }, or null if nothing answers. */
export function call(method, url, body = null, timeout = 1500) {
  return new Promise(resolve => {
    const req = http.request({ host: '127.0.0.1', port: PORT, path: url, method, timeout, headers: { 'content-type': 'application/json' } }, res => {
      let s = '';
      res.on('data', d => { s += d; }).on('end', () => resolve({ ours: res.headers['x-app'] === APP, current: res.headers['x-app-version'] === VERSION, status: res.statusCode, body: s })).on('error', () => resolve(null));
    });
    req.on('error', () => resolve(null)).on('timeout', () => req.destroy());
    req.end(body);
  });
}

const wait = ms => new Promise(r => setTimeout(r, ms));

/** @returns {Promise<{up:boolean, started:boolean, why?:string}>} */
export async function ensureUp() {
  let r = await call('GET', '/api/health');
  if (r && !r.ours) return { up: false, started: false, why: `another program is using port ${PORT}` };
  if (r?.current) return { up: true, started: false };
  if (r) { await call('POST', '/api/stop'); for (let i = 0; i < 20 && r; i++) { await wait(60); r = await call('GET', '/api/health'); } } // the files here are newer than the office that is running, so swap it
  // Detached, so the office outlives the session (and the hook) that opened it.
  spawn(process.execPath, [path.join(ROOT, 'server', 'server.mjs')], { cwd: ROOT, detached: true, stdio: 'ignore', windowsHide: true }).unref();
  for (let i = 0; i < 50; i++) {
    await wait(100);
    r = await call('GET', '/api/health');
    if (r?.ours) return { up: true, started: true };
  }
  return { up: false, started: false, why: `it didn't start. See ${path.join(DATA, 'error.log')}` };
}
