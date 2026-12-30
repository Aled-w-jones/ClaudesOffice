// Which look the office has. Everything that differs between looks asks `is()`, so to add one: list it here, then answer to its id
// where the building (world.js), the people (crew.js) and the boards (draw.js) are made. style.css can do the same with [data-theme].
// `about` and `look` are for the menu on the button by the door. `look` is the wall, the floor, a board, a desk and whatever glows or stands out.
export const THEMES = [
  { id: 'default', name: 'Default', about: 'The bright office, with plants, sofas and a view of the city.', look: ['#2f6a69', '#d3b98f', '#fcfefe', '#f1e3c8', '#f2b632'] },
  { id: 'dungeon', name: 'Medieval dungeon', about: 'Stone walls, torches and chalk on slate. Finished agents wait in cages.', look: ['#4d4957', '#2e2a36', '#2d2042', '#6b4424', '#ff8a2a'] },
  { id: 'fab', name: 'Fab shop', about: 'Steel benches, boiler suits and welding. Finished agents do some metalwork.', look: ['#8b9599', '#a3a8aa', '#fcfefe', '#59646b', '#f0b41e'] },
  { id: 'gaming', name: 'Gaming den', about: 'Dark mode, with a soft green glow on the desks, headsets and screens.', look: ['#151a17', '#0c0f0d', '#0f1411', '#1e2520', '#44d62c'] },
];

let now = THEMES[0];
try { now = THEMES.find(t => t.id === localStorage.getItem('office-theme')) || now; } catch { /* fine without */ }

export const theme = () => now;
export const is = id => now.id === id;
export function turnTo(t) { now = t; try { localStorage.setItem('office-theme', t.id); } catch { /* it just won't be remembered */ } }
