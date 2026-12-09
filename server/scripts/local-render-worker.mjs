import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: {
  origin: { type: 'string', default: 'http://localhost:5173' },
  blender: { type: 'string', default: process.env.BLENDER_PATH || 'blender' },
} });
const origin = new URL(values.origin).origin;
if (!/^https:\/\//.test(origin) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
  throw new Error('Set --origin to the exact HTTPS address of Lamna Design or its local development address.');
}
const script = fileURLToPath(new URL('./blender-render.py', import.meta.url));
const scriptHash = createHash('sha256').update(readFileSync(script)).digest('hex');
const blender = values.blender;
const version = execFileSync(blender, ['--version'], { encoding: 'utf8', timeout: 10000, windowsHide: true }).split(/\r?\n/)[0];
const probe = spawnSync(blender, ['--background', '--disable-autoexec', '--python-exit-code', '1', '--python', script, '--', '--probe-cycles-device'],
  { encoding: 'utf8', timeout: 30000, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
if (probe.status !== 0) throw new Error('Blender could not initialize the local render worker.');
const cyclesDevice = /\[lamna-cycles-device\] gpu/.test(probe.stderr) ? 'gpu' : 'cpu';
const code = randomBytes(24).toString('base64url');
const jobs = new Map();
const limit = 180 * 1024 * 1024;
let busy = false;

function sameCode(value) {
  const supplied = Buffer.from(String(value ?? ''));
  const expected = Buffer.from(code);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

async function readPackage(req) {
  if (Number(req.headers['content-length']) > limit) throw new Error('The local render package is too large.');
  let count = 0;
  const chunks = [];
  for await (const chunk of req) {
    count += chunk.length;
    if (count > limit) throw new Error('The local render package is too large.');
    chunks.push(chunk);
  }
  const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (data.blenderVersion && data.blenderVersion !== version) throw new Error('Match the server Blender version: ' + data.blenderVersion);
  if (data.scriptHash !== scriptHash) throw new Error('Update the local worker to the same Lamna release as the server.');
  if (!['still_hd', 'still_fhd', 'still_4k'].includes(data.kind) ||
      !['eevee', 'cycles-cpu', 'cycles-gpu'].includes(data.engine) ||
      !['landscape', 'portrait', 'square'].includes(data.stillFormat) ||
      !Array.isArray(data.scene?.rooms) || !data.assets || typeof data.assets !== 'object') {
    throw new Error('Invalid Lamna render package.');
  }
  return data;
}

function runBlender(cwd, data, output) {
  const args = [
    '--background', '--disable-autoexec', '--python-exit-code', '1', '--python', script, '--',
    '--scene', path.join(cwd, 'scene.json'), '--output', output, '--kind', data.kind, '--still-format', data.stillFormat,
  ];
  return new Promise((resolve, reject) => {
    const child = spawn(blender, args, {
      cwd, windowsHide: true,
      env: { ...process.env, HDRI_DIR: path.join(cwd, 'hdri'),
        BLENDER_USE_CYCLES: data.engine === 'eevee' ? '0' : '1',
        BLENDER_CYCLES_DEVICE: data.engine === 'cycles-gpu' ? 'GPU' : 'CPU' },
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let stderr = '';
    const timeout = setTimeout(() => child.kill(), 45 * 60 * 1000);
    child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-64000); });
    child.on('error', error => { clearTimeout(timeout); reject(error); });
    child.on('close', exit => {
      clearTimeout(timeout);
      if (exit !== 0) {
        console.error(stderr.slice(-4000));
        reject(new Error('Blender could not finish this still. Check the worker console or choose Render server.'));
        return;
      }
      const compute = stderr.match(/^\[lamna-render-compute\] (eevee|cycles-cpu|cycles-gpu)\r?$/m)?.[1];
      if (compute !== data.engine) {
        reject(new Error('The selected render engine is unavailable on this computer. Choose another engine or Render server.'));
        return;
      }
      resolve({
        exposure: stderr.match(/^\[lamna-render-exposure\] (-?\d+\.\d+)\r?$/m)?.[1],
        softbox: stderr.match(/^\[lamna-softbox-result\] ([^\r\n]+)\r?$/m)?.[1],
        whiteBalance: stderr.match(/^\[lamna-render-white-balance\] ([^\r\n]+)\r?$/m)?.[1],
        daylight: stderr.match(/^\[lamna-daylight-balance\] ([^\r\n]+)\r?$/m)?.[1],
      });
    });
  });
}

async function render(job, data, id) {
  try {
    job.folder = await mkdtemp(path.join(tmpdir(), 'lamna-render-'));
    for (const [name, bytes] of Object.entries(data.assets)) {
      if (!/^(?:assets\/[a-f0-9]{64}\.(?:png|jpe?g|webp|tiff?|exr|hdr|glb)|hdri\/[a-z0-9_ .-]+\.(?:hdr|exr))$/i.test(name) ||
          typeof bytes !== 'string') throw new Error('Invalid render asset.');
      const file = path.join(job.folder, name);
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, Buffer.from(bytes, 'base64'));
    }
    await writeFile(path.join(job.folder, 'scene.json'), JSON.stringify(data.scene));
    job.output = path.join(job.folder, 'render.png');
    job.receipt = await runBlender(job.folder, data, job.output);
    if (!statSync(job.output).size) throw new Error('Blender produced an empty image.');
    job.status = 'done';
  } catch (error) {
    job.status = 'failed';
    job.error = error instanceof Error ? error.message : 'Local render failed.';
    if (job.folder) await rm(job.folder, { recursive: true, force: true }).catch(console.error);
  } finally {
    busy = false;
    setTimeout(() => {
      jobs.delete(id);
      if (job.folder) void rm(job.folder, { recursive: true, force: true }).catch(console.error);
    }, 60 * 60 * 1000).unref();
  }
}

const server = createServer(async (req, res) => {
  const reply = (status, data) => res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(data));
  if (req.headers.host !== '127.0.0.1:43171' || req.headers.origin !== origin) {
    reply(403, { error: 'Origin is not paired.' });
    return;
  }
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Vary', 'Origin');
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Lamna-Worker');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
    res.writeHead(204).end();
    return;
  }
  if (!sameCode(req.headers['x-lamna-worker'])) {
    reply(401, { error: 'Check the pairing code shown in the render worker console.' });
    return;
  }
  if (req.url === '/health' && req.method === 'GET') {
    reply(200, { version, scriptHash, busy, cyclesDevice });
    return;
  }
  const match = /^\/jobs\/([a-z0-9-]{8,80})(\/image)?$/i.exec(req.url ?? '');
  if (!match) { reply(404, { error: 'Unknown local worker route.' }); return; }
  const id = match[1];
  const existing = jobs.get(id);
  if (req.method === 'POST' && !match[2]) {
    if (existing) { reply(202, { status: existing.status }); return; }
    if (busy || jobs.size >= 8) { reply(409, { error: 'The worker is busy or holding several results. Restart it once the results are saved.' }); return; }
    busy = true;
    try {
      const data = await readPackage(req);
      const job = { status: 'running' };
      jobs.set(id, job);
      reply(202, { status: job.status });
      void render(job, data, id);
    } catch (error) {
      busy = false;
      reply(400, { error: error instanceof SyntaxError ? 'Invalid render package.' : error.message });
    }
    return;
  }
  if (req.method === 'DELETE' && !match[2] && existing?.status === 'done') {
    jobs.delete(id);
    if (existing.folder) await rm(existing.folder, { recursive: true, force: true }).catch(console.error);
    res.writeHead(204).end();
    return;
  }
  if (req.method !== 'GET' || !existing) { reply(404, { error: 'This job is unavailable on the local worker.' }); return; }
  if (!match[2]) { reply(200, { status: existing.status, error: existing.error, receipt: existing.receipt }); return; }
  if (existing.status !== 'done') { reply(409, { error: 'The image is not ready.' }); return; }
  const image = createReadStream(existing.output);
  image.on('error', () => res.destroy());
  res.setHeader('Content-Type', 'image/png');
  image.pipe(res);
});
server.requestTimeout = 180_000;
server.listen(43171, '127.0.0.1', () => {
  console.log(`Lamna local render worker · ${version}\nAllowed app · ${origin}\nPairing code · ${code}`);
});
