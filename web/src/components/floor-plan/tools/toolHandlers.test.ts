import { describe, expect, it } from 'vitest';
import { TOOL_HANDLERS } from './index';
import { measureTool } from './MeasureTool';

describe('TOOL_HANDLERS', () => {
  it('maps the toolbar Dimension tool to the linear dimension handler', () => {
    expect(TOOL_HANDLERS.dimension).toBe(measureTool);
  });

  it('has a handler for every draft tool exposed in the SketchUp toolbar', () => {
    const toolbarDraftTools = [
      'door',
      'window',
      'draft-polyline',
      'draft-spline',
      'offset',
      'fillet',
      'trim',
      'extend',
      'draft-arc',
      'leader',
      'area-tag',
      'hatch',
      'dimension',
      'angular',
    ] as const;
    for (const id of toolbarDraftTools) {
      expect(TOOL_HANDLERS[id], `missing handler for ${id}`).toBeDefined();
    }
  });
});
