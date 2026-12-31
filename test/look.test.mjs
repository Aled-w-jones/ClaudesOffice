// What the Consultant may and may not see. Run with: npm test
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { LIMITS, TOOLS, answer, boardText, called, hide, isPrivate, mayOpen, reader } from '../server/look.mjs';

const LOOK = fileURLToPath(new URL('../server/look.mjs', import.meta.url)), PEM = `-----BEGIN RSA ${'PRIVATE'} KEY-----\nMIIabc\nxyz\n-----END RSA ${'PRIVATE'} KEY-----`;
function shop(t) {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'look-'))), root = path.join(dir, 'shop'), put = (f, s) => { const full = path.join(dir, f); fs.mkdirSync(path.dirname(full), { recursive: true }); fs.writeFileSync(full, s); };
  put('shop/src/basket.js', 'export const total = 3;\nconst apiKey = "abcd1234efgh";\n// The Basket\n'); put('shop/.env', 'SHOUT=hunter2'); put('shop/config/secrets.json', '{"a":"hunter2"}'); put('shop/.git/config', 'hunter2'); put('shop/keys/site.pem', PEM); put('shop/settings.ini', 'name = Shop\npassword = hunter2\n');
  put('shop/node_modules/x/index.js', 'basket'); put('shop/pic.png', Buffer.from([1, 0, 2])); put('shop/notes.txt', `${PEM}\nafter`); put('shop-old/file.txt', 'hunter2'); put('outside.txt', 'hunter2'); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return { dir, root, put, r: reader([{ name: 'shop', root }]) };
}
const no = (fn, why = /./) => assert.throws(fn, err => err.constructor.name === 'No' && why.test(err.message));

test('he can list, search and read', t => {
  const { r } = shop(t), all = r.list_files({ project: 'shop' }); assert.match(all, /^src\/basket\.js$/m); assert.match(all, /node_modules\/ \(not shown\)/); for (const s of ['.env', 'secrets', '.git', 'site.pem']) assert.ok(!all.includes(s), s);
  assert.equal(r.search({ project: 'shop', text: 'basket' }), 'src/basket.js:3: // The Basket'); assert.match(r.read_file({ project: 'shop', path: 'src/basket.js' }), /^1\texport const total = 3;\n2\tconst apiKey = "\[hidden\]";/); assert.match(r.read_file({ project: 'shop', path: './src\\basket.js'.replace('\\', path.sep), from: 3, lines: 1 }), /^3\t\/\/ The Basket\n\(Lines 3 to 3 of 4/);
});
test('private files stay closed, however they are asked for', t => {
  const { r } = shop(t); for (const p of ['.env', './.env', 'src/../.env', 'config/secrets.json', '.git/config', 'keys/site.pem', '.ENV', '.env.', '.env ', '.env::$DATA', 'src/./../.env']) no(() => r.read_file({ project: 'shop', path: p }));
  for (const text of ['hunter2', 'MIIabc']) assert.equal(r.search({ project: 'shop', text }), 'Not found.', text); for (const folder of ['.git', 'config/secrets.json']) no(() => r.search({ project: 'shop', text: 'hunter2', folder }));
});
test('there is no way out of the project', t => {
  const { r, dir, root } = shop(t); for (const p of ['../outside.txt', '..\\outside.txt', path.join(dir, 'outside.txt'), '/etc/passwd', '\\\\server\\share', '~/x', 'src/../../shop-old/file.txt', '../shop-old/file.txt', 'C:outside.txt', 'a\0b']) no(() => r.read_file({ project: 'shop', path: p }));
  fs.symlinkSync(dir, path.join(root, 'way-out'), 'junction'); no(() => r.read_file({ project: 'shop', path: 'way-out/outside.txt' }), /outside/); no(() => r.list_files({ project: 'shop', folder: 'way-out' }), /outside/); assert.equal(r.search({ project: 'shop', text: 'hunter2' }), 'Not found.'); fs.symlinkSync(path.join(root, '.git'), path.join(root, 'plain'), 'junction'); no(() => r.read_file({ project: 'shop', path: 'plain/config' }), /private/);
  no(() => r.read_file({ project: 'bank', path: 'x' }), /no open project/); no(() => r.read_file({ project: 'shop', path: 'pic.png' }), /text/);
});
test('things that look like passwords and keys are hidden, and lines keep their numbers', t => {
  const { r } = shop(t); assert.match(r.read_file({ project: 'shop', path: 'settings.ini' }), /2\tpassword = \[hidden\]/); assert.match(r.read_file({ project: 'shop', path: 'notes.txt', from: 5, lines: 1 }), /^5\tafter/); assert.ok(!r.read_file({ project: 'shop', path: 'notes.txt', from: 2, lines: 2 }).includes('xyz'));
  for (const s of [`sk-${'ant-api03-abcdefghijkl'}`, `ghp_${'a'.repeat(36)}`, `AKIA${'A'.repeat(16)}`, `eyJhbGciOiJIUzI1NiJ9.${'a'.repeat(20)}.${'b'.repeat(20)}`, 'Authorization: Bearer abcdefghijklmnop', 'postgres://me:hunter2@db/x', '{"DB_PASSWORD": "hunter2"}', "clientSecret: 'hunter2'"]) { const h = hide(s, true); assert.match(h, /\[hidden\]/, s); assert.ok(!/hunter2|abcdefghijkl|a{16}|A{16}/.test(h), h); }
  for (const s of ['const token = readToken(x);', 'if (password === typed) go();', 'const keys = ["a", "b"];']) assert.equal(hide(s, true), s);
});
test('which names are private', () => {
  for (const p of ['.env.local', 'a/.ssh/config', 'id_rsa.pub', 'x.key', 'my passwords.txt', 'api_keys.csv', 'aws-credentials', 'secrets/readme.md', 'terraform.tfvars', '.npmrc', 'data.sqlite', 'token.json']) assert.ok(isPrivate(p), p);
  for (const p of ['src/password-reset.js', 'tokens.css', 'keyboard.js', 'monkey.txt', 'environment.md', 'package.json', 'design/tokenizer.py', '']) assert.ok(!isPrivate(p), p);
});
test('a drive, your home folder and anything above it are never a project', t => { const { dir, root } = shop(t); assert.ok(mayOpen(root)); for (const p of [path.parse(dir).root, os.homedir(), path.dirname(os.homedir()), path.join(root, '.git'), path.join(dir, 'gone'), 'shop', '']) assert.ok(!mayOpen(p), p); assert.ok(!mayOpen(dir, root), 'above home'); });
test('big files, long lines and too many goes are held back', t => {
  const { r, put } = shop(t); put('shop/big.txt', 'x'.repeat(LIMITS.file + 1)); no(() => r.read_file({ project: 'shop', path: 'big.txt' }), /too big/); put('shop/long.txt', `${'y'.repeat(1000)}\n`.repeat(900)); const s = r.read_file({ project: 'shop', path: 'long.txt' }); assert.ok(s.length < LIMITS.chars + 1000); assert.match(s, /Ask again with from/);
  const state = { goes: LIMITS.goes }; assert.equal(answer({ id: 1, method: 'tools/call', params: { name: 'list_files', arguments: { project: 'shop' } } }, r, state).result.isError, true);
});
test('there is nothing in it that could change a file or run one', () => { assert.deepEqual(TOOLS.map(t => t.name), ['list_files', 'search', 'read_file', 'read_board']); const s = fs.readFileSync(LOOK, 'utf8'); assert.ok(!/child_process|\b(write|append|rm|unlink|rename|mkdir|copy|cp|chmod|truncate)(File)?(Sync)?\(|node:(http|net|vm)|fetch\(|eval\(|import\(/.test(s.replaceAll('process.stdout.write(', ''))); for (const name of ['constructor', 'toString', 'write_file']) assert.ok(answer({ id: 1, method: 'tools/call', params: { name } }, {}).error); });
test('it talks as the Claude program expects', async t => {
  const { root } = shop(t), child = spawn(process.execPath, [LOOK], { env: { ...process.env, OFFICE_PROJECTS: JSON.stringify([{ name: 'shop', root }, { name: 'home', root: os.homedir() }]) }, stdio: ['pipe', 'pipe', 'inherit'] }); let out = ''; child.stdout.setEncoding('utf8').on('data', d => { out += d; });
  const send = m => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`); send({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }); send({ method: 'notifications/initialized' }); send({ id: 2, method: 'tools/list' }); send({ id: 3, method: 'tools/call', params: { name: 'read_file', arguments: { project: 'shop', path: '.env' } } }); send({ id: 4, method: 'tools/call', params: { name: 'list_files', arguments: { project: 'home' } } }); child.stdin.end(); await new Promise(r => child.on('close', r));
  const [a, b, c, d, ...rest] = out.trim().split('\n').map(l => JSON.parse(l)); assert.equal(rest.length, 0); assert.equal(a.result.serverInfo.name, 'office'); assert.equal(b.result.tools.length, 4); assert.equal(c.result.isError, true); assert.match(d.result.content[0].text, /no open project/);
});

test('he can read a drawing board, but only one he was given, and never change it', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'board-')), file = path.join(dir, 'b.json'), b = { ideas: [{ id: 'i1', title: 'Basket', text: 'A basket.\nThe token = "abcdef123456"', state: 'sorted' }, { id: 'i2', title: 'Odd', text: '?', state: 'unsorted', question: 'Which page?' }], tasks: [{ id: 't1', idea: 'i1', title: 'Add a basket', kind: 'feature', who: 'claude', done: 'It adds up', after: [], state: 'ready' }, { id: 't2', idea: 'i1', title: 'Pick a colour', kind: 'chore', who: 'you', done: '', after: ['t1'], blocked: 'no paint', state: 'ideas' }] };
  fs.writeFileSync(file, JSON.stringify(b)); const before = fs.readFileSync(file, 'utf8'), t = reader([], undefined, [{ name: 'shop', file }]), all = t.read_board({ project: 'shop' });
  assert.match(all, /Ready: 1\n- t1: Add a basket \(feature; for Claude; from i1\)\n {2}Done when: It adds up/); assert.match(all, /t2: Pick a colour \(chore; for the user; from i1; waits for t1; blocked: no paint\)/); assert.match(all, /i2: Odd \(couldn’t be sorted. Question: Which page\?\)/);
  const one = t.read_board({ project: 'shop', idea: 'i1' }); assert.match(one, /^Basket\n\nA basket\./); assert.ok(!one.includes('abcdef123456')); assert.throws(() => t.read_board({ project: 'other' })); assert.throws(() => t.read_board({ project: 'shop', idea: 'i9' })); assert.equal(fs.readFileSync(file, 'utf8'), before); fs.rmSync(dir, { recursive: true });
});
test('the master board says which ideas are started, and never where a folder is', () => {
  const root = 'C:\\Code\\secret-place', b = { id: 'new', ideas: [{ id: 'i1', title: 'A shop', text: 'Sell bread.', note: 'Sell bread. And a game.', state: 'sorted', started: { board: 'abc', idea: 'i1', name: 'bread\nshop', root, t: 1 } }, { id: 'i2', title: 'A game', text: 'A game.', state: 'check' }, { id: 'i3', title: 'Old', text: 'x', state: 'moved' }], tasks: [{ id: 't1', idea: 'i2', title: 'Draw it', kind: 'feature', who: 'claude', done: '', after: [], state: 'ideas' }] };
  const all = boardText(b); assert.match(all, /^Ideas, and the projects they became/); assert.match(all, /- i1: A shop \(started as the project bread shop\)/); assert.match(all, /- i2: A game \(an idea, not started yet; has suggestions/); assert.match(all, /haven’t been started:\nIdeas .*: 1\n- t1: Draw it/); assert.ok(!all.includes('i3'));
  const one = boardText(b, 'i1'); assert.match(one, /^A shop\n\(started as the project bread shop\. Its tasks are on that project’s own board\.\)\n\nSell bread\./); assert.match(one, /The whole note it was cut from:\n\nSell bread\. And a game\.$/); for (const s of [all, one]) assert.ok(!/secret-place|abc/.test(s)); assert.equal(boardText({ id: 'new', ideas: [], tasks: [] }), 'Nothing on it yet.');
});
test('a board is found by its full name, and never guessed', () => {
  const all = [['Master board', 'Master board'], ['shop / Main', 'shop'], ['shop / "Big" one', 'shop'], ['bank / Main', 'bank'], ['Cafe', 'Cafe'], ['cafe (2)', 'cafe (2)']].map(([name, project]) => ({ name, project, file: 'nowhere.json' })), at = s => called(all, s).at?.name, among = s => called(all, s).among.map(b => b.name);
  assert.equal(at('SHOP / main'), 'shop / Main'); assert.equal(at("shop / 'Big' one"), 'shop / "Big" one'); assert.equal(at('bank / Main'), 'bank / Main'); assert.equal(at('master board'), 'Master board'); assert.equal(at('cafe'), 'Cafe'); for (const s of ['Main', '', undefined, 'nowhere']) assert.deepEqual(called(all, s), { at: null, among: [] });
  assert.equal(at('shop'), undefined); assert.deepEqual(among('Shop'), ['shop / Main', 'shop / "Big" one']); assert.equal(at('bank'), undefined, 'only full names'); assert.deepEqual(called([...all, { name: 'Shop', project: 'Shop' }], 'shop').at, null, 'another project with nearly that name is no answer');
  assert.throws(() => reader([], undefined, all).read_board({ project: 'shop' }), /Which board\?.*shop \/ Main; shop/);
});
