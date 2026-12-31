// The surf map: seven stages of long ramps, each its own colour. No three.js in here, so the test can surf it too.
// It is laid out along the line a good run takes: `at` is where you'd be, halfway up a ramp's face, and every piece moves it on.
import { box, hull } from './mover.js';

const WIDE = 10, SLOPE = 52 * Math.PI / 180, TALL = WIDE * Math.tan(SLOPE), RAD = Math.PI / 180; // half a ramp's width, and its height
const LEFT = -1, RIGHT = 1; // which side of you the ramp is on: hold A for left, D for right
const blocks = [], zones = [], stages = [];
let at = [0, 0, 0], yaw = 0, stage = null;

const ahead = (p, y, d, side = 0, up = 0) => [p[0] - Math.sin(y) * d + Math.cos(y) * side, p[1] + up, p[2] - Math.cos(y) * d - Math.sin(y) * side];
/** A box round some points, grown sideways by `more`, from y0 to y1. */
const round = (points, more, y0, y1) => ({ min: [Math.min(...points.map(p => p[0])) - more, y0, Math.min(...points.map(p => p[2])) - more], max: [Math.max(...points.map(p => p[0])) + more, y1, Math.max(...points.map(p => p[2])) + more] });

/** Nothing to stand on for `far` metres, coming down by `drop`. `over` moves the line to the right. */
const gap = (far, drop, over = 0) => { at = ahead(at, yaw, far, over, -drop); };

/**
 * A ramp on one side of the line. Each part is [length, degrees downhill, degrees it turns left].
 * Every piece sits 5 mm below the one before: were they level, rounding could stop you dead against the hidden end of the next one. */
function ramp(side, ...parts) {
  const steps = parts.flatMap(([long, down, turn = 0]) => { const n = Math.max(1, Math.ceil(Math.abs(turn) / 4)); return Array.from({ length: n }, () => ({ long: long / n, down: down * RAD, turn: turn * RAD / n })); });
  const line = [at], rings = [], ring = (y, bend) => { const wide = WIDE / Math.cos(bend / 2), mid = side * wide / 2; rings.push([ahead(at, y, 0, mid - wide, -TALL / 2), ahead(at, y, 0, mid, TALL / 2), ahead(at, y, 0, mid + wide, -TALL / 2)]); };
  steps.forEach((s, i) => { const was = steps[i - 1], bend = was ? (was.turn + s.turn) / 2 : s.turn / 2; if (!was) { ring(yaw, 0); yaw += bend; } else { ring(yaw + bend / 2, bend); yaw += bend; } at = ahead(at, yaw, s.long * Math.cos(s.down), 0, -s.long * Math.sin(s.down)); line.push(at); });
  yaw += steps.at(-1).turn / 2; ring(yaw, 0);
  for (let i = 0; i < steps.length; i++) blocks.push(hull([...rings[i], ...rings[i + 1]].map(p => [p[0], p[1] - i * 0.005, p[2]]), { color: stage.colors[steps.length > 3 ? i % 2 : 0] }));
  stage.ramps.push({ side, line, yaw });
}

/** A floor to land on and set off from. The line leaves from the middle of its far edge. */
function floor(long, wide, color, type) {
  const near = [ahead(at, yaw, 0, -wide / 2), ahead(at, yaw, 0, wide / 2)], far = [ahead(at, yaw, long, -wide / 2), ahead(at, yaw, long, wide / 2)], y = at[1], a = round([...near, ...far], 0, y - 1.5, y);
  blocks.push(box(...a.min, ...a.max, { color }));
  // A checkpoint is as tall as you can fly. Pass below or beside it and you've fallen, so there is no way round.
  const slice = (from, to, low, high) => { const b = round([ahead(at, yaw, 1, from), ahead(at, yaw, long - 1.5, to)], 0, y + low, y + high); return { min: b.min, max: b.max }; }, out = wide / 2 + 5, back = { pos: ahead(at, yaw, long - 7, 0, 0.05), yaw };
  if (type) zones.push({ type, ...slice(-out, out, -0.5, 90), ...(type === 'finish' ? {} : { back }) });
  zones.push({ type: 'fall', ...slice(-80, 80, -60, -4) }, { type: 'fall', ...slice(-80, -out, -4, 90) }, { type: 'fall', ...slice(out, 80, -4, 90) });
  at = ahead(at, yaw, long); return { y, back, edge: at, yaw };
}

/** One stage: from the floor you are on, over its ramps, to the next floor. */
function make(name, colors, build, { land = 40, last = false } = {}) {
  stage = { name, colors, ramps: [], from: stage ? stage.to : floor(16, 20, '#d9dee3', 'start') };
  const e = stage.from, lane = round([ahead(e.edge, e.yaw, -9, -1.5), ahead(e.edge, e.yaw, 0, 1.5)], 0, e.y, e.y + 0.02); blocks.push(box(...lane.min, ...lane.max, { color: colors[0] })); // a painted strip to run along: the ridge of the ramp shows over the edge beside it
  build();
  gap(4, 8.5); const low = at[1]; stage.to = floor(land, 28, last ? '#f4d35e' : '#d9dee3', last ? 'finish' : 'checkpoint'); stages.push(stage);
  for (const r of stage.ramps) for (let i = 0; i < r.line.length; i += 6) zones.push({ type: 'fall', ...round(r.line.slice(i, i + 7), 26, low - 60, low - 5) });
}

make('First slide', ['#4d9de0', '#3b86c4'], () => {
  gap(0.5, 4.6); ramp(LEFT, [18, 26], [62, 6]);
  gap(7, 7.5); ramp(LEFT, [70, 5]);
});
make('Side to side', ['#3bb273', '#2f9960'], () => {
  gap(0.5, 4.6); ramp(RIGHT, [18, 26], [42, 7]);
  gap(7, 8.5); ramp(LEFT, [55, 6]);
  gap(8, 8.5); ramp(RIGHT, [60, 5]);
});
make('The bend', ['#e8833a', '#d06f28'], () => {
  gap(0.5, 4.6); ramp(RIGHT, [18, 26], [30, 6], [90, 3, 90], [35, 6]);
  gap(8, 8.5); ramp(LEFT, [60, 5]);
});
make('Long jumps', ['#9b6dd6', '#8457c0'], () => {
  gap(0.5, 4.6); ramp(LEFT, [20, 30], [45, 8]);
  gap(15, 11); ramp(RIGHT, [55, 5]);
  gap(20, 13); ramp(LEFT, [65, 5]);
});
make('Snake', ['#e15554', '#c94443'], () => {
  gap(0.5, 4.6); ramp(LEFT, [20, 28], [22, 6], [95, 2, -90], [25, 6]);
  gap(8, 8.5); ramp(RIGHT, [20, 5], [55, 3, 40], [20, 5]);
  gap(8, 8.5); ramp(LEFT, [20, 5], [55, 3, -40], [25, 5]);
});
make('The drop', ['#2ab7ca', '#1f9dae'], () => {
  gap(0.5, 4.6); ramp(RIGHT, [12, 28], [22, 42], [9, 34], [9, 25], [9, 15], [45, 5]);
  gap(26, 15); ramp(LEFT, [90, 4]);
}, { land: 46 });
make('Last run', ['#f25f9c', '#d94a86'], () => {
  gap(0.5, 4.6); ramp(LEFT, [20, 30], [40, 7]);
  gap(11, 11.5); ramp(RIGHT, [55, 4]);
  gap(12, 11.5); ramp(LEFT, [20, 4], [70, 2, -45], [25, 4]);
  gap(12, 11.5); ramp(RIGHT, [20, 4], [70, 2, 45], [40, 4]);
}, { land: 50, last: true });

export default {
  id: 'surf', name: 'Surf', air: 150, sky: '#b9d3e6',
  help: ['Walk off the edge, let go of W and land on the side of the ramp', 'Ramp on your left: hold A. Ramp on your right: hold D', 'Steer with the mouse: look along the ramp, a little up it to climb, a little away to drop', 'In the air between ramps, look at the next one and swap keys if it is on your other side'],
  start: { pos: [0, 0.05, -5], yaw: 0 },
  blocks, zones, floor: at[1] - 70,
  stages, // the line through each stage, for the test's surfer
};
