import type { LightFixture } from '@lamna/types';

/** Row in the built-in lighting SKU picker (BI-W2). */
export interface LightingCatalogRow {
  id: string;
  label: string;
  kind: Exclude<LightFixture['kind'], 'rectangular-area'>;
  iesPreset?: LightFixture['iesPreset'];
  lumens?: number;
  beamDeg?: number;
  kelvin?: number;
  style?: LightFixture['style'];
  length?: number;
  mountZ?: number;
}

/**
 * ≥30 starter fixtures for spec sheets and quick placement.
 * IES distribution in renders uses `iesPreset` / optional `iesUrl` on the fixture;
 * lux heatmap uses {@link catalogCandelaRatio} when any fixture carries those fields.
 */
export const LIGHTING_CATALOG: LightingCatalogRow[] = [
  { id: 'led-panel', label: 'Recessed LED panel 300 mm', kind: 'recessed', style: 'led-panel', lumens: 1800, kelvin: 4000 },
  { id: 'cob-downlight', label: 'Recessed COB downlight 36°', kind: 'recessed', style: 'cob-downlight', lumens: 780, beamDeg: 36, kelvin: 3000 },
  { id: 'led-profile', label: 'Linear LED profile 1.2 m', kind: 'strip', style: 'led-profile', length: 1200, lumens: 960, kelvin: 3000 },
  { id: 'mini-spot', label: 'Miniature accent spot 20°', kind: 'spot', style: 'mini-spot', lumens: 320, beamDeg: 20, kelvin: 3000 },
  { id: 'magnetic-track', label: 'Magnetic track with three spot heads', kind: 'track', style: 'magnetic-track', length: 1200, lumens: 1440, beamDeg: 30, kelvin: 3000 },
  { id: 'vanity-bar', label: 'Diffused vanity bar 600 mm', kind: 'strip', style: 'vanity-bar', length: 600, mountZ: 2080, lumens: 650, kelvin: 3500 },
  { id: 'lc-01', label: '4″ narrow downlight', kind: 'recessed', iesPreset: 'recessed-narrow', lumens: 620, beamDeg: 18, kelvin: 2700 },
  { id: 'lc-02', label: '4″ narrow 3K', kind: 'recessed', iesPreset: 'recessed-narrow', lumens: 680, beamDeg: 18, kelvin: 3000 },
  { id: 'lc-03', label: '4″ narrow 4K', kind: 'recessed', iesPreset: 'recessed-narrow', lumens: 700, beamDeg: 18, kelvin: 4000 },
  { id: 'lc-04', label: '6″ wide downlight', kind: 'recessed', iesPreset: 'recessed-wide', lumens: 1100, beamDeg: 38, kelvin: 3000 },
  { id: 'lc-05', label: '6″ wide 2.7K', kind: 'recessed', iesPreset: 'recessed-wide', lumens: 1050, beamDeg: 38, kelvin: 2700 },
  { id: 'lc-06', label: '6″ wide 4K', kind: 'recessed', iesPreset: 'recessed-wide', lumens: 1150, beamDeg: 38, kelvin: 4000 },
  { id: 'lc-07', label: '8″ wide high output', kind: 'recessed', iesPreset: 'recessed-wide', lumens: 1600, beamDeg: 42, kelvin: 3500 },
  { id: 'lc-08', label: 'Adjustable gimbal narrow', kind: 'spot', iesPreset: 'spot-track', lumens: 720, beamDeg: 16, kelvin: 3000 },
  { id: 'lc-09', label: 'Adjustable gimbal wide', kind: 'spot', iesPreset: 'recessed-wide', lumens: 900, beamDeg: 36, kelvin: 3000 },
  { id: 'lc-10', label: 'Track spot 14°', kind: 'track', iesPreset: 'spot-track', lumens: 640, beamDeg: 14, kelvin: 3500 },
  { id: 'lc-11', label: 'Track flood 35°', kind: 'track', iesPreset: 'recessed-wide', lumens: 980, beamDeg: 35, kelvin: 3500 },
  { id: 'lc-12', label: 'Wall grazer narrow', kind: 'wall-wash', iesPreset: 'wall-wash', lumens: 820, beamDeg: 28, kelvin: 3000 },
  { id: 'lc-13', label: 'Wall wash 55°', kind: 'wall-wash', iesPreset: 'wall-wash', lumens: 900, beamDeg: 55, kelvin: 3000 },
  { id: 'lc-14', label: 'Cove LED warm', kind: 'cove', iesPreset: 'cove-strip', lumens: 420, beamDeg: 95, kelvin: 2700 },
  { id: 'lc-15', label: 'Cove LED neutral', kind: 'cove', iesPreset: 'cove-strip', lumens: 450, beamDeg: 95, kelvin: 3500 },
  { id: 'lc-16', label: 'Under-cabinet strip', kind: 'strip', style: 'under-cabinet-strip', length: 600, mountZ: 1450, lumens: 380, kelvin: 3000 },
  { id: 'lc-17', label: 'Shelf strip neutral', kind: 'strip', style: 'shelf-strip', length: 600, mountZ: 1500, lumens: 520, kelvin: 4000 },
  { id: 'lc-18', label: 'Pendant bowl small', kind: 'pendant', iesPreset: 'pendant', lumens: 680, beamDeg: 75, kelvin: 2700 },
  { id: 'lc-19', label: 'Pendant bowl medium', kind: 'pendant', iesPreset: 'pendant', lumens: 980, beamDeg: 78, kelvin: 3000 },
  { id: 'lc-20', label: 'Pendant drum 40cm', kind: 'pendant', iesPreset: 'pendant', lumens: 1200, beamDeg: 82, kelvin: 3000 },
  { id: 'lc-21', label: 'Mini pendant accent', kind: 'pendant', iesPreset: 'pendant', lumens: 420, beamDeg: 70, kelvin: 2700 },
  { id: 'lc-22', label: 'Linear pendant 1.2m', kind: 'pendant', iesPreset: 'pendant', lumens: 2400, beamDeg: 85, kelvin: 3500 },
  { id: 'lc-23', label: 'Surface cylinder narrow', kind: 'spot', iesPreset: 'recessed-narrow', lumens: 700, beamDeg: 20, kelvin: 3000 },
  { id: 'lc-24', label: 'Surface cylinder flood', kind: 'spot', iesPreset: 'recessed-wide', lumens: 1050, beamDeg: 40, kelvin: 3000 },
  { id: 'lc-25', label: 'Emergency downlight twin', kind: 'recessed', iesPreset: 'recessed-wide', lumens: 900, beamDeg: 55, kelvin: 4000 },
  { id: 'lc-26', label: 'Wet-rated shower 3K', kind: 'recessed', iesPreset: 'recessed-narrow', lumens: 600, beamDeg: 24, kelvin: 3000 },
  { id: 'lc-27', label: 'Corridor wide spacing', kind: 'recessed', iesPreset: 'recessed-wide', lumens: 1000, beamDeg: 45, kelvin: 4000 },
  { id: 'lc-28', label: 'Office task grid', kind: 'recessed', iesPreset: 'recessed-wide', lumens: 1250, beamDeg: 40, kelvin: 4000 },
  { id: 'lc-29', label: 'Gallery accent spot', kind: 'spot', iesPreset: 'spot-track', lumens: 580, beamDeg: 12, kelvin: 3000 },
  { id: 'lc-30', label: 'Retail track triple', kind: 'track', iesPreset: 'spot-track', lumens: 1800, beamDeg: 22, kelvin: 4000 },
  { id: 'lc-31', label: 'Bedside wall-wash pair', kind: 'wall-wash', iesPreset: 'wall-wash', lumens: 760, beamDeg: 48, kelvin: 2700 },
  { id: 'lc-32', label: 'Stair tread narrow', kind: 'recessed', iesPreset: 'recessed-narrow', lumens: 320, beamDeg: 25, kelvin: 3000 },
];
