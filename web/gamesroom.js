// The games room built onto the right-hand side of the office: its walls, floor and the opening you walk through. What goes in it is in sports/.
import * as THREE from './vendor/three.min.js';
import basketball from './sports/basketball.js';
import curling from './sports/curling.js';
import darts from './sports/darts.js';
import { decorate } from './sports/decor.js';
import { look } from './sports/kit.js';
import pool from './sports/pool.js';
import { GAMES, ROOM } from './room.js';

const X = ROOM.w / 2, { x0, x1, z0, z1, door, top } = GAMES, H = ROOM.h;

/** Part of a wall, from a to b along it and from y0 to y1 up it, with the wall's own pattern carrying on across the gaps. */
export function stretch(a, b, y0, y1) {
  const g = new THREE.PlaneGeometry(b - a, y1 - y0), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, (a + (b - a) * uv.getX(i)) / 7, (y0 + (y1 - y0) * uv.getY(i)) / H); return g;
}

/** The office's right-hand wall, with the opening left out of it. */
export function openWall(add, wall, trim) {
  const Z = ROOM.d / 2; for (const [a, b, y0, y1] of [[-Z, door[0], 0, H], [door[1], Z, 0, H], [door[0], door[1], top, H]]) add(stretch(a, b, y0, y1), wall, X, (y0 + y1) / 2, (a + b) / 2, { ry: -Math.PI / 2, cast: false });
  for (const [a, b] of [[-Z, door[0]], [door[1], Z]]) add(new THREE.PlaneGeometry(b - a, 0.32), trim, X - 0.04, 0.16, (a + b) / 2, { ry: -Math.PI / 2, cast: false });
}

/** `make` has the office's own materials and helpers, so this room matches. Gives back the games, what you can click, and what has to move. */
export function buildGames(scene, { add, copies, blocks, overhead, floor, wall, trim, ceiling, frame, window_ }) {
  const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  add(floor(w + x0 - X, d), floor.material, (X + x1) / 2, 0, cz, { rx: -Math.PI / 2, cast: false }); add(new THREE.PlaneGeometry(w, d), ceiling, cx, H, cz, { rx: Math.PI / 2, cast: false });
  const sides = [[x0, x1, 0, H, cx, z0, 0], [x0, x1, 0, H, cx, z1, Math.PI], [z0, z1, 0, H, x1, cz, -Math.PI / 2], [z0, door[0], 0, H, x0, (z0 + door[0]) / 2, Math.PI / 2], [door[1], z1, 0, H, x0, (door[1] + z1) / 2, Math.PI / 2], [door[0], door[1], top, H, x0, (door[0] + door[1]) / 2, Math.PI / 2]];
  for (const [a, b, y0, y1, x, z, ry] of sides) { add(stretch(a, b, y0, y1), wall, x, (y0 + y1) / 2, z, { ry, cast: false }); if (!y0) add(new THREE.PlaneGeometry(b - a, 0.32), trim, x + Math.sin(ry) * 0.04, 0.16, z + Math.cos(ry) * 0.04, { ry, cast: false }); }
  // the frame round the opening, which hides the thickness of the wall
  const deep = x0 - X + 0.16, mid = (X + x0) / 2; for (const z of door) add(new THREE.BoxGeometry(deep, top + 0.12, 0.24), frame, mid, (top + 0.12) / 2, z); add(new THREE.BoxGeometry(deep, 0.24, door[1] - door[0] + 0.24), frame, mid, top + 0.06, (door[0] + door[1]) / 2);
  const Z = ROOM.d / 2; blocks.push([X - 0.28, x0 + 0.28, -Z, door[0] + 0.12], [X - 0.28, x0 + 0.28, door[1] - 0.12, Z], [X, x1 + 1, -Z - 1, z0 + 0.4], [X, x1 + 1, z1 - 0.4, Z + 1]);

  const kit = { scene, add, copies, blocks, overhead, look: look(), frame, window_ }, moves = decorate(kit), games = {};
  for (const g of [darts, pool, basketball, curling]) { const made = g.build(kit); games[g.id] = Object.assign(made, { id: g.id, name: g.name, keys: g.keys }); for (const t of made.targets) t.userData.open = { type: 'game', id: g.id }; }
  const M = 0.72, areas = [[X - 1.6, x0 + 1.4, door[0] + 0.3, door[1] - 0.3, top], [x0 + 0.6, x1 - 0.6, z0 + M, z1 - M, H]]; // where you can walk, for walk.js
  return { areas, games, targets: Object.values(games).flatMap(g => g.targets), flicker: t => moves.flicker?.(t) };
}
