/** Round-trip optimizer UI fields through CutlistRow.info for nest API. */
export interface OptimizerRowMeta {
  c?: string;
  sa?: string;
  gm?: string;
  gs?: number;
  desc?: string;
}

const PREFIX = '__lamna:';

export function encodeOptimizerRowInfo(part: {
  component?: string;
  subAssembly?: string;
  grainMatchGroup?: string;
  grainMatchSeq?: number;
  description?: string;
  info?: string;
}): string {
  const userInfo = part.info?.startsWith(PREFIX) ? '' : part.info || '';
  const meta: OptimizerRowMeta = {
    c: part.component || '',
    sa: part.subAssembly || '',
    gm: part.grainMatchGroup || undefined,
    gs: part.grainMatchSeq ?? undefined,
    desc: part.description || '',
  };
  const hasMeta =
    meta.c || meta.sa || meta.gm || meta.gs != null || (meta.desc && meta.desc !== userInfo);
  if (!hasMeta) return userInfo;
  return `${PREFIX}${JSON.stringify(meta)}__${userInfo}`;
}

export function decodeOptimizerRowInfo(info: string | undefined): {
  component: string;
  subAssembly: string;
  grainMatchGroup?: string;
  grainMatchSeq?: number;
  description: string;
  info?: string;
} {
  const raw = info || '';
  if (!raw.startsWith(PREFIX)) {
    return { component: '', subAssembly: '', description: raw, info: raw };
  }
  const end = raw.indexOf('__', PREFIX.length);
  if (end < 0) {
    return { component: '', subAssembly: '', description: raw, info: raw };
  }
  const userInfo = raw.slice(end + 2);
  try {
    const m = JSON.parse(raw.slice(PREFIX.length, end)) as OptimizerRowMeta;
    return {
      component: m.c || '',
      subAssembly: m.sa || '',
      grainMatchGroup: m.gm || undefined,
      grainMatchSeq: m.gs ?? undefined,
      description: m.desc || userInfo,
      info: userInfo,
    };
  } catch {
    return { component: '', subAssembly: '', description: raw, info: raw };
  }
}
