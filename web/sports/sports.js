// Runs whichever game you are playing: takes you to your mark, passes on what you press, and shows the score. The games themselves are in the files beside this one.
//
// A game is { id, name, keys, build(kit) }. build() runs each time the building goes up, so a game keeps everything it knows inside it. It gives back:
//   targets          the meshes you click to play          stand            where you are taken: { x, z, yaw, pitch }
//   start() stop()   playing begins and ends               press() release() cancel()   the mouse button or Space
//   power            0 to 1 while you power up, or null    again()          R, start again
//   key(code)        any other key: true if it used it     score()          [label, value] pairs for the card
//   pose(walk, dt)   moves the camera while you play       frame(dt, still) runs always, so it returns at once when nothing moves
import { best, plug, said } from './kit.js';

const $ = s => document.querySelector(s);
const LEAVE = /^Key[WASD]$/;

export class Sports {
  /** onChange() hears when a game starts or stops. */
  constructor(walk, camera, onChange) {
    Object.assign(this, { walk, onChange, games: {}, now: null, held: false, shown: '' }); plug(camera);
    const hold = $('#sport-hold'); hold.addEventListener('pointerdown', e => { e.preventDefault(); hold.setPointerCapture(e.pointerId); this.press(); }); hold.addEventListener('pointerup', () => this.release()); hold.addEventListener('pointercancel', () => this.cancel());
    $('#sport-again').onclick = () => { this.now?.again?.(); $('#view').focus({ preventScroll: true }); }; $('#sport-stop').onclick = () => { this.stop(); $('#view').focus({ preventScroll: true }); };
  }

  /** The building has been put up, perhaps in another theme. */
  move(games) { this.stop(); this.games = games; }

  start(id) {
    const g = this.games[id]; if (!g || this.now === g) return; this.stop();
    this.walk.visit(g.stand); this.now = g; this.walk.sport = this; g.start?.(); this.show(true); this.onChange();
  }

  stop() { if (!this.now) return; const g = this.now; this.cancel(); this.now = null; this.walk.sport = null; g.stop?.(); this.show(true); this.onChange(); }

  // ---- what you press. Nothing counts until you have arrived
  press() { if (!this.now || this.walk.trip || this.held) return; this.held = true; this.now.press?.(); }
  release() { if (!this.held) return; this.held = false; this.now?.release?.(); }
  /** You let go without meaning to play, such as by switching window. */
  cancel() { if (!this.held) return; this.held = false; this.now?.cancel?.(); }
  wheel(n) { this.now?.wheel?.(n); }
  /** Says whether the game took the key. Walking off ends it. */
  key(e, down) {
    if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) this[down ? 'press' : 'release'](); return true; }
    if (!down) return false;
    if (e.code === 'Escape' || LEAVE.test(e.code)) { this.stop(); return e.code === 'Escape'; }
    if (e.code === 'KeyR') { if (!e.repeat) this.now.again?.(); return true; }
    return !!this.now.key?.(e.code, e.repeat);
  }
  pose(walk, dt) { this.now?.pose?.(walk, dt); }

  frame(dt, still) { for (const g of Object.values(this.games)) g.frame?.(dt, still); if (this.now) this.show(); }

  /** The card in the corner. All text goes in as text, never as HTML. */
  show(force) {
    const g = this.now, card = $('#sport'); if (!g) { card.hidden = true; this.shown = ''; return; }
    const power = g.power ?? null, bar = $('#sport-power'); bar.style.visibility = power === null ? 'hidden' : ''; bar.firstElementChild.style.width = `${Math.round((power || 0) * 100)}%`;
    const top = best(g.id), rows = [...(g.score?.() || []), ...(top === null ? [] : [['Best', g.bestText ? g.bestText(top) : String(top)]])], key = JSON.stringify([g.id, rows, said()]); if (!force && key === this.shown) return; this.shown = key;
    card.hidden = false; $('#sport h2').textContent = g.name; $('#sport-say').textContent = said();
    $('#sport dl').replaceChildren(...rows.flatMap(([k, v]) => { const a = document.createElement('dt'), b = document.createElement('dd'); a.textContent = k; b.textContent = v; return [a, b]; }));
  }
}
