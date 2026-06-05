/** Preview fill for swatches and wall paint when applying a material by name. */
export function colorForMaterialName(name: string): string {
  const presets: Record<string, string> = {
    'white laminate': '#f5f5f4',
    'walnut veneer': '#6b3f25',
    'grey melamine': '#9ca3af',
    'oak veneer': '#c69c6d',
    'mdf-18': '#d4a373',
    plywood: '#deb887',
    glass: '#bae6fd',
    marble: '#e5e4e2',
    granite: '#3a3a3c',
  };
  const lower = name.toLowerCase();
  if (presets[lower]) return presets[lower];
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  const hue = h % 360;
  return `hsl(${hue} 35% 65%)`;
}

export const LAMNA_DESIGN_MATERIAL_MIME = 'application/x-lamna-design-material';

export interface LamnaDesignMaterialDragPayload {
  name: string;
  id: string;
}
