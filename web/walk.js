// Walking, looking, flying to a desk, and the view from above.
import * as THREE from './vendor/three.min.js';
import { ROOM } from './world.js';

const EYE = 1.72, ABOVE = { y: 27, z: 24, pitch: -0.9 };
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const angle = a => Math.atan2(Math.sin(a), Math.cos(a));

export class Walk {
  constructor(camera, dom, blocks, onPick) {
    Object.assign(this, { camera, dom, blocks, onPick, far: false, keys: new Set(), trip: null, yaw: 0, pitch: -0.02, pos: new THREE.Vector3(0, EYE, 12.6), vel: new THREE.Vector3(), saved: null });
    camera.rotation.order = 'YXZ';
    let down = null;
    dom.addEventListener('pointerdown', e => { dom.focus({ preventScroll: true }); if (document.pointerLockElement === dom) return; down = { x: e.clientX, y: e.clientY, moved: false }; dom.setPointerCapture(e.pointerId); });
    dom.addEventListener('pointermove', e => {
      const locked = document.pointerLockElement === dom; if (!locked && !down) { onPick?.(e.clientX, e.clientY, true); return; }
      if (down && !down.moved && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 5) return;
      if (down) down.moved = true; this.trip = null;
      const k = locked ? 0.0021 : 0.0042, dir = locked ? 1 : -1; this.yaw -= e.movementX * k * dir; this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * k * dir, -1.45, 1.2);
    });
    const up = e => { const d = down; down = null; if (e.type === 'pointerup' && (document.pointerLockElement === dom || (d && !d.moved))) onPick?.(document.pointerLockElement === dom ? this.middle() : e.clientX, document.pointerLockElement === dom ? innerHeight / 2 : e.clientY, false); };
    dom.addEventListener('pointerup', up); dom.addEventListener('pointercancel', up);
    dom.addEventListener('wheel', e => { e.preventDefault(); this.trip = null; const n = Math.sign(e.deltaY); if (this.far) this.pos.y = THREE.MathUtils.clamp(this.pos.y + n * 1.4, 7, 40); else this.step(Math.sin(this.yaw) * n * 0.7, Math.cos(this.yaw) * n * 0.7); }, { passive: false });
    addEventListener('keydown', e => { if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return; if (/^(Key[WASDQE]|Arrow|Shift)/.test(e.code)) { if (e.code.startsWith('Arrow')) e.preventDefault(); this.keys.add(e.code); if (!e.code.startsWith('Shift')) this.trip = null; } });
    addEventListener('keyup', e => this.keys.delete(e.code)); addEventListener('blur', () => this.keys.clear());
  }

  step(dx, dz) {
    const r = 0.32, X = ROOM.w / 2 - 0.6, Z = ROOM.d / 2 - 0.8, hit = (x, z) => !this.far && this.blocks.some(b => x > b[0] - r && x < b[1] + r && z > b[2] - r && z < b[3] + r);
    const inside = hit(this.pos.x, this.pos.z), nx = THREE.MathUtils.clamp(this.pos.x + dx, -X, X), nz = THREE.MathUtils.clamp(this.pos.z + dz, -Z, this.far ? Z + 14 : Z);
    if (inside || !hit(nx, this.pos.z)) this.pos.x = nx; if (inside || !hit(this.pos.x, nz)) this.pos.z = nz;
  }

  /** Goes somewhere and looks a certain way. */
  visit({ x, y = EYE, z, yaw = 0, pitch = 0, far = false }) {
    this.far = far; const to = { pos: new THREE.Vector3(x, y, z), yaw: this.yaw + angle(yaw - this.yaw), pitch };
    if (calm.matches) { this.pos.copy(to.pos); this.yaw = to.yaw; this.pitch = to.pitch; return; }
    this.trip = { t: 0, time: THREE.MathUtils.clamp(this.pos.distanceTo(to.pos) / 14, 0.5, 1.5), from: { pos: this.pos.clone(), yaw: this.yaw, pitch: this.pitch }, to };
  }

  above(on = !this.far) {
    if (on === this.far) return; if (on) { this.saved = { x: this.pos.x, z: this.pos.z, yaw: this.yaw, pitch: this.pitch }; this.visit({ x: 0, y: ABOVE.y, z: ABOVE.z, yaw: 0, pitch: ABOVE.pitch, far: true }); } else this.visit(this.saved || { x: 0, z: 12.6, pitch: -0.02 });
  }

  frame(dt) {
    if (this.trip) { const p = this.trip; p.t = Math.min(1, p.t + dt / p.time); const k = p.t * p.t * (3 - 2 * p.t); this.pos.lerpVectors(p.from.pos, p.to.pos, k); this.yaw = p.from.yaw + (p.to.yaw - p.from.yaw) * k; this.pitch = p.from.pitch + (p.to.pitch - p.from.pitch) * k; if (p.t === 1) this.trip = null; } else {
      const K = c => this.keys.has(c), f = (K('KeyW') || K('ArrowUp') ? 1 : 0) - (K('KeyS') || K('ArrowDown') ? 1 : 0), s = (K('KeyD') ? 1 : 0) - (K('KeyA') ? 1 : 0), t = (K('ArrowLeft') || K('KeyQ') ? 1 : 0) - (K('ArrowRight') || K('KeyE') ? 1 : 0), speed = (K('ShiftLeft') || K('ShiftRight') ? 11 : 5.6) * (this.far ? 1.8 : 1);
      this.yaw += t * 1.9 * dt; const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw), n = Math.hypot(f, s) || 1, tx = (-sin * f + cos * s) / n * speed, tz = (-cos * f - sin * s) / n * speed, k = 1 - Math.exp(-11 * dt);
      this.vel.x += (tx - this.vel.x) * k; this.vel.z += (tz - this.vel.z) * k; if (Math.abs(this.vel.x) + Math.abs(this.vel.z) > 0.01) this.step(this.vel.x * dt, this.vel.z * dt);
    }
    this.camera.position.copy(this.pos); this.camera.rotation.set(this.pitch, this.yaw, 0);
  }
}
