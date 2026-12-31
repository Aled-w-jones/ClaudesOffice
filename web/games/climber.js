// Pull the Plug: Midge from the post room climbs a building to switch off a photocopier that has lost its temper.
// Toner drums roll down at her. Cyan ones stay on the floors, magenta ones (with a cross) may take a ladder, yellow ones are quick.
// One screen, 640 x 480. Everything that matters is in `s`, a plain object, so saving is a copy of it. Lifts and belts are worked out from the clock.
const TICK = 1 / 120, W = 640, LIVES = 3;
const RUN = 128, JUMP = 268, GRAV = 840, FALL = 420, CLIMB = 92, REACH = 14, COYOTE = 0.1, BUFFER = 0.14, EDGE = 6, ARMED = 8;
const ROLL = 92, DROP = 520, STEP = 1.8; // STEP: seconds between each 100 off the bonus

// Floors are [left, y there, right, y there, extras]. Ladders are [x, lower floor, upper floor, broken]: only drums use broken ones. `out`: drums leave at these walls.
const LEVELS = [
  { name: 'The Post Room', tip: 'Climb up and pull the plug!', bonus: 5000, every: 3.3, cross: 0.3, start: [70, 0], goal: [430, 5], boss: [594, 4, -1],
    floors: [[0, 460, 640, 448, { out: 'l' }], [0, 384, 580, 398], [60, 332, 640, 318], [0, 252, 580, 266], [60, 200, 640, 186], [330, 122, 455, 122]],
    ladders: [[540, 0, 1], [240, 0, 1, true], [100, 1, 2], [330, 1, 2], [540, 2, 3], [220, 2, 3], [400, 2, 3, true], [100, 3, 4], [300, 3, 4, true], [350, 4, 5]],
    stamps: [[440, 1], [330, 3]], treats: [[20, 1], [620, 2], [20, 3]], foes: [] },
  { name: 'The Canteen', tip: 'Mind the belts, and the soup!', bonus: 6000, every: 5, cross: 0.3, start: [50, 0], goal: [140, 7], boss: [592, 8, -1],
    floors: [[0, 452, 640, 452, { out: 'lr' }], [30, 388, 610, 388, { belt: 42, flip: 9, soup: 4.6 }], [0, 320, 180, 320], [230, 320, 410, 320], [460, 320, 640, 320],
      [40, 252, 300, 252, { belt: -38, flip: 11, soup: 6.5 }], [340, 252, 600, 252, { belt: 38, flip: 11, soup: 6.5 }], [120, 122, 250, 122], [430, 122, 640, 122], [0, 188, 280, 188], [325, 188, 640, 188]],
    ladders: [[560, 0, 1], [320, 0, 1, true], [90, 1, 2], [360, 1, 3], [580, 1, 4], [140, 2, 5], [490, 4, 6], [90, 5, 9], [560, 6, 10], [225, 9, 7]],
    stamps: [[270, 3], [440, 10]], treats: [[20, 2], [620, 4], [320, 0]], foes: [[3, 245, 395]] },
  { name: 'The Lift Shaft', tip: 'Ride the lifts. Mind the gap!', bonus: 6000, every: 4.2, cross: 0.4, start: [40, 0], goal: [215, 8], boss: [84, 7, 1],
    floors: [[0, 440, 112, 440], [192, 404, 310, 404], [192, 334, 328, 334], [192, 246, 328, 246], [402, 418, 640, 426, { out: 'r' }], [402, 350, 640, 358, { out: 'r' }], [402, 282, 640, 290, { out: 'r' }],
      [30, 154, 510, 166], [200, 94, 330, 94], [402, 220, 640, 228, { out: 'r' }]],
    lifts: [[157, 46, -46, 190, 520, 3], [365, 46, 40, 190, 520, 3]], // [middle, width, speed, top, bottom, how many]
    ladders: [[285, 1, 2], [590, 4, 5], [440, 5, 6], [590, 6, 9], [470, 9, 7], [310, 7, 8]],
    stamps: [[520, 6]], treats: [[220, 1], [225, 2], [620, 4]], foes: [[2, 212, 308], [5, 470, 625]] },
  { name: 'The Roof', tip: 'Pull out all six plugs!', bonus: 7000, every: 4.4, cross: 0.35, start: [320, 0], boss: [320, 8, 0],
    floors: [[0, 452, 640, 452, { out: 'lr' }], [0, 384, 285, 384], [355, 384, 640, 384], [60, 316, 580, 316], [0, 248, 250, 248], [390, 248, 640, 248], [100, 180, 540, 180], [290, 248, 350, 248], [245, 116, 395, 116]],
    ladders: [[130, 0, 1], [510, 0, 2], [230, 1, 3], [410, 2, 3], [100, 3, 4], [540, 3, 5], [215, 4, 6], [425, 5, 6], [320, 3, 7], [320, 7, 6, true]],
    plugs: [[24, 1], [616, 2], [24, 4], [616, 5], [125, 6], [515, 6]], stamps: [[320, 7], [320, 0]], treats: [[270, 1], [370, 2]], foes: [[3, 75, 300], [6, 260, 480]] },
];

const LEFT = ['ArrowLeft', 'KeyA'], RIGHT = ['ArrowRight', 'KeyD'], UP = ['ArrowUp', 'KeyW'], DOWN = ['ArrowDown', 'KeyS'], HOP = ['Space', 'KeyZ', 'KeyJ'];
const INKS = { cyan: ['#27c4ee', '#0c7ea6', '#c4f4ff'], cross: ['#f04fa4', '#a11d66', '#ffd0ea'], quick: ['#ffd23c', '#b9860a', '#fff6c2'] };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), toward = (v, to, by) => v < to ? Math.min(to, v + by) : Math.max(to, v - by);
const yAt = (f, x) => f.y0 + (f.y1 - f.y0) * clamp((x - f.x0) / (f.x1 - f.x0), 0, 1);

// ---- pixel pictures: one letter is one 2 x 2 dot. They're cut into runs once, so drawing is quick.
const DYES = { h: '#ef7f35', H: '#b9501d', s: '#f6c9a0', S: '#d99a70', e: '#1c1d2e', t: '#25c2b1', T: '#138477', y: '#ffd84a', n: '#4c60b8', N: '#33418a', w: '#f7f4ea', g: '#c9c8d4', G: '#8d8da3', b: '#a86c3c', r: '#e8413c', R: '#a02331', k: '#23222f', o: '#ffa14a', c: '#d79a56', C: '#8a5426', p: '#c3e2ff', P: '#6a9bd8' };
const cut = rows => rows.flatMap((row, y) => { const runs = []; for (let x = 0; x < row.length;) { let n = 1; while (row[x + n] === row[x]) n++; if (row[x] !== '.') runs.push([x, y, n, DYES[row[x]]]); x += n; } return runs; });
const art = text => { const rows = text.trim().split(/\s+/), a = cut(rows); a.w = Math.max(...rows.map(r => r.length)); a.h = rows.length; return a; };
const HEAD = `
....hhh.......
...hhhhh......
....hhhhhhh...
...hhhhhhhhh..
...hHhhsssss..
...hhhssesse..
...hhsssesse..
....hhssssss..`;
const SIDE = `${HEAD}
....ttyyyt....
...ttttytTt...
..bttTtytTtss.
..bbttTTTss...
..bbttttyt....`;
const ART = {
  stand: art(`${SIDE} ...nnnnnn..... ...nnn.nnn.... ...www.www....`),
  run1: art(`${SIDE} ..nnnnnnnn.... .nnn....nnn... .ww......www..`),
  run2: art(`${SIDE} ...nnnnnn..... ....nnnn...... ....wwww......`),
  jump: art(`${HEAD} ..s.ttyyyt.ss. ..ttttytTttt.. ..bttttytt.... ..bbtttttt.... ..bbttttyt.... ..nnnnnnnnnww. .wnnn...nnnww. .ww...........`),
  climb: art(`.....hhhh..... ....hhhhhh.... ....hhHHhh.... ...hhhhhhhh... ...hhhhhhhh... ...hHhhhhHh... ...hhHHHHhh.ss ....hhhhhh..tt ss..tttttt.tt. tt.tttttttttt. .ttttbbbbtt... ...ttbbbbt.... ...ttbbbbt.... ...nnnnnnn.... ...nnn..nnn... ...www..nnn... ........www...`),
  sad: art(`${HEAD.replaceAll('e', 'S')} ss..ttyyyt..ss .tttttytttttt. ...ttttytt.... ..bbtttttt.... ..bbttttyt.... ..nnnnnnnnn... .nnn.....nnn.. .ww.......ww..`),
  stamp: art('...rr... ..rrrr.. ..rRRr.. ...RR... ...rr... ..rrrr.. bbbbbbbb kkkkkkkk rrrrrrrr'),
  treat: art('..cccccc.. .cccCcccc. cckccccccc ccccCcckcc cccccccccc ckcccCcccc .cccckccc. ..cccccc..'),
  ball1: art('...PpppP... ..ppppPppp. .ppPppppppP ppppekppekp ppPpekppekp PppppppppPp .pppprrrrp. .PppkpppPp. ..PpppPpP.. ...o...o... ..oo..oo...'),
  ball2: art('........... ...PpppP... ..ppppPppp. .ppPppppppP ppppekppekp ppPpekppekp PppppppppPp .pppprrrrp. .PppppppPp. ..PpppPpP.. ...oo.oo...'),
  soup: art('.oorooroo. rooooooooo wwwwwwwwww gwwwwwwwwg .gwwwwwwg. ..gggggg..'),
  plug: art('..g...g.. ..g...g.. ..g...g.. yyyyyyyyy yoooooooy yoooooooy .yoooooy. ..yyyyy.. ....k.... ....k....'),
  heart: art('..hhh... .hhhhhh. hhsssss. hhssese. .hsssss. ..tyyt.. .tttyttt'),
};

export function build(n) {
  const L = LEVELS[n % LEVELS.length];
  const floors = L.floors.map(([x0, y0, x1, y1, more]) => ({ x0, y0, x1, y1, out: '', dy: 0, run: 0, ...more }));
  for (const [x, wide, speed, top, bottom, many] of L.lifts || []) for (let i = 0; i < many; i++) floors.push({ x0: x - wide / 2, x1: x + wide / 2, y0: 0, y1: 0, dy: 0, run: 0, out: '', lift: { speed, top, tall: bottom - top, off: i * (bottom - top) / many } });
  const at = ([x, f], up = 0) => ({ x, f, y: yAt(floors[f], x) - up });
  return { ...L, floors, ladders: L.ladders.map(([x, a, b, broken]) => ({ x, a, b, broken: !!broken, foot: yAt(floors[a], x), top: yAt(floors[b], x) })),
    stamps: L.stamps.map(p => at(p, 48)), treats: L.treats.map(p => at(p)), plugs: (L.plugs || [L.goal]).map(p => at(p)), boss: { ...at(L.boss), dir: L.boss[2] } };
}
// Where the moving floors are at time t
function drive(level, t) {
  for (const f of level.floors) {
    if (f.lift) { const l = f.lift, y = l.top + (((l.off + l.speed * t) % l.tall) + l.tall) % l.tall; f.dy = y - f.y0; f.y0 = f.y1 = y; }
    if (f.belt) { const turn = t / f.flip; f.run = f.belt * (Math.floor(turn) % 2 ? -1 : 1); f.warn = turn % 1 > 1 - 1 / f.flip; }
  }
}

const fresh = () => ({ v: 1, level: 0, score: 0, lives: LIVES, gift: 6000, begun: false, treats: [], plugs: [], ...floor(0) });
function floor(n) { // what starts again each time you do
  const L = build(n);
  return { mode: 'ready', modeT: 1.5, t: 0, bonus: L.bonus, bonusT: STEP, spit: 1.2, next: 'cyan', side: L.boss.dir || 1, drums: [], stamps: [], soup: L.floors.map(f => f.soup ? f.soup * 0.6 : 0),
    foes: L.foes.map(([f, a, b], i) => ({ x: i % 2 ? a + 10 : b - 10, dir: i % 2 ? 1 : -1, f, a, b, hop: 0 })),
    hero: { x: L.start[0], y: yAt(L.floors[L.start[1]], L.start[0]), vx: 0, vy: 0, face: 1, on: L.start[1], ladder: -1, coyote: 0, buffer: 0, free: 0, armed: 0, hop: 0, cut: true } };
}

// A save may be damaged. Anything that doesn't add up means a fresh start.
function restore(raw) {
  try {
    if (!raw || raw.v !== 1) return null;
    const bad = () => { throw new Error('bad save'); };
    const num = (v, a, b) => typeof v === 'number' && v >= a && v <= b ? v : bad(), int = (v, a, b) => Number.isInteger(num(v, a, b)) ? v : bad(), one = (v, all) => all.includes(v) ? v : bad();
    const n = int(raw.level, 0, 9999), L = build(n), fl = v => int(v, -1, L.floors.length - 1), la = v => int(v, -1, L.ladders.length - 1), list = (v, max) => Array.isArray(v) && v.length <= max ? v : bad();
    const some = (v, max) => [...new Set(list(v, max).map(i => int(i, 0, max - 1)))], h = raw.hero;
    return { v: 1, level: n, score: int(raw.score, 0, 1e9), lives: int(raw.lives, raw.mode === 'dying' ? 0 : 1, 99), gift: int(raw.gift, 0, 2e9), begun: true, treats: some(raw.treats, L.treats.length), plugs: some(raw.plugs, L.plugs.length),
      mode: one(raw.mode, ['ready', 'play', 'dying', 'clear']), modeT: num(raw.modeT, -1, 10), t: num(raw.t, 0, 1e6), bonus: int(raw.bonus, 0, 1e5), bonusT: num(raw.bonusT, -1, 10), spit: num(raw.spit, -1, 20), next: one(raw.next, Object.keys(INKS)), side: one(raw.side, [-1, 1]),
      stamps: some(raw.stamps, L.stamps.length), soup: L.floors.map((_, i) => num(list(raw.soup, L.floors.length)[i], -1, 60)),
      drums: list(raw.drums, 60).map(d => ({ kind: one(d.kind, [...Object.keys(INKS), 'soup']), x: num(d.x, -50, 700), y: num(d.y, -50, 600), vy: num(d.vy, 0, DROP), dir: one(d.dir, [-1, 1]), on: fl(d.on), ladder: la(d.ladder), hop: int(d.hop, 0, 1e9), turn: num(d.turn, -1e7, 1e7) })),
      foes: list(raw.foes, 20).map(f => { const a = num(f.a, 0, W), b = num(f.b, a, W); return { x: num(f.x, a - 5, b + 5), dir: one(f.dir, [-1, 1]), f: int(f.f, 0, L.floors.length - 1), a, b, hop: int(f.hop, 0, 1e9) }; }),
      hero: { x: num(h.x, 0, W), y: num(h.y, -100, 700), vx: num(h.vx, -500, 500), vy: num(h.vy, -500, 500), face: one(h.face, [-1, 1]), on: fl(h.on), ladder: la(h.ladder), coyote: num(h.coyote, 0, 1), buffer: num(h.buffer, 0, 1), free: num(h.free, 0, 1), armed: num(h.armed, 0, ARMED), hop: int(h.hop, 0, 1e9), cut: !!h.cut } };
  } catch { return null; }
}

function create({ save = null, sound = () => {}, rand = Math.random, calm = false } = {}) {
  let s = restore(save) || fresh(), level = build(s.level), late = 0, over = false, stop = 0, shake = 0, clock = 0, seed = 7;
  const held = [], bits = [], words = [], tune = [];
  drive(level, s.t);
  const down = codes => codes.some(c => held.includes(c)), loop = () => Math.floor(s.level / LEVELS.length);
  const across = () => { for (let i = held.length - 1; i >= 0; i--) { if (LEFT.includes(held[i])) return -1; if (RIGHT.includes(held[i])) return 1; } return 0; };
  const odd = () => (seed = seed * 16807 % 2147483647) / 2147483647; // chance that only changes how things look
  const say = (x, y, text, color = '#fff') => { words.push({ x: clamp(x, 40, W - 40), y, text: String(text), color, t: 0 }); if (words.length > 8) words.shift(); };
  const puff = (x, y, colors, n, speed = 130) => { for (let i = 0; i < (calm ? n / 3 : n) && bits.length < 120; i++) { const a = odd() * 6.3, v = speed * (0.4 + odd()); bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, t: 0.35 + odd() * 0.4, color: colors[i % colors.length], size: odd() < 0.4 ? 4 : 2 }); } };
  const play = (...notes) => { let at = clock; for (const [f, len, more] of notes) { tune.push({ at, f, len, more }); at += len * 0.9; } };
  const points = (n, x, y, color) => {
    s.score += n; say(x, y, n, color);
    if (s.score >= s.gift) { s.gift += 15000; s.lives++; say(s.hero.x, s.hero.y - 56, 'EXTRA LIFE', '#8dff9a'); play([660, 0.08], [880, 0.08], [1320, 0.16]); }
  };
  const mode = (name, t) => { s.mode = name; s.modeT = t; };

  function hurt(why) {
    if (s.mode !== 'play') return;
    s.lives--; mode('dying', 1.7); stop = 0.12; shake = 1; s.hero.armed = 0;
    if (why) say(s.hero.x, Math.min(s.hero.y, 440) - 44, why, '#ffd84a');
    puff(s.hero.x, Math.min(s.hero.y, 470) - 16, ['#fff', '#ffd84a', '#ef7f35'], 18); tune.length = 0; play([440, 0.12, { to: 330 }], [330, 0.12, { to: 247 }], [247, 0.12, { to: 165 }], [165, 0.4, { to: 60 }]);
  }
  function clear() {
    const total = s.bonus; mode('clear', 3.2); s.hero.vx = 0; s.hero.armed = 0; points(500 + total, s.hero.x, s.hero.y - 46, '#8dff9a');
    for (const d of s.drums) puff(d.x, d.y - 10, d.kind === 'soup' ? ['#ffa14a', '#fff'] : INKS[d.kind], 8);
    s.drums = []; tune.length = 0; play([523, 0.09], [659, 0.09], [784, 0.09], [1047, 0.18], [784, 0.09], [1047, 0.3]);
  }
  const enter = (n, again) => { const { v, score, lives, gift, treats, plugs } = s; level = build(n); s = { v, level: n, score, lives, gift, begun: true, treats: again ? treats : [], plugs: again ? plugs : [], ...floor(n) }; drive(level, 0); };

  // The floor something falling from (px, py) to (x, y) comes down on, or -1. `give` lets feet that only just missed an edge still land.
  function lands(px, py, x, y, wide, give) {
    let best = -1, top = Infinity;
    level.floors.forEach((f, i) => { if (x < f.x0 - wide || x > f.x1 + wide) return; const now = yAt(f, x), was = yAt(f, px) - f.dy; if (py <= was + give && y >= now && now < top) { best = i; top = now; } });
    return best;
  }

  function moveHero(dt) {
    const h = s.hero, dir = across(), up = down(UP) && !down(DOWN), dn = down(DOWN) && !down(UP);
    for (const k of ['buffer', 'coyote', 'free']) h[k] = Math.max(0, h[k] - dt);
    if (h.armed > 0) { const was = h.armed; h.armed -= dt; if (h.armed <= 0) { h.armed = 0; puff(h.x, h.y - 36, ['#e8413c', '#fff'], 6); } else if (Math.floor(was * 5) !== Math.floor(h.armed * 5)) sound([392, 494, 587, 494][Math.floor(h.armed * 5) % 4], 0.07, { type: 'triangle', volume: h.armed < 2 ? 0.8 : 0.45 }); }
    if (dir) h.face = dir;
    if (h.ladder < 0 && h.free <= 0 && (up || dn)) {
      let near = REACH;
      level.ladders.forEach((l, i) => { const d = Math.abs(l.x - h.x); if (l.broken || d > near || !(up ? h.y > l.top + 1 && h.y <= l.foot + 2 : h.y >= l.top - 3 && h.y < l.foot - 1)) return; near = d; h.ladder = i; });
      if (h.ladder >= 0) { h.on = -1; h.vx = h.vy = 0; h.y = Math.max(h.y, level.ladders[h.ladder].top); }
    }
    if (h.ladder >= 0) {
      const l = level.ladders[h.ladder], was = h.y;
      h.x = toward(h.x, l.x, 150 * dt); h.y += (dn - up) * CLIMB * dt;
      if (Math.floor(was / 12) !== Math.floor(h.y / 12)) sound(150, 0.02, { type: 'triangle', volume: 0.3 });
      if (h.y <= l.top || (dir && !dn && h.y < l.top + 9)) { h.y = l.top; h.on = l.b; h.ladder = -1; }
      else if (h.y >= l.foot || (dir && !up && h.y > l.foot - 10)) { h.y = l.foot; h.on = l.a; h.ladder = -1; }
      else if (dir && h.buffer > 0) { h.ladder = -1; h.free = 0.25; h.buffer = 0; h.vx = dir * RUN * 0.9; h.vy = -JUMP * 0.62; h.cut = true; h.hop++; sound(330, 0.1, { to: 500, volume: 0.6 }); }
      if (h.on >= 0) h.coyote = COYOTE;
      return;
    }
    const floorNow = level.floors[h.on];
    h.vx = toward(h.vx, dir * RUN, (h.on >= 0 ? (dir ? 1500 : 1900) : (dir ? 1100 : 500)) * dt);
    if (h.on >= 0) h.coyote = COYOTE;
    if (h.buffer > 0 && h.coyote > 0) { h.vy = -JUMP; h.on = -1; h.coyote = h.buffer = 0; h.cut = false; h.hop++; sound(260, 0.13, { to: 560, volume: 0.7 }); }
    const px = h.x, py = h.y;
    h.x = clamp(h.x + (h.vx + (h.on >= 0 ? floorNow.run : 0)) * dt, 12, W - 12);
    const b = level.boss; if (Math.abs(h.x - b.x) < 46 && h.y > b.y - 50 && h.y < b.y + 8) h.x = b.x + 46 * Math.sign(px - b.x || 1);
    if (h.on >= 0) {
      const f = level.floors[h.on];
      if (h.x < f.x0 - EDGE || h.x > f.x1 + EDGE || Math.abs(f.dy) > 20) { h.on = -1; h.vy = 0; h.cut = true; } else h.y = yAt(f, h.x);
    } else {
      if (!h.cut && h.vy < 0 && !down(HOP)) { h.cut = true; h.vy = Math.max(h.vy, -JUMP * 0.55 + Math.min(0, h.vy + JUMP * 0.7)); } // let go early for a shorter hop
      h.vy = Math.min(FALL, h.vy + GRAV * (Math.abs(h.vy) < 40 && down(HOP) ? 0.75 : 1) * dt); h.y += h.vy * dt;
      if (h.vy > 0) { const on = lands(px, py, h.x, h.y, EDGE, 5); if (on >= 0) { if (h.vy > 230) puff(h.x, h.y, ['#cfd6dc'], 3, 40); h.on = on; h.y = yAt(level.floors[on], h.x); h.vy = 0; } }
    }
    if (h.y > 520) hurt('MIND THE GAP');
  }

  function moveDrums(dt) {
    const h = s.hero, pace = 1 + 0.1 * Math.min(loop(), 6) + 0.03 * (s.level % LEVELS.length), take = Math.min(0.75, 0.45 + loop() * 0.08);
    for (const d of s.drums) {
      const speed = d.kind === 'soup' ? 0 : ROLL * pace * (d.kind === 'quick' ? 1.35 : 1);
      if (d.ladder >= 0) {
        const l = level.ladders[d.ladder]; d.y += 88 * pace * dt; d.x = toward(d.x, l.x, 100 * dt); d.turn += 5 * dt;
        if (d.y >= l.foot) { d.y = l.foot; d.on = l.a; d.ladder = -1; if (rand() < 0.5) d.dir = -d.dir; }
      } else if (d.on >= 0) {
        const f = level.floors[d.on], was = d.x; if (f.y1 !== f.y0) d.dir = Math.sign(f.y1 - f.y0);
        d.x += (d.dir * speed + f.run) * dt; d.turn += (d.x - was) / 10; d.y = yAt(f, d.x);
        if (d.kind === 'cross' && h.y > d.y + 10) for (let i = 0; i < level.ladders.length; i++) { const l = level.ladders[i]; if (l.b === d.on && (l.x - was) * (l.x - d.x) <= 0 && l.x !== was && rand() < take) { d.ladder = i; d.on = -1; d.vy = 0; break; } }
        if (d.ladder >= 0) continue;
        if (d.kind === 'soup') { if (d.x < f.x0 || d.x > f.x1) d.gone = true; } else if (d.x < 12 || d.x > W - 12) {
          if (f.out.includes(d.x < 12 ? 'l' : 'r')) { d.gone = true; puff(d.x, d.y - 12, ['#fff', INKS[d.kind][0]], 6, 70); } else { d.dir = d.x < 12 ? 1 : -1; d.x = clamp(d.x, 12, W - 12); }
        } else if (d.x < f.x0 || d.x > f.x1) { d.on = -1; d.vy = 0; }
      } else {
        const px = d.x, py = d.y; d.vy = Math.min(DROP, d.vy + 900 * dt); d.x = clamp(d.x + d.dir * speed * 0.55 * dt, 12, W - 12); d.y += d.vy * dt; d.turn += d.dir * 8 * dt;
        const on = lands(px, py, d.x, d.y, 0, 3); if (on >= 0 && !level.floors[on].lift) { d.on = on; d.y = yAt(level.floors[on], d.x); if (d.vy > 150) sound(90, 0.05, { type: 'triangle', volume: 0.35 }); d.vy = 0; }
        if (d.y > 520) d.gone = true;
      }
    }
    for (const f of s.foes) { f.x += f.dir * (40 + 7 * Math.min(loop(), 6)) * dt; if (f.x < f.a) f.dir = 1; else if (f.x > f.b) f.dir = -1; }
  }

  const swing = () => Math.sin(clock * 17) > 0; // the stamp: up, or down in front
  function touch() {
    const h = s.hero, air = h.on < 0 && h.ladder < 0;
    const things = [...s.drums.map(d => ({ d, x: d.x, y: d.y - 9, r: d.kind === 'soup' ? 6 : 8 })), ...s.foes.map(d => ({ d, x: d.x, y: yAt(level.floors[d.f], d.x) - 10, r: 7, foe: true }))];
    let over1 = 0;
    for (const o of things) {
      const dx = o.x - h.x, dy = o.y - (h.y - 14);
      if (h.armed > 0 && h.ladder < 0 && ((dx * h.face > -10 && dx * h.face < 40 && Math.abs(dy) < 24) || (Math.abs(dx) < 20 && dy < 0 && dy > -46))) {
        o.d.gone = true; stop = 0.07; shake = Math.max(shake, 0.4); const n = o.foe || rand() < 0.25 ? 500 : 300; points(n, o.x, o.y - 14, '#ffd84a'); say(h.x, h.y - 60, ['DENIED', 'VOID', 'REJECTED'][n === 500 ? 2 : Math.floor(odd() * 2)], '#ff7a70');
        puff(o.x, o.y, o.foe || o.d.kind === 'soup' ? ['#fff', '#c9c8d4', '#ffa14a'] : INKS[o.d.kind], 16); sound(170, 0.14, { type: 'sawtooth', to: 50 }); continue;
      }
      const nx = clamp(o.x, h.x - 6, h.x + 6) - o.x, ny = clamp(o.y, h.y - 26, h.y - 3) - o.y;
      if (nx * nx + ny * ny < o.r * o.r) return hurt(o.d.kind === 'soup' ? 'SOUP!' : o.foe ? 'PAPER CUT' : 'FLATTENED');
      if (air && h.hop && o.d.hop !== h.hop && Math.abs(dx) < 9 && o.y > h.y - 4 && o.y < h.y + 44) { o.d.hop = h.hop; over1++; }
    }
    if (over1) { points([0, 100, 300, 800][Math.min(3, over1)], h.x, h.y - 40); sound(700, 0.09, { to: 1050, volume: 0.8 }); }
    s.drums = s.drums.filter(d => !d.gone); s.foes = s.foes.filter(d => !d.gone);
    const mid = h.y - 16;
    level.stamps.forEach((p, i) => { if (!s.stamps.includes(i) && Math.abs(p.x - h.x) < 18 && Math.abs(p.y - mid) < 24) { s.stamps.push(i); h.armed = ARMED; puff(p.x, p.y, ['#ffd84a', '#e8413c'], 12); play([392, 0.06], [523, 0.06], [784, 0.12]); } });
    level.treats.forEach((p, i) => { if (!s.treats.includes(i) && Math.abs(p.x - h.x) < 16 && Math.abs(p.y - h.y) < 26) { s.treats.push(i); points(300, p.x, p.y - 30, '#ffcf94'); play([880, 0.05], [1175, 0.08]); } });
    level.plugs.forEach((p, i) => {
      if (s.mode !== 'play' || s.plugs.includes(i) || Math.abs(p.x - h.x) > 16 || h.y > p.y + 6 || h.y < p.y - 30) return;
      s.plugs.push(i); puff(p.x, p.y - 14, ['#ffd84a', '#fff', '#7ff'], 14);
      if (s.plugs.length === level.plugs.length) clear(); else { points(200, p.x, p.y - 34, '#7ff'); play([330, 0.05], [660, 0.1]); }
    });
  }

  function throwThings(dt) {
    s.spit -= dt;
    if (s.spit <= 0 && s.drums.length < 40) {
      const b = level.boss, quick = loop() ? 0.15 : 0;
      s.drums.push({ kind: s.next, x: b.x + s.side * 40, y: b.y, vy: 0, dir: s.side, on: b.f, ladder: -1, hop: 0, turn: 0 }); sound(110, 0.12, { to: 70, type: 'sawtooth', volume: 0.5 });
      const luck = rand(); s.next = luck < level.cross ? 'cross' : luck < level.cross + quick ? 'quick' : 'cyan'; s.side = level.boss.dir || -s.side;
      s.spit = Math.max(1.5, level.every * 0.88 ** loop()) * (0.85 + rand() * 0.4);
    }
    level.floors.forEach((f, i) => { if (!f.soup) return; s.soup[i] -= dt; if (s.soup[i] > 0) return; s.soup[i] = f.soup * 0.9 ** loop() * (0.8 + rand() * 0.5); s.drums.push({ kind: 'soup', x: f.run > 0 ? f.x0 + 1 : f.x1 - 1, y: f.y0, vy: 0, dir: Math.sign(f.run), on: i, ladder: -1, hop: 0, turn: 0 }); });
    s.bonusT -= dt; if (s.bonusT <= 0) { s.bonusT += STEP; s.bonus = Math.max(0, s.bonus - 100); if (s.bonus <= 1000) sound(980, 0.05, { volume: 0.6 }); if (!s.bonus) hurt('OUT OF TIME'); }
  }

  function tick(dt) {
    clock += dt; shake = Math.max(0, shake - dt * 3);
    while (tune.length && tune[0].at <= clock) { const n = tune.shift(); sound(n.f, n.len, n.more); }
    for (const b of bits) { b.t -= dt; b.vy += 500 * dt; b.x += b.vx * dt; b.y += b.vy * dt; } for (const w of words) { w.t += dt; w.y -= 22 * dt; }
    if (bits.length && bits.some(b => b.t <= 0)) bits.splice(0, bits.length, ...bits.filter(b => b.t > 0)); while (words.length && words[0].t > 1.1) words.shift();
    if (stop > 0) { stop -= dt; return; }
    if (s.mode === 'play') {
      s.t += dt; drive(level, s.t); moveHero(dt); if (s.mode !== 'play') return;
      moveDrums(dt); touch(); if (s.mode === 'play') throwThings(dt); return;
    }
    s.modeT -= dt;
    if (s.mode === 'ready') { if (s.modeT <= 0 || (s.modeT < 1.1 && held.length)) mode('play', 0); return; }
    if (s.mode === 'dying') { const h = s.hero; if (s.modeT > 0) { if (s.modeT < 1.3) h.y += (s.modeT > 1 ? -90 : 260) * dt; return; } if (s.lives > 0) enter(s.level, true); else over = true; return; }
    s.hero.y = toward(s.hero.y, level.plugs[s.plugs.at(-1)]?.y ?? s.hero.y, 200 * dt);
    if (s.modeT <= 0) enter(s.level + 1, false);
  }

  const game = {
    step(dt) { if (over) return; late = Math.min(0.1, late + Math.max(0, dt || 0)); while (late >= TICK && !over) { late -= TICK; tick(TICK); } },
    key(code, on) {
      const i = held.indexOf(code); if (i >= 0) held.splice(i, 1);
      if (!on || ![LEFT, RIGHT, UP, DOWN, HOP].some(k => k.includes(code))) return;
      held.push(code); s.begun = true; if (HOP.includes(code)) s.hero.buffer = BUFFER;
    },
    pointer() {}, release() { held.length = 0; },
    save: () => over || !s.begun ? null : JSON.parse(JSON.stringify(s)),
    get over() { return over; }, won: false, get score() { return s.score; },
    draw: c => paint(c, { s, level, bits, words, clock, shake: calm ? 0 : shake, calm, loop: loop(), swing: swing() }),
  };
  return game;
}

// ---- drawing
const box = (c, color, x, y, w, h) => { c.fillStyle = color; c.fillRect(Math.round(x), Math.round(y), w, h); };
const text = (c, words, x, y, size, color, align = 'left', edge = '#12131f') => { c.font = `bold ${size}px "Courier New", monospace`; c.textAlign = align; c.textBaseline = 'middle'; if (edge) { c.lineWidth = 4; c.lineJoin = 'round'; c.strokeStyle = edge; c.strokeText(words, x, y); } c.fillStyle = color; c.fillText(words, x, y); };
function stick(c, a, x, y, flip = false, size = 2) { // the bottom middle of the picture goes at x, y
  const left = Math.round(x) - Math.round(a.w * size / 2), top = Math.round(y) - a.h * size;
  for (const [px, py, n, color] of a) { c.fillStyle = color; c.fillRect(left + (flip ? a.w - px - n : px) * size, top + py * size, n * size, size); }
}
const STYLE = [
  { sky: '#1d2438', steel: ['#8fd0dc', '#3f8fa3', '#235766'], rung: '#e9c46a' }, { sky: '#2a2030', steel: ['#ffd08a', '#c9793a', '#7a4320'], rung: '#b9e07a' },
  { sky: '#16211f', steel: ['#b7c4d8', '#6c7da0', '#3b4768'], rung: '#ffab5e' }, { sky: '#141633', steel: ['#e2a6dc', '#9a55a8', '#5a2c6c'], rung: '#8fe3d0' }];
function backdrop(c, n, clock, calm) {
  box(c, STYLE[n].sky, 0, 0, W, 480);
  if (n === 0) { // pigeonholes with post in them
    for (let y = 0; y < 6; y++) for (let x = 0; x < 10; x++) { box(c, '#232c44', 8 + x * 64, 54 + y * 68, 56, 56); box(c, '#192035', 12 + x * 64, 58 + y * 68, 48, 48); const k = (x * 7 + y * 5) % 6; if (k < 4) box(c, ['#2d3a59', '#33405f', '#2a3a50', '#38405a'][k], 16 + x * 64, 106 + y * 68 - 8 - k * 7, 34 + k * 3, 8 + k * 7); }
  } else if (n === 1) { // tiles, and a menu
    for (let y = 0; y < 14; y++) for (let x = 0; x < 20; x++) box(c, (x + y) % 2 ? '#302538' : '#2d2234', x * 32 + 1, 38 + y * 32 + 1, 30, 30);
    for (const x of [150, 320, 490]) { box(c, '#3a2d42', x - 1, 38, 2, 26); box(c, '#5d4a52', x - 18, 62, 36, 8); }
  } else if (n === 2) { // concrete, cables, floor numbers
    for (let y = 40; y < 480; y += 40) { box(c, '#1b2826', 0, y, W, 2); for (let x = (y / 40 % 2) * 40; x < W; x += 80) box(c, '#1b2826', x, y, 2, 40); }
    for (const x of [157, 365]) { box(c, '#0e1615', x - 27, 172, 54, 308); box(c, '#39474a', x - 12, 172, 2, 308); box(c, '#39474a', x + 10, 172, 2, 308); box(c, '#46555a', x - 27, 168, 54, 6); }
  } else { // night over the town
    for (let i = 0; i < 46; i++) box(c, i % 3 || calm || Math.sin(clock * 1.5 + i) > -0.4 ? '#59609a' : '#2c3066', (i * 137) % W, 40 + (i * 83) % 260, i % 5 ? 2 : 3, 2);
    c.fillStyle = '#e9e4c4'; c.beginPath(); c.arc(66, 92, 24, 0, 7); c.fill(); c.fillStyle = STYLE[3].sky; c.beginPath(); c.arc(76, 85, 21, 0, 7); c.fill();
    for (let i = 0; i < 14; i++) { const tall = 70 + (i * 53) % 130; box(c, '#1b1e42', i * 48 - 8, 480 - tall, 44, tall); for (let k = 0; k < 10; k++) if ((i * 5 + k * 3) % 7 < 2) box(c, '#6d6440', i * 48 + (k % 2) * 16, 492 - tall + (k >> 1) * 18, 6, 8); }
  }
}
function girder(c, f, [lit, mid, dark], clock) {
  if (f.lift) { box(c, dark, f.x0, f.y0, 46, 12); box(c, '#ffd84a', f.x0, f.y0, 46, 4); for (let x = 2; x < 46; x += 12) box(c, '#23222f', f.x0 + x, f.y0 + 5, 6, 4); return; }
  if (f.belt) {
    box(c, '#23222f', f.x0, f.y0, f.x1 - f.x0, 12); box(c, f.warn && Math.sin(clock * 30) > 0 ? '#ff7a70' : '#8d8da3', f.x0, f.y0, f.x1 - f.x0, 3);
    const slide = (((clock * f.run) % 20) + 20) % 20, way = Math.sign(f.run); for (let x = f.x0 + slide; x < f.x1 - 10; x += 20) for (let k = 0; k < 3; k++) box(c, '#c9a24a', x + (way > 0 ? k * 2 : 4 - k * 2), f.y0 + 4 + k, 3, 1), box(c, '#c9a24a', x + (way > 0 ? k * 2 : 4 - k * 2), f.y0 + 9 - k, 3, 1);
    for (const x of [f.x0 - 8, f.x1 - 8]) { box(c, dark, x, f.y0 - 24, 16, 36); box(c, mid, x + 2, f.y0 - 22, 12, 32); box(c, '#14141c', x + 4, f.y0 - 16, 8, 16); } return;
  }
  for (let x = f.x0; x < f.x1; x += 16) {
    const w = Math.min(16, f.x1 - x), y = yAt(f, x + w / 2); box(c, mid, x, y, w, 11); box(c, lit, x, y, w, 3); box(c, dark, x, y + 9, w, 2);
    if (w > 11) { box(c, dark, x + 4, y + 5, 8, 2); box(c, lit, x + 1, y + 5, 2, 2); }
  }
  for (const side of f.out) { const x = side === 'l' ? 0 : W - 26, y = yAt(f, side === 'l' ? 0 : W); box(c, '#1f6b3c', x, y - 30, 26, 30); box(c, '#39a45f', x + 2, y - 28, 22, 4); box(c, '#0d2a18', x + 4, y - 20, 18, 16); box(c, '#8dff9a', x + 10, y - 27, 6, 2); }
}
function ladder(c, l, color) {
  const gap = l.broken ? [l.top + (l.foot - l.top) * 0.36, l.top + (l.foot - l.top) * 0.7] : null, bar = (a, b) => { c.globalAlpha = l.broken ? 0.55 : 1; box(c, color, l.x - 11, a, 3, b - a); box(c, color, l.x + 8, a, 3, b - a); for (let y = l.foot - 8; y > l.top + 2; y -= 9) if (y > a && y < b - 2) box(c, color, l.x - 8, y, 16, 2); c.globalAlpha = 1; };
  if (gap) { bar(l.top, gap[0]); bar(gap[1], l.foot); } else bar(l.top, l.foot);
}
function drum(c, d, clock) {
  if (d.kind === 'soup') { stick(c, ART.soup, d.x, d.y); const w = Math.sin(clock * 6 + d.x / 20) * 2; box(c, '#ffffff66', d.x - 4 + w, d.y - 20, 2, 6); box(c, '#ffffff66', d.x + 3 - w, d.y - 23, 2, 6); return; }
  const [mid, dark, lit] = INKS[d.kind], x = Math.round(d.x), y = Math.round(d.y) - 10;
  if (d.ladder >= 0) { box(c, dark, x - 13, y - 8, 26, 17); box(c, mid, x - 13, y - 6, 26, 12); box(c, lit, x - 13, y - 4, 26, 3); box(c, '#23222f', x - 9, y - 8, 3, 17); box(c, '#23222f', x + 6, y - 8, 3, 17); return; }
  for (const [w, h] of [[8, 20], [14, 18], [18, 14], [20, 8]]) box(c, '#14141c', x - w / 2 - 1, y - h / 2 - 1, w + 2, h + 2);
  for (const [w, h] of [[8, 20], [14, 18], [18, 14], [20, 8]]) box(c, dark, x - w / 2, y - h / 2, w, h);
  for (const [w, h] of [[8, 16], [12, 14], [14, 12], [16, 8]]) box(c, mid, x - w / 2, y - h / 2, w, h);
  const spokes = d.kind === 'cross' ? 4 : d.kind === 'quick' ? 3 : 2;
  for (let i = 0; i < spokes; i++) { const a = d.turn + i * 6.283 / spokes; for (const r of [3, 6]) box(c, lit, x + Math.cos(a) * r - 1.5, y + Math.sin(a) * r - 1.5, 3, 3); } box(c, '#23222f', x - 2, y - 2, 4, 4);
}
function copier(c, v) { // the villain
  const { s, level, clock } = v, b = level.boss, off = s.mode === 'clear', open = !off && s.spit < 0.55 && s.mode === 'play' ? 1 - s.spit / 0.55 : 0, dir = b.dir || s.side, shut = off ? clamp(3.2 - s.modeT, 0, 3.2) : 0;
  const x = b.x + (off ? (shut < 1 && !v.calm ? Math.sin(clock * 60) * 3 : 0) : open && !v.calm ? Math.sin(clock * 50) * 1.5 : 0), y = b.y + (off && !level.goal ? Math.max(0, shut - 1) ** 2 * 260 : 0), lift = Math.round(open * 12 + (off ? 0 : Math.abs(Math.sin(clock * 3)) * 2)), ink = INKS[s.next][0];
  for (const dx of [-28, 20]) { box(c, '#14141c', x + dx, y - 8, 9, 8); box(c, '#8d8da3', x + dx + 3, y - 5, 3, 3); }
  box(c, '#14141c', x - 38, y - 46, 76, 41); box(c, '#ddd7c6', x - 36, y - 44, 72, 37); box(c, '#a49d8a', x - 36, y - 13, 72, 6); box(c, '#f4f0e4', x - 36, y - 44, 72, 3);
  if (open) box(c, ink, x - 32, y - 46 - lift, 64, lift); else if (!off) box(c, '#8dff9a', x - 32, y - 47, 64, 3);
  box(c, '#14141c', x - 38, y - 58 - lift, 76, 12); box(c, '#5d6480', x - 36, y - 56 - lift, 72, 8); box(c, '#8890ad', x - 36, y - 56 - lift, 72, 2);
  const look = clamp((s.hero.x - b.x) / 60, -2, 2);
  for (const e of [-1, 1]) {
    box(c, '#14141c', x + e * 15 - 9, y - 41, 18, 13);
    if (off && shut > 0.8) { box(c, '#59609a', x + e * 15 - 6, y - 35, 12, 2); continue; }
    box(c, off ? '#7ff' : '#ff5a4a', x + e * 15 - 7, y - 39, 14, 9); box(c, '#fff7c9', x + e * 15 - 2 + look, y - 37, 4, 5);
    for (let k = 0; k < 6; k++) box(c, '#14141c', x + e * (4 + k * 3) - 1, y - 38 - k, 4, 3);
  }
  box(c, '#14141c', x - 24, y - 25, 48, off ? 4 : 10); if (!off) for (let k = 0; k < 6; k++) box(c, '#f7f4ea', x - 22 + k * 8, y - (k % 2 ? 20 : 25), 5, 5);
  if (!off) { const wag = Math.round(Math.sin(clock * 5) * 3); box(c, '#f7f4ea', x + (dir > 0 ? 24 : -40), y - 22, 16, 3); box(c, '#f7f4ea', x + (dir > 0 ? 37 : -40), y - 22 + wag / 2, 3, 10); }
  else if (shut > 0.8 && !v.calm) for (let k = 0; k < 3; k++) box(c, '#8d8da388', x - 20 + k * 18 + Math.sin(clock * 3 + k) * 4, y - 62 - ((clock * 26 + k * 13) % 34), 6, 6);
}
function midge(c, v) {
  const { s, clock } = v, h = s.hero, y = h.y;
  if (s.mode === 'dying') { stick(c, ART.sad, h.x, y, Math.sin(clock * 14) > 0); return; }
  if (h.ladder >= 0) { stick(c, ART.climb, h.x, y, Math.floor(y / 10) % 2 === 0); return; }
  const moving = Math.abs(h.vx) > 12, a = s.mode === 'clear' ? ART.jump : h.on < 0 ? ART.jump : moving ? [ART.run1, ART.run2][Math.floor(h.x / 11) & 1] : ART.stand;
  stick(c, a, h.x, y - (s.mode === 'clear' && !v.calm ? Math.abs(Math.sin(clock * 8)) * 6 : 0) + (a === ART.run2 ? -1 : 0), h.face < 0);
  if (s.mode === 'clear') { stick(c, ART.plug, h.x + h.face * 14, y - 24); return; }
  if (h.armed > 0 && (h.armed > 2 || Math.sin(clock * 24) > -0.3)) { if (v.swing) stick(c, ART.stamp, h.x + h.face * 2, y - 31, false, 3); else { stick(c, ART.stamp, h.x + h.face * 25, y - 1, false, 3); box(c, '#ffffff99', h.x + h.face * 36, y - 6, 3, 3); box(c, '#ffffff99', h.x + h.face * 38, y - 14, 3, 3); } }
}
function paint(c, v) {
  const { s, level, clock, calm } = v, n = s.level % LEVELS.length, look = STYLE[n], bob = calm ? 0 : Math.round(Math.sin(clock * 4) * 2);
  c.save(); c.globalAlpha = 1; backdrop(c, n, clock, calm);
  if (v.shake) c.translate(Math.round(Math.sin(clock * 90) * v.shake * 5), Math.round(Math.cos(clock * 70) * v.shake * 4));
  for (const f of level.floors) if (!f.belt) girder(c, f, look.steel, clock); for (const l of level.ladders) ladder(c, l, look.rung); for (const f of level.floors) if (f.belt) girder(c, f, look.steel, s.t);
  level.plugs.forEach((p, i) => {
    box(c, '#14141c', p.x - 13, p.y - 34, 26, 34); box(c, '#f7f4ea', p.x - 11, p.y - 32, 22, 30); const out = s.plugs.includes(i);
    if (out) { box(c, '#23222f', p.x - 5, p.y - 22, 3, 6); box(c, '#23222f', p.x + 3, p.y - 22, 3, 6); } else { stick(c, ART.plug, p.x, p.y - 6); if (s.mode === 'play' && Math.sin(clock * 6) > 0) for (const e of [-1, 1]) box(c, '#ffd84a', p.x + e * 18 - 1, p.y - 24, 3, 10); }
    if (!out && level.goal) text(c, 'PULL', p.x, p.y - 45 + bob / 2, 14, '#ffd84a', 'center');
  });
  level.treats.forEach((p, i) => { if (!s.treats.includes(i)) stick(c, ART.treat, p.x, p.y - 2); });
  level.stamps.forEach((p, i) => { if (!s.stamps.includes(i)) stick(c, ART.stamp, p.x, p.y + 13 + bob, false, 3); });
  copier(c, v); for (const d of s.drums) drum(c, d, clock);
  for (const f of s.foes) stick(c, Math.floor(f.x / 7) % 2 ? ART.ball1 : ART.ball2, f.x, yAt(level.floors[f.f], f.x), f.dir < 0);
  midge(c, v);
  for (const b of v.bits) box(c, b.color, b.x, b.y, b.size, b.size); for (const w of v.words) { c.globalAlpha = clamp((1.1 - w.t) * 3, 0, 1); text(c, w.text, w.x, Math.max(50, w.y), 16, w.color, 'center'); } c.globalAlpha = 1;
  c.restore();
  box(c, '#0d0e17', 0, 0, W, 34); box(c, look.steel[1], 0, 34, W, 2);
  text(c, String(s.score).padStart(6, '0'), 10, 18, 20, '#fff', 'left', null);
  for (let i = 0; i < Math.min(4, s.lives); i++) stick(c, ART.heart, 112 + i * 21, 26); if (s.lives > 4) text(c, `+${s.lives - 4}`, 186, 18, 16, '#fff', 'left', null);
  text(c, `${s.level + 1} ${level.name}`, 335, 18, 16, look.steel[0], 'center', null);
  const low = s.bonus <= 1000 && s.mode === 'play'; text(c, `BONUS ${String(s.bonus).padStart(4, ' ')}`, W - 10, 18, 18, low && Math.sin(clock * 12) > 0 ? '#ff5a4a' : '#ffd84a', 'right', null);
  if (s.hero.armed > 0) { box(c, '#12131f', s.hero.x - 17, s.hero.y - 68, 34, 6); box(c, '#ff5a4a', s.hero.x - 16, s.hero.y - 67, Math.round(32 * s.hero.armed / ARMED), 4); }
  if (s.mode === 'ready' || s.mode === 'clear') {
    const [a, b] = s.mode === 'ready' ? [`${s.level + 1}. ${level.name}`, level.tip] : ['Switched off!', `Bonus ${s.bonus} + 500`];
    box(c, look.steel[1], 128, 214, 384, 76); box(c, '#0d0e17', 131, 217, 378, 70); text(c, a, 320, 238, 24, '#fff', 'center', null); text(c, b, 320, 267, 17, '#ffd84a', 'center', null);
  }
}

export default { id: 'climber', name: 'Pull the Plug', blurb: 'Climb up and switch off a furious photocopier.', mouse: false, keys: [['Left Right', 'run'], ['Up Down', 'ladders'], ['Space', 'jump']], create, floors: LEVELS.length };
