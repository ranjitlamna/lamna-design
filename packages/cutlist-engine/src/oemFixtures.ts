/**
 * OEM golden fixture loader — shared by regression tests and field-validation tooling.
 * Fixtures live in `backend/cutlist-engine/fixtures/oem/`.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { GuillotineCut } from './guillotineNesting.js';
import { buildMesQueueCsv, buildMesQueueJson, type MesQueueExportInput } from './mesQueueExport.js';
import {
  buildBiesseCpoutDocument,
  buildBiesseNc500Document,
  buildBiesseSelcoOsiDocument,
  buildHomagSawDocument,
  type HomagSawExportOptions,
  type SawProgramExportInput,
} from './sawProgramExport.js';
import { buildPtxDocument, type PtxExportInput, type PtxExportOptions, type PtxPartReq } from './ptxExport.js';

export interface OemFixturePart {
  partIndex: number;
  code: string;
  length: number;
  width: number;
  qty: number;
  grain?: 0 | 1 | 2;
  description?: string;
}

export interface OemFixtureBoardPart {
  partIndex: number;
  x: number;
  y: number;
  width: number;
  length: number;
}

export interface OemFixtureBoard {
  boardNumber: number;
  boardCode: string;
  materialName: string;
  width: number;
  length: number;
  thickness: number;
  parts: OemFixtureBoardPart[];
  cuts: GuillotineCut[];
}

export interface OemGoldenFixture {
  id: string;
  version: number;
  description?: string;
  jobName: string;
  jobCode: string;
  runId?: number;
  /** Fixed ISO timestamp for byte-stable MES JSON goldens. */
  generatedAt?: string;
  ptxOptions?: PtxExportOptions;
  homagOptions?: HomagSawExportOptions;
  parts: OemFixturePart[];
  boards: OemFixtureBoard[];
}

export interface OemGoldenExports {
  ptx: string;
  homagSaw: string;
  biesseCpout: string;
  biesseNc500: string;
  biesseOsi: string;
  mesQueueCsv: string;
  mesQueueJson: string;
}

const FIXTURE_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'oem');

export function oemFixturePath(fixtureId: string): string {
  return join(FIXTURE_DIR, `${fixtureId}.fixture.json`);
}

export function loadOemFixture(fixtureId: string): OemGoldenFixture {
  const raw = readFileSync(oemFixturePath(fixtureId), 'utf8');
  return JSON.parse(raw) as OemGoldenFixture;
}

export function goldenArtifactPath(fixtureId: string, artifact: string): string {
  return join(FIXTURE_DIR, `${fixtureId}.${artifact}`);
}

function toPtxInput(fixture: OemGoldenFixture): PtxExportInput {
  const parts: PtxPartReq[] = fixture.parts.map((p) => ({
    partIndex: p.partIndex,
    code: p.code,
    length: p.length,
    width: p.width,
    qty: p.qty,
    grain: p.grain,
    description: p.description,
  }));

  return {
    jobName: fixture.jobName,
    jobCode: fixture.jobCode,
    parts,
    options: fixture.ptxOptions,
    boards: fixture.boards.map((b, i) => ({
      boardNumber: b.boardNumber,
      materialIndex: i + 1,
      boardIndex: i + 1,
      materialName: b.materialName,
      width: b.width,
      length: b.length,
      thickness: b.thickness,
      parts: b.parts.map((p) => ({
        partIndex: p.partIndex,
        x: p.x,
        y: p.y,
        width: p.width,
        length: p.length,
      })),
      cuts: b.cuts,
    })),
  };
}

function toSawInput(fixture: OemGoldenFixture): SawProgramExportInput {
  return {
    jobName: fixture.jobName,
    jobCode: fixture.jobCode,
    homagOptions: fixture.homagOptions,
    boards: fixture.boards.map((b) => ({
      boardNumber: b.boardNumber,
      boardCode: b.boardCode,
      materialName: b.materialName,
      width: b.width,
      length: b.length,
      thickness: b.thickness,
      cuts: b.cuts,
      parts: b.parts.map((p) => ({ partIndex: p.partIndex })),
    })),
  };
}

function toMesInput(fixture: OemGoldenFixture): MesQueueExportInput {
  return {
    jobName: fixture.jobName,
    jobCode: fixture.jobCode,
    runId: fixture.runId,
    generatedAt: fixture.generatedAt,
    boards: fixture.boards.map((b) => ({
      boardNumber: b.boardNumber,
      boardCode: b.boardCode,
      materialName: b.materialName,
      width: b.width,
      length: b.length,
      thickness: b.thickness,
      cuts: b.cuts,
      parts: b.parts.map((p) => ({
        partIndex: p.partIndex,
        description: fixture.parts.find((fp) => fp.partIndex === p.partIndex)?.description,
      })),
    })),
  };
}

/** Build all OEM export artifacts from a loaded fixture (deterministic when fixture.generatedAt is set). */
export function buildOemGoldenExports(fixture: OemGoldenFixture): OemGoldenExports {
  const mesInput = toMesInput(fixture);
  return {
    ptx: buildPtxDocument(toPtxInput(fixture)),
    homagSaw: buildHomagSawDocument(toSawInput(fixture)),
    biesseCpout: buildBiesseCpoutDocument(toSawInput(fixture)),
    biesseNc500: buildBiesseNc500Document(toSawInput(fixture)),
    biesseOsi: buildBiesseSelcoOsiDocument(toSawInput(fixture)),
    mesQueueCsv: buildMesQueueCsv(mesInput),
    mesQueueJson: buildMesQueueJson(mesInput),
  };
}
