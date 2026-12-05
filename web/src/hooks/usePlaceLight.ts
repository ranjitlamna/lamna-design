import { useCallback, useEffect, useRef } from 'react';
import { isAxiosError } from 'axios';
import { refrigeratorWorktopConflicts } from '@lamna/parametric';
import type { DecorInstance, LightFixture } from '@lamna/types';
import { toast } from 'sonner';
import { useOptionalDesignId } from '../components/workspace/dock/DesignContext';
import { useDesignStore } from '../stores/design.store';
import { designApi } from '../lib/api';
import { formatUserFacingError } from '../lib/apiErrors';

function canPlaceDecor(roomId: string, item: DecorInstance) {
  const room = useDesignStore.getState().state.rooms.find(room => room.id === roomId);
  if (!room) return false;
  if (!refrigeratorWorktopConflicts(room, item).length) return true;
  toast.error('Refrigerator overlaps a worktop. Choose a clear position.', { id: 'refrigerator-worktop-placement' });
  return false;
}

function useMarkedPlacement<T extends LightFixture | DecorInstance>(kind: 'light' | 'appliance',
  add: (roomId: string, instance: T, reserved?: Record<string, number>) => void,
  canPlace?: (roomId: string, instance: T) => boolean) {
  const designId = useOptionalDesignId();
  const active = useRef(designId);
  useEffect(() => {
    active.current = designId;
    return () => { active.current = null; };
  }, [designId]);
  return useCallback(async (roomId: string, instance: T) => {
    if (canPlace && !canPlace(roomId, instance)) return false;
    if (!designId || !navigator.onLine) {
      add(roomId, instance);
      return true;
    }
    try {
      const reserve = () => designApi.post<{ drawingNumber: number; register: Record<string, number> }>(
        '/designs/' + encodeURIComponent(designId) + '/' + kind + '-marks',
        kind === 'light' ? { roomId, fixtureId: instance.id } : { roomId, instanceId: instance.id });
      const reservation = await reserve().catch(async error => {
        if (!isAxiosError(error) || error.response?.status !== 429) throw error;
        const seconds = Number(error.response.headers['retry-after'] ?? 60);
        if (!Number.isFinite(seconds) || seconds < 0 || seconds > 60) throw error;
        toast.info('Waiting to reserve a drawing number. Placement will retry automatically.', { id: 'drawing-number-delay' });
        await new Promise(resolve => setTimeout(resolve, 1000 * (seconds + 1)));
        if (active.current !== designId || !useDesignStore.getState().state.rooms.some(r => r.id === roomId) ||
          (canPlace && !canPlace(roomId, instance))) return null;
        return reserve();
      });
      if (!reservation) return false;
      const { data } = reservation;
      if (active.current !== designId || (canPlace && !canPlace(roomId, instance))) return false;
      add(roomId, { ...instance, drawingNumber: data.drawingNumber }, data.register);
      return true;
    } catch (error) {
      toast.error(formatUserFacingError(error, 'Could not reserve a ' + kind + ' mark. Try placing the item again.'));
      return false;
    }
  }, [designId, kind, add, canPlace]);
}

export function usePlaceLight() {
  return useMarkedPlacement<LightFixture>('light', useDesignStore(s => s.addLight));
}

export function usePlaceDecor() {
  return useMarkedPlacement<DecorInstance>('appliance', useDesignStore(s => s.addDecor), canPlaceDecor);
}
