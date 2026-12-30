// Links a Claude Code session to Claude's Office. It does two things the office's ordinary hooks can't:
//   1. hands Claude what you type in his speech bubble as your own words, rather than as a note from a hook
//   2. tells the office how much of your usage limits is gone, for the clock above the door
//
// "The mod" in README.md says what has been tested and how to switch it on.

const OFFICE = 'http://127.0.0.1:4777' // the same port as hooks/hooks.json at the top of this repo

let timers = [] // running while someone is at this session's screen
let listening = false

/** One request to the office. Gives null if the office is closed or has nothing to say, so the session never notices. */
async function ask($, path, init) {
  try {
    const { status, text } = await $.http.fetch(OFFICE + path, init)
    return status === 200 ? JSON.parse(text) : null
  } catch {
    return null
  }
}

/** The same, sending something. */
function tell($, path, data) {
  return ask($, path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data), timeoutMs: 5_000 })
}

/** Submits what you typed. Gives the reason if Claude Code wouldn't take it, or '' if it did. */
async function submit($, { text, busy }) {
  try {
    // While Claude works, it joins the turn at his next step. Otherwise it starts a turn of its own.
    const sent = busy ? await $.prompt.submit({ text, asUser: true, wait: false }) : await $.prompt.submit({ text, asUser: true })
    return sent?.drop ?? ''
  } catch (error) {
    return String(error?.message ?? error)
  }
}

/** Waits for the next thing you type in the speech bubble, up to 25 seconds at a time, and passes it on. */
async function listen($) {
  if (listening) return
  listening = true
  try {
    const path = '/listen/' + encodeURIComponent(await $.session.id())
    const note = await ask($, path + '?as=mod', { timeoutMs: 40_000 }) // { id, text, busy }
    if (!note) return
    const why = await submit($, note)
    await tell($, path, { note: note.id, ok: !why, why }) // if it didn't go in, the office finds another way
  } finally {
    listening = false
  }
}

/** Your limits, as Claude Code's own status line has them. There are none before Claude's first answer, or without a subscription. */
async function report($) {
  try {
    const { rateLimits } = await $.session.usage()
    if (rateLimits.length) await tell($, '/usage', { limits: rateLimits })
  } catch {
    // Try again in a minute.
  }
}

function start($) {
  if (timers.length) return
  timers = [$.clock.every(2_000, () => listen($)), $.clock.every(60_000, () => report($))]
  report($)
}

export function register(on) {
  // A script's session (claude -p) has nobody at the screen, so it is left alone.
  on('session.start', async ($, e, next) => {
    const screens = await $.session.surfaces()
    if (e.isInteractive || screens.length) start($)
    return next(e)
  })

  // The desktop app and VS Code join a moment after the session starts.
  on('session.attach', async ($, e, next) => {
    start($)
    return next(e)
  })

  // A fresh reading each time Claude finishes.
  on('turn.complete', async ($, e, next) => {
    if (timers.length && e.agentId === undefined) report($)
    return next(e)
  })
}
