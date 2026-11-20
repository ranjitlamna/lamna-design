/**
 * Controllable API server for @live collab-restart tests.
 * Spawn: SPAWN_SERVER=1. Health: GET /api/healthz.
 */
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import path from 'node:path';

export type ServerHandle = {
  proc: ChildProcessWithoutNullStreams;
  baseUrl: string;
  port: number;
};

const ROOT = path.resolve(__dirname, '../..');

export async function startServerProcess(port = Number(process.env.SERVER_PORT) || 3000): Promise<ServerHandle> {
  const baseUrl = `http://127.0.0.1:${port}`;
  const proc = spawn('npm', ['-w', 'server', 'run', 'start'], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      NODE_ENV: process.env.NODE_ENV ?? 'test',
    },
    shell: process.platform === 'win32',
    stdio: 'pipe',
  });
  proc.stdout.on('data', () => {});
  proc.stderr.on('data', () => {});
  return { proc, baseUrl, port };
}

export async function waitForHealth(baseUrl: string, timeoutMs = 60_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let last = '';
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/healthz`);
      if (res.ok) return;
      last = `${res.status}`;
    } catch (err) {
      last = String(err);
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`server health check failed at ${baseUrl}: ${last}`);
}

export async function stopServerProcess(handle: ServerHandle): Promise<void> {
  const { proc } = handle;
  if (proc.killed) return;
  await new Promise<void>((resolve) => {
    const t = setTimeout(() => {
      try {
        proc.kill('SIGKILL');
      } catch {
        /* already gone */
      }
      resolve();
    }, 8_000);
    proc.once('exit', () => {
      clearTimeout(t);
      resolve();
    });
    try {
      if (process.platform === 'win32') {
        spawn('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { shell: true });
      } else {
        proc.kill('SIGTERM');
      }
    } catch {
      resolve();
    }
  });
}
