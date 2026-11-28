import axios, { type AxiosInstance, type InternalAxiosRequestConfig } from 'axios';
import { env } from '../env';
import { useAuthStore } from '../stores/auth.store';
import { AuthUserSchema, type AuthUser } from '@lamna/types';

function attachAuthInterceptor(instance: AxiosInstance) {
  instance.interceptors.request.use((config: InternalAxiosRequestConfig) => {
    config.headers = config.headers ?? {};
    const headers = config.headers as Record<string, string>;
    // LamnaPlus rejects requests without X-Requested-With (CSRF defense).
    if (!headers['X-Requested-With']) headers['X-Requested-With'] = 'XMLHttpRequest';
    // If a token was echoed in the login body, send it too. The HttpOnly
    // auth_token cookie travels automatically via withCredentials.
    const token = useAuthStore.getState().token;
    if (token && !headers.Authorization) headers.Authorization = `Bearer ${token}`;
    return config;
  });

  // 401 -> try refresh once, then retry; otherwise clear.
  instance.interceptors.response.use(
    (res) => res,
    async (error) => {
      const status = error?.response?.status;
      const config = error?.config;
      const url = (config?.url as string) ?? '';
      // Don't try to refresh on auth endpoints themselves (avoids loops).
      const isAuthEndpoint = /\/auth\/(login|refresh|logout|me|profile)$/i.test(url);
      if (status !== 401 || !config || config.__lamnaRetried || isAuthEndpoint) {
        if (status === 401 && !isAuthEndpoint) useAuthStore.getState().clear();
        return Promise.reject(error);
      }
      config.__lamnaRetried = true;
      const ok = await refreshAccessToken();
      if (!ok) {
        useAuthStore.getState().clear();
        return Promise.reject(error);
      }
      const newToken = useAuthStore.getState().token;
      if (newToken) {
        config.headers = config.headers ?? {};
        config.headers.Authorization = `Bearer ${newToken}`;
      }
      return instance(config);
    }
  );
  return instance;
}

// All instances send credentials so HttpOnly cookies (auth_token / refresh_token)
// flow on every call. Through the Vite dev proxy these cookies are scoped to the
// dev-server origin, so they reach both LamnaPlus and our own /api/v1 server.
export const authApi = attachAuthInterceptor(
  axios.create({ baseURL: env.authApiUrl, withCredentials: true, timeout: 15_000 })
);

export const designApi = attachAuthInterceptor(
  axios.create({ baseURL: env.designApiUrl, withCredentials: true, timeout: 30_000 })
);

export const crmApi = attachAuthInterceptor(
  axios.create({ baseURL: env.crmApiUrl, withCredentials: true, timeout: 15_000 })
);

let refreshInflight: Promise<boolean> | null = null;

export async function refreshAccessToken(): Promise<boolean> {
  if (refreshInflight) return refreshInflight;
  refreshInflight = (async () => {
    try {
      const res = await axios.post<{ token?: string; user?: AuthUser }>(
        `${env.authApiUrl}/auth/refresh`,
        {},
        {
          withCredentials: true,
          headers: { 'X-Requested-With': 'XMLHttpRequest' },
          timeout: 15_000,
        }
      );
      const store = useAuthStore.getState();
      if (res.data?.token) store.setToken(res.data.token);
      if (res.data?.user) {
        const parsed = AuthUserSchema.safeParse(res.data.user);
        if (parsed.success) store.setUser(parsed.data);
      }
      return true;
    } catch {
      return false;
    } finally {
      refreshInflight = null;
    }
  })();
  return refreshInflight;
}

/** Refresh the LamnaPlus session cookie *and* fetch the current user. */
export async function refreshAndFetchMe(): Promise<AuthUser | null> {
  const ok = await refreshAccessToken();
  if (!ok) return null;
  return fetchMe();
}

/**
 * Fetch the currently authenticated user from LamnaPlus.
 * Endpoint is `/auth/profile` and returns `{ user }`.
 */
export async function fetchMe(): Promise<AuthUser | null> {
  try {
    const res = await authApi.get('/auth/profile');
    return adoptUserPayload(res.data);
  } catch {
    return null;
  }
}

/**
 * LamnaPlus user objects use numeric ids and split name into firstName/lastName.
 * Normalize into our AuthUser shape and persist to the store.
 */
export function adoptUserPayload(data: unknown): AuthUser | null {
  if (!data || typeof data !== 'object') return null;
   
  const root = data as any;
  const u = root.user ?? root.data ?? root;
  if (!u) return null;
  const fullName =
    [u.firstName, u.lastName].filter(Boolean).join(' ').trim() ||
    u.fullName ||
    u.name ||
    undefined;
  const orgId = root.organization?.id ?? u.organizationId ?? u.orgId;
  // LamnaPlus returns userRoles: [{ role: { name } }]. Map to our role enum
  // best-effort: master_admin / super_admin → admin, otherwise designer.
   
  const legacyRoleNames: string[] = (u.userRoles ?? [])
     
    .map((ur: any) => (ur?.role?.name ?? '').toLowerCase())
    .filter(Boolean);
  const roleNames = [...(Array.isArray(u.roles) ? u.roles : []), ...legacyRoleNames];
  const isAdmin = root.isMasterAdmin === true || u.isOrgSuperAdmin === true ||
    roleNames.some((name) => typeof name === 'string' &&
      ['master_admin', 'super_admin', 'admin', 'owner'].includes(name.toLowerCase()));
  const roles = isAdmin ? ['admin'] : ['designer'];
  const candidate = {
    id: u.id,
    orgId: orgId != null ? String(orgId) : undefined,
    email: u.email ?? undefined,
    phone: u.phone ?? undefined,
    fullName,
    roles,
  };
  const parsed = AuthUserSchema.safeParse(candidate);
  if (!parsed.success) return null;
  useAuthStore.getState().setUser(parsed.data);
  return parsed.data;
}
