import { designApi } from './api';
import { parseSwatchSpanMm, readSwatchPhoto, wallLaminateSampleSize } from './swatchPhoto';

/** Resolve a catalogue photo's repeat without substituting the stock sheet size. */
export async function catalogueSampleSize(id: number, signal: AbortSignal) {
  const { data, headers } = await designApi.get<Blob>(`/lamnaplus/laminate-catalogue/${id}/swatch?rendition=render`,
    { responseType: 'blob', signal, timeout: 8000 });
  const span = parseSwatchSpanMm(headers['x-lamna-photo-span-mm']);
  if (span?.every(mm => mm >= 50 && mm <= 10000)) return wallLaminateSampleSize(0, 0, span);
  const { canvas } = await readSwatchPhoto(data);
  return wallLaminateSampleSize(canvas.width, canvas.height);
}
