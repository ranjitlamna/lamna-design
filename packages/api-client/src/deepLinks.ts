export function parseLamnaDeepLink(url: string): { designId: string; view: 'detail' | 'preview' } | null {
  try {
    const u = new URL(url);
    if (u.protocol !== 'lamna:') return null;
    const parts = u.hostname ? [u.hostname, ...u.pathname.split('/').filter(Boolean)] : u.pathname.split('/').filter(Boolean);
    // lamna://design/<id> or lamna://design/<id>/preview
    if (parts[0] !== 'design' || !parts[1]) return null;
    const designId = parts[1];
    const view = parts[2] === 'preview' ? 'preview' : 'detail';
    return { designId, view };
  } catch {
    return null;
  }
}
