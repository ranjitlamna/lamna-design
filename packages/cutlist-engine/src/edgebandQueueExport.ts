import type { EdgebandingProgramLine } from './edgebandingProgram.js';

export type EdgebandQueueStatus = 'PENDING' | 'IN_PROGRESS' | 'DONE' | 'SKIPPED';

export interface EdgebandQueueRow {
  lineId: number;
  panelKey: string;
  panel: string;
  copyIndex: number;
  edge: EdgebandingProgramLine['edge'];
  bandCode: string;
  lengthMm: number;
  thickMm: number;
  material: string;
  premillMm: number;
  status: EdgebandQueueStatus;
}

export interface EdgebandQueuePayload {
  version: 1;
  source: 'lamnaplus';
  runId: number;
  jobName: string;
  jobCode: string;
  lines: EdgebandQueueRow[];
  summary: {
    total: number;
    pending: number;
    inProgress: number;
    done: number;
    skipped: number;
  };
}

const VALID: EdgebandQueueStatus[] = ['PENDING', 'IN_PROGRESS', 'DONE', 'SKIPPED'];

export function isValidEdgebandQueueStatus(status: string): status is EdgebandQueueStatus {
  return VALID.includes(status as EdgebandQueueStatus);
}

export function buildEdgebandQueueRows(
  programLines: EdgebandingProgramLine[],
  statusByLineId: Record<number, EdgebandQueueStatus> = {},
): EdgebandQueueRow[] {
  return programLines.map((line, index) => {
    const lineId = index + 1;
    const saved = statusByLineId[lineId];
    return {
      lineId,
      panelKey: line.panelKey,
      panel: line.panel,
      copyIndex: line.copyIndex,
      edge: line.edge,
      bandCode: line.bandCode,
      lengthMm: line.lengthMm,
      thickMm: line.thickMm,
      material: line.material,
      premillMm: line.premillMm,
      status: saved && isValidEdgebandQueueStatus(saved) ? saved : 'PENDING',
    };
  });
}

export function summarizeEdgebandQueueRows(lines: EdgebandQueueRow[]): EdgebandQueuePayload['summary'] {
  const pending = lines.filter((l) => l.status === 'PENDING').length;
  const inProgress = lines.filter((l) => l.status === 'IN_PROGRESS').length;
  const done = lines.filter((l) => l.status === 'DONE').length;
  const skipped = lines.filter((l) => l.status === 'SKIPPED').length;
  return { total: lines.length, pending, inProgress, done, skipped };
}

export function buildEdgebandQueuePayload(
  input: { runId: number; jobName: string; jobCode?: string },
  programLines: EdgebandingProgramLine[],
  statusByLineId: Record<number, EdgebandQueueStatus> = {},
): EdgebandQueuePayload {
  const lines = buildEdgebandQueueRows(programLines, statusByLineId);
  return {
    version: 1,
    source: 'lamnaplus',
    runId: input.runId,
    jobName: input.jobName,
    jobCode: input.jobCode ?? input.jobName.replace(/\s+/g, '-').slice(0, 40),
    lines,
    summary: summarizeEdgebandQueueRows(lines),
  };
}
