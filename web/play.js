// The bunnyhop and surf rooms: draws a map, moves you round it with Counter-Strike's rules (mover.js), and keeps the clock.
// A map is only loaded when you walk in, so a broken one can't stop the office opening.
// There are two sorts: our own two, made of blocks, and ones you have downloaded ('map:<id>'), which bsp.js reads, entities.js runs and mapmesh.js draws.
import * as THREE from './vendor/three.min.js';
import { BODY, EYE, Mover, TICK, U, touches } from './mover.js';

const FOV = 75, FAR = 1500, OFFICE_EYE = 2.05, LATE = 0.1; // LATE: the most time to catch up on after a stall, and how early you may tap jump
const HOME = 1.2, MOST = 256 * 1024 * 1024, PATIENCE = 60_000; // downloaded maps: how far from the spawn the clock starts, the most to load, and how long to wait for a map to be read
const ZONES = { start: '#2fae66', checkpoint: '#2f7fe0', finish: '#f2b632' };
const SHORTCUTS = /^(Key[VFHTG]|Digit[1-9])$/; // the office's own keys, which would whisk you off in the middle of a jump
const CSS = `
body.playing :is(#pass, #tools, #hint, #speed, #cross, #said, #empty) { display: none !important; }
body.playing #alert { top: 128px; }
#play { position: fixed; inset: 0; pointer-events: none; color: #fff; font-variant-numeric: tabular-nums; }
#play > *, #play-word { position: absolute; margin: 0; border-radius: 12px; background: rgba(14, 26, 30, .74); color: #fff; }
#play .map { left: 16px; top: 16px; max-width: 290px; padding: 10px 16px 12px; font-size: 14px; }
#play .map h2 { font: 27px/1.1 "Patrick Hand", "Segoe Print", cursive; margin-bottom: 4px; }
#play .map p { margin-top: 5px; }
#play .map kbd { margin: 0 2px 0 0; background: #fff; color: #16282d; }
#play .clock { left: 50%; top: 16px; transform: translateX(-50%); min-width: 170px; padding: 8px 18px 9px; text-align: center; }
#play .clock b { display: block; font-size: 34px; line-height: 1.1; }
#play .clock small { font-size: 14px; color: #d3dedd; }
#play .clock.done b { color: #ffd25e; }
#play .fast { left: 50%; bottom: 20px; transform: translateX(-50%); min-width: 150px; padding: 6px 20px 9px; text-align: center; }
#play .fast b { display: block; font-size: 54px; line-height: 1; }
#play .fast small { font-size: 14px; color: #d3dedd; }
#play .clock small.used { color: #ffd25e; }
#play .load { left: 50%; top: 34%; transform: translateX(-50%); box-sizing: border-box; width: 380px; max-width: calc(100vw - 32px); padding: 16px 22px 18px; background: rgba(14, 26, 30, .92); font-size: 16px; }
#play .load h2 { font: 30px/1.1 "Patrick Hand", "Segoe Print", cursive; margin-bottom: 6px; overflow-wrap: anywhere; }
#play .load p { margin-top: 8px; }
#play .load progress { display: block; width: 100%; margin-top: 12px; accent-color: #2fae66; }
#play .load kbd { margin-right: 6px; background: #fff; color: #16282d; }
#play .load .files { display: grid; gap: 7px; max-height: 40vh; margin-top: 12px; overflow-y: auto; pointer-events: auto; }
#play .load .files button { position: static; border-radius: 9px; text-align: left; overflow-wrap: anywhere; }
#play .map h2, #play .map p { overflow-wrap: anywhere; }
#play button { right: 16px; top: 16px; padding: 9px 15px; border: 0; background: #fff; color: #16282d; box-shadow: 0 4px 14px rgba(16, 40, 45, .3); pointer-events: auto; }
#play button:hover { background: #e4eeec; }
#play .look { right: 16px; bottom: 20px; padding: 7px 14px; font-size: 14px; }
#play .look span { display: none; }
[data-look="looking"] #play .looking, [data-look="free"] #play .free, [data-look="off"] #play .off, [data-look="drag"] #play .drag { display: inline; }
#play-word { position: fixed; left: 50%; top: 30%; transform: translateX(-50%); width: max-content; max-width: calc(100vw - 32px); padding: 10px 22px; font-size: 22px; text-align: center; pointer-events: none; }
@media (max-width: 860px) { #play .map { top: 70px; max-width: 200px; } #play .look { display: none; } }
`;

const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const time = s => { const c = Math.floor(s * 100 + 1e-6); return `${Math.floor(c / 6000)}:${String(Math.floor(c / 100) % 60).padStart(2, '0')}.${String(c % 100).padStart(2, '0')}`; };
const kbd = k => el('kbd', { textContent: k });
/** Something went wrong, in words the user can read. */
class Trouble extends Error {}
/** Lets the page draw a frame. */
const breathe = () => new Promise(r => setTimeout(r));
const write = (e, text) => { if (e.textContent !== text) e.textContent = text; };
/** A colour just as the map wrote it, untouched by three.js's lighting sums. */
const plain = c => { const k = new THREE.Color(); return typeof c === 'number' ? k.setHex(c, THREE.LinearSRGBColorSpace) : k.setStyle(c || '#9fb0b5', THREE.LinearSRGBColorSpace); };

// One material for the whole map: flat colours, a line every metre and a stronger one every five, fading into the sky.
const VERTEX = `attribute vec2 grid; attribute vec3 tint; varying vec2 vGrid; varying vec3 vTint; varying float vAway;
void main() { vGrid = grid; vTint = tint; vec4 p = modelViewMatrix * vec4(position, 1.0); vAway = length(p.xyz); gl_Position = projectionMatrix * p; }`;
const FRAGMENT = `uniform vec3 sky; uniform float haze; varying vec2 vGrid; varying vec3 vTint; varying float vAway;
float lines(vec2 g, float thick) { vec2 w = max(fwidth(g), vec2(1e-5)), d = abs(fract(g - 0.5) - 0.5), on = (1.0 - smoothstep(w * thick * 0.5, w * (thick * 0.5 + 1.0), d)) * (1.0 - smoothstep(0.12, 0.4, w)); return max(on.x, on.y); }
void main() {
  float line = max(lines(vGrid, 0.4) * 0.35, lines(vGrid / 5.0, 1.2) * 0.8), light = dot(vTint, vec3(0.3, 0.59, 0.11));
  vec3 c = mix(vTint, light > 0.4 ? vTint * 0.62 : vTint + 0.24, line);
  float f = vAway / haze; gl_FragColor = vec4(mix(c, sky, 1.0 - exp(-f * f)), 1.0);
}`;

/** Every face of the map as one mesh, plus its edges. The grid runs along each slope and straight down it, so you can see which way it falls. */
function draw(map) {
  const pos = [], grid = [], tint = [], edges = [], n = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  for (const { faces, look = {} } of map.blocks) {
    const color = plain(look.color);
    for (const f of faces) {
      n.set(0, 0, 0); f.forEach((u, i) => { const v = f[(i + 1) % f.length]; n.x += (u[1] - v[1]) * (u[2] + v[2]); n.y += (u[2] - v[2]) * (u[0] + v[0]); n.z += (u[0] - v[0]) * (u[1] + v[1]); edges.push(...u, ...v); }); n.normalize();
      if (Math.abs(n.y) > 0.999) { a.set(1, 0, 0); b.set(0, 0, 1); } else { a.crossVectors(up, n).normalize(); b.crossVectors(n, a); }
      const lit = look.glow ? 1.1 : 0.74 + 0.22 * n.y + 0.09 * n.x + 0.05 * n.z;
      for (let i = 1; i < f.length - 1; i++) for (const q of [f[0], f[i], f[i + 1]]) { pos.push(...q); p.fromArray(q); grid.push(p.dot(a), p.dot(b)); tint.push(color.r * lit, color.g * lit, color.b * lit); }
    }
  }
  const scene = new THREE.Scene(), sky = map.sky || '#aac6d8', put = (o, order = 0) => { o.renderOrder = order; o.frustumCulled = false; o.matrixAutoUpdate = false; o.updateMatrix(); scene.add(o); }, shape = (points, more = {}) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3)); for (const [name, [list, size]] of Object.entries(more)) g.setAttribute(name, new THREE.Float32BufferAttribute(list, size)); return g; };
  scene.background = new THREE.Color(sky);
  put(new THREE.Mesh(shape(pos, { grid: [grid, 2], tint: [tint, 3] }), new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: { sky: { value: plain(sky) }, haze: { value: map.haze || 420 } }, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })));
  put(new THREE.LineSegments(shape(edges), new THREE.LineBasicMaterial({ color: '#0d1b20', transparent: true, opacity: 0.45, toneMapped: false })));
  for (const z of map.zones) {
    if (!ZONES[z.type]) continue; const size = z.max.map((v, i) => v - z.min[i]), g = new THREE.BoxGeometry(...size).translate(...z.min.map((v, i) => v + size[i] / 2)), color = ZONES[z.type];
    put(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.26, depthWrite: false, toneMapped: false })), 1); put(new THREE.LineSegments(new THREE.EdgesGeometry(g), new THREE.LineBasicMaterial({ color, toneMapped: false })), 2);
  }
  return scene;
}

export class Play {
  constructor({ walk, camera, renderer, go }) {
    Object.assign(this, { walk, camera, renderer, go, on: false, map: null, mover: null, scene: null, hud: null });
    this.maps = { bhop: () => import('./bhop.js'), surf: () => import('./surf.js') };
    addEventListener('keydown', e => this.press(e), true); // before the office hears it
    this.held = new Set(); addEventListener('keyup', e => this.held.delete(e.code)); addEventListener('blur', () => this.held.clear());
    this.word = el('p', { id: 'play-word', hidden: true }); this.word.setAttribute('role', 'status');
  }

  /** Reading something, or typing: the map waits. */
  get paused() { return document.hidden || !!document.querySelector('dialog[open], #talk:not([hidden])'); }

  // ---------------------------------------------------------------- in and out

  async enter(id, back, file) {
    const own = /^map:(.+)$/.exec(id)?.[1]; if (this.on || (!own && !this.maps[id]) || !this.renderer) return;
    const { walk, camera } = this, visit = this.visit = {}; if (!this.style) { this.style = el('style', { textContent: CSS }); document.head.append(this.style); document.body.append(this.word); }
    Object.assign(this, { on: true, back, office: { fov: camera.fov, far: camera.far, pick: walk.onPick } }); walk.game = this; walk.onPick = () => false; walk.dom.style.cursor = ''; // clicks belong to the map now
    walk.trip = null; walk.keys.clear(); this.home(); document.body.classList.add('playing'); walk.dom.focus({ preventScroll: true }); this.say(''); if (own) { await this.fetchMap(own, file, visit); return; }
    try {
      const map = (await this.maps[id]()).default; if (this.visit !== visit) return; // you left before it had loaded
      this.map = map; this.mover = new Mover(map.blocks, { air: map.air }); this.scene = draw(map); this.build(); this.lens(); this.restart();
    } catch (e) { console.error(e); if (this.visit !== visit) return; this.leave(); this.say('This room is shut. Its map wouldn’t load.', 5); }
  }

  /** Stands you in the corridor, outside the door, so that nothing which happens next can walk you back in. */
  home() { const { walk, back } = this; walk.pos.set(back.x, back.y ?? OFFICE_EYE, back.z); walk.vel.set(0, 0, 0); Object.assign(walk, { feet: 0, vy: 0, grounded: true, floating: true, hops: 0, peak: 0, viewing: null }); }

  /** Back to the office. `goBack` is false when you are being sent somewhere else in it, by walk.visit. */
  leave(goBack = true) {
    if (!this.on) return; const { walk, camera, office, back, visit: visit0 } = this; this.on = false; this.visit = null; walk.game = null; walk.onPick = office.pick;
    visit0?.stop?.abort(); visit0?.reader?.terminate(); this.mesh?.dispose();
    camera.fov = office.fov; camera.far = office.far; camera.updateProjectionMatrix(); walk.keys.clear(); this.home(); walk.yaw = back.yaw || 0; walk.pitch = back.pitch || 0;
    this.hud?.root.remove(); document.body.classList.remove('playing'); this.say('');
    this.scene?.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); Object.assign(this, { hud: null, scene: null, mover: null, map: null, mesh: null, things: null, saved: null, pick: null });
    if (goBack) { walk.visit(back); walk.dom.focus({ preventScroll: true }); this.after?.(); } // `after` takes you back to the white room you came from
  }

  // ---------------------------------------------------------------- downloaded maps

  /** Gets a downloaded map ready: its files, what is in them, its rules and its picture. You can leave at any point, and anything that goes wrong puts you back in the corridor. */
  async fetchMap(id, file, visit) {
    const stop = visit.stop = new AbortController(), here = () => this.visit === visit, gone = () => { if (!here()) throw new Trouble('left'); }; let name = 'The map', mesh = null;
    const title = el('h2', { textContent: 'Opening the map' }), state = el('p', { textContent: 'One moment.' }), bar = el('progress', { max: 1 }), panel = el('div', { className: 'load' }, title, state, bar), root = el('div', { id: 'play' }, panel, el('button', { type: 'button', textContent: 'Back to the maps', onclick: () => this.leave() }));
    state.setAttribute('role', 'status'); bar.setAttribute('aria-label', 'Loading'); panel.append(el('p', {}, kbd('B'), 'back to the maps')); this.hud = { root }; document.body.append(root);
    const get = async (url, what) => { let r; try { r = await fetch(url, { signal: stop.signal }); } catch { gone(); throw new Trouble('The office didn’t answer.'); } if (!r.ok) throw new Trouble(r.status === 404 ? `${what} isn’t here any more. Try installing it again.` : `${what} couldn’t be fetched.`); return r; };
    try {
      const info = await (await get(`/api/maps/${encodeURIComponent(id)}`, 'That map')).json(); gone(); name = String(info.name || id); title.textContent = name;
      const files = info.files || [], can = info.playable?.length ? info.playable : files.filter(f => f.type === 'bsp').map(f => f.name); if (!can.length) throw new Trouble('There is no map in it that I can play.');
      const chosen = can.includes(file) ? file : can.length === 1 ? can[0] : await this.choose(can, state, bar, panel); gone();
      // its files. The wads are extra pictures, and a map can do without them
      const want = files.filter(f => f.name === chosen || f.type === 'wad').sort((a, b) => (b.name === chosen) - (a.name === chosen)); if (!want.length) want.push({ name: chosen, size: 0 });
      const all = want.reduce((s, f) => s + (f.size || 0), 0); if (all > MOST) throw new Trouble('It is too big to open here.');
      let had = 0; const load = async f => {
        const r = await get(`/api/maps/${encodeURIComponent(id)}/file/${encodeURIComponent(f.name)}`, 'That map'), body = r.body.getReader(), parts = []; let size = 0;
        try { for (;;) { const { done, value } = await body.read(); gone(); if (done) break; parts.push(value); size += value.length; had += value.length; if (had > MOST) { stop.abort(); throw new Trouble('It is too big to open here.'); } if (all) bar.value = 0.4 * Math.min(1, had / all); } } catch (e) { gone(); throw e instanceof Trouble ? e : new Trouble('The office stopped answering halfway.'); }
        const whole = new Uint8Array(size); let at = 0; for (const p of parts) { whole.set(p, at); at += p.length; } return whole.buffer;
      };
      write(state, 'Fetching its files.'); const bytes = await load({ ...want[0] }), wads = []; for (const f of want.slice(1)) try { wads.push({ name: f.name, buffer: await load(f) }); } catch (e) { gone(); if (had > MOST) throw e; }
      write(state, 'Reading the map.'); bar.removeAttribute('value'); const map = await this.read(bytes, wads, visit); gone();
      const [{ solids }, { Entities }, { mapMesh }] = await Promise.all([import('./bsp.js'), import('./entities.js'), import('./mapmesh.js')]); gone(); Object.assign(map, solids(map.solid));
      const things = new Entities(map), mover = new Mover([], things); write(state, 'Putting it up.'); await breathe(); gone();
      mesh = await mapMesh(map, things.moved, this.renderer, { pause: async () => { await breathe(); gone(); }, told: part => { bar.value = 0.5 + part / 2; } }); gone();
      if (this.renderer.getContext().isContextLost()) throw new Trouble('Your graphics card ran out of room for it.');
      const lost = map.missing?.length || 0; root.remove(); Object.assign(this, { things, mover, mesh, scene: mesh.scene, saved: null, map: { id: `map:${id}/${chosen}`, name: info.name || map.title || chosen, by: info.author, file: can.length > 1 ? chosen : '', lost } }); mesh = null; this.build(); this.lens(); this.restart();
    } catch (e) { mesh?.dispose(); if (!here()) return; if (!(e instanceof Trouble)) console.error(e); this.leave(); this.say(`${name} wouldn’t open. ${e instanceof Trouble ? e.message : 'Something in it doesn’t work here.'}`, 9); }
  }

  /** Several maps came in one download: which one? By mouse, or by number. */
  choose(names, state, bar, panel) {
    this.walk.free(); state.textContent = 'There is more than one map in here. Which one?'; bar.hidden = true;
    return new Promise(done => {
      const list = el('div', { className: 'files' }), pick = n => { if (!names[n]) return; this.pick = null; list.remove(); bar.hidden = false; this.walk.dom.focus({ preventScroll: true }); this.walk.catch(); done(names[n]); }; this.pick = pick;
      names.forEach((name, i) => list.append(el('button', { type: 'button', onclick: () => pick(i) }, ...(i < 9 ? [kbd(i + 1)] : []), name.replace(/\.bsp$/i, '')))); state.after(list);
    });
  }

  /** Has the map read on a second thread. */
  read(file, wads, visit) {
    return new Promise((done, fail) => {
      const w = visit.reader = new Worker(new URL('./mapread.js', import.meta.url), { type: 'module' }), end = (go, v) => { clearTimeout(late); w.terminate(); go(v); }, late = setTimeout(() => end(fail, new Trouble('It took too long to read.')), PATIENCE);
      w.onmessage = ({ data }) => (data.map ? end(done, data.map) : end(fail, new Trouble(data.why))); w.onerror = e => { e.preventDefault(); console.error(e.message); end(fail, new Trouble('It is more than I can read.')); };
      w.postMessage({ file, wads }, [file, ...wads.map(x => x.buffer)]);
    });
  }

  /** The map's view is wider than the office's, and sees further. */
  lens() { const c = this.camera; if (!this.scene) return; c.fov = FOV; c.far = FAR; c.updateProjectionMatrix(); }

  build() {
    const { map } = this, clock = el('b'), best = el('small'), speed = el('b'), help = (...kids) => el('p', {}, ...kids), look = (name, text) => el('span', { className: name, textContent: text });
    const root = el('div', { id: 'play' },
      el('div', { className: 'map' }, el('h2', { textContent: map.name }), ...(this.things ? this.guide(help) : (map.help || []).map(t => help(t))), help(kbd('R'), ' start again'), help(kbd('B'), ' back to the maps')),
      el('div', { className: 'clock' }, clock, best), el('div', { className: 'fast' }, speed, el('small', { textContent: 'speed' })),
      el('button', { type: 'button', textContent: 'Back to the maps', onclick: () => this.leave() }),
      el('p', { className: 'look' }, look('looking', 'Hold Ctrl to get the mouse'), look('free', 'Let go of Ctrl to look around again'), look('off', 'Click to look with the mouse'), look('drag', 'Drag to look around')));
    this.hud = { root, clock, best, speed }; document.body.append(root); this.best = this.record(); this.showBest();
  }

  /** What the card says about a downloaded map. Its name and author came with it, so they are only ever put in as text. */
  guide(help) {
    const { map } = this; return [...(map.by ? [help(`by ${map.by}`)] : []), ...(map.file ? [help(map.file)] : []), help(kbd('Space'), ' hold it to hop'), help(kbd('Shift'), ' or ', kbd('C'), ' crouch'), help(kbd('E'), ' press a button'), help(kbd('F'), ' save this spot, ', kbd('G'), ' return to it'),
      ...(map.lost ? [help(`${map.lost} of its pictures ${map.lost === 1 ? 'isn’t' : 'aren’t'} in the files, so coloured squares stand in.`)] : [])];
  }

  // ---------------------------------------------------------------- the clock and the rules

  record(s) { const key = `office-best-${this.map.id}`; try { if (s) localStorage.setItem(key, s.toFixed(3)); return +localStorage.getItem(key) || 0; } catch { return s || 0; } }
  showBest() { if (this.things) { this.hud.best.classList.toggle('used', !!this.practised); write(this.hud.best, this.practised ? 'Practice' : this.best ? `Best ${time(this.best)}` : ''); return; } write(this.hud.best, this.best ? `Best ${time(this.best)}` : 'No best time yet'); }
  say(text, seconds = 2) { clearTimeout(this.hush); this.word.textContent = text; this.word.hidden = !text; if (text) this.hush = setTimeout(() => { this.word.hidden = true; }, seconds * 1000); }

  put({ pos, yaw = 0 }) { this.mover.put(pos); this.was = [...pos]; this.walk.yaw = yaw; this.walk.pitch = 0; this.sent = true; this.lift = 0; this.tap = 0; }

  /** A new run of a downloaded map, from its spawn. */
  begin() {
    const { things, mover, walk } = this; things.start(mover); things.events.length = 0; this.start = [...mover.pos]; Object.assign(this, { ticks: 0, ready: true, timed: false, done: false, practised: false, acc: 0 }); this.hud.clock.parentNode.classList.remove('done');
    this.say(''); this.showBest(); this.turnTo(things.spawn?.yaw || 0); walk.pitch = 0;
  }
  /** After a jump in place, look the way you were sent, with nothing smoothed from where you were. */
  turnTo(yaw) { this.was = [...this.mover.pos]; this.walk.yaw = yaw; this.sent = true; this.lift = 0; this.tap = 0; }
  save() { const { mover, walk } = this; this.saved = { pos: [...mover.pos], low: mover.crouched, yaw: walk.yaw, pitch: walk.pitch }; this.say('Saved. G brings you back here.'); }
  load() {
    const { saved, mover, walk } = this; if (!saved) { this.say('Press F first to save a spot.'); return; } mover.put(saved.pos); Object.assign(mover, { crouched: saved.low, crouching: 0, eye: saved.low ? BODY.crouchedEye : BODY.eye }); this.turnTo(saved.yaw); walk.pitch = saved.pitch;
    if (!this.done) { this.practised = true; this.ready = false; } this.showBest();
  }

  /** What the map says has happened, and the clock: it runs from its own button if you press one, or from when you leave the spawn. */
  heed() {
    const { things, mover } = this, away = () => { const [x, y, z] = mover.pos.map((v, i) => v - this.start[i]); return Math.max(Math.hypot(x, z), Math.abs(y) - 2); }; // some spawns hang in the air
    for (const e of things.events.splice(0)) {
      if (e.type === 'teleport' || e.type === 'fall') { this.turnTo(e.yaw ?? this.walk.yaw); if (!this.timed && !this.done && !this.practised && away() < HOME) Object.assign(this, { ready: true, ticks: 0 }); }
      else if (e.type === 'start') { Object.assign(this, { ticks: 0, ready: false, timed: true, done: false, practised: false }); this.hud.clock.parentNode.classList.remove('done'); this.showBest(); this.say('Go!'); }
      else if (e.type === 'finish' && !this.done && !this.ready) this.finish();
      else if (e.type === 'message' && e.text) this.say(String(e.text).slice(0, 200), 4);
    }
    if (this.ready && away() > HOME) this.ready = false; if (!this.ready && !this.done) this.ticks++;
  }
  finish() {
    const t = this.ticks * TICK, better = !this.practised && (!this.best || t < this.best); this.done = true; if (better) { this.record(t); this.best = t; } this.showBest(); this.hud.clock.parentNode.classList.add('done');
    this.say(`Finished in ${time(t)}. ${this.practised ? 'You used a saved spot, so it doesn’t count.' : better ? 'That’s your best yet!' : `Your best is ${time(this.best)}.`} Press R to go again.`, 8);
  }

  restart() { if (this.things) { this.begin(); return; } const { start } = this.map; Object.assign(this, { ticks: 0, ready: true, done: false, passed: new Set(), spot: start, acc: 0 }); this.hud.clock.parentNode.classList.remove('done'); this.say(''); this.put(start); }

  /** Passing through zones, and falling. */
  rules() {
    const { map, mover } = this, at = map.zones.filter(z => touches(mover.pos, z)), is = type => at.find(z => z.type === type);
    if (is('start')) { if (!this.ready) { Object.assign(this, { ready: true, done: false, spot: map.start }); this.passed.clear(); this.hud.clock.parentNode.classList.remove('done'); } this.ticks = 0; } else { this.ready = false; if (!this.done) this.ticks++; }
    const fell = mover.pos[1] < map.floor || is('fall'); if (fell) { this.put(this.spot); return; }
    const c = is('checkpoint'); if (c && !this.passed.has(c) && !this.done) { this.passed.add(c); if (c.back) this.spot = c.back; this.say(`Checkpoint ${this.passed.size} of ${map.zones.filter(z => z.type === 'checkpoint').length}: ${time(this.ticks * TICK)}`); }
    if (is('finish') && !this.done && !this.ready) {
      const t = this.ticks * TICK, better = !this.best || t < this.best; this.done = true; if (better) { this.record(t); this.best = t; } this.showBest(); this.hud.clock.parentNode.classList.add('done');
      this.say(`Finished in ${time(t)}. ${better ? 'That’s your best yet!' : `Your best is ${time(this.best)}.`} Press R to go again.`, 8);
    }
  }

  press(e) {
    if (!this.on || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (this.pick && /^Digit[1-9]$/.test(e.code)) { e.preventDefault(); e.stopImmediatePropagation(); this.pick(+e.code[5] - 1); return; }
    if (this.things && /^Key[CEFG]$/.test(e.code)) { // E presses buttons here, so walk.js mustn't turn you with it
      e.preventDefault(); e.stopImmediatePropagation(); if (e.code === 'KeyC' || e.code === 'KeyE') this.held.add(e.code); else if (!e.repeat) { if (e.code === 'KeyF') this.save(); else this.load(); } return;
    }
    if (e.code === 'Space' && !e.repeat) this.tap = LATE; // a tap too quick for a frame to notice, or a moment early, still counts
    if (SHORTCUTS.test(e.code)) e.stopImmediatePropagation();
    if (e.repeat || (e.code !== 'KeyR' && e.code !== 'KeyB')) return; e.preventDefault(); e.stopImmediatePropagation(); if (e.code === 'KeyB') this.leave(); else if (this.mover) this.restart();
  }

  // ---------------------------------------------------------------- every frame

  tick(ask) {
    const { mover } = this, stood = mover.ground, y = mover.pos[1]; this.was = [...mover.pos]; mover.tick({ ...ask, jump: ask.jump || this.tap > 0 }); this.tap = mover.jumped ? 0 : this.tap - TICK;
    const rise = mover.pos[1] - y; if (stood && mover.ground && Math.abs(rise) > 0.06) this.lift -= rise; this.lift *= Math.exp(-14 * TICK); // stairs lift your eyes gently
    this.rules();
  }

  /** One tick of a downloaded map. */
  tickMap(ask) {
    const { mover, things, walk } = this, eyes = () => mover.pos[1] + mover.eye, stood = mover.ground, y = mover.pos[1], before = eyes(), { crouched, eye } = mover; this.was = [...mover.pos]; const { was } = this;
    things.tick(mover, TICK, { ...ask, pitch: walk.pitch, jump: ask.jump || this.tap > 0 }); this.tap = mover.jumped ? 0 : this.tap - TICK;
    if (!mover.pos.every(Number.isFinite)) throw new Error('lost your place in the map');
    const rise = mover.pos[1] - y; if (mover.crouched !== crouched || Math.abs(mover.eye - eye) > 3 * U) { this.lift += before - eyes(); was[1] = mover.pos[1]; } else if (stood && mover.ground && Math.abs(rise) > 0.06 && Math.abs(rise) < 0.5) this.lift -= rise; // your eyes follow gently, on stairs and when you crouch
    this.lift *= Math.exp(-14 * TICK); this.heed();
  }

  /** Called by walk.frame. You move in even ticks. The picture is drawn between the last two, and looks exactly where the mouse is now. */
  frame(dt) {
    if (!this.things) { this.step(dt); return; }
    try { this.step(dt); if (this.things) this.mesh.frame(this.paused ? 0 : dt, this.camera); } catch (e) { console.error(e); const { name } = this.map; this.leave(); this.say(`${name} had to close. Something in it doesn’t work here.`, 9); } // a strange map must never stop the office
  }

  step(dt) {
    const { walk, mover, camera, things } = this; if (camera.fov !== FOV) { this.office.fov = camera.fov; this.lens(); } if (!mover) return; // main.js sets the office's own view when the window changes size
    if (this.paused) { walk.keys.clear(); this.held.clear(); this.tap = 0; this.yaw = walk.yaw; this.acc = 0; this.was = [...mover.pos]; } else {
      if (this.sent) { this.sent = false; this.yaw = walk.yaw; }
      const K = (...codes) => (codes.some(c => walk.keys.has(c)) ? 1 : 0), f = K('KeyW', 'ArrowUp') - K('KeyS', 'ArrowDown'), s = K('KeyD') - K('KeyA'), jump = !!K('Space');
      this.acc = Math.min(this.acc + dt, LATE); const n = Math.floor(this.acc / TICK + 1e-9); this.acc = Math.max(0, this.acc - n * TICK);
      const from = this.yaw, turn = walk.yaw - from; // a turn is shared out between the ticks, so strafing doesn't depend on your frame rate
      for (let i = 1; i <= n; i++) { const ask = { f, s, jump, yaw: this.sent ? walk.yaw : from + turn * i / n }; if (things) this.tickMap({ ...ask, crouch: !!K('ShiftLeft', 'ShiftRight') || this.held.has('KeyC'), use: this.held.has('KeyE') }); else this.tick(ask); if (i === n) this.yaw = walk.yaw; }
    }
    const k = this.acc / TICK, at = i => this.was[i] + (mover.pos[i] - this.was[i]) * k;
    camera.position.set(at(0), at(1) + (things ? mover.eye : EYE) + this.lift, at(2)); camera.rotation.set(walk.pitch, walk.yaw, 0);
    write(this.hud.clock, time(this.ticks * TICK)); write(this.hud.speed, String(Math.round(mover.speed / U)));
  }

  render() { if (this.scene) this.renderer.render(this.scene, this.camera); }
}
