// Looking, walking, jumping, flying to a desk, and the view from above.
import * as THREE from './vendor/three.min.js';
import { GAMES } from './room.js';
import { ROOM, STAGE } from './world.js';

const EYE = 2.05, ABOVE = { y: 27, z: 24, pitch: -0.9 };
const WALK = 5.6, RUN = 9.5, GRAVITY = 20, LEAP = 6.9, FRICTION = 8, GRIP = 10, AIR_GRIP = 80, AIR_PUSH = 1.2, TOP = 24, STEP_UP = 0.3;
const MOVES = /^(Key[WASDQE]|Arrow|Shift|Space)/;
const MAIN = [0.6 - ROOM.w / 2, ROOM.w / 2 - 0.6, 0.8 - ROOM.d / 2, ROOM.d / 2 - 0.8, ROOM.h - 0.15]; // where you can walk in the main room, and how high its ceiling is
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const angle = a => Math.atan2(Math.sin(a), Math.cos(a)), clamp = THREE.MathUtils.clamp;

export class Walk {
  /** onPick(x, y, hover) hears where you clicked or pointed, and says whether that opened something. onLook() hears when the mouse is caught or let go. */
  constructor(camera, dom, blocks, { onPick, onLook }) {
    Object.assign(this, { camera, dom, blocks, onPick, onLook, areas: [], far: false, keys: new Set(), trip: null, sport: null, yaw: 0, pitch: -0.02, pos: new THREE.Vector3(0, EYE, 12.6), vel: new THREE.Vector3(), saved: null });
    Object.assign(this, { feet: 0, vy: 0, grounded: true, floating: false, hops: 0, peak: 0, landed: 0 }); // jumping
    Object.assign(this, { want: 'requestPointerLock' in dom && !matchMedia('(pointer: coarse)').matches, held: false, fails: 0, worked: false }); // mouse-look: wanted, and let go for as long as Ctrl is down
    camera.rotation.order = 'YXZ'; this.mouse(); this.keyboard();
    document.addEventListener('pointerlockchange', () => { if (this.caught) this.worked = true; onLook(); });
  }

  // ---------------------------------------------------------------- the mouse

  get caught() { return document.pointerLockElement === this.dom; }

  /** Catches the mouse, so that moving it looks around. Browsers only allow it after a click. */
  catch() {
    if (!this.want || this.caught || document.querySelector('dialog[open], #talk:not([hidden])')) return;
    const failed = () => { if (!this.worked && ++this.fails > 1) this.want = false; this.onLook(); }; // some built-in browsers never allow it, so fall back to dragging
    try { this.dom.requestPointerLock()?.catch?.(failed); } catch { failed(); }
  }

  free() { if (this.caught) document.exitPointerLock(); }

  mouse() {
    const { dom } = this; let down = null, pressed = false;
    dom.addEventListener('contextmenu', e => e.preventDefault());
    dom.addEventListener('pointerdown', e => { if (e.button) return; pressed = true; dom.focus({ preventScroll: true }); if (this.caught) { this.sport?.press(); return; } down = { x: e.clientX, y: e.clientY, moved: false }; dom.setPointerCapture(e.pointerId); });
    dom.addEventListener('pointermove', e => {
      if (!this.caught && !down) { this.onPick(e.clientX, e.clientY, true); return; }
      if (this.caught ? this.trip : !down.moved && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 5) return;
      if (down) { down.moved = true; this.trip = null; }
      const k = this.caught ? 0.0021 : 0.0042, sane = v => clamp(v, -160, 160); // browsers now and then report one wild jump
      this.yaw -= sane(e.movementX) * k; this.pitch = clamp(this.pitch - sane(e.movementY) * k, -1.45, 1.2); // the view follows the mouse: left looks left, up looks up
    });
    dom.addEventListener('pointerup', e => {
      if (e.button || !pressed) return; pressed = false; const d = down; down = null;
      if (this.sport) { if (this.caught) this.sport.release(); else if (d && !d.moved && !this.held) this.catch(); } // the click belongs to the game
      else if (this.caught) this.onPick(innerWidth / 2, innerHeight / 2, false);
      else if (d && !d.moved && !this.onPick(e.clientX, e.clientY, false) && !this.held) this.catch();
    });
    dom.addEventListener('pointercancel', () => { this.sport?.cancel(); down = null; pressed = false; });
    dom.addEventListener('wheel', e => { e.preventDefault(); const n = Math.sign(e.deltaY); if (this.sport) { this.sport.wheel(n); return; } this.trip = null; if (this.far) this.pos.y = clamp(this.pos.y + n * 1.4, 7, 40); else this.step(Math.sin(this.yaw) * n * 0.7, Math.cos(this.yaw) * n * 0.7); }, { passive: false });
  }

  keyboard() {
    addEventListener('wheel', e => { if (!this.held || !e.ctrlKey) return; e.preventDefault(); const list = e.target.closest?.('.inside'); if (list) list.scrollTop += e.deltaY; }, { passive: false }); // Ctrl and the wheel would zoom the whole page
    const guard = e => { e.preventDefault(); e.returnValue = ''; }; // Ctrl+W closes the tab, so have the browser ask first while Ctrl is down
    const letGo = () => { this.held = false; removeEventListener('beforeunload', guard); };
    addEventListener('keydown', e => {
      if (document.querySelector('dialog[open]') || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      if (e.key === 'Control') { if (!e.repeat && this.caught) { this.held = true; this.keys.clear(); addEventListener('beforeunload', guard); this.free(); } return; }
      if (this.sport && !e.ctrlKey && !e.metaKey && !e.altKey && this.sport.key(e, true)) return;
      if (e.ctrlKey && MOVES.test(e.code)) { e.preventDefault(); return; } // no save or bookmark windows popping up
      if (e.ctrlKey || e.metaKey || e.altKey || !MOVES.test(e.code)) return;
      if (/^(Arrow|Space)/.test(e.code)) e.preventDefault();
      this.keys.add(e.code); if (!e.code.startsWith('Shift')) this.trip = null;
    });
    addEventListener('keyup', e => { this.keys.delete(e.code); this.sport?.key(e, false); if (e.key === 'Control' && this.held) { letGo(); this.catch(); this.onLook(); } });
    addEventListener('blur', () => { letGo(); this.keys.clear(); this.sport?.cancel(); this.onLook(); });
  }

  // ---------------------------------------------------------------- getting about

  /** Goes somewhere and looks a certain way. */
  visit({ x, y = EYE, z, yaw = 0, pitch = 0, far = false }) {
    this.sport?.stop(); // going anywhere else ends your game
    this.game?.leave(false);
    this.viewing = null; // main.js notes which board this visit is for
    this.far = far; this.floating = true; this.hops = 0; this.vel.set(0, 0, 0); this.vy = 0; const to = { pos: new THREE.Vector3(x, y, z), yaw: this.yaw + angle(yaw - this.yaw), pitch };
    if (calm.matches) { this.pos.copy(to.pos); this.yaw = to.yaw; this.pitch = to.pitch; this.feet = y - EYE; return; }
    this.trip = { t: 0, time: clamp(this.pos.distanceTo(to.pos) / 14, 0.5, 1.5), from: { pos: this.pos.clone(), yaw: this.yaw, pitch: this.pitch }, to };
  }

  above(on = !this.far) {
    if (on === this.far) return;
    if (on) { this.saved = { x: this.pos.x, z: this.pos.z, yaw: this.yaw, pitch: this.pitch }; this.visit({ x: this.shift?.() || 0, y: ABOVE.y, z: ABOVE.z, pitch: ABOVE.pitch, far: true }); } else this.visit(this.saved || { x: 0, z: 12.6, pitch: -0.02 });
  }

  /** The parts of the building you are in now, as [minX, maxX, minZ, maxZ, ceiling]: the main room, and the rectangles in `areas`. Where two overlap you can walk from one to the other. */
  here(x = this.pos.x, z = this.pos.z) { return [MAIN, ...this.areas].filter(a => x >= a[0] && x <= a[1] && z >= a[2] && z <= a[3]); }

  /** Where a step along x or z gets you to without leaving the building. If you are outside it, because a flight was cut short, that is the nearest way back in. */
  within(x, z, dx, dz) {
    if (this.here(x + dx, z + dz).length) return [x + dx, z + dz];
    const now = this.here(x, z); if (now.length) return [clamp(x + dx, Math.min(...now.map(a => a[0])), Math.max(...now.map(a => a[1]))), clamp(z + dz, Math.min(...now.map(a => a[2])), Math.max(...now.map(a => a[3])))];
    return [MAIN, ...this.areas].map(a => [clamp(x + dx, a[0], a[1]), clamp(z + dz, a[2], a[3])]).sort((a, b) => Math.hypot(a[0] - x, a[1] - z) - Math.hypot(b[0] - x, b[1] - z))[0];
  }

  /** Moves across the floor, sliding along anything solid. A fifth number on a block is how high its top is, so you can get over it or stand on it. */
  step(dx, dz) {
    if (this.far) { const x = clamp(this.pos.x + dx, MAIN[0], GAMES.x1 - 0.6), z = clamp(this.pos.z + dz, MAIN[2], MAIN[3] + 14); if (x !== this.pos.x + dx) this.vel.x = 0; if (z !== this.pos.z + dz) this.vel.z = 0; this.pos.x = x; this.pos.z = z; return; } // drifting above it all
    if (!this.here().length) { const [x, z] = this.within(this.pos.x, this.pos.z, 0, 0); this.pos.x = x; this.pos.z = z; }
    const r = 0.32, wall = (x, z) => this.blocks.some(b => x > b[0] - r && x < b[1] + r && z > b[2] - r && z < b[3] + r && !(b[4] <= this.feet + STEP_UP));
    const inside = wall(this.pos.x, this.pos.z), [nx] = this.within(this.pos.x, this.pos.z, dx, 0);
    if (nx !== this.pos.x + dx || (!inside && wall(nx, this.pos.z))) this.vel.x = 0; if (inside || !wall(nx, this.pos.z)) this.pos.x = nx;
    const [, nz] = this.within(this.pos.x, this.pos.z, 0, dz);
    if (nz !== this.pos.z + dz || (!inside && wall(this.pos.x, nz))) this.vel.z = 0; if (inside || !wall(this.pos.x, nz)) this.pos.z = nz;
  }

  /** How high the ground is under you: the floor, Claude's stage, or a sofa you have jumped onto. */
  ground() { const { x, z } = this.pos; let y = Math.hypot(x - STAGE.x, z - STAGE.z) < STAGE.r ? STAGE.y : 0; for (const b of this.blocks) if (b[4] <= this.feet + STEP_UP && x > b[0] && x < b[1] && z > b[2] && z < b[3]) y = Math.max(y, b[4]); return y; }

  /** On foot. In the air you can only nudge yourself sideways, so turning into the nudge adds speed, and hopping again the moment you land keeps it. That is bunny hopping. */
  stride(dt, f, s, run) {
    const v = this.vel, jump = this.keys.has('Space'), now = performance.now(), n = Math.hypot(f, s);
    if (this.floating) { if (!n && !jump) return; this.floating = false; this.grounded = false; this.viewing = null; } // you stay where a visit put you until you move
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw), wx = n ? (-sin * f + cos * s) / n : 0, wz = n ? (-cos * f - sin * s) / n : 0, want = n ? (run ? RUN : WALK) : 0;
    const push = (grip, most) => { const room = Math.min(want, most) - (v.x * wx + v.z * wz); if (room > 0) { const a = Math.min(grip * want * dt, room); v.x += wx * a; v.z += wz * a; } };
    if (this.grounded && jump) { const again = now - this.landed < 260; this.hops = again ? this.hops + 1 : 1; if (!again) this.peak = 0; this.vy = LEAP; this.grounded = false; }
    let speed = Math.hypot(v.x, v.z);
    if (this.grounded) { if (speed) v.multiplyScalar(Math.max(0, speed - Math.max(speed, 2.5) * FRICTION * dt) / speed); push(GRIP, want); } else push(AIR_GRIP, AIR_PUSH);
    speed = Math.hypot(v.x, v.z); if (speed > TOP) { v.multiplyScalar(TOP / speed); speed = TOP; } if (this.hops) this.peak = Math.max(this.peak, speed);
    const parts = Math.max(1, Math.ceil(speed * dt / 0.2)); for (let i = 0; i < parts; i++) this.step(v.x * dt / parts, v.z * dt / parts); // small steps, so speed never carries you through a desk
    const floor = this.ground();
    if (this.grounded) { if (this.feet > floor + STEP_UP) this.grounded = false; else this.feet = floor; } else {
      this.vy -= GRAVITY * dt; this.feet += this.vy * dt; if (this.feet <= floor && this.vy <= 0) { this.feet = floor; this.vy = 0; this.grounded = true; this.landed = now; }
    }
    const eye = Math.min(this.feet + EYE, Math.max(0, ...this.here().map(a => a[4])) - 0.1); this.pos.y = this.grounded ? this.pos.y + (eye - this.pos.y) * (1 - Math.exp(-20 * dt)) : eye;
    if (this.hops && this.grounded && now - this.landed > 1500) this.hops = 0;
  }

  frame(dt) {
    if (this.game) { const t = (this.keys.has('ArrowLeft') || this.keys.has('KeyQ') ? 1 : 0) - (this.keys.has('ArrowRight') || this.keys.has('KeyE') ? 1 : 0); this.yaw += t * 1.9 * dt; this.game.frame(dt); return; } // play.js moves you in the bunnyhop and surf rooms
    const K = c => this.keys.has(c), f = (K('KeyW') || K('ArrowUp') ? 1 : 0) - (K('KeyS') || K('ArrowDown') ? 1 : 0), s = (K('KeyD') ? 1 : 0) - (K('KeyA') ? 1 : 0), t = (K('ArrowLeft') || K('KeyQ') ? 1 : 0) - (K('ArrowRight') || K('KeyE') ? 1 : 0), run = K('ShiftLeft') || K('ShiftRight');
    if (this.trip) {
      const p = this.trip; p.t = Math.min(1, p.t + dt / p.time); const k = p.t * p.t * (3 - 2 * p.t); this.pos.lerpVectors(p.from.pos, p.to.pos, k); this.yaw = p.from.yaw + (p.to.yaw - p.from.yaw) * k; this.pitch = p.from.pitch + (p.to.pitch - p.from.pitch) * k; this.feet = this.pos.y - EYE; if (p.t === 1) this.trip = null;
    } else {
      this.yaw += t * (this.sport ? 0.45 : 1.9) * dt;
      if (this.sport) { const up = (K('ArrowUp') ? 1 : 0) - (K('ArrowDown') ? 1 : 0); this.pitch = clamp(this.pitch + up * 0.45 * dt, -1.45, 1.2); this.sport.pose(this, dt); } // standing on your mark, so the arrows aim
      else if (this.far) { // drifting above the floor
        const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw), n = Math.hypot(f, s) || 1, speed = (run ? RUN : WALK) * 1.8, k = 1 - Math.exp(-11 * dt); this.vel.x += ((-sin * f + cos * s) / n * speed - this.vel.x) * k; this.vel.z += ((-cos * f - sin * s) / n * speed - this.vel.z) * k; this.step(this.vel.x * dt, this.vel.z * dt);
      } else this.stride(dt, f, s, run);
    }
    this.camera.position.copy(this.pos); this.camera.rotation.set(this.pitch, this.yaw, 0);
  }
}
