import { useEffect, type ReactNode } from 'react';
import { useBranding } from '../../hooks/useBranding';

/**
 * White-label theme injector (Phase 12). Reads {@link OrgBranding} from the
 * server and writes CSS custom properties onto `<html>` so every Tailwind
 * `var(--…)` class in the workspace re-themes without per-component plumbing.
 *
 * The token surface mirrors `app.css`:
 *   --primary, --accent, --background, --foreground, --muted-foreground,
 *   --border, --destructive, --card.
 *
 * Tokens are restored to their stylesheet defaults when the provider
 * unmounts so the component is safe to mount conditionally (e.g. only
 * inside the workspace shell, not on the public marketing site).
 */
export function BrandingProvider({ children }: { children: ReactNode }) {
  const { data } = useBranding();

  useEffect(() => {
    if (!data) return;
    const root = document.documentElement;
    const written: string[] = [];
    const set = (k: string, v: string | undefined) => {
      if (!v) return;
      root.style.setProperty(k, v);
      written.push(k);
    };

    set('--primary', data.primaryColor);
    set('--accent', data.accentColor);
    set('--card', data.surfaceColor);
    set('--background', data.surfaceColor);
    set('--foreground', data.foregroundColor);
    set('--muted-foreground', data.mutedForegroundColor);
    set('--border', data.borderColor);
    set('--destructive', data.dangerColor);
    if (data.fontFamily) {
      root.style.setProperty('font-family', data.fontFamily);
      written.push('font-family');
    }
    if (data.productName) {
      const prev = document.title;
      document.title = data.productName;
      return () => {
        for (const k of written) root.style.removeProperty(k);
        document.title = prev;
      };
    }
    return () => {
      for (const k of written) root.style.removeProperty(k);
    };
  }, [data]);

  return <>{children}</>;
}
