import { useEffect, type CSSProperties, type ReactNode } from 'react';

/**
 * Org branding as returned on public share payloads (`getBranding` → sanitize).
 * Kept local to the web app so share routes do not depend on server path imports.
 */
export interface PublicOrgBranding {
  displayName?: string;
  logoUrl?: string;
  primaryColor?: string;
  accentColor?: string;
  expiryNotice?: string;
  supportEmail?: string;
  tagline?: string;
  fontFamily?: string;
  /** Public favicon URL (png/ico) for the share tab. */
  faviconUrl?: string;
}

export interface ShareBrandTokens {
  primary: string;
  accent: string;
  orgName: string;
  fontFamily: string | undefined;
}

export function shareBrandTokens(branding: PublicOrgBranding | undefined): ShareBrandTokens {
  const b = branding ?? {};
  return {
    primary: b.primaryColor ?? '#2563eb',
    accent: b.accentColor ?? '#0f172a',
    orgName: b.displayName ?? 'Lamna',
    fontFamily: b.fontFamily,
  };
}

/** Full-bleed shell: gradient, optional org font, CSS vars for nested controls. */
export function shareShellStyle(tokens: ShareBrandTokens): CSSProperties {
  return {
    fontFamily: tokens.fontFamily,
    '--share-primary': tokens.primary,
    '--share-accent': tokens.accent,
    background: `linear-gradient(180deg, ${tokens.accent} 0%, #020617 100%)`,
  } as CSSProperties;
}

export function ShareBrandChip({
  branding,
  title,
  subtitle,
  className = '',
}: {
  branding: PublicOrgBranding | undefined;
  title: string;
  subtitle: ReactNode;
  className?: string;
}) {
  const t = shareBrandTokens(branding);
  const b = branding ?? {};
  const ac = b.accentColor;
  return (
    <div
      className={`bg-slate-900/80 backdrop-blur px-3 py-2 rounded-md text-xs flex items-center gap-2 max-w-[60%] border ${className}`}
      style={ac ? { borderColor: `${ac}66`, boxShadow: `0 0 0 1px ${ac}22 inset` } : undefined}
    >
      {b.logoUrl ? (
        <img src={b.logoUrl} alt={t.orgName} className="h-6 w-auto object-contain" />
      ) : (
        <span className="h-5 w-5 rounded-sm shrink-0" style={{ background: t.primary }} aria-hidden />
      )}
      <span className="min-w-0">
        <span className="block font-medium truncate">{title}</span>
        <span className="block opacity-70 text-[10px] truncate">{subtitle}</span>
      </span>
    </div>
  );
}

export function SharePublicFooter({
  branding,
  expiresAt,
  mode,
  className = 'absolute bottom-3 left-3 right-3 text-center text-[11px] text-slate-400 pointer-events-none space-y-0.5 z-[210]',
}: {
  branding: PublicOrgBranding | undefined;
  expiresAt: string | undefined;
  mode: 'preview' | 'tour';
  className?: string;
}) {
  const b = branding ?? {};
  const fallback =
    expiresAt == null
      ? undefined
      : mode === 'tour'
        ? `Tour share · expires ${new Date(expiresAt).toLocaleString()}`
        : `Read-only share · expires ${new Date(expiresAt).toLocaleString()}`;
  return (
    <div className={className}>
      <div>{b.expiryNotice ?? fallback}</div>
      {b.supportEmail && (
        <div className="opacity-70">
          Questions?{' '}
          <a href={`mailto:${b.supportEmail}`} className="underline pointer-events-auto">
            {b.supportEmail}
          </a>
        </div>
      )}
    </div>
  );
}

/** Full-viewport frame for public share / tour pages (outside workspace chrome). */
export function SharePublicPageFrame({
  branding,
  children,
  className = '',
}: {
  branding: PublicOrgBranding | undefined;
  children: ReactNode;
  className?: string;
}) {
  const tokens = shareBrandTokens(branding);
  const fav = branding?.faviconUrl;
  useEffect(() => {
    if (!fav || !/^https?:\/\//i.test(fav)) return;
    const l =
      document.querySelector("link[rel~='icon']") ?? (() => {
        const n = document.createElement('link');
        n.setAttribute('rel', 'icon');
        document.head.appendChild(n);
        return n;
      })();
    l.setAttribute('href', fav);
  }, [fav]);
  return (
    <div className={`fixed inset-0 text-slate-100 ${className}`} style={shareShellStyle(tokens)}>
      {children}
    </div>
  );
}

export function SharePublicLoading({ branding }: { branding?: PublicOrgBranding }) {
  const tokens = shareBrandTokens(branding);
  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center gap-4 text-slate-300"
      style={shareShellStyle(tokens)}
    >
      <div className="flex items-center gap-2 text-xs opacity-80">
        {branding?.logoUrl ? (
          <img src={branding.logoUrl} alt="" className="h-8 w-auto object-contain opacity-90" />
        ) : (
          <span className="h-8 w-8 rounded-md shrink-0" style={{ background: tokens.primary }} aria-hidden />
        )}
        <span className="font-medium text-slate-200">{tokens.orgName}</span>
      </div>
      <div
        className="w-12 h-12 rounded-full animate-spin border-4 border-solid border-transparent"
        style={{ borderTopColor: tokens.primary, borderRightColor: `${tokens.primary}55` }}
      />
    </div>
  );
}

export function SharePublicError({
  branding,
  title,
  message,
}: {
  branding?: PublicOrgBranding;
  title: string;
  message: string;
}) {
  const tokens = shareBrandTokens(branding);
  return (
    <div
      className="min-h-screen flex items-center justify-center p-6 text-center text-slate-200"
      style={shareShellStyle(tokens)}
    >
      <div className="max-w-md space-y-3">
        <div className="flex justify-center">
          {branding?.logoUrl ? (
            <img src={branding.logoUrl} alt="" className="h-10 w-auto object-contain" />
          ) : (
            <span className="h-10 w-10 rounded-md" style={{ background: tokens.primary }} aria-hidden />
          )}
        </div>
        <h1 className="text-xl font-semibold">{title}</h1>
        <p className="text-sm opacity-80">{message}</p>
      </div>
    </div>
  );
}
