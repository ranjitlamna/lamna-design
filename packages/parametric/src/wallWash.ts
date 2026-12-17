import type { LightFixture } from '@lamna/types';

type WallWashFixture = Pick<LightFixture, 'kind' | 'style' | 'x' | 'y' | 'z' | 'wallWash'>;
const radians = Math.PI / 180;

function smoothStep(value: number) {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
}

export function wallWashSetbackMm(fixture: WallWashFixture) {
  const target = fixture.wallWash;
  if (fixture.kind !== 'wall-wash' || fixture.style || !target) return undefined;
  const angle = target.angleDeg * radians;
  return Math.abs(-(target.x - fixture.x) * Math.sin(angle) + (target.y - fixture.y) * Math.cos(angle));
}

/** Compensate distance and incidence on a defined vertical receiver, then feather its perimeter. */
export function wallWashDistribution(fixture: WallWashFixture) {
  const target = fixture.wallWash;
  const setback = wallWashSetbackMm(fixture);
  if (!target || setback === undefined || setback < 50) return undefined;

  const angle = target.angleDeg * radians;
  const widthX = Math.cos(angle);
  const widthY = Math.sin(angle);
  const normalX = -widthY;
  const normalY = widthX;
  const offsetX = fixture.x - target.x;
  const offsetY = fixture.y - target.y;
  const normalDistance = -(offsetX * normalX + offsetY * normalY);
  const widthOffset = offsetX * widthX + offsetY * widthY;
  const heightOffset = fixture.z - target.z;
  const effectiveArea = (1.07 * .895 * target.widthMm * target.heightMm) / 1e6;

  return (x: number, y: number, z: number) => {
    const incidence = x * normalX + y * normalY;
    if (incidence * normalDistance <= 0) return 0;
    const distance = normalDistance / incidence;
    const u = Math.abs((widthOffset + distance * (x * widthX + y * widthY)) / target.widthMm);
    const v = (heightOffset + distance * z) / target.heightMm + .5;
    const feather = smoothStep((.64 - u) / .21) * smoothStep((v - .01) / .105) * smoothStep((1.005 - v) / .095);
    // I = E r² / cos(theta). The effective area includes the feathered border.
    return feather ? 100 * feather * (distance / 1000) ** 2 / (effectiveArea * Math.abs(incidence)) : 0;
  };
}

export function wallWashIes(fixture: WallWashFixture) {
  const intensity = wallWashDistribution(fixture);
  const target = fixture.wallWash;
  if (!intensity || !target) return undefined;

  // Include the exact centre direction and samples offset into both dimensions
  // so a far, narrow receiver cannot fall between the regular one-degree samples.
  const vertical = new Set(Array.from({ length: 181 }, (_, index) => index));
  const horizontal = new Set(Array.from({ length: 361 }, (_, index) => index));
  const angle = target.angleDeg * radians;
  for (const u of [-.6, -.4, -.2, 0, .2, .4, .6]) {
    for (const v of [-.48, -.32, -.16, 0, .16, .32, .48]) {
      const x = target.x - fixture.x + u * target.widthMm * Math.cos(angle);
      const y = target.y - fixture.y + u * target.widthMm * Math.sin(angle);
      const z = target.z - fixture.z + v * target.heightMm;
      const polar = Math.atan2(Math.hypot(x, y), -z) / radians;
      const azimuth = (Math.atan2(-x, y) / radians + 360) % 360;
      // Existing full-degree beams retain exactly the tested sampling in their useful lobe.
      if (Math.min(target.widthMm, target.heightMm) / Math.hypot(x, y, z) < .08) {
        vertical.add(Number(polar.toFixed(5)));
        horizontal.add(Number(azimuth.toFixed(5)));
      }
    }
  }
  const azimuths = [...horizontal].sort((a, b) => a - b);
  const polars = [...vertical].sort((a, b) => a - b);
  const directions = polars.map(polar => [Math.sin(polar * radians), -Math.cos(polar * radians)] as const);
  const table = azimuths.map(azimuth => {
    const h = (azimuth % 360) * radians;
    const x = -Math.sin(h);
    const y = Math.cos(h);
    return directions.map(([radius, z]) => Number(intensity(radius * x, radius * y, z).toFixed(4)));
  });

  // Keep the two dark adjacent samples used by Cycles' interpolation at the beam boundary.
  // Keep the poles and both copies of the periodic end angle for Type C export.
  const columns = polars.map((_, index) => table.some(row => row[index]! > 0));
  const rows = table.map(row => row.some(value => value > 0));
  if (!rows.some(Boolean)) return undefined;
  const keep = (active: boolean[], index: number) => index < 2 || index >= active.length - 2 ||
    active.slice(Math.max(0, index - 2), index + 3).some(Boolean);
  const keptColumns = polars.map((_, index) => index).filter(index => keep(columns, index));
  const keptRows = azimuths.map((_, index) => index).filter(index => keep(rows, index));
  return ['IESNA:LM-63-2002', '[TEST] Lamna analytic wall wash', 'TILT=NONE',
    `1 -1 1 ${keptColumns.length} ${keptRows.length} 1 2 0 0 0`, '1 1 1',
    keptColumns.map(index => polars[index]).join(' '),
    keptRows.map(index => azimuths[index]).join(' '),
    ...keptRows.map(row => keptColumns.map(column => table[row]![column]).join(' ')),
  ].join('\n') + '\n';
}
