import { describe, expect, it } from 'vitest';
import {
  CreateConstructionMethodRequestSchema,
  SetConstructionMethodTypeDefaultRequestSchema,
} from '@lamna/types';
import { rowToDto } from './construction-method.service.js';

describe('construction-method.service', () => {
  it('rowToDto parses JSON blobs into typed fields', () => {
    const dto = rowToDto({
      id: 'cm1',
      orgId: 'org-a',
      name: 'Standard 18mm',
      carcassMaterial: 'BWR Ply',
      backMaterial: '6mm MDF',
      edgebandSpecJson: JSON.stringify({ carcass: { front: '1mm white' } }),
      hardwareJson: JSON.stringify([{ sku: 'HINGE-110', qty: 2, partType: 'door-front' }]),
      machiningDefaultsJson: JSON.stringify({ dadoDepth: 8 }),
      isOrgDefault: true,
      createdAt: new Date('2026-06-13T12:00:00.000Z'),
      updatedAt: new Date('2026-06-13T12:00:00.000Z'),
    });
    expect(dto.edgebandSpec.carcass?.front).toBe('1mm white');
    expect(dto.hardware).toHaveLength(1);
    expect(dto.hardware[0]?.sku).toBe('HINGE-110');
    expect(dto.machiningDefaults).toEqual({ dadoDepth: 8 });
    expect(dto.isOrgDefault).toBe(true);
  });

  it('rowToDto tolerates invalid JSON with safe fallbacks', () => {
    const dto = rowToDto({
      id: 'cm2',
      orgId: 'org-a',
      name: 'Broken JSON',
      carcassMaterial: 'X',
      backMaterial: 'Y',
      edgebandSpecJson: '{not json',
      hardwareJson: '[]',
      machiningDefaultsJson: '',
      isOrgDefault: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    expect(dto.edgebandSpec).toEqual({});
    expect(dto.hardware).toEqual([]);
    expect(dto.machiningDefaults).toEqual({});
  });

  it('validates create + type-default request schemas', () => {
    expect(
      CreateConstructionMethodRequestSchema.safeParse({
        name: 'Method A',
        carcassMaterial: 'PU Painted MDF',
        backMaterial: '6mm MDF',
      }).success
    ).toBe(true);
    expect(
      SetConstructionMethodTypeDefaultRequestSchema.safeParse({
        moduleType: 'base',
        constructionMethodId: 'cm1',
      }).success
    ).toBe(true);
    expect(
      SetConstructionMethodTypeDefaultRequestSchema.safeParse({
        moduleType: 'invalid',
        constructionMethodId: 'cm1',
      }).success
    ).toBe(false);
  });
});
