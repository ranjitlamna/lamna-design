import type { Space } from '@lamna/types';
import { panelsOf } from './panelsOf.js';

// Manufacturer-listed stock, not the span of a rendered swatch photograph.
const fineTouchSuedeSheets = new Map([
  ['701', { decor: 'celticoak', width: 1200, length: 2400, link: 'https://finetouch.co.in/decorative-laminate/woodgrains-sf/sf-701/' }],
  ['702', { decor: 'butterscotchoak', width: 1200, length: 2400, link: 'https://finetouch.co.in/decorative-laminate/woodgrains-sf/sf-702/' }],
]);

function publishedSheet(name: string) {
  const match = /^finetouch(?:sf(\d+)|(\d+)sf)([a-z]*)$/.exec(name.toLowerCase().replace(/[\s_-]+/g, ''));
  if (!match) return;
  const sheet = fineTouchSuedeSheets.get((match[1] ?? match[2])!);
  return sheet && (!match[3] || match[3] === sheet.decor) ? sheet : undefined;
}

/** Report certain physical conflicts without treating a photo crop or an unverified name as stock. */
export function laminateSheetCoverageIssues(room: Pick<Space, 'modules' | 'moduleStyles'>) {
  const styles = new Map(room.moduleStyles?.map(style => [style.moduleId, style]));
  return room.modules.flatMap(module => {
    if (module.hidden || module.type === 'massing' || module.importMeshGeometry) return [];
    return panelsOf(module, undefined, { style: styles.get(module.id) }).flatMap(panel => {
      if (panel.role !== 'shutter' && panel.role !== 'drawer-front') return [];
      const finish = panel.panelMaterials?.outer ?? panel.panelMaterials?.inner;
      const sheet = finish && publishedSheet(finish.name);
      if (!sheet) return [];
      const { width, length } = panel;
      if (Math.min(width, length) <= sheet.width && Math.max(width, length) <= sheet.length) return [];
      return [{ panelId: panel.id, moduleId: module.id, part: panel.name, finish: finish.name, width, length,
        sheetWidth: sheet.width, sheetLength: sheet.length, source: sheet.link }];
    });
  });
}
