// What every game in the games room shares: where you are aiming, your best scores, and the line of text that says what just happened.
import * as THREE from '../vendor/three.min.js';
import { is } from '../theme.js';

const live = { camera: null, says: '', until: 0 }; // sports.js fills in the camera
export const plug = camera => { live.camera = camera; };

/** Where your eye is and which way it looks, as { from, dir }. */
export function aim() { const { camera } = live; camera.updateMatrixWorld(); return { from: camera.getWorldPosition(new THREE.Vector3()), dir: camera.getWorldDirection(new THREE.Vector3()) }; }

/** Tells the player something, for a few seconds. */
export const say = (text, seconds = 2.6) => { live.says = text; live.until = performance.now() + seconds * 1000; };
export const said = () => (performance.now() < live.until ? live.says : '');

/** Your best score, kept in this browser. */
export const best = id => { try { const n = localStorage.getItem(`office-best-${id}`); return n === null ? null : Number(n); } catch { return null; } };
export const keep = (id, n) => { try { localStorage.setItem(`office-best-${id}`, String(n)); } catch { /* it just won't be remembered */ } };

/** Colours and finishes that suit the theme that's on. Call it once per build, never at the top of a file. */
export function look() {
  const mat = (color, more = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...more }), id = is('dungeon') ? 'dungeon' : is('fab') ? 'fab' : is('gaming') ? 'gaming' : 'default';
  const c = {
    default: { wood: '#8a5a34', woodDark: '#4f321c', metal: '#c4d0cf', dark: '#31474b', cloth: '#1f7a5c', trim: '#f2b632', ink: '#16282d', paper: '#fdfcf8', hot: '#d9704f', cool: '#3d92dc' },
    dungeon: { wood: '#5c3a20', woodDark: '#2e1c10', metal: '#5a5864', dark: '#2b2a33', cloth: '#4a1722', trim: '#b08a3a', ink: '#1d130a', paper: '#f0e2bf', hot: '#c8501e', cool: '#574575' },
    fab: { wood: '#7c858a', woodDark: '#343b41', metal: '#a9b2b8', dark: '#23282c', cloth: '#2566a8', trim: '#f0b41e', ink: '#16282d', paper: '#eef1f1', hot: '#b92f22', cool: '#2b7fd0' },
    gaming: { wood: '#232b26', woodDark: '#141916', metal: '#4a564e', dark: '#171c19', cloth: '#173a1c', trim: '#58a34c', ink: '#e8f1e6', paper: '#101512', hot: '#86c17b', cool: '#2b6b26' },
  }[id];
  return { id, c, mat,
    wood: mat(c.wood), woodDark: mat(c.woodDark), dark: mat(c.dark), cloth: mat(c.cloth, { roughness: 0.95 }), trim: mat(c.trim, { roughness: 0.4 }),
    metal: mat(c.metal, { metalness: 0.55, roughness: 0.35 }),
    /** Something that glows and isn't lit by the room. */
    lit: color => new THREE.MeshBasicMaterial({ color, toneMapped: false }) };
}
