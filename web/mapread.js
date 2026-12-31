// Reads a downloaded map on a second thread, so the page doesn't freeze while it does. play.js starts one of these for each map and ends it afterwards.
import { readMap } from './bsp.js';

/** Every buffer inside the map, so that they are handed over instead of copied. */
function buffers(v, found = new Set()) {
  if (ArrayBuffer.isView(v)) found.add(v.buffer); else if (v instanceof ArrayBuffer) found.add(v); else if (v && typeof v === 'object') for (const k of Array.isArray(v) ? v : Object.values(v)) if (k && typeof k === 'object') buffers(k, found);
  return found;
}

onmessage = ({ data: { file, wads } }) => {
  try { const map = Object.fromEntries(Object.entries(readMap(file, { wads })).filter(([, v]) => typeof v !== 'function')); postMessage({ map }, [...buffers(map)]); }
  catch (e) { if (e.name !== 'Error') console.error(e); postMessage({ why: e.name === 'Error' ? e.message : 'The file is damaged, or it isn’t a kind of map I know.' }); } // the reader's own errors are written for people
};
