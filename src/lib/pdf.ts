import type { jsPDF } from 'jspdf';
import type { Company, Doc } from './types';
import { day, inWords, money } from './format';
import { reader } from './layout';

const NAVY = '#14143C', ORANGE = '#E98A2E', RUST = '#B4560F', MUTED = '#5C5F7A', PALE = '#F3F4FC', GRID = '#A9ADC9';
export const MAIN = '#2B78DB', TOTAL = '#C4BC96';

/** Dark or white words, whichever reads better on this colour. */
function inkOn(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.36 ? NAVY : '#FFFFFF';
}
const colour = (v: string | undefined, usual: string) => (/^#[0-9a-f]{6}$/i.test(v ?? '') ? v! : usual);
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

export const pdfName = (d: Pick<Doc, 'number' | 'customer_name'>) => `${d.number} ${d.customer_name}.pdf`.replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ');

export async function makePdf(d: Doc, co: Company): Promise<Blob> {
  const [{ jsPDF }, files] = await Promise.all([import('jspdf'), load()]);
  const c: jsPDF = new jsPDF({ unit: 'pt', format: 'a4', compress: true });
  (['Regular', 'Medium', 'Bold'] as const).forEach((w, i) => { c.addFileToVFS(`${w}.ttf`, files[i]); c.addFont(`${w}.ttf`, w, 'normal'); });
  const invoice = d.kind === 'invoice';
  const { show, text } = reader(d.kind, d.layout);
  const BLUE = colour(co.color_main, MAIN), KHAKI = colour(co.color_total, TOTAL), onMain = inkOn(BLUE), onTotal = inkOn(KHAKI);
  const title = text('title');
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
  const band = () => { if (!show('band')) return; box(0, 0, W * 0.72, 9, BLUE); box(W * 0.72, 0, W * 0.28, 9, ORANGE); };

  let y = 0;
  const newPage = () => { c.addPage(); band(); y = 40; };
  const need = (h: number) => { if (y + h > BOTTOM) newPage(); };

  // Letterhead
  band();
  if (show('logo')) {
    const src = co.logo || `data:image/png;base64,${files[3]}`;
    const { width, height } = c.getImageProperties(src);
    const k = Math.min(205 / width, 66 / height);
    c.addImage(src, M, 38, width * k, height * k);
  }
  const contact = (['location', 'pobox', 'phone', 'email', 'website'] as const).filter((k) => show(k) && co[k]).map((k) => [text(k), co[k]] as const);
  const widest = () => Math.max(...contact.map(([, v]) => c.getTextWidth(v)), 0);
  let cz = 9; font('Medium', cz);
  while (widest() > R - 326 && cz > 6) font('Medium', (cz -= 0.25));
  const vx = R - widest();
  contact.forEach(([, v], i) => {
    c.setDrawColor(NAVY); c.setLineWidth(0.28); font('Medium', cz); c.setTextColor(NAVY);
    c.text(v, vx, 44 + i * 15, { renderingMode: 'fillThenStroke' });
  });
  font('Bold', 9);
  const lx = vx - Math.max(62, ...contact.map(([k]) => c.getTextWidth(k) + 8));
  contact.forEach(([k], i) => t(lx, 44 + i * 15, k, 'Bold', 9, BLUE));
  const ty0 = show('logo') || contact.length ? 146 : 60;
  if (show('title')) t(W / 2, ty0, title, 'Bold', 28, BLUE, 'center');
  y = show('title') ? ty0 + 16 : ty0 - 28;
  if (d.intro && show('intro')) {
    const ls = wrap(d.intro, R - M, 'Regular', 9.5);
    ls.forEach((s, i) => t(M, y + 12 + i * 14, s));
    y += 12 + ls.length * 14;
  }
  y += 8;

  // Customer and document details
  const p = 12, hh = 25;
  const facts = (invoice
    ? [['number', d.number], ['date', day(d.doc_date)], ['ref', d.quotation_number], ['due', day(d.due_date)]]
    : [['number', d.number], ['date', day(d.doc_date)], ['valid', d.valid_days ? `${d.valid_days} day${d.valid_days > 1 ? 's' : ''}` : '']])
    .filter(([k, v]) => v && show(k)).map(([k, v]) => [text(k), v]);
  const left = show('customer'), right = show('details') && facts.length > 0;
  if (left || right) {
    const mid = !left ? M : right ? W / 2 : R, lw = mid - M - 2 * p;
    const name = left ? wrap(d.customer_name, lw, 'Bold', 11.5) : [];
    const who = left ? [show('c_address') && d.customer_address, show('c_phone') && d.customer_phone, show('c_email') && d.customer_email]
      .filter((s): s is string => !!s).flatMap((s) => wrap(s, lw, 'Regular', 9.5)) : [];
    const body = Math.max(left && right ? 81 : 0, left ? 20 + name.length * 15 + who.length * 15 : 0, right ? facts.length * 25 : 0);
    line(M, y + hh, R, y + hh);
    if (left) {
      t(M + p, y + 16.5, text('customer'), 'Bold', 10);
      name.forEach((s, i) => t(M + p, y + hh + 20 + i * 15, s, 'Bold', 11.5));
      who.forEach((s, i) => t(M + p, y + hh + 23 + name.length * 15 + i * 15, s));
    }
    if (right) {
      font('Regular', 9.5);
      const lv = mid + Math.min(150, Math.max(88, ...facts.map(([k]) => c.getTextWidth(k) + 2 * p))), rh = body / facts.length;
      t(mid + p, y + 16.5, text('details'), 'Bold', 10);
      facts.forEach(([k, v], i) => {
        const ry = y + hh + i * rh;
        if (i) line(mid, ry, R, ry);
        t(mid + p, ry + rh / 2 + 3.5, k, 'Regular', 9.5, MUTED);
        t(lv + p, ry + rh / 2 + 3.5, v, 'Bold', 10);
      });
      line(lv, y + hh, lv, y + hh + body);
      if (left) line(mid, y, mid, y + hh + body);
    }
    frame(y, hh + body);
    y += hh + body + 20;
  }

  // Items. The table carries on over as many pages as it needs, with its header on each.
  type Col = { key: string; x: number; w: number; align: 'left' | 'center' | 'right' };
  const cols: Col[] = [];
  {
    const widths: [string, number, Col['align']][] = [['col_no', 34, 'center'], ['col_desc', 0, 'left'], ['col_qty', 52, 'center'], ['col_price', 100, 'right'], ['col_amount', 122, 'right']];
    const on = widths.filter(([k]) => k === 'col_desc' || show(k));
    const flex = R - M - on.reduce((n, [, w]) => n + w, 0);
    let x = M;
    for (const [key, w, align] of on) { cols.push({ key, x, w: w || flex, align }); x += w || flex; }
  }
  const at = (o: Col) => (o.align === 'left' ? o.x + p : o.align === 'right' ? o.x + o.w - p : o.x + o.w / 2);
  const V = [0, 0, R - 222, R - 122];
  let top = 0;
  const head = () => {
    top = y; bar(y, 28);
    cols.forEach((o) => {
      let z = 9; font('Bold', z);
      while (c.getTextWidth(text(o.key)) > o.w - 8 && z > 6) font('Bold', (z -= 0.5));
      t(at(o), y + 18, text(o.key), 'Bold', z, onMain, o.align);
    });
    y += 28;
  };
  const dw = cols.find((o) => o.key === 'col_desc')!.w;
  const rows = d.items.map((it) => ({ it, ls: wrap(it.description, dw - 2 * p, 'Regular', 10) }));
  const rowH = (n: number) => Math.max(32, 18 + n * 14);
  if (y + 28 + rowH(rows[0].ls.length) > BOTTOM) newPage();
  head();
  rows.forEach(({ it, ls }, i) => {
    const h = rowH(ls.length);
    if (y + h > BOTTOM) { frame(top, y - top); newPage(); head(); }
    if (y > top + 28) line(M, y, R, y);
    const mid = y + h / 2 + 3.5;
    const values: Record<string, string> = { col_no: String(i + 1), col_qty: String(Number(it.qty)), col_price: money(it.price), col_amount: money(it.qty * it.price) };
    cols.forEach((o, n) => {
      if (o.key === 'col_desc') ls.forEach((s, j) => t(at(o), mid - ((ls.length - 1) * 14) / 2 + j * 14, s, 'Regular', 10));
      else t(at(o), mid, values[o.key], 'Regular', 10, NAVY, o.align);
      if (n) line(o.x, y, o.x, y + h);
    });
    y += h;
  });

  // Totals
  const paid = invoice ? Number(d.amount_paid) : 0;
  const sums: [string, string][] = [];
  if (show('subtotal') && (Number(d.vat_rate) > 0 || paid > 0)) sums.push([d.vat_inclusive && Number(d.vat_rate) > 0 && !d.layout?.labels?.subtotal ? 'Before VAT' : text('subtotal'), money(d.subtotal)]);
  if (show('vat') && Number(d.vat_rate) > 0) sums.push([`${text('vat')} (${Number(d.vat_rate)}%)`, money(d.vat)]);
  if (show('paid') && paid > 0) sums.push(['Total', money(d.total)], [text('paid'), money(paid)]);
  const words = show('words') ? wrap(inWords(d.total - paid > 0 ? d.total - paid : d.total), V[2] - M - 2 * p, 'Bold', 10.5) : [];
  const gh = show('total') ? 34 : 0;
  const th = Math.max(sums.length * 25 + gh, words.length ? 40 + words.length * 16 : 0);
  if (th) {
    if (y + th > BOTTOM) { frame(top, y - top); newPage(); top = y; } else line(M, y, R, y);
    if (words.length) {
      t(M + p, y + 24, text('words'), 'Regular', 9.5, MUTED);
      words.forEach((s, i) => t(M + p, y + 43 + i * 16, s, 'Bold', 10.5));
    }
    const sh = sums.length ? (th - gh) / sums.length : 0;
    sums.forEach(([k, v], i) => {
      const sy = y + i * sh;
      t(V[2] + p, sy + sh / 2 + 4, k, 'Bold', 10); t(R - p, sy + sh / 2 + 4, v, 'Medium', 10, NAVY, 'right');
      if (i || !gh) line(V[2], sy, R, sy);
    });
    if (gh) {
      const gy = y + (sums.length ? th - gh : 0), g = y + th - gy;
      box(V[2], gy, R - V[2], g, KHAKI, 6); box(V[2], gy, R - V[2], g / 2, KHAKI); box(V[2], gy, 40, g, KHAKI);
      t(V[2] + p, gy + g / 2 + 4, text('total'), 'Bold', 10.5, onTotal);
      const grand = `KES ${money(d.total - paid)}`;
      let gz = 13; font('Bold', gz);
      while (c.getTextWidth(grand) > R - V[3] - 2 * p + 4 && gz > 8) font('Bold', (gz -= 0.5));
      t(R - p, gy + g / 2 + 4.5, grand, 'Bold', gz, onTotal, 'right');
      line(V[2], gy, R, gy);
    }
    if (sums.length || gh) { line(V[2], y, V[2], y + th); line(V[3], y, V[3], y + th); }
    y += th;
  }
  frame(top, y - top);

  if (d.closing && show('closing')) {
    const ls = wrap(d.closing, R - M, 'Medium', 10);
    need(12 + ls.length * 14);
    ls.forEach((s, i) => t(M, y + 19 + i * 14, s, 'Medium', 10));
    y += 5 + ls.length * 14;
  }
  y += 15;

  // Payment details, with the terms beside them when there are any
  const cw = (R - M - 16) / 2, half = M + cw + 16;
  const kv = (x: number, ky: number, k: string, v: string, off: number, z = 9.5) => { t(x, ky, k, 'Regular', z, MUTED); t(x + off, ky, v, 'Bold', z); };
  const pick = (on: string, list: [string, string][]) => (show('payment') && show(on) ? list.filter(([k, v]) => v && show(k)).map(([k, v]) => [text(k), v]) : []);
  const bank = pick('bank', [['b_name', co.bank], ['b_branch', co.branch], ['b_account', co.account]]);
  const mpesa = pick('mpesa', [['m_paybill', co.paybill], ['m_account', co.paybill_account]]);
  const terms = (show('terms') ? d.terms : '').split('\n').map((s) => s.trim()).filter(Boolean).flatMap((s) => {
    const at = s.indexOf(':');
    const k = at > 0 ? s.slice(0, at).trim() : '', v = at > 0 ? s.slice(at + 1).trim() : s;
    return k ? wrap(v, cw - 88, 'Bold', 9).map((l, i) => [i ? '' : k, l]) : wrap(v, cw, 'Bold', 9).map((l) => ['', l, 'full']);
  });
  const stacked = terms.length > 0;
  const rx = bank.length || mpesa.length ? half : stacked ? M : half;
  const bankH = bank.length ? 16 + bank.length * 15 : 0, mpesaH = mpesa.length ? 16 + mpesa.length * 15 : 0;
  const payH = !bankH && !mpesaH ? 0 : 38 + (stacked ? bankH + mpesaH + (bankH && mpesaH ? 7 : 0) : Math.max(bankH, mpesaH));
  const termH = stacked ? 32 + terms.length * 15.5 : 0;
  if (payH || termH) {
    need(Math.min(Math.max(payH, termH), BOTTOM - 40));
    if (payH) {
      box(M, y, stacked ? cw : R - M, payH, PALE, 8);
      t(M + 16, y + 23, text('payment'), 'Bold', 12, BLUE);
      let by = y + 43;
      if (bankH) { t(M + 16, by, text('bank'), 'Bold', 9, RUST); bank.forEach(([k, v], i) => kv(M + 16, by + 16 + i * 15, k, v, 84)); }
      const mx = stacked || !bankH ? M + 16 : rx;
      if (stacked && bankH) by += bankH + 7;
      if (mpesaH) { t(mx, by, text('mpesa'), 'Bold', 9, RUST); mpesa.forEach(([k, v], i) => kv(mx, by + 16 + i * 15, k, v, 84)); }
    }
    if (stacked) {
      t(rx, y + 23, text('terms'), 'Bold', 12, BLUE);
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
  const remarks = (show('remarks') ? d.remarks : '').split('\n').map((s) => s.trim()).filter(Boolean);
  if (remarks.length) {
    need(36); t(M, y, text('remarks'), 'Bold', 12, BLUE); y += 17;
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
  if (d.prepared_by && show('prepared')) {
    y += 8; if (y > H - 42) newPage();
    t(M, y, text('prepared'), 'Regular', 9.5, MUTED); t(M + c.getTextWidth(text('prepared')) + 9, y, d.prepared_by, 'Bold', 10);
  }

  const pages = c.getNumberOfPages();
  if (show('footer')) for (let i = 1; i <= pages; i++) {
    c.setPage(i); box(0, H - 34, W, 34, BLUE);
    t(M, H - 13, co.name, 'Bold', 9, onMain);
    t(R, H - 13, pages > 1 ? `${d.number}  |  Page ${i} of ${pages}` : co.website, 'Medium', 9, onMain, 'right');
  }
  return c.output('blob');
}
