// How big the room is and where the boards hang. It needs nothing else, so every theme can load it first.
export const ROOM = { w: 46, d: 36, h: 6.6 };
const X = ROOM.w / 2, Z = ROOM.d / 2;
/** The way through to the corridor: a gap in the wall with the lift. `x` is its middle. */
export const DOORWAY = { x: -6.9, w: 2.6, h: 3.3 };

export const BOARDS = {
  kanban: { w: 15.3, h: 5.1, px: [2700, 900], at: [-14.35, 3.5, -Z + 0.09], turn: 0, name: 'Kanban' },
  team: { w: 15.3, h: 5.1, px: [2700, 900], at: [14.35, 3.5, -Z + 0.09], turn: 0, name: 'Who does what' },
  shots: { w: 11.6, h: 5.1, px: [2320, 1020], at: [0, 3.5, -Z + 0.09], turn: 0, name: 'Screenshots', behindClaude: true },
  context: { w: 11, h: 5.19, px: [2120, 1000], at: [-X + 0.09, 3.5, 11.6], turn: Math.PI / 2, name: 'C4: context' },
  containers: { w: 11, h: 5.19, px: [2120, 1000], at: [-X + 0.09, 3.5, 0], turn: Math.PI / 2, name: 'C4: containers' },
  components: { w: 11, h: 5.19, px: [2120, 1000], at: [-X + 0.09, 3.5, -11.6], turn: Math.PI / 2, name: 'C4: components' },
  messages: { w: 11, h: 5.19, px: [2120, 1000], at: [X - 0.09, 3.5, -11.6], turn: -Math.PI / 2, name: 'Messages' },
};
