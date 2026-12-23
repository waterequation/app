import { makePdf, pdfName } from './pdf';
import { isApp, nativePdf } from './native';
import type { Company, Doc } from './types';

export const pdfFile = async (d: Doc, co: Company) => new File([await makePdf(d, co)], pdfName(d), { type: 'application/pdf' });

export function saveFile(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url; a.download = file.name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
export async function download(d: Doc, co: Company) {
  const file = await pdfFile(d, co);
  if (isApp) await nativePdf(file, 'save'); else saveFile(file);
}

/** Opens a PDF. Call straight from a click, so the browser allows the new tab. */
export async function previewTab(make: () => Promise<File>) {
  if (isApp) { await nativePdf(await make(), 'open'); return; }
  const tab = window.open('', '_blank');
  try {
    const file = await make();
    if (tab) tab.location.href = URL.createObjectURL(file); else saveFile(file);
  } catch (e) { tab?.close(); throw e; }
}

/** Numbers can arrive as text. */
export const clean = (d: Doc): Doc => ({ ...d, layout: d.layout ?? {}, customer_ref: d.customer_ref ?? '', vat_inclusive: !!d.vat_inclusive, vat_rate: +d.vat_rate, subtotal: +d.subtotal, vat: +d.vat, total: +d.total, amount_paid: +d.amount_paid });
