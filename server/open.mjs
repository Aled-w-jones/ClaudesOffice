// Works out which chats are really open, because one that is killed, or closed with its window, often never says goodbye.
// The first witness is Claude Code's own list: a small file for each running process, <config folder>/sessions/<pid>.json.
// That list isn't documented, so it is only a hint. If it moves, empties or changes shape, `sure` is false and nobody is judged by being
// missing from it. The second witness is the process id hooks/wake.mjs reports. With neither, a floor stays until it has been quiet for hours.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Process ids only mean something on the computer they came from. This is how Claude Code writes that down too. */
const HOST = `${process.platform}:${os.hostname()}`.toLowerCase();
/** The same for our own hook, which can also tell containers apart when they share the computer's name. */
export const HERE = (() => { try { return `${HOST}:${fs.readlinkSync('/proc/self/ns/pid')}`; } catch { return HOST; } })();

/** Asks whether a process is there, without touching it. Anything but a plain "no such process" counts as yes: EPERM means it's there but not ours. */
export const isRunning = pid => { try { process.kill(pid, 0); return true; } catch (err) { return err.code !== 'ESRCH'; } };
export const isPid = n => Number.isInteger(n) && n > 0; // 0 and below mean whole groups of processes

const DEFAULT = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'sessions');

export class OpenChats {
  constructor({ folder = DEFAULT, running = isRunning, booted = () => Date.now() - os.uptime() * 1000 } = {}) { Object.assign(this, { folder, running, booted }); }

  /** Is that process still there? Its number may have been given away since, but nothing outlives a restart of the computer. */
  alive(pid, since) { return !(since < this.booted() - 5 * 60_000) && this.running(pid); }

  /** The list a session would be on. Its transcript is in the same config folder, which finds it even when CLAUDE_CONFIG_DIR was only set for the session. */
  folderOf(s) {
    const projects = s.transcript && path.dirname(path.dirname(s.transcript));
    return projects && path.basename(projects) === 'projects' ? path.join(path.dirname(projects), 'sessions') : this.folder;
  }

  /** Reads the lists these sessions would be on. Only <number>.json is opened, as the .key files beside them hold secrets. */
  async read(sessions) {
    const lists = new Map(); for (const s of sessions) lists.set(this.folderOf(s), null);
    await Promise.all([...lists.keys()].map(async dir => lists.set(dir, await this.list(dir))));
    return lists;
  }

  async list(dir) {
    const chats = []; let puzzled = false, names; try { names = await fs.promises.readdir(dir); } catch { return { chats, sure: false }; }
    await Promise.all(names.filter(n => /^\d+\.json$/.test(n)).map(async name => {
      const pid = parseInt(name, 10); let j;
      try { j = JSON.parse(await fs.promises.readFile(path.join(dir, name), 'utf8')); } catch (err) { if (err.code === 'ENOENT') return; } // it has just closed
      if (!isPid(pid) || j?.pid !== pid || typeof j.sessionId !== 'string' || typeof j.pidDomain !== 'string') { puzzled ||= this.running(pid); return; } // half written, or a shape we don't know
      const at = Number.isFinite(j.startedAt) ? j.startedAt : Date.now(), ours = j.pidDomain.toLowerCase() === HOST;
      chats.push({ id: j.sessionId, pid, at, ours, live: ours && this.alive(pid, at) });
    }));
    // Being missing only means something if the list plainly works: a chat that is running now is on it, and there is nothing we couldn't read.
    return { chats, sure: !puzzled && chats.some(c => c.live) };
  }

  /**
   * One session's verdict: 'listed' (open, on Claude Code's word), 'open' (its process is running), 'closed', or null for no idea.
   * It keeps what it learns in `s.proc`: { pid, host, at, listed }. `listed` means we have seen that process on the list, so its going missing counts.
   */
  judge(s, everyone, lists, { listening = false } = {}) {
    const list = lists.get(this.folderOf(s)); if (!list) return null; // it moved while we were reading
    const mine = list.chats.filter(c => c.id === s.id), on = mine.find(c => c.live && c.pid === s.proc?.pid) || mine.find(c => c.live), missing = list.sure && !mine.length;
    const here = !s.proc || s.proc.host === HERE, there = !!s.proc && here && this.alive(s.proc.pid, s.proc.at);
    if (on) {
      if (here && s.proc?.pid === on.pid) s.proc.listed = true; else if (!there) s.proc = { pid: on.pid, host: HERE, at: on.at, listed: true };
      return 'listed';
    }
    if (mine.some(c => !c.ours) || !here) return null; // in WSL or a container, where we can't look for the process
    if (s.proc) {
      const movedOn = everyone.some(x => x !== s && x.proc?.pid === s.proc.pid && x.proc.host === HERE && x.proc.at > s.proc.at); // /clear and /resume carry on in the same process under another id
      return !there || movedOn || (s.proc.listed && missing) ? 'closed' : 'open';
    }
    if (mine.length) return 'closed'; // its file was left behind
    // It never told us its process, so all we have is that it isn't on the list. Scripts may never be, and a hook still waiting for your message means Claude is there.
    return missing && !s.scripted && !listening ? 'closed' : null;
  }
}
