import type { TitleBlock } from '@lamna/types';

export interface TitleBlockTemplate {
  id: string;
  label: string;
  fields: Pick<TitleBlock, 'clientName' | 'drawnBy' | 'projectCode' | 'approvedBy'>;
}

/** Org presets for auto-generate title blocks (T5.2). */
export const TITLE_BLOCK_TEMPLATES: TitleBlockTemplate[] = [
  {
    id: 'blank',
    label: 'Blank',
    fields: {},
  },
  {
    id: 'standard',
    label: 'Standard project',
    fields: {
      clientName: 'Client name',
      drawnBy: 'Designer',
      projectCode: 'PROJ-001',
    },
  },
  {
    id: 'residential',
    label: 'Residential client',
    fields: {
      clientName: 'Homeowner',
      drawnBy: 'Design team',
      projectCode: 'RES-001',
      approvedBy: 'Project lead',
    },
  },
  {
    id: 'commercial',
    label: 'Commercial fit-out',
    fields: {
      clientName: 'Contractor / GC',
      drawnBy: 'Production CAD',
      projectCode: 'COM-001',
      approvedBy: 'Technical manager',
    },
  },
];

export function titleBlockFieldsFromTemplate(templateId: string): TitleBlockTemplate['fields'] {
  return TITLE_BLOCK_TEMPLATES.find((t) => t.id === templateId)?.fields ?? {};
}
