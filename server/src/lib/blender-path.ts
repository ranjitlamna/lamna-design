import fs from 'node:fs';
import { execSync } from 'node:child_process';
import path from 'node:path';

/** Common install locations per OS (newest Blender folders first on Windows). */
function defaultCandidates(): string[] {
  if (process.platform === 'win32') {
    const out: string[] = [];
    try {
      const base = 'C:\\Program Files\\Blender Foundation';
      if (fs.existsSync(base)) {
        for (const dir of fs.readdirSync(base).sort().reverse()) {
          out.push(path.join(base, dir, 'blender.exe'));
        }
      }
    } catch {
      /* ignore */
    }
    out.push(
      'C:\\Program Files\\Blender Foundation\\Blender 4.2\\blender.exe',
      'C:\\Program Files\\Blender Foundation\\Blender 4.1\\blender.exe',
      'C:\\Program Files\\Blender Foundation\\Blender 4.0\\blender.exe',
      'C:\\Program Files\\Blender Foundation\\Blender 3.6\\blender.exe'
    );
    return out;
  }
  if (process.platform === 'darwin') {
    return ['/Applications/Blender.app/Contents/MacOS/Blender'];
  }
  return ['/usr/bin/blender', '/usr/local/bin/blender', '/snap/bin/blender'];
}

/** Resolve Blender executable: `BLENDER_PATH` env, then known paths, then `which`/`where`. */
export function detectBlenderPath(envPath?: string): string | null {
  const fromEnv = envPath?.trim() || process.env.BLENDER_PATH?.trim();
  if (fromEnv && fs.existsSync(fromEnv)) return fromEnv;

  for (const c of defaultCandidates()) {
    if (fs.existsSync(c)) return c;
  }

  try {
    const cmd = process.platform === 'win32' ? 'where blender' : 'which blender';
    const out = execSync(cmd, { encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] }).trim();
    const first = out.split(/\r?\n/)[0]?.trim();
    if (first && fs.existsSync(first)) return first;
  } catch {
    /* not on PATH */
  }

  return null;
}

/** Print install hints when auto-detect fails. */
export function blenderInstallHints(): string[] {
  if (process.platform === 'win32') {
    return [
      'Install Blender 3.6+ from https://www.blender.org/download/',
      'Set BLENDER_PATH=C:\\Program Files\\Blender Foundation\\Blender 4.x\\blender.exe in server/.env',
    ];
  }
  if (process.platform === 'darwin') {
    return [
      'Install Blender.app from https://www.blender.org/download/',
      'Set BLENDER_PATH=/Applications/Blender.app/Contents/MacOS/Blender in server/.env',
    ];
  }
  return [
    'Install: sudo apt install blender  (or your distro package)',
    'Set BLENDER_PATH=/usr/bin/blender in server/.env',
  ];
}
