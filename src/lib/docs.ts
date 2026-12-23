import { db, run } from './supabase';
import { makePdf, pdfName } from './pdf';
import type { Company, Doc } from './types';

/** Saves the current PDF in private storage and returns a link the customer can open for 30 days. */
export async function shareLink(d: Doc, co: Company) {
  const file = await makePdf(d, co);
  const path = `${d.id}.pdf`;
  await run(db.storage.from('documents').upload(path, file, { upsert: true, contentType: 'application/pdf', cacheControl: '60' }));
  const { signedUrl } = await run(db.storage.from('documents').createSignedUrl(path, 60 * 60 * 24 * 30));
  return { url: signedUrl, file: new File([file], pdfName(d), { type: 'application/pdf' }) };
}

export async function download(d: Doc, co: Company) {
  const url = URL.createObjectURL(await makePdf(d, co));
  const a = document.createElement('a');
  a.href = url; a.download = pdfName(d); a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function removeDocs(ids: string[]) {
  await run(db.from('documents').delete().in('id', ids).select('id'));
  // The saved PDFs go too, so links already sent stop working.
  await db.storage.from('documents').remove(ids.map((id) => `${id}.pdf`));
}

/** Numbers arrive as numbers, but be safe with numerics that come as text. */
export const clean = (d: Doc): Doc => ({ ...d, vat_rate: +d.vat_rate, subtotal: +d.subtotal, vat: +d.vat, total: +d.total, amount_paid: +d.amount_paid });
