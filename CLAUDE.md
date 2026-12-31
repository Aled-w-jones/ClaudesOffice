# Claude's Office

A 3D office that shows the user what their Claude Code sessions are doing, live. It is a Claude Code plugin (hooks that report each step) plus a small local server and web page. It runs on the user's own computer only.

## If the user asks you to hook in

1. If all you have is a git URL, clone it somewhere permanent first. The plugin runs from this folder, so a temporary folder would break it later.
2. From this folder, run `node office.mjs hook-in`. It needs Node 18.17 or newer. It installs the plugin for this user, opens the office at http://localhost:4777 and is safe to run twice.
3. This session is hooked in from then on, and so is every later session on this computer. If nothing appears after your next step, ask the user to type `/reload-plugins`.
4. Draw a first C4 map of the project you are working in (not this folder), unless it already has `.office/c4.json`. The user has made this part of hooking in, because every agent you start is given the map. Use the "First map" part of the `claudes-office:c4` skill, or read `skills/c4/SKILL.md` here if the skill isn't loaded yet. About five tool calls is enough.
5. Ask the user once whether they want your task list switched on, because it fills the Kanban's To do column. Newer models have it off, and it uses some extra tokens. If they say yes, run `node office.mjs tasks on`. It edits `~/.claude/settings.json`, keeps a backup beside it, and applies to new sessions.

After that, carry on with the user's work. The hooks do the reporting, so don't describe your steps for the office's benefit.

- Work alone unless the user says "swarm it" or asks for several agents.
- When you start agents, give each a short, specific description. It becomes the job title on that agent's desk and decides its department.
- For the C4 whiteboards, use the `claudes-office:c4` skill. It writes `.office/c4.json` in the project being worked on, not here.

This only works for sessions on the user's own computer. If you are running in the cloud, even in the desktop app, don't install anything. Tell the user to open a terminal in this folder on their computer and run `node office.mjs hook-in`, and that your own session won't appear.

## If the user asks you to change the office

| Where | What |
| --- | --- |
| `hooks/hooks.json` | Which events are reported, and the one place the port is set |
| `hooks/wake.mjs` | Runs at session start and before each prompt. Opens the office if it's closed, and says which process the session runs in |
| `hooks/listen.mjs` | Waits in the background while Claude is idle, so a message from the speech bubble can wake him |
| `mods/office-link/` | A mod that passes on the user's words and usage limits. A separate plugin: README.md says how to switch it on |
| `server/state.mjs` | Turns events into sessions, agents, cards and messages |
| `server/open.mjs` | Works out which chats are really open, so floors of closed ones leave the list. It reads Claude Code's own list in `~/.claude/sessions`, but never the `.key` files there, which hold secrets |
| `server/describe.mjs` | Turns a tool call into plain words, hides secrets, picks departments |
| `server/c4.mjs` | Reads and checks `.office/c4.json`, or sketches one from folders |
| `server/shots.mjs` | Spots screenshots in what an agent opened or made, and keeps copies for the wall. Also keeps the ones the user adds to a message |
| `server/letters.mjs` | Reads what Claude told you, itself and its agents from the session's transcript |
| `server/demo.mjs` | The pretend session |
| `server/chat.mjs` | The Consultant: his chats, and handing a finished plan to a session |
| `server/claude.mjs` | Finds and starts the installed Claude program, for the two below |
| `server/board.mjs` | The drawing board: one master board for ideas and projects, and one or more boards in each project. Keeps them in the office's data folder, one file per board, has notes sorted, makes and undoes simple updates, and sends tasks to sessions |
| `server/sorter.mjs` | What the sorter is told, and the checks on what he answers. New tasks, drops and tidying are only ever suggestions |
| `server/create.mjs` | Turns an idea on the master board into a project: folder, brief, git, its own board, and a floor opened in VS Code. The idea stays on the master with a link, and its tasks move to the project's board, which is saved first. Only a click on the page may start it, it never touches a folder that exists, and no path goes into a command |
| `server/vscode.mjs` | Finds VS Code, opens a project in it and then Claude Code. Only a click on the page may ask, by board or floor, never by path. No shell, and VS Code's own questions are left to the user. A floor with no session yet is in `office.waiting`, apart from `office.sessions`, so nothing can be sent to it. Claude Code in VS Code only reports once the user sends a message |
| `server/bin.mjs` | Moves a project's folder to the Recycle Bin for `scrap` in `server/create.mjs`, and tells one folder from another. Never for good, and only a folder that is still the very one the office made, by its file id in `made-folders.json`. The page names an idea, never a path. Tests use a pretend bin |
| `server/look.mjs` | All the Consultant can do: list, search and read files in open projects, and read the drawing boards. It must never write, run anything, follow a link out of a project or open a private file |
| `server/maps.mjs` | Lists community maps from GameBanana, installs them and serves them. Every download is treated as hostile: size limits, only map and texture files taken out, nothing ever run |
| `server/scenery.mjs` | Fetches photographs for outside the windows from Poly Haven, only when the user picks one and only those listed in `web/views.js`, and keeps them |
| `web/views.js`, `web/scenery.js` | The list of real views, and the glass that shows one. Look at a photograph before you list it, and set which way it faces |
| `web/world.js` | The building, desks and board positions |
| `web/theme.js` | The list of themes and which one is on. The button by the door opens a menu made from this list. Everything that looks different asks `is('dungeon')`, `is('fab')` or `is('gaming')` |
| `web/dungeon.js` | The medieval dungeon's stone, torches, candles, barrels and cages, and where finished agents stand in them |
| `web/costumes.js` | The dungeon's potato sacks and chains, and Claude's robe, beard and crown of fire |
| `web/fabshop.js` | The fab shop's benches, machines, motorcycle parts and roof lights, and where finished agents stand to work |
| `web/overalls.js` | The fab shop's boiler suits, goggles and welding mask, and how each metalworking job moves |
| `web/gaming.js` | The gaming den's floor, walls, lights, PCs, chairs, arcade machines and headsets. Its dark menus are at the end of `web/style.css`, under `[data-theme="gaming"]` |
| `web/room.js` | How big the rooms are, where the boards hang and the double doors are, and which patch of the games room each game has |
| `web/gamesroom.js` | The games room's walls, floor and opening. It builds the four games and whatever `web/sports/decor.js` adds |
| `web/sports/sports.js` | Runs the game you are playing: your mark, your clicks and keys, and the score card. Every game answers to the same few calls, listed at the top |
| `web/sports/kit.js` | What the games share: aiming, best scores, the line of text, and each theme's colours |
| `web/sports/darts.js`, `pool.js`, `basketball.js`, `curling.js` | The games, one file each |
| `web/sports/decor.js` | The games room's lamps, sign, windows and seats in each theme |
| `web/coffee.js` | The coffee machine by the lounge |
| `web/chair.js` | Claude's gaming chair, which takes the throne's place in the gaming den |
| `web/merge.js` | Joins scenery that never moves, so the dungeon is quicker to draw |
| `web/crew.js` | The balls, their papers and the letters |
| `web/pastimes.js` | What people do when they aren't working: begging for tokens, phones, face masks, cold drinks |
| `web/draw.js` | Everything drawn on papers, boards, the speech bubble and the usage clock |
| `web/layout.js` | Where boxes and lines go on the C4 boards |
| `web/talk.js` | The box you type to Claude in, with any screenshots, and the subtitles |
| `web/doorway.js` | The double doors to the corridor, and when they open. What is behind them is only drawn, and its games only loaded, once they do |
| `web/annex.js` | The corridor and the Consultant's room |
| `web/suit.js` | The Consultant's suit, cut for each theme, and his glasses, monocle, hard hat or headset. `HEAD` and `STOOL` say how high he sits |
| `web/breakroom.js` | The break room, and where its arcade machine and big screen are |
| `web/arcade.js` | The arcade machine: menu, zooming in, sound, best scores and saved games, kept in the browser |
| `web/games/` | The arcade machine's games, one file each. Each is only rules and drawing: `index.js` lists them, and `test/` has a bot play each one |
| `web/tv.js` | The big screen. Shows Stremio's own web page in a frame behind the 3D picture, which has a hole cut in it. The frame is another site: keep it sandboxed and away from the office |
| `web/chat.js` | The Consultant's chat window |
| `web/board.js` | The drawing board's window: the master board, and each project's boards. The board on the Consultant's wall shows the master. Not the Kanban, which shows what a session is doing now |
| `web/mover.js` | Counter-Strike's movement rules, for the built-in and downloaded maps |
| `web/loading.js` | The endless white room behind the Bunnyhop and Surf doors: the big screen, and a portal for each map you have. It has the camera while you're in it, as `web/play.js` does in a map |
| `web/maps.js` | The map browser that opens from the big screen in the white room. One window, showing one kind of map at a time |
| `web/bsp.js`, `web/wad.js`, `web/mapread.js` | Read Counter-Strike 1.6 maps and their textures, in a worker so the page never freezes |
| `web/entities.js` | What the things in a downloaded map do: falling blocks, teleports, doors, buttons, pushes, ladders |
| `web/mapmesh.js` | Draws a downloaded map |
| `web/play.js` | Runs a map: drawing, clock, checkpoints, speed |
| `web/bhop.js`, `web/surf.js` | The bunnyhop and surf maps. Their tests have bots play them, so run `npm test` after changing one |
| `web/panel.js`, `web/walk.js`, `web/main.js` | Corner card and reader, controls, and the loop that ties it together |

- There is no build step and there are no dependencies. Keep it that way: `web/vendor/three.min.js` is the whole of three.js in one file.
- Changes in `web/` show up after a browser refresh. After changing `server/` or `hooks/`, raise the version in `.claude-plugin/plugin.json` (and to match, in `package.json` and at the top of `README.md`): the next prompt in any session swaps the running office for the new one, and open pages reload. Sessions that are already open only notice new hooks after `/reload-plugins`. While you work on it, `node office.mjs stop` then `node office.mjs` does the same.
- A hook must never slow a session. `wake.mjs` always exits 0, and the server answers at once. The one time the office holds a session back is `onStop` in `server/state.mjs`, once, for the first C4 map. It leaves scripts (`claude -p`) alone, because holding one back would replace its answer. A turn also carries on if the user typed something in the speech bubble that Claude hasn't seen yet.
- What the user types in the speech bubble reaches Claude, so `POST /api/say` only takes it from the office's own page. Keep it that way. Pass the words on exactly as typed, and never dress up anything else as the user. The same goes for `POST /api/chat` and `POST /api/board`. A task from the drawing board always says that the office passed it on, and who wrote what. Only the user marks a task as done. A plan from the Consultant's room always says that Claude wrote it and the user asked for it to be passed on.
- Community maps belong to the people who made them. Never put one in this repo, and keep the credit and the link to its page. Tests build their own tiny maps.
- Text from sessions is untrusted. Draw it on a canvas or add it with `textContent`, never as HTML.
- Run `npm test` after changing anything in `server/`. Use `node office.mjs demo` to see a busy floor without spending tokens.
