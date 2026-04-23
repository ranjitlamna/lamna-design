import { useMutation } from '@tanstack/react-query';
import { adoptUserPayload, authApi, fetchMe, refreshAccessToken } from '../lib/api';
import { useAuthStore } from '../stores/auth.store';
import type { AuthUser } from '@lamna/types';

/**
 * What the form gives us. We split it into LamnaPlus's expected shape
 * (`{ email, password }` or `{ phone, password }`) at request time.
 */
export interface LoginPayload {
  identifier: string;
  password: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;

function buildLoginBody(p: LoginPayload): Record<string, string> {
  const id = (p.identifier || '').trim();
  if (EMAIL_RE.test(id)) return { email: id, password: p.password };
  return { phone: id.replace(/\D/g, ''), password: p.password };
}

export function useLogin() {
  return useMutation({
    mutationFn: async (payload: LoginPayload): Promise<AuthUser | null> => {
      const body = buildLoginBody(payload);
      const res = await authApi.post('/auth/login', body);
      const store = useAuthStore.getState();
      if (res.data?.token) store.setToken(res.data.token);
      // LamnaPlus returns { user, organization, expiresAt } - normalize and persist.
      const adopted = adoptUserPayload(res.data);
      if (adopted) return adopted;
      return await fetchMe();
    },
  });
}

export function useLogout() {
  return useMutation({
    mutationFn: async () => {
      try {
        await authApi.post('/auth/logout', {});
      } catch {
        // even if remote logout fails, clear local
      }
    },
    onSettled: () => useAuthStore.getState().clear(),
  });
}

export { refreshAccessToken };
