import { usePresence } from '../../hooks/usePresence';
import { applyCameraBookmark } from '../../lib/previewCameraBookmark';
import { toast } from 'sonner';

interface Props {
  designId: string;
}

const COLORS = ['#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#ec4899'];
function colorFor(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return COLORS[Math.abs(h) % COLORS.length];
}

export function PresenceBadge({ designId }: Props) {
  const { peers, connected } = usePresence({ designId });

  const followPeer = (peerId: string) => {
    const peer = peers.find((p) => p.userId === peerId);
    if (!peer?.camera) {
      toast.message('Peer has no 3D view to follow yet — ask them to open 3D.');
      return;
    }
    applyCameraBookmark({
      id: `follow-${peerId}`,
      name: peer.name ?? 'Peer',
      position: peer.camera.position,
      target: peer.camera.target,
      fov: peer.camera.fov ?? 45,
      viewMode: 'perspective',
      editorViewMode: '3d',
    });
    toast.success(`Following ${peer.name?.trim() || peerId.slice(0, 6)}`);
  };

  return (
    <div
      className="flex items-center gap-1"
      title={
        peers.length > 0
          ? `${peers.length} other(s) viewing`
          : connected
            ? 'Live — solo session'
            : 'Connecting presence…'
      }
      data-testid="presence-badge"
      data-peer-count={peers.length}
      data-connected={connected ? 'true' : 'false'}
    >
      <span
        className={`w-2 h-2 rounded-full ${connected ? 'bg-emerald-400' : 'bg-slate-300 animate-pulse'}`}
        title={connected ? 'Live' : 'Connecting'}
      />
      {peers.length === 0 ? (
        <span className="text-[10px] text-[color:var(--muted-foreground)] hidden sm:inline">
          {connected ? 'Live' : '…'}
        </span>
      ) : (
      <div className="flex -space-x-1">
        {peers.slice(0, 4).map((p) => (
          <button
            key={p.userId}
            type="button"
            onClick={() => followPeer(p.userId)}
            className="w-6 h-6 rounded-full text-xs flex items-center justify-center text-white border-2 border-white font-medium hover:ring-2 hover:ring-violet-400"
            style={{ background: colorFor(p.userId) }}
            title={`Follow ${p.name?.trim() || p.userId}`}
          >
            {(p.name?.trim() || p.userId).slice(0, 2).toUpperCase()}
          </button>
        ))}
        {peers.length > 4 && (
          <span className="w-6 h-6 rounded-full text-xs flex items-center justify-center bg-slate-300 text-slate-700 border-2 border-white">
            +{peers.length - 4}
          </span>
        )}
      </div>
      )}
    </div>
  );
}
