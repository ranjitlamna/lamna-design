export function readIesPhotometry(text: string) {
  const tilt = /^[^\S\r\n]*TILT=NONE[^\S\r\n]*\r?$/im.exec(text);
  if (!tilt) return null;
  const after = text.slice(tilt.index + tilt[0].length).trim();
  const values = after.split(/[\s,]+/).map(Number);
  const [,, multiplier, verticalCount, horizontalCount, type] = values;
  if (verticalCount == null || horizontalCount == null || type == null || multiplier == null
    || !Number.isSafeInteger(verticalCount) || !Number.isSafeInteger(horizontalCount)
    || verticalCount < 2 || horizontalCount < 1 || ![1, 2, 3].includes(type)
    || values.length !== 13 + verticalCount + horizontalCount + verticalCount * horizontalCount
    || !values.every(Number.isFinite) || Math.min(multiplier, values[10]!, values[11]!) <= 0) return null;

  const verticalAngles = values.slice(13, 13 + verticalCount);
  const horizontalAngles = values.slice(13 + verticalCount, 13 + verticalCount + horizontalCount);
  const candelas = values.slice(13 + verticalCount + horizontalCount);
  const isUnsorted = (angles: number[]) => angles.some((angle, i) => i > 0 && angle <= angles[i - 1]!);
  if (isUnsorted(verticalAngles) || isUnsorted(horizontalAngles)
    || candelas.some(value => value < 0) || !candelas.some(value => value > 0)) return null;
  if (type === 1 && (verticalAngles[0]! < 0 || verticalAngles.at(-1)! > 180
    || horizontalAngles[0]! < 0 || horizontalAngles.at(-1)! > 360)) return null;
  return { type, verticalAngles, horizontalAngles, candelas };
}

export type IesPhotometry = NonNullable<ReturnType<typeof readIesPhotometry>>;

function lowerAngleIndex(angles: number[], angle: number) {
  let lower = 0;
  let upper = angles.length - 1;
  while (upper - lower > 1) {
    const middle = (lower + upper) >>> 1;
    if (angles[middle]! <= angle) lower = middle;
    else upper = middle;
  }
  return lower;
}

export function typeCIntensitySampler(profile: IesPhotometry) {
  if (profile.type !== 1) return null;
  const { verticalAngles, horizontalAngles, candelas } = profile;
  const nv = verticalAngles.length;
  const peak = candelas.reduce((max, intensity) => Math.max(max, intensity), 0);
  const offset = horizontalAngles[0] === 90 ? 90 : 0;
  const planes = horizontalAngles.map(angle => angle - offset);
  const lastPlane = planes.at(-1)!;
  const gap = 360 - lastPlane;
  const wrapEnd = planes[0] === 0 && planes.length > 1
    && (Math.abs(planes[1]! - gap) < .0001 || Math.abs(lastPlane - planes.at(-2)! - gap) < .0001);

  return (vertical: number, horizontal: number) => {
    if (vertical < verticalAngles[0]! || vertical > verticalAngles[nv - 1]!) return 0;
    const v = lowerAngleIndex(verticalAngles, vertical);
    const polar = (vertical - verticalAngles[v]!) / (verticalAngles[v + 1]! - verticalAngles[v]!);
    const row = (h: number) => {
      const index = h * nv + v;
      return candelas[index]! * (1 - polar) + candelas[index + 1]! * polar;
    };
    if (planes.length === 1) return row(0) / peak;
    let angle = ((horizontal % 360) + 360) % 360;
    if ((lastPlane === 90 || lastPlane === 180) && angle > 180) angle = 360 - angle;
    if (lastPlane === 90 && angle > 90) angle = 180 - angle;
    if (angle < planes[0]!) return 0;
    if (angle > lastPlane) {
      if (!wrapEnd) return 0;
      const towardStart = (angle - lastPlane) / gap;
      return (row(planes.length - 1) * (1 - towardStart) + row(0) * towardStart) / peak;
    }
    const h = lowerAngleIndex(planes, angle);
    const azimuth = (angle - planes[h]!) / (planes[h + 1]! - planes[h]!);
    return (row(h) * (1 - azimuth) + row(h + 1) * azimuth) / peak;
  };
}
