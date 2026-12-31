// The white room behind the Bunnyhop and Surf doors, after the loading programme in The Matrix: nothing for ever, one big screen to find maps on,
// and rows of portals that come rushing in, one for each map you have. Walk through one to play it.
// While you're in here it has the camera, just as play.js does in a map. Names and pictures of maps come from outside: they are only ever drawn on a canvas.
import * as THREE from './vendor/three.min.js';
import { FONT } from './draw.js';
import { EYE, Mover, TICK, box } from './mover.js';
import { sheet } from './world.js';

const VOID = '#f3f5f6', INK = '#1b2327', FADE = [24, 78], FOV = 62;
const LOOK = { bhop: { color: '#2fa8ff', name: 'Bunnyhop' }, surf: { color: '#ff7a2f', name: 'Surf' } };
const START = { x: 0, z: 7.5 }, EXIT = 12, AISLE = 3.7, FIRST = -1.5, GAP = 3.5, WIDE = 1.9, TALL = 2.9, TURN = 0.95; // the rows: how far out, where they begin, the space between two, and how far each is turned to face you
const SCREEN = { w: 11.2, h: 6.3, y: 8, z: -16 }, RUSH = 1.15, FAR = 95, EDGE = 85; // EDGE: walk this far into the nothing and you come back round
const SHORTCUTS = /^(Key[VFHTMG]|Digit[1-9])$/;
const CSS = `
body.loading :is(#pass, #tools, #hint, #speed, #said, #empty) { display: none !important; }
body.loading #maps { left: max(16px, calc(50% - 580px)); width: min(1160px, calc(100vw - 32px)); }
body.loading:has(#maps[open]) #loading { visibility: hidden; }
#loading { position: fixed; inset: 0; pointer-events: none; font-size: 15px; }
#loading > p { position: absolute; left: 50%; bottom: 22px; transform: translateX(-50%); margin: 0; padding: 9px 16px; border-radius: 12px; background: rgba(14, 26, 30, .8); color: #fff; display: flex; flex-wrap: wrap; justify-content: center; gap: 4px 18px; max-width: calc(100vw - 32px); box-sizing: border-box; width: max-content; }
#loading kbd { background: #fff; color: #16282d; margin-right: 6px; }
#loading button { position: absolute; right: 16px; top: 16px; padding: 9px 15px; border: 0; border-radius: 12px; background: #16282d; color: #fff; pointer-events: auto; cursor: pointer; }
#loading .flash { position: absolute; inset: 0; background: ${VOID}; transition: opacity .6s ease-out; }
#loading .flash.gone { opacity: 0; }
@media (max-width: 860px) { #loading > p { bottom: 70px; } }
`;

const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const ease = k => 1 - (1 - Math.min(1, Math.max(0, k))) ** 4, smooth = k => k * k * (3 - 2 * k);
const fit = (c, text, wide) => { let t = String(text); if (c.measureText(t).width <= wide) return t; while (t.length > 1 && c.measureText(`${t}…`).width > wide) t = t.slice(0, -1); return `${t.trimEnd()}…`; };

// What fills a portal: the map's picture, rippling a little, brighter round the edge. `part` below 1 fills it from the floor up, for a map on its way.
const VERTEX = 'varying vec2 vUv; varying float vAway; void main() { vUv = uv; vec4 p = modelViewMatrix * vec4(position, 1.0); vAway = length(p.xyz); gl_Position = projectionMatrix * p; }';
const FRAGMENT = `uniform sampler2D map; uniform vec2 crop; uniform vec3 color, haze; uniform vec2 fade; uniform float t, part, lit; varying vec2 vUv; varying float vAway;
void main() {
  vec2 q = vUv - 0.5; float d = length(q * vec2(1.0, 1.25)), edge = smoothstep(0.34, 0.72, d);
  vec2 uv = 0.5 + q * crop + 0.006 * vec2(sin(vUv.y * 22.0 + t * 1.7), cos(vUv.x * 18.0 + t * 1.3)) + normalize(q + 1e-4) * sin(d * 46.0 - t * 2.6) * 0.0035;
  vec3 c = texture2D(map, clamp(uv, 0.002, 0.998)).rgb; c = mix(c, color, edge * (0.5 + lit * 0.4)) + color * lit * 0.12;
  if (part < 1.0) c = vUv.y < part + 0.01 * sin(vUv.x * 14.0 + t * 3.0) ? mix(c, color, 0.45) : haze * 0.86;
  gl_FragColor = vec4(mix(c, haze, smoothstep(fade.x, fade.y, vAway)), 1.0);
  #include <colorspace_fragment>
}`;

export class Loading {
  /** `play(id, file, kind)` starts a map. Our own two have plain ids, 'bhop' and 'surf'. */
  constructor({ walk, camera, renderer, maps, play, calm }) {
    Object.assign(this, { walk, camera, renderer, maps, play, calm, on: false, kind: 'bhop', portals: new Map(), scene: null });
    maps.changed = () => { if (this.on) { this.paintScreen(); if (!maps.isOpen) this.sync(); } };
    addEventListener('keydown', e => this.press(e), true); // before the office hears it
  }

  // ---------------------------------------------------------------- in and out

  /** `back` is where you stand in the corridor afterwards. `from` is the portal you are coming back out of, if you have just played a map. */
  enter(kind, back, from = '') {
    if (this.on || !this.renderer || !LOOK[kind]) return; const { walk, camera, maps } = this;
    if (!this.style) { this.style = el('style', { textContent: CSS }); document.head.append(this.style); }
    Object.assign(this, { on: true, kind, back, office: { fov: camera.fov, far: camera.far, pick: walk.onPick }, t: 0, acc: 0, zoom: 0, want: 0, shown: false, settled: false, quick: !!from || this.calm.matches });
    walk.game = this; walk.trip = null; walk.onPick = (x, y, hover) => this.pick(x, y, hover); this.home(); document.body.classList.add('loading'); walk.dom.focus({ preventScroll: true });
    this.build(); this.sync(); this.settled = true; maps.owned(); maps.peek(kind).then(() => { if (this.on) this.paintScreen(); });
    const p = from && this.portals.get(from); this.mover = new Mover([box(-900, -1, -900, 900, 0, 900)]); this.mover.put([p ? 0 : START.x, 0.01, p ? p.to.z + 5 : START.z]); this.was = [...this.mover.pos]; walk.yaw = 0; walk.pitch = p ? 0 : 0.1;
    camera.fov = FOV; camera.far = 260; camera.updateProjectionMatrix(); this.hud();
  }

  /** You are really still in the corridor, outside the door. */
  home() { const { walk, back } = this; walk.pos.set(back.x, back.y ?? 2.05, back.z); walk.vel.set(0, 0, 0); Object.assign(walk, { feet: 0, vy: 0, grounded: true, floating: true, hops: 0, peak: 0, viewing: null }); }

  leave(goBack = true) {
    if (!this.on) return; const { walk, camera, office, back } = this; this.on = false; walk.game = null; walk.onPick = office.pick; walk.dom.style.cursor = ''; if (this.maps.isOpen) this.maps.close(false);
    camera.fov = office.fov; camera.far = office.far; camera.updateProjectionMatrix(); walk.keys.clear(); this.home(); walk.yaw = back.yaw || 0; walk.pitch = 0; this.root.remove(); document.body.classList.remove('loading'); document.querySelector('#cross').classList.remove('on');
    this.scene.traverse(o => { o.geometry?.dispose(); for (const m of [].concat(o.material || [])) { m.map?.dispose(); m.uniforms?.map.value?.dispose(); m.dispose(); } }); this.portals.clear(); this.scene = null;
    if (goBack) { walk.visit(back); walk.dom.focus({ preventScroll: true }); }
  }

  hud() {
    const key = (k, text) => el('span', {}, el('kbd', { textContent: k }), text), flash = el('div', { className: 'flash' });
    this.hint = el('p', {}, el('span', { textContent: 'Walk through a portal to play it' }), key('Click', 'the screen to find more maps'), key('B', 'back to the office'));
    this.root = el('div', { id: 'loading' }, flash, this.hint, el('button', { type: 'button', textContent: 'Back to the office', onclick: () => this.leave() })); document.body.append(this.root); flash.offsetWidth; flash.classList.add('gone');
  }

  // ---------------------------------------------------------------- what is in the room

  build() {
    const scene = this.scene = new THREE.Scene(), { color } = LOOK[this.kind], add = (g, m, x, y, z) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); scene.add(o); return o; }, basic = (c, more) => new THREE.MeshBasicMaterial({ color: c, toneMapped: false, ...more });
    scene.background = new THREE.Color(VOID); scene.fog = new THREE.Fog(VOID, ...FADE); scene.add(new THREE.HemisphereLight('#ffffff', '#cfd6da', 2.6)); const sun = new THREE.DirectionalLight('#ffffff', 1.4); sun.position.set(6, 12, 9); scene.add(sun);
    const blob = sheet(128, 128, { transparent: true }); blob.paint((c, W, H) => { c.clearRect(0, 0, W, H); const g = c.createRadialGradient(64, 64, 4, 64, 64, 64); g.addColorStop(0, 'rgba(20,32,38,.42)'); g.addColorStop(0.55, 'rgba(20,32,38,.13)'); g.addColorStop(1, 'rgba(20,32,38,0)'); c.fillStyle = g; c.fillRect(0, 0, W, H); });
    const post = 0.13, deep = 0.34, bar = (w, h, d, x, y) => new THREE.BoxGeometry(w, h, d).translate(x, y, 0), thin = 0.035, half = WIDE / 2;
    this.kit = { // shared by every portal
      frame: THREE.mergeGeometries([bar(post, TALL + post, deep, -half - post / 2, (TALL + post) / 2), bar(post, TALL + post, deep, half + post / 2, (TALL + post) / 2), bar(WIDE + post * 2, post, deep, 0, TALL + post / 2), bar(WIDE + post * 2, 0.05, deep, 0, 0.025)]),
      line: THREE.mergeGeometries([bar(thin, TALL, deep + 0.03, -half + thin / 2, TALL / 2), bar(thin, TALL, deep + 0.03, half - thin / 2, TALL / 2), bar(WIDE, thin, deep + 0.03, 0, TALL - thin / 2)]),
      face: new THREE.PlaneGeometry(WIDE, TALL).translate(0, TALL / 2, 0), tag: new THREE.PlaneGeometry(2.7, 0.675), floor: new THREE.PlaneGeometry(3.6, 2.4).rotateX(-Math.PI / 2), steel: new THREE.MeshStandardMaterial({ color: '#262e33', roughness: 0.45, metalness: 0.35 }), glow: basic(color), quiet: basic('#aab4b9'), blob: Object.assign(blob.material, { depthWrite: false }),
    };
    // the screen, hanging in the air over the aisle
    this.panel = sheet(1600, 900); this.panel.material.fog = false; this.screen = add(new THREE.PlaneGeometry(SCREEN.w, SCREEN.h), this.panel.material, 0, SCREEN.y, SCREEN.z); this.screen.userData.does = 'screen';
    add(new THREE.BoxGeometry(SCREEN.w + 0.34, SCREEN.h + 0.34, 0.24), new THREE.MeshStandardMaterial({ color: '#262e33', roughness: 0.45, metalness: 0.35 }), 0, SCREEN.y, SCREEN.z - 0.14); this.rim = add(new THREE.PlaneGeometry(SCREEN.w + 0.12, SCREEN.h + 0.12), basic(color, { fog: false }), 0, SCREEN.y, SCREEN.z - 0.012);
    const under = add(new THREE.PlaneGeometry(SCREEN.w * 1.3, 5).rotateX(-Math.PI / 2), this.kit.blob, 0, 0.004, SCREEN.z); under.renderOrder = -1;
    this.pics = new Map(); this.paintScreen();
    this.exit = this.portal({ key: 'exit', name: 'Back to the office', by: '', exit: true }); this.exit.to.set(0, 0, EXIT); this.exit.at.copy(this.exit.to); this.exit.group.position.copy(this.exit.to); this.exit.group.rotation.y = Math.PI; this.exit.away = 0;
  }

  /** A doorway standing on its own. */
  portal(m) {
    const { kit } = this, { color } = LOOK[this.kind], group = new THREE.Group(), put = (g, mat, y = 0) => { const o = new THREE.Mesh(g, mat); o.position.y = y; group.add(o); return o; };
    put(kit.frame, kit.steel); put(kit.line, m.exit ? kit.quiet : kit.glow); const shade = put(kit.floor, kit.blob, 0.006); shade.renderOrder = -1;
    const art = sheet(256, 384); art.paint((c, W, H) => { const g = c.createRadialGradient(W / 2, H / 2, 6, W / 2, H / 2, H * 0.6), dull = m.exit; g.addColorStop(0, '#ffffff'); g.addColorStop(0.3, dull ? '#dfe6e9' : color); g.addColorStop(1, dull ? '#8d9aa0' : '#0b1420'); c.fillStyle = g; c.fillRect(0, 0, W, H); c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 3; for (let r = 30; r < 260; r += 34) { c.beginPath(); c.ellipse(W / 2, H / 2, r * 0.7, r, 0, 0, 7); c.stroke(); } });
    const face = put(kit.face, new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, side: THREE.DoubleSide, uniforms: { map: { value: art.map }, crop: { value: new THREE.Vector2(1, 1) }, color: { value: new THREE.Color(m.exit ? '#ffffff' : color) }, haze: { value: new THREE.Color(VOID) }, fade: { value: new THREE.Vector2(...FADE) }, t: { value: 0 }, part: { value: 1 }, lit: { value: 0 } } })); art.material.dispose();
    const tag = sheet(768, 192, { transparent: true, side: THREE.DoubleSide }), sign = put(kit.tag, tag.material, TALL + 0.52), p = { ...m, group, face, tag, at: new THREE.Vector3(), to: new THREE.Vector3(), away: RUSH, wait: 0, lit: 0 }; sign.renderOrder = 1; face.userData.does = p;
    this.scene.add(group); this.label(p); if (m.picture) this.picture(p, m.picture); return p;
  }
  label(p) {
    const text = JSON.stringify([p.name, p.by, p.news]); if (p.text === text) return; p.text = text;
    p.tag.paint((c, W, H) => { c.clearRect(0, 0, W, H); c.textAlign = 'center'; c.fillStyle = INK; c.font = `76px ${FONT.hand}`; c.fillText(fit(c, p.name, W - 20), W / 2, 84); c.font = `38px ${FONT.text}`; c.fillStyle = '#55646b'; const s = p.news || (p.by ? `by ${p.by}` : ''); if (s) c.fillText(fit(c, s, W - 20), W / 2, 146); });
  }
  /** Drawn a little closer in, because some pictures have black bars. */
  picture(p, src) {
    const img = new Image(); img.onload = () => { if (!this.on || !p.group.parent) return; const u = p.face.material.uniforms, map = new THREE.Texture(img), a = img.naturalWidth / img.naturalHeight, b = WIDE / TALL; map.colorSpace = THREE.SRGBColorSpace; map.needsUpdate = true; u.map.value.dispose(); u.map.value = map; u.crop.value.set(Math.min(1, b / a) * 0.76, Math.min(1, a / b) * 0.76); }; img.src = src;
  }

  /** Every portal there should be: our own map, the ones you have, then any on their way. A pack gets one for each map in it. */
  wanted() {
    const { maps, kind } = this, mine = m => m.kind === kind || !LOOK[m.kind], list = [{ key: kind, id: kind, name: LOOK[kind].name, by: '', news: 'Built in' }];
    for (const m of [...(maps.mine?.values() || [])].filter(mine).sort((a, b) => (a.t || 0) - (b.t || 0))) for (const f of m.playable || []) list.push({ key: `${m.id}/${f}`, id: m.id, file: f, name: m.playable.length > 1 ? f.replace(/\.bsp$/i, '') : m.name || f, by: m.author || '', news: '', picture: `/api/maps/picture/${encodeURIComponent(m.id)}` });
    const going = [...maps.jobs].filter(([id]) => maps.busy(id) && !maps.mine?.has(id) && mine(maps.about.get(id) || {})); for (const [id, j] of going) list.push({ key: `job ${id}`, id: '', name: maps.called(id), by: '', news: j.state === 'unpacking' ? 'Unpacking' : j.part ? `Downloading ${Math.round(j.part * 100)}%` : 'Downloading', part: j.state === 'unpacking' ? 1 : (j.part || 0), job: true });
    if (list.length === 1 && maps.mine) list.push({ key: 'empty', id: '', name: 'Your next map', by: '', news: 'Find one on the big screen', part: 0, job: true }); return list;
  }

  /** Puts up portals for new maps, takes down old ones, and has the rest shuffle along. */
  sync() {
    const want = this.wanted(), keys = new Set(want.map(w => w.key)); let fresh = 0;
    for (const [key, p] of this.portals) if (!keys.has(key)) { this.scene.remove(p.group); p.tag.map.dispose(); p.tag.material.dispose(); p.face.material.uniforms.map.value.dispose(); p.face.material.dispose(); this.portals.delete(key); }
    want.forEach((w, i) => {
      let p = this.portals.get(w.key); const side = i % 2 ? 1 : -1, x = side * AISLE, z = FIRST - Math.floor(i / 2) * GAP, isNew = !p;
      if (isNew) { p = this.portal(w); this.portals.set(w.key, p); p.group.rotation.y = -side * TURN; p.away = this.quick ? 0 : RUSH; p.wait = this.settled && this.t > 1 ? 0.25 : 0.25 + Math.floor(i / 2) * 0.07; if (this.settled && w.file && this.t > 1) fresh++; } else Object.assign(p, w);
      p.to.set(x, 0, z); p.turn = -side * TURN; if (isNew) p.at.copy(p.to); p.face.material.uniforms.part.value = w.job ? Math.min(0.999, w.part) : 1; this.label(p);
    });
    this.end = FIRST - Math.floor((want.length - 1) / 2) * GAP; if (fresh) this.quick = this.calm.matches;
  }

  /** The big screen shows the most popular maps, and how your downloads are getting on. The real list opens when you click it. */
  paintScreen() {
    if (!this.panel) return; const { maps, kind } = this, { color, name } = LOOK[kind], list = (maps.peeked?.get(kind) || []).slice(0, 8), going = [...maps.jobs].filter(([id]) => maps.busy(id)), failed = [...maps.jobs].filter(([, j]) => j.state === 'failed').pop();
    this.panel.paint((c, W, H) => {
      c.fillStyle = '#0d1722'; c.fillRect(0, 0, W, H); c.textAlign = 'left'; c.fillStyle = '#fff'; c.font = `84px ${FONT.hand}`; c.fillText(`Find ${name.toLowerCase()} maps`, 60, 112); c.fillStyle = color; c.beginPath(); c.roundRect(W - 520, 42, 460, 92, 20); c.fill(); c.fillStyle = '#0d1722'; c.font = `700 38px ${FONT.text}`; c.textAlign = 'center'; c.fillText('Click to search', W - 290, 101);
      const w = 352, h = 220; for (let i = 0; i < 8; i++) {
        const x = 60 + i % 4 * (w + 24), y = 176 + Math.floor(i / 4) * (h + 92), m = list[i]; c.fillStyle = '#1a2937'; c.beginPath(); c.roundRect(x, y, w, h, 14); c.fill(); if (!m) continue;
        const img = this.thumb(m.picture); if (img) { const k = Math.max(w / img.naturalWidth, h / img.naturalHeight), sw = w / k, sh = h / k; c.save(); c.beginPath(); c.roundRect(x, y, w, h, 14); c.clip(); c.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, x, y, w, h); c.restore(); }
        c.textAlign = 'left'; c.fillStyle = '#e8eef1'; c.font = `700 30px ${FONT.text}`; c.fillText(fit(c, m.name || '', w), x, y + h + 42);
      }
      c.textAlign = 'left'; c.font = `34px ${FONT.text}`; c.fillStyle = '#b8c6cd'; const text = going.length ? going.map(([id, j]) => `${maps.called(id)}: ${j.state === 'unpacking' ? 'unpacking' : j.part ? `${Math.round(j.part * 100)}%` : 'downloading'}`).join('    ') : failed ? `${maps.called(failed[0])} didn’t install. ${failed[1].why || ''}` : maps.peekWhy || 'Maps other people have made, from GameBanana'; c.fillText(fit(c, text, W - 120), 60, H - 44);
    });
  }
  thumb(src) {
    if (typeof src !== 'string' || !src.startsWith('/api/maps/picture/')) return null; let p = this.pics.get(src); if (!p) { p = { img: new Image(), ok: false }; this.pics.set(src, p); p.img.onload = () => { p.ok = true; if (this.on) this.paintScreen(); }; p.img.src = src; } return p.ok ? p.img : null;
  }

  // ---------------------------------------------------------------- what you do in here

  under(x, y) { const ray = this.ray ||= new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1), this.camera); const hit = ray.intersectObjects([this.screen, this.exit.face, ...[...this.portals.values()].map(p => p.face)], false)[0]?.object.userData.does; return hit?.job ? null : hit || null; }
  pick(x, y, hover) { if (this.want || this.maps.isOpen) return false; const hit = this.under(x, y); if (hover) { this.walk.dom.style.cursor = hit ? 'pointer' : ''; this.aimed = hit; } else if (hit) this.use(hit); return !!hit; }
  use(hit) { if (hit === 'screen') { this.want = 1; this.shown = false; this.walk.keys.clear(); } else if (hit.exit) this.leave(); else if (hit.id && !hit.away) this.play(hit.id, hit.file, this.kind); }

  press(e) {
    if (!this.on || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (SHORTCUTS.test(e.code) && e.code !== 'KeyM') { e.stopImmediatePropagation(); return; } if (e.repeat) return;
    if (e.code === 'KeyB') { e.preventDefault(); e.stopImmediatePropagation(); this.leave(); } else if (e.code === 'KeyE') { e.stopImmediatePropagation(); const hit = this.under(innerWidth / 2, innerHeight / 2); if (hit) this.use(hit); }
  }

  /** Did that step take you through the portal? */
  through(p, a, b) { const c = Math.cos(p.group.rotation.y), s = Math.sin(p.group.rotation.y), side = q => (q[0] - p.at.x) * s + (q[2] - p.at.z) * c, along = q => (q[0] - p.at.x) * c - (q[2] - p.at.z) * s, da = side(a), db = side(b); return da * db <= 0 && da !== db && Math.abs(along(b)) < WIDE / 2 && b[1] < TALL; }

  // ---------------------------------------------------------------- every frame

  frame(dt) {
    const { walk, mover, maps, camera } = this, K = c => walk.keys.has(c), still = this.want || this.zoom > 0.01 || maps.isOpen || document.querySelector('dialog[open], #talk:not([hidden])'); this.t += dt;
    if (still) { this.acc = 0; this.was = [...mover.pos]; } else {
      const f = (K('KeyW') || K('ArrowUp') ? 1 : 0) - (K('KeyS') || K('ArrowDown') ? 1 : 0), s = (K('KeyD') ? 1 : 0) - (K('KeyA') ? 1 : 0); this.acc = Math.min(this.acc + dt, 0.1);
      while (this.acc >= TICK) {
        this.acc -= TICK; this.was = [...mover.pos]; mover.tick({ f, s, yaw: walk.yaw, jump: K('Space') }); if (this.through(this.exit, this.was, mover.pos)) { this.leave(); return; }
        for (const p of this.portals.values()) if (p.id && !p.away && this.through(p, this.was, mover.pos)) { this.play(p.id, p.file, this.kind); return; }
        const [x, , z] = mover.pos, far = this.end - EDGE; let nx = x, nz = z; if (Math.abs(x) > EDGE) nx = -Math.sign(x) * (EDGE - 1); if (z > EDGE) nz = far + 1; else if (z < far) nz = EDGE - 1; if (nx !== x || nz !== z) { mover.pos[0] = nx; mover.pos[2] = nz; this.was = [...mover.pos]; }
      }
    }
    // gliding up to the screen, and back down again when you close it
    if (this.want && this.shown && !maps.isOpen) { this.want = 0; this.sync(); } const quick = this.calm.matches; this.zoom = quick ? this.want : Math.min(1, Math.max(0, this.zoom + (this.want ? dt : -dt) / 0.55)); if (this.want && !this.shown && this.zoom > 0.85) { this.shown = true; maps.open(this.kind); }
    const k = this.acc / TICK, z = smooth(this.zoom), eye = [0, 1, 2].map(i => this.was[i] + (mover.pos[i] - this.was[i]) * k + (i === 1 ? EYE : 0)), near = SCREEN.h / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * 1.06, to = [0, SCREEN.y, SCREEN.z + near], yaw = Math.atan2(Math.sin(walk.yaw), Math.cos(walk.yaw));
    camera.position.set(...eye.map((v, i) => v + (to[i] - v) * z)); camera.rotation.set(walk.pitch * (1 - z), yaw * (1 - z), 0);
    // the portals: rushing in, or shuffling along
    if (walk.caught) this.aimed = still ? null : this.under(innerWidth / 2, innerHeight / 2); document.querySelector('#cross').classList.toggle('on', walk.caught && !!this.aimed);
    for (const p of [this.exit, ...this.portals.values()]) {
      if (p.wait > 0) p.wait -= dt; else p.away = Math.max(0, p.away - dt); const u = p.face.material.uniforms; if (p !== this.exit) p.at.lerp(p.to, quick ? 1 : 1 - Math.exp(-6 * dt)); if (p.at.distanceToSquared(p.to) < 1e-5) p.at.copy(p.to); if (p.turn !== undefined) p.group.rotation.y = p.turn;
      p.group.position.copy(p.at); p.group.position.z -= p.wait > 0 && p.away ? FAR : FAR * (1 - ease(1 - p.away / RUSH)); p.group.visible = !(p.wait > 0 && p.away); p.lit += ((this.aimed === p ? 1 : 0) - p.lit) * Math.min(1, dt * 10); u.lit.value = p.lit; u.t.value = quick ? 0 : this.t;
    }
  }

  render() { this.renderer.render(this.scene, this.camera); }
}
