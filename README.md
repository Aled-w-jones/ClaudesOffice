# Claude's Office

Walk round a 3D office and see what every Claude Code session on your computer is doing right now.

- **Claude** sits on the stage, with your request and its current step on a big sheet of paper.
- **Agents** arrive when Claude starts them, sit in a department that suits their job, and show their own work on their own paper.
- **The walls** hold a Kanban, three C4 whiteboards, a staff board and the messages between Claude and its agents.
- **Each session** gets its own floor.

You need [Node.js](https://nodejs.org) 18.17 or newer and Claude Code. There is nothing else to install.

## Look round first

```
node office.mjs demo
```

This opens http://localhost:4777 with a pretend session at work. It uses no tokens.

## Hook your sessions in

Give this folder to any Claude Code session and say **"hook into this"**, or run it yourself:

```
node office.mjs hook-in
```

You only do this once. Every session on this computer then shows up by itself, and the office opens when one starts. To undo it, run `node office.mjs unhook`.

## Getting around

| | |
| --- | --- |
| W A S D | Walk (hold Shift to run) |
| Drag | Look around |
| Click | Read a paper or a board close up |
| 1 to 9 | Go to Claude (1) or an agent |
| V | See the whole floor from above |
| M | Look with the mouse, without holding the button |

## Make it yours

- **Claude's logo:** save it as `web/logo.png` (or `.svg`) and refresh. It wraps onto the main ball in place of the face and crown.
- **C4 whiteboards:** ask Claude to "draw the C4". Until then they show a rough sketch of your folders. Boxes light up while someone works in them.
- **Kanban, To do column:** run `node office.mjs tasks on` to have Claude keep a task list. Newer models have this off, and it uses some extra tokens. `tasks off` undoes it.

## Good to know

- Everything stays on your computer. The office only accepts visitors from the same machine, and it hides things that look like passwords or keys.
- Reporting uses no model tokens. The plugin adds a short note, under 200 tokens, to the start of each session.
- Cloud sessions (claude.ai/code) can't reach your computer, so they don't appear.
- If port 4777 is taken, replace it everywhere in `hooks/hooks.json`.
