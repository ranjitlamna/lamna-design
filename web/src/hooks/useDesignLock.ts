import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { designApi } from '../lib/api';
import { useDesignStore } from '../stores/design.store';

export type WorkflowLockReason = 'review' | 'print';

export interface DesignLock {
  designId: string;
  lockedByUserId: string | null;
  lockedAt: string | null;
  isMine: boolean;
  /** Hard freeze. Null when the file is open for edits. */
  workflowLock: WorkflowLockReason | null;
  workflowLockedByUserId: string | null;
  workflowLockedAt: string | null;
  workflowLockIsMine: boolean;
}

export function useDesignLock(designId: string | null | undefined) {
  return useQuery({
    queryKey: ['design-lock', designId],
    enabled: !!designId,
    queryFn: async () => {
      const res = await designApi.get<DesignLock>(`/designs/${designId}/lock`);
      return res.data;
    },
    refetchInterval: 15_000,
  });
}

export function useAcquireDesignLock() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (designId: string) => {
      const res = await designApi.post<DesignLock>(`/designs/${designId}/lock`);
      return res.data;
    },
    onSuccess: (data) => qc.setQueryData(['design-lock', data.designId], { ...data, isMine: true }),
  });
}

/** Force-acquire when another user holds the lock (stale lock or admin only). */
export function useTakeoverDesignLock() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (designId: string) => {
      const res = await designApi.post<DesignLock>(`/designs/${designId}/lock/takeover`);
      return res.data;
    },
    onSuccess: (data) => qc.setQueryData(['design-lock', data.designId], { ...data, isMine: true }),
  });
}

/** Notify the current lock holder (bell / email per prefs) — advisory only. */
export function useRequestLockRelease() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { designId: string; note?: string }) => {
      await designApi.post(`/designs/${input.designId}/lock/request-release`, {
        note: input.note,
      });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
}

export function useReleaseDesignLock() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (designId: string) => {
      await designApi.delete(`/designs/${designId}/lock`);
      return designId;
    },
    onSuccess: (designId) =>
      qc.setQueryData<DesignLock>(['design-lock', designId], (prev) => ({
        designId,
        lockedByUserId: null,
        lockedAt: null,
        isMine: false,
        workflowLock: prev?.workflowLock ?? null,
        workflowLockedByUserId: prev?.workflowLockedByUserId ?? null,
        workflowLockedAt: prev?.workflowLockedAt ?? null,
        workflowLockIsMine: prev?.workflowLockIsMine ?? false,
      })),
  });
}

export function useSetWorkflowLock() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { designId: string; reason: WorkflowLockReason }) => {
      const res = await designApi.post<DesignLock>(`/designs/${input.designId}/workflow-lock`, {
        reason: input.reason,
      });
      return res.data;
    },
    onSuccess: (data) => {
      qc.setQueryData(['design-lock', data.designId], data);
      useDesignStore.getState().setWorkflowLocked(true);
    },
  });
}

export function useClearWorkflowLock() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (designId: string) => {
      const res = await designApi.delete<DesignLock>(`/designs/${designId}/workflow-lock`);
      return res.data;
    },
    onSuccess: (data) => {
      qc.setQueryData(['design-lock', data.designId], data);
      useDesignStore.getState().setWorkflowLocked(false);
    },
  });
}
