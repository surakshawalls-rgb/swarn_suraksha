import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import type { jsPDF } from 'jspdf';

/** True inside the installed Android app (Capacitor), false in a normal browser. */
export function isNativeApp(): boolean {
  return Capacitor.isNativePlatform();
}

export type PdfOutcome = 'downloaded' | 'shared' | 'cancelled';

/**
 * Saves a PDF.
 *  - Browser: normal download (jsPDF save), exactly as before.
 *  - Android app: the WebView blocks file downloads, so the PDF is written to the app cache and the Android
 *    share sheet opens (Save to Drive / Files, WhatsApp, Gmail, Print, ...).
 */
export async function savePdf(pdf: jsPDF, fileName: string, title = 'PDF', text = ''): Promise<PdfOutcome> {
  if (!isNativeApp()) {
    pdf.save(fileName);
    return 'downloaded';
  }
  const dataUri = pdf.output('datauristring');
  const base64 = dataUri.slice(dataUri.indexOf('base64,') + 'base64,'.length);
  await Filesystem.writeFile({ path: fileName, data: base64, directory: Directory.Cache });
  const { uri } = await Filesystem.getUri({ path: fileName, directory: Directory.Cache });
  try {
    await Share.share({ title, text: text || undefined, url: uri, dialogTitle: title });
    return 'shared';
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/cancel/i.test(message)) return 'cancelled';
    throw error;
  }
}