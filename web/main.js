// Puts it together: listens to the office feed, keeps the 3D floor in step with it, and runs the frame loop.
import * as THREE from './vendor/three.min.js';
import { Letter, Person, STAGE_TOP } from './crew.js';
import { drawC4, drawDept, drawKanban, drawMessages, drawSign, drawTeam, fonts, setLogo } from './draw.js';
import { Panel } from './panel.js';
import { Walk } from './walk.js';
import { BOARDS, DOOR, buildWorld } from './world.js';

const view = document.querySelector('#view');
const floors = new Map(), people = new Map(), letters = [], seen = new Set();
let current = null, picked = false, logo = null, boardKeys = {};

await fonts();
logo = await fetch('/logo').then(async r => { if (r.status !== 200) return null; const img = new Image(); img.src = URL.createObjectURL(await r.blob()); await img.decode(); const w = img.naturalWidth || 512, h = img.naturalHeight || 512, k = 512 / Math.max(w, h), c = Object.assign(document.createElement('canvas'), { width: 512, height: 512 }); c.getContext('2d').drawImage(img, 256 - w * k / 2, 256 - h * k / 2, w * k, h * k); return c; }).catch(() => null);
if (logo) setLogo(logo);

let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas: view, antialias: true, powerPreference: 'high-performance' }); } catch { document.body.classList.add('flat'); }
const scene = new THREE.Scene(); scene.background = new THREE.Color('#bfe0ea'); scene.fog = new THREE.Fog('#bfe0ea', 60, 150);
const camera = new THREE.PerspectiveCamera(62, 1, 0.08, 400);
const world = buildWorld(scene);
if (renderer) { renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.92; }

// ---- pointing at things
const ray = new THREE.Raycaster(), spot = new THREE.Vector2();
function under(x, y) {
  spot.set(x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1); ray.setFromCamera(spot, camera);
  const targets = [...Object.values(world.boards).map(b => b.mesh), ...[...people.values()].flatMap(p => (p.leaving ? [] : [p.ball, p.front]))];
  return ray.intersectObjects(targets, false)[0]?.object.userData.open || null;
}
const walk = new Walk(camera, view, world.blocks, (x, y, hover) => { const hit = under(x, y); if (hover) view.style.cursor = hit ? 'pointer' : 'grab'; else if (hit) panel.show(hit); });

// The corner card covers part of the screen, so the camera is centred on the part that is left (see resize).
const card = () => (document.body.classList.contains('folded') || document.querySelector('#pass').hidden || innerWidth < 900 ? 0 : 332 / innerWidth);
const half = () => Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
const middle = () => innerWidth * (0.5 + card() / 2);

const go = {
  above: () => { walk.above(); aboveLabel(); },
  mouse: () => { if (document.pointerLockElement) document.exitPointerLock(); else view.requestPointerLock?.()?.catch?.(() => {}); },
  pick: () => { const hit = under(middle(), innerHeight / 2); if (hit) panel.show(hit); },
  floor: id => { picked = true; enter(id); },
  nth: n => { const p = [current?.main, ...(current?.agents || [])][n]; if (p) go.person(p.id); },
  person: id => { const p = people.get(id); if (!p) return; const h = p.home, d = p.main ? 3.75 : 2.2; walk.visit({ x: h.x, z: h.z + d, pitch: p.main ? 0.05 : -0.1 }); aboveLabel(); },
  board: id => { const b = BOARDS[id], d = Math.max(b.h / 2 / half(), b.w / 2 / (half() * camera.aspect * (1 - card()))) * 1.04; walk.visit({ x: b.at[0] + Math.sin(b.turn) * d, z: b.at[2] + Math.cos(b.turn) * d, y: 2.9, yaw: b.turn, pitch: 0.05 }); aboveLabel(); },
};
const panel = new Panel(go);
walk.middle = middle; go.fit = () => resize();
const aboveLabel = () => { document.querySelector('#above').textContent = walk.far ? 'Walk around' : 'See from above'; };
document.addEventListener('pointerlockchange', () => document.body.classList.toggle('mouselook', !!document.pointerLockElement));

// ---- who is on this floor
const place = id => { if (id === 'you') return DOOR.clone().setY(2); const p = people.get(id); return p ? p.root.position.clone().add(new THREE.Vector3(0, p.r, 0)) : STAGE_TOP.clone(); };

function enter(id) {
  if (current?.id === id) return;
  for (const p of people.values()) p.dispose(); people.clear(); for (const l of letters.splice(0)) scene.remove(l.o); boardKeys = {}; panel.open = null; document.querySelector('#reader').close();
  current = floors.get(id) || null; if (current) { for (const m of current.messages) seen.add(m.id); sync(false); } panel.floors(list(), current);
}

function sync(arriving = true) {
  const f = current, here = [f.main, ...f.agents];
  for (const data of here) { const p = people.get(data.id); if (p && !p.leaving) p.update(data); else { p?.dispose(); people.set(data.id, new Person(scene, data, logo, arriving && data.id !== 'main')); } }
  for (const [id, p] of people) if (!here.some(d => d.id === id)) p.leave();
  for (const m of f.messages) if (!seen.has(m.id)) { seen.add(m.id); const to = people.get(m.to); letters.push(new Letter(scene, place(m.from), () => place(m.to), () => to?.nod())); }
  if (letters.length > 30) for (const l of letters.splice(0, letters.length - 30)) scene.remove(l.o);
  for (const [id, s] of Object.entries(world.signs)) { const n = f.agents.filter(a => a.desk?.dept === id && !['done', 'failed'].includes(a.status)).length; if (n !== s.last) { s.last = n; s.paint((c, W, H) => drawDept(c, W, H, s.dept, n)); } }
  panel.staff(f); panel.fill(f);
}

const JOBS = {
  sign: [f => [f.project, f.ended, f.main.status, f.agents.map(a => a.status)], drawSign],
  kanban: [f => [f.board], drawKanban],
  team: [f => [f.main.label, f.main.now, f.main.ask, f.main.saying, f.agents.map(a => [a.id, a.label, a.now, a.ask, a.saying, a.result]), f.past.map(a => a.id)], drawTeam],
  messages: [f => f.messages.map(m => m.id + m.text.length), drawMessages],
  ...Object.fromEntries(['context', 'containers', 'components'].map(l => [l, [f => [f.c4.data[l], f.c4.live, f.c4.problems, f.c4.source], (c, W, H, f) => drawC4(c, W, H, f, l)]])),
};
const order = Object.keys(JOBS);
/** Redraws at most one board per frame, in turn, so a busy swarm never makes walking stutter. */
function paintOneBoard() {
  for (let i = 0; i < order.length; i++) {
    const id = order.shift(); order.push(id); const [key, draw] = JOBS[id], k = JSON.stringify(key(current));
    if (boardKeys[id] !== k) { boardKeys[id] = k; (id === 'sign' ? world.sign : world.boards[id]).paint((c, W, H) => draw(c, W, H, current)); return; }
  }
}

// ---- the feed
const list = () => [...floors.values()].sort((a, b) => a.floor - b.floor);
const best = () => [...floors.values()].sort((a, b) => a.ended - b.ended || a.demo - b.demo || b.seenAt - a.seenAt)[0];
function arrived(f) {
  const fresh = !floors.has(f.id); floors.set(f.id, f);
  if (current?.id === f.id) { current = f; sync(); } else if (!current || (fresh && !picked && (current.ended || current.demo || current.main.status === 'idle'))) { enter(f.id); return; }
  panel.floors(list(), current);
}
const feed = new EventSource('/feed');
feed.addEventListener('hello', e => { panel.status(''); const d = JSON.parse(e.data), keep = current?.id; floors.clear(); for (const f of d.floors) floors.set(f.id, f); if (keep && floors.has(keep)) { current = floors.get(keep); sync(false); panel.floors(list(), current); } else { current = null; for (const p of people.values()) p.dispose(); people.clear(); const b = best(); if (b) enter(b.id); else panel.floors([], null); } });
feed.addEventListener('floor', e => arrived(JSON.parse(e.data)));
feed.addEventListener('gone', e => { const id = JSON.parse(e.data); floors.delete(id); if (current?.id === id) { picked = false; const b = best(); if (b) enter(b.id); else { current = null; for (const p of people.values()) p.dispose(); people.clear(); } } panel.floors(list(), current); });
feed.onerror = () => panel.status('The office has closed. It reopens with your next Claude session, or run: node office.mjs');

setInterval(() => { if (floors.size) panel.floors(list(), current); if (panel.open) panel.fill(current); }, 15_000);

// ---- the frame loop
function resize() { const w = innerWidth, h = innerHeight; renderer?.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer?.setSize(w, h, false); camera.aspect = w / h; camera.fov = w / h < 0.8 ? 74 : 62; const off = middle() - w / 2; if (off) camera.setViewOffset(w, h, -off, 0, w, h); else camera.clearViewOffset(); camera.updateProjectionMatrix(); document.documentElement.style.setProperty('--middle', `${middle()}px`); }
addEventListener('resize', resize); resize();

let last = performance.now();
renderer?.setAnimationLoop(now => {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  walk.frame(dt); world.overhead.visible = camera.position.y < 6.5; world.sign.onWall.visible = !world.overhead.visible;
  if (current) {
    let budget = 2;
    for (const [id, p] of people) {
      if (p.frame(dt, camera, walk.far)) { p.dispose(); people.delete(id); continue; }
      if (budget && (p.stale || (p.data.now && now - p.painted > 10_000))) { p.paint(current); budget--; }
    }
    paintOneBoard();
  }
  for (let i = letters.length - 1; i >= 0; i--) if (letters[i].frame(dt)) letters.splice(i, 1);
  renderer.render(scene, camera);
});
window.office = { walk, people, floors, go, renderer, scene, camera, get current() { return current; } };
