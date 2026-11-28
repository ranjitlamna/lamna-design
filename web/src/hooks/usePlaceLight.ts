import { useCallback, useEffect, useRef } from 'react';
import type { DecorInstance, LightFixture } from '@lamna/types';
import { toast } from 'sonner';
import { useOptionalDesignId } from '../components/workspace/dock/DesignContext';
import { useDesignStore } from '../stores/design.store';
import { designApi } from '../lib/api';
import { formatUserFacingError } from '../lib/apiErrors';

function useMarkedPlacement<T extends LightFixture | DecorInstance>(kind: 'light' | 'appliance',
  add: (roomId: string, instance: T, reserved?: Record<string, number>) => void) {
  const designId = useOptionalDesignId();
  const active = useRef(designId);
  useEffect(() => {
    active.current = designId;
    return () => { active.current = null; };
  }, [designId]);
  return useCallback(async (roomId: string, instance: T) => {
    if (!designId || !navigator.onLine) {
      add(roomId, instance);
      return;
    }
    try {
      const { data } = await designApi.post<{ drawingNumber: number; register: Record<string, number> }>(
        '/designs/' + encodeURIComponent(designId) + '/' + kind + '-marks',
        kind === 'light' ? { roomId, fixtureId: instance.id } : { roomId, instanceId: instance.id });
      if (active.current === designId) add(roomId, { ...instance, drawingNumber: data.drawingNumber }, data.register);
    } catch (error) {
      toast.error(formatUserFacingError(error, 'Could not reserve a ' + kind + ' mark. Try placing the item again.'));
    }
  }, [designId, kind, add]);
}

export function usePlaceLight() {
  return useMarkedPlacement<LightFixture>('light', useDesignStore(s => s.addLight));
}

export function usePlaceDecor() {
  return useMarkedPlacement<DecorInstance>('appliance', useDesignStore(s => s.addDecor));
}
