import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
export const windows = process.platform === "win32";
const shortcut = join(
  process.env.APPDATA || "",
  "Microsoft",
  "Windows",
  "Start Menu",
  "Programs",
  "Startup",
  "Scoutdesk.lnk",
);
export const autoStart = () => windows && existsSync(shortcut);
const powershell = (command, env = {}) =>
  promisify(execFile)(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", command],
    { env: { ...process.env, ...env }, timeout: 20000, windowsHide: true },
  );
export async function setStartup(enabled) {
  if (!windows || !process.env.APPDATA || typeof enabled !== "boolean")
    throw Error("Requires a Windows desktop installation.");
  const dir = resolve(".");
  const launcher = process.env.SD_DESKTOP || resolve(
    process.env.SCOUT_WORKER_KEY ? "START-LARAVEL.bat" : "START.bat",
  );
  await powershell(
    `
 $ErrorActionPreference="Stop"
 $link=$env:SD_SHORTCUT
 $shell=New-Object -ComObject WScript.Shell
 $item=$shell.CreateShortcut($link)
 if((Test-Path -LiteralPath $link) -and $item.Description -ne 'Scoutdesk local workspace'){throw 'Existing shortcut belongs to another installation.'}
 if($env:SD_ENABLED -eq 'yes'){
   $item.TargetPath=$env:SD_LAUNCHER
   $item.WorkingDirectory=$env:SD_DIR
   $item.WindowStyle=7
   $item.Description='Scoutdesk local workspace'
   $item.Save()
 }elseif(Test-Path -LiteralPath $link){Remove-Item -LiteralPath $link}
 `,
    {
      SD_SHORTCUT: shortcut,
      SD_LAUNCHER: launcher,
      SD_DIR: dir,
      SD_ENABLED: enabled ? "yes" : "no",
    },
  );
  if (autoStart() !== enabled)
    throw Error(
      "Could not update Windows Startup. Check your user permissions.",
    );
  return { enabled };
}
let last = 0;
export function notifyHold() {
  if (!windows || Date.now() - last < 30000 || process.env.DB_PATH) return;
  last = Date.now();
  void powershell(`
 Add-Type -AssemblyName System.Windows.Forms
 Add-Type -AssemblyName System.Drawing
 $tray=New-Object System.Windows.Forms.NotifyIcon
 try{
 $tray.Icon=[System.Drawing.SystemIcons]::Information
 $tray.Visible=$true
 $tray.ShowBalloonTip(8000,'Scoutdesk','A conversation needs your attention. Open Handovers to review.',[System.Windows.Forms.ToolTipIcon]::Info)
 Start-Sleep -Seconds 9
 }finally{$tray.Dispose()}
 `).catch(() =>
    console.warn("Windows notification unavailable. See Handovers."),
  );
}
