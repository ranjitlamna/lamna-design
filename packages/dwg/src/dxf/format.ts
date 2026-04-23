/**
 * Tiny helpers for assembling DXF "tagged value" text. Each tag is two
 * lines: a numeric group code, then its value. We use \n for newlines —
 * AutoCAD/LibreCAD/QCAD all accept LF input regardless of platform.
 */

export type DxfTag = [code: number, value: string | number];

export function encodeTags(tags: DxfTag[]): string {
  const out: string[] = [];
  for (const [code, value] of tags) {
    out.push(String(code));
    out.push(typeof value === 'number' ? formatNumber(value) : String(value));
  }
  out.push(''); // trailing newline
  return out.join('\n');
}

export function formatNumber(n: number): string {
  if (!Number.isFinite(n)) return '0';
  // Six decimals is more than enough for mm geometry while staying compact.
  const fixed = n.toFixed(6);
  // Strip trailing zeros (but keep at least "0").
  return fixed.replace(/\.?0+$/, '') || '0';
}

/**
 * Convert raw DXF text to an iterator of (code, value) pairs. We accept
 * either CRLF or LF line endings and tolerate trailing whitespace, since
 * many CAD apps emit \r\n.
 */
export function* iterTags(text: string): Generator<{ code: number; value: string }> {
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length - 1; i += 2) {
    const codeRaw = lines[i]?.trim();
    const valueRaw = lines[i + 1] ?? '';
    if (codeRaw === undefined) continue;
    const code = Number(codeRaw);
    if (!Number.isInteger(code)) continue;
    yield { code, value: valueRaw.replace(/\s+$/, '') };
  }
}
