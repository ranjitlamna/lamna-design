import { Navigate, useLocation } from 'react-router-dom';
import { useAuthStore } from '../stores/auth.store';
import type { Role } from '@lamna/types';

interface Props {
  children: React.ReactNode;
  /** Optional minimum role. */
  role?: Role;
}

/** Build a safe `returnUrl` (relative path only, no host). */
export function safeReturnUrl(pathname: string, search: string): string {
  const candidate = `${pathname || '/'}${search || ''}`;
  // Only allow same-origin paths starting with a single `/`.
  if (!candidate.startsWith('/')) return '/projects';
  if (candidate.startsWith('//')) return '/projects';
  if (candidate.includes('\\')) return '/projects';
  return candidate;
}

const ALLOWED_RETURN_PREFIXES = ['/projects', '/design', '/admin', '/production', '/station'];

export function isAllowedReturnUrl(url: string): boolean {
  return ALLOWED_RETURN_PREFIXES.some((p) => url === p || url.startsWith(p + '/') || url.startsWith(p + '?'));
}

export function RequireAuth({ children, role }: Props) {
  const ready = useAuthStore((s) => s.ready);
  const isAuthed = useAuthStore((s) => s.isAuthenticated());
  const hasRole = useAuthStore((s) => (role ? s.hasRole(role) : true));
  const location = useLocation();

  if (!ready) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div
          role="status"
          aria-label="Restoring session"
          className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"
        />
      </div>
    );
  }

  if (!isAuthed) {
    const returnUrl = safeReturnUrl(location.pathname, location.search);
    return (
      <Navigate
        to={`/login?returnUrl=${encodeURIComponent(returnUrl)}`}
        replace
      />
    );
  }

  if (role && !hasRole) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen text-slate-700">
        <h1 className="text-xl font-semibold">403 - Forbidden</h1>
        <p className="mt-2">This area requires the role: {role}</p>
      </div>
    );
  }

  return <>{children}</>;
}
