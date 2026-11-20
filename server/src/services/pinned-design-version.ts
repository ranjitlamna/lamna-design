/**
 * Queued renders must name the DesignVersion captured at enqueue.
 * A missing id used to load the latest row, so a save during the queue changed the picture.
 */
export function requireDesignVersionId(designVersionId: string | undefined, jobLabel: string): string {
  if (!designVersionId) {
    throw new Error(`${jobLabel} has no designVersionId — refusing to load the latest design revision`);
  }
  return designVersionId;
}
