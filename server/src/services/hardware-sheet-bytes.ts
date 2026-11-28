import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { CatalogAccessoryRef, DesignState } from '@lamna/types';
import { hardwareDrillDecision } from '@lamna/parametric';

const SHEET_URL = /^\/uploads\/\d+\/hardware-specs\/[A-Za-z0-9_-][A-Za-z0-9_.-]*\.(pdf|png|jpe?g|webp|gif)$/i;

export function hardwareSheetDigest(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function sheetFile(uploadDir: string, url: string): string | undefined {
  if (!SHEET_URL.test(url)) return undefined;
  return path.join(path.resolve(uploadDir), ...url.slice('/uploads/'.length).split('/'));
}

export interface HardwareQualificationRecord {
  sku: string;
  revision: string;
  datum: string;
  face: string;
  targetPart: string;
  handedness: 'left' | 'right' | 'either';
  documentDigest: string;
  holes: Array<{ xMm: number; yMm: number; diameterMm: number; depthMm: number }>;
}

type Binding = Pick<HardwareQualificationRecord, 'sku' | 'revision' | 'datum' | 'face' | 'targetPart' | 'handedness'>;

function qualificationFile(uploadDir: string, digest: string, binding?: Binding): string {
  if (binding) {
    const key = createHash('sha256').update(JSON.stringify([binding.sku, binding.revision, binding.datum, binding.face, binding.targetPart, binding.handedness])).digest('hex');
    return path.join(path.resolve(uploadDir), 'hardware-qualifications', digest.toLowerCase(), key + '.json');
  }
  return path.join(path.resolve(uploadDir), 'hardware-qualifications', `${digest.toLowerCase()}.json`);
}

/** Server-owned hole table. The design state cannot write this file. */
export function writeHardwareQualification(uploadDir: string, record: HardwareQualificationRecord): void {
  const digest = record.documentDigest.toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(digest)) throw new Error('qualification digest is not a sha256');
  const file = qualificationFile(uploadDir, digest, record);
  mkdirSync(path.dirname(file), { recursive: true });
  const temp = file + '.' + randomUUID();
  try {
    writeFileSync(temp, JSON.stringify({ ...record, documentDigest: digest }));
    renameSync(temp, file);
  } finally { rmSync(temp, { force: true }); }
}

function readQualification(uploadDir: string, digest: string, binding: Binding): HardwareQualificationRecord | undefined {
  const specific = qualificationFile(uploadDir, digest, binding);
  const file = existsSync(specific) ? specific : qualificationFile(uploadDir, digest);
  if (!existsSync(file)) return undefined;
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as HardwareQualificationRecord;
    if (!parsed || parsed.documentDigest?.toLowerCase() !== digest) return undefined;
    return parsed;
  } catch {
    return undefined;
  }
}

function holeKey(holes: HardwareQualificationRecord['holes']): string {
  return [...holes]
    .map((hole) => `${hole.xMm},${hole.yMm},${hole.diameterMm},${hole.depthMm}`)
    .sort()
    .join('|');
}

function tableMatches(record: HardwareQualificationRecord, ref: CatalogAccessoryRef, sku: string): boolean {
  const variant = ref.hardwareVariant;
  if (!variant) return false;
  return (
    record.sku === sku &&
    record.revision === variant.revision &&
    record.datum === variant.datum &&
    record.face === variant.face &&
    record.targetPart === variant.targetPart &&
    record.handedness === variant.handedness &&
    holeKey(record.holes) === holeKey(variant.holes ?? [])
  );
}

/** The digest must match a stored sheet, and the live holes must match the qualified table. */
export function hardwareSheetByteProblems(state: Pick<DesignState, 'rooms'>, uploadDir: string): string[] {
  const problems: string[] = [];
  for (const room of state.rooms ?? []) {
    for (const mod of room.modules ?? []) {
      for (const ref of mod.catalogAccessoryRefs ?? []) {
        const decision = hardwareDrillDecision(ref);
        if (decision?.status !== 'qualified') continue;
        const digest = ref.hardwareVariant?.documentDigest?.toLowerCase();
        const sheets = ref.hardwareVariant?.sheets ?? [];
        if (!digest) {
          problems.push(`${decision.sku} sheet bytes are missing. Drilling stays unresolved.`);
          continue;
        }
        let sawBytes = false;
        let matched = false;
        for (const sheet of sheets) {
          const file = sheetFile(uploadDir, sheet.url);
          if (!file || !existsSync(file)) continue;
          sawBytes = true;
          if (hardwareSheetDigest(readFileSync(file)) === digest) {
            matched = true;
            break;
          }
        }
        if (!matched) {
          problems.push(
            sawBytes
              ? `${decision.sku} sheet bytes do not match the approved digest. Drilling stays unresolved.`
              : `${decision.sku} sheet bytes are missing. Drilling stays unresolved.`,
          );
          continue;
        }
        const v = ref.hardwareVariant!;
        const record = readQualification(uploadDir, digest, { sku: decision.sku, revision: v.revision!, datum: v.datum!,
          face: v.face!, targetPart: v.targetPart!, handedness: v.handedness! });
        if (!record || !tableMatches(record, ref, decision.sku)) {
          problems.push(`${decision.sku} hole table does not match the qualified record. Drilling stays unresolved.`);
        }
      }
    }
  }
  return problems;
}
