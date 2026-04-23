import type { Stair } from '@lamna/types';

/**
 * Building-code preset checker for stairs. Each preset is a thin set of
 * dimensional limits we can compare against. Returns a list of issues with
 * a severity so the UI can show them in the structure / lighting panels.
 */

export type CodeRegion = 'IRC' | 'IBC' | 'EuroDIN' | 'IS' /* Indian Standard */;

export interface CodeIssue {
  severity: 'error' | 'warning' | 'info';
  code: string;
  message: string;
}

interface StairLimits {
  riserMaxMm: number;
  riserMinMm: number;
  treadMinMm: number;
  widthMinMm: number;
  headroomMinMm: number;
  railingHeightMinMm: number;
}

const PRESETS: Record<CodeRegion, StairLimits> = {
  IRC: {
    riserMaxMm: 196, // 7.75"
    riserMinMm: 102,
    treadMinMm: 254, // 10"
    widthMinMm: 914, // 36"
    headroomMinMm: 2032, // 6'8"
    railingHeightMinMm: 864,
  },
  IBC: {
    riserMaxMm: 178, // 7"
    riserMinMm: 102,
    treadMinMm: 279, // 11"
    widthMinMm: 1118, // 44"
    headroomMinMm: 2032,
    railingHeightMinMm: 864,
  },
  EuroDIN: {
    riserMaxMm: 200,
    riserMinMm: 140,
    treadMinMm: 230,
    widthMinMm: 1000,
    headroomMinMm: 2000,
    railingHeightMinMm: 900,
  },
  IS: {
    riserMaxMm: 190,
    riserMinMm: 150,
    treadMinMm: 250,
    widthMinMm: 900,
    headroomMinMm: 2100,
    railingHeightMinMm: 900,
  },
};

export function checkStair(stair: Stair, region: CodeRegion = 'IRC'): CodeIssue[] {
  const lim = PRESETS[region];
  const issues: CodeIssue[] = [];
  if (stair.riserHeight > lim.riserMaxMm) {
    issues.push({
      severity: 'error',
      code: 'STAIR-RISER-MAX',
      message: `Riser ${stair.riserHeight} mm exceeds ${region} max ${lim.riserMaxMm} mm`,
    });
  }
  if (stair.riserHeight < lim.riserMinMm) {
    issues.push({
      severity: 'warning',
      code: 'STAIR-RISER-MIN',
      message: `Riser ${stair.riserHeight} mm below ${region} min ${lim.riserMinMm} mm`,
    });
  }
  if (stair.treadDepth < lim.treadMinMm) {
    issues.push({
      severity: 'error',
      code: 'STAIR-TREAD-MIN',
      message: `Tread ${stair.treadDepth} mm below ${region} min ${lim.treadMinMm} mm`,
    });
  }
  if (stair.width < lim.widthMinMm) {
    issues.push({
      severity: 'warning',
      code: 'STAIR-WIDTH-MIN',
      message: `Width ${stair.width} mm below ${region} min ${lim.widthMinMm} mm`,
    });
  }
  if (stair.railing?.height && stair.railing.height < lim.railingHeightMinMm) {
    issues.push({
      severity: 'warning',
      code: 'STAIR-RAIL-HEIGHT',
      message: `Railing ${stair.railing.height} mm below ${region} min ${lim.railingHeightMinMm} mm`,
    });
  }
  // 2R + T blondel rule for comfort
  const blondel = 2 * stair.riserHeight + stair.treadDepth;
  if (blondel < 600 || blondel > 660) {
    issues.push({
      severity: 'info',
      code: 'STAIR-BLONDEL',
      message: `Blondel rule 2R+T = ${blondel} mm (comfort range 600–660 mm)`,
    });
  }
  return issues;
}

export const STAIR_CODE_REGIONS = Object.keys(PRESETS) as CodeRegion[];
