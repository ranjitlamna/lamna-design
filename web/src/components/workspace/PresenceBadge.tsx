import { usePresence } from '../../hooks/usePresence';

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
  if (!connected && peers.length === 0) return null;

  return (
    <div className="flex items-center gap-1" title={`${peers.length} other(s) viewing`}>
      <span
        className={`w-2 h-2 rounded-full ${connected ? 'bg-emerald-400' : 'bg-slate-300'}`}
        title={connected ? 'Live' : 'Disconnected'}
      />
      <div className="flex -space-x-1">
        {peers.slice(0, 4).map((p) => (
          <span
            key={p.userId}
            className="w-6 h-6 rounded-full text-xs flex items-center justify-center text-white border-2 border-white font-medium"
            style={{ background: colorFor(p.userId) }}
            title={p.userId}
          >
            {p.userId.slice(0, 2).toUpperCase()}
          </span>
        ))}
        {peers.length > 4 && (
          <span className="w-6 h-6 rounded-full text-xs flex items-center justify-center bg-slate-300 text-slate-700 border-2 border-white">
            +{peers.length - 4}
          </span>
        )}
      </div>
    </div>
  );
}
