import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useAuthStore } from '../../stores/auth.store';
import { useOptionalDesignId } from '../workspace/dock/DesignContext';
import { usePresence, type PresenceCamera, type PresencePeer } from '../../hooks/usePresence';
import { useYjsDesignBridge } from '../../hooks/useYjsDesignBridge';

const Ctx = createContext<{
  peers: PresencePeer[];
  sendCursor: (x: number, y: number) => void;
  sendCamera: (camera: PresenceCamera) => void;
  sendSelection: (s: { kind: string; id: string; roomId?: string } | null) => void;
} | null>(null);

const EMPTY_PEERS: PresencePeer[] = [];
const noopCursor = () => {};
const noopCamera = () => {};
const noopSelection = () => {};

export function DesignPresenceProvider({
  children,
  designId,
  shareToken,
  displayName,
}: {
  children: ReactNode;
  designId?: string | null;
  shareToken?: string | null;
  displayName?: string;
}) {
  const contextId = useOptionalDesignId();
  const id = designId ?? contextId;
  const authDisplayName = useAuthStore((s) => s.user?.fullName?.trim() || s.user?.email || 'User');
  const p = usePresence({
    designId: id,
    displayName: displayName?.trim() || authDisplayName,
    enabled: !!id,
    shareToken,
  });
  useYjsDesignBridge(id ?? null, !!id && !shareToken);

  const value = useMemo(
    () => ({
      peers: p.peers,
      sendCursor: p.sendCursor,
      sendCamera: p.sendCamera,
      sendSelection: p.sendSelection,
    }),
    [p.peers, p.sendCursor, p.sendCamera, p.sendSelection]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useDesignPresence() {
  const v = useContext(Ctx);
  if (!v) {
    return {
      peers: EMPTY_PEERS,
      sendCursor: noopCursor,
      sendCamera: noopCamera,
      sendSelection: noopSelection,
    };
  }
  return v;
}
