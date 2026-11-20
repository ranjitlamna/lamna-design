/** Unwrap Plus list envelopes (`projects`, `data`, `items`, or a bare array). */
export function pickLpArray(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (raw && typeof raw === 'object') {
    const r = raw as { data?: unknown; items?: unknown; projects?: unknown };
    if (Array.isArray(r.data)) return r.data;
    if (Array.isArray(r.items)) return r.items;
    if (Array.isArray(r.projects)) return r.projects;
  }
  return [];
}
