// Which look the office has. Everything that differs between looks asks `is()`, so to add one: list it here, then answer to its id
// where the building (world.js), the people (crew.js) and the boards (draw.js) are made.
export const THEMES = [{ id: 'default', name: 'Default' }, { id: 'dungeon', name: 'Medieval dungeon' }, { id: 'fab', name: 'Fab shop' }];

let now = THEMES[0];
try { now = THEMES.find(t => t.id === localStorage.getItem('office-theme')) || now; } catch { /* fine without */ }

export const theme = () => now;
export const is = id => now.id === id;
/** The one the button by the door switches to. */
export const upNext = () => THEMES[(THEMES.indexOf(now) + 1) % THEMES.length];
export function turnTo(t) { now = t; try { localStorage.setItem('office-theme', t.id); } catch { /* it just won't be remembered */ } }
