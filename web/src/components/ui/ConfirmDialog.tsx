import { ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import { Dialog } from './Dialog';
import { Button } from './Button';

interface Props {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  loading?: boolean;
}

/**
 * Themed replacement for `window.confirm()` matching the LamnaPlus look.
 */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  loading = false,
}: Props) {
  return (
    <Dialog
      open={open}
      onClose={() => (loading ? undefined : onClose())}
      title={title}
      description={description}
      icon={<ExclamationTriangleIcon className="size-5" />}
      iconTone={destructive ? 'red' : 'amber'}
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button
            variant={destructive ? 'danger' : 'primary'}
            onClick={onConfirm}
            loading={loading}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      {/* Body intentionally minimal - the description in the header carries the question. */}
    </Dialog>
  );
}
