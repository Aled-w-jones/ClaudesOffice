# Claude's Office

![Claude in his crown, with six of his staff](logo.png)

**Version 1.13.0**

Walk round a 3D office and see what every Claude Code session on your computer is doing right now.

- **Claude** sits on his throne, with your request and its current step on a big sheet of paper. The **Agent messages** button on it shows everything Claude has told you, itself and each agent. His **speech bubble** is for talking to him without leaving the office.
- **Agents** arrive when Claude starts them, sit in a department that suits their job, and show their own work on their own paper. When they finish, they relax. If you run out of tokens, they beg for more.
- **The walls** hold a Kanban, three C4 whiteboards, a staff board, the messages between Claude and its agents, and the screenshots they take.
- **The clock above the door** shows how much of your 5-hour limit has gone, with your weekly limit on the small gauge in the middle. Click it for the details. It needs [the mod](#4-switch-on-the-mod).
- **The games room**, through the opening on the right, has darts, pool, basketball and curling for while you wait. There's a coffee machine by the lounge too.
- **The Consultant**, through the double doors, helps you plan a project and passes the plan to Claude Code. A break room and some bigger games are [out there too](#through-the-doors).
- **Each session** gets its own floor. Close a chat and its floor leaves the list a few seconds later. Open it again within a day and the floor comes back as it was. A project you make on the drawing board gets its floor straight away, marked "Waiting for Claude" until he connects.

This is an unofficial project. It isn't made or endorsed by Anthropic.

# Setting it up for the first time

It takes a few minutes, and you only do it once on each computer.

## 1. Check what you need

- **[Node.js](https://nodejs.org) 18.17 or newer.** Check with `node --version`.
- **Claude Code 2.1.287 or newer**, signed in. Check with `claude --version`, and update with `claude update`. If you only use Claude Code inside VS Code, install the `claude` command as well, because the setup uses it.

There is nothing else to install.

## 2. Put the folder somewhere permanent

Clone or unzip this project into a folder you will keep, such as `Documents` or `C:\Code`. Your sessions run the office from there, so don't leave it in Downloads or a temporary folder.

## 3. Hook in

Open a terminal **on your own computer**, go to the folder and run the setup. Use your own path in the first line:

```
cd path/to/ClaudesOffice
node office.mjs hook-in
```

You should see three lines, and then the office opens in your browser at **http://localhost:4777**:

```
✓ Found the office plugin
✓ Hooked in: every session on this computer now shows up in the office
The office is open: http://localhost:4777
```

A chat that runs in the cloud can't do this step for you, even in the desktop app.

## 4. Switch on the mod

This is optional but recommended. It makes the usage clock work, and passes on what you type in the speech bubble as your own words. In the same terminal, run:

```
claude plugin install office-link@claudes-office
```

## 5. See it work

1. Start a new Claude Code session in any project. If one was already open, type `/reload-plugins` in it once.
2. Send it a message. A floor with your project's name appears in the office.
3. The clock above the door fills in after Claude's first answer, if you have the mod and a Claude subscription.

In a project it hasn't seen before, Claude also draws [a quick map](#the-first-c4-map) for the whiteboards. That happens once per project and costs roughly 5k tokens.

Just want a look first? `node office.mjs demo` shows a pretend session and uses no tokens.

## If something isn't right

| | |
| --- | --- |
| The page doesn't load | Run `node office.mjs` in the office's folder |
| A session doesn't show up | Type `/reload-plugins` in it, then send a message. Cloud sessions never show up |
| The clock says "No reading yet" | Switch on the mod (step 4), type `/reload-plugins`, and wait for Claude's next answer |
| `Plugin "office-link" not found` | Run `claude plugin marketplace update claudes-office`, then try again |
| Another program is using port 4777 | See the last point under [Good to know](#good-to-know) |

# Using it

The office starts by itself whenever a Claude Code session starts, so just go to **http://localhost:4777**.

## Other commands

Run these in the office's folder.

| | |
| --- | --- |
| `node office.mjs` | Open the office |
| `node office.mjs demo` | Watch a pretend session at work. Uses no tokens |
| `node office.mjs stop` | Close the office |
| `node office.mjs unhook` | Stop your sessions showing up |

To move or delete the folder, first run `claude plugin uninstall office-link@claudes-office` (if you use the mod) and `node office.mjs unhook`. After a move, do steps 3 and 4 again from the new place.

## Getting around

| | |
| --- | --- |
| Click the office | Look around with the mouse. Esc lets go of it |
| W A S D | Walk (hold Shift to run) |
| Space | Jump. Hold it to keep hopping, and swing the mouse with A or D held to build up speed |
| Click | Open what the dot is on. The mouse is yours until you close it |
| Hold Ctrl | Get the mouse back to use the menu on the left |
| T | Say something to Claude |
| 1 to 9 | Go to Claude (1) or an agent |
| V | See the whole floor from above |
| G | Go to the games room |
| M | Switch between looking with the mouse and dragging |

While you hold Ctrl, W closes the browser tab, as it always does. The page asks first, so you won't lose your place by accident.

## Games room

Press **G**, or walk through the opening in the right-hand wall. Click a game to play it, and walk away to stop. The card in the corner still tells you if someone needs you.

In every game you aim by looking, hold the mouse button (or Space) to power up, and let go to play. R starts again. Your best scores are kept in your browser.

- **Darts:** 301 in as few darts as you can.
- **Pool:** clear the table in as few shots as you can, with the 8 last.
- **Basketball:** 45 seconds. A basket is 2 points, or 3 if it touches nothing but net.
- **Curling:** four stones each against the office. Q and E choose which way the stone curls, and holding the button while it slides sweeps the ice.

Click the coffee machine by the lounge to make a coffee, and again to drink it.

## Through the doors

Walk up to the double doors marked **Way out** and they slide open. Behind them is a corridor with four more rooms. Until then it's just Claude's office: nothing out there is drawn, and the doors close again behind you.

To go straight to the Consultant, click **Consultant** on the card in the corner. Once you're through the doors, the card can take you to the other rooms and back to the office.

- **Consultant:** an ordinary chat with Claude about your projects. He can read the files in the projects open in the office, so ask him about your code. Each answer lists what he opened. He can't change or run anything. Files that usually hold passwords or keys stay closed, and anything that looks like one elsewhere is hidden, but no filter catches everything. Pick a session under "Plans go to", and when you tell him to put the plan through, he writes it up and passes it to Claude Code there. It uses your own Claude sign-in and counts towards your limits.
- **Drawing board:** one master board for all your ideas and projects, and as many boards as you like inside each project. The master board is on the wall in the Consultant's room. Drawing board in the corner card opens the boards of the project you're on, and the master is a click away. Write what you've done, what you're doing or what needs doing, such as "finished the login page, doing the menu next", or tell the Consultant to put what you've talked about on the board. Claude works out which projects a note is about. Simple changes, such as finished or started, happen at once, with an Undo. New tasks, dropped tasks and Tidy up are suggestions until you've checked them. Your words are kept as you wrote them, and if he can't be reached, the note is tried again. Drag tasks between Ideas, Ready, In progress, To check and Done, and send one to an open session: he gets the task with the whole overview. When he finishes, it goes to To check, and you say when it's done. On the master board, write what you'd like to make. If a note has several projects in it, each becomes its own idea. Create project turns an idea into a folder with a brief, a local git repo and its own board, and opens it in VS Code. You choose the name and place first, and nothing goes to GitHub. Its floor appears at once and waits for Claude. VS Code may ask whether you trust the folder, and whether a link may open Claude Code: those are yours to answer. Claude connects when you send him his first message. If you close the window before that, the floor stays, with an Open in VS Code button. The master board has the same button for every project that Claude isn't in. This needs VS Code with the Claude Code extension. **Delete project** on the master board lists what will go, then removes a project's boards, idea and waiting floor, and moves its folder to the Recycle Bin. You can keep the folder, and one that the office can't prove it made always stays. Delete it and make it again keeps the overview as a fresh idea. The idea stays on the master board with a link to its project, and its tasks move to the project's board. Sorting a note uses some of your Claude usage. The boards stay on your computer, in `~/.claudes-office/boards`, never in your projects.
- **Break room:** an arcade machine and a big screen, for while Claude works. Walk up to either and you zoom in.
- **Bunnyhop:** bunnyhop maps. Run with W, then hold Space to keep hopping, and swing the mouse with A or D to gain speed.
- **Surf:** surf maps. Hold the key that points at the ramp, and look along it.

The arcade machine has Snake, Invaders, Pull the Plug, Blocks, Solitaire and Pinball. Games save themselves in your browser, so you can press B to walk away and carry on later. The big screen shows Stremio, if you have it running on this computer. If your browser asks about apps on this device, choose Allow, or Stremio can't play. It turns itself off a few seconds after you leave the room.

The Bunnyhop and Surf doors each open into an endless white room with rows of portals, one for each map you have. Walk through a portal to play its map, and press B to come back. The first is a built-in map to learn on. For more, click the big screen to search real Counter-Strike 1.6 maps from GameBanana and install them. Each one you install gets its own portal. In downloaded maps, Shift or C crouches, E presses buttons, F saves your spot and G returns to it. Some maps use textures that come with the game itself. If you own it on Steam and have it installed, the office reads them from there. Otherwise plain squares stand in.

In every map, R starts again and B brings you back.

## The view

Each theme draws its own view outside the windows. If you would rather look at a real place, press the tablet to the right of the doors and choose a city, beach, forest, mountains, desert, snow, lake or night. Press the kind you already have for the next view, or **The theme's own** to go back. They are 360° photographs from [Poly Haven](https://polyhaven.com), a free collection, and each is between 2 and 60 MB. The office fetches one the first time you pick it, then keeps it on this computer.

## Themes

Press the button to the left of the door to open the theme menu, then pick how the office looks. Your browser remembers which one you chose.

- **Default:** the bright office.
- **Medieval dungeon:** stone walls and floor, torches on the walls and candles on the tables, chalk on purple slate, and agents in potato sacks chained to wooden tables. When agents finish, they walk to a cage. If they get more work, they go back to their desks.
- **Fab shop:** steel tables, signs with the letters cut right through the metal, and long tube lights along the roof. Claude has a boiler suit and a welding mask flipped up, and the agents have boiler suits and welding goggles. When agents finish, they go and do some metalwork: welding a motorcycle frame, wheeling a panel, hammering a petrol tank or working on an engine.
- **Gaming den:** dark mode, in matt black with soft green light. PCs under the desks, headsets for everyone (Claude's has ears), a big gaming chair instead of the throne, dark boards and screens, and dark menus to match.

## Talking to Claude

Press **T**, or click his speech bubble, and type. If he is working, he sees your message at his next step. If he is resting, it wakes him up.

To show him a screenshot, paste it into the box with **Ctrl+V**, drop it anywhere on the page, or click **Add screenshot**. You can send up to 6 at a time, with or without words.

- A session that was already open when you installed or updated the office needs `/reload-plugins` typed into it once before a message can wake it.
- Claude Code labels these messages as an automated note rather than as you, so he may check with you before doing anything big. [The mod](#4-switch-on-the-mod) fixes that.
- You still answer permission questions in Claude Code itself.
- Screenshots you add are kept in `.claudes-office` in your home folder, and Claude is told where to open them. Depending on your permission mode, Claude Code may ask you before he does.

## The mod

`mods/office-link` is a small Claude Code [mod](https://code.claude.com/docs/en/plugins/mods/overview). It does two things the office's hooks can't:

- **Speech bubble:** passes on what you type as your own words.
- **Usage clock:** reads your 5-hour and weekly limits. Without it the clock has no reading, except that it jumps to 100% when you run into your limit.

It is a separate plugin, so it is only on if you did [step 4](#4-switch-on-the-mod). To switch it off, run `claude plugin uninstall office-link@claudes-office`. It needs Claude Code 2.1.287 or later, and the `claude` command and the VS Code extension are updated separately.

What was tested, with Claude Code 2.1.358 on Windows:

| | |
| --- | --- |
| Messages while Claude is resting or working | Arrive once, as your own words |
| After Esc | The message waits until you next type in Claude Code, then arrives once |
| Clock | Within a point of `/usage`, with the same reset times. It is read every minute |
| Office closed and reopened | No errors, and the mod reconnects by itself |
| `claude -p` | Left alone, and ends as fast as usual |
| VS Code | Works when its way of joining a session is imitated. Not tried in a real window, nor in the desktop app |

How the two ends talk: the mod asks `GET /listen/<session id>?as=mod`, which answers with a message or with 204 after 25 seconds. It says what became of it with `POST /listen/<session id>` (`{ note, ok, why }`), and sends limits with `POST /usage`. While the mod is there, messages go through it alone. If it ever lets one drop, the office goes back to the hooks. The office's end is "the speech bubble" and "your limits" in `server/state.mjs`, with tests in `test/`.

Worth adding if the user likes it: a one-time code, because another program on this computer could pretend to be the office page and post a message; talking to one agent rather than to Claude.

## Make it yours

- **Claude's logo:** save it as `web/logo.png` (or `.svg`) and refresh. It wraps onto the main ball in place of the face and crown.
- **C4 whiteboards:** see below. Boxes light up while someone works in them.
- **Kanban, To do column:** run `node office.mjs tasks on` to have Claude keep a task list. Newer models have this off, and it uses some extra tokens. `tasks off` undoes it.

## The first C4 map

Hooking in includes a quick C4 map. The first session in a project that has none is asked to draw one, and is held back once from finishing until it has. It costs roughly 5k tokens, once per project.

The map is saved as `.office/c4.json` in that project. Claude and every agent it starts are given it, so they know their way round. Ask Claude to "draw the C4" for a fuller one, or tell it to skip the map if you don't want one. Scripts that use `claude -p` are never asked.

## Good to know

- Screenshots appear when Claude or an agent takes one, or opens one to check its work. The office keeps copies in `.claudes-office` in your home folder and deletes them once the session has left the office.
- Everything stays on your computer. The office only accepts visitors from the same machine, and it hides things that look like passwords or keys.
- Reporting uses no model tokens. The plugin adds a short note and the project's map, a few hundred tokens, to the start of each session, and gives the map to each agent.
- Cloud sessions can't reach your computer, so they don't appear. That means claude.ai/code, and chats in the Claude app that run on Anthropic's servers.
- If port 4777 is taken, replace it everywhere in `hooks/hooks.json`, and in `mods/office-link/hooks/register.js` if you use the mod.

## Licence

[MIT](LICENSE). The bundled [three.js](web/vendor/three-LICENSE.txt) and [fonts](web/fonts/LICENSES.txt) come with their own licences.
