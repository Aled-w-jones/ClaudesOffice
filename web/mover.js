// How you move in the bunnyhop and surf rooms: Counter-Strike's own rules, in metres (40 of its units to 1 m). No three.js in here, so the tests can play the maps too.
// Two ways to use it. Our own maps give it blocks, and move by tick(). Real Counter-Strike maps give it a `trace` instead, and move by step(), which follows the game's own pm_shared line by line:
// crouching, ladders, water, pushes, 45-unit jumps and its narrower, taller you.
// Everything solid in our own maps is a convex block: { planes: [nx, ny, nz, d][], faces: [[x, y, z]…][], min, max }. You are an upright box, and `pos` is the middle of the soles of your feet.
export const U = 1 / 40, TICK = 1 / 128, HALF = 0.4, TALL = 1.8, EYE = 1.6;
const GRAVITY = 800 * U, JUMP = 301.99 * U, RUN = 250 * U, FRICTION = 4, STOP = 75 * U, GRIP = 5, AIR_MOST = 30 * U, FASTEST = 3500 * U, STEP = 18 * U, FLAT = 0.7, SKIN = 0.001, GRAZE = 0.002;

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => { const l = Math.hypot(...a); return l < 1e-7 ? null : a.map(v => v / l); };

// The real game's numbers, for real maps. A server that runs these maps lets you hold jump, and leaves out the slowing after a jump and the top speed for one.
const LEAP = Math.sqrt(2 * 800 * 45) * U, QUICKEST = 2000 * U, EDGE = 2, SLOW = 0.333, CLIMB = 200 * U, SWIM = 100 * U, LOW = 18 * U, DUCK_TIME = 0.4, HAIR = 0.1 * U;
export const BODY = { half: 16 * U, tall: 72 * U, crouched: 36 * U, eye: 53 * U, crouchedEye: 30 * U };
/** Where to try when you are caught in something: a hair any way first, then a little further, and up. */
const NUDGES = [0.125, 2].flatMap(d => [0, 1, -1].flatMap(y => [0, 1, -1].flatMap(x => [0, 1, -1].map(z => d < 1 ? [x * d, y * d, z * d] : [x * d, y === 0 ? 0 : y > 0 ? 1 : 6, z * d])))).map(p => p.map(v => v * U)).sort((a, b) => Math.hypot(...a) - Math.hypot(...b)).slice(1);

/** The smallest convex block round some points. `look` is anything the map wants to remember about it, such as { color }. */
export function hull(points, look = {}) {
  const planes = [], faces = [], add = (n, face) => {
    const d = Math.max(...points.map(p => dot(n, p))); if (planes.some(q => dot(q, n) > 0.99999 && Math.abs(q[3] - d) < 1e-4)) return; planes.push([...n, d]);
    if (!face) return; const on = points.filter(p => d - dot(n, p) < 1e-4), mid = [0, 1, 2].map(i => on.reduce((s, p) => s + p[i], 0) / on.length), u = unit(minus(on[0], mid)), v = cross(n, u);
    faces.push(on.map(p => [Math.atan2(dot(minus(p, mid), v), dot(minus(p, mid), u)), p]).sort((a, b) => a[0] - b[0]).map(e => e[1]));
  };
  for (let i = 0; i < points.length; i++) for (let j = i + 1; j < points.length; j++) for (let k = j + 1; k < points.length; k++) {
    const n = unit(cross(minus(points[j], points[i]), minus(points[k], points[i]))); if (!n) continue; const at = dot(n, points[i]), off = points.map(p => dot(n, p) - at);
    if (off.every(o => o < 1e-5)) add(n, true); else if (off.every(o => o > -1e-5)) add(n.map(v => -v), true);
  }
  // Extra planes along the edges, so that your box slides over them instead of catching on thin air.
  for (const n of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) add(n);
  for (const f of faces.slice()) f.forEach((p, i) => { const e = minus(f[(i + 1) % f.length], p); for (const a of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) { const n = unit(cross(e, a)); if (!n) continue; for (const m of [n, n.map(v => -v)]) if (points.every(q => dot(m, q) - dot(m, p) < 1e-5)) add(m); } });
  return { planes, faces, look, min: [0, 1, 2].map(i => Math.min(...points.map(p => p[i]))), max: [0, 1, 2].map(i => Math.max(...points.map(p => p[i]))) };
}

/** An upright box between two corners. */
export const box = (x0, y0, z0, x1, y1, z1, look) => hull([x0, x1].flatMap(x => [y0, y1].flatMap(y => [z0, z1].map(z => [x, y, z]))), look);

/** Whether someone standing at `pos` touches the box { min, max }. */
export const touches = (pos, { min, max }) => pos[0] + HALF > min[0] && pos[0] - HALF < max[0] && pos[1] + TALL > min[1] && pos[1] < max[1] && pos[2] + HALF > min[2] && pos[2] - HALF < max[2];

export class Mover {
  /**
   * `air` is how hard you can turn in the air: Counter-Strike's sv_airaccelerate.
   * For a real map, give these too (entities.js does):
   *   trace(a, b, crouched) -> { t, n, stuck, block }: slides your body between two places for your feet. `block` is what you hit, and { push: [x, y, z] } on it carries you along
   *   contents(point) -> 'empty', 'solid', 'water', 'slime' or 'lava'
   *   ladder(feet, crouched) -> null, or { n }: which way the ladder you are on faces (n is null deep inside one)
   *   jump: how fast you leave the ground, m/s. fastest: the most speed along any one direction
   */
  constructor(blocks, { air = 100, trace, contents, ladder, jump = LEAP, fastest = QUICKEST } = {}) {
    Object.assign(this, { blocks, air, pos: [0, 0, 0], vel: [0, 0, 0], ground: null, jumped: false, real: !!trace });
    if (trace) Object.assign(this, { given: trace, contents: contents || (() => 'empty'), ladder: ladder || (() => null), leap: jump, fastest, base: [0, 0, 0], based: false, gravity: 1, hits: new Map(), crouched: false, crouching: 0, wet: 0, climbing: false, hopping: null, held: false, eye: BODY.eye });
  }

  put(pos, vel = [0, 0, 0]) { this.pos = [...pos]; this.vel = [...vel]; this.ground = null; if (this.real) { this.hits.clear(); this.base = [0, 0, 0]; this.based = false; this.hopping = null; this.climbing = false; } }
  get speed() { return Math.hypot(this.vel[0], this.vel[2]); }

  /** Slides your box from a to b. { t: how far it got, 0 to 1, n: what it hit, stuck } */
  trace(a, b) {
    if (this.real) return this.given(a, b, this.crouched);
    const best = { t: 1, n: null, block: null, stuck: false }, lo = [0, 1, 2].map(i => Math.min(a[i], b[i]) - (i === 1 ? 0 : HALF) - 0.01), hi = [0, 1, 2].map(i => Math.max(a[i], b[i]) + (i === 1 ? TALL : HALF) + 0.01), met = [];
    for (const s of this.blocks) {
      if (lo[0] > s.max[0] || hi[0] < s.min[0] || lo[1] > s.max[1] || hi[1] < s.min[1] || lo[2] > s.max[2] || hi[2] < s.min[2]) continue;
      met.length = 0; let enter = -1, at = 0, leave = 1, hit = null, inside = true, miss = false, near = -Infinity, out = null;
      for (const p of s.planes) {
        const d = p[3] + HALF * (Math.abs(p[0]) + Math.abs(p[2])) + (p[1] < 0 ? -p[1] * TALL : 0), da = dot(p, a) - d, db = dot(p, b) - d;
        if (da > 0) inside = false; if (da > near) { near = da; out = p; } if (da > 0 && db >= da - 1e-7) { miss = true; break; } // sliding along it is not hitting it
        if (da <= 0 && db <= 0) continue;
        if (da > db) { const t = da / (da - db); met.push(p, t, da, da - db); if (t > enter) { enter = t; at = Math.max(0, (da - SKIN) / (da - db)); hit = p; } } else leave = Math.min(leave, (da + SKIN) / (da - db));
      }
      if (miss) continue; if (inside) { best.stuck = true; best.t = 0; best.block = s; best.n = out; best.deep = -near; continue; }
      // You meet the side you cross last. But where two pieces of a ramp join, that can be the hidden end of the second, by a hair, and it would stop you dead. So on an edge, the side you meet more gently wins.
      if (hit) { let least = Infinity; for (let i = 0; i < met.length; i += 4) { if (met[i] === hit) least = Math.min(least, met[i + 3]); } for (let i = 0; i < met.length; i += 4) if (met[i + 3] < least && (enter - met[i + 1]) * met[i + 3] < GRAZE) { least = met[i + 3]; hit = met[i]; at = Math.max(0, (met[i + 2] - SKIN) / met[i + 3]); } }
      if (hit && enter < leave && at < best.t) Object.assign(best, { t: at, n: hit, block: s });
    }
    return best;
  }

  /** Carries you along for one tick, sliding off whatever is in the way. */
  slide(dt) {
    let left = dt; const met = [], first = [...this.vel];
    for (let go = 0; go < 4 && left > 0; go++) {
      const to = this.pos.map((p, i) => p + this.vel[i] * left), hit = this.trace(this.pos, to);
      if (hit.stuck) { this.pos = this.pos.map((p, i) => p + hit.n[i] * (hit.deep + SKIN)); continue; } // rounding can leave you a hair inside something, so ease out the nearest way
      if (hit.t > 0) this.pos = this.pos.map((p, i) => p + (to[i] - p) * hit.t); if (!hit.n) return; left *= 1 - hit.t; met.push(hit.n);
      const off = (v, n) => { const k = dot(v, n); return k < 0 ? v.map((c, i) => c - n[i] * k) : v; };
      const good = met.map(n => off(first, n)).find(v => met.every(n => dot(v, n) > -1e-6));
      if (good) this.vel = good; else if (met.length === 2) { const d = unit(cross(met[0], met[1])); const k = d ? dot(d, this.vel) : 0; this.vel = d ? d.map(c => c * k) : [0, 0, 0]; } else { this.vel = [0, 0, 0]; return; }
      if (dot(this.vel, first) <= 0) { this.vel = [0, 0, 0]; return; }
    }
  }

  push(wx, wz, want, most, grip, dt) { const room = Math.min(want, most) - (this.vel[0] * wx + this.vel[2] * wz); if (room <= 0) return; const a = Math.min(grip * want * dt, room); this.vel[0] += wx * a; this.vel[2] += wz * a; }

  /** One tick (TICK seconds). `ask` is { f, s, yaw, jump }: forward and right from -1 to 1, and which way you face (0 looks along -z, and more turns left). */
  tick(ask, dt = TICK) {
    if (this.real) return this.step(ask, dt); const { f = 0, s = 0, yaw = 0, jump = false } = ask;
    const v = this.vel; this.jumped = false; if (!this.ground) v[1] -= GRAVITY * dt / 2;
    if (this.ground && jump) { v[1] = JUMP - GRAVITY * dt / 2; this.ground = null; this.jumped = true; } // hold jump to keep hopping: you leave before the floor can slow you
    const n = Math.hypot(f, s), wx = n ? (-Math.sin(yaw) * f + Math.cos(yaw) * s) / n : 0, wz = n ? (-Math.cos(yaw) * f - Math.sin(yaw) * s) / n : 0, want = n ? RUN : 0;
    if (this.ground) {
      const sp = Math.hypot(v[0], v[2]), k = sp ? Math.max(0, sp - Math.max(sp, STOP) * FRICTION * dt) / sp : 0; v[0] *= k; v[2] *= k; v[1] = 0; this.push(wx, wz, want, want, GRIP, dt); this.walk(dt);
    } else { this.push(wx, wz, want, AIR_MOST, this.air, dt); for (let i = 0; i < 3; i++) this.vel[i] = Math.max(-FASTEST, Math.min(FASTEST, this.vel[i])); this.slide(dt); }
    if (!this.ground) this.vel[1] -= GRAVITY * dt / 2; this.feel();
  }

  /** On foot: like sliding, but it climbs low steps and follows gentle slopes down. */
  walk(dt) {
    const pos = [...this.pos], vel = [...this.vel]; this.slide(dt); const flat = { pos: this.pos, vel: this.vel }, far = p => Math.hypot(p[0] - pos[0], p[2] - pos[2]);
    this.pos = pos; this.vel = vel; const drop = by => { const to = [this.pos[0], this.pos[1] + by, this.pos[2]], h = this.trace(this.pos, to); if (!h.stuck) this.pos[1] += by * h.t; return h; };
    drop(STEP); this.slide(dt); const h = drop(-STEP * 2); if (h.stuck || !h.n || h.n[1] < FLAT || far(this.pos) < far(flat.pos) + 1e-6) { this.pos = flat.pos; this.vel = flat.vel; const d = drop(-STEP); if (!d.n || d.n[1] < FLAT) this.pos = flat.pos; }
  }

  /** Are you standing on something? Slopes too steep to stand on are for surfing. */
  feel() { if (this.vel[1] > 140 * U) { this.ground = null; return; } const h = this.trace(this.pos, [this.pos[0], this.pos[1] - 0.05, this.pos[2]]); this.ground = h.n && h.n[1] >= FLAT ? h.block : null; if (this.ground) { this.pos[1] -= 0.05 * h.t; this.vel[1] = 0; } }

  // ---------------------------------------------------------------- real maps, as in the game's pm_shared

  /** One tick on a real map. `ask` also has pitch (up is more) and crouch. Hold jump to keep hopping. Afterwards `hits` holds everything you bumped into or stand on, each with your speed as you met it. */
  step({ f = 0, s = 0, yaw = 0, pitch = 0, jump = false, crouch = false }, dt = TICK) {
    this.jumped = false; this.hits.clear();
    // A push (from the floor, or from something you are inside) carries you while it lasts. When it stops, you keep the speed.
    const belt = this.ground?.push; if (belt) { this.base = this.based ? this.base.map((v, i) => v + belt[i]) : [...belt]; this.based = true; }
    if (!this.based) { this.vel = this.vel.map((v, i) => v + this.base[i] * (1 + dt / 2)); this.base = [0, 0, 0]; } this.based = false;
    if (!this.free()) return; // stuck fast
    this.stand(); let rung = this.ladder(this.pos, this.crouched); const most = RUN * (this.crouch(crouch, dt) ? SLOW : 1);
    const n = Math.max(1, Math.hypot(f, s)), ask = { f: f / n, s: s / n, yaw, pitch, jump, most };
    this.climbing = !!rung; if (rung) { this.climb(rung.n, ask); if (jump && rung.n) rung = null; else { this.wade(); this.carry(() => this.fly(dt)); return; } }
    if (this.wet < 2) this.fall(dt);
    if (this.hopping) { // out of the water and over the edge
      this.hopping.left -= dt; const { way } = this.hopping; if (this.hopping.left < 0 || !this.wet) this.hopping = null; this.vel[0] = way[0]; this.vel[2] = way[2]; this.fly(dt); this.wade(); return;
    }
    if (this.wet >= 2) { if (this.wet === 2) this.hopOut(yaw); if (this.vel[1] < 0) this.hopping = null; if (jump && !this.hopping) { this.ground = null; this.vel[1] = this.water === 'water' ? SWIM : this.water === 'slime' ? SWIM * 0.8 : SWIM / 2; } this.swim(ask, dt); this.uncarry(); this.stand(); return; }
    if (jump && !this.climbing && this.ground) { this.ground = null; this.jumped = true; this.vel[1] = this.leap; this.vel[1] -= this.gravity * GRAVITY * dt / 2; }
    const wx = -Math.sin(yaw) * ask.f + Math.cos(yaw) * ask.s, wz = -Math.cos(yaw) * ask.f - Math.sin(yaw) * ask.s, l = Math.hypot(wx, wz), want = l * most, x = l ? wx / l : 0, z = l ? wz / l : 0;
    if (this.ground) { this.vel[1] = 0; this.rub(dt); this.limit(); this.push(x, z, want, want, GRIP, dt); this.stride(dt); }
    else { this.limit(); this.push(x, z, want, AIR_MOST, this.air, dt); this.carry(() => this.fly(dt), false); }
    this.stand(); this.uncarry(); this.limit(); if (this.wet < 2) this.vel[1] -= this.gravity * GRAVITY * dt / 2; if (this.ground) this.vel[1] = 0;
  }

  /** Remembers what you ran into, and how fast you were going when you did. */
  bump(block) { if (!this.hits.has(block)) this.hits.set(block, [...this.vel]); }
  limit() { for (let i = 0; i < 3; i++) this.vel[i] = Math.max(-this.fastest, Math.min(this.fastest, this.vel[i])); }
  /** Half a tick of falling before you move (the other half comes after), and any push up or down. */
  fall(dt) { if (this.hopping) return; this.vel[1] += this.base[1] * dt - this.gravity * GRAVITY * dt / 2; this.base[1] = 0; this.limit(); }
  carry(go, after = true) { for (let i = 0; i < 3; i++) this.vel[i] += this.base[i]; go(); if (after) this.uncarry(); }
  uncarry() { for (let i = 0; i < 3; i++) this.vel[i] -= this.base[i]; }

  /** Makes sure that you aren't inside anything, moving you a little if need be. False if you are stuck fast. */
  free() {
    const at = this.pos, blocked = p => this.given(p, p, this.crouched), h = blocked(at); if (!h.stuck) return true; if (h.block) this.bump(h.block);
    for (const d of NUDGES) { const p = at.map((v, i) => v + d[i]); if (!blocked(p).stuck) { this.pos = p; return true; } } return false;
  }

  /** How deep in water you are (0 dry, 1 feet, 2 waist, 3 eyes), and whether you stand on something flat enough. */
  stand() {
    this.wade(); if (this.vel[1] > 180 * U) { this.ground = null; return; }
    const to = [this.pos[0], this.pos[1] - 2 * U, this.pos[2]], h = this.trace(this.pos, to); this.ground = h.n && h.n[1] >= FLAT ? h.block || WORLD : null;
    if (this.ground) { this.hopping = null; if (this.wet < 2 && !h.stuck) this.pos[1] -= 2 * U * h.t; } if (h.n && h.block) this.bump(h.block);
  }
  wade() {
    const at = up => { const c = this.contents([this.pos[0], this.pos[1] + up, this.pos[2]]); return c === 'water' || c === 'slime' || c === 'lava' ? c : null; };
    this.water = at(U); this.wet = !this.water ? 0 : !at((this.crouched ? BODY.crouched : BODY.tall) / 2) ? 1 : !at(this.eye) ? 2 : 3;
  }

  /** Crouching takes 0.4 s on the ground and no time in the air, where it lifts your feet. True while you are slowed by it. */
  crouch(want, dt) {
    const pressed = want && !this.held; this.held = want; if (!want && !this.crouched && !this.crouching) return false;
    if (want) {
      if (pressed && !this.crouched) this.crouching = 1e-9; else if (this.crouching) this.crouching += dt;
      if (this.crouching && (this.crouching >= DUCK_TIME || !this.ground)) { const flying = !this.ground; this.crouching = 0; this.crouched = true; this.eye = BODY.crouchedEye; if (flying) this.pos[1] += LOW; else this.stand(); }
      else if (this.crouching) { const k = this.crouching / DUCK_TIME, part = k * k * (3 - 2 * k); this.eye = BODY.crouchedEye * part + BODY.eye * (1 - part); }
    } else { // up again, if there is room. Let go halfway down and the game pops you up by 18 units: players use it to climb
      const up = this.crouched ? this.ground ? 0 : -LOW : this.ground ? LOW : 0, p = [this.pos[0], this.pos[1] + up, this.pos[2]];
      if (!this.given(p, p, false).stuck) { this.pos = p; this.crouched = false; this.crouching = 0; this.eye = BODY.eye; this.stand(); }
    }
    return true;
  }

  /** The game's friction, doubled where your next step would be over an edge. */
  rub(dt) {
    const v = this.vel, sp = Math.hypot(v[0], v[2]); if (sp < HAIR) return; const a = [this.pos[0] + v[0] / sp * BODY.half, this.pos[1], this.pos[2] + v[2] / sp * BODY.half], edge = this.trace(a, [a[0], a[1] - 34 * U, a[2]]);
    const k = Math.max(0, sp - Math.max(sp, STOP) * FRICTION * (edge.t === 1 && !edge.stuck ? EDGE : 1) * dt) / sp; v[0] *= k; v[2] *= k;
  }

  /** The game's PM_FlyMove: slides off up to four things in one tick. */
  fly(dt) {
    let left = dt, moved = 0, met = []; const first = [...this.vel]; let from = [...this.vel];
    const off = (v, n) => { const k = dot(v, n); return v.map((c, i) => { const r = c - n[i] * k; return Math.abs(r) < HAIR ? 0 : r; }); };
    for (let go = 0; go < 4 && (this.vel[0] || this.vel[1] || this.vel[2]); go++) {
      const to = this.pos.map((p, i) => p + this.vel[i] * left), h = this.trace(this.pos, to); if (h.stuck) { this.vel = [0, 0, 0]; return; } moved += h.t;
      if (h.t > 0) { this.pos = this.pos.map((p, i) => p + (to[i] - p) * h.t); from = [...this.vel]; met = []; } if (h.t === 1 || !h.n) break;
      if (h.block) this.bump(h.block); left -= left * h.t; met.push(h.n);
      if (met.length === 1 && !this.ground && !this.climbing) { this.vel = from = off(from, h.n); continue; }
      const good = met.map(n => off(from, n)).find((v, i) => met.every((n, j) => j === i || dot(v, n) >= 0));
      if (good) this.vel = good; else if (met.length === 2) { const d = cross(met[0], met[1]), k = dot(d, off(from, met[1])); this.vel = d.map(c => c * k); } else { this.vel = [0, 0, 0]; break; }
      if (dot(this.vel, first) <= 0) { this.vel = [0, 0, 0]; break; }
    }
    if (!moved) this.vel = [0, 0, 0];
  }

  /** The game's PM_WalkMove: straight on, or else the better of sliding along and stepping up 18 units. */
  stride(dt) {
    for (let i = 0; i < 3; i++) this.vel[i] += i === 1 ? 0 : this.base[i]; if (Math.hypot(...this.vel) < U) { this.vel = [0, 0, 0]; return; }
    const to = [this.pos[0] + this.vel[0] * dt, this.pos[1], this.pos[2] + this.vel[2] * dt], h = this.trace(this.pos, to); if (h.t === 1 && !h.stuck) { this.pos = to; return; }
    const pos = [...this.pos], vel = [...this.vel], far = p => (p[0] - pos[0]) ** 2 + (p[2] - pos[2]) ** 2, lift = by => { const t = this.trace(this.pos, [this.pos[0], this.pos[1] + by, this.pos[2]]); return { ...t, go: () => { if (!t.stuck) this.pos[1] += by * t.t; } }; };
    this.fly(dt); const low = { pos: this.pos, vel: this.vel }; this.pos = [...pos]; this.vel = vel; lift(STEP).go(); this.fly(dt); const d = lift(-STEP);
    if ((d.n || d.stuck) && !(d.n?.[1] >= FLAT)) { this.pos = low.pos; this.vel = low.vel; return; } d.go();
    if (!d.n || far(low.pos) > far(this.pos)) { this.pos = low.pos; this.vel = low.vel; } else this.vel[1] = low.vel[1];
  }

  /** Up, down and across a ladder: you go where you look. Jump throws you off it. */
  climb(n, { f, s, yaw, pitch, jump, most }) {
    if (!n) return; if (jump) { this.vel = n.map(v => v * 270 * U); return; } if (!f && !s) { this.vel = [0, 0, 0]; return; }
    const sp = Math.min(CLIMB * (most < RUN ? SLOW : 1), RUN), a = Math.sign(f) * sp, b = Math.sign(s) * sp, v = [-Math.sin(yaw) * Math.cos(pitch) * a + Math.cos(yaw) * b, Math.sin(pitch) * a, -Math.cos(yaw) * Math.cos(pitch) * a - Math.sin(yaw) * b];
    const across = unit(cross([0, 1, 0], n)) || [0, 0, 0], into = dot(v, n), up = cross(n, across); this.vel = v.map((c, i) => c - n[i] * into - up[i] * into);
    if (into > 0 && this.contents([this.pos[0], this.pos[1] - U, this.pos[2]]) === 'solid') this.vel = this.vel.map((c, i) => c + n[i] * CLIMB);
  }

  /** The game's PM_WaterMove. */
  swim({ f, s, yaw, pitch, most }, dt) {
    const go = [-Math.sin(yaw) * Math.cos(pitch) * f + Math.cos(yaw) * s, Math.sin(pitch) * f, -Math.cos(yaw) * Math.cos(pitch) * f - Math.sin(yaw) * s].map(v => v * most); if (!f && !s) go[1] -= 60 * U;
    const l = Math.hypot(...go), want = Math.min(l, most) * 0.8; for (let i = 0; i < 3; i++) this.vel[i] += this.base[i];
    const sp = Math.hypot(...this.vel), slow = Math.max(0, sp - dt * sp * FRICTION); if (sp) this.vel = this.vel.map(v => v * slow / sp); if (want < HAIR) return;
    const a = Math.min(GRIP * want * dt, want - slow); if (a > 0) this.vel = this.vel.map((v, i) => v + go[i] / l * a);
    const to = this.pos.map((p, i) => p + this.vel[i] * dt), h = this.trace([to[0], to[1] + STEP + U, to[2]], to); if (!h.stuck) { if (h.block) this.bump(h.block); this.pos = [to[0], to[1] + (STEP + U) * (1 - h.t), to[2]]; } else this.fly(dt);
  }

  /** At the surface, facing a low edge: over you go. */
  hopOut(yaw) {
    if (this.hopping || this.vel[1] < -180 * U) return; const w = [-Math.sin(yaw), 0, -Math.cos(yaw)]; if (this.speed && dot([this.vel[0], 0, this.vel[2]], w) < 0) return;
    const try_ = up => { const a = [this.pos[0], this.pos[1] + up, this.pos[2]]; return this.given(a, a.map((v, i) => v + w[i] * 8 * U), true); }, h = try_(BODY.tall / 2 - LOW + 8 * U); if (!h.n || Math.abs(h.n[1]) >= 0.1) return;
    const over = try_(this.crouched ? BODY.crouched : BODY.tall); if (over.stuck || over.t < 1) return; this.hopping = { left: 2, way: h.n.map(v => v * -50 * U) }; this.vel[1] = 225 * U;
  }
}
const WORLD = { world: true };
