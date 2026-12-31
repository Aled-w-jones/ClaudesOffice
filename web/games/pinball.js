// Storm Light: a pinball table about a lighthouse. Knock down LAMP, shoot the ramp, and the storm sends you three balls at once.
// Everything is in table units, which are also screen pixels: the table is 320 wide and stands in the middle of the 640 x 480 picture.

// ---- Physics ----
// The clock ticks 960 times a second and nothing may move further than about a pixel in one tick, ball or flipper.
// The ball is 6 from middle to edge, so it always meets a wall or a flipper well before its middle could get past one.
const TICK = 1 / 960, R = 6, FASTEST = 900, GRAVITY = 430;
const FLIP = { rest: 28 * Math.PI / 180, up: -31 * Math.PI / 180, length: 48, base: 7, tip: 4, push: 4000, fastest: 13, back: 12 };
const PIVOTS = [{ x: 92, y: 408, way: 1 }, { x: 208, y: 408, way: -1 }];
const LEFT_X = 160;                       // where the table starts in the picture
const BALLS = 3, LOOPS = 8, SAVE = [12, 10, 8], LANES = [125.5, 150, 174.5], BUMPERS = [[112, 142], [188, 142], [150, 186]], BUMPER = 15;
const START = { x: 305, y: 440 };
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const less = v => v > TICK ? v - TICK : 0;       // a clock running down
const mirror = points => points.map(([x, y]) => [300 - x, y]);

// ---- The table ----
const arch = [[8, 486], [8, 330], [23.5, 304], [8, 258], [8, 120]];    // the bulge near the bottom keeps a ball coming down the side out of the outside lane
for (let i = 1; i < 64; i++) { const a = Math.PI * (1 + i / 64); arch.push([161 + 153 * Math.cos(a), 120 + 112 * Math.sin(a)]); }
arch.push([314, 120], [314, 486]);
const curve = [];
for (let i = 0; i <= 12; i++) { const a = Math.PI * (1 + 0.232 * i / 12); curve.push([161 + 129 * Math.cos(a), 120 + 88 * Math.sin(a)]); }
const FACE = [[92, 187], [50, 238]];      // the drop targets stand on this slope
const LEFT = [[43, 244], [32, 218], ...curve, [113, 80], [113, 92], [45, 120], [45, 160], ...FACE];
const MOUTH = [[193, 231], [215.5, 242]];
const RIGHT = [[258, 248], [268, 220], [268, 124], [265, 104], [257, 84], [240, 63], [187, 80], [187, 92], [255, 120], [255, 140], ...MOUTH];
const GUIDE = [[30, 326], [30, 372], [88, 402]];
const SLING = [[54, 318], [90, 380], [54, 361]];
const DIVIDERS = [[138, 60], [162, 75]];
const PULLS = [[0.8, 0.86], [0.69, 0.795], [0.52, 0.69]];    // how far to pull the plunger for each lane
const GATE = [[280, 50], [295, 118]];
const TARGETS = [0, 1, 2, 3].map(i => {
  const at = t => [FACE[1][0] + (FACE[0][0] - FACE[1][0]) * t + 3.2, FACE[1][1] + (FACE[0][1] - FACE[1][1]) * t + 2.4];
  return [at(0.04 + i * 0.24), at(0.04 + i * 0.24 + 0.2)];
});

const pieces = [];                        // every fixed thing the ball can touch: a line with a thickness
const add = (a, b, r, bounce, kind = '', n = 0) => pieces.push({ ax: a[0], ay: a[1], bx: b[0], by: b[1], r, bounce, kind, n });
const line = (points, r, bounce, closed) => points.forEach((p, i) => { const q = points[i + 1] || (closed && points[0]); if (q) add(p, q, r, bounce); });
line(arch, 0, 0.25);
line(LEFT, 2, 0.35, true);
RIGHT.forEach((p, i) => { const q = RIGHT[i + 1] || RIGHT[0]; add(p, q, 2, 0.35, p === MOUTH[0] ? 'ramp' : ''); });
for (const g of [GUIDE, mirror(GUIDE)]) line(g, 2.5, 0.3);
[SLING, mirror(SLING)].forEach((s, n) => { add(s[0], s[1], 3, 0.4, 'sling', n); add(s[1], s[2], 3, 0.3); add(s[2], s[0], 3, 0.3); });
for (const [x, y] of DIVIDERS) add([x, y], [x, 90], 2, 0.3);
add([295, 118], [295, 486], 1.5, 0.3);
line([[294, 258], [276.5, 304], [294, 330]], 1.5, 0.25);
add([296, 448], [314, 448], 2, 0.2, 'plunger');
add(...GATE, 1, 0.2, 'gate');
TARGETS.forEach((t, n) => add(...t, 2, 0.45, 'target', n));
BUMPERS.forEach((b, n) => add(b, b, BUMPER, 0.6, 'bumper', n));

// Which pieces are near each 16-pixel square, so a tick only looks at a few of them
const CELL = 16, ACROSS = 21, squares = [];
for (let i = 0; i < ACROSS * 32; i++) {
  const x = i % ACROSS * CELL, y = Math.floor(i / ACROSS) * CELL;
  squares.push(pieces.filter(p => { const m = p.r + R + 2; return Math.max(p.ax, p.bx) + m >= x && Math.min(p.ax, p.bx) - m <= x + CELL && Math.max(p.ay, p.by) + m >= y && Math.min(p.ay, p.by) - m <= y + CELL; }));
}
const NONE = [];

const inside = (x, y, points) => {
  let is = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, ay] = points[i], [bx, by] = points[j];
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) is = !is;
  }
  return is;
};
/** Whether a ball's middle can be here: within the walls and not in anything solid. The tests hold the game to this. */
export const onTable = (x, y) => inside(x, Math.min(y, 485), arch) && ![LEFT, RIGHT, SLING, mirror(SLING), [[295, 258], [276.5, 304], [295, 330]]].some(s => inside(x, Math.min(y, 485), s));

// The ramp is a rail the ball rides along: up on the right, across above the bumpers and down to the left flipper
const rail = (() => {
  const p = [[204, 236], [217, 211], [236, 182], [250, 150], [252, 122], [234, 107], [200, 103], [150, 104], [100, 103], [64, 108], [44, 128], [38, 165], [38, 215], [38, 265], [41, 305], [43, 334]], points = [];
  for (let i = 0; i < p.length - 1; i++) {
    const [a, b, c, d] = [p[Math.max(0, i - 1)], p[i], p[i + 1], p[Math.min(p.length - 1, i + 2)]];
    for (let k = 0; k < 8; k++) { const t = k / 8; points.push([0, 1].map(j => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t))); }
  }
  points.push(p.at(-1));
  const far = [0];
  for (let i = 1; i < points.length; i++) far.push(far[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  return { points, far, length: far.at(-1), top: far[5 * 8] };
})();
const onRail = s => {
  let i = 1; while (i < rail.far.length - 1 && rail.far[i] < s) i++;
  const a = rail.points[i - 1], b = rail.points[i], l = rail.far[i] - rail.far[i - 1], t = (s - rail.far[i - 1]) / l;
  return { x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, dx: (b[0] - a[0]) / l, dy: (b[1] - a[1]) / l };
};

/** The switch a ball is over, if any. */
const zoneAt = (x, y) => {
  if (y > 74 && y < 88) { const n = LANES.findIndex(l => Math.abs(l - x) < 11); if (n >= 0) return `lane${n}`; }
  if (y > 170 && y < 200) { if (x < 30) return 'left'; if (x > 270 && x < 294) return 'right'; }
  if (y > 345 && y < 365) { if (x < 28) return 'outL'; if (x < 51) return 'inL'; if (x > 272 && x < 294) return 'outR'; if (x > 249 && x < 272) return 'inR'; }
  return '';
};

const LEFT_KEYS = ['ArrowLeft', 'KeyA', 'KeyZ', 'mouse0'], RIGHT_KEYS = ['ArrowRight', 'KeyD', 'Slash', 'mouse2'], PULL = ['Space', 'ArrowDown', 'KeyS'];
const newBall = (more = {}) => ({ x: START.x, y: START.y, vx: 0, vy: 0, lane: true, rail: -1, rv: 0, top: false, ox: 0, oy: 0, auto: 0, zone: '', from: '', fromT: 0, still: 0, sx: START.x, sy: START.y, kicks: 0, slings: 0, slingT: 0, ...more });
const fresh = () => ({ v: 1, score: 0, ball: 1, extra: 0, phase: 'play', wait: 0, mult: 1, lanes: [false, false, false], down: [false, false, false, false], raise: 0, banks: 0, storms: 0, storm: false, ready: false, stormT: 0,
  jackpots: 0, rampHit: false, loopHit: false, loops: 0, ramps: 0, combo: 0, comboT: 0, saveT: SAVE[0], saved: false, begun: false, bonus: 0, shoves: 0, tilted: false, skill: 1, skillOn: true, pull: 0, queue: 0, queueT: 0,
  spin: 0, turn: 0, belts: [true, true], angles: [FLIP.rest, FLIP.rest], speeds: [0, 0], spare: 0, hold: 0, balls: [newBall()] });

/** Takes an old save and gives back a safe one, or null. Every field is checked against a fresh game's. */
function mend(save) {
  if (!save || typeof save !== 'object' || save.v !== 1 || !Number.isFinite(save.score)) return null;
  const same = (was, like) => {
    if (typeof like === 'number') return Number.isFinite(was) ? was : like;
    if (Array.isArray(like)) return like.map((l, i) => same(Array.isArray(was) ? was[i] : undefined, l));
    return typeof was === typeof like ? was : like;
  };
  const g = fresh();
  for (const k in g) if (k !== 'balls') g[k] = same(save[k], g[k]);
  const whole = (k, lo, hi) => { g[k] = clamp(Math.round(g[k]), lo, hi); };
  whole('score', 0, 1e12); whole('ball', 1, BALLS); whole('extra', 0, 9); whole('mult', 1, 5); whole('banks', 0, 3); whole('storms', 0, 999); whole('jackpots', 0, 999); whole('loops', 0, 99999); whole('ramps', 0, 99999); whole('combo', 0, 9);
  whole('skill', 0, 2); whole('queue', 0, 3); whole('bonus', 0, 1e9);
  for (const [k, hi] of [['wait', 3], ['raise', 2], ['stormT', 20], ['comboT', 5], ['saveT', 15], ['shoves', 5], ['pull', 1], ['queueT', 2], ['spin', 40], ['turn', 1], ['spare', TICK], ['hold', 0]]) g[k] = clamp(g[k], 0, hi);
  g.angles = g.angles.map(a => clamp(a, FLIP.up, FLIP.rest)); g.speeds = g.speeds.map(s => clamp(s, -FLIP.fastest, FLIP.back));
  if (!['play', 'bonus'].includes(g.phase)) g.phase = 'play';
  g.balls = (Array.isArray(save.balls) ? save.balls : []).slice(0, 4).filter(b => b && typeof b === 'object').map(b => {
    const like = newBall(), n = {};
    for (const k in like) n[k] = same(b[k], like[k]);
    const fast = Math.hypot(n.vx, n.vy); if (fast > FASTEST) { n.vx *= FASTEST / fast; n.vy *= FASTEST / fast; }
    n.rail = n.rail < 0 ? -1 : Math.min(n.rail, rail.length); n.rv = clamp(n.rv, -FASTEST, FASTEST); n.ox = clamp(n.ox, -16, 16); n.oy = clamp(n.oy, -12, 12); n.auto = clamp(n.auto, 0, 2); n.fromT = clamp(n.fromT, 0, 4); n.still = clamp(n.still, 0, 4); n.slingT = clamp(n.slingT, 0, 2); n.slings = clamp(Math.round(n.slings), 0, 6); n.kicks = clamp(Math.round(n.kicks), 0, 3);
    if (n.y < 0 || n.y > 500 || (n.rail < 0 && !onTable(n.x, n.y))) return newBall();
    return n;
  });
  if (g.phase === 'bonus') g.balls = [];
  else if (!g.balls.length && !g.queue) g.balls = [newBall()];
  return g;
}

function create({ save = null, sound = () => {}, rand = Math.random, calm = false } = {}) {
  const old = mend(save), g = old || fresh();
  if (!old) g.skill = Math.floor(rand() * 3) % 3;
  else if (g.balls.some(b => !b.lane)) g.hold = 1.5;      // a moment to find the flippers before the ball moves again
  const still = () => !!(calm && typeof calm === 'object' ? calm.matches : calm);
  const held = new Set(), notes = []; let hands = [];         // left flipper, right flipper, plunger, either mouse button
  // Things that only look nice. They never touch the game or its chance, so a resumed game plays on the same.
  const fx = { t: 0, bump: [0, 0, 0], sling: [0, 0], lane: [0, 0, 0], shake: 0, shakeX: 0, pops: [], sparks: [], trail: [], flash: 0, text: '', small: '', textT: 0, big: '', bigT: 0, shown: g.score, seed: 7, plunge: 0 };
  const luck = () => (fx.seed = (fx.seed * 16807) % 2147483647) / 2147483647;
  const sparks = (x, y, n, colour) => { if (still()) return; for (let i = 0; i < n && fx.sparks.length < 90; i++) { const a = luck() * 6.283, v = 40 + luck() * 130; fx.sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0.3 + luck() * 0.3, colour }); } };
  const pop = (x, y, text, colour = '#ffe7a3') => { fx.pops.push({ x: clamp(x, 34, 266), y, text, colour, t: 0.9 }); if (fx.pops.length > 8) fx.pops.shift(); };
  const say = (text, small = '') => { fx.text = text; fx.small = small; fx.textT = 2.6; };
  const shout = text => { fx.big = text; fx.bigT = 1.7; if (!still()) fx.flash = 1; };
  const tune = (list, gap = 0.08, type = 'square', volume = 0.8) => list.forEach((f, i) => f && notes.push({ t: i * gap, f, long: gap * 1.3, type, volume }));
  const points = (n, x, y) => { const won = n * g.mult; g.score += won; if (x !== undefined && n >= 250) pop(x, y, won.toLocaleString('en-GB')); return won; };

  // ---- Rules ----
  const inPlay = () => g.balls.length + g.queue;
  function nextBall() {
    Object.assign(g, { phase: 'play', mult: 1, lanes: [false, false, false], storm: false, rampHit: false, loopHit: false, combo: 0, comboT: 0, saveT: SAVE[g.ball - 1], saved: false, begun: false, bonus: 0, shoves: 0, tilted: false, skillOn: true, pull: 0, queue: 0, belts: [true, true], balls: [newBall()] });
    g.skill = Math.floor(rand() * 3) % 3;
    say(`BALL ${g.ball}`, 'HOLD SPACE');
  }
  function ballOver() {
    g.phase = 'bonus'; g.wait = 2.2; g.storm = false;
    if (g.tilted) { say('TILT', 'NO BONUS'); return; }
    const won = g.bonus * g.mult; g.score += won;
    say('BONUS', won.toLocaleString('en-GB')); tune([523, 440, 349, 262], 0.12, 'triangle');
  }
  function afterBonus() {
    if (g.extra) { g.extra--; nextBall(); say('EXTRA BALL', 'SHOOT AGAIN'); }
    else if (g.ball >= BALLS) { g.phase = 'over'; g.balls = []; }
    else { g.ball++; nextBall(); }
  }
  function drained() {
    sound(150, 0.3, { type: 'triangle', to: 60, volume: 0.8 });
    if (g.tilted) { if (!inPlay()) ballOver(); return; }
    if (g.storm && g.stormT > 0) { g.queue++; g.queueT = Math.max(g.queueT, 0.4); say('BALL SAVED'); return; }
    if (g.storm && inPlay() <= 1) { g.storm = false; g.rampHit = g.loopHit = false; say('STORM OVER', 'LIGHT LAMP AGAIN'); }
    if (inPlay()) return;
    if (g.saveT > 0 && !g.saved) { g.saved = true; g.queue = 1; g.queueT = 0.5; say('BALL SAVED', 'PLAY ON'); tune([392, 523, 659], 0.07); return; }
    ballOver();
  }
  function startStorm(x, y) {
    g.ready = false; g.storm = true; g.storms++; g.banks = 0; g.stormT = 14; g.queue += 2; g.queueT = 0.6; g.jackpots = 0; g.rampHit = g.loopHit = false;
    points(5000, x, y); shout('STORM!'); say('STORM!', 'RAMP AND LOOP'); fx.shake = 1; tune([196, 247, 294, 392, 494, 587, 784], 0.07, 'sawtooth', 0.7);
  }
  function jackpot(x, y, which) {
    g[which] = true;
    if (g.rampHit && g.loopHit) { g.rampHit = g.loopHit = false; g.jackpots++; const won = points(50000, x, y); shout('SUPER!'); say('SUPER JACKPOT', won.toLocaleString('en-GB')); tune([523, 659, 784, 1047, 784, 1047, 1319], 0.07); }
    else { const won = points(20000 + 5000 * Math.min(6, g.jackpots), x, y); shout('JACKPOT'); say('JACKPOT', won.toLocaleString('en-GB')); tune([659, 784, 988, 1319], 0.07); }
    sparks(x, y, 30, '#ffd166');
  }
  function combo(x, y) {
    g.combo = g.comboT > 0 ? Math.min(9, g.combo + 1) : 1; g.comboT = 5;
    if (g.combo > 1) { points(1000 * g.combo, x, y - 16); say(`COMBO ${g.combo}`, 'KEEP SHOOTING'); }
  }
  function ramp(x, y) {
    g.ramps++; g.bonus += 500; combo(x, y);
    if (g.ready && !g.storm) return startStorm(x, y);
    if (g.storm && !g.rampHit) return jackpot(x, y, 'rampHit');
    points(2500, x, y); if (g.combo < 2) say('RAMP', g.ready ? '' : 'LIGHT LAMP FIRST'); tune([392, 494, 587, 784], 0.05, 'triangle');
  }
  function loop(x, y) {
    g.loops++; g.bonus += 500; combo(x, y);
    if (g.loops % LOOPS === 0 && g.loops <= LOOPS * 3) { g.extra++; shout('EXTRA BALL'); say('EXTRA BALL', 'EIGHT LOOPS'); tune([784, 988, 1175, 1568], 0.1); }
    if (g.storm && !g.loopHit) return jackpot(x, y, 'loopHit');
    points(2500, x, y); if (g.combo < 2 && g.loops % LOOPS) say('LOOP', g.loops < LOOPS * 3 ? `${LOOPS - g.loops % LOOPS} TO EXTRA` : ''); tune([330, 440, 554, 659], 0.05, 'triangle');
  }
  function overSwitch(b, zone) {
    if (g.tilted) return;
    const up = b.vy < 0;
    if (zone.startsWith('lane')) {
      const n = +zone[4]; fx.lane[n] = 1; g.bonus += 100;
      if (g.skillOn && n === g.skill) { points(5000, b.x, b.y); shout('SKILL SHOT'); say('SKILL SHOT', 'WELL PULLED'); tune([659, 880, 1109], 0.07); }
      else { points(500, b.x, b.y); sound(880, 0.08, { type: 'triangle', to: 1175, volume: 0.7 }); }
      g.skillOn = false; g.lanes[n] = true;
      if (g.lanes.every(Boolean)) {
        g.lanes = [false, false, false]; g.belts = [true, true]; points(3000);
        if (g.mult < 5) g.mult++; say(`${g.mult} TIMES`, 'ALL POINTS'); tune([523, 659, 784, 1047], 0.06); fx.lane = [1, 1, 1];
      }
    } else if (zone === 'left' || zone === 'right') {
      if (zone === 'left') g.spin = Math.max(g.spin, Math.abs(b.vy) / 28);
      if (up) { b.from = zone; b.fromT = 3; if (b.vy < -170) { b.vy = Math.min(b.vy, -560); sound(260, 0.3, { type: 'triangle', to: 780, volume: 0.6 }); } }    // the tide carries a good shot right round
      else if (b.from && b.from !== zone && b.fromT > 0) { b.from = ''; loop(b.x, b.y); }
    } else if (zone.startsWith('in')) { points(250, b.x, b.y); sound(660, 0.06, { type: 'triangle', volume: 0.6 }); }
    else if (!up) {
      const n = zone === 'outL' ? 0 : 1;
      // Each outside lane has a lifebelt that throws the ball back once
      if (g.belts[n]) { g.belts[n] = false; b.vx = 0; b.vy = -430; b.x = n ? 283 : 18; points(1000, b.x, b.y); say('LIFEBELT', 'ONE THROW EACH'); sound(200, 0.25, { type: 'sawtooth', to: 900, volume: 0.7 }); sparks(b.x, b.y, 14, '#ff7a66'); }
      else { points(500, b.x, b.y); sound(330, 0.4, { type: 'triangle', to: 110, volume: 0.7 }); }
    }
  }
  function touched(b, p, nx, ny, into) {          // `into` is how fast the ball came at it
    if (p.kind === 'bumper') {
      const out = b.vx * nx + b.vy * ny, want = g.tilted ? 60 : 300; if (out < want) { b.vx += (want - out) * nx; b.vy += (want - out) * ny; }
      if (g.tilted) return;
      fx.bump[p.n] = 1; points(100); g.skillOn = false; sound([392, 440, 523][p.n], 0.09, { to: [784, 880, 1047][p.n], volume: 0.6 }); sparks(b.x - nx * R, b.y - ny * R, 5, '#ffd166');
    } else if (p.kind === 'sling' && into > 45 && !g.tilted) {
      // Each kick in a row is weaker and a little crooked, or two slings can pass a ball between them for ever
      b.slings = b.slingT > 0 ? Math.min(6, b.slings + 1) : 0; b.slingT = 1.2;
      const push = (rand() - 0.5) * 70; b.vx -= ny * push; b.vy += nx * push;
      const want = 300 - 40 * b.slings, out = b.vx * nx + b.vy * ny; if (out < want) { b.vx += (want - out) * nx; b.vy += (want - out) * ny; }
      fx.sling[p.n] = 1; points(50); sound(220, 0.07, { to: 440, volume: 0.6 });
    } else if (p.kind === 'target' && into > 25 && !g.tilted) {
      g.down[p.n] = true; g.bonus += 100; points(750, b.x, b.y); sound(300, 0.1, { to: 150, volume: 0.9 }); sparks(b.x, b.y, 7, '#ff7a66');
      if (g.down.every(Boolean)) {
        g.raise = 1.2; points(5000, 100, 230); g.banks = Math.min(3, g.banks + 1);
        const need = Math.min(3, g.storms + 1);
        if (g.storm) say('LAMP LIT', 'KEEP GOING');
        else if (g.ready || g.banks >= need) { g.ready = true; shout('LAMP LIT'); say('LAMP LIT', 'SHOOT THE RAMP'); tune([440, 554, 659, 880], 0.09); }
        else { say('LAMP LIT', `${need - g.banks} MORE TO GO`); tune([440, 554, 659], 0.09); }
      }
    }
  }

  // ---- One tick ----
  function bounce(b, nx, ny, give, wx, wy) {      // off something whose surface is moving at wx, wy
    const rx = b.vx - wx, ry = b.vy - wy, into = -(rx * nx + ry * ny);
    if (into <= 0) return 0;
    const back = into < 22 ? 0 : give, tx = -ny, ty = nx, slide = rx * tx + ry * ty, rub = clamp(slide * 0.02, -0.04 * into, 0.04 * into);
    b.vx += (1 + back) * into * nx - rub * tx; b.vy += (1 + back) * into * ny - rub * ty;
    return into;
  }
  function flippers() {
    for (let i = 0; i < 2; i++) {
      const on = !g.tilted && g.phase === 'play' && hands[i];
      g.speeds[i] = on ? Math.max(-FLIP.fastest, g.speeds[i] - FLIP.push * TICK) : Math.min(FLIP.back, g.speeds[i] + FLIP.push / 2 * TICK);
      const to = g.angles[i] + g.speeds[i] * TICK;
      g.angles[i] = clamp(to, FLIP.up, FLIP.rest);
      if (to !== g.angles[i]) g.speeds[i] = 0;
    }
  }
  function hitFlipper(b, i) {
    const f = PIVOTS[i], a = g.angles[i], ux = Math.cos(a) * f.way, uy = Math.sin(a), px = b.x - f.x, py = b.y - f.y;
    if (px * px + py * py > 4200) return false;
    const t = clamp((px * ux + py * uy) / FLIP.length, 0, 1), cx = ux * t * FLIP.length, cy = uy * t * FLIP.length, reach = FLIP.base + (FLIP.tip - FLIP.base) * t + R;
    const dx = px - cx, dy = py - cy, d = Math.hypot(dx, dy);
    if (d >= reach) return false;
    const nx = d > 1e-6 ? dx / d : 0, ny = d > 1e-6 ? dy / d : -1, w = g.speeds[i] * f.way, qx = cx + nx * (reach - R), qy = cy + ny * (reach - R);
    b.x += nx * (reach - d); b.y += ny * (reach - d);
    bounce(b, nx, ny, g.speeds[i] < -2 ? 0.5 : 0.42, -w * qy, w * qx);
    return true;
  }
  function moveOnRail(b) {
    const at = onRail(b.rail);
    b.rv += (at.dy * GRAVITY * 1.25 - b.rv * 0.12) * TICK;
    if (b.top) b.rv = clamp(b.rv, 110, 400);
    b.rail += b.rv * TICK;
    if (b.rail <= 0) { b.rail = -1; b.vx = 0.486 * b.rv; b.vy = -0.874 * b.rv; b.x = 204 - 0.486 * (R + 3); b.y = 236 + 0.874 * (R + 3); return; }
    if (!b.top && b.rail > rail.top) { b.top = true; if (!g.tilted) ramp(at.x, at.y); }
    if (b.rail >= rail.length) { const end = onRail(rail.length), v = Math.min(170, b.rv); Object.assign(b, { rail: -1, x: end.x, y: end.y, vx: 0, vy: v, zone: '', from: '' }); return; }
    const to = onRail(b.rail); b.ox *= 0.99; b.oy *= 0.99; b.x = to.x + b.ox; b.y = to.y + b.oy;
  }
  function moveBall(b) {
    b.vy += GRAVITY * TICK; b.vx *= 1 - 0.06 * TICK; b.vy *= 1 - 0.06 * TICK;
    const fast = Math.hypot(b.vx, b.vy); if (fast > FASTEST) { b.vx *= FASTEST / fast; b.vy *= FASTEST / fast; }
    b.x += b.vx * TICK; b.y += b.vy * TICK;
    const flipped = b.y > 360 && b.y < 460 && !b.lane ? [hitFlipper(b, 0), hitFlipper(b, 1)] : NONE;
    for (const p of squares[(b.x >> 4) + (b.y >> 4) * ACROSS] || NONE) {
      if (p.kind === 'gate' && b.lane) continue;
      if (p.kind === 'target' && g.down[p.n]) continue;
      const lx = p.bx - p.ax, ly = p.by - p.ay, l = lx * lx + ly * ly, t = l ? clamp(((b.x - p.ax) * lx + (b.y - p.ay) * ly) / l, 0, 1) : 0;
      const dx = b.x - p.ax - lx * t, dy = b.y - p.ay - ly * t, reach = p.r + R, dd = dx * dx + dy * dy;
      if (dd >= reach * reach) continue;
      const d = Math.sqrt(dd) || 1e-6, nx = dx / d, ny = dy / d;
      if (p.kind === 'ramp' && b.vx * 0.486 - b.vy * 0.874 > 70 && t > 0 && t < 1) {
        Object.assign(b, { rail: 0.01, rv: Math.hypot(b.vx, b.vy), top: false, ox: b.x - 204, oy: b.y - 236, from: '', zone: '' });
        sound(300, 0.25, { type: 'triangle', to: 700, volume: 0.6 }); return;
      }
      b.x += nx * (reach - d); b.y += ny * (reach - d);
      const into = bounce(b, nx, ny, p.bounce, 0, 0);
      if (p.kind) touched(b, p, nx, ny, into);
      else if (into > 160) sound(140, 0.03, { type: 'triangle', volume: Math.min(0.5, into / 1200) });
    }
    if (b.lane && b.y < 125 && (b.x - GATE[0][0]) * 68 - (b.y - GATE[0][1]) * 15 < -9 * 69.6) { b.lane = false; g.begun = true; }
    if (b.fromT > 0) b.fromT = less(b.fromT);
    if (b.slingT > 0) b.slingT = less(b.slingT);
    const zone = b.lane ? '' : zoneAt(b.x, b.y);
    if (zone !== b.zone) { b.zone = zone; if (zone) overSwitch(b, zone); }
    // A ball that has not got anywhere for a while gets a kick, and after three kicks goes back to the start
    if (Math.abs(b.x - b.sx) + Math.abs(b.y - b.sy) > 9) { b.sx = b.x; b.sy = b.y; b.still = 0; if (b.y > 300) b.kicks = 0; }
    else if (!b.lane && !(flipped[0] || flipped[1])) b.still += TICK;
    if (b.still > 2.5) {
      b.still = 0; sound(180, 0.2, { to: 360, volume: 0.6 });
      if (++b.kicks > 3) Object.assign(b, newBall({ auto: 0.6 })); else { b.vx = (rand() - 0.5) * 300; b.vy = -160 - rand() * 160; }
    }
  }
  function launch(b, pull) { b.vy = -(525 + 165 * pull); b.auto = 0; fx.plunge = 1; sound(160, 0.18, { type: 'sawtooth', to: 500, volume: 0.7 }); }
  const waiting = () => g.balls.find(b => b.lane && b.y > START.y - 6 && Math.abs(b.vy) < 40);

  function tick() {
    flippers();
    if (g.phase === 'bonus') { if (!(g.wait = less(g.wait))) afterBonus(); return; }
    if (g.phase !== 'play') return;
    if (g.raise > 0 && (g.raise -= TICK) <= 0) {
      if (g.balls.some(b => b.rail < 0 && b.x < 100 && b.y > 175 && b.y < 262)) g.raise = 0.2; else { g.raise = 0; g.down = [false, false, false, false]; sound(200, 0.12, { to: 400, volume: 0.5 }); }
    }
    if (g.queueT > 0) g.queueT = less(g.queueT);
    else if (g.queue && !g.balls.some(b => b.lane)) { g.queue--; g.queueT = 0.7; g.balls.push(newBall({ auto: 0.35 })); }
    if (g.comboT > 0) g.comboT = less(g.comboT);
    if (g.stormT > 0) g.stormT = less(g.stormT);
    if (g.begun && g.saveT > 0) g.saveT = less(g.saveT);
    if (g.shoves > 0) g.shoves = Math.max(0, g.shoves - TICK * 0.4);
    if (g.spin > 0) { g.turn += g.spin * TICK; g.spin = Math.max(0, g.spin - (4 + g.spin * 0.9) * TICK); if (g.turn >= 1) { g.turn -= 1; if (!g.tilted) { points(100); sound(1200, 0.02, { volume: 0.4 }); } } }
    // The plunger
    const ready = waiting();
    if (ready && g.begun && !(ready.auto > 0)) ready.auto = 0.5;      // only the first ball of a turn is yours to launch
    if (ready && ready.auto > 0) { if ((ready.auto = less(ready.auto)) === 0) launch(ready, 0.55 + rand() * 0.45); }
    else if (ready && !g.tilted && (hands[2] || (g.balls.length === 1 && hands[3]))) g.pull = Math.min(1, g.pull + TICK / 1.1);
    else if (g.pull > 0) { if (ready) launch(ready, g.pull); g.pull = 0; }

    for (let i = 0; i < g.balls.length; i++) for (let j = i + 1; j < g.balls.length; j++) {
      const a = g.balls[i], b = g.balls[j]; if (a.rail >= 0 || b.rail >= 0 || a.lane !== b.lane) continue;
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy); if (d >= 2 * R) continue;
      const nx = d ? dx / d : 1, ny = d ? dy / d : 0, gap = Math.min(0.5, (2 * R - d) / 2), into = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      a.x -= nx * gap; a.y -= ny * gap; b.x += nx * gap; b.y += ny * gap;
      if (into > 0) { const k = into * 0.95; a.vx -= k * nx; a.vy -= k * ny; b.vx += k * nx; b.vy += k * ny; if (into > 60) sound(1500, 0.03, { type: 'triangle', volume: 0.5 }); }
    }
    for (const b of g.balls) { if (b.rail >= 0) moveOnRail(b); else moveBall(b); }
    const lost = g.balls.filter(b => b.y > 492);
    if (lost.length) { g.balls = g.balls.filter(b => b.y <= 492); for (const _ of lost) if (g.phase === 'play') drained(); }
  }

  function step(dt) {
    dt = clamp(dt || 0, 0, 0.1);
    fx.t += dt;
    for (const n of notes) if ((n.t -= dt) <= 0) sound(n.f, n.long, { type: n.type, volume: n.volume });
    for (let i = notes.length; i--;) if (notes[i].t <= 0) notes.splice(i, 1);
    const fade = (list, by) => list.forEach((v, i) => { list[i] = Math.max(0, v - dt * by); });
    fade(fx.bump, 5); fade(fx.sling, 6); fade(fx.lane, 1.2);
    for (const [k, by] of [['shake', 3], ['flash', 2.2], ['textT', 1], ['bigT', 1], ['plunge', 6]]) fx[k] = Math.max(0, fx[k] - dt * by);
    for (const p of fx.pops) { p.t -= dt; p.y -= 26 * dt; } fx.pops = fx.pops.filter(p => p.t > 0);
    for (const s of fx.sparks) { s.t -= dt; s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 240 * dt; } fx.sparks = fx.sparks.filter(s => s.t > 0);
    fx.shown = g.score - fx.shown < 20 ? g.score : Math.min(g.score, fx.shown + Math.max(10, (g.score - fx.shown) * Math.min(1, dt * 9)));
    if (g.hold > 0) { g.hold = Math.max(0, g.hold - dt); return; }
    hands = [LEFT_KEYS, RIGHT_KEYS, PULL, ['mouse0', 'mouse2']].map(keys => keys.some(k => held.has(k)));
    g.spare += dt;
    while (g.spare >= TICK) { g.spare -= TICK; tick(); }
    fx.trail.push(g.balls.map(b => [b.x, b.y])); if (fx.trail.length > 7) fx.trail.shift();
  }

  // ---- Controls ----
  function shove() {
    if (g.phase !== 'play' || g.tilted || g.hold > 0 || !g.balls.some(b => !b.lane)) return;
    for (const b of g.balls) if (!b.lane && b.rail < 0) { b.vy -= 95; b.vx += (b.x < 150 ? 1 : -1) * 55 + (rand() - 0.5) * 30; }
    fx.shake = 1; fx.shakeX = -fx.shakeX || 1; g.shoves += 1; sound(90, 0.12, { type: 'triangle', to: 50, volume: 1 });
    if (g.shoves > 3) { g.tilted = true; g.queue = 0; g.storm = false; shout('TILT'); say('TILT', 'TOO MUCH PUSHING'); sound(300, 0.8, { type: 'sawtooth', to: 60, volume: 0.9 }); }
    else if (g.shoves > 2) say('CAREFUL', 'ONE MORE TILTS');
  }
  function press(code) {
    const side = LEFT_KEYS.includes(code) ? -1 : RIGHT_KEYS.includes(code) ? 1 : 0;
    if (side && !held.has(code) && !g.tilted && g.phase === 'play') {
      sound(110, 0.05, { type: 'square', to: 70, volume: 0.5 });
      const l = g.lanes; g.lanes = side < 0 ? [l[1], l[2], l[0]] : [l[2], l[0], l[1]];    // a flipper also moves the lit SEA letters along
    }
    held.add(code);
  }

  const game = {
    step,
    key(code, down) { if (!down) held.delete(code); else if (code === 'ArrowUp' || code === 'KeyW') shove(); else press(code); },
    pointer(type, x, y, button = 0) { if (type === 'down') press(button === 2 ? 'mouse2' : 'mouse0'); else if (type === 'up') held.delete(button === 2 ? 'mouse2' : 'mouse0'); },
    release() { held.clear(); g.pull = 0; },
    save: () => g.phase === 'over' ? null : JSON.parse(JSON.stringify({ ...g, hold: 0 })),
    get over() { return g.phase === 'over'; }, get won() { return false; }, get score() { return g.score; },
    get table() { return g; },            // for the tests and their bot
    draw: c => draw(c, g, fx, still()),
  };
  if (!old) say('BALL 1', 'HOLD SPACE');
  return game;
}
// ---- The picture ----
const FONT = '"Courier New", monospace', TAU = Math.PI * 2;
const INK = '#07141f', FOAM = '#d9efe6', CORAL = '#f2594b', LAMP = '#ffd166', TEAL = '#2bb3a3', STEEL = '#8fa9b3';
const write = (c, text, x, y, size, colour, align = 'left') => { c.font = `bold ${size}px ${FONT}`; c.textAlign = align; c.fillStyle = colour; c.fillText(text, x, y); };
const path = (c, points, closed) => { c.beginPath(); points.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); if (closed) c.closePath(); };
const disc = (c, x, y, r, colour) => { c.fillStyle = colour; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); };
const glow = (c, x, y, r, rgb, a) => { if (a <= 0.01) return; const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(1, `rgba(${rgb},0)`); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); };
const blend = (c, x0, y0, x1, y1, a, b) => { const g = c.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, a); g.addColorStop(1, b); return g; };
/** An arrow set in the floor, pointing along a shot. */
function arrow(c, x, y, a, on, colour) {
  c.save(); c.translate(x, y); c.rotate(a); path(c, [[0, -11], [8, 3], [3, 3], [3, 11], [-3, 11], [-3, 3], [-8, 3]], true);
  c.fillStyle = on ? colour : 'rgba(217,239,230,0.13)'; c.fill(); c.strokeStyle = on ? '#fff6dc' : 'rgba(217,239,230,0.25)'; c.lineWidth = 1; c.stroke(); c.restore();
}
function letter(c, text, x, y, on, colour, r = 9) {
  disc(c, x, y, r, on ? colour : '#12303d'); c.strokeStyle = on ? '#fff6dc' : '#3b6270'; c.lineWidth = 1.5; c.stroke();
  write(c, text, x, y + r * 0.52, Math.round(r * 1.6), on ? INK : '#86a5ad', 'center');
}

function lighthouse(c, t, lit, storm) {
  const x = 150;
  c.fillStyle = '#0a1f2b'; path(c, [[88, 372], [104, 352], [122, 346], [138, 338], [164, 338], [180, 348], [198, 354], [212, 372], [186, 380], [114, 380]], true); c.fill();
  c.fillStyle = '#14384a'; path(c, [[104, 352], [122, 346], [138, 338], [150, 338], [132, 356], [112, 366]], true); c.fill();
  const at = y => 9 + (y - 282) * 0.115;                 // half the tower's width at a height
  for (let i = 0; i < 5; i++) { const a = 282 + i * 12, b = a + 12; c.fillStyle = i % 2 ? '#9fb7b6' : '#a8483f'; path(c, [[x - at(a), a], [x + at(a), a], [x + at(b), b], [x - at(b), b]], true); c.fill(); }
  c.fillStyle = 'rgba(5,16,26,0.35)'; path(c, [[x + 1, 282], [x + at(282), 282], [x + at(342), 342], [x + 3, 342]], true); c.fill();
  c.fillStyle = '#0a1f2b'; c.fillRect(x - 3, 330, 6, 12); c.fillRect(x - 2, 300, 4, 6);
  c.fillStyle = '#23465a'; c.fillRect(x - 13, 278, 26, 4);
  c.fillStyle = lit ? '#ffe9ad' : '#c9a95a'; c.fillRect(x - 7, 264, 14, 14);
  c.strokeStyle = '#23465a'; c.lineWidth = 1.5; c.strokeRect(x - 7, 264, 14, 14); c.beginPath(); c.moveTo(x, 264); c.lineTo(x, 278); c.stroke();
  c.fillStyle = '#a8483f'; path(c, [[x - 10, 264], [x, 253], [x + 10, 264]], true); c.fill();
  glow(c, x, 271, storm ? 60 : 40, '255,220,130', lit ? 0.75 : 0.4);
}

function beam(c, t, power, still) {
  const x = 150, y = 271, a = still ? -0.7 : t * (power > 0.3 ? 1.9 : 0.7);
  c.save(); c.globalCompositeOperation = 'lighter';
  for (const turn of [a, a + Math.PI]) {
    const g = c.createRadialGradient(x, y, 6, x, y, 260); g.addColorStop(0, `rgba(255,226,150,${power})`); g.addColorStop(1, 'rgba(255,226,150,0)');
    c.fillStyle = g; c.beginPath(); c.moveTo(x, y); c.arc(x, y, 270, turn - 0.17, turn + 0.17); c.closePath(); c.fill();
  }
  c.restore();
}

function floor(c, g, t, still) {
  c.fillStyle = blend(c, 0, 0, 0, 480, g.storm ? '#2b2f57' : '#1b5366', '#0a2434'); c.fillRect(0, 0, 320, 480);
  // the sea, in rows of scallops
  c.lineWidth = 1.5;
  for (let row = 0; row < 13; row++) {
    const y = 96 + row * 31, slide = still ? 0 : Math.sin(t * 0.7 + row) * 5;
    c.strokeStyle = `rgba(140,205,205,${0.07 + row * 0.006})`; c.beginPath();
    for (let x = -24 + (row % 2) * 13 + slide; x < 320; x += 26) { c.moveTo(x, y); c.quadraticCurveTo(x + 13, y + 9, x + 26, y); }
    c.stroke();
  }
}

function solid(c, points, top, foot, edge) {
  const ys = points.map(p => p[1]), a = Math.min(...ys), b = Math.max(...ys);
  c.lineJoin = 'round'; c.save(); c.translate(3, 5); path(c, points, true); c.fillStyle = 'rgba(2,10,16,0.45)'; c.fill(); c.restore();
  path(c, points, true); c.fillStyle = blend(c, 0, a, 0, b, top, foot); c.fill(); c.strokeStyle = edge; c.lineWidth = 4; c.stroke();
}

function rubber(c, a, b, out, colour) {             // a stretched band, bowed when it has just kicked
  const mx = (a[0] + b[0]) / 2 + out[0], my = (a[1] + b[1]) / 2 + out[1];
  c.strokeStyle = colour; c.lineWidth = 5; c.lineCap = 'round'; c.beginPath(); c.moveTo(...a); c.quadraticCurveTo(mx, my, ...b); c.stroke();
}

function ball(c, x, y, high) {
  if (high) disc(c, x + 6, y + 9, R, 'rgba(0,8,14,0.35)'); else disc(c, x + 2, y + 3, R, 'rgba(0,8,14,0.5)');
  const g = c.createRadialGradient(x - 2, y - 2.5, 0.5, x, y, R + 0.5); g.addColorStop(0, '#ffffff'); g.addColorStop(0.45, '#dfe9ee'); g.addColorStop(1, '#75909f');
  disc(c, x, y, R + 0.3, g); c.strokeStyle = '#06131c'; c.lineWidth = 1; c.stroke();
}

function wires(c) {
  for (const [w, colour] of [[15, 'rgba(3,14,22,0.28)'], [13, 'rgba(150,215,220,0.13)']]) { c.strokeStyle = colour; c.lineWidth = w; c.lineCap = 'butt'; path(c, rail.points); c.stroke(); }
  for (const side of [-7, 7]) {
    const pts = rail.points.map(([x, y], i) => { const a = rail.points[Math.max(0, i - 1)], b = rail.points[Math.min(rail.points.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [x - (b[1] - a[1]) / l * side, y + (b[0] - a[0]) / l * side]; });
    c.strokeStyle = '#4d6d78'; c.lineWidth = 3; path(c, pts); c.stroke(); c.strokeStyle = '#d4e6e6'; c.lineWidth = 1.2; path(c, pts); c.stroke();
  }
}

function table(c, g, fx, still) {
  const t = fx.t, blink = still ? true : Math.sin(t * 9) > -0.2, slow = still ? true : Math.sin(t * 5) > 0, lit = g.ready || g.storm;
  floor(c, g, t, still);
  lighthouse(c, t, lit, g.storm);
  beam(c, t, g.tilted ? 0 : g.storm ? 0.5 : g.ready ? 0.42 : 0.2, still);
  if (g.storm && !still) for (let i = 0; i < 22; i++) { const x = (i * 71 + t * -90) % 330, y = (i * 113 + t * 420) % 480; c.strokeStyle = 'rgba(190,215,240,0.22)'; c.lineWidth = 1; c.beginPath(); c.moveTo((x + 330) % 330, y); c.lineTo((x + 330) % 330 - 3, y + 13); c.stroke(); }

  // lights in the floor
  const loopOn = g.storm && !g.loopHit, rampOn = g.ready || (g.storm && !g.rampHit), quiet = !g.storm && !g.ready;
  arrow(c, 27, 268, -0.42, loopOn ? blink : quiet && g.comboT > 0 && slow, LAMP);
  arrow(c, 273, 268, 0.42, loopOn ? blink : quiet && g.comboT > 0 && slow, LAMP);
  arrow(c, 194, 258, 0.4, rampOn ? blink : quiet && g.comboT > 0 && slow, g.ready ? CORAL : LAMP);
  if (rampOn && blink) glow(c, 194, 256, 28, g.ready ? '242,89,75' : '255,209,102', 0.5);
  LANES.forEach((x, i) => {
    const skill = g.skillOn && !g.begun && i === g.skill;
    letter(c, 'SEA'[i], x, 47, g.lanes[i] || skill, skill ? CORAL : LAMP, 8);
    if (fx.lane[i] > 0 || skill) glow(c, x, 84, 24, '255,220,130', Math.max(fx.lane[i] * 0.8, skill ? (blink ? 0.6 : 0.2) : 0));
  });
  TARGETS.forEach(([a, b], i) => letter(c, 'LAMP'[i], (a[0] + b[0]) / 2 + 13, (a[1] + b[1]) / 2 + 10, g.down[i], CORAL, 7.5));
  for (const [n, x] of [[0, 18], [1, 283]]) {         // lifebelts
    const y = 366, on = g.belts[n]; c.lineWidth = 4; c.strokeStyle = on ? '#fff3e0' : 'rgba(217,239,230,0.18)'; c.beginPath(); c.arc(x, y, 6, 0, TAU); c.stroke();
    if (on) { c.strokeStyle = CORAL; for (let k = 0; k < 4; k++) { c.beginPath(); c.arc(x, y, 6, k * TAU / 4, k * TAU / 4 + 0.75); c.stroke(); } }
  }

  // the spinner in the left loop
  const wide = Math.abs(Math.cos(g.turn * Math.PI)); c.strokeStyle = STEEL; c.lineWidth = 1.5; c.beginPath(); c.moveTo(9, 186); c.lineTo(31, 186); c.stroke();
  c.fillStyle = g.spin > 0 ? LAMP : '#c7624f'; c.fillRect(11, 186 - 6 * wide, 18, Math.max(1.5, 12 * wide));

  // solid things
  solid(c, LEFT, '#2f6b74', '#153a49', '#79a8a8'); solid(c, RIGHT, '#2f6b74', '#153a49', '#79a8a8');
  for (const s of [[[295, 258], [276.5, 304], [295, 330]]]) solid(c, s, '#2f6b74', '#153a49', '#79a8a8');
  c.fillStyle = '#04111b'; path(c, [MOUTH[0], [205, 212], [226, 221], MOUTH[1]], true); c.fill();
  if (rampOn && blink) { c.strokeStyle = g.ready ? CORAL : LAMP; c.lineWidth = 3; path(c, MOUTH); c.stroke(); }
  c.lineCap = 'round'; c.lineJoin = 'round';
  c.strokeStyle = STEEL; c.lineWidth = 5; for (const p of [GUIDE, mirror(GUIDE)]) { path(c, p); c.stroke(); }
  c.lineWidth = 4; for (const [x, y] of DIVIDERS) { c.strokeStyle = FOAM; path(c, [[x, y], [x, 90]]); c.stroke(); }
  c.strokeStyle = STEEL; c.lineWidth = 3; path(c, [[295, 118], [295, 486]]); c.stroke();
  c.strokeStyle = CORAL; c.lineWidth = 2; path(c, GATE); c.stroke();
  [SLING, mirror(SLING)].forEach((s, n) => {
    const k = fx.sling[n]; solid(c, s, '#c5493d', '#7d2a2b', '#ffd9c9'); if (k > 0) glow(c, (s[0][0] + s[1][0]) / 2, 346, 46, '255,150,120', k * 0.8);
    rubber(c, s[0], s[1], [(n ? -1 : 1) * 22 * k, -13 * k], k > 0 ? '#ffffff' : '#ffe3d3');
  });
  TARGETS.forEach(([a, b], i) => { c.lineWidth = g.down[i] ? 2 : 6; c.strokeStyle = g.down[i] ? '#0b2230' : '#fff0d8'; path(c, [a, b]); c.stroke(); if (!g.down[i]) { c.strokeStyle = CORAL; c.lineWidth = 2; path(c, [a, b]); c.stroke(); } });

  // bumpers are harbour buoys
  BUMPERS.forEach(([x, y], i) => {
    const k = fx.bump[i], r = BUMPER + k * 2.5;
    disc(c, x + 3, y + 6, r, 'rgba(2,10,16,0.45)'); if (k > 0) glow(c, x, y, 48, '255,214,120', k * 0.85);
    disc(c, x, y, r, '#eef6ee'); disc(c, x, y, r - 3.5, CORAL); disc(c, x, y, r - 8, k > 0.25 ? '#fffbe6' : LAMP);
    c.strokeStyle = '#7d2a2b'; c.lineWidth = 1; c.beginPath(); c.arc(x, y, r - 3.5, 0, TAU); c.stroke();
  });

  // flippers
  PIVOTS.forEach((p, i) => {
    const a = i ? Math.PI - g.angles[1] : g.angles[0], l = FLIP.length;
    for (const [dx, dy, grow, fill] of [[2, 5, 0, 'rgba(2,10,16,0.5)'], [0, 0, 0, g.tilted ? '#6d7f86' : '#fff3da'], [0, 0, -3, g.tilted ? '#55656b' : LAMP]]) {
      c.save(); c.translate(p.x + dx, p.y + dy); c.rotate(a); c.beginPath(); c.arc(0, 0, FLIP.base + grow, Math.PI / 2 - 0.06, Math.PI * 1.5 + 0.06); c.arc(l, 0, FLIP.tip + Math.max(-2.2, grow), -Math.PI / 2 + 0.06, Math.PI / 2 - 0.06); c.closePath(); c.fillStyle = fill; c.fill(); c.restore();
    }
    disc(c, p.x, p.y, 2.5, '#8c3a34');
  });

  // plunger
  const down = 4 + g.pull * 20 - fx.plunge * 4;
  c.strokeStyle = '#9db4bb'; c.lineWidth = 2; c.beginPath(); for (let k = 0; k <= 6; k++) { const y = 446 + down + k * (34 - down) / 6; c.lineTo(k % 2 ? 311 : 299, y); } c.stroke();
  c.fillStyle = CORAL; c.fillRect(298, 443 + down, 15, 5);

  // big news, written low on the floor so it never hides a ball or a target
  if (fx.bigT > 0) { const size = Math.min(44, Math.floor(180 / fx.big.length / 0.6)); c.globalAlpha = Math.min(1, fx.bigT * 3); c.lineWidth = 9; c.lineJoin = 'round'; c.strokeStyle = INK; c.font = `bold ${size}px ${FONT}`; c.textAlign = 'center'; c.strokeText(fx.big, 150, 312); write(c, fx.big, 150, 312, size, '#fff3cf', 'center'); c.globalAlpha = 1; }

  // the balls: those on the floor, then the wire ramp, then any riding it
  if (!still) fx.trail.forEach((list, i) => list.forEach(([x, y]) => disc(c, x, y, R * (0.35 + i * 0.07), `rgba(217,239,230,${0.025 * (i + 1)})`)));
  for (const b of g.balls) if (b.rail < 0 && b.y < 490) ball(c, b.x, b.y);
  wires(c);
  for (const b of g.balls) if (b.rail >= 0) ball(c, b.x, b.y, true);

  // the outside wall
  c.save(); c.beginPath(); c.rect(-4, -4, 328, 488); arch.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); c.fillStyle = '#0c1d29'; c.fill('evenodd'); c.restore();
  solid(c, arch.slice(1, 4), '#2f6b74', '#153a49', '#79a8a8');
  c.strokeStyle = '#d8a657'; c.lineWidth = 3; path(c, arch); c.stroke();
  for (let i = 0; i < 15; i++) {                      // lamps round the arch, chasing when something is on
    const a = Math.PI * (1.04 + i * 0.92 / 14), on = g.tilted ? false : still ? i % 2 === 0 : lit || fx.bigT > 0 ? (i + Math.floor(t * 12)) % 3 === 0 : (i + Math.floor(t * 2.5)) % 5 === 0;
    const x = 161 + 157.5 * Math.cos(a), y = 120 + 116 * Math.sin(a); disc(c, x, y, 2, on ? '#fff0c0' : '#5d4a2c'); if (on) glow(c, x, y, 10, '255,214,120', 0.6);
  }

  for (const s of fx.sparks) { c.globalAlpha = Math.min(1, s.t * 4); c.fillStyle = s.colour; c.fillRect(s.x - 1.5, s.y - 1.5, 3, 3); } c.globalAlpha = 1;
  for (const p of fx.pops) { c.globalAlpha = Math.min(1, p.t * 2.5); c.lineWidth = 4; c.strokeStyle = INK; c.font = `bold 14px ${FONT}`; c.textAlign = 'center'; c.strokeText(p.text, p.x, p.y); write(c, p.text, p.x, p.y, 14, p.colour, 'center'); } c.globalAlpha = 1;
  if (fx.flash > 0 && !still) { c.fillStyle = `rgba(255,240,205,${fx.flash * 0.22})`; c.fillRect(0, 0, 320, 480); }
  if (g.saveT > 0 && !g.saved && !g.storm || g.storm && g.stormT > 0) { if (g.saveT > 2.5 || g.stormT > 2.5 || blink) write(c, 'SAVE ON', 150, 462, 14, LAMP, 'center'); }
}

const box = (c, x, y, w, h, fill, edge) => { c.fillStyle = fill; c.fillRect(x, y, w, h); c.strokeStyle = edge; c.lineWidth = 1.5; c.strokeRect(x + 0.75, y + 0.75, w - 1.5, h - 1.5); };
function leftSide(c, g, fx) {
  write(c, 'STORM', 78, 34, 26, LAMP, 'center'); write(c, 'LIGHT', 78, 58, 26, FOAM, 'center');
  box(c, 6, 72, 146, 58, '#1c0f08', '#d8a657');
  const waiting = g.phase === 'play' && g.balls.length === 1 && g.balls[0].lane && !g.balls[0].auto && !g.queue;
  let a = fx.text, b = fx.small;
  if (g.hold > 0) { a = 'READY'; b = `GO IN ${Math.ceil(g.hold)}`; }
  else if (fx.textT <= 0) {
    if (g.tilted) { a = 'TILT'; b = 'FLIPPERS OFF'; }
    else if (waiting) { a = `BALL ${g.ball}`; b = g.pull ? 'LET GO' : 'HOLD SPACE'; }
    else if (g.storm) { a = 'STORM!'; b = g.rampHit ? 'SHOOT A LOOP' : g.loopHit ? 'SHOOT THE RAMP' : 'RAMP AND LOOP'; }
    else if (g.ready) { a = 'LAMP LIT'; b = 'SHOOT THE RAMP'; }
    else { a = 'LIGHT LAMP'; b = 'HIT 4 TARGETS'; }
  }
  write(c, a, 79, 97, a.length > 11 ? 16 : 20, '#ffb347', 'center'); write(c, b, 79, 119, b.length > 13 ? 14 : 16, '#ff8a3c', 'center');
  write(c, 'SCORE', 8, 160, 14, '#86a5ad');
  const score = Math.floor(fx.shown).toLocaleString('en-GB'); write(c, score, 152, 188, score.length > 9 ? Math.floor(146 / score.length / 0.6) : 26, '#fff6dc', 'right');
  write(c, 'BALL', 8, 226, 14, '#86a5ad');
  for (let i = 0; i < BALLS; i++) { const x = 78 + i * 24; if (i >= g.ball - 1) ball(c, x, 221); else { c.strokeStyle = '#2a4a57'; c.lineWidth = 1.5; c.beginPath(); c.arc(x, 221, R, 0, TAU); c.stroke(); } }
  if (g.extra) write(c, `+${g.extra} EXTRA`, 8, 248, 14, CORAL);
  write(c, 'POINTS', 8, 284, 14, '#86a5ad'); write(c, `x${g.mult}`, 152, 290, 32, g.mult > 1 ? LAMP : FOAM, 'right');
  for (let i = 0; i < 5; i++) { c.fillStyle = i < g.mult ? LAMP : '#1b3745'; c.fillRect(8 + i * 29, 300, 26, 6); }
  write(c, 'BONUS', 8, 336, 14, '#86a5ad'); write(c, (g.bonus * g.mult).toLocaleString('en-GB'), 152, 336, 16, FOAM, 'right');
  write(c, 'NUDGE', 8, 366, 14, g.tilted ? CORAL : '#86a5ad');
  for (let i = 0; i < 3; i++) { c.fillStyle = g.tilted || g.shoves > i + 0.02 ? (i > 1 || g.tilted ? CORAL : LAMP) : '#1b3745'; c.fillRect(74 + i * 27, 355, 23, 11); }
  if (waiting) {
    write(c, 'PULL', 8, 404, 14, '#86a5ad'); box(c, 8, 412, 144, 18, '#0a1a25', '#3b6270');
    const [from, to] = PULLS[g.skill]; c.fillStyle = 'rgba(242,89,75,0.6)'; c.fillRect(10 + 140 * from, 414, 140 * (to - from), 14);
    c.fillStyle = LAMP; c.fillRect(10, 417, 140 * g.pull, 8); write(c, 'RED FOR SKILL', 8, 450, 14, CORAL);
  } else {
    write(c, 'BEST SHOT', 8, 404, 14, '#86a5ad'); write(c, g.storm ? 'JACKPOTS' : g.ready ? 'THE RAMP' : 'THE LAMP', 8, 426, 18, FOAM);
    if (g.comboT > 0) { write(c, `COMBO ${g.combo}`, 8, 450, 14, LAMP); c.fillStyle = LAMP; c.fillRect(8, 456, 144 * g.comboT / 5, 4); }
  }
}
function rightSide(c, g, fx, still) {
  const x = 488, blink = still || Math.sin(fx.t * 9) > -0.2, need = Math.min(3, g.storms + 1);
  const head = (n, text, y, on) => { disc(c, x + 9, y - 5, 9, on ? LAMP : '#23465a'); write(c, `${n}`, x + 9, y, 14, on ? INK : FOAM, 'center'); write(c, text, x + 24, y, 16, on ? LAMP : FOAM); };
  write(c, 'GOALS', x + 72, 32, 20, FOAM, 'center');
  head(1, 'LAMP', 66, !g.ready && !g.storm); for (let i = 0; i < 4; i++) letter(c, 'LAMP'[i], x + 19 + i * 34, 92, g.down[i] || g.ready, CORAL, 13);
  if (need > 1 && !g.storm) write(c, `${g.ready ? need : g.banks} OF ${need} TIMES`, x + 4, 124, 14, '#86a5ad'); else write(c, 'DROP TARGETS', x + 4, 124, 14, '#86a5ad');
  head(2, 'STORM', 160, g.ready); write(c, g.storm ? 'BLOWING NOW' : g.ready ? 'RAMP IS LIT' : 'THEN THE RAMP', x + 4, 182, 14, g.ready && blink ? CORAL : '#86a5ad');
  head(3, 'JACKPOT', 218, g.storm);
  for (const [i, name, hit] of [[0, 'RAMP', g.rampHit], [1, 'LOOP', g.loopHit]]) { const on = g.storm && (hit || blink); box(c, x + 4 + i * 71, 228, 66, 24, g.storm && hit ? '#2c7d57' : on ? CORAL : '#102a37', '#3b6270'); write(c, name, x + 37 + i * 71, 245, 16, on ? '#fff6dc' : '#86a5ad', 'center'); }
  write(c, g.storm ? 'BOTH FOR SUPER' : '3 BALLS AT ONCE', x + 4, 272, 14, '#86a5ad');
  write(c, 'SEA LANES', x + 4, 312, 16, FOAM); for (let i = 0; i < 3; i++) letter(c, 'SEA'[i], x + 19 + i * 34, 336, g.lanes[i], TEAL, 12);
  write(c, g.mult < 5 ? `MAKE IT x${g.mult + 1}` : 'x5 IS THE TOP', x + 4, 366, 14, '#86a5ad');
  write(c, 'LOOPS', x + 4, 404, 16, FOAM);
  const n = g.loops >= LOOPS * 3 ? LOOPS : g.loops % LOOPS; for (let i = 0; i < LOOPS; i++) disc(c, x + 12 + i * 17, 420, 6, i < n ? TEAL : '#1b3745');
  write(c, g.loops >= LOOPS * 3 ? 'ALL EXTRAS WON' : 'FOR EXTRA BALL', x + 4, 446, 14, '#86a5ad');
}

function draw(c, g, fx, still) {
  c.save(); c.textBaseline = 'alphabetic'; c.fillStyle = '#0a1a25'; c.fillRect(0, 0, 640, 480);
  c.fillStyle = 'rgba(43,179,163,0.05)'; for (let i = 0; i < 12; i++) { c.fillRect(i * 14, 0, 6, 480); c.fillRect(484 + i * 14, 0, 6, 480); }
  leftSide(c, g, fx); rightSide(c, g, fx, still);
  c.beginPath(); c.rect(LEFT_X, 0, 320, 480); c.clip();
  c.translate(LEFT_X, 0); if (fx.shake > 0 && !still) c.translate(Math.sin(fx.t * 70) * 3 * fx.shake, -2.5 * fx.shake);
  table(c, g, fx, still);
  c.restore();
}

export default { id: 'pinball', name: 'Pinball', blurb: 'Light the lamp, ride the ramp and bring on the storm.', mouse: true, create,
  keys: [['Left and Right, or A and D', 'flippers'], ['Hold Space or Down', 'pull the plunger'], ['Up or W', 'nudge, but not too often'], ['Mouse buttons', 'flippers, and the plunger while a ball waits']] };
