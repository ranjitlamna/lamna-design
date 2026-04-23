import { create } from 'zustand';
import type { AuthUser, Role } from '@lamna/types';
import { refreshAndFetchMe } from '../lib/api';

/**
 * Auth store.
 *
 * LamnaPlus delivers `auth_token` and `refresh_token` as **HttpOnly cookies**,
 * so JavaScript never sees the token (best practice against XSS exfiltration).
 * We only keep the user profile in memory; "is the user logged in?" reduces to
 * "do we have a user object?" — the browser handles cookie expiry/refresh.
 *
 * `token` is kept around as an optional field for deployments that *also*
 * echo the access token in the JSON body (handy for non-cookie use cases like
 * the WebSocket presence channel's `?token=` handshake).
 */
interface AuthState {
  user: AuthUser | null;
  token: string | null;
  ready: boolean;
  setSession: (user: AuthUser | null, token?: string | null) => void;
  setUser: (user: AuthUser | null) => void;
  setToken: (token: string | null) => void;
  setReady: (v: boolean) => void;
  clear: () => void;
  isAuthenticated: () => boolean;
  hasRole: (role: Role) => boolean;
  getUserFullName: () => string;
}

const ROLE_RANK: Record<Role, number> = {
  member: 0,
  production: 1,
  designer: 2,
  admin: 3,
  owner: 4,
};

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  token: null,
  ready: false,
  setSession: (user, token) =>
    set({ user, token: token ?? get().token ?? null }),
  setUser: (user) => set({ user }),
  setToken: (token) => set({ token }),
  setReady: (v) => set({ ready: v }),
  clear: () => set({ user: null, token: null }),
  isAuthenticated: () => !!get().user,
  hasRole: (role) => {
    const user = get().user;
    if (!user) return false;
    const required = ROLE_RANK[role];
    const roles = user.roles ?? ['admin'];
    const max = Math.max(0, ...roles.map((r) => ROLE_RANK[r] ?? 0));
    return max >= required;
  },
  getUserFullName: () => {
    const u = get().user;
    if (!u) return '';
    return u.fullName ?? u.email ?? u.phone ?? u.id;
  },
}));

export function getStoredToken(): string | null {
  return useAuthStore.getState().token;
}

/** Try to restore a session via the LamnaPlus refresh cookie + /auth/me. */
export async function restoreSession(): Promise<void> {
  try {
    await refreshAndFetchMe();
  } catch {
    // ignore — user just isn't logged in
  } finally {
    useAuthStore.getState().setReady(true);
  }
}
