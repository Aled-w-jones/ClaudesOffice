// The break room's big screen: is Stremio laid exactly over the screen on the wall, and is it kept shut in its frame?
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from '../web/vendor/three.min.js';
import { ALLOW, HOME, SANDBOX, lay } from '../web/tv.js';

const flat = { w: 5, h: 2.8125 }, size = { W: 1280, H: 720 }, wide = 1500, high = 850;
function scene(x, z, yaw, pitch = 0) {
  const camera = new THREE.PerspectiveCamera(62, wide / high, 0.08, 400); camera.rotation.order = 'YXZ'; camera.position.set(x, 2, z); camera.rotation.set(pitch, yaw, 0); camera.updateProjectionMatrix();
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(flat.w, flat.h)); mesh.position.set(1, 2.4, -3); mesh.rotation.y = 0.2; return { camera, mesh };
}
/** Where the browser would draw a point of the page. */
const drawn = (css, x, y) => { const m = css.slice(9, -1).split(',').map(Number), d = m[3] * x + m[7] * y + m[15]; return [(m[0] * x + m[4] * y + m[12]) / d, (m[1] * x + m[5] * y + m[13]) / d]; };

test('the page lies exactly over the screen, from any side', () => {
  for (const [x, z, yaw, pitch] of [[1, 3, 0, 0], [5, 2, 0.7, 0.1], [-3, 1, -0.8, -0.2]]) {
    const { camera, mesh } = scene(x, z, yaw, pitch), at = lay(camera, mesh, flat, size, wide, high); assert.ok(at, 'in view');
    for (const [px, py] of [[0, 0], [1280, 0], [1280, 720], [0, 720], [400, 500]]) {
      const p = new THREE.Vector3((px / 1280 - 0.5) * flat.w, (0.5 - py / 720) * flat.h, 0).applyMatrix4(mesh.matrixWorld).project(camera), [sx, sy] = drawn(at.css, px, py);
      assert.ok(Math.abs(sx - (p.x + 1) * wide / 2) < 0.01 && Math.abs(sy - (1 - p.y) * high / 2) < 0.01, `${px},${py}`);
    }
  }
});

test('it is hidden when you face away, stand behind it or look past it', () => {
  for (const [x, z, yaw] of [[1, 3, Math.PI], [1, -8, Math.PI], [1, 3, 2]]) { const { camera, mesh } = scene(x, z, yaw); assert.equal(lay(camera, mesh, flat, size, wide, high), null); }
});

test('Stremio stays in its frame', () => {
  assert.equal(new URL(HOME).origin, 'http://127.0.0.1:11470');
  assert.doesNotMatch(SANDBOX, /top-navigation|modals|downloads|pointer-lock/);
  assert.doesNotMatch(ALLOW, /\*|'src'|localhost|camera|microphone|clipboard|geolocation/);
  for (const part of ALLOW.split('; ')) assert.match(part, /^[a-z-]+ http:\/\/127\.0\.0\.1:11470 https:\/\/app\.strem\.io https:\/\/web\.stremio\.com$/);
});
