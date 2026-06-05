import { spawn } from 'node:child_process';
import { env } from '../config/env.js';
import { logger } from '../logger.js';

export type DwgExportResult =
  | { ok: true; buffer: Buffer; filename: string }
  | { ok: false; code: 'DWG_UNAVAILABLE'; message: string; dxfPath: string };

/**
 * Optional native DWG export (T-W9b). When `DWG_EXPORT_ODA_CMD` is unset or the
 * converter exits non-zero, callers should fall back to ASCII DXF.
 *
 * **Env contract:** `DWG_EXPORT_ODA_CMD` is a shell command with placeholders:
 *   `{inDxf}` absolute path to source DXF, `{outDwg}` absolute path for output DWG.
 * Example (illustrative): `ODAFileConverter "{inDxf}" "{outDwg}" ACAD2018 DWG 0 1`
 */
export async function tryExportDwgFromDxfText(
  dxfText: string,
  baseFilename: string
): Promise<DwgExportResult> {
  const cmd = env.DWG_EXPORT_ODA_CMD?.trim();
  if (!cmd) {
    return {
      ok: false,
      code: 'DWG_UNAVAILABLE',
      message: 'DWG converter not configured (set DWG_EXPORT_ODA_CMD or use DXF export).',
      dxfPath: '',
    };
  }

  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const os = await import('node:os');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'lamna-dwg-'));
  const inDxf = path.join(dir, 'plan.dxf');
  const outDwg = path.join(dir, 'plan.dwg');
  await fs.writeFile(inDxf, dxfText, 'utf8');

  const rendered = cmd.replaceAll('{inDxf}', inDxf).replaceAll('{outDwg}', outDwg);

  const ok = await new Promise<boolean>((resolve) => {
    const child = spawn(rendered, { shell: true, stdio: 'ignore' });
    child.on('error', (err) => {
      logger.warn({ err }, 'DWG converter spawn failed');
      resolve(false);
    });
    child.on('close', (code) => resolve(code === 0));
  });

  if (!ok) {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
    return {
      ok: false,
      code: 'DWG_UNAVAILABLE',
      message: 'DWG converter failed; use DXF export instead.',
      dxfPath: '',
    };
  }

  try {
    const buffer = await fs.readFile(outDwg);
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
    return { ok: true, buffer, filename: `${baseFilename}.dwg` };
  } catch (err) {
    logger.warn({ err }, 'DWG output read failed');
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
    return {
      ok: false,
      code: 'DWG_UNAVAILABLE',
      message: 'DWG output missing after converter run.',
      dxfPath: '',
    };
  }
}
