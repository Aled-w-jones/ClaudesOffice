// What makes the games room feel like part of whichever theme is on: its signs, lamps, windows, pictures and seats. The games themselves are in the files beside this one.
import * as THREE from '../vendor/three.min.js';
import { FONT, tint } from '../draw.js';
import { dance, dangle, flame, plank, tiled, timber } from '../dungeon.js';
import { brushed, cutPlate } from '../fabshop.js';
import { STRIP } from '../gaming.js';
import { GAMES, ROOM } from '../room.js';
import { sheet } from '../world.js';

const { x0, x1, z0, z1, door, top } = GAMES, H = ROOM.h, R = Math.PI / 2, OUT = ROOM.w / 2; // OUT is the office's side of the wall you come through
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), cyl = (r, h, n = 20, up = r) => new THREE.CylinderGeometry(up, r, h, n);
const soft = (w, h, d, r = 0.05) => new THREE.RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.1, h / 2.1, d / 2.1));
const TABLE = [32.9, -1.05], SEATS = [0.5, 2.6, 4.7].map(a => [TABLE[0] + Math.cos(a) * 1.02, TABLE[1] + Math.sin(a) * 1.02]), BENCH = { x: x0 + 0.46, z: 13.8, long: 3.7 }, ENDS = [[x0 + 0.46, 11.05], [x0 + 0.46, 16.45]], COLD = [31.95, z0 + 0.42];

/** Collects parts and turns them into one mesh per material, so a table and its stools cost a few draws rather than thirty. */
class Pile {
  constructor() { this.sets = new Map(); this.base = new THREE.Matrix4(); this.o = new THREE.Object3D(); }
  place(x, y, z, rx, ry, rz) { this.o.position.set(x, y, z); this.o.rotation.set(rx, ry, rz); this.o.updateMatrix(); return this.o.matrix; }
  /** Everything after this is placed from here. On a wall, +z comes out into the room. */
  at(x = 0, y = 0, z = 0, ry = 0) { this.base.copy(this.place(x, y, z, 0, ry, 0)); return this; }
  put(material, geometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { const g = (geometry.index ? geometry.toNonIndexed() : geometry).applyMatrix4(this.place(x, y, z, rx, ry, rz)).applyMatrix4(this.base); if (!this.sets.has(material)) this.sets.set(material, []); this.sets.get(material).push(g); return this; }
  done(parent, cast = true) { for (const [m, parts] of this.sets) { const o = new THREE.Mesh(THREE.mergeGeometries(parts), m); o.castShadow = cast && !m.isMeshBasicMaterial; o.receiveShadow = !m.isMeshBasicMaterial; parent.add(o); } }
}

// ---------------------------------------------------------------- words and pictures

const SAYS = {
  default: { rug: 'Mind the darts', cold: 'Cold drinks', rules: ['Winner makes the coffee.', 'So does the loser.', 'Darts go in the board. Only the board.', 'No coaching from the agents.', 'If Claude needs you, finish your shot first.'] },
  dungeon: { rug: 'Abandon work, all who enter', rules: ['No duels over biscuits.', 'Darts go in the board, not the jailer.', 'Prisoners may watch, but not coach.', 'The dragon breaks first.', 'If his lordship calls, finish thy shot.'] },
  fab: { rug: 'GAMES BAY', cold: 'Break fridge', rules: ['Goggles off, game on.', 'If it squeaks, oil it. If it brags, beat it.', 'Measure twice, throw once.', 'No welding the cue back together. Again.', 'If Claude needs you, finish your shot first.'] },
  gaming: { rug: 'Player one, this way', cold: 'Mana', rules: ['Lag is not an excuse. This table is real.', 'No rage quitting. We can all hear you.', 'Snacks are shared loot.', 'The agents have seen your high score.', 'If Claude needs you, finish your shot first.'] },
};

const write = (c, text, x, y, size, color, font = FONT.text, room = 9999, weight = '') => { c.font = `${weight} ${size}px ${font}`.trim(); c.fillStyle = color; c.fillText(text, x, y, room); };
/** Breaks a line of words to fit, and gives back where the next one goes. */
function wrap(c, text, x, y, room, step) { let line = ''; for (const w of text.split(' ')) { const next = line ? `${line} ${w}` : w; if (line && c.measureText(next).width > room) { c.fillText(line, x, y); y += step; line = w; } else line = next; } c.fillText(line, x, y); return y + step; }

/** The four games as little outlines, for the signs. */
function icon(c, n, x, y, r) {
  const ring = (px, py, q) => { c.beginPath(); c.arc(px, py, q, 0, 7); c.stroke(); }, line = (...p) => { c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.stroke(); };
  if (n < 3) ring(x, y, r);
  if (!n) { ring(x, y, r * 0.55); ring(x, y, r * 0.14); line(x + r * 0.1, y - r * 0.1, x + r * 1.15, y - r * 1.15); } // darts
  if (n === 1) { ring(x, y - r * 0.2, r * 0.17); ring(x, y + r * 0.2, r * 0.23); } // pool
  if (n === 2) { line(x - r, y, x + r, y); line(x, y - r, x, y + r); for (const s of [-1, 1]) { c.beginPath(); c.arc(x + s * r * 1.35, y, r * 0.95, s > 0 ? 2.35 : -0.8, s > 0 ? 3.95 : 0.8); c.stroke(); } } // basketball
  if (n === 3) { c.beginPath(); c.roundRect(x - r, y - r * 0.1, r * 2, r * 0.95, r * 0.42); c.stroke(); line(x - r * 0.3, y - r * 0.1, x - r * 0.3, y - r * 0.6, x + r * 0.6, y - r * 0.6); } // curling
}

/** The picture for a sign: the games at each end, the words between them, and a quieter line underneath. */
function signFace(c, W, H_, id, words, under) {
  c.textAlign = 'center'; c.lineCap = c.lineJoin = 'round'; const ink = { default: '#ffe7b0', dungeon: '#f0dcae', fab: '#000', gaming: '#86c17b' }[id], ends = [[0, 0.07], [1, 0.172], [2, 0.828], [3, 0.93]];
  if (id === 'default') { c.fillStyle = '#1f4a4b'; c.fillRect(0, 0, W, H_); }
  if (id === 'dungeon') { c.drawImage(timber(13, 17).image, 0, 0, W, H_); }
  if (id === 'fab') { c.clearRect(0, 0, W, H_); c.beginPath(); c.roundRect(4, 4, W - 8, H_ - 8, 26); c.fill(); c.globalCompositeOperation = 'source-atop'; c.drawImage(brushed(70).image, 0, 0, W, H_); c.globalCompositeOperation = 'destination-out'; for (const x of [34, W - 34]) for (const y of [34, H_ - 34]) { c.beginPath(); c.arc(x, y, 10, 0, 7); c.fill(); } }
  if (id === 'gaming') { c.fillStyle = '#0b100c'; c.fillRect(0, 0, W, H_); c.strokeStyle = STRIP; c.lineWidth = 8; c.strokeRect(10, 10, W - 20, H_ - 20); c.shadowColor = 'rgba(88,163,76,.55)'; c.shadowBlur = 22; }
  c.strokeStyle = ink; c.lineWidth = id === 'fab' ? 11 : 8; for (const [n, x] of ends) icon(c, n, W * x, H_ * 0.52, H_ * 0.17);
  write(c, words, W / 2, H_ * 0.56, H_ * (id === 'fab' ? 0.35 : 0.46), ink, id === 'fab' ? FONT.text : FONT.hand, W * 0.53, id === 'fab' ? '700' : ''); c.shadowBlur = 0; c.globalCompositeOperation = 'source-over'; // the small line is only painted on, even in the fab shop
  write(c, under, W / 2, H_ * 0.82, H_ * 0.15, id === 'gaming' ? '#9fb09d' : id === 'fab' ? '#16282d' : ink, FONT.text, W * 0.6, id === 'fab' ? '700' : '');
}

const PICTURES = {
  rules(c, W, H_, { c: p, id }) {
    c.fillStyle = id === 'default' ? '#1f4a4b' : id === 'fab' ? '#f0b41e' : p.paper; c.fillRect(0, 0, W, H_); const ink = id === 'default' ? '#fdf6e3' : p.ink, mark = id === 'default' ? '#ffe7b0' : id === 'dungeon' ? '#7a2417' : id === 'gaming' ? p.trim : p.ink;
    c.textAlign = 'center'; write(c, 'House rules', W / 2, 116, 100, mark, FONT.hand); c.fillRect(W * 0.2, 146, W * 0.6, 5); c.textAlign = 'left'; let y = 236;
    SAYS[id].rules.forEach((r, i) => { write(c, `${i + 1}`, 44, y + 3, 70, mark, FONT.hand); c.font = `40px ${FONT.text}`; c.fillStyle = ink; y = wrap(c, r, 104, y, W - 140, 48) + 30; });
  },
  star(c, W, H_) { // employee of the month
    c.fillStyle = '#fdfcf8'; c.fillRect(0, 0, W, H_); c.fillStyle = '#f2b632'; c.fillRect(40, 118, W - 80, H_ - 300); c.textAlign = 'center'; write(c, 'Employee of the month', W / 2, 86, 58, '#16282d', FONT.hand, W - 70);
    const x = W / 2, y = 356; c.fillStyle = '#f6f1e4'; c.beginPath(); c.arc(x, y, 126, 0, 7); c.fill(); c.fillStyle = '#ffd24a'; c.strokeStyle = '#a8720c'; c.lineWidth = 5; c.beginPath(); [[-84, -92], [-98, -190], [-44, -140], [0, -208], [44, -140], [98, -190], [84, -92]].forEach(q => c.lineTo(x + q[0], y + q[1])); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#16282d'; for (const s of [-1, 1]) { c.beginPath(); c.ellipse(x + s * 40, y - 6, 11, 16, 0, 0, 7); c.fill(); } c.strokeStyle = '#16282d'; c.lineWidth = 8; c.lineCap = 'round'; c.beginPath(); c.arc(x, y + 14, 44, 0.45, 2.7); c.stroke();
    write(c, 'Claude', W / 2, H_ - 100, 76, '#16282d', FONT.hand); write(c, 'For the 14th month running', W / 2, H_ - 48, 32, '#5d6f74');
  },
  rack(c, W, H_) { // a triangle of pool balls, hung as modern art
    c.fillStyle = '#f3ead6'; c.fillRect(0, 0, W, H_); const paint = ['#f2b632', '#3d92dc', '#d9704f', '#8b72ea', '#ea6540', '#37a970', '#7a2c2c', '#16282d'], r = 42; let n = 0;
    for (let row = 0; row < 5; row++) for (let i = 0; i <= row; i++) { c.fillStyle = paint[n++ % 8]; c.beginPath(); c.arc(W / 2 + (i - row / 2) * r * 2.15, 190 + row * r * 1.9, r, 0, 7); c.fill(); } c.textAlign = 'center'; write(c, 'Still life, before the break', W / 2, H_ - 74, 50, '#5d6f74', FONT.hand);
  },
  hills(c, W, H_) { const g = c.createLinearGradient(0, 0, 0, H_); g.addColorStop(0, '#f6c27a'); g.addColorStop(1, '#fbeed3'); c.fillStyle = g; c.fillRect(0, 0, W, H_); c.fillStyle = '#d9704f'; c.beginPath(); c.arc(W * 0.68, H_ * 0.46, 92, 0, 7); c.fill(); ['#8fc0b4', '#4f938c', '#2f6a69', '#1c4445'].forEach((k, i) => { c.fillStyle = k; c.beginPath(); c.moveTo(0, H_); for (let x = 0; x <= W; x += 20) c.lineTo(x, H_ * (0.5 + i * 0.13) + Math.sin(x / (150 - i * 18) + i * 2.1) * (52 - i * 8)); c.lineTo(W, H_); c.fill(); }); },
  forecast(c, W, H_) { c.fillStyle = '#fdfcf8'; c.fillRect(0, 0, W, H_); c.textAlign = 'center'; write(c, "Today's forecast", W / 2, 100, 66, '#1f63b5', FONT.hand, W - 60); write(c, '100%', W / 2, 370, 240, '#d9704f', FONT.hand); c.font = `64px ${FONT.hand}`; c.fillStyle = '#16282d'; wrap(c, 'chance of one more game', W / 2, 500, W - 250, 68); write(c, 'Clearing up by the next stand-up', W / 2, H_ - 52, 32, '#5d6f74', FONT.text, W - 60); },
  wanted(c, W, H_) { c.fillStyle = '#e4cf9f'; c.fillRect(0, 0, W, H_); c.strokeStyle = '#4a2c12'; c.lineWidth = 6; c.strokeRect(26, 26, W - 52, H_ - 52); c.textAlign = 'center'; write(c, 'Wanted', W / 2, 160, 140, '#5a1f10', FONT.hand); c.strokeRect(120, 200, W - 240, 210); write(c, '?', W / 2, 372, 190, '#4a2c12', FONT.hand); write(c, 'One working build', W / 2, 490, 62, '#1d130a', FONT.hand); write(c, 'Last seen on Friday', W / 2, 546, 38, '#1d130a', FONT.hand); write(c, 'Reward: 40 tokens', W / 2, 622, 56, '#5a1f10', FONT.hand); },
  days(c, W, H_) { c.fillStyle = '#eef1f1'; c.fillRect(0, 0, W, H_); c.fillStyle = '#1c7a4c'; c.fillRect(0, 0, W, 150); c.textAlign = 'center'; write(c, 'SAFETY FIRST', W / 2, 104, 80, '#fff', FONT.text, W - 50, '700'); c.fillStyle = '#16282d'; c.beginPath(); c.roundRect(W / 2 - 120, 190, 240, 230, 18); c.fill(); write(c, '0', W / 2, 386, 220, '#f0b41e', FONT.text, 200, '700'); c.font = `700 40px ${FONT.text}`; c.fillStyle = '#16282d'; wrap(c, 'days since somebody said \u201cjust one more game\u201d', W / 2, 492, W - 110, 52); },
  scores(c, W, H_) { c.fillStyle = '#0a0f0b'; c.fillRect(0, 0, W, H_); c.textAlign = 'center'; write(c, 'High scores', W / 2, 110, 84, '#86c17b', FONT.hand); [['CLAUDE', '99,999'], ['CLAUDE', '99,998'], ['CLAUDE', '99,997'], ['CLAUDE', '99,996'], ['YOU', '140']].forEach(([who, n], i) => { const ink = i < 4 ? '#c3d3c1' : '#ffd873', y = 212 + i * 78; c.textAlign = 'left'; write(c, `${i + 1}  ${who}`, 60, y, 44, ink, FONT.mono); c.textAlign = 'right'; write(c, n, W - 60, y, 44, ink, FONT.mono); }); c.textAlign = 'center'; write(c, 'Insert coffee to continue', W / 2, H_ - 48, 34, '#58a34c'); },
  loading(c, W, H_) { c.fillStyle = '#0a0f0b'; c.fillRect(0, 0, W, H_); c.textAlign = 'center'; write(c, 'Loading skill', W / 2, 230, 84, '#e8f1e6', FONT.hand); c.strokeStyle = '#58a34c'; c.lineWidth = 6; c.strokeRect(80, 300, W - 160, 64); c.fillStyle = '#58a34c'; c.fillRect(92, 312, 22, 40); write(c, '3%', W / 2, 450, 60, '#86c17b', FONT.mono); write(c, 'Time left: a few years', W / 2, H_ - 80, 36, '#9fb09d', FONT.text, W - 80); },
};

// ---------------------------------------------------------------- the room

export function decorate({ scene, add, copies, blocks, overhead, look, frame, window_ }) {
  // `thin` is for what is flat on a wall. It throws no shadow, because the walls don't either and it would land on the floor next door
  const { id, c } = look, dungeon = id === 'dungeon', fab = id === 'fab', den = id === 'gaming', plain = id === 'default', says = SAYS[id];
  const room = new Pile(), high = new Pile(), thin = new Pile(), sides = den ? 6 : 32, moves = [], solid = (x, z, w, d, h) => blocks.push([x - w / 2, x + w / 2, z - d / 2, z + d / 2, ...(h ? [h] : [])]);
  const wood = dungeon ? look.mat('#ffffff', { map: timber(27), roughness: 0.9 }) : null, iron = look.mat(dungeon ? '#33323b' : c.dark, { metalness: dungeon ? 0.6 : 0.3, roughness: 0.5 }), glow = look.lit(STRIP);
  /** Hangs a picture on a wall, in a frame. In the dungeon the torches light it; elsewhere it is as bright as the boards next door. */
  const picture = (name, x, y, z, ry, w, h) => {
    const out = den ? 0.096 : 0.075, s = sheet(Math.round(h > w ? 640 : 640 * w / h), Math.round(h > w ? 640 * h / w : 640)); s.paint((q, W, H_) => PICTURES[name](q, W, H_, look)); add(new THREE.PlaneGeometry(w, h), dungeon ? look.mat(name === 'rules' ? '#7d7872' : '#ffffff', { map: s.map, roughness: 1 }) : s.material, x + Math.sin(ry) * out, y, z + Math.cos(ry) * out, { ry, cast: false });
    const edge = den ? iron : frame, b = 0.09; thin.at(x, y, z, ry).put(edge, box(w + b * 2, b, 0.1), 0, h / 2 + b / 2, 0.05).put(edge, box(w + b * 2, b, 0.1), 0, -h / 2 - b / 2, 0.05).put(edge, box(b, h, 0.1), -w / 2 - b / 2, 0, 0.05).put(edge, box(b, h, 0.1), w / 2 + b / 2, 0, 0.05); if (den) thin.at(x, y, z, ry).put(glow, new THREE.PlaneGeometry(w + 0.24, h + 0.24), 0, 0, 0.09);
  };

  // ---- the signs, one each side of the wall
  for (const [x, ry, words, under, seed] of [[OUT - 0.1, -R, 'Games room', 'Just five minutes. Honest.', 21], [x0 + 0.1, R, 'Back to work', "No rush. They're doing fine.", 34]]) {
    const w = 4.7, h = 1.16, y = 5.5, z = (door[0] + door[1]) / 2, s = sheet(1500, 370, { transparent: fab }); s.paint((q, W, H_) => signFace(q, W, H_, id, words, under)); let o;
    if (dungeon) { o = add(plank(w, h, seed, 0.12), [s.material, frame], x, y, z, { ry, cast: false }); o.rotation.order = 'YXZ'; o.rotation.z = seed % 2 ? 0.02 : -0.026; for (const q of [-1.9, 1.9]) high.at(x, 0, z, ry).put(iron, cyl(0.05, 0.05, 10), q, y + 0.36, 0.08, R); }
    else if (fab) { o = cutPlate(w, h, s.map, 0.045); o.position.set(x + Math.sin(ry) * 0.06, y, z); o.rotation.y = ry; high.at(x, y, z, ry).put(look.lit('#dba51c'), box(w - 0.12, h - 0.12, 0.02), 0, 0, 0); }
    else { o = add(new THREE.PlaneGeometry(w, h), s.material, x + Math.sin(ry) * 0.03, y, z, { ry, cast: false, receive: false }); high.at(x, y, z, ry).put(frame, soft(w + 0.2, h + 0.2, 0.1, 0.04), 0, 0, -0.03); }
    overhead.add(o);
  }

  // ---- just inside: a rug, or paint on the floor. The words are for somebody walking in
  const rug = sheet(1380, 480, { transparent: true }); rug.paint((q, W, H_) => {
    q.clearRect(0, 0, W, H_); q.textAlign = 'center'; const words = (size, ink, font = FONT.hand, weight = '') => write(q, says.rug, W / 2, H_ / 2 + size * 0.33, size, ink, font, W - 190, weight);
    if (fab) { q.lineWidth = 40; q.strokeStyle = '#f0b41e'; q.strokeRect(20, 20, W - 40, H_ - 40); q.strokeStyle = '#23282c'; q.setLineDash([46, 46]); q.strokeRect(20, 20, W - 40, H_ - 40); words(150, '#23282c', FONT.text, '700'); return; }
    const [back, edge, ink] = dungeon ? ['#3d1a22', '#8a6a3a', '#e9dcbf'] : den ? ['rgba(14,19,16,.94)', 'rgba(88,163,76,.5)', '#a3cf99'] : [tint(c.hot, 0.5), c.hot, c.ink]; q.fillStyle = back; q.beginPath(); q.roundRect(6, 6, W - 12, H_ - 12, dungeon ? 8 : 54); q.fill(); q.strokeStyle = edge; q.lineWidth = den ? 5 : 11; q.beginPath(); q.roundRect(34, 34, W - 68, H_ - 68, dungeon ? 4 : 34); q.stroke(); words(118, ink);
  });
  add(new THREE.PlaneGeometry(4.6, 1.6).rotateX(-R).rotateY(-R), look.mat('#ffffff', { map: rug.map, transparent: true, roughness: 1 }), x0 + 0.98, 0.014, (door[0] + door[1]) / 2, { cast: false });

  // ---- somewhere to stand with a drink, between the darts and the ice
  const [tx, tz] = TABLE, slab = wood || (plain ? look.mat('#f1e3c8') : fab ? look.mat('#ffffff', { map: brushed(72), metalness: 0.3, roughness: 0.4 }) : look.wood), leg = dungeon ? frame : iron, pad = dungeon ? look.cloth : plain ? look.mat(c.hot, { roughness: 0.95 }) : fab ? look.cloth : look.mat('#29322c', { roughness: 0.9 });
  room.at(tx, 0, tz).put(slab, cyl(0.62, 0.07, sides), 0, 1.235); solid(tx, tz, 1.1, 1.1, 1.27);
  if (dungeon || fab) { room.put(dungeon ? wood : look.mat(c.cool), new THREE.LatheGeometry((dungeon ? [[0.34, 0], [0.43, 0.34], [0.45, 0.6], [0.43, 0.86], [0.34, 1.2]] : [[0.4, 0], [0.4, 1.2]]).map(p => new THREE.Vector2(...p)), 28)); for (const y of dungeon ? [0.22, 0.98] : [0.03, 0.42, 0.8, 1.17]) room.put(iron, new THREE.TorusGeometry(dungeon ? 0.418 : 0.405, 0.024, 6, 30), 0, y, 0, R); } // a barrel, or an oil drum
  else { room.put(leg, cyl(0.06, 1.2, 14), 0, 0.6).put(leg, cyl(0.42, 0.06, sides, 0.38), 0, 0.03); if (den) thin.at(tx, 1.235, tz).put(glow, new THREE.TorusGeometry(0.625, 0.012, 6, 6).rotateZ(Math.PI / 6), 0, 0, 0, R); }
  for (const [x, z] of SEATS) { room.at(x, 0, z).put(pad, soft(0.5, 0.12, 0.5, 0.06), 0, 0.88).put(leg, cyl(0.26, 0.04, sides), 0, 0.81).put(leg, cyl(0.05, 0.8, 12), 0, 0.4).put(leg, cyl(0.26, 0.05, sides, 0.22), 0, 0.03).put(leg, new THREE.TorusGeometry(0.2, 0.018, 6, 24), 0, 0.34, 0, R); solid(x, z, 0.48, 0.48, 0.94); }
  const mug = look.mat(dungeon ? '#8d8b94' : plain ? '#fdfcf8' : fab ? c.hot : '#232b26', { metalness: dungeon ? 0.6 : 0, roughness: 0.4 }), foam = look.mat(dungeon ? '#f3e8cc' : '#4a2c17', { roughness: 0.9 }), snack = look.mat(dungeon ? '#b9803e' : '#f4dc9a', { roughness: 0.95 });
  for (const [x, z, a] of [[0.36, 0.1, 0.4], [-0.16, 0.38, 3.6], [-0.22, -0.36, 2]]) { room.at(tx + x, 1.27, tz + z, a).put(mug, cyl(0.07, 0.17, den ? 18 : 20, 0.078), 0, 0.085).put(foam, cyl(0.064, dungeon ? 0.03 : 0.01, 18), 0, 0.17); if (den) thin.at(tx + x, 1.355, tz + z).put(glow, cyl(0.079, 0.035, 18)); else room.put(mug, new THREE.TorusGeometry(0.048, 0.013, 8, 16), 0.09, 0.09, 0); }
  room.at(tx + 0.1, 1.27, tz - 0.12).put(plain ? look.mat(c.cool) : leg, cyl(0.1, 0.09, 24, 0.17), 0, 0.045); for (let i = 0; i < 22; i++) { const a = i * 2.4, r = 0.028 * Math.sqrt(i); room.put(snack, new THREE.DodecahedronGeometry(0.034 + (i % 3) * 0.004), Math.cos(a) * r, 0.125 - r * 0.28, Math.sin(a) * r, i, a); }

  // ---- something cold: a fridge, or a barrel with a tap
  const [fx, fz] = COLD; room.at(fx, 0, fz);
  if (dungeon) {
    const g = new THREE.LatheGeometry([[0, 0], [0.36, 0], [0.45, 0.28], [0.47, 0.5], [0.45, 0.72], [0.36, 1], [0, 1]].map(p => new THREE.Vector2(...p)), 26).translate(0, -0.5, 0); room.put(wood, g, 0, 0.92, 0.1, R); for (const z of [-0.18, 0.38]) room.put(iron, new THREE.TorusGeometry(0.452, 0.022, 6, 30), 0, 0.92, z);
    for (const x of [-0.42, 0.42]) for (const z of [-0.2, 0.4]) room.put(frame, box(0.12, 0.62, 0.12), x, 0.31, z); for (const z of [-0.2, 0.4]) room.put(frame, box(1, 0.12, 0.12), 0, 0.5, z); room.put(look.trim, cyl(0.03, 0.16, 10), 0, 0.72, 0.67, R).put(look.trim, cyl(0.022, 0.12, 10), 0, 0.68, 0.72).put(look.trim, box(0.14, 0.03, 0.03), 0, 0.79, 0.7); solid(fx, fz + 0.1, 1, 1);
  } else {
    const shell = look.mat(plain ? c.hot : fab ? '#c9d0d4' : '#232b26', { roughness: 0.35, metalness: fab ? 0.4 : 0 }); room.put(shell, soft(0.94, 1.6, 0.74, plain ? 0.14 : 0.04), 0, 0.86).put(look.metal, box(0.03, 0.5, 0.04), 0.4, 0.95, 0.4); solid(fx, fz, 0.94, 0.8);
    const s = sheet(300, 560); s.paint((q, W, H_) => {
      q.fillStyle = den ? '#0b100c' : '#dcebee'; q.fillRect(0, 0, W, H_); q.fillStyle = den ? '#0f1b10' : fab ? '#23282c' : '#1f4a4b'; q.fillRect(0, 0, W, 78); q.textAlign = 'center'; write(q, says.cold, W / 2, 54, 46, den ? '#86c17b' : '#ffe7b0', FONT.hand, W - 30);
      const tins = den ? ['#2b6b26', '#58a34c', '#1a3f19'] : ['#d9704f', '#3d92dc', '#f2b632', '#37a970']; for (let row = 0; row < 4; row++) { const y = 190 + row * 114; q.fillStyle = den ? '#26352a' : '#9fb4b8'; q.fillRect(0, y, W, 7); for (let i = 0; i < 6; i++) { if ((row * 5 + i * 3) % 11 === 4) continue; const tall = row % 2; q.fillStyle = tins[(i + row) % tins.length]; q.beginPath(); q.roundRect(20 + i * 45, y - (tall ? 62 : 74), 34, tall ? 62 : 74, 7); q.fill(); if (!tall) q.fillRect(30 + i * 45, y - 92, 14, 22); q.fillStyle = 'rgba(255,255,255,.35)'; q.fillRect(25 + i * 45, y - 54, 5, 44); } }
    }); add(new THREE.PlaneGeometry(0.72, 1.34), s.material, fx, 0.88, fz + 0.376, { cast: false });
    room.at(fx - 0.1, 1.66, fz).put(look.mat(fab ? c.trim : c.cool), box(0.4, 0.14, 0.34), 0, 0.07, 0, 0, 0.2).put(snack, box(0.34, 0.12, 0.28), 0.03, 0.2, 0, 0, -0.15); // whatever wouldn't fit inside
  }
  picture('rules', 33.85, 2.95, z0, 0, 2, 2.55);

  // ---- a bench along the wall by the court, with something at each end
  const { x: bx, z: bz, long } = BENCH, base = wood || (plain ? look.wood : iron), bits = 3, each = (long - 0.1) / bits; room.at(bx, 0, bz, R);
  if (dungeon) room.put(wood, tiled(box(long, 0.1, 0.8), 1.5, 0.3), 0, 0.38).put(frame, box(0.24, 0.34, 0.7), -1.4, 0.17).put(frame, box(0.24, 0.34, 0.7), 1.4, 0.17); else { room.put(base, box(long, 0.1, 0.8), 0, 0.34); for (const x of [-1.6, 0, 1.6]) room.put(base, box(0.09, 0.3, 0.66), x, 0.15); }
  for (let i = 0; i < bits; i++) { const x = (i - (bits - 1) / 2) * each; room.put(pad, soft(each - 0.03, 0.17, 0.78, 0.07), x, 0.49, 0).put(pad, soft(each - 0.03, 0.56, 0.16, 0.07), x, 0.87, -0.32, -0.08); } solid(bx, bz, 0.84, long, 0.57);
  for (const [x, m, tilt] of [[-1.45, den ? look.mat('#3b7a33', { roughness: 0.95 }) : look.trim, 0.3], [1.3, plain || fab ? look.mat(plain ? c.cool : c.hot, { roughness: 0.95 }) : look.mat(c.cool, { roughness: 0.95 }), -0.25], [0.95, plain ? look.cloth : look.dark, 0.35]]) room.put(m, soft(0.46, 0.46, 0.15, 0.07), x, 0.8, -0.14, -0.3, tilt, tilt * 0.5);
  if (den) thin.at(bx, 0, bz, R).put(glow, box(long, 0.02, 0.02), 0, 0.33, 0.405);
  if (dungeon) { copies(scene, new THREE.LatheGeometry([[0.36, 0], [0.45, 0.28], [0.47, 0.5], [0.45, 0.72], [0.36, 1], [0, 1]].map(p => new THREE.Vector2(...p)), 22), wood, ENDS.map(([x, z], i) => [x, 0, z, i, 0.94])); for (const [x, z] of ENDS) for (const y of [0.235, 0.705]) room.at(x, y, z).put(iron, new THREE.TorusGeometry(0.426, 0.021, 6, 28), 0, 0, 0, R); }
  else if (fab) for (const [x, z] of ENDS) { room.at(x, 0, z, R).put(look.mat(c.hot), soft(0.8, 0.86, 0.6, 0.03), 0, 0.53).put(iron, box(0.76, 0.03, 0.56), 0, 0.97); for (let i = 0; i < 4; i++) room.put(look.metal, box(0.6, 0.025, 0.04), 0, 0.28 + i * 0.18, 0.31); for (const q of [-0.3, 0.3]) room.put(look.dark, cyl(0.06, 0.05, 14), q, 0.06, 0.2, 0, 0, R).put(look.dark, cyl(0.06, 0.05, 14), q, 0.06, -0.2, 0, 0, R); } // tool chests
  else { const blade = new THREE.SphereGeometry(0.5, 14, 10).scale(0.32, 1.5, 0.12).translate(0, 0.62, 0); for (const [x, z] of ENDS) room.at(x, 0, z).put(den ? look.wood : look.mat('#e9e2d2'), cyl(den ? 0.33 : 0.31, 0.7, den ? 6 : 24, 0.41), 0, 0.35); copies(scene, blade, look.mat(den ? '#2f8a3f' : '#3f8f5f', { roughness: 0.9 }), ENDS.flatMap(([x, z], i) => Array.from({ length: 9 }, (_, k) => [x + Math.cos(k * 2.4 + i) * 0.15, 0.75, z + Math.sin(k * 2.4 + i) * 0.15, k * 2.4 + i, 0.66 + ((k * 7 + i) % 5) * 0.09]))); }
  for (const [x, z] of ENDS) solid(x, z, 0.86, 0.86);

  // ---- what each theme has on its walls and overhead
  if (!dungeon) for (const z of [0, 6.5, 13]) window_(x1 - 0.03, z, -R, 5);
  ({ default: office, dungeon: cellar, fab: shop, gaming: lounge })[id]();
  room.done(scene); high.done(overhead, false); thin.done(scene, false);
  return { flicker(t) { for (const m of moves) m(t); } };

  /** The bright office: pictures, bunting over the windows, and the same hanging lamps as next door. */
  function office() {
    picture('star', x0, 2.95, 0.9, R, 1.5, 1.9); picture('rack', x0, 2.95, -1.7, R, 1.5, 1.9); picture('hills', x0, 2.85, bz, R, 3.2, 1.7); picture('forecast', 33.4, 2.95, z1, Math.PI, 1.6, 1.9);
    const flags = [c.hot, c.trim, c.cool, '#37a970', '#8b72ea'].map(k => look.mat(k, { side: THREE.DoubleSide, roughness: 0.9 })), swags = 5, wide = (z1 - z0 - 1) / swags, sag = u => 6.35 - Math.sin(u * Math.PI) * 0.34; let n = 0;
    for (let s = 0; s < swags; s++) { const from = z0 + 0.5 + s * wide; for (let i = 0; i < 8; i++) { const u = (i + 0.5) / 8, f = new THREE.Shape(); f.moveTo(-0.17, 0); f.lineTo(0.17, 0); f.lineTo(0, -0.4); f.closePath(); thin.at(x1 - 0.1, sag(u), from + u * wide, -R).put(flags[n++ % 5], new THREE.ShapeGeometry(f)); } thin.at().put(look.mat('#f3f1ea'), new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => new THREE.Vector3(x1 - 0.1, sag(i / 8), from + i / 8 * wide))), 16, 0.012, 5)); }
    const bulb = look.lit('#fff3cf'); for (const [x, y, z, k] of LAMPS) high.at(x, y, z).put(look.mat(k === 'cloth' ? '#37a970' : c[k], { side: THREE.DoubleSide }), new THREE.CylinderGeometry(0.16, 0.62, 0.42, 32, 1, true)).put(bulb, new THREE.SphereGeometry(0.17, 16, 12), 0, -0.14).put(iron, cyl(0.018, H - y - 0.2), 0, (H - y) / 2 + 0.1);
  }

  /** The dungeon: torches, barred windows, shields and banners. Real light is dear, so only three of the torches give any. */
  function cellar() {
    const halo = sheet(128, 128, { transparent: true }); halo.paint((q, W, H_) => { q.clearRect(0, 0, W, H_); const g = q.createRadialGradient(64, 64, 2, 64, 64, 64); g.addColorStop(0, 'rgba(255,170,70,.6)'); g.addColorStop(0.35, 'rgba(255,120,30,.2)'); g.addColorStop(1, 'rgba(255,90,10,0)'); q.fillStyle = g; q.fillRect(0, 0, W, H_); });
    const shine = new THREE.SpriteMaterial({ map: halo.map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), glare = (x, y, z, size) => { const s = new THREE.Sprite(shine); s.position.set(x, y, z); s.scale.setScalar(size); scene.add(s); return s; };
    [[x1, 6.6, -R, 1], [31.55, z0, 0, 1], [25.1, z1, Math.PI, 1], [x1, 1.4, -R], [x1, 11.7, -R], [x0, 2.1, R], [x0, 11.05, R], [34.9, z1, Math.PI]].forEach(([x, z, ry, lit], i) => {
      const nx = Math.sin(ry), nz = Math.cos(ry), f = flame(0.62); room.at(x, 3.1, z, ry).put(iron, box(0.24, 0.6, 0.06), 0, 0, 0.05).put(wood, cyl(0.05, 1.1, 10, 0.075), 0, 0.25, 0.28, 0.32).put(iron, new THREE.TorusGeometry(0.1, 0.03, 8, 18), 0, 0.15, 0.25, R + 0.32).put(iron, cyl(0.1, 0.22, 10, 0.15), 0, 0.76, 0.45, 0.32);
      f.position.set(x + nx * 0.47, 3.88, z + nz * 0.47); scene.add(f); moves.push(t => dance(f, t, i + 3)); glare(x + nx * 0.5, 4.18, z + nz * 0.5, 2.6); if (!lit) return;
      const l = new THREE.PointLight('#ffb271', 95, 22, 1.7); l.position.set(x + nx * 1.4, 4.3, z + nz * 1.4); scene.add(l); moves.push(t => { l.intensity = 95 * (0.93 + Math.sin(t * 9 + i * 2.1) * 0.04 + Math.sin(t * 23 + i) * 0.03); });
    });
    // narrow windows, with the same bars and the same moon as next door
    const night = sheet(256, 384); night.paint((q, W, H_) => { const g = q.createLinearGradient(0, 0, 0, H_); g.addColorStop(0, '#0d1230'); g.addColorStop(1, '#33406f'); q.fillStyle = g; q.fillRect(0, 0, W, H_); q.fillStyle = '#f2ecd0'; q.beginPath(); q.arc(168, 96, 34, 0, 7); q.fill(); for (let i = 0; i < 40; i++) q.fillRect((i * 97.3) % W, (i * 61.7) % (H_ * 0.8), 3, 3); });
    const arch = new THREE.Shape(); arch.moveTo(-0.7, -1.1); arch.lineTo(0.7, -1.1); arch.lineTo(0.7, 0.5); arch.absarc(0, 0.5, 0.7, 0, Math.PI); arch.lineTo(-0.7, -1.1); const stone = look.mat('#5c5866', { roughness: 0.9 });
    for (const z of [-1.3, 4, 9.2, 14.3]) {
      const pane = new THREE.ShapeGeometry(arch, 16), at = pane.attributes.position; for (let i = 0; i < at.count; i++) pane.attributes.uv.setXY(i, at.getX(i) / 1.4 + 0.5, (at.getY(i) + 1.1) / 2.3);
      room.at(x1 - 0.03, 4.3, z, -R).put(night.material, pane).put(stone, box(1.8, 0.2, 0.3), 0, -1.18, 0.06).put(stone, new THREE.TorusGeometry(0.78, 0.1, 8, 24, Math.PI), 0, 0.5, 0.06); for (const s of [-1, 1]) room.put(stone, box(0.18, 1.65, 0.2), s * 0.78, -0.3, 0.06); for (const x of [-0.42, -0.14, 0.14, 0.42]) room.put(iron, cyl(0.035, 2.2, 8), x, 0.02, 0.06);
    }
    // crossed swords behind a shield of two colours, and banners with a swallow's tail
    const steel = look.mat('#9a98a4', { metalness: 0.6, roughness: 0.35 }), dyes = { red: look.mat('#6b1f2b', { roughness: 0.95, side: THREE.DoubleSide }), plum: look.mat('#6d5499', { roughness: 0.95, side: THREE.DoubleSide }), gold: look.mat(c.trim, { metalness: 0.4, roughness: 0.5 }) };
    const shield = (x, y, z, ry, a, b) => { thin.at(x, y, z, ry); for (const s of [-1, 1]) { const g = new THREE.Shape(); g.moveTo(0, 0.62); g.lineTo(s * 0.52, 0.56); g.quadraticCurveTo(s * 0.58, -0.2, 0, -0.72); g.closePath(); thin.put(s < 0 ? a : b, new THREE.ExtrudeGeometry(g, { depth: 0.07, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 }), 0, 0, 0.12).put(steel, box(0.09, 1.9, 0.025).translate(0, 0.2, 0), 0, 0, 0.06 + s * 0.02, 0, 0, s * 0.8).put(dyes.gold, box(0.36, 0.07, 0.06).translate(0, -0.78, 0), 0, 0, 0.06 + s * 0.02, 0, 0, s * 0.8).put(frame, cyl(0.035, 0.3, 10).translate(0, -0.96, 0), 0, 0, 0.06 + s * 0.02, 0, 0, s * 0.8); } thin.put(dyes.gold, new THREE.SphereGeometry(0.13, 18, 12), 0, 0.02, 0.2); };
    const banner = (x, y, z, ry, m, trim) => { const tail = new THREE.Shape([[-0.45, 0], [0.45, 0], [0.45, -2.2], [0, -1.8], [-0.45, -2.2]].map(q => new THREE.Vector2(...q))); thin.at(x, y, z, ry).put(m, new THREE.ShapeGeometry(tail), 0, 0, 0.07).put(frame, cyl(0.035, 1.15, 10), 0, 0, 0.08, 0, 0, R); for (const r of [0.24, 0.1]) thin.put(trim, new THREE.TorusGeometry(r, 0.025, 6, 28), 0, -0.8, 0.08); thin.put(trim, box(0.9, 0.06, 0.012), 0, -0.22, 0.08); };
    shield(x0, 3.1, -1.9, R, dyes.red, dyes.plum); shield(x0, 3.15, bz, R, dyes.plum, dyes.red); banner(x0, 4.4, bz - 1.5, R, dyes.red, dyes.gold); banner(x0, 4.4, bz + 1.5, R, dyes.red, dyes.gold); picture('wanted', x0, 2.8, 0.55, R, 1.25, 1.35); banner(33.4, 4.6, z1, Math.PI, dyes.plum, dyes.gold);
    for (const z of [-3, 3, 9, 15]) high.at(0, 0, 0).put(wood, tiled(box(x1 - x0, 0.42, 0.5), 2.7, 1), (x0 + x1) / 2, H - 0.21, z);
    // a cartwheel of candles over the drinks
    const y = 4.75, spots = Array.from({ length: 6 }, (_, i) => [tx + Math.cos(i * Math.PI / 3) * 0.72, y + 0.05, tz + Math.sin(i * Math.PI / 3) * 0.72]); high.at(tx, y, tz).put(wood, new THREE.TorusGeometry(0.72, 0.06, 8, 32), 0, 0, 0, R).put(iron, new THREE.TorusGeometry(0.79, 0.02, 6, 32), 0, 0, 0, R); for (const a of [0, Math.PI / 3, -Math.PI / 3]) high.put(wood, box(1.4, 0.07, 0.08), 0, 0, 0, 0, a);
    const wax = look.mat('#efe3c2', { emissive: '#c98a3a', emissiveIntensity: 0.35 }), spark = look.lit('#ffc65e'); for (const [px, py, pz] of spots) high.at(px, py, pz).put(wax, cyl(0.05, 0.22, 12), 0, 0.11).put(spark, new THREE.SphereGeometry(0.04, 10, 8).scale(1, 2.1, 1), 0, 0.3); overhead.add(copies(scene, new THREE.TorusGeometry(0.075, 0.022, 6, 14).scale(0.72, 1.45, 1), iron, dangle(tx, tz, H, y), false), glare(tx, y + 0.4, tz, 2.4));
  }

  /** The fab shop: a tool board, girders and tubes. */
  function shop() {
    const board = sheet(1000, 640); board.paint((q, W, H_) => { q.fillStyle = '#2566a8'; q.fillRect(0, 0, W, H_); q.fillStyle = 'rgba(8,24,44,.5)'; for (let x = 25; x < W; x += 50) for (let y = 20; y < H_; y += 50) { q.beginPath(); q.arc(x, y, 5, 0, 7); q.fill(); } q.strokeStyle = '#f0b41e'; q.lineWidth = 7; q.setLineDash([16, 11]); q.strokeRect(807, 210, 46, 270); q.strokeRect(755, 140, 150, 68); q.setLineDash([]); q.textAlign = 'center'; write(q, 'Back by Friday, he said', 805, 560, 38, '#fff', FONT.hand, 340); });
    const w = 2.9, h = 1.86, z = -0.9, y = 2.95, steel = look.metal; add(new THREE.PlaneGeometry(w, h), board.material, x0 + 0.075, y, z, { ry: R, cast: false }); thin.at(x0, y, z, R).put(look.trim, box(w + 0.12, h + 0.12, 0.05), 0, 0, 0.04);
    [0.95, 0.8, 0.66, 0.54].forEach((len, i) => { const x = -1.22 + i * 0.24; thin.put(steel, box(0.07, len, 0.025), x, 0.1, 0.12).put(steel, new THREE.TorusGeometry(0.06, 0.025, 6, 6), x, 0.1 - len / 2 - 0.04, 0.12).put(steel, new THREE.TorusGeometry(0.06, 0.025, 6, 18, 4.4), x, 0.1 + len / 2 + 0.05, 0.12, 0, 0, 2.5); }); // spanners, biggest first
    thin.put(look.mat('#8a5a34'), box(0.07, 0.86, 0.06), -0.12, 0.0, 0.13).put(steel, box(0.36, 0.15, 0.14), -0.12, 0.46, 0.14); [c.hot, c.trim, c.hot].forEach((k, i) => thin.put(look.mat(k), cyl(0.045, 0.24, 10), 0.24 + i * 0.17, 0.34, 0.13).put(steel, cyl(0.014, 0.4, 8), 0.24 + i * 0.17, 0.03, 0.13)); thin.put(steel, box(0.86, 0.2, 0.02), -0.42, -0.68, 0.12, 0, 0, 0.04).put(look.mat('#8a5a34'), box(0.24, 0.26, 0.06), -0.95, -0.71, 0.13, 0, 0, 0.04); // a hammer, screwdrivers and a saw
    picture('days', x0, 2.95, 1.72, R, 1.25, 1.4); picture('forecast', 33.4, 2.95, z1, Math.PI, 1.6, 1.9);
    thin.at(x0, 2.9, bz, R).put(iron, box(3, 0.14, 0.05), 0, 0, 0.03); [c.cool, c.trim, c.hot].forEach((k, i) => { // hard hats on pegs, each with a peak and a ridge
      const x = (i - 1) * 1.05, paint = look.mat(k), hat = g => [paint, g, x, 0.02, 0.14, 1.15]; thin.put(iron, cyl(0.02, 0.24, 8), x, 0, 0.14, R).put(...hat(new THREE.SphereGeometry(0.27, 24, 12, 0, Math.PI * 2, 0, R).scale(0.92, 1, 1.08))).put(...hat(cyl(0.31, 0.025, 26).scale(0.92, 1, 1.12))).put(...hat(cyl(0.2, 0.025, 20).translate(0, 0, 0.21))).put(...hat(new THREE.TorusGeometry(0.275, 0.022, 6, 24, Math.PI).rotateY(R)));
    });
    const girder = look.mat('#7b2f25', { roughness: 0.7 }), white = look.mat('#eef1f1'), light = look.lit('#ffffff'); for (const gz of [0, 6, 12]) for (const [gh, d, gy] of [[0.05, 0.3, 6.3], [0.24, 0.06, 6.42], [0.05, 0.3, 6.56]]) high.at().put(girder, box(x1 - x0, gh, d), (x0 + x1) / 2, gy, gz);
    for (const [gz, len] of [[-2.05, 3.3], [3, 5.1], [9, 5.1], [14.5, 4.4]]) for (const x of [26.6, 32.6, 37]) { high.at(x, 0, gz).put(white, box(0.42, 0.09, len), 0, 6.12); for (const s of [-1, 1]) high.put(light, cyl(0.045, len - 0.2, 10), s * 0.11, 6.04, 0, R).put(iron, cyl(0.012, 0.5, 6), 0, 6.38, s * len * 0.4); }
  }

  /** The gaming den: strips of light round the walls, honeycomb, and six-sided lamps. */
  function lounge() {
    const slow = look.lit(STRIP), dim = look.lit('#1a3f19'), strip = (len, x, z, ry, y, m) => thin.at(x + Math.sin(ry) * 0.06, y, z + Math.cos(ry) * 0.06, ry).put(m, new THREE.PlaneGeometry(len, 0.035));
    for (const [len, x, z, ry] of [[x1 - x0, (x0 + x1) / 2, z0, 0], [x1 - x0, (x0 + x1) / 2, z1, Math.PI], [z1 - z0, x1, (z0 + z1) / 2, -R]]) { strip(len, x, z, ry, 0.345, glow); strip(len, x, z, ry, H - 0.05, dim); } strip(z1 - z0, x0, (z0 + z1) / 2, R, H - 0.05, dim); for (const [a, b] of [[z0, door[0]], [door[1], z1]]) strip(b - a, x0, (a + b) / 2, R, 0.345, glow);
    for (const x of [OUT - 0.095, x0 + 0.095]) { for (const z of door) thin.at(x, 0, z).put(glow, box(0.02, top + 0.06, 0.035), 0, top / 2 + 0.03); thin.at(x, top + 0.06, (door[0] + door[1]) / 2).put(glow, box(0.02, 0.035, door[1] - door[0])); }
    const greens = [slow, look.lit('#1f4d1d'), look.lit('#163216')], r = 0.4; for (const [i, j, k] of [[0, 0, 2], [1, 0, 1], [2, 0, 0], [-1, 1, 1], [0, 1, 0], [1, 1, 2], [0, 2, 1], [1, 2, 0], [2, 2, 2], [2, 1, 1]]) thin.at(x0 + 0.06, 2.35 + j * r * 1.5, -1.1 - (i + (j % 2) / 2) * r * 1.74, R).put(greens[k], cyl(r * 0.94, 0.05, 6), 0, 0, 0, R);
    const gg = sheet(1100, 360, { transparent: true }); gg.paint((q, W, H_) => { q.clearRect(0, 0, W, H_); q.textAlign = 'center'; q.shadowColor = 'rgba(88,163,76,.7)'; q.shadowBlur = 34; for (let i = 0; i < 2; i++) write(q, 'Good game', W / 2, 230, 210, '#86c17b', FONT.hand, W - 90); }); add(new THREE.PlaneGeometry(3.3, 1.08), gg.material, x0 + 0.09, 2.9, bz, { ry: R, cast: false, receive: false });
    picture('scores', x0, 2.95, 1.45, R, 1.5, 1.7); picture('loading', 33.4, 2.95, z1, Math.PI, 1.5, 1.5);
    const tube = look.lit('#d3dfd0'); for (const [x, y, z] of LAMPS) { const q = Math.max(y, 5.35); high.at(x, q, z).put(tube, new THREE.TorusGeometry(0.95, 0.035, 8, 6), 0, 0, 0, R); for (const s of [-1, 1]) high.put(look.dark, cyl(0.01, H - q, 6), s * 0.95, (H - q) / 2); }
    for (const [x, z] of [[36.9, 6.5], [25.4, 13.2]]) { const l = new THREE.PointLight(c.trim, 4, 11, 1.8); l.position.set(x, 2.6, z); scene.add(l); }
    const full = new THREE.Color(STRIP); moves.push(t => slow.color.copy(full).multiplyScalar(0.8 + Math.sin(t * 0.8) * 0.2));
  }
}

/** Where lamps hang, and what colour the office's shades are. The pool table has a lamp of its own, and over the court they are up out of the way of the ball. */
const LAMPS = [[25.4, 5.2, -1.2, 'hot'], [29.6, 5.2, -1.2, 'trim'], [32.9, 5.2, -1.05, 'cool'], [37, 5.2, 0.5, 'cloth'], [37, 5.2, 6.5, 'cool'], [37, 5.2, 12.5, 'cloth'], [25.2, 5.95, 13.4, 'trim'], [33.6, 5.95, 13.4, 'hot']];
