/** Common terms used by designers in the loose furniture catalogue. */
export function decorSearchTerms(kind?: string, category?: string) {
  if (kind === 'bed') return 'bed beds';
  if (kind === 'sofa') return 'sofa sofas couch couches settee settees';
  if (category === 'decor-flowers') return 'flower flowers floral florals';
  return '';
}
