import { useAuthStore } from '../../stores/auth.store';
import { useDesignPresence } from '../collab/DesignPresenceContext';

/**
 * Read-only 3D overlay: shows who else is in the design session (BI-W8).
 * Plan cursors are authoritative; 3D lists peers + their current selection.
 */
export function PresenceLayer3D() {
  const myId = useAuthStore((s) => s.user?.id);
  const { peers } = useDesignPresence();
  const others = peers.filter((p) => p.userId && p.userId !== myId);
  if (others.length === 0) return null;
  return (
    <div
      style={{
        position: 'absolute',
        left: 12,
        bottom: 12,
        zIndex: 10,
        background: 'rgba(15,18,18,0.72)',
        color: '#e9d5ff',
        padding: '6px 10px',
        borderRadius: 8,
        fontSize: 10,
        maxWidth: 260,
        backdropFilter: 'blur(4px)',
        pointerEvents: 'none',
      }}
    >
      <div style={{ textTransform: 'uppercase', opacity: 0.6, fontSize: 9, marginBottom: 4 }}>Live</div>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
        {others.map((p) => {
          const nm = p.name?.trim() || p.userId.slice(0, 6);
          const sel = p.selection;
          const s =
            sel && (Date.now() - (sel.at ?? 0) < 30_000)
              ? ` · ${sel.kind} ${sel.id.slice(0, 6)}`
              : '';
          return (
            <li key={p.userId} style={{ opacity: 0.95 }}>
              <span style={{ color: '#fff' }}>{nm}</span>
              {s ? <span style={{ opacity: 0.7 }}>{s}</span> : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
