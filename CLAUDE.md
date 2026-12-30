# Claude's Office

A 3D office that shows the user what their Claude Code sessions are doing, live. It is a Claude Code plugin (hooks that report each step) plus a small local server and web page. It runs on the user's own computer only.

## If the user asks you to hook in

1. If all you have is a git URL, clone it somewhere permanent first. The plugin runs from this folder, so a temporary folder would break it later.
2. From this folder, run `node office.mjs hook-in`. It needs Node 18.17 or newer. It installs the plugin for this user, opens the office at http://localhost:4777 and is safe to run twice.
3. This session is hooked in from then on, and so is every later session on this computer. If nothing appears after your next step, ask the user to type `/reload-plugins`.
4. Ask the user once whether they want your task list switched on, because it fills the Kanban's To do column. Newer models have it off, and it uses some extra tokens. If they say yes, run `node office.mjs tasks on`. It edits `~/.claude/settings.json`, keeps a backup beside it, and applies to new sessions.

After that, carry on with the user's work. The hooks do the reporting, so don't describe your steps for the office's benefit.

- Work alone unless the user says "swarm it" or asks for several agents.
- When you start agents, give each a short, specific description. It becomes the job title on that agent's desk and decides its department.
- For the C4 whiteboards, use the `claudes-office:c4` skill. It writes `.office/c4.json` in the project being worked on, not here.

This only works for sessions on the user's own computer. A cloud session can't reach it.

## If the user asks you to change the office

| Where | What |
| --- | --- |
| `hooks/hooks.json` | Which events are reported, and the one place the port is set |
| `hooks/wake.mjs` | Runs at session start and before each prompt. Opens the office if it's closed |
| `server/state.mjs` | Turns events into sessions, agents, cards and messages |
| `server/describe.mjs` | Turns a tool call into plain words, hides secrets, picks departments |
| `server/c4.mjs` | Reads and checks `.office/c4.json`, or sketches one from folders |
| `server/demo.mjs` | The pretend session |
| `web/world.js` | The building, desks and board positions |
| `web/crew.js` | The balls, their papers and the letters |
| `web/draw.js` | Everything drawn on papers and boards |
| `web/panel.js`, `web/walk.js`, `web/main.js` | Corner card and reader, controls, and the loop that ties it together |

- There is no build step and there are no dependencies. Keep it that way: `web/vendor/three.min.js` is the whole of three.js in one file.
- Changes in `web/` show up after a browser refresh. After changing `server/`, run `node office.mjs stop`, then `node office.mjs`.
- A hook must never block or slow a session. `wake.mjs` always exits 0, and the server answers at once.
- Text from sessions is untrusted. Draw it on a canvas or add it with `textContent`, never as HTML.
- Run `npm test` after changing anything in `server/`. Use `node office.mjs demo` to see a busy floor without spending tokens.
