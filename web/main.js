// Puts it together: listens to the office feed, keeps the 3D floor in step with it, and runs the frame loop.
import * as THREE from './vendor/three.min.js';
import { Sports } from './sports/sports.js';
import { lens as shape } from './breakroom.js';
import { Letter, Person, STAGE_TOP } from './crew.js';
import { chalkDust, drawC4, drawPlate, drawDept, drawKanban, drawMessages, drawShots, drawSign, drawTeam, drawUsage, fonts, photographers, setLogo } from './draw.js';
import { DrawingBoard, MASTER, ask } from './board.js';
import { Chat } from './chat.js';
import { wanted } from './doorway.js';
import { Loading } from './loading.js';
import { Maps } from './maps.js';
import { Panel } from './panel.js';
import { Play } from './play.js';
import { Talk } from './talk.js';
import * as scenery from './scenery.js';
import { is, theme, turnTo } from './theme.js';
import { Walk } from './walk.js';
import { BOARDS, DOOR, ROOM, buildWorld } from './world.js';

const view = document.querySelector('#view'), calm = matchMedia('(prefers-reduced-motion: reduce)');
const floors = new Map(), people = new Map(), letters = [], seen = new Set();
let current = null, usage = {}, picked = false, logo = null, boardKeys = {};

await fonts();
logo = await fetch('/logo').then(async r => { if (r.status !== 200) return null; const img = new Image(); img.src = URL.createObjectURL(await r.blob()); await img.decode(); const w = img.naturalWidth || 512, h = img.naturalHeight || 512, k = 512 / Math.max(w, h), c = Object.assign(document.createElement('canvas'), { width: 512, height: 512 }); c.getContext('2d').drawImage(img, 256 - w * k / 2, 256 - h * k / 2, w * k, h * k); return c; }).catch(() => null);
if (logo) setLogo(logo);

let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas: view, antialias: true, powerPreference: 'high-performance' }); } catch { document.body.classList.add('flat'); }
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, 1, 0.08, 400);
let beat = 2;
/** Puts up the building in whichever theme is on. */
function build() { beat = 2; document.documentElement.dataset.theme = theme().id; const place = new THREE.Group(), sky = is('dungeon') ? '#0f0c15' : is('fab') ? '#c3ced3' : is('gaming') ? '#070a08' : '#bfe0ea'; scene.background = new THREE.Color(sky); scene.fog = new THREE.Fog(sky, 60, 150); scene.add(place); const made = buildWorld(place), lamp = o => { let lit = false; o.traverse(q => { lit ||= q.isLight; }); return lit; }; return { ...made, place, main: place.children.filter(o => !made.annex.includes(o) && o !== made.overhead && o !== made.doorway.group && !lamp(o)) }; } // `main` is what you can't see from the break room, or once the doors have shut behind you
scenery.start(renderer); let world = build();
if (renderer) { renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.92; }

// ---- pointing at things
const ray = new THREE.Raycaster(), spot = new THREE.Vector2();
function under(x, y) {
  spot.set(x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1); ray.setFromCamera(spot, camera);
  const boss = people.get('main'), targets = [world.usage.mesh, ...Object.values(world.boards).map(b => b.mesh), ...[...people.values()].flatMap(p => (p.leaving ? [] : [p.ball, p.front])), ...(boss?.root.visible && boss.words.visible ? [boss.words] : [])];
  targets.push(...world.button, ...world.games.targets, ...world.coffee.targets, ...world.doorway.targets, ...(world.doorway.ajar || beyond(walk.pos) ? world.planner.targets : [])); const hit = ray.intersectObjects(targets, false)[0], open = hit?.object.userData.open || null;
  const find = (spots, W, H) => spots?.find(s => { const x = hit.uv.x * W, y = (1 - hit.uv.y) * H; return x > s.x && x < s.x + s.w && y > s.y && y < s.y + s.h; });
  if (open?.id === 'shots') { const pic = find(shotSpots, ...BOARDS.shots.px); return pic ? { type: 'shot', id: pic.id } : open; }
  const p = open?.type === 'person' && people.get(open.id); // a button on someone's paper?
  return (p && hit.object === p.front && find(p.spots, p.paper.canvas.width, p.paper.canvas.height)?.open) || open;
}

// ---- small copies of the screenshots for the wall. The full-size ones only load when you open them.
let shotSpots = []; const thumbs = new Map();
function thumb(shot) {
  let t = thumbs.get(shot.url); if (t) return t.small;
  t = { small: null }; thumbs.set(shot.url, t); if (thumbs.size > 160) thumbs.delete(thumbs.keys().next().value);
  const img = new Image(); img.onload = () => { const k = Math.min(1, 900 / Math.max(img.naturalWidth, img.naturalHeight)), c = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(img.naturalWidth * k)), height: Math.max(1, Math.round(img.naturalHeight * k)) }); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); t.small = c; delete boardKeys.shots; }; img.src = shot.url;
  return null;
}
const walk = new Walk(camera, view, world.blocks, {
  onPick(x, y, hover) { const hit = under(x, y); if (hover) view.style.cursor = hit ? 'pointer' : ''; else if (hit) open(hit); return !!hit; },
  onLook: () => look(),
});

// The corner card covers part of the screen. The view stays centred on the dot, so boards are looked at from a little to one side instead.
const card = () => (document.body.classList.contains('folded') || document.querySelector('#pass').hidden || innerWidth < 900 ? 0 : 332 / innerWidth);
const half = () => Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
const beside = d => card() * d * half() * camera.aspect;

const go = {
  above: () => { walk.above(); aboveLabel(); },
  mouse: () => { walk.want = !walk.want; try { localStorage.setItem('office-look', walk.want ? 'mouse' : 'drag'); } catch { /* fine without */ } if (walk.want) walk.catch(); else walk.free(); look(); },
  pause: () => { walk.keys.clear(); sports.cancel(); walk.free(); }, // reading something: the mouse is yours
  resume: () => walk.catch(),
  talk: () => talk.open(),
  games: () => { walk.visit({ x: 24.6, z: 7.6, yaw: -Math.PI / 2 + 0.12, pitch: -0.1 }); aboveLabel(); },
  pick: () => { const hit = under(innerWidth / 2, innerHeight / 2); if (hit) open(hit); },
  floor: id => { picked = true; enter(id); },
  theme: t => { stand(); changeTheme(t); },
  view: id => scenery.choose(id), scenery: kind => scenery.next(kind),
  room: id => { const r = world.rooms[id]; if (r) { walk.visit(r); aboveLabel(); } },
  chat: () => chat.open(),
  /** Opens the project of a waiting floor in VS Code, starts Claude there, or hides the floor. */
  waiting: what => ask('', what),
  /** Opens the drawing board: the one you name, or else the one you last used in the project of the floor you're on. */
  drawing: (id, idea) => drawing.open(id, idea),
  /** Sits you down at the arcade machine or the big screen, from wherever you are. */
  arcade: () => sit(arcade, 'arcade'), tv: () => sit(tv, 'tv'), busy: () => arcade.on || tv.on,
  maps: kind => { stand(); play.leave(false); loading.leave(false); loading.enter(kind, doorOf(kind).back); },
  /** Our own two maps have plain ids. When you leave a map you come back out of its portal. */
  playMap: (id, file, kind) => { const { back } = doorOf(kind), own = id === 'bhop' || id === 'surf'; maps.close(); loading.leave(false); play.after = () => loading.enter(kind, back, own ? id : `${id}/${file}`); play.enter(own ? id : `map:${id}`, back, file); },
  /** T talks to whoever is in the room with you. Says whether it dealt with it. */
  elsewhere: () => { if (play.on || loading.on || go.busy()) return true; if (!world.inChat(walk.pos)) return false; chat.open(); return true; },
  nth: n => { const p = [current?.main, ...(current?.agents || [])][n]; if (p) go.person(p.id); },
  person: id => { const p = people.get(id); if (!p) return; const h = p.home, d = p.main ? 4.15 : 2.2; walk.visit({ x: h.x, z: h.z + d, pitch: p.main ? -0.05 : -0.24 }); aboveLabel(); },
  board: id => { const b = BOARDS[id], d = Math.max(b.h / 2 / half(), b.w / 2 / (half() * camera.aspect * (1 - card()))) * 1.04; const s = beside(d); walk.visit({ x: b.at[0] + Math.sin(b.turn) * d - Math.cos(b.turn) * s, z: b.at[2] + Math.cos(b.turn) * d + Math.sin(b.turn) * s, y: b.behindClaude ? 3.3 : 2.9, yaw: b.turn, pitch: b.behindClaude ? 0.02 : 0.05 }); walk.viewing = id; aboveLabel(); },
};
const sports = new Sports(walk, camera, () => look()); sports.move(world.games.games);
const panel = new Panel(go), at = new THREE.Vector3();
/** Whether Claude's speech bubble is on screen and close enough to read. */
const bubbleInView = () => { const w = people.get('main')?.words; if (!w?.visible || !w.parent.visible) return false; w.getWorldPosition(at); if (at.distanceTo(camera.position) > 11) return false; at.project(camera); return at.z < 1 && Math.abs(at.x) < 0.9 && Math.abs(at.y) < 0.9; };
const talk = new Talk(go, bubbleInView), maps = new Maps(go), chat = new Chat(go, () => ({ current, floors: list() })), drawing = new DrawingBoard(go, () => ({ current, floors: list() })), open = hit => (hit.type === 'talk' ? talk.open() : hit.type === 'drawing' ? drawing.open(MASTER) : hit.type === 'chat' ? chat.open() : hit.type === 'arcade' ? go.arcade() : hit.type === 'tv' ? go.tv() : hit.type === 'game' ? (sports.start(hit.id), walk.catch()) : hit.type === 'coffee' ? world.coffee.press() : hit.type === 'door' ? go.room(beyond(walk.pos) ? 'office' : 'corridor') : (hit.type === 'theme' && world.press(), panel.show(hit)));
const play = new Play({ walk, camera, renderer, go }), loading = new Loading({ walk, camera, renderer, maps, calm, play: go.playMap }), doorOf = kind => world.doors.find(d => d.id === kind) || world.doors[0];

// ---- the arcade machine and the big screen in the break room. If either won't load, the office opens without it
const asleep = { on: false, enter() {}, leave() {}, frame() {}, idle() {} }; let arcade = asleep, tv = asleep, rested = '';
const kit = { walk, camera, renderer, go, calm, world: { get arcade() { return world.arcade; }, get tv() { return world.tv; } } }; // always the building that is up now
/** Nothing for the break room is fetched until the doors first open. */
let sent = false; function sendForThem() { if (sent) return; sent = true; import('./arcade.js').then(m => { arcade = new m.Arcade(kit); }).catch(e => console.warn('The arcade machine is out of order.', e)); import('./tv.js').then(m => { tv = new m.Tv(kit); }).catch(e => console.warn('The big screen is out of order.', e)); }
/** Are you through the double doors? */
const beyond = p => p.z > ROOM.d / 2 && p.y < ROOM.h;
function stand() { sports.stop(); arcade.leave(false); tv.leave(false); }
function sit(seat, id) { if (seat.on || seat === asleep) return; stand(); play.leave(false); loading.leave(false); chat.close(); drawing.close(); document.querySelector('#reader').close(); if (walk.far || walk.trip || !world.inBreak(walk.pos)) { const s = world[id].stand; walk.far = false; walk.trip = null; walk.pos.set(s.x, s.y, s.z); walk.yaw = s.yaw; walk.pitch = 0; } rested = id; seat.enter(); }
/** Walking up to one starts it. It won't start again until you have stepped away. */
function sitDown() {
  if (walk.game || walk.far || walk.trip) return; const { x, z } = walk.pos, id = ['arcade', 'tv'].find(k => { const b = world[k].box; return x > b[0] && x < b[1] && z > b[2] && z < b[3]; }) || '';
  if (id !== rested) { rested = id; if (id) sit(id === 'tv' ? tv : arcade, id); }
}
document.head.append(Object.assign(document.createElement('style'), { textContent: 'body[data-seat] :is(#pass, #tools, #hint, #speed, #cross) { display: none !important; } body[data-seat] #alert { left: 16px; transform: none; max-width: min(300px, calc(100vw - 32px)); z-index: 60; }' })); // Claude can still get your attention
walk.shift = () => -beside(34); walk.areas = world.areas;
const aboveLabel = () => { document.querySelector('#above').textContent = walk.far ? 'Walk around' : 'See from above'; };

// ---- what the mouse is doing, and how to change it
const HINTS = {
  looking: [['Hold Ctrl', 'to get the mouse for the menu on the left'], ['Click', 'open what the dot is on'], ['T', 'talk to Claude'], ['Space', 'jump'], ['Esc', 'let go of the mouse']],
  free: [['', 'The mouse is yours. Let go of Ctrl to look around again.']],
  off: [['Click', 'the office to look around with the mouse'], ['T', 'talk to Claude']],
  drag: [['Drag', 'look around'], ['Click', 'read a paper or a board'], ['T', 'talk to Claude'], ['M', 'look with the mouse instead']],
};
try { if (localStorage.getItem('office-look') === 'drag') walk.want = false; } catch { /* fine without */ }
function look() {
  const state = walk.caught ? 'looking' : walk.held ? 'free' : walk.want ? 'off' : 'drag', game = sports.now?.id || ''; if (document.body.dataset.look === state && document.body.dataset.game === game) return; Object.assign(document.body.dataset, { look: state, game });
  document.querySelector('#hint').replaceChildren(...(game ? [...(state === 'looking' ? [] : [state === 'off' ? ['Click', 'the office to aim with the mouse'] : ['Drag', 'aim']]), ...sports.now.keys, ['W A S D', 'walk away']] : HINTS[state]).map(([key, text]) => { const s = document.createElement('span'); if (key) { const k = document.createElement('kbd'); k.textContent = key; s.append(k); } s.append(text); return s; }));
  document.querySelector('#mouse').textContent = walk.want ? 'Drag to look instead' : 'Look with the mouse';
}
look();
/** Lights the dot up when it is on something you can open, and keeps score while you hop. */
let nextAim = 0;
function aim(now) {
  if (now < nextAim) return; nextAim = now + 90;
  document.querySelector('#cross').classList.toggle('on', walk.caught && !!under(innerWidth / 2, innerHeight / 2));
  const s = document.querySelector('#speed'); s.hidden = walk.hops < 2; if (!s.hidden) s.textContent = `${walk.hops} hops, ${Math.hypot(walk.vel.x, walk.vel.z).toFixed(1)} m/s, best ${walk.peak.toFixed(1)}`;
}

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
  people.get('main')?.speak(f.talk); talk.update(f); panel.staff(f); panel.fill(f);
}

/** What the menu by the door does: takes the building down and puts it up again in another theme, with everyone in it and you still standing there. */
let changing = false;
function changeTheme(to) {
  if (changing || to === theme()) return; changing = true;
  setTimeout(() => { // once the menu has gone
    for (const p of people.values()) p.dispose(); people.clear(); for (const l of letters.splice(0)) scene.remove(l.o); scene.remove(world.place);
    sports.stop(); world.place.traverse(o => { o.geometry?.dispose(); for (const m of [].concat(o.material || [])) { m.map?.dispose(); m.dispose(); } o.shadow?.dispose?.(); });
    turnTo(to); world = build(); walk.blocks = world.blocks; walk.areas = world.areas; sports.move(world.games.games); boardKeys = {}; usageKey = ''; paintUsage(); if (current) sync(false); changing = false;
  }, 60);
}

const JOBS = {
  sign: [f => [f.project, f.ended, f.main.status, f.agents.map(a => a.status)], drawSign],
  kanban: [f => [f.board], drawKanban],
  team: [f => [f.main.label, f.main.now, f.main.ask, f.main.saying, f.agents.map(a => [a.id, a.label, a.now, a.ask, a.saying, a.result]), f.past.map(a => a.id)], drawTeam],
  shots: [f => photographers(f).map(([p, list]) => [p.id, p.name, p.status, list.map(s => s.id)]), (c, W, H, f) => { shotSpots = drawShots(c, W, H, f, thumb); }],
  messages: [f => f.messages.map(m => m.id + m.text.length), drawMessages],
  ...Object.fromEntries(['context', 'containers', 'components'].map(l => [l, [f => [f.c4.data[l], f.c4.live, f.c4.problems, f.c4.source], (c, W, H, f) => drawC4(c, W, H, f, l)]])),
};
const order = Object.keys(JOBS);
const sight = new THREE.Frustum(), lens = new THREE.Matrix4(), boardAt = {}; let nextLook = 0;
/** Redraws one board, taking turns. A board you can't see waits until you can, and one that keeps changing is redrawn about once a second. */
function paintOneBoard(now) {
  if (now < nextLook) return; sight.setFromProjectionMatrix(lens.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  for (let i = 0; i < order.length; i++) {
    const id = order.shift(); order.push(id); const [key, draw] = JOBS[id], k = JSON.stringify(key(current));
    if (boardKeys[id] === k || (boardKeys[id] !== undefined && (now - boardAt[id] < 900 || (id !== 'sign' && !sight.intersectsObject(world.boards[id].mesh))))) continue;
    { boardKeys[id] = k; boardAt[id] = now; (id === 'sign' ? world.sign : world.boards[id]).paint((c, W, H) => { draw(c, W, H, current); if (is('dungeon') && id !== 'sign' && id !== 'shots') chalkDust(c, W, H); }); if (id === 'sign') world.plate?.paint((c, W, H) => drawPlate(c, W, H, current)); return; }
  }
  nextLook = now + 200; // nothing to do just now
}

// ---- the feed
const list = () => [...floors.values()].sort((a, b) => a.floor - b.floor);
const best = () => [...floors.values()].sort((a, b) => a.ended - b.ended || !!a.waiting - !!b.waiting || a.demo - b.demo || b.seenAt - a.seenAt)[0];
function arrived(f) {
  const fresh = !floors.has(f.id), mine = f.took && current?.id === f.took; if (f.took) floors.delete(f.took); floors.set(f.id, f); if (mine) { enter(f.id); return; } // Claude has moved in to a floor that was waiting for him
  if (current?.id === f.id) { current = f; sync(); } else if (!current || (fresh && !picked && !talk.isOpen && (current.ended || current.demo || current.main.status === 'idle'))) { enter(f.id); return; }
  panel.floors(list(), current);
}
/** The clock above the door. It also needs another look now and then, because a reading runs out when your limit resets. */
let usageKey = '';
function paintUsage() { const key = JSON.stringify([usage, usage.five_hour?.resets < Date.now(), usage.seven_day?.resets < Date.now()]); if (key === usageKey) return; usageKey = key; world.usage.paint((c, W, H) => drawUsage(c, W, H, usage)); panel.usage(usage); }
paintUsage(); setInterval(paintUsage, 20_000);

let version = ''; // when the office is updated, this page follows
const feed = new EventSource('/feed');
feed.addEventListener('hello', e => { panel.status(''); drawing.again(); const d = JSON.parse(e.data), keep = current?.id; if (version && version !== d.version) { location.reload(); return; } version = d.version; usage = d.usage || {}; paintUsage(); floors.clear(); for (const f of d.floors) floors.set(f.id, f); if (keep && floors.has(keep)) { current = floors.get(keep); sync(false); panel.floors(list(), current); } else { current = null; for (const p of people.values()) p.dispose(); people.clear(); const b = best(); if (b) enter(b.id); else panel.floors([], null); } });
feed.addEventListener('floor', e => arrived(JSON.parse(e.data)));
feed.addEventListener('usage', e => { usage = JSON.parse(e.data); paintUsage(); });
feed.addEventListener('board', e => drawing.hear(JSON.parse(e.data)));
feed.addEventListener('chat', e => chat.hear(JSON.parse(e.data)));
feed.addEventListener('chat-bit', e => chat.bit(JSON.parse(e.data)));
feed.addEventListener('map', e => maps.hear(JSON.parse(e.data)));
feed.addEventListener('gone', e => { const id = JSON.parse(e.data); floors.delete(id); if (current?.id === id) { picked = false; const b = best(); if (b) enter(b.id); else { current = null; for (const p of people.values()) p.dispose(); people.clear(); panel.waits(null); } } panel.floors(list(), current); });
feed.onerror = () => panel.status('The office has closed. It reopens with your next Claude session, or run: node office.mjs');

setInterval(() => { if (floors.size) panel.floors(list(), current); if (panel.open) panel.fill(current); }, 15_000);

// ---- the frame loop
function resize() { const w = innerWidth, h = innerHeight, { aspect, fov } = shape(w, h); renderer?.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer?.setSize(w, h, false); camera.aspect = aspect; camera.fov = fov; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

let last = performance.now();
renderer?.setAnimationLoop(now => {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; scenery.frame(dt, calm.matches);
  walk.frame(dt); if (play.on) { play.render(); return; } if (loading.on) { loading.render(); return; } // the office waits while you're in the white room or one of the maps
  const door = !walk.far && !walk.trip && world.doors.find(d => walk.pos.x > d.box[0] && walk.pos.x < d.box[1] && walk.pos.z > d.box[2] && walk.pos.z < d.box[3]); if (door) { chat.close(); drawing.close(); loading.enter(door.id, door.back); return; } // each has its own white room, with its own maps
  sitDown(); world.doorway.frame(dt, wanted(walk), calm.matches); const out = beyond(camera.position), { ajar } = world.doorway, seated = go.busy(), away = world.inBreak(camera.position), apart = out && !ajar; panel.beyond(out); if (seated) document.body.dataset.seat = arcade.on ? 'arcade' : 'tv'; else delete document.body.dataset.seat;
  for (const seat of [arcade, tv]) if (!seat.on) seat.idle(dt, away);
  world.planner.show(out || ajar); if (out || ajar) { sendForThem(); world.planner.frame(dt, camera, chat, calm.matches); drawing.hang(world.planner.board); } if (!seated) aim(now); if (!calm.matches) world.flicker(now / 1000); world.overhead.visible = camera.position.y < 6.5;
  const aside = walk.viewing === 'shots'; for (const o of world.throne) o.visible = !aside; // the screenshots hang behind Claude, so he steps aside while you look
  if (current) {
    const boss = people.get('main'); if (boss) boss.root.visible = boss.board.visible = !aside && !current.waiting; // his chair is empty until he connects
    let budget = away || apart ? 0 : 1; // one paper or one board per frame, so a busy swarm never makes walking stutter
    for (const [id, p] of people) {
      if (p.frame(dt, camera, walk.far)) { p.dispose(); people.delete(id); continue; }
      if (budget && (p.stale || (p.data.now && now - p.painted > 10_000))) { if (p.paint(current)) budget--; }
    }
    if (budget) paintOneBoard(now);
  }
  world.shop?.frame(dt, calm.matches); sports.frame(dt, calm.matches); world.coffee.frame(dt, calm.matches);
  for (const c of world.cages) c.swing([...people.values()].some(p => p.path.length && Math.hypot(p.at.x - c.gate.x, p.at.z - c.gate.z) < 2.6) ? 1 : 0, dt);
  for (let i = letters.length - 1; i >= 0; i--) if (letters[i].frame(dt)) letters.splice(i, 1);
  renderer.shadowMap.autoUpdate = !away && !apart && (!is('dungeon') || !(beat = (beat + 1) % 3)); // by moonlight, every third frame is plenty
  const unseen = away || apart ? [...world.main, ...[...people.values()].flatMap(p => [p.root, p.board, p.pole]), ...letters.map(l => l.o)].filter(o => o?.visible) : []; for (const o of unseen) o.visible = false; // the main room and its shadows wait while you can't see them
  renderer.render(scene, camera); for (const o of unseen) o.visible = true;
});
window.office = { sports, walk, play, loading, chat, drawing, maps, get arcade() { return arcade; }, get tv() { return tv; }, get world() { return world; }, people, floors, go, talk, panel, renderer, scene, camera, get current() { return current; } };
