// The map reader, tried on a tiny map made here: a room, a ramp, one block that can move, two textures and a few entities.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readMap, solids } from '../web/bsp.js';
import { kindOf, readWad } from '../web/wad.js';

const near = (a, b, by = 1e-3) => assert.ok(Math.abs(a - b) <= by, `${a} should be ${b}`), same = (a, b) => a.forEach((v, i) => near(v, b[i]));
const pack = (type, values) => { const size = { f32: 4, i32: 4, i16: 2, u16: 2, u8: 1 }[type], b = Buffer.alloc(values.length * size); values.forEach((v, i) => { if (type === 'f32') b.writeFloatLE(v, i * 4); else if (type === 'i32') b.writeInt32LE(v, i * 4); else if (type === 'u8') b[i] = v; else b.writeUInt16LE(v & 65535, i * 2); }); return b; };
const text = (s, n) => { const b = Buffer.alloc(n); b.write(s, 'latin1'); return b; };
const arrayBuffer = b => b.buffer.slice(b.byteOffset, b.byteOffset + b.length);

/** A 16 by 16 texture: left half colour 1 (red), right half colour 255 (blue, or see-through if its name starts with {). `inside` false leaves only its name and size, as maps do. */
function texture(name, inside = true) {
  const head = [text(name, 16), pack('i32', [16, 16, ...(inside ? [40, 296, 360, 376] : [0, 0, 0, 0])])]; if (!inside) return Buffer.concat(head);
  const picture = n => Buffer.from(Array.from({ length: n * n }, (_, i) => i % n < n / 2 ? 1 : 255)), palette = Buffer.alloc(768); palette.set([200, 10, 20], 3); palette.set([0, 0, 255], 765);
  return Buffer.concat([...head, picture(16), picture(8), picture(4), picture(2), pack('u16', [256]), palette, Buffer.alloc(2)]);
}

const ENTITIES = '{\n"classname" "worldspawn"\n"message" "Tiny"\n"skyname" "desert"\n"wad" "\\half-life\\valve\\Halflife.wad;C:/x/mine.wad;"\n}\n{\n"origin" "-100 50 37"\n"angles" "0 90 0"\n"classname" "info_player_start"\n}\n{\n"classname" "func_door"\n"model" "*1"\n"origin" "0 100 0"\n"targetname" "a}b"\n}\n';
const RAMP = [-0.8, 0, 0.6, -102.4]; // up towards +x, starting at x = 128: too steep to stand on

/** Builds the map. The numbers are the game's units: a room 512 wide and 256 high, and a 64-unit block as model 1. */
function build({ entities = ENTITIES, swap = false, change = () => {} } = {}) {
  const planes = [], nodes = [], clips = [], points = [], edges = [[0, 0]], surfedges = [], faces = [], light = [];
  const plane = p => { planes.push(p); return planes.length - 1; };
  // Every solid thing is a list of planes round it. A tree is then one long chain of questions: in front of any of them means try the next thing, behind them all means solid.
  const walls = [[[0, 0, 1, 0]], [[0, 0, -1, -256]], [[1, 0, 0, -256]], [[-1, 0, 0, -256]], [[0, 1, 0, -256]], [[0, -1, 0, -256]], [RAMP]], block = [[[1, 0, 0, 32], [-1, 0, 0, 32], [0, 1, 0, 32], [0, -1, 0, 32], [0, 0, 1, 64], [0, 0, -1, 0]]];
  const chain = (things, tree, tall, wide, empty, solid) => {
    const first = tree.length, starts = []; let n = first; for (const t of things) { starts.push(n); n += t.length; }
    things.forEach((t, i) => t.forEach((p, k) => tree.push([plane([p[0], p[1], p[2], p[3] + wide * (Math.abs(p[0]) + Math.abs(p[1])) + tall * Math.abs(p[2])]), starts[i + 1] ?? empty, k + 1 < t.length ? tree.length + 1 : solid]))); return first;
  };
  const heads = [walls, block].map(t => [chain(t, nodes, 0, 0, -1, -2), chain(t, clips, 36, 16, -1, -2), chain(t, clips, 18, 16, -1, -2)]); // leaf 0 is empty, leaf 1 solid
  const face = (corners, p, info, lit = true) => { // corners go clockwise seen from the front, as in the game
    const at = points.length, first = surfedges.length; points.push(...corners); corners.forEach((_, i) => { const a = at + i, b = at + (i + 1) % corners.length; edges.push(i % 2 ? [b, a] : [a, b]); surfedges.push(i % 2 ? 1 - edges.length : edges.length - 1); });
    faces.push(Buffer.concat([pack('u16', [plane(p), 0]), pack('i32', [first]), pack('u16', [corners.length, info]), pack('u8', [lit ? 0 : 255, 255, 255, 255]), pack('i32', [lit ? light.length : -1])]));
  };
  face([[-40, -40, 0], [-40, 40, 0], [40, 40, 0], [40, -40, 0]], [0, 0, 1, 0], 0); for (let j = 0; j < 7; j++) for (let i = 0; i < 7; i++) light.push(i * 10, j * 10, 5); // -40 to 40 is dots -3 to 3
  face([[128, -64, 0], [128, 64, 0], [224, 64, 128], [224, -64, 128]], RAMP, 1, false); face([[-32, -32, 64], [-32, 32, 64], [32, 32, 64], [32, -32, 64]], [0, 0, 1, 64], 2, false);
  const pictures = [texture('red'), texture('{hole'), texture('Gone', false)], starts = pictures.map((_, i) => 4 + 12 + pictures.slice(0, i).reduce((s, p) => s + p.length, 0));
  const info = i => Buffer.concat([pack('f32', [1, 0, 0, 0, 0, -1, 0, 0]), pack('i32', [i, 0])]), model = (box, h, first, n) => Buffer.concat([pack('f32', [...box, 0, 0, 0]), pack('i32', [h[0], h[1], h[1], h[2], 0, first, n])]);
  const lumps = {
    entities: Buffer.from(entities + '\0', 'latin1'), planes: Buffer.concat(planes.map(p => Buffer.concat([pack('f32', p), pack('i32', [0])]))), textures: Buffer.concat([pack('i32', [3, ...starts]), ...pictures]), points: pack('f32', points.flat()), seen: Buffer.alloc(0),
    nodes: Buffer.concat(nodes.map(([p, a, b]) => Buffer.concat([pack('i32', [p]), pack('i16', [a, b, 0, 0, 0, 0, 0, 0, 0, 0])]))), texinfo: Buffer.concat([0, 1, 2].map(info)), faces: Buffer.concat(faces), light: Buffer.from(light),
    clips: Buffer.concat(clips.map(([p, a, b]) => Buffer.concat([pack('i32', [p]), pack('i16', [a, b])]))), leaves: Buffer.concat([-1, -2].map(c => Buffer.concat([pack('i32', [c]), Buffer.alloc(24)]))), marks: Buffer.alloc(0), edges: pack('u16', edges.flat()), surfedges: pack('i32', surfedges),
    models: Buffer.concat([model([-256, -256, 0, 256, 256, 256], heads[0], 0, 2), model([-32, -32, 0, 32, 32, 64], heads[1], 2, 1)])
  };
  change(lumps); const list = Object.values(lumps), head = [30]; if (swap) [list[0], list[1]] = [list[1], list[0]]; let at = 124; for (const l of list) { head.push(at, l.length); at += l.length; } return Buffer.concat([pack('i32', head), ...list]);
}
const map = (options, extra) => readMap(arrayBuffer(build(options)), extra);
const wad = () => { const t = texture('GONE'); return arrayBuffer(Buffer.concat([Buffer.from('WAD3'), pack('i32', [1, 12 + t.length]), t, pack('i32', [12, t.length, t.length]), Buffer.from([0x43, 0, 0, 0]), text('GONE', 16)])); };

test('reads the map: titles, entities, and points turned to our way up', () => {
  const m = map(); assert.equal(m.kind, 'cs16'); assert.equal(m.title, 'Tiny'); assert.equal(m.sky, 'desert'); assert.deepEqual(m.wads, ['halflife.wad', 'mine.wad']);
  const [, start, door] = m.entities; same(start.origin, [-2.5, 0.925, -1.25]); near(start.yaw, 0); assert.equal(start.model, undefined); assert.equal(door.model, 1); assert.equal(door.targetname, 'a}b'); same(door.origin, [0, 0, -2.5]);
  same(m.models[0].min, [-6.4, 0, -6.4]); same(m.models[0].max, [6.4, 6.4, 6.4]); same(m.models[1].max, [0.8, 1.6, 0.8]);
});

test('surfaces face the right way, and textures and light sit where they should', () => {
  const m = map(), [floor, ramp] = m.models[0].faces, top = m.models[1].faces[0]; same(floor.normal, [0, 1, 0]); same(ramp.normal, [-0.8, 0.6, 0]);
  for (const f of [floor, ramp, top]) { const p = i => [...f.positions.slice(i * 3, i * 3 + 3)], [a, b, c] = [...f.indices.slice(0, 3)].map(p), u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]); assert.ok(f.normal[0] * (u[1] * w[2] - u[2] * w[1]) + f.normal[1] * (u[2] * w[0] - u[0] * w[2]) + f.normal[2] * (u[0] * w[1] - u[1] * w[0]) > 0, 'anticlockwise from the front'); }
  const { width, height, rgba } = m.light;
  for (let i = 0; i < 4; i++) {
    const x = floor.positions[i * 3] * 40, z = floor.positions[i * 3 + 2] * 40; same([floor.uvs[i * 2], floor.uvs[i * 2 + 1]], [x / 16, z / 16]);
    // The light grows by 10 a dot along x and along our z, a dot is 16 units, and it is smoothed between dots.
    const s = floor.lightUvs[i * 2] * width - 0.5, t = floor.lightUvs[i * 2 + 1] * height - 0.5, i0 = Math.floor(s + 1e-3), j0 = Math.floor(t + 1e-3), dot = (i, j, c) => rgba[(j * width + i) * 4 + c], mix = (a, b, k) => a + (b - a) * k;
    near(mix(dot(i0, j0, 0), dot(i0 + 1, j0, 0), s - i0), (x / 16 + 3) * 10, 0.01); near(mix(dot(i0, j0, 1), dot(i0, j0 + 1, 1), t - j0), (z / 16 + 3) * 10, 0.01); assert.equal(dot(i0, j0, 2), 5);
  }
});

test('textures come from the map, then from the WADs, and otherwise a stand-in is used and listed', () => {
  const m = map(), [red, hole, gone] = m.textures; assert.deepEqual([...red.rgba.slice(0, 4)], [200, 10, 20, 255]); assert.deepEqual([...red.rgba.slice(60, 64)], [0, 0, 255, 255]);
  assert.equal(hole.clear, 'cutout'); assert.deepEqual([...hole.rgba.slice(60, 64)], [200, 10, 20, 0]); assert.equal(gone.missing, true); assert.equal(gone.rgba.length, gone.width * gone.height * 4); assert.deepEqual(m.missing, ['Gone']);
  const full = map({}, { wads: [{ name: 'bad.wad', buffer: new ArrayBuffer(3) }, { name: 'a.wad', buffer: wad() }] }); assert.deepEqual(full.missing, []); assert.equal(full.textures[2].width, 16); assert.equal(full.textures[2].missing, false); assert.ok(readWad(wad()).has('gone'));
  assert.deepEqual(['!lava', 'SKY', '{fence', 'AAATRIGGER', 'NULL', 'clip', 'clipboard', 'brick'].map(kindOf), ['water', 'sky', 'cutout', 'hidden', 'hidden', 'hidden', 'none', 'none']);
});

test('you stop at the floor, the wall and the ramp just as in the game: a hair away', () => {
  const m = map(), hair = 0.03125 / 40, fall = m.trace(0, [-2.5, 1, 0], [-2.5, -1, 0]); near(1 - 2 * fall.t, hair, 1e-6); same(fall.n, [0, 1, 0]);
  const wall = m.trace(0, [-2.5, 1, 0], [-10, 1, 0]); near(-2.5 - 7.5 * wall.t, -6 + hair, 1e-6); same(wall.n, [1, 0, 0]); const north = m.trace(0, [-2.5, 1, 0], [-2.5, 1, -10]); near(-10 * north.t, -6 + hair, 1e-6); same(north.n, [0, 0, 1]);
  const ramp = m.trace(0, [-2.5, 1, 0], [6, 1, 0]), x = (-2.5 + 8.5 * ramp.t) * 40; same(ramp.n, [-0.8, 0.6, 0]); near(-0.8 * x + 0.6 * 76, RAMP[3] + 16 * 0.8 + 36 * 0.6 + 0.03125, 1e-3);
  assert.deepEqual(m.trace(0, [-2.5, 1, 0], [-1, 1, 0]), { t: 1, n: null, stuck: false }); assert.deepEqual(m.trace(0, [-2.5, -0.5, 0], [-2.5, 3, 0]), { t: 0, n: null, stuck: true });
  near(m.trace(0, [-2.5, 1, 0], [-2.5, 9, 0]).t, (3.6 - hair) / 8, 1e-6); near(m.trace(0, [-2.5, 1, 0], [-2.5, 9, 0], true).t, (4.5 - hair) / 8, 1e-6); // the ceiling is 6.4 up: 1.8 for you standing, 0.9 crouched
});

test('the moving block has its own collision, and knows when you are in it', () => {
  const m = map(), h = m.trace(1, [0, 3, 0], [0, 0, 0]); near(3 - 3 * h.t, 1.6 + 0.03125 / 40, 1e-6); same(h.n, [0, 1, 0]); assert.equal(m.trace(1, [5, 3, 0], [5, 0, 0]).t, 1); assert.equal(m.trace(99, [0, 3, 0], [0, 0, 0]).t, 1);
  assert.equal(m.touches(1, [1.1, 0.5, 0]), true); assert.equal(m.touches(1, [1.3, 0.5, 0]), false); assert.equal(m.touches(1, [0, 1.59, 0]), true); assert.equal(m.touches(1, [0, 1.61, 0]), false); assert.equal(m.touches(1, [0, -1.5, 0]), true); assert.equal(m.touches(1, [0, -1.5, 0], true), false);
  assert.equal(m.contents([0, 1, 0]), 'empty'); assert.equal(m.contents([0, -0.1, 0]), 'solid'); assert.equal(m.contents([5, 0.5, 0]), 'solid'); assert.equal(m.contents([0, 1, 0], 1), 'solid');
});

test('a map can be posted from a worker, and its collision made again on the other side', () => {
  const m = map(), sent = structuredClone(m); assert.equal(sent.trace, undefined); Object.assign(sent, solids(sent.solid)); assert.deepEqual(sent.trace(0, [-2.5, 1, 0], [6, 1, 0]), m.trace(0, [-2.5, 1, 0], [6, 1, 0])); assert.equal(sent.contents([0, -0.1, 0]), 'solid');
});

test('odd entity text and swapped parts are taken in stride', () => {
  assert.equal(map({ swap: true }).title, 'Tiny');
  const m = map({ entities: '// made by hand\n{ classname worldspawn "message" "caf\xe9 {1}" }\n}\n{ "classname" "light" "origin" "1 2" "__proto__" "x"\n{ "classname" "func_wall" "model" "*77" "angle" "-1" }\n{}\n{ "classname" "info_player_start" "origin" " 40  0 80 " "angle" "180" "target' });
  assert.deepEqual(m.entities.map(e => e.classname), ['worldspawn', 'light', 'func_wall', 'info_player_start']); assert.equal(m.title, 'caf\xe9 {1}'); assert.equal(m.entities[1].origin, undefined); assert.equal(m.entities[2].model, undefined); assert.equal(m.entities[2].yaw, undefined); same(m.entities[3].origin, [1, 2, 0]); near(m.entities[3].yaw, Math.PI / 2);
  assert.deepEqual(map({ entities: '{' }).entities, []);
});

const refuses = (buffer, why) => { const t = performance.now(); assert.throws(() => readMap(arrayBuffer(buffer)), e => e.constructor === Error && /^This .*\.$/.test(e.message) && (!why || why.test(e.message))); assert.ok(performance.now() - t < 500, 'said so quickly'); };

test('damaged and foreign files are refused in plain words', () => {
  const good = build(); for (const n of [0, 3, 50, 123, 124, 500, good.length >> 1, good.length - 1]) refuses(good.subarray(0, n));
  refuses(Buffer.from('VBSP' + ' '.repeat(200)), /Source/); refuses(Buffer.from('IBSP' + ' '.repeat(200)), /Quake/); refuses(Buffer.from('<!DOCTYPE html>'.repeat(20)), /not a Counter-Strike/);
  for (let i = 0; i < 15; i++) for (const [k, v] of [[0, 0x7fffffff], [4, 0x7fffffff], [0, -8], [4, -4]]) { const b = Buffer.from(good); b.writeInt32LE(v, 4 + i * 8 + k); refuses(b, /damaged/); }
  const bad = (change, why = /damaged/) => refuses(build({ change }), why);
  bad(l => l.clips.writeInt16LE(0, 8 + 4), /circle/); bad(l => l.nodes.writeInt16LE(0, 24 * 3 + 6), /circle/); bad(l => l.nodes.writeInt16LE(900, 4)); bad(l => l.nodes.writeInt16LE(-900, 4)); bad(l => l.clips.writeInt16LE(900, 4)); bad(l => l.clips.writeInt32LE(-1, 0));
  bad(l => l.planes.writeFloatLE(NaN, 0)); bad(l => l.planes.writeFloatLE(0, 8)); bad(l => l.points.writeFloatLE(Infinity, 0)); bad(l => l.textures.writeInt32LE(0x7fffffff, 0)); bad(l => l.textures.writeInt32LE(0x7ffffff, 4));
  bad(l => l.models.writeInt32LE(0x7fffffff, 60)); bad(l => l.models.writeInt32LE(-5, 56)); bad(l => l.models.writeInt32LE(9999, 36)); bad(l => l.models.writeInt32LE(9999, 40), /fall/); bad(l => l.faces.writeUInt16LE(65535, 8)); bad(l => l.faces.writeInt32LE(9999, 4)); bad(l => l.surfedges.writeInt32LE(-0x80000000, 0)); bad(l => l.edges.writeUInt16LE(9999, 4)); bad(l => { l.models = Buffer.alloc(0); });
  // A tree so deep that walking it would never end well.
  bad(l => { const n = 20000; l.clips = Buffer.concat(Array.from({ length: n }, (_, i) => Buffer.concat([pack('i32', [0]), pack('i16', [i + 1 < n ? i + 1 : -1, -1])]))); }, /deep/);
});

test('whatever is wrong with a file, it is either read or refused, and never hangs', () => {
  const good = build(); let seed = 7; const random = n => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n, start = performance.now(); let read = 0;
  for (let i = 0; i < 1500; i++) {
    const b = Buffer.from(good); for (let k = 0; k <= random(4); k++) b[4 + random(b.length - 4)] = random(3) ? random(256) : 255;
    try { const m = readMap(arrayBuffer(b)); read++; for (const to of [[6, 1, 0], [-2.5, -3, 5]]) m.trace(0, [-2.5, 1, 0], to); m.contents([1, 1, 1]); } catch (e) { assert.ok(e.constructor === Error && /^This /.test(e.message), e.stack); }
  }
  assert.ok(read > 100); assert.ok(performance.now() - start < 15000);
});
