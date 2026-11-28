import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useLogin } from '../hooks/useAuth';
import { useAuthStore } from '../stores/auth.store';
import { isAllowedReturnUrl } from './RequireAuth';

interface FormValues {
  identifier: string;
  password: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;

function isEmail(v: string): boolean {
  return EMAIL_RE.test((v || '').trim());
}

function validateIdentifier(value: string): true | string {
  const v = (value || '').trim();
  if (!v) return 'Required';
  const digits = v.replace(/\D/g, '');
  if (EMAIL_RE.test(v) || digits.length === 10) return true;
  return 'Enter a valid email or 10-digit phone';
}

function getFriendlyError(err: unknown): string {
   
  const e = err as any;
  if (!e?.response) return 'Network error. Check your connection.';
  if (e.response.status === 401) return 'Invalid credentials.';
  if (e.response.status === 403) return 'Access denied.';
  return e.response.data?.error?.message ?? 'Login failed. Please try again.';
}

export default function LoginRoute() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const login = useLogin();

  const { register, handleSubmit, formState } = useForm<FormValues>({
    defaultValues: { identifier: '', password: '' },
    mode: 'onTouched',
  });

  function navigateAfterLogin() {
    const candidate = params.get('returnUrl') ?? '/projects';
    const safe = isAllowedReturnUrl(candidate) ? candidate : '/projects';
    navigate(safe, { replace: true });
  }

  useEffect(() => {
    if (useAuthStore.getState().isAuthenticated()) navigateAfterLogin();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onSubmit = (values: FormValues) => {
    setErrorMessage(null);
    const identifier = isEmail(values.identifier)
      ? values.identifier.trim()
      : values.identifier.replace(/\D/g, '');
    login.mutate(
      { identifier, password: values.password },
      {
        onSuccess: () => navigateAfterLogin(),
        onError: (err) => setErrorMessage(getFriendlyError(err)),
      }
    );
  };

  const idError = formState.errors.identifier?.message;
  const pwError = formState.errors.password?.message;

  return (
    <div className="grid min-h-dvh bg-[#f7f4ee] md:grid-cols-2">
      <img src="/studio-kitchen.jpg" alt="" className="h-48 w-full object-cover md:h-0 md:min-h-full" />
      <div className="flex items-center justify-center px-6 py-10 sm:px-12">
        <div className="w-full max-w-sm">
          <div className="mb-8">
            <h1 className="font-serif text-4xl tracking-tight text-[#182e2a]">Lamna Design</h1>
            <h2 className="mt-8 text-xl font-semibold text-[#182e2a]">Sign in</h2>
            <p className="mt-1 text-sm text-slate-600">Use your LamnaPlus account.</p>
          </div>

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
            <div>
              <label htmlFor="identifier" className="block text-sm font-medium text-slate-700 mb-2">
                Email or phone
              </label>
              <input
                id="identifier"
                type="text"
                autoComplete="username"
                placeholder="name@company.com or 9876543210"
                {...register('identifier', { validate: validateIdentifier })}
                className="w-full px-4 py-3 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#32635b] focus:border-transparent"
              />
              {idError && <p className="text-xs text-red-600 mt-1">{idError}</p>}
            </div>

            <div>
              <label htmlFor="password" className="block text-sm font-medium text-slate-700 mb-2">
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Your password"
                  {...register('password', { required: 'Password is required' })}
                  className="w-full px-4 py-3 pr-12 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#32635b] focus:border-transparent"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-500 hover:text-slate-700"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
              {pwError && <p className="text-xs text-red-600 mt-1">{pwError}</p>}
            </div>

            {errorMessage && (
              <p role="alert" className="text-sm text-red-600">
                {errorMessage}
              </p>
            )}

            <button
              type="submit"
              disabled={login.isPending}
              className="w-full py-3 px-4 bg-[#28534d] hover:bg-[#1e403b] disabled:bg-slate-400 text-white font-medium rounded-lg transition"
            >
              {login.isPending ? 'Signing in...' : 'Sign in'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
