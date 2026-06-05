import { toast } from 'sonner';
import { saveCameraViewFromActivePreview } from '../../lib/previewCameraBookmark';

const DEFAULT_CLASS =
  'inline-flex items-center gap-1 rounded-md border border-[color:var(--border)] bg-[color:var(--card)] px-2 py-1 text-[11px] font-medium text-[color:var(--foreground)] hover:bg-[color:var(--muted)]';

/**
 * IV-V1 — same “Save view” behaviour as the floating control on {@link Preview3D},
 * surfaced from panel headers (render / sheets “deck” / design tours).
 */
export function SaveViewButton({
  className = DEFAULT_CLASS,
  label = 'Save view',
}: {
  className?: string;
  label?: string;
}) {
  return (
    <button
      type="button"
      className={className}
      title="Capture the current 3D camera (orbit or walk) for sheets, tours, and recall"
      onClick={() => {
        const r = saveCameraViewFromActivePreview();
        if (r === 'no-camera') {
          toast.message('3D camera not available', {
            description: 'Switch to a 3D or split view with a room loaded, then try again.',
          });
          return;
        }
        toast.success('View saved', { description: 'Recall from the camera list on the 3D preview.' });
      }}
    >
      {label}
    </button>
  );
}
