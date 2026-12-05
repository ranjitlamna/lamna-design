import path from 'node:path';
import { collectFloorRollouts } from '@lamna/parametric';
import type { DesignState } from '@lamna/types';
import { env } from '../config/env.js';

export const personalModelPrefix = '/api/v1/catalog/personal-models/';

export function personalModelFile(filename: string) {
  return path.resolve(env.UPLOAD_DIR, '.personal-models', path.basename(filename));
}

export function designContainsPersonalModel(state: DesignState, id: string, url: string) {
  return collectFloorRollouts(state).some(floor => floor.rooms.some(room =>
    room.decor?.some(item => item.catalogItemId === id && item.catalogModel?.modelUrl === url)));
}

function personalModelReferences(state: DesignState | null | undefined) {
  const refs = new Map<string, {id:string; url:string}>();
  if (!state) return refs;
  for (const floor of collectFloorRollouts(state)) for (const room of floor.rooms) for (const item of room.decor ?? []) {
    const url = item.catalogModel?.modelUrl;
    if (url?.startsWith(personalModelPrefix)) {
      refs.set(JSON.stringify([item.catalogItemId,url]), {id:item.catalogItemId,url});
    }
  }
  return refs;
}

export function addedPersonalModels(previous: DesignState | null | undefined, next: DesignState) {
  const added = personalModelReferences(next);
  if (added.size) for (const key of personalModelReferences(previous).keys()) added.delete(key);
  return [...added.values()];
}
