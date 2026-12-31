// Draws a downloaded map: what bsp.js read from the file, as three.js objects. Everything with the same texture is one mesh, moving things included, so a map of thousands of faces is a few dozen draw calls.
import * as THREE from './vendor/three.min.js';

const PLAIN = 0, COLOUR = 1, GLOW = 3, CUTOUT = 4, ADDED = 5; // the game's render modes. 2 is see-through
const APART = 60, SLICE = 12, WATER = 0.72; // see-through things are sorted one by one up to this many, how long to work before letting the page breathe (ms), and how solid water looks
const NIGHT = /night|space|star|dark|black|moon|neb|galax/i;

// The game's own sums: it multiplies the picture by the light just as they are stored, after brightening both a little. `sky` is the same in both programs, so sky faces and the empty space round a map match.
const SKY = `uniform vec3 high, low; vec3 sky(vec3 d) { float h = normalize(d).y; return mix(low, high, smoothstep(-0.25, 0.85, h)); }`;
const VERTEX = `attribute vec2 spot; attribute float who; uniform highp sampler2D things; varying vec2 vUv, vSpot; varying vec3 vRay; varying float vFade;
void main() {
  vec3 p = position; vFade = 1.0;
  if (who >= 0.0) { // part of something that can move: where it is now is in a small table
    int row = int(who + 0.5); vec4 at = texelFetch(things, ivec2(0, row), 0), q = texelFetch(things, ivec2(1, row), 0);
    p += 2.0 * cross(q.xyz, cross(q.xyz, p) + q.w * p); p += at.xyz; vFade = at.w;
  }
  vUv = uv; vSpot = spot; vRay = p - cameraPosition; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); if (vFade <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;
const FRAGMENT = `uniform sampler2D map, light; uniform float time, power, solid, drift; uniform vec3 tint; varying vec2 vUv, vSpot; varying vec3 vRay; varying float vFade; ${SKY}
vec3 lit(vec3 v) { vec3 f = pow(v, vec3(2.5)); f = mix(f * 2.5, 0.125 + (f - 0.05) * 0.921, step(0.05, f)); f = pow(f, vec3(0.4)); return f * power / (1.0 + f * power * 0.22); } // twice as bright, as newer versions of the game draw it, but easing off so that sunlight doesn't burn out
void main() {
  #ifdef SKY_FACE
    gl_FragColor = vec4(sky(vRay), 1.0);
  #else
    vec2 uv = vUv - vec2(fract(time * drift), 0.0);
    #ifdef WET
      uv += sin(vUv.yx * 6.2832 + time * vec2(0.9, 1.1)) * 0.035;
    #endif
    vec4 c = texture2D(map, uv);
    #ifdef HOLES
      float edge = (c.a - 0.5) / max(fwidth(c.a), 0.0001) + 0.5; if (edge < 0.5) discard; c.rgb /= max(c.a, 0.01);
    #endif
    c.rgb = pow(c.rgb, vec3(0.8));
    #ifdef LIT
      c.rgb = min(c.rgb * lit(texture2D(light, vSpot).rgb), 1.0);
    #endif
    #ifdef ONE_COLOUR
      c.rgb = tint;
    #endif
    gl_FragColor = vec4(c.rgb, solid * vFade);
  #endif
}`;
const DOME = `varying vec3 vRay; void main() { vRay = transpose(mat3(viewMatrix)) * vec3(position.x / projectionMatrix[0][0], position.y / projectionMatrix[1][1], -1.0); gl_Position = vec4(position.xy, 1.0, 1.0); }`;

/** One picture, repeating, with smaller copies for far away. */
function picture({ width, height, rgba, clear }, sharp) {
  let data = rgba; if (clear === 'cutout') { data = new Uint8Array(rgba); for (let i = 0; i < data.length; i += 4) if (data[i + 3] < 128) data[i] = data[i + 1] = data[i + 2] = data[i + 3] = 0; } // so the key colour can't bleed into the edges
  const t = new THREE.DataTexture(data, width, height, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = sharp; t.needsUpdate = true; return t;
}

/**
 * Builds the scene. `moved` is the list from entities.js, `pause()` lets the page breathe between pieces of work, and `told(part)` hears how far it has got, 0 to 1.
 * Returns { scene, frame(dt, camera), dispose(), pieces }.
 */
export async function mapMesh(map, moved, renderer, { pause, told = () => {} }) {
  const scene = new THREE.Scene(), kept = new Set(), keep = o => { kept.add(o); return o; }, dispose = () => { for (const o of kept) o.dispose(); kept.clear(); scene.clear(); };
  try {
    let since = performance.now(); const rest = async part => { if (performance.now() - since < SLICE) return; told(part); await pause(); since = performance.now(); };
    const sharp = Math.min(8, renderer.capabilities.getMaxAnisotropy()), night = NIGHT.test(map.sky || '');
    // ---- where each moving thing is: two texels a row, its place (and how solid it is) and how it is turned
    const rows = Math.max(1, moved.length), table = new Float32Array(rows * 8), things = keep(new THREE.DataTexture(table, 2, rows, THREE.RGBAFormat, THREE.FloatType)), used = new Map(), turn = new THREE.Quaternion(), angles = new THREE.Euler();
    const homes = moved.map(m => { const n = used.get(m.model) || 0; used.set(m.model, n + 1); return map.entities.filter(e => e.model === m.model)[n] || {}; });
    const place = () => {
      let changed = false; const set = (i, v) => { if (table[i] !== Math.fround(v)) { table[i] = v; changed = true; } };
      moved.forEach((m, i) => { const at = homes[i].origin || [0, 0, 0], r = m.turn; for (let k = 0; k < 3; k++) set(i * 8 + k, at[k] + m.offset[k]); set(i * 8 + 3, !m.visible ? 0 : m.mode ? m.alpha ?? 1 : 1); if (r && (r[0] || r[1] || r[2])) turn.setFromEuler(angles.set(...r, 'YZX')); else turn.identity(); set(i * 8 + 4, turn.x); set(i * 8 + 5, turn.y); set(i * 8 + 6, turn.z); set(i * 8 + 7, turn.w); });
      if (changed) things.needsUpdate = true;
    };
    place(); things.needsUpdate = true;
    // ---- pictures and light
    const blank = keep(new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1)); blank.needsUpdate = true; let light = blank;
    if (map.light) { light = keep(new THREE.DataTexture(map.light.rgba, map.light.width, map.light.height)); light.magFilter = light.minFilter = THREE.LinearFilter; light.needsUpdate = true; renderer.initTexture(light); }
    const pictures = new Map(), pictureOf = i => { let p = pictures.get(i); if (!p) { pictures.set(i, p = keep(picture(map.textures[i], sharp))); renderer.initTexture(p); } return p; }; // bsp.js puts coloured squares where a picture isn't in the files
    const names = new Map(map.textures.map((t, i) => [t.name.toLowerCase(), i]));
    const frames = i => { const name = map.textures[i].name.toLowerCase(), list = []; if (/^\+\d/.test(name)) for (let n = 0; n < 10; n++) { const j = names.get(`+${n}${name.slice(2)}`); if (j === undefined) break; list.push(j); } return list.length > 1 ? list : null; }; // +0name, +1name... take turns
    const shared = { time: { value: 0 }, light: { value: light }, things: { value: things }, power: { value: 2 }, high: { value: null }, low: { value: null } }, raw = (r, g, b) => new THREE.Vector3(r, g, b);
    shared.high.value = night ? raw(0.02, 0.03, 0.08) : raw(0.25, 0.47, 0.76); shared.low.value = night ? raw(0.09, 0.11, 0.2) : raw(0.74, 0.85, 0.92);
    // ---- sort every face by what it is drawn with
    const piles = new Map(), add = (face, who, mode, colour, belt = 0) => {
      const t = map.textures[face.texture]; if (!t || t.clear === 'hidden' || (who >= 0 && t.clear === 'water' && Math.abs(face.normal[1]) < 0.1)) return; // the game leaves out the sides of moving water too
      const drift = belt && /^scroll/i.test(t.name) ? belt / t.width : 0; // a conveyor's belt runs
      const kind = t.clear === 'sky' ? 'sky' : t.clear === 'water' ? 'water' : 'wall', soft = kind !== 'sky' && (kind === 'water' || (mode !== PLAIN && mode !== CUTOUT)), key = kind === 'sky' ? 'sky' : [kind, face.texture, soft ? mode : 0, mode === COLOUR ? colour : '', soft && who >= 0 ? who : '', drift].join('|');
      let p = piles.get(key); if (!p) piles.set(key, p = { kind, soft, mode: soft ? mode : PLAIN, colour, drift, texture: face.texture, clear: t.clear, faces: [], who: [], points: 0, corners: 0 });
      p.faces.push(face); p.who.push(who); p.points += face.positions.length / 3; p.corners += face.indices.length;
    };
    for (const f of map.models[0].faces) add(f, -1, PLAIN);
    moved.forEach((m, i) => { for (const f of map.models[m.model]?.faces || []) add(f, i, m.mode || 0, homes[i].raw?.rendercolor || '255 255 255', homes[i].classname === 'func_conveyor' ? +homes[i].raw.speed || 0 : 0); });
    let list = [...piles.values()]; const loose = list.filter(p => p.soft);
    if (loose.length > APART) { const by = new Map(); for (const p of loose) { const key = [p.kind, p.texture, p.mode, p.mode === COLOUR ? p.colour : '', p.drift].join('|'), q = by.get(key); if (!q) by.set(key, p); else { for (const f of p.faces) q.faces.push(f); for (const w of p.who) q.who.push(w); q.points += p.points; q.corners += p.corners; } } list = [...list.filter(p => !p.soft), ...by.values()]; }
    // ---- one mesh for each pile
    const soft = [], moving = []; let done = 0;
    for (const p of list) {
      const pos = new Float32Array(p.points * 3), uv = new Float32Array(p.points * 2), spot = new Float32Array(p.points * 2), who = new Float32Array(p.points), index = new Uint32Array(p.corners); let v = 0, n = 0;
      p.faces.forEach((f, i) => { pos.set(f.positions, v * 3); if (f.uvs) uv.set(f.uvs, v * 2); if (f.lightUvs) spot.set(f.lightUvs, v * 2); const c = f.positions.length / 3; who.fill(p.who[i], v, v + c); for (const k of f.indices) index[n++] = v + k; v += c; });
      const g = keep(new THREE.BufferGeometry()), put = (name, a, size) => g.setAttribute(name, new THREE.BufferAttribute(a, size)); put('position', pos, 3); put('uv', uv, 2); put('spot', spot, 2); put('who', who, 1); g.setIndex(new THREE.BufferAttribute(index, 1));
      const defines = {}, uniforms = { ...shared }, more = {};
      if (p.kind === 'sky') defines.SKY_FACE = 1; else {
        if (p.clear === 'cutout') defines.HOLES = 1; if (p.kind === 'water') defines.WET = 1; if (map.light && (p.mode === PLAIN || p.mode === CUTOUT) && p.kind !== 'water') defines.LIT = 1; if (p.mode === COLOUR) defines.ONE_COLOUR = 1;
        uniforms.map = { value: pictureOf(p.texture) }; uniforms.drift = { value: p.drift }; uniforms.solid = { value: p.kind === 'water' && p.mode === PLAIN ? WATER : 1 }; const rgb = String(p.colour || '').split(/\s+/).map(c => Math.min(255, Math.max(0, +c || 0)) / 255); uniforms.tint = { value: raw(rgb[0] || 0, rgb[1] || 0, rgb[2] || 0) };
        const turns = frames(p.texture); if (turns) moving.push({ slot: uniforms.map, list: turns.map(pictureOf) });
        if (p.soft) Object.assign(more, { transparent: true, depthWrite: false, blending: p.mode === ADDED || p.mode === GLOW ? THREE.AdditiveBlending : THREE.NormalBlending });
      }
      const mesh = new THREE.Mesh(g, keep(new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, defines, uniforms, toneMapped: false, ...more }))); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false;
      if (p.soft) { const m = new THREE.Box3().setFromArray(pos).getCenter(new THREE.Vector3()); soft.push({ mesh, mid: m, row: p.who[0] }); mesh.renderOrder = 1; }
      scene.add(mesh); await rest(0.1 + 0.8 * ++done / list.length);
    }
    const dome = keep(new THREE.BufferGeometry()); dome.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const back = new THREE.Mesh(dome, keep(new THREE.ShaderMaterial({ vertexShader: DOME, fragmentShader: `varying vec3 vRay; ${SKY} void main() { gl_FragColor = vec4(sky(vRay), 1.0); }`, uniforms: { high: shared.high, low: shared.low }, depthTest: false, depthWrite: false, toneMapped: false }))); back.frustumCulled = false; back.renderOrder = -1; scene.add(back);
    const at = new THREE.Vector3();
    const frame = (dt, camera) => {
      shared.time.value += dt; place(); const n = Math.floor(shared.time.value * 10); for (const m of moving) m.slot.value = m.list[n % m.list.length];
      if (soft.length > 1) { soft.forEach(s => { at.copy(s.mid); if (s.row >= 0) at.add(new THREE.Vector3(table[s.row * 8], table[s.row * 8 + 1], table[s.row * 8 + 2])); s.far = at.distanceToSquared(camera.position); }); soft.sort((a, b) => b.far - a.far).forEach((s, i) => { s.mesh.renderOrder = 1 + i; }); } // the furthest first
    };
    return { scene, frame, dispose, pieces: list.length + 1, shared };
  } catch (e) { dispose(); throw e; }
}
