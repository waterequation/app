import { db, run } from './supabase';
import { makePdf, pdfName } from './pdf';
import type { Company, Doc } from './types';

export const pdfFile = async (d: Doc, co: Company) => new File([await makePdf(d, co)], pdfName(d), { type: 'application/pdf' });

export function saveFile(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url; a.download = file.name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
export const download = async (d: Doc, co: Company) => saveFile(await pdfFile(d, co));

/** Opens a PDF in a new tab. Call straight from a click, so the browser allows the tab. */
export function previewTab(make: () => Promise<File | null>) {
  const tab = window.open('', '_blank');
  return make().then((file) => {
    if (!file) tab?.close();
    else if (tab) tab.location.href = URL.createObjectURL(file);
    else saveFile(file);
  }).catch((e) => { tab?.close(); throw e; });
}

export async function removeDocs(ids: string[]) {
  await run(db.from('documents').delete().in('id', ids).select('id'));
  // Earlier versions sent links to stored PDFs. This stops any of those from working.
  await db.storage.from('documents').remove(ids.map((id) => `${id}.pdf`));
}

export const clean = (d: Doc): Doc => ({ ...d, layout: d.layout ?? {}, vat_rate: +d.vat_rate, subtotal: +d.subtotal, vat: +d.vat, total: +d.total, amount_paid: +d.amount_paid });
