import type { jsPDF } from 'jspdf';
import type { Company, Doc } from './types';
import { day, inWords, money } from './format';

const NAVY = '#14143C', BLUE = '#2B78DB', ORANGE = '#E98A2E', RUST = '#B4560F', MUTED = '#5C5F7A', PALE = '#F3F4FC', GRID = '#A9ADC9', KHAKI = '#C4BC96';
type Weight = 'Regular' | 'Medium' | 'Bold';

async function base64(path: string) {
  const res = await fetch(path);
  if (!res.ok) throw new Error('The PDF could not be made. Check your internet and try again.');
  const bytes = new Uint8Array(await res.arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
let assets: Promise<string[]> | undefined;
const load = () => (assets ??= Promise.all(['/fonts/Poppins-Regular.ttf', '/fonts/Poppins-Medium.ttf', '/fonts/Poppins-Bold.ttf', '/logo.png'].map(base64))
  .catch((e) => { assets = undefined; throw e; }));

export const pdfName = (d: Doc) => `${d.number} ${d.customer_name}.pdf`.replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ');

export async function makePdf(d: Doc, co: Company): Promise<Blob> {
  const [{ jsPDF }, files] = await Promise.all([import('jspdf'), load()]);
  const c: jsPDF = new jsPDF({ unit: 'pt', format: 'a4', compress: true });
  (['Regular', 'Medium', 'Bold'] as const).forEach((w, i) => { c.addFileToVFS(`${w}.ttf`, files[i]); c.addFont(`${w}.ttf`, w, 'normal'); });
  const invoice = d.kind === 'invoice';
  const title = invoice ? 'Invoice' : 'Quotation';
  c.setProperties({ title: `${title} ${d.number}`, author: co.name });

  const W = c.internal.pageSize.getWidth(), H = c.internal.pageSize.getHeight();
  const M = 45, R = W - M, BOTTOM = H - 48;

  const font = (f: Weight, z: number) => { c.setFont(f, 'normal'); c.setFontSize(z); };
  const t = (x: number, y: number, s: string, f: Weight = 'Regular', z = 9.5, col = NAVY, align: 'left' | 'right' | 'center' = 'left') => {
    font(f, z); c.setTextColor(col); c.text(s, x, y, { align });
  };
  const wrap = (s: string, w: number, f: Weight, z: number): string[] => { font(f, z); return c.splitTextToSize(s, w); };
  const line = (x1: number, y1: number, x2: number, y2: number) => { c.setDrawColor(GRID); c.setLineWidth(0.8); c.line(x1, y1, x2, y2); };
  const box = (x: number, y: number, w: number, h: number, fill: string, r = 0) => { c.setFillColor(fill); c.roundedRect(x, y, w, h, r, r, 'F'); };
  const frame = (y: number, h: number) => { c.setDrawColor(GRID); c.setLineWidth(0.8); c.roundedRect(M, y, R - M, h, 6, 6, 'S'); };
  /** A filled bar with only its top corners rounded. */
  const bar = (y: number, h: number) => { box(M, y, R - M, h, BLUE, 6); box(M, y + h / 2, R - M, h / 2, BLUE); };
  const band = () => { box(0, 0, W * 0.72, 9, BLUE); box(W * 0.72, 0, W * 0.28, 9, ORANGE); };

  let y = 0;
  const newPage = () => { c.addPage(); band(); y = 40; };
  const need = (h: number) => { if (y + h > BOTTOM) newPage(); };

  // Letterhead
  band();
  c.addImage(files[3], 'PNG', M, 38, 205, 62.3);
  const contact = ([['LOCATION:', co.location], ['P.O. BOX:', co.pobox], ['PHONE:', co.phone], ['EMAIL:', co.email], ['WEBSITE:', co.website]] as const).filter(([, v]) => v);
  const widest = () => Math.max(...contact.map(([, v]) => c.getTextWidth(v)), 0);
  let cz = 9; font('Medium', cz);
  while (widest() > R - 326 && cz > 6) font('Medium', (cz -= 0.25));
  const vx = R - widest();
  contact.forEach(([k, v], i) => {
    t(vx - 62, 44 + i * 15, k, 'Bold', 9, BLUE);
    c.setDrawColor(NAVY); c.setLineWidth(0.28); font('Medium', cz); c.setTextColor(NAVY);
    c.text(v, vx, 44 + i * 15, { renderingMode: 'fillThenStroke' });
  });
  t(W / 2, 146, title, 'Bold', 28, BLUE, 'center');
  y = 162;
  if (d.intro) {
    const ls = wrap(d.intro, R - M, 'Regular', 9.5);
    ls.forEach((s, i) => t(M, y + 12 + i * 14, s));
    y += 12 + ls.length * 14;
  }
  y += 8;

  // Customer and document details
  const mid = W / 2, lv = mid + 88, p = 12;
  const name = wrap(d.customer_name, mid - M - 2 * p, 'Bold', 11.5);
  const who = [d.customer_address, d.customer_phone, d.customer_email].filter(Boolean).flatMap((s) => wrap(s, mid - M - 2 * p, 'Regular', 9.5));
  const facts = (invoice
    ? [['Invoice No.', d.number], ['Invoice date', day(d.doc_date)], ['Quotation ref.', d.quotation_number], ['Due date', day(d.due_date)]]
    : [['Quotation No.', d.number], ['Date', day(d.doc_date)], ['Valid for', d.valid_days ? `${d.valid_days} day${d.valid_days > 1 ? 's' : ''}` : '']]).filter(([, v]) => v);
  const hh = 25, body = Math.max(81, 14 + name.length * 15 + who.length * 15, facts.length * 25);
  t(M + p, y + 16.5, invoice ? 'Bill to' : 'Prepared for', 'Bold', 10);
  t(mid + p, y + 16.5, `${title} details`, 'Bold', 10);
  name.forEach((s, i) => t(M + p, y + hh + 20 + i * 15, s, 'Bold', 11.5));
  who.forEach((s, i) => t(M + p, y + hh + 23 + name.length * 15 + i * 15, s));
  const rh = body / facts.length;
  facts.forEach(([k, v], i) => {
    const ry = y + hh + i * rh;
    line(i ? mid : M, ry, R, ry);
    t(mid + p, ry + rh / 2 + 3.5, k, 'Regular', 9.5, MUTED);
    t(lv + p, ry + rh / 2 + 3.5, v, 'Bold', 10);
  });
  line(mid, y, mid, y + hh + body); line(lv, y + hh, lv, y + hh + body);
  frame(y, hh + body);
  y += hh + body + 20;

  // Items. The table carries on over as many pages as it needs, with its header on each.
  const V = [M + 34, R - 274, R - 222, R - 122];
  let top = 0;
  const head = () => {
    top = y; bar(y, 28);
    t(M + 17, y + 18, '#', 'Bold', 9, '#FFFFFF', 'center'); t(V[0] + p, y + 18, 'Description', 'Bold', 9, '#FFFFFF');
    t((V[1] + V[2]) / 2, y + 18, 'Qty', 'Bold', 9, '#FFFFFF', 'center');
    t(V[3] - p, y + 18, 'Unit price (KES)', 'Bold', 9, '#FFFFFF', 'right'); t(R - p, y + 18, 'Amount (KES)', 'Bold', 9, '#FFFFFF', 'right');
    y += 28;
  };
  const rows = d.items.map((it) => ({ it, ls: wrap(it.description, V[1] - V[0] - 2 * p, 'Regular', 10) }));
  const rowH = (n: number) => Math.max(32, 18 + n * 14);
  if (y + 28 + rowH(rows[0].ls.length) > BOTTOM) newPage();
  head();
  rows.forEach(({ it, ls }, i) => {
    const h = rowH(ls.length);
    if (y + h > BOTTOM) { frame(top, y - top); newPage(); head(); }
    const mid1 = y + h / 2 + 3.5, first = mid1 - ((ls.length - 1) * 14) / 2;
    t(M + 17, mid1, String(i + 1), 'Regular', 10, NAVY, 'center');
    ls.forEach((s, j) => t(V[0] + p, first + j * 14, s, 'Regular', 10));
    t((V[1] + V[2]) / 2, mid1, String(Number(it.qty)), 'Regular', 10, NAVY, 'center');
    t(V[3] - p, mid1, money(it.price), 'Regular', 10, NAVY, 'right');
    t(R - p, mid1, money(it.qty * it.price), 'Regular', 10, NAVY, 'right');
    V.forEach((x) => line(x, y, x, y + h));
    if (y > top + 28) line(M, y, R, y);
    y += h;
  });

  // Totals
  const paid = invoice ? Number(d.amount_paid) : 0;
  const sums: [string, string][] = [];
  if (Number(d.vat_rate) > 0 || paid > 0) sums.push(['Subtotal', money(d.subtotal)]);
  if (Number(d.vat_rate) > 0) sums.push([`VAT (${Number(d.vat_rate)}%)`, money(d.vat)]);
  if (paid > 0) sums.push(['Total', money(d.total)], ['Paid', money(paid)]);
  const words = wrap(inWords(invoice ? d.total - paid : d.total), V[2] - M - 2 * p, 'Bold', 10.5);
  const th = Math.max(sums.length * 25 + 34, 40 + words.length * 16);
  if (y + th > BOTTOM) { frame(top, y - top); newPage(); top = y; } else line(M, y, R, y);
  const gy = y + th - 34;
  box(V[2], gy, R - V[2], 34, KHAKI, 6); box(V[2], gy, R - V[2], 17, KHAKI); box(V[2], gy, 40, 34, KHAKI);
  t(M + p, y + 24, 'Amount in words', 'Regular', 9.5, MUTED);
  words.forEach((s, i) => t(M + p, y + 43 + i * 16, s, 'Bold', 10.5));
  const sh = sums.length ? (th - 34) / sums.length : 0;
  sums.forEach(([k, v], i) => {
    const sy = y + i * sh;
    t(V[2] + p, sy + sh / 2 + 4, k, 'Bold', 10); t(R - p, sy + sh / 2 + 4, v, 'Medium', 10, NAVY, 'right');
    line(V[2], sy + sh, R, sy + sh);
  });
  t(V[2] + p, gy + 21, invoice ? 'Amount due' : 'Grand total', 'Bold', 10.5);
  const grand = `KES ${money(d.total - paid)}`;
  let gz = 13; font('Bold', gz);
  while (c.getTextWidth(grand) > R - V[3] - 2 * p + 4 && gz > 8) font('Bold', (gz -= 0.5));
  t(R - p, gy + 21.5, grand, 'Bold', gz, NAVY, 'right');
  line(V[2], y, V[2], y + th); line(V[3], y, V[3], y + th);
  y += th; frame(top, y - top);

  if (d.closing) {
    const ls = wrap(d.closing, R - M, 'Medium', 10);
    need(12 + ls.length * 14);
    ls.forEach((s, i) => t(M, y + 19 + i * 14, s, 'Medium', 10));
    y += 5 + ls.length * 14;
  }
  y += 15;

  // Payment details, with the terms beside them when there are any
  const cw = (R - M - 16) / 2, rx = M + cw + 16;
  const kv = (x: number, ky: number, k: string, v: string, off: number, z = 9.5) => { t(x, ky, k, 'Regular', z, MUTED); t(x + off, ky, v, 'Bold', z); };
  const bank = ([['Bank', co.bank], ['Branch', co.branch], ['Account No.', co.account]] as const).filter(([, v]) => v);
  const mpesa = ([['Paybill No.', co.paybill], ['Account No.', co.paybill_account]] as const).filter(([, v]) => v);
  const terms = d.terms.split('\n').map((s) => s.trim()).filter(Boolean).flatMap((s) => {
    const at = s.indexOf(':');
    const k = at > 0 ? s.slice(0, at).trim() : '', v = at > 0 ? s.slice(at + 1).trim() : s;
    return k ? wrap(v, R - rx - 88, 'Bold', 9).map((l, i) => [i ? '' : k, l]) : wrap(v, R - rx, 'Bold', 9).map((l) => ['', l, 'full']);
  });
  const stacked = terms.length > 0;
  const bankH = bank.length ? 16 + bank.length * 15 : 0, mpesaH = mpesa.length ? 16 + mpesa.length * 15 : 0;
  const payH = !bankH && !mpesaH ? 0 : 38 + (stacked ? bankH + mpesaH + (bankH && mpesaH ? 7 : 0) : Math.max(bankH, mpesaH));
  const termH = stacked ? 32 + terms.length * 15.5 : 0;
  if (payH || termH) {
    need(Math.min(Math.max(payH, termH), BOTTOM - 40));
    if (payH) {
      box(M, y, stacked ? cw : R - M, payH, PALE, 8);
      t(M + 16, y + 23, 'Payment details', 'Bold', 12, BLUE);
      let by = y + 43;
      if (bankH) { t(M + 16, by, 'Bank transfer', 'Bold', 9, RUST); bank.forEach(([k, v], i) => kv(M + 16, by + 16 + i * 15, k, v, 84)); }
      const mx = stacked || !bankH ? M + 16 : rx;
      if (stacked && bankH) by += bankH + 7;
      if (mpesaH) { t(mx, by, 'M-Pesa Paybill', 'Bold', 9, RUST); mpesa.forEach(([k, v], i) => kv(mx, by + 16 + i * 15, k, v, 84)); }
    }
    if (stacked) {
      t(rx, y + 23, 'Terms', 'Bold', 12, BLUE);
      const start = y; let ty = y + 43, spilled = false;
      terms.forEach(([k, v, full]) => {
        if (ty > BOTTOM) { newPage(); ty = y + 10; spilled = true; }
        if (full) t(rx, ty, v, 'Bold', 9); else kv(rx, ty, k, v, 88, 9);
        ty += 15.5;
      });
      y = spilled ? ty : start + Math.max(payH, termH);
    } else y += payH;
    y += 22;
  }

  // Remarks. **double stars** make words bold.
  const remarks = d.remarks.split('\n').map((s) => s.trim()).filter(Boolean);
  if (remarks.length) {
    need(36); t(M, y, 'Remarks', 'Bold', 12, BLUE); y += 17;
    remarks.forEach((r, i) => {
      need(14);
      t(M, y, `${i + 1}.`, 'Bold', 9, MUTED);
      let x = M + 15;
      r.split('**').forEach((seg, j) => {
        const f: Weight = j % 2 ? 'Bold' : 'Regular';
        for (const word of seg.split(/(?<= )/)) {
          font(f, 8.9);
          if (x + c.getTextWidth(word.trimEnd()) > R && x > M + 15) { y += 13.5; need(14); x = M + 15; }
          t(x, y, word, f, 8.9); x += c.getTextWidth(word);
        }
      });
      y += 14;
    });
  }
  if (d.prepared_by) {
    y += 8; if (y > H - 42) newPage();
    t(M, y, 'Prepared by', 'Regular', 9.5, MUTED); t(M + 66, y, d.prepared_by, 'Bold', 10);
  }

  const pages = c.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    c.setPage(i); box(0, H - 34, W, 34, BLUE);
    t(M, H - 13, co.name, 'Bold', 9, '#FFFFFF');
    t(R, H - 13, pages > 1 ? `${d.number}  |  Page ${i} of ${pages}` : co.website, 'Medium', 9, '#FFFFFF', 'right');
  }
  return c.output('blob');
}
