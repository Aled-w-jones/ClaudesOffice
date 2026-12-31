// What the things in a Counter-Strike map do: doors, bhop blocks, teleports, pushes, buttons, ladders and water. It follows the game's own rules (doors.cpp, triggers.cpp, bmodels.cpp, plats.cpp and SV_PushMove). No DOM and no three.js.
//
// How to run one:
//   const things = new Entities(map), mover = new Mover([], things);   // `things` carries the trace, contents, ladder and settings the mover wants
//   things.start(mover);                                               // stands you at the spawn with everything as new. Again for R
//   for each tick: things.tick(mover, TICK, { f, s, yaw, pitch, jump, crouch, use });
//   for (const e of things.events.splice(0)) ...                       // empty the list yourself, once a frame is enough
// 1. tick() moves the map's things and then calls mover.tick once itself, so DON'T call mover.tick as well.
// 2. A teleport or a fall has already moved the mover when you hear of it. Only the view is yours to turn: set your yaw to e.yaw, before the next tick.
// 3. The events, each a plain object (text in them is the map's own, so untrusted):
//    { type: 'teleport', pos, yaw }         you went through one. yaw in radians, ours
//    { type: 'fall', why, pos, yaw }        you were sent back, to the last teleport's end or the spawn. why: 'hurt' (something deadly) or 'void' (out of the world)
//    { type: 'start' } { type: 'finish' }   the map's own timer was started or stopped, by a button or a line you cross. It can say so many times while you stand there. Many maps have none
//    { type: 'button', name, model }        a button went in. name: its targetname or target, or ''
//    { type: 'message', text }              the map has something to say
// `moved` has one object for each brush entity, always the same objects, changed in place: { model, offset: [x, y, z], turn: [x, y, z], visible, alpha: 0 to 1, mode }.
// Draw it at its entity's origin (or 0, 0, 0) plus offset. turn is in radians, about that origin, Euler order 'YZX'. mode is the game's rendermode: 0 plain, 1 one colour, 2 see-through, 3 glow, 4 cut-out, 5 added light.
// `unsupported` lists what the map has that isn't played here: { classname, count, why }.
//
// `use` is the E key. It presses the nearest button you look at. You carry no knife, so it also breaks glass and boxes, and presses buttons made to be shot.
// Left to a server's plugins in the real game, and so not here: how often you may hop on one block, checkpoints, fall damage (you never take any), and the hop that needs no timing (that is mover.js: hold jump).
import { BODY, U } from './mover.js';

const RAD = Math.PI / 180, WET = { [-3]: 'water', [-4]: 'slime', [-5]: 'lava' }, AT_BOTTOM = 0, GOING_UP = 1, AT_TOP = 2, GOING_DOWN = 3;
const OFF = 0, ON = 1, SET = 2, TOGGLE = 3; // how one thing uses another
const BUSY = 4000, WAITING = 5000, HEARD = 200; // a map that sets itself off for ever is cut short: most uses in a tick (and 100 one inside another), most waiting, most events kept
const START = /^(counter_start(_button)?|clockstartbutton|firsttimerelay|multi_start|start_?(timer|counter|button)|timer_?start|but_start|gogogo)$/i, FINISH = /^(counter_(off|stop|end)(_button)?|clockstop(button)?|multi_stop|stop_?(timer|counter|button)|timer_?(stop|end)|but_stop)$/i;
/** Scenery, sound, weapons and the rules of the shooting game: nothing to miss here. */
const IGNORED = /^(worldspawn|light.*|info_(?!teleport).*|path_.*|ambient_.*|armoury_entity|weapon.*|ammo_.*|item_.*|weaponbox|game_(player_equip|score|team_master|team_set|end|zone_player)|player_.*|env_(?!global$|render$).*|cycler.*|hostage_entity|monster_.*|scripted_.*|speaker|target_cdaudio|trigger_(cdaudio|autosave|endsection|transition|secret|monsterjump)|func_(buyzone|bomb_target|hostage_rescue|escapezone|vip_safetyzone|weaponcheck|grencatch|monsterclip|detail|group|recharge|healthcharger|vehiclecontrols|traincontrols|tankcontrols.*|clip.*)|infodecal|gibshooter|xen_.*|button_target)$/;
/** What stands still here, though it moves in the game. */
const STILL = { func_pushable: 'it can’t be pushed', func_tracktrain: 'this train doesn’t run', func_vehicle: 'it can’t be driven', func_pendulum: 'it doesn’t swing', func_platrot: 'this lift doesn’t run', func_trackchange: 'it doesn’t move', func_trackautochange: 'it doesn’t move', func_guntarget: 'it doesn’t move', momentary_door: 'it doesn’t open', momentary_rot_button: 'this wheel doesn’t turn' };
const UNSEEN = /^(trigger_|info_|func_(ladder|buyzone|bomb_target|hostage_rescue|escapezone|vip_safetyzone|weaponcheck|grencatch|monsterclip|vehiclecontrols|traincontrols|tankcontrols|mortar_field|clip))/;

const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], less = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], still = v => !v[0] && !v[1] && !v[2], long = v => Math.hypot(v[0], v[1], v[2]);
const num = (v, or = 0) => { const n = parseFloat(v); return Number.isFinite(n) ? Math.max(-1e6, Math.min(1e6, n)) : or; }, three = v => { const n = String(v ?? '').trim().split(/\s+/).map(p => num(p)); return [n[0] || 0, n[1] || 0, n[2] || 0]; };
/** The way a pair of the game's angles points, in our directions. */
const way = ([pitch, yaw]) => { const p = pitch * RAD, y = yaw * RAD, c = Math.cos(p); return [c * Math.cos(y), -Math.sin(p), -c * Math.sin(y)].map(v => Math.abs(v) < 1e-9 ? 0 : v); };
/** The turning of a thing with these angles (pitch, yaw, roll), as three rows. Kept until the angles change. */
function turning(e) {
  const [p, y, r] = e.angles; if (!p && !y && !r) return null; const k = e.kept; if (k && k[0] === p && k[1] === y && k[2] === r) return e.rows;
  const [a, b, c] = [y * RAD, -p * RAD, r * RAD], [ca, sa, cb, sb, cc, sc] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(c), Math.sin(c)]; e.kept = [p, y, r];
  return e.rows = [[ca * cb, -ca * sb * cc + sa * sc, ca * sb * sc + sa * cc], [sb, cb * cc, -cb * sc], [-sa * cb, sa * sb * cc + ca * sc, -sa * sb * sc + ca * cc]];
}
const out = (m, v) => m ? m.map(r => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]) : v, into = (m, v) => m ? [0, 1, 2].map(i => m[0][i] * v[0] + m[1][i] * v[1] + m[2][i] * v[2]) : v;

export class Entities {
  constructor(map, { air = 100, fastest } = {}) {
    Object.assign(this, { map, air, fastest, events: [], things: [], moved: [], mover: null, ask: {} });
    this.trace = (a, b, crouched) => this.sweep(a, b, crouched, null); this.contents = p => this.whatsAt(p); this.ladder = (feet, crouched) => this.rung(feet, crouched);
    const odd = new Map(), note = (classname, why) => { const o = odd.get(classname) || { classname, count: 0, why }; o.count++; odd.set(classname, o); };
    for (const from of map.entities) {
      const raw = from.raw || {}, cls = from.classname || '', flags = num(raw.spawnflags) | 0; if (!cls || cls === 'worldspawn' || flags & 2048) continue; // 2048: not in multiplayer
      const e = { cls, raw, flags, name: raw.targetname || '', model: from.model, origin: from.origin || [0, 0, 0], yaw: from.yaw || 0 }, box = e.model && map.models[e.model];
      if (box) { e.min = box.min; e.max = box.max; this.moved.push(e.look = { model: e.model, offset: [0, 0, 0], turn: [0, 0, 0], visible: true, alpha: 1, mode: 0 }); }
      const known = SORTS[cls]; if (!known && !IGNORED.test(cls)) note(cls, STILL[cls] || (box && !UNSEEN.test(cls) ? 'it is there, but does nothing' : 'it does nothing')); this.things.push(e);
    }
    this.unsupported = [...odd.values()]; this.names = new Map(); for (const e of this.things) if (e.name) { const l = this.names.get(e.name); if (l) l.push(e); else this.names.set(e.name, [e]); }
    this.reset();
    // Where people start: Counter-Terrorists first, then Terrorists. Some spawns are inside a wall, and the game skips those too.
    const spots = (cls, team, up) => this.things.filter(e => e.cls === cls).map(e => ({ pos: [e.origin[0], e.origin[1] - up * U, e.origin[2]], yaw: e.yaw, team })), clear = s => !this.sweep(s.pos, s.pos, false, null).stuck;
    const all = [...spots('info_player_start', 'ct', 35), ...spots('info_player_deathmatch', 't', 35), ...spots('info_vip_start', 'ct', 35)], ends = spots('info_teleport_destination', '', -1);
    this.spawns = all.filter(clear); if (!this.spawns.length) this.spawns = ends.filter(clear).slice(0, 1); if (!this.spawns.length) this.spawns = [...all, ...ends].slice(0, 1);
    if (!this.spawns.length) throw new Error('This map has nowhere to start from.'); this.spawn = this.spawns[0]; this.home = this.spawn;
  }

  /** Everything as it was when the map was opened. */
  reset() {
    Object.assign(this, { now: 0, waiting: [], globals: new Map(), busy: 0, deep: 0, health: 100, burn: 0, home: this.spawn, last: -9, pressed: false }); this.solid = []; this.triggers = []; this.wet = []; this.ladders = []; this.movers = [];
    for (const e of this.things) {
      Object.assign(e, { gone: false, target: e.raw.target || '', offset: [0, 0, 0], angles: [0, 0, 0], vel: [0, 0, 0], spin: [0, 0, 0], left: null, think: null, solid: false, on: false, push: null, touch: null, use: null, inside: null, blocked: null, usable: false, master: e.raw.master || '', wait: num(e.raw.wait), wet: null, open: false, message: undefined });
      if (e.look) { const mode = num(e.raw.rendermode) | 0; Object.assign(e.look, { visible: !UNSEEN.test(e.cls), mode, alpha: mode ? Math.max(0, Math.min(1, num(e.raw.renderamt) / 255)) : 1 }); }
      const sort = SORTS[e.cls]; if (sort) sort(this, e, e.raw); else if (e.look && !UNSEEN.test(e.cls)) e.solid = true;
      if (e.look) { if (e.solid || e.solidLater) this.solid.push(e); if (e.wet) this.wet.push(e); if (e.inside) this.triggers.push(e); if (num(e.raw.skin) === -16 || e.cls === 'func_ladder') this.ladders.push(e); }
      this.show(e);
    }
    this.movers = this.things.filter(e => e.look && (e.left !== null || e.moves));
    for (const e of this.things) if (e.cls === 'func_train') board(this, e);
  }

  /** Stands `mover` at a spawn (the first one unless you say) with the whole map as new. */
  start(mover, spawn = this.spawn) { this.reset(); this.mover = mover; this.home = spawn; this.settle(mover, spawn.pos); Object.assign(mover, { gravity: 1 }); return spawn; }
  settle(mover, pos) { Object.assign(mover, { crouched: false, crouching: 0, eye: BODY.eye }); mover.put(pos); }

  tick(mover, dt, ask = {}) {
    this.mover = mover; this.ask = ask; this.now += dt; this.busy = 0; this.deep = 0;
    if (this.waiting.length) { const due = this.waiting.filter(w => w.t <= this.now).sort((a, b) => a.t - b.t); if (due.length) { this.waiting = this.waiting.filter(w => w.t > this.now); for (const w of due) if (!w.by?.gone) w.go(); } }
    for (const e of this.movers) if (!e.gone && (e.left !== null || !still(e.vel) || !still(e.spin))) this.advance(e, dt);
    mover.tick(ask, dt);
    const { crouched } = mover, sunk = mover.ground?.open ? 0.1 * U : 0; // a block that has gone all the way down can leave you a hair above the teleport it was taking you to
    for (const e of this.triggers) if (e.on && !e.gone && this.isInside(e, sunk ? [mover.pos[0], mover.pos[1] - sunk, mover.pos[2]] : mover.pos, crouched)) e.inside(mover);
    for (const [e, vel] of [...mover.hits]) if (!e.gone && e.solid) e.touch?.(mover, vel);
    if (ask.use && !this.pressed) this.reach(mover, ask); this.pressed = !!ask.use;
    if (mover.wet && mover.water !== 'water') this.hurt((mover.water === 'lava' ? 50 : 4) * mover.wet * dt);
    const w = this.map.models[0], p = mover.pos, over = 4; if (!(p[1] > w.min[1] - over && p[1] < w.max[1] + 50 && p[0] > w.min[0] - over && p[0] < w.max[0] + over && p[2] > w.min[2] - over && p[2] < w.max[2] + over)) this.fell('void');
  }

  // ---------------------------------------------------------------- what is where

  /** Slides you from a to b past the world and every solid thing where it now is, except `not`. */
  sweep(a, b, crouched, not) {
    let best = this.map.trace(0, a, b, crouched); if (best.stuck) return { ...best, block: null }; let block = null; const tall = crouched ? BODY.crouched : BODY.tall, wide = BODY.half + 0.05;
    const x0 = Math.min(a[0], b[0]) - wide, x1 = Math.max(a[0], b[0]) + wide, y0 = Math.min(a[1], b[1]) - 0.05, y1 = Math.max(a[1], b[1]) + tall + 0.05, z0 = Math.min(a[2], b[2]) - wide, z1 = Math.max(a[2], b[2]) + wide;
    for (const e of this.solid) {
      if (!e.solid || e.gone || e === not) continue; const { at, min, max } = e;
      const turned = turning(e); if (!turned && (x0 > max[0] + at[0] || x1 < min[0] + at[0] || y0 > max[1] + at[1] || y1 < min[1] + at[1] || z0 > max[2] + at[2] || z1 < min[2] + at[2])) continue;
      const h = this.against(e, a, b, crouched, turned); if (h.stuck) return { t: 0, n: null, stuck: true, block: e }; if (h.t < best.t) { best = h; block = e; }
    }
    return { t: best.t, n: best.n, stuck: false, block };
  }
  /** One thing alone. If it has turned, you are turned the other way instead, about your middle, as the game does it. */
  against(e, a, b, crouched, turned = turning(e)) {
    if (!turned) return this.map.trace(e.model, less(a, e.at), less(b, e.at), crouched); const h = this.map.trace(e.model, this.local(e, a, crouched, turned), this.local(e, b, crouched, turned), crouched); return h.n ? { ...h, n: out(turned, h.n) } : h;
  }
  local(e, feet, crouched, turned = turning(e)) { if (!turned) return less(feet, e.at); const up = [0, (crouched ? BODY.crouched : BODY.tall) / 2, 0]; return less(into(turned, less(add(feet, up), e.at)), up); }
  isInside(e, feet, crouched) { return this.map.touches(e.model, this.local(e, feet, crouched), crouched); }
  whatsAt(p) {
    const w = this.map.contents(p); if (w !== 'empty') return w === 'sky' || w === 'ladder' ? 'empty' : w;
    for (const e of this.wet) if (!e.gone && this.map.contents(into(turning(e), less(p, e.at)), e.model) !== 'empty') return e.wet; return 'empty';
  }
  /** The ladder you are on, and which of its sides you face: the one between your middle and its middle. */
  rung(feet, crouched) {
    for (const e of this.ladders) {
      if (e.gone || !this.isInside(e, feet, crouched)) continue; const c = less(add(feet, [0, (crouched ? BODY.crouched : BODY.tall) / 2, 0]), e.at), mid = e.min.map((v, i) => (v + e.max[i]) / 2);
      e.sides ||= sides(this.map.models[e.model], e); let most = 0, n = null; for (const s of e.sides) { const from = s[0] * c[0] + s[1] * c[1] + s[2] * c[2] - s[3], to = s[0] * mid[0] + s[1] * mid[1] + s[2] * mid[2] - s[3]; if (from > 0 && to < from) { const t = from / (from - to); if (t > most) { most = t; n = s; } } }
      return { n: n ? n.slice(0, 3) : null };
    }
    return null;
  }

  // ---------------------------------------------------------------- moving, carrying and pushing

  show(e) { e.at = add(e.origin, e.offset); if (!e.look) return; const { look } = e; for (let i = 0; i < 3; i++) look.offset[i] = e.offset[i]; look.turn[0] = e.angles[2] * RAD; look.turn[1] = e.angles[1] * RAD; look.turn[2] = -e.angles[0] * RAD; }
  /** `left` is how long until the thing's next thought: usually, that it has arrived. A thing you block doesn't get any nearer to it. */
  advance(e, dt) {
    const t = e.left === null ? dt : Math.min(dt, e.left); if (t > 0 && (!still(e.vel) || !still(e.spin)) && !this.shift(e, t)) return;
    if (e.left !== null && (e.left -= t) < 1e-9) { const go = e.think; e.left = null; e.think = null; go?.(); this.show(e); }
  }
  /** Moves something, and you with it if you ride it or are in its way. False if you stopped it. */
  shift(e, t) {
    const m = this.mover, was = { offset: e.offset, angles: e.angles }, { at } = e, from = turning(e); e.offset = add(e.offset, e.vel, t); if (!still(e.spin)) e.angles = add(e.angles, e.spin, t); this.show(e); if (!e.solid || !m) return true;
    if (m.ground !== e && !this.against(e, m.pos, m.pos, m.crouched).stuck) return true;
    const up = [0, (m.crouched ? BODY.crouched : BODY.tall) / 2, 0], by = less(out(turning(e), into(from, less(add(m.pos, up), at))), less(add(m.pos, up), e.at)), pos = m.pos, h = this.sweep(pos, add(pos, by), m.crouched, e); if (!h.stuck) m.pos = add(pos, by, h.t);
    if (!this.sweep(m.pos, m.pos, m.crouched, null).stuck) return true;
    m.pos = pos; if (h.stuck) return true; // you were caught in something else already, so this isn't what stops it
    Object.assign(e, was); this.show(e); e.blocked?.(); return false;
  }
  /** Sends something to an offset at `speed` (the game's units a second), then calls `done`. */
  glide(e, to, speed, done) { const way = less(to, e.offset), d = long(way); if (d < 1e-6) { e.vel = [0, 0, 0]; done(); return; } const time = d / (Math.max(0.01, Math.abs(speed)) * U); e.vel = way.map(v => v / time); e.left = time; e.think = () => { e.offset = [...to]; e.vel = [0, 0, 0]; this.show(e); done(); }; }
  swing(e, to, speed, done) { const way = less(to, e.angles), d = long(way); if (d < 1e-6) { e.spin = [0, 0, 0]; done(); return; } const time = d / Math.max(0.01, Math.abs(speed)); e.spin = way.map(v => v / time); e.left = time; e.think = () => { e.angles = [...to]; e.spin = [0, 0, 0]; this.show(e); done(); }; }

  // ---------------------------------------------------------------- one thing setting off another

  later(wait, go, by) { if (this.waiting.length < WAITING) this.waiting.push({ t: this.now + wait, go, by }); }
  /** Uses everything called `name`. */
  fire(name, by, how = TOGGLE, value = 0) { if (!name || this.deep > 100) return; this.deep++; for (const e of this.names.get(name) || []) { if (e.gone || !e.use || ++this.busy > BUSY) continue; e.use(by, how, value); } this.deep--; }
  /** Sets off what `e` points at, after its delay, and removes what it is meant to kill. */
  targets(e, how = TOGGLE, value = 0, late = false) {
    const { target } = e, kill = e.raw.killtarget, delay = late ? 0 : num(e.raw.delay); if (!target && !kill) return;
    const go = by => { for (const k of (kill && this.names.get(kill)) || []) this.kill(k); this.fire(target, by, how, value); }; if (delay > 0) this.later(delay, () => go(null)); else go(e);
  }
  kill(e) { e.gone = true; e.solid = false; e.on = false; if (e.look) e.look.visible = false; if (this.mover?.ground === e) this.mover.ground = null; }
  /** Whether a lock (`master`) is open. */
  allowed(e) { const m = e.master && (this.names.get(e.master) || []).find(o => !o.gone); return !m || m.cls !== 'multisource' || m.unlocked(); }

  tell(type, more) { if (this.events.length >= HEARD) this.events.shift(); this.events.push({ type, ...more }); }
  /** A button, or a line you cross, that the map's own timer hangs on. */
  timing(e) { if ([e.target, e.name].some(n => START.test(n))) this.tell('start'); else if ([e.target, e.name].some(n => FINISH.test(n))) this.tell('finish'); }

  hurt(by) { this.health = Math.min(100, this.health - by); if (this.health <= 0) this.fell('hurt'); }
  fell(why) {
    const m = this.mover; if (this.now - this.last < 1) this.home = this.spawn; this.last = this.now; // straight back into it? Then that is no place to come back to
    this.health = 100; m.gravity = 1; this.settle(m, this.home.pos); this.tell('fall', { why, pos: [...this.home.pos], yaw: this.home.yaw });
  }

  /** The E key: what you look at, within 64 units of your middle. */
  reach(m, { yaw = 0, pitch = 0 }) {
    const mid = add(m.pos, [0, (m.crouched ? BODY.crouched : BODY.tall) / 2, 0]), eye = add(m.pos, [0, m.eye, 0]), look = [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)]; let best = null, most = -Infinity;
    for (const e of this.solid) {
      if (!e.usable || e.gone || !e.solid) continue; let off = 0; const aim = [0, 0, 0]; for (let i = 0; i < 3; i++) { const lo = e.min[i] + e.at[i], hi = e.max[i] + e.at[i]; off += Math.max(0, lo - mid[i], mid[i] - hi) ** 2; aim[i] = Math.max(lo, Math.min(hi, eye[i])) - eye[i]; }
      if (off > (64 * U) ** 2) continue; const d = long(aim), facing = d < 0.01 ? 1 : (aim[0] * look[0] + aim[1] * look[1] + aim[2] * look[2]) / d; if (facing > 0.7 && facing - (e.usable === 'knife' ? 2 : 0) > most) { most = facing - (e.usable === 'knife' ? 2 : 0); best = e; }
    }
    if (best) (best.press || best.use)(null, TOGGLE, 0);
  }
}

/** The flat sides of a model, as planes, for ladders. Its box, if it has no surfaces. */
function sides(model, e) {
  const list = []; for (const f of model.faces || []) { const n = f.normal, d = n[0] * f.positions[0] + n[1] * f.positions[1] + n[2] * f.positions[2]; if (list.length < 64 && !list.some(s => Math.abs(s[3] - d) < 1e-3 && s[0] * n[0] + s[1] * n[1] + s[2] * n[2] > 0.999)) list.push([n[0], n[1], n[2], d]); }
  return list.length >= 4 ? list : [0, 1, 2].flatMap(i => [1, -1].map(k => { const n = [0, 0, 0, k > 0 ? e.max[i] : -e.min[i]]; n[i] = k; return n; }));
}

// ---------------------------------------------------------------- what each sort of thing does

/** The way a door, button or push goes. */
function heading(raw) {
  let a = three(raw.angles); if (raw.angles === undefined && raw.angle !== undefined) { const v = num(raw.angle); a = v >= 0 ? [0, v, 0] : v === -1 ? [-90, 0, 0] : [90, 0, 0]; }
  if (!a[0] && !a[2] && (a[1] === -1 || a[1] === -2)) return [0, a[1] === -1 ? 1 : -1, 0]; return way(a);
}
const axis = f => f & 64 ? [0, 0, 1] : f & 128 ? [1, 0, 0] : [0, 1, 0];
/** How far something slides: its own depth that way, less its lip. */
const travel = (e, dir, lip) => { const size = less(e.max, e.min), far = Math.abs(dir[0] * size[0]) + Math.abs(dir[1] * size[1]) + Math.abs(dir[2] * size[2]) - lip * U; return dir.map(v => v * far); };
const wanted = (how, on) => how === TOGGLE || how === SET || (how === ON ? !on : on);

/** func_door and func_door_rotating. Most bhop blocks are doors that open downwards: your landing sets them off, and they carry you down to a trigger_teleport. */
function door(g, e, raw) {
  const f = e.flags, turns = e.cls === 'func_door_rotating', skin = num(raw.skin) | 0, speed = num(raw.speed) || 100; let shut = [0, 0, 0], open; e.moves = true;
  if (turns) { e.angles = three(raw.angles); shut = [...e.angles]; open = add(shut, axis(f), num(raw.distance) * (f & 2 ? -1 : 1)); if (f & 1) { [shut, open] = [open, shut]; e.angles = [...shut]; } } else { open = travel(e, heading(raw), num(raw.lip)); if (f & 1) { [shut, open] = [open, shut]; e.offset = [...shut]; } }
  e.wet = !turns && WET[skin] || null; e.solid = !(f & 8) && (turns || !skin); if (skin === -16) e.look.visible = false;
  let state = AT_BOTTOM, ready = !(f & 256); const go = (to, done) => turns ? g.swing(e, to, speed, done) : g.glide(e, to, speed, done);
  const up = () => { state = GOING_UP; let to = open; if (turns && !(f & 16) && !(f & 192) && g.mover) { const v = less(g.mover.pos, e.at), y = g.ask?.yaw || 0; if (v[0] * Math.cos(y) - v[2] * Math.sin(y) < 0) to = shut.map((s, i) => s * 2 - open[i]); } go(to, top); }; // a door on a hinge opens away from you
  const top = () => { state = AT_TOP; e.open = true; if (f & 32) ready = !(f & 256); else if (e.wait >= 0) { e.left = Math.max(1e-6, e.wait); e.think = down; } if (raw.netname && f & 1) g.fire(raw.netname, e); g.targets(e); };
  const down = () => { state = GOING_DOWN; e.open = false; go(shut, bottom); }, bottom = () => { state = AT_BOTTOM; ready = !(f & 256); g.targets(e); if (raw.netname && !(f & 1)) g.fire(raw.netname, e); };
  const activate = () => { if (!g.allowed(e)) return false; if (f & 32 && state === AT_TOP) down(); else { g.hurt(-num(raw.healthvalue)); up(); } return true; };
  e.touch = () => { if (ready && !e.name && activate()) ready = false; }; e.use = () => { if (state === AT_BOTTOM || (f & 32 && state === AT_TOP)) activate(); }; e.usable = !!(f & 256);
  e.blocked = () => { if (num(raw.dmg)) g.hurt(num(raw.dmg)); if (e.wait >= 0) { e.vel = [0, 0, 0]; e.spin = [0, 0, 0]; if (state === GOING_DOWN) up(); else down(); } };
}

function button(g, e, raw) {
  const f = e.flags, turns = e.cls === 'func_rot_button', speed = num(raw.speed) || 40, wait = e.wait || 1, stays = wait === -1; let shut = [0, 0, 0], open; e.solid = !(turns && f & 1); e.moves = true;
  if (turns) { e.angles = three(raw.angles); shut = [...e.angles]; open = add(shut, axis(f), num(raw.distance) * (f & 2 ? -1 : 1)); } else { open = travel(e, heading(raw), num(raw.lip) || 4); if (long(open) < U || f & 1) open = shut; }
  let state = AT_BOTTOM; const go = (to, done) => turns ? g.swing(e, to, speed, done) : g.glide(e, to, speed, done);
  const press = () => { if (!g.allowed(e)) return; g.tell('button', { name: e.name || e.target, model: e.model }); g.timing(e); state = GOING_UP; go(open, () => { if (!g.allowed(e)) return; state = AT_TOP; if (!stays && !(f & 32)) { e.left = Math.max(1e-6, wait); e.think = back; } g.targets(e); }); };
  const back = () => { state = GOING_DOWN; go(shut, () => { state = AT_BOTTOM; if (f & 32) g.targets(e); for (const m of g.names.get(e.target) || []) if (m.cls === 'multisource' && !m.gone) m.use(e, TOGGLE); }); };
  const any = () => { if (state === AT_BOTTOM) press(); else if (state === AT_TOP && !stays && f & 32) { if (f & 256) g.targets(e); back(); } }; e.usable = !(f & 256); if (e.usable) e.use = any; else { e.touch = any; if (num(raw.health) > 0) { e.usable = true; e.press = any; } }
}

/** Something you walk into. `go` runs on every tick that you are inside. */
const zone = (e, go, on = true) => { e.inside = go; e.on = on; };
const switched = (e, how) => { e.on = how === TOGGLE || how === SET ? !e.on : how === ON; };

function multiple(g, e, raw) {
  const once = e.cls === 'trigger_once' || e.wait < 0, wait = e.wait || 0.2; let next = -1; if (e.flags & 2) return;
  const go = () => { if (g.now < next || !g.allowed(e)) return; if (!(g.names.get(e.target) || []).some(o => o.cls === 'func_button')) g.timing(e); g.targets(e); if (once) e.on = false; else next = g.now + wait; }; zone(e, go); if (e.cls === 'trigger_counter') { let n = num(raw.count) || 2; e.on = false; e.use = () => { if (--n === 0) g.targets(e); }; }
}

/** func_train: goes from path_corner to path_corner. Many maps make their clock's digits from these. */
function board(g, e) { const c = (g.names.get(e.target) || []).find(o => !o.gone); if (!c) return; e.corner = c; e.target = c.target; e.offset = less(less(c.origin, e.origin), e.middle); g.show(e); if (!e.name) { e.left = 0.1; e.think = e.next; } else e.held = true; }
function train(g, e, raw) {
  e.solid = !(e.flags & 8); e.moves = true; e.middle = e.min.map((v, i) => (v + e.max[i]) / 2); e.held = false; e.corner = null; let speed = num(raw.speed) || 100, hits = 0; const spin = three(raw.avelocity);
  const wait = () => {
    e.spin = [0, 0, 0]; const c = e.corner; if (c.message === undefined) c.message = c.raw.message || ''; if (c.message) { g.fire(c.message, e); if (c.flags & 4) c.message = ''; }
    if (c.flags & 1 || e.held) { e.held = true; return; } if (c.wait) { if (c.wait > 0) { e.left = c.wait; e.think = e.next; } } else e.next();
  };
  e.next = () => {
    const c = (g.names.get(e.target) || []).find(o => !o.gone); if (!c) return; if (e.corner && num(e.corner.raw.speed)) speed = num(e.corner.raw.speed); e.target = c.target; e.corner = c; const to = less(less(c.origin, e.origin), e.middle);
    if (c.flags & 2) { if (g.now !== e.when) { e.when = g.now; hits = 0; } e.offset = to; e.vel = [0, 0, 0]; g.show(e); if (++hits > 50) { e.left = 0.1; e.think = e.next; return; } wait(); } else { e.spin = spin; g.glide(e, to, speed, wait); }
  };
  e.use = () => { if (e.held) { e.held = false; e.next(); } else { e.held = true; if (e.corner) e.target = e.corner.name; e.left = null; e.think = null; e.vel = [0, 0, 0]; e.spin = [0, 0, 0]; } };
  let sore = -1; e.blocked = () => { if (g.now >= sore) { sore = g.now + 0.5; g.hurt(num(raw.dmg) || 2); } };
}

/** func_plat: a lift. It waits at the bottom for you, unless it has a name. */
function lift(g, e, raw) {
  const speed = num(raw.speed) || 150, low = [0, -(num(raw.height) || (e.max[1] - e.min[1]) / U - 6) * U, 0], top = [0, 0, 0]; let state = e.name ? AT_TOP : AT_BOTTOM; e.solid = true; e.moves = true; if (!e.name) e.offset = [...low];
  const down = () => { state = GOING_DOWN; g.glide(e, low, speed, () => { state = AT_BOTTOM; }); }, up = () => { state = GOING_UP; g.glide(e, top, speed, () => { state = AT_TOP; if (!(e.flags & 1)) { e.left = 3; e.think = down; } }); };
  e.touch = m => { if (e.flags & 1 || m.ground !== e) return; if (state === AT_BOTTOM) up(); else if (state === AT_TOP && e.think === down) e.left = 1; }; e.use = (by, how) => { if (state === AT_TOP) { if (wanted(how, false) || !(e.flags & 1)) down(); } else if (state === AT_BOTTOM && wanted(how, true)) up(); };
  e.blocked = () => { g.hurt(1); if (state === GOING_UP) down(); else up(); };
}

const wall = (g, e) => { e.solid = true; }, relay = (g, e, raw) => { const how = raw.triggerstate === undefined || num(raw.triggerstate) === 0 ? OFF : num(raw.triggerstate) === 2 ? TOGGLE : ON; return () => { g.targets(e, how); if (e.flags & 1) g.kill(e); }; };
const SORTS = {
  func_door: door, func_door_rotating: door, func_water: door, func_button: button, func_rot_button: button, func_wall: wall, func_train: train, func_plat: lift,
  func_wall_toggle(g, e) { const set = on => { e.solid = on; e.look.visible = on; if (!on && g.mover?.ground === e) g.mover.ground = null; }; set(!(e.flags & 1)); e.solidLater = true; e.use = (by, how) => { if (wanted(how, e.solid)) set(!e.solid); }; },
  func_conveyor(g, e, raw) { e.solid = !(e.flags & 2); let speed = num(raw.speed) || 100; const dir = heading(raw), set = () => { e.push = e.flags & 1 ? null : dir.map(v => v * speed * U); }; set(); e.use = () => { speed = -speed; set(); }; },
  func_illusionary(g, e, raw) { e.wet = WET[num(raw.skin)] || null; if (num(raw.skin) === -16) e.look.visible = false; },
  func_ladder() {},
  func_breakable(g, e, raw) {
    const f = e.flags, tough = num(raw.material) === 7; e.solid = true; let going = false; const die = () => { if (e.gone) return; const named = e.name; g.kill(e); if (named) e.target = e.raw.target || ''; g.targets(e); }; if (!tough) e.use = die; if (!(f & 1) && !tough) { e.usable = 'knife'; e.press = die; }
    if (f & 1 || tough) return; e.touch = (m, vel) => {
      if (f & 2) { const d = long(vel) / U * 0.01; if (d >= num(raw.health)) { die(); g.hurt(d / 4); return; } }
      if (f & 4 && !going && m.ground === e) { going = true; g.later(num(raw.delay) || 0.1, die, e); }
    };
  },
  func_rotating(g, e, raw) {
    const f = e.flags, ax = (f & 4 ? [0, 0, 1] : f & 8 ? [1, 0, 0] : [0, 1, 0]).map(v => v * (f & 2 ? -1 : 1)), speed = Math.max(0, num(raw.speed)), most = ax.map(v => v * speed), step = Math.min(1, Math.max(0.01, (num(raw.fanfriction) || 100) / 100)); e.solid = !(f & 64); e.angles = three(raw.angles); e.moves = true; let on = false, part = 0;
    const ramp = () => { part = Math.max(0, Math.min(1, part + (on ? step : -step))); e.spin = most.map(v => v * part); if (part !== (on ? 1 : 0)) { e.left = 0.1; e.think = ramp; } }; e.use = () => { on = !on; if (f & 16) ramp(); else { part = on ? 1 : 0; e.spin = most.map(v => v * part); } };
    if (f & 1) { e.left = 1.5; e.think = () => e.use(); } const harm = () => g.hurt(num(raw.dmg)); e.blocked = harm; if (f & 32) e.touch = m => { const d = long(e.spin) / 10, v = less(m.pos, add(e.at, e.min.map((c, i) => (c + e.max[i]) / 2))), l = long(v) || 1; g.hurt(d); m.vel = v.map(c => c / l * d * U); };
  },

  trigger_teleport(g, e, raw) {
    if (e.flags & 2) return; zone(e, m => {
      if (!g.allowed(e)) return; const to = (g.names.get(e.target) || []).find(o => !o.gone); if (!to) return; const mark = raw.landmark && (g.names.get(raw.landmark) || [])[0], pos = mark ? add(to.origin, less(m.pos, mark.origin)) : [to.origin[0], to.origin[1] + U, to.origin[2]];
      const keep = e.flags & 512 || mark, vel = [...m.vel]; const yaw = e.flags & 256 ? g.ask.yaw || 0 : to.yaw; // 256 and 512 are newer servers' own: keep looking the way you were, and keep your speed
      if (keep) { m.put(pos, e.flags & 1024 ? [-Math.sin(to.yaw) * m.speed, vel[1], -Math.cos(to.yaw) * m.speed] : vel); } else { m.put(pos); g.home = { pos, yaw: to.yaw }; } g.tell('teleport', { pos: [...pos], yaw }); g.targets({ ...e, target: '' });
    });
  },
  trigger_push(g, e, raw) {
    const dir = heading(raw).map(v => v * (num(raw.speed) || 100) * U); zone(e, m => {
      if (e.flags & 1) { m.vel = add(m.vel, dir); if (m.vel[1] > 0) m.ground = null; g.kill(e); } else { m.base = m.based ? add(m.base, dir) : [...dir]; m.based = true; }
    }, !(e.flags & 2)); e.use = (by, how) => switched(e, TOGGLE);
  },
  trigger_hurt(g, e, raw) {
    const dmg = num(raw.dmg ?? raw.damage) / 2; let next = -1; zone(e, () => { if (e.flags & 8 || g.now < next) return; next = g.now + 0.5; if (dmg > 0 && g.health - dmg <= 0) next = -1; g.targets(e); if (e.flags & 1) e.target = ''; g.hurt(dmg); }, !(e.flags & 2)); if (e.name) e.use = () => { e.on = !e.on; };
  },
  trigger_multiple: multiple, trigger_once: multiple, trigger_counter: multiple,
  trigger_gravity(g, e, raw) { zone(e, m => { m.gravity = num(raw.gravity) || 1; }); },
  trigger_relay(g, e, raw) { e.use = relay(g, e, raw); },
  trigger_auto(g, e, raw) { const go = relay(g, e, raw); g.later(0.1, () => { if (!raw.globalstate || g.globals.get(raw.globalstate) === 1) go(); }, e); },
  trigger_changetarget(g, e, raw) { e.use = () => { const t = (g.names.get(e.target) || []).find(o => !o.gone); if (t) t.target = raw.m_iszNewTarget || ''; }; },
  multi_manager(g, e, raw) {
    const own = /^(classname|targetname|target|origin|angles?|spawnflags|wait|delay|master|globalname|model|style|speed|health|message|netname|killtarget)$/, list = Object.entries(raw).filter(([k]) => k && !own.test(k)).slice(0, 16).map(([k, v]) => [k.split('#')[0], Math.max(0, num(v))]).sort((a, b) => a[1] - b[1]); let running = false;
    e.calls = list.map(l => l[0]); e.use = () => { if (running) return; const end = list.at(-1)?.[1] || 0; running = !(e.flags & 1) && end > 0; for (const [name, t] of list) if (t > 0) g.later(t, () => g.fire(name, e), e); else g.fire(name, e); if (running) g.later(end, () => { running = false; }, e); };
  },
  multisource(g, e, raw) {
    const state = new Map(); let sources = null; const list = () => sources ||= new Set(g.things.filter(o => o !== e && (o.raw.target === e.name || o.calls?.includes(e.name))));
    e.unlocked = () => [...list()].every(o => state.get(o)) && (!raw.globalstate || g.globals.get(raw.globalstate) === 1); e.use = by => { if (!list().has(by)) return; state.set(by, !state.get(by)); if (e.unlocked()) g.targets(e, raw.globalstate ? TOGGLE : ON); };
  },
  env_global(g, e, raw) { const key = raw.globalstate; if (!key) return; if (e.flags & 1 && !g.globals.has(key)) g.globals.set(key, num(raw.initialstate)); e.use = () => { const mode = num(raw.triggermode), was = g.globals.get(key) || 0; g.globals.set(key, mode === 3 ? was ? 0 : 1 : mode); }; },
  env_render(g, e, raw) { e.use = () => { for (const o of g.names.get(e.target) || []) if (o.look) { if (!(e.flags & 4)) o.look.mode = num(raw.rendermode) | 0; o.look.alpha = !o.look.mode ? 1 : e.flags & 2 ? o.look.alpha : Math.max(0, Math.min(1, num(raw.renderamt) / 255)); } }; },
  game_counter(g, e, raw) { const first = num(raw.frags); let n = first; e.use = (by, how, value) => { if (!g.allowed(e)) return; n = how === SET ? value : n + (how === OFF ? -1 : 1); if (n !== num(raw.health)) return; g.targets(e); if (e.flags & 1) g.kill(e); if (e.flags & 2) n = first; }; },
  game_counter_set(g, e, raw) { e.use = () => { if (g.allowed(e)) g.targets(e, SET, num(raw.frags)); if (e.flags & 1) g.kill(e); }; },
  game_text(g, e, raw) { e.use = () => { const text = String(raw.message || '').replace(/\\n/g, '\n').slice(0, 300); if (text && g.allowed(e)) g.tell('message', { text }); g.targets(e); }; },
  game_player_hurt(g, e, raw) { e.use = () => { if (g.allowed(e)) g.hurt(num(raw.dmg)); if (e.flags & 1) g.kill(e); }; },
  info_teleport_destination() {}
};
