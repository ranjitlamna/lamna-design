import { describe, expect, it } from 'vitest';
import { buildNestUpstreamBody, buildNestUpstreamHeaders, NestRequestSchema } from './nesting.js';

const validRow = {
  panel: 'Side L',
  copies: 1,
  thick: 18,
  width: 560,
  length: 720,
  material: 'PLY-18',
  f: '',
  b: '',
  l: '',
  r: '',
  info: '',
};

const validBoard = { material: 'PLY-18', thick: 18, width: 1220, length: 2440, kerf: 4 };

describe('NestRequestSchema', () => {
  it('rejects invalid machine enum', () => {
    const parsed = NestRequestSchema.safeParse({
      rows: [validRow],
      boards: [validBoard],
      machine: 'table-saw',
    });
    expect(parsed.success).toBe(false);
  });

  it('accepts beam-saw and panel-saw machine modes', () => {
    for (const machine of ['beam-saw', 'panel-saw'] as const) {
      const parsed = NestRequestSchema.safeParse({ rows: [validRow], boards: [validBoard], machine });
      expect(parsed.success).toBe(true);
      if (parsed.success) expect(parsed.data.machine).toBe(machine);
    }
  });
});

describe('buildNestUpstreamHeaders', () => {
  it('includes X-Requested-With for LamnaPlus CSRF gate', () => {
    const headers = buildNestUpstreamHeaders('tok-abc');
    expect(headers['X-Requested-With']).toBe('XMLHttpRequest');
    expect(headers.Authorization).toBe('Bearer tok-abc');
    expect(headers.Cookie).toBe('auth_token=tok-abc');
  });
});

describe('buildNestUpstreamBody', () => {
  it('forwards machine verbatim in upstream JSON body', () => {
    const body = buildNestUpstreamBody({
      rows: [validRow],
      boards: [validBoard],
      machine: 'beam-saw',
    });
    expect(body).toEqual({ rows: [validRow], boards: [validBoard], machine: 'beam-saw' });
  });

  it('omits machine when unset (legacy CNC path)', () => {
    const body = buildNestUpstreamBody({ rows: [validRow], boards: [validBoard] });
    expect(body).toEqual({ rows: [validRow], boards: [validBoard] });
    expect('machine' in body).toBe(false);
  });
});
