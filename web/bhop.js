// The bunnyhop map: eight stages in a row, each its own colour, each ending on a long pad with a checkpoint. No three.js in here, so test/bhop.test.mjs can play it.
// A plain running jump crosses about 5 m of thin air. After that you need speed, which comes from strafing: about 1.5 m/s a hop for someone who's learning.
import { hull } from './mover.js';

const THICK = 1, SAFE = 5, ALONG = 1; // how thick a pad is, how far below it you're put back, and how far in from its edge a checkpoint starts
const RUNUP = { long: 14, wide: 8 }, many = (n, f) => Array.from({ length: n }, (_, i) => f(i));

// Each pad is { long, wide, gap: the air before it, up: how much higher it is, turn: how far the course bends left on the way, side: how far right of the middle it sits }.
const PLAN = [
  { name: 'Running jumps', color: '#6fbf73', first: { long: 12, wide: 9 }, pads: [1.6, 1.8, 2, 2.2, 2.4].map(gap => ({ gap, long: 9.44 - gap, wide: 9 })) }, // two plain hops to a pad, so just holding W and Space keeps time
  { name: 'Pick up speed', color: '#5aa9e6', first: { gap: 2.4 }, pads: [...[5.4, 5.6, 5.8, 6].map(pitch => ({ gap: pitch - 3.4, long: 3.4, wide: 5 })), { gap: 2.4, long: 22, wide: 10 }, { gap: 7, long: 14, wide: 12, up: -2 }] }, // the last gap is too wide for a plain running jump
  { name: 'The bend', color: '#f2b447', pads: many(8, i => ({ gap: 2.2 + i * 0.1, long: 5, wide: 6, turn: Math.PI / 8 })) },
  { name: 'Up and down', color: '#c77dd6', pads: [{ gap: 1.6, up: 0.6 }, { gap: 1.6, up: 0.6 }, { gap: 1.8, up: 0.6 }, { gap: 4, up: -2.4 }, { gap: 1.8, up: 0.6 }, { gap: 1.8, up: 0.6 }, { gap: 4.5, up: -2.4 }].map(p => ({ long: 4.2, wide: 5, ...p })) },
  { name: 'Thin blocks', color: '#ef7d6b', pads: many(7, i => ({ gap: 2.4 + i * 0.1, long: 4.6, wide: 3 })) },
  { name: 'Zig-zag', color: '#4fc3b5', pads: many(8, i => ({ gap: 1.4 + i * 0.1, long: 5, wide: 5.4, side: i % 2 ? -1.8 : 1.8 })) },
  { name: 'Flat out', color: '#f08a3c', first: { long: 40, wide: 14 }, pads: [{ gap: 8 }, { gap: 8.8 }].map(p => ({ long: 26, wide: 14, up: -4, ...p })) }, // each leap is downhill, so you're in the air for longer
  { name: 'Down the steps', color: '#8f9bea', first: { long: 20, wide: 14, up: -4, gap: 9.6 }, pads: [6.6, 7, 7.4, 7.8, 8.2, 8.6].map(pitch => ({ gap: pitch - 5, long: 5, wide: 4.5, up: -1 })) },
];
const END = { gap: 3, up: -1, long: 16, wide: 10, color: '#ffd34d', glow: true };

/** Every pad in the order you meet them: { x, y, z: the middle of its top, yaw, long, wide, stage, first: whether it's where its stage begins }. */
export const pads = [];
let at = { x: 0, y: 0, z: 0, yaw: 0, long: 0 };
const lay = ({ gap = 3, long, wide, up = 0, turn = 0, side = 0, color, glow }, stage, first = false) => {
  const far = at.long / 2 + gap + long / 2, way = at.yaw + turn / 2; at = { x: at.x - Math.sin(way) * far, y: at.y + up, z: at.z - Math.cos(way) * far, yaw: at.yaw + turn, long };
  pads.push({ ...at, x: at.x + Math.cos(at.yaw) * side, z: at.z - Math.sin(at.yaw) * side, wide, stage, first, look: glow ? { color, glow } : { color } });
};
PLAN.forEach(({ color, first, pads: some }, i) => { lay({ ...RUNUP, ...first, color }, i, true); some.forEach(p => lay({ ...p, color }, i)); });
lay(END, PLAN.length, true);
export const stages = PLAN.map(p => p.name);

/** A spot on a pad: `along` metres forward of its middle and `right` metres to the right. */
export const spot = (p, along, right = 0, up = 0) => [p.x - Math.sin(p.yaw) * along + Math.cos(p.yaw) * right, p.y + up, p.z - Math.cos(p.yaw) * along - Math.sin(p.yaw) * right];
const solid = p => hull([-1, 1].flatMap(a => [-1, 1].flatMap(b => [0, -THICK].map(up => spot(p, a * p.long / 2, b * p.wide / 2, up)))), p.look);
const around = (p, from, to, half, low, high) => { const c = [[from, -half], [from, half], [to, -half], [to, half]].map(([a, b]) => spot(p, a, b)), s = i => c.map(q => q[i]); return { min: [Math.min(...s(0)), p.y + low, Math.min(...s(2))], max: [Math.max(...s(0)), p.y + high, Math.max(...s(2))] }; };
const back = p => ({ pos: spot(p, 1.5 - p.long / 2, 0, 0.02), yaw: p.yaw }); // near the rear, so there's room to run
const gates = pads.filter(p => p.first), fall = pads.map((p, i) => ({ type: 'fall', ...around(p, -p.long / 2 - 8, p.long / 2 + 8, p.wide / 2 + 8, Math.min(0, (pads[i + 1]?.y ?? p.y) - p.y) - SAFE - 3, Math.min(0, (pads[i + 1]?.y ?? p.y) - p.y) - SAFE) }));

export default {
  id: 'bhop', name: 'Bunnyhop', air: 1000, sky: '#aac6d8',
  help: ['Run with W, then hold Space to keep hopping', 'In the air, let go of W. Hold A and turn left, then D and turn right: that makes you faster', 'S in the air stops you dead', 'Fall and you go back to the last checkpoint'],
  start: back(gates[0]),
  blocks: pads.map(solid),
  zones: [
    { type: 'start', ...around(gates[0], -gates[0].long / 2 - 1, -gates[0].long / 2 + 4, 6, -0.2, 6) },
    ...gates.slice(1).map((p, i, all) => ({ type: i === all.length - 1 ? 'finish' : 'checkpoint', ...around(p, -p.long / 2 + ALONG, -p.long / 2 + ALONG + 5, p.wide / 2 + 4, -0.2, 14), ...(i < all.length - 1 && { back: back(p) }) })),
    ...fall,
  ],
  floor: Math.min(...pads.map(p => p.y)) - 12,
};
