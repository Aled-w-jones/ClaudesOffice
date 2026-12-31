// How big the room is and where the boards hang. It needs nothing else, so every theme can load it first.
export const ROOM = { w: 46, d: 36, h: 6.6 };
const X = ROOM.w / 2, Z = ROOM.d / 2;
/** The way through to the corridor: the double doors everyone arrives by. `x` is their middle. */
export const DOORWAY = { x: 0, w: 2.6, h: 3.3 };

export const BOARDS = {
  kanban: { w: 15.3, h: 5.1, px: [2700, 900], at: [-14.35, 3.5, -Z + 0.09], turn: 0, name: 'Kanban' },
  team: { w: 15.3, h: 5.1, px: [2700, 900], at: [14.35, 3.5, -Z + 0.09], turn: 0, name: 'Who does what' },
  shots: { w: 11.6, h: 5.1, px: [2320, 1020], at: [0, 3.5, -Z + 0.09], turn: 0, name: 'Screenshots', behindClaude: true },
  context: { w: 11, h: 5.19, px: [2120, 1000], at: [-X + 0.09, 3.5, 11.6], turn: Math.PI / 2, name: 'C4: context' },
  containers: { w: 11, h: 5.19, px: [2120, 1000], at: [-X + 0.09, 3.5, 0], turn: Math.PI / 2, name: 'C4: containers' },
  components: { w: 11, h: 5.19, px: [2120, 1000], at: [-X + 0.09, 3.5, -11.6], turn: Math.PI / 2, name: 'C4: components' },
  messages: { w: 11, h: 5.19, px: [2120, 1000], at: [X - 0.09, 3.5, -11.6], turn: -Math.PI / 2, name: 'Messages' },
};

/** The games room, through an opening in the right-hand wall. `door` is how far along that wall the opening runs, and `top` how high it is. `x0` is the inside of its own wall, so the wall between is as thick as x0 - 23. */
export const GAMES = { x0: 23.4, x1: 39, z0: -4, z1: 17, door: [3, 10], top: 4.6 };
/** Who has which part of it: [minX, maxX, minZ, maxZ]. */
export const PITCH = {
  darts: [24, 31, -4, 0.8], // the board hangs on the wall at z = -4
  pool: [25.2, 34, 2.9, 10.1], // the table, with room to walk round it
  basketball: [24, 34.6, 10.6, 17], // the hoop hangs on the wall at z = 17
  curling: [35.3, 38.7, -3.8, 16.8], // one sheet of ice, played from the z = 16.8 end towards -z
};
/** Where the coffee machine stands: against the front wall, near the lounge table, facing into the room. */
export const COFFEE = { x: 16.4, z: Z - 0.45, turn: Math.PI };
