import type { HardwareSheetRef } from '@lamna/types';
import { toast } from 'sonner';
import { designApi } from '../../lib/api';

export function HardwareSheetButton({ sheet }: { sheet: HardwareSheetRef }) {
  async function download() {
    try {
      const res = await designApi.get<Blob>('/lamnaplus/hardware-sheet', { params: { path: sheet.url }, responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = sheet.fileName;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      toast.error('Could not download this supplier sheet from LamnaPlus.');
    }
  }
  return <button type="button" className="block break-all text-left underline" onClick={() => void download()}>{sheet.fileName}</button>;
}
