// Moves a project's folder to the Recycle Bin, and knows which folders the office made. It never deletes anything for good.
// server/create.mjs is the only one to use this, after a click on the office's own page, and it looks the folder up itself.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { codeEnv } from './vscode.mjs';

const WINDOWS = process.platform === 'win32';
export const IN_USE = 'The folder couldn’t be moved to the Recycle Bin, so it’s still there. Something is probably using it. Close its VS Code window and any terminal in it, then try again.';

/** What tells this folder from any other, even one put in its place later under the same name. '' if it can't be told, or it's a link. */
export function mark(root) { try { const s = fs.lstatSync(root, { bigint: true }); return s.isDirectory() && s.ino > 0n ? [s.dev, s.ino, ...(process.platform === 'linux' ? [] : [s.birthtimeNs])].join(' ') : ''; } catch { return ''; } }

// Always the same words. The folder is only ever read from the environment. 0x4454: to the bin, with no windows, except that Windows must ask first if a folder is too big for the bin and would really be deleted.
const SCRIPT = `$ErrorActionPreference = 'Stop'
if ([IntPtr]::Size -ne 8) { exit 5 }
Add-Type -TypeDefinition @'
using System; using System.Text; using System.Runtime.InteropServices;
public static class Bin {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Op { public IntPtr hwnd; public uint func; public string from; public string to; public ushort flags; [MarshalAs(UnmanagedType.Bool)] public bool aborted; public IntPtr map; public string title; }
  [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern int SHFileOperationW(ref Op op);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool GetVolumeNameForVolumeMountPointW(string at, StringBuilder name, uint size);
  public static string Volume(string at) { var s = new StringBuilder(80); return GetVolumeNameForVolumeMountPointW(at, s, 80) ? s.ToString() : ""; }
  public static int Take(string folder) { var op = new Op { func = 3, from = folder + "\\0\\0", flags = 0x4454 }; int r = SHFileOperationW(ref op); return r != 0 ? 2 : op.aborted ? 3 : 0; }
}
'@
$at = $env:OFFICE_BIN; $id = [regex]::Match([Bin]::Volume([IO.Path]::GetPathRoot($at)), '\\{.+\\}').Value
if (-not $id) { exit 4 }
$own = Get-ItemProperty -LiteralPath "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\BitBucket\\Volume\\$id" -ErrorAction SilentlyContinue
if ($own -and $own.NukeOnDelete -eq 1) { exit 4 }
exit [Bin]::Take($at)`;
const WHY = { 3: 'The folder was left where it is.', 4: 'This drive doesn’t use the Recycle Bin, so the folder was left where it is.' };

/** Moves a folder there, whole. Throws an error in plain words if it didn't go. */
export async function recycle(root) {
  const env = { ...codeEnv(process.env), OFFICE_BIN: root };
  const [program, args] = WINDOWS ? [path.join(process.env.SystemRoot || 'C:\\Windows', 'System32\\WindowsPowerShell\\v1.0\\powershell.exe'), ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(SCRIPT, 'utf16le').toString('base64')]]
    : process.platform === 'darwin' ? ['osascript', ['-e', 'on run a', '-e', 'tell application "Finder" to delete (POSIX file (item 1 of a) as alias)', '-e', 'end run', root]] : ['gio', ['trash', '--', root]];
  const code = await new Promise(done => { const child = spawn(program, args, { cwd: path.parse(root).root, env, stdio: 'ignore', windowsHide: true, shell: false }), late = setTimeout(() => child.kill(), 120_000); child.on('error', () => { clearTimeout(late); done(-1); }).on('exit', c => { clearTimeout(late); done(c); }); });
  if (fs.existsSync(root)) throw new Error(WHY[code] || IN_USE); if (code) throw new Error('The folder has gone, but Windows reported a problem. Check the Recycle Bin.');
}
