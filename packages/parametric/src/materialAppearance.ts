/** Display fallback for catalogue finishes without a measured albedo texture. */
const swatches: Record<string, string> = {
  white: '#f5f5f4', ivory: '#e6deca', walnut: '#6b3f25', grey: '#9ca3af', gray: '#9ca3af',
  oak: '#c69c6d', ash: '#cbbb9e', mdf: '#d4a373', plywood: '#deb887', hdhmr: '#b89e73',
  bwr: '#d2af86', bwp: '#d2af86', ply: '#deb887',
  glass: '#bae6fd', marble: '#e5e4e2', granite: '#3a3a3c', quartz: '#d9d7d3',
  black: '#28282a', skirting: '#303338', countertop: '#d6d3d1', steel: '#a1a4a6',
};
/** Nominal display properties when a catalogue entry has no measured PBR maps. */
export function stockSurface(name: string) {
  const stainless = /^(?:ss-finish|stainless[- ]steel)(?:$|[- ])/.test(name.trim().toLowerCase());
  return stainless ? { roughness: 0.32, metalness: 0.8 } : undefined;
}
export function colorForMaterialName(name: string): string {
  const lower = name.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(lower)) return lower;
  if (lower === 'ss-finish') return swatches.steel!;
  const words = lower.split(/[^a-z0-9]+/);
  const match = words.find(word => ['white', 'black', 'ivory', 'grey', 'gray'].includes(word))
    ?? words.find(word => Object.hasOwn(swatches, word));
  if (match) return swatches[match]!;
  let hash = 0;
  for (const char of lower) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
  const channels = [16, 8, 0].map(shift => 105 + ((hash >>> shift) & 0x5f));
  return '#' + channels.map(value => value.toString(16).padStart(2, '0')).join('');
}
