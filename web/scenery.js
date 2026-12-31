// What is outside the windows: a real photograph, taken all the way round, that you look out at from wherever you stand. It moves as you walk past, as a real view does.
// The photographs come from Poly Haven through the office's own server. Nothing is fetched until you pick one: each theme has a view of its own, drawn, and that shows until then.
import * as THREE from './vendor/three.min.js';
import { FONT } from './draw.js';
import { is } from './theme.js';
import { KINDS, VIEWS } from './views.js';

const W = 8192, H = 4096, TOP = 62, BOTTOM = -48, KEPT = 'office-view'; // only the part between these two angles, in degrees above and below level, is ever seen
const NOTE = '#view-note { position: fixed; left: 50%; bottom: 122px; transform: translateX(-50%); margin: 0; padding: 9px 16px; border-radius: 12px; background: rgba(14, 26, 30, .86); color: #fff; pointer-events: none; } #view-note[hidden], body:is(.playing, .loading, .arcade) #view-note { display: none; } .view-now { margin: 0 0 14px; } .theme img { display: block; width: 100%; aspect-ratio: 2; object-fit: cover; border-radius: 7px; margin-bottom: 4px; background: rgba(128, 140, 134, .25); } .more-views { margin: 26px 0 12px; }';
const VERTEX = 'varying vec3 vAt; varying vec2 vUv; void main() { vUv = uv; vec4 p = modelMatrix * vec4(position, 1.0); vAt = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }';
const FRAGMENT = `uniform sampler2D drawn, was, map; uniform float turn, wasTurn, k, some, before, dim; uniform vec2 band; varying vec3 vAt; varying vec2 vUv;
vec3 look(sampler2D m, float turn, vec3 d) { return texture2D(m, vec2(turn + atan(d.z, d.x) / 6.2831853, clamp((band.x - asin(clamp(d.y, -1.0, 1.0))) / (band.x - band.y), 0.002, 0.998))).rgb; }
void main() {
  vec3 d = normalize(vAt - cameraPosition), a = before > 0.5 ? look(was, wasTurn, d) : texture2D(drawn, vUv).rgb, c = some > 0.5 ? mix(a, look(map, turn, d), k) : a;
  gl_FragColor = vec4(c * dim, 1.0);
  #include <colorspace_fragment>
}`;

const rad = THREE.MathUtils.degToRad, blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); blank.needsUpdate = true;
const u = { drawn: { value: blank }, was: { value: blank }, map: { value: blank }, turn: { value: 0 }, wasTurn: { value: 0 }, k: { value: 1 }, some: { value: 0 }, before: { value: 0 }, dim: { value: 1 }, band: { value: new THREE.Vector2(rad(TOP), rad(BOTTOM)) } };
let picked = '', shown = '', state = '', part = 0, ask = null, note = null, hush = 0, tablet = null, most = 8192, thumb = null, started = false;
try { const v = localStorage.getItem(KEPT); if (VIEWS.has(v)) picked = v; } catch { /* fine without */ }

/** The view that is on, or on its way. None means the theme's own drawing. */
export const view = () => VIEWS.get(picked) || null;
export const kindOf = v => KINDS.find(k => k.id === v?.kind);
export const small = id => `/api/scenery/${id}/small`;

/** What a window is glazed with. `drawn` is the theme's own picture, for when there is no photograph. */
export function glass(drawn) {
  if (u.drawn.value !== blank) u.drawn.value.dispose(); u.drawn.value = drawn; u.dim.value = is('gaming') ? 0.8 : is('dungeon') ? 0.86 : 1; if (started) queueMicrotask(() => { fetchView(); });
  return new THREE.ShaderMaterial({ uniforms: u, vertexShader: VERTEX, fragmentShader: FRAGMENT });
}
/** Draws the tablet on the wall, now and whenever the view changes. */
export function face(sheet) { tablet = sheet; paint(); }
function paint() {
  const v = view(), own = u.drawn.value.image; if (v && started && thumb?.id !== v.id) { const img = new Image(), t = thumb = { id: v.id, img, ok: false }; img.onload = () => { t.ok = true; if (thumb === t) paint(); }; img.src = small(v.id); }
  tablet?.paint((c, w, h) => {
    c.fillStyle = '#101a1e'; c.fillRect(0, 0, w, h); const high = h * 0.62; if (!v) { if (own?.getContext) { const k = Math.max(w / own.width, high / own.height); c.save(); c.beginPath(); c.rect(0, 0, w, high); c.clip(); c.drawImage(own, (w - own.width * k) / 2, 0, own.width * k, own.height * k); c.restore(); } } else if (thumb?.ok) { const { naturalWidth: a, naturalHeight: b } = thumb.img, sh = Math.min(b * 0.62, a * high / w), sw = sh * w / high; c.drawImage(thumb.img, Math.min(a - sw, Math.max(0, v.turn * a - sw / 2)), b * 0.18, sw, sh, 0, 0, w, high); }
    c.textAlign = 'center'; c.fillStyle = '#fff'; c.font = `62px ${FONT.hand}`; c.fillText('Change the view', w / 2, high + 78); c.font = `30px ${FONT.text}`; c.fillStyle = '#b9c8ce'; c.fillText(!v ? 'City, beach, forest, mountains and more' : state === 'coming' ? `Fetching ${v.name}` : state === 'failed' ? 'Couldn’t fetch it. Press to try again' : `${kindOf(v).name}: ${v.name}`, w / 2, high + 130, w - 40);
  });
}
function say(text, seconds = 0) {
  if (!note) { note = Object.assign(document.createElement('p'), { id: 'view-note', hidden: true }); note.setAttribute('role', 'status'); document.body.append(note); }
  clearTimeout(hush); note.textContent = text; note.hidden = !text; if (seconds) hush = setTimeout(() => { note.hidden = true; }, seconds * 1000);
}

/** Puts up a view, or the theme's own if you give it ''. */
export function choose(id) { if (id && !VIEWS.has(id)) return; picked = id; try { if (id) localStorage.setItem(KEPT, id); else localStorage.removeItem(KEPT); } catch { /* it just won't be remembered */ } fetchView(true); }
/** The first view of a kind, or the next one if you already have that kind. */
export function next(kind) { const k = KINDS.find(x => x.id === kind), at = k.views.findIndex(([id]) => id === view()?.id); choose(k.views[(at + 1) % k.views.length][0]); }

async function fetchView(asked = false) {
  const v = view(); if (!v) { ask?.abort(); ask = null; state = shown = ''; u.some.value = 0; u.k.value = 1; drop(u.was); drop(u.map); if (asked) say(''); paint(); return; } if (shown === v.id) { ask?.abort(); ask = null; state = ''; if (asked) say(''); paint(); return; } if (ask?.id === v.id) { paint(); return; }
  ask?.abort(); const mine = ask = Object.assign(new AbortController(), { id: v.id }); state = 'coming'; part = 0; paint(); if (asked) say(`Fetching ${v.name}`);
  try {
    const r = await fetch(`/api/scenery/${v.id}`, { signal: mine.signal }); if (!r.ok) throw new Error(`No photograph: ${r.status}`);
    const all = Number(r.headers.get('content-length')), bits = [], from = r.body.getReader(); let got = 0; for (;;) { const { done, value } = await from.read(); if (done) break; bits.push(value); got += value.length; const p = all ? Math.floor(got / all * 20) * 5 : 0; if (asked && p !== part) { part = p; say(`Fetching ${v.name}: ${p}%`); } }
    const wide = Math.min(W, most), y = Math.round(H * (90 - TOP) / 180), high = Math.round(H * (TOP - BOTTOM) / 180), bitmap = await createImageBitmap(new Blob(bits, { type: 'image/jpeg' }), 0, y, W, high, { premultiplyAlpha: 'none', ...(wide < W && { resizeWidth: wide, resizeHeight: Math.round(high * wide / W), resizeQuality: 'high' }) }); // away from the page, so nothing stutters
    if (ask !== mine) { bitmap.close(); return; }
    const t = new THREE.Texture(bitmap); Object.assign(t, { colorSpace: THREE.SRGBColorSpace, wrapS: THREE.RepeatWrapping, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, flipY: false, needsUpdate: true });
    drop(u.was); if (u.some.value) { u.was.value = u.map.value; u.wasTurn.value = u.turn.value; u.before.value = 1; } u.map.value = t; u.turn.value = v.turn; u.some.value = 1; u.k.value = 0; shown = v.id; state = ''; ask = null; paint(); if (asked) say(`${v.name}. Photo by ${v.by}, from Poly Haven`, 5);
  } catch (err) { if (ask !== mine) return; ask = null; console.warn(err); state = 'failed'; paint(); if (asked) say('Couldn’t fetch that view. Check your internet connection and try again.', 6); }
}
function drop(slot) { if (slot.value !== blank) { slot.value.image?.close?.(); slot.value.dispose(); slot.value = blank; } u.before.value = 0; }

/** Call this once, before the building goes up. Finds out how big a picture this computer's graphics can take. */
export function start(renderer) { document.head.append(Object.assign(document.createElement('style'), { textContent: NOTE })); started = true; most = Math.min(renderer?.capabilities.maxTextureSize || 4096, navigator.deviceMemory && navigator.deviceMemory < 4 ? 4096 : W); }
/** One view fades into the next. */
export function frame(dt, calm) { if (u.k.value >= 1) return; u.k.value = calm ? 1 : Math.min(1, u.k.value + dt / 0.9); if (u.k.value >= 1) drop(u.was); }
