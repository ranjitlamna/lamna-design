/** Map axios/API failures to user-facing copy (avoid raw "status code 400"). */
export function formatUserFacingError(err: unknown, fallback: string): string {
  const ax = err as {
    response?: { status?: number; data?: { error?: { message?: string }; message?: string } };
    message?: string;
  };
  const apiMsg = ax.response?.data?.error?.message ?? ax.response?.data?.message;
  if (typeof apiMsg === 'string' && apiMsg.trim()) return apiMsg.trim();
  const status = ax.response?.status;
  if (status === 400) return 'Request rejected — check design data and try again.';
  if (status === 401) return 'Session expired — sign in again.';
  if (status === 403) return 'You do not have permission for this action.';
  if (status === 404) return 'Resource not found.';
  if (status && status >= 500) return 'Server error — try again shortly.';
  if (err instanceof Error) {
    const msg = err.message;
    if (msg && !/^Request failed with status code \d+$/i.test(msg)) return msg;
  }
  return fallback;
}
