import type { jsPDF } from 'jspdf';
import type { Company, Doc } from './types';
import { day, inWords, money } from './format';
import { reader } from './layout';
import { refName } from './kinds';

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
const load = () => (assets ??= Promise.all(['fonts/Poppins-Regular.ttf', 'fonts/Poppins-Medium.ttf', 'fonts/Poppins-Bold.ttf', 'logo.png'].map(base64))
  .catch((e) => { assets = undefined; throw e; }));

export const pdfName = (d: Pick<Doc, 'number' | 'customer_name'>) => `${d.number} ${d.customer_name}.pdf`.replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ');

export async function makePdf(d: Doc, co: Company): Promise<Blob> {
  const [{ jsPDF }, files] = await Promise.all([import('jspdf'), load()]);
  const draw = (tight: number) => layOut(d, co, files, jsPDF, tight);
  // Close the gaps a little at a time when that saves a page. Words keep their size.
  const normal = draw(1);
  let best = normal;
  if (normal.getNumberOfPages() > 1) {
    const fewest = draw(TIGHTEST).getNumberOfPages();
    if (fewest < normal.getNumberOfPages()) for (let k = 0.95; ; k -= 0.05) { best = draw(Math.max(k, TIGHTEST)); if (best.getNumberOfPages() <= fewest || k <= TIGHTEST) break; }
  }
  return best.output('blob');
}
const TIGHTEST = 0.7;

function layOut(d: Doc, co: Company, files: string[], JsPDF: typeof jsPDF, k: number): jsPDF {
  const c: jsPDF = new JsPDF({ unit: 'pt', format: 'a4', compress: true });
  (['Regular', 'Medium', 'Bold'] as const).forEach((w, i) => { c.addFileToVFS(`${w}.ttf`, files[i]); c.addFont(`${w}.ttf`, w, 'normal'); });
  const invoice = d.kind === 'invoice';
  const { show, text, named } = reader(d.kind, d.layout);
  const BLUE = colour(co.color_main, MAIN), KHAKI = colour(co.color_total, TOTAL), onMain = inkOn(BLUE), onTotal = inkOn(KHAKI);
  const title = text('title');
  c.setProperties({ title: `${title} ${d.number}`, author: co.name });

  const W = c.internal.pageSize.getWidth(), H = c.internal.pageSize.getHeight();
  const M = 45, R = W - M, BOTTOM = H - 44;
  /** Row heights shrink less than empty space, so lines never touch. */
  const g = (n: number) => n * k, row = (n: number, least: number) => Math.max(least, n * k);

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
  const ty0 = show('logo') || contact.length ? 124 + g(22) : 60;
  if (show('title')) t(W / 2, ty0, title, 'Bold', 28, BLUE, 'center');
  y = show('title') ? ty0 + g(16) : ty0 - 28;
  if (d.intro && show('intro')) {
    const ls = wrap(d.intro, R - M, 'Regular', 9.5);
    ls.forEach((s, i) => t(M, y + 12 + i * 14, s));
    y += 12 + ls.length * 14;
  }
  y += k < 1 ? 0 : 8;

  // Customer and document details
  const p = 12, hh = row(25, 20), wl = row(15, 12.5), nm = row(20, 16);
  const facts = [['number', d.number], ['date', day(d.doc_date)], ['valid', d.valid_days ? `${d.valid_days} day${d.valid_days > 1 ? 's' : ''}` : ''], ['ref', d.quotation_number], ['lpo', d.customer_ref], ['due', day(d.due_date)]]
    .filter(([k, v]) => v && text(k) && show(k)).map(([k, v]) => [k === 'ref' && !named('ref') ? refName(v) : text(k), v]);
  const left = show('customer'), right = show('details') && facts.length > 0;
  if (left || right) {
    const mid = !left ? M : right ? W / 2 : R, lw = mid - M - 2 * p;
    const name = left ? wrap(d.customer_name, lw, 'Bold', 11.5) : [];
    const who = left ? [show('c_address') && d.customer_address, show('c_phone') && d.customer_phone, show('c_email') && d.customer_email]
      .filter((s): s is string => !!s).flatMap((s) => wrap(s, lw, 'Regular', 9.5)) : [];
    const body = Math.max(left && right ? g(81) : 0, left ? nm + name.length * wl + who.length * wl : 0, right ? facts.length * row(25, 18) : 0);
    line(M, y + hh, R, y + hh);
    if (left) {
      t(M + p, y + hh / 2 + 4, text('customer'), 'Bold', 10);
      name.forEach((s, i) => t(M + p, y + hh + nm + i * wl, s, 'Bold', 11.5));
      who.forEach((s, i) => t(M + p, y + hh + nm + 3 * k + name.length * wl + i * wl, s));
    }
    if (right) {
      font('Regular', 9.5);
      const lv = mid + Math.min(150, Math.max(88, ...facts.map(([k]) => c.getTextWidth(k) + 2 * p))), rh = body / facts.length;
      t(mid + p, y + hh / 2 + 4, text('details'), 'Bold', 10);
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
    y += hh + body + g(20);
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
  const ih = row(28, 22);
  let top = 0;
  const head = () => {
    top = y; bar(y, ih);
    cols.forEach((o) => {
      let z = 9; font('Bold', z);
      while (c.getTextWidth(text(o.key)) > o.w - 8 && z > 6) font('Bold', (z -= 0.5));
      t(at(o), y + ih / 2 + 4, text(o.key), 'Bold', z, onMain, o.align);
    });
    y += ih;
  };
  const dw = cols.find((o) => o.key === 'col_desc')!.w;
  const rows = d.items.map((it) => ({ it, ls: wrap(it.description, dw - 2 * p, 'Regular', 10) }));
  const rowH = (n: number) => row(32, 21) + (n - 1) * 13;
  if (y + ih + rowH(rows[0].ls.length) > BOTTOM) newPage();
  head();
  rows.forEach(({ it, ls }, i) => {
    const h = rowH(ls.length);
    if (y + h > BOTTOM) { frame(top, y - top); newPage(); head(); }
    if (y > top + ih) line(M, y, R, y);
    const mid = y + h / 2 + 3.5;
    const values: Record<string, string> = { col_no: String(i + 1), col_qty: String(Number(it.qty)), col_price: money(it.price), col_amount: money(it.qty * it.price) };
    cols.forEach((o, n) => {
      if (o.key === 'col_desc') ls.forEach((s, j) => t(at(o), mid - ((ls.length - 1) * 13) / 2 + j * 13, s, 'Regular', 10));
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
  const wt = row(28, 22);
  const gh = show('total') ? row(34, 25) : 0;
  const th = Math.max(sums.length * row(25, 18) + gh, words.length ? wt + words.length * 15 + g(10) : 0);
  if (th) {
    if (y + th > BOTTOM) { frame(top, y - top); newPage(); top = y; } else line(M, y, R, y);
    if (words.length) {
      t(M + p, y + row(24, 16), text('words'), 'Regular', 9.5, MUTED);
      words.forEach((s, i) => t(M + p, y + wt + 14 * k + i * 15, s, 'Bold', 10.5));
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
    ls.forEach((s, i) => t(M, y + row(19, 15) + i * 14, s, 'Medium', 10));
    y += row(5, 2) + ls.length * 14;
  }
  y += g(15);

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
  const pl = row(15, 12.5), tl = row(15.5, 12.5), ph = row(43, 35), pt = row(23, 17);
  const stacked = terms.length > 0;
  const rx = bank.length || mpesa.length ? half : stacked ? M : half;
  const bankH = bank.length ? pl + 1 + bank.length * pl : 0, mpesaH = mpesa.length ? pl + 1 + mpesa.length * pl : 0;
  const payH = !bankH && !mpesaH ? 0 : ph - g(5) + (stacked ? bankH + mpesaH + (bankH && mpesaH ? g(7) : 0) : Math.max(bankH, mpesaH));
  const termH = stacked ? ph - g(11) + terms.length * tl : 0;
  if (payH || termH) {
    need(Math.min(Math.max(payH, termH), BOTTOM - 40));
    if (payH) {
      box(M, y, stacked ? cw : R - M, payH, PALE, 8);
      t(M + 16, y + pt, text('payment'), 'Bold', 12, BLUE);
      let by = y + ph;
      if (bankH) { t(M + 16, by, text('bank'), 'Bold', 9, RUST); bank.forEach(([k, v], i) => kv(M + 16, by + pl + 1 + i * pl, k, v, 84)); }
      const mx = stacked || !bankH ? M + 16 : rx;
      if (stacked && bankH) by += bankH + g(7);
      if (mpesaH) { t(mx, by, text('mpesa'), 'Bold', 9, RUST); mpesa.forEach(([k, v], i) => kv(mx, by + pl + 1 + i * pl, k, v, 84)); }
    }
    if (stacked) {
      t(rx, y + pt, text('terms'), 'Bold', 12, BLUE);
      const start = y; let ty = y + ph, spilled = false;
      terms.forEach(([k, v, full]) => {
        if (ty > BOTTOM) { newPage(); ty = y + 10; spilled = true; }
        if (full) t(rx, ty, v, 'Bold', 9); else kv(rx, ty, k, v, 88, 9);
        ty += tl;
      });
      y = spilled ? ty : start + Math.max(payH, termH);
    } else y += payH;
    y += row(22, 17);
  } else y += row(16, 8);

  // Remarks. **double stars** make words bold.
  type Bit = [x: number, word: string, f: Weight];
  const remarks = (show('remarks') ? d.remarks : '').split('\n').map((s) => s.trim()).filter(Boolean).map((r) => {
    const lines: Bit[][] = [[]]; let x = M + 15;
    r.split('**').forEach((seg, j) => {
      const f: Weight = j % 2 ? 'Bold' : 'Regular';
      for (const word of seg.split(/(?<= )/)) {
        font(f, 8.9);
        if (x + c.getTextWidth(word.trimEnd()) > R && x > M + 15) { lines.push([]); x = M + 15; }
        lines[lines.length - 1].push([x, word, f]); x += c.getTextWidth(word);
      }
    });
    return lines;
  });
  const rightHalf = M + (R - M - 16) / 2 + 16;
  const signed = !!d.prepared_by && show('prepared'), rl = row(14, 11.8);
  const slip = 74;
  const count = remarks.reduce((n, l) => n + l.length, 0);
  // The remarks and the name under them stay together, so a page never holds a lone last line.
  const last = (count ? row(17, 14) + (count - 1) * rl : 0) + (signed ? row(22, 16) : 0) + (show('receipt') ? slip + g(22) : 0);
  if (y + last > BOTTOM && last < BOTTOM - 60) newPage();
  if (count) {
    t(M, y, text('remarks'), 'Bold', 12, BLUE); y += row(17, 14);
    remarks.forEach((lines, i) => lines.forEach((bits, n) => {
      if (y > BOTTOM) newPage();
      if (!n) t(M, y, `${i + 1}.`, 'Bold', 9, MUTED);
      bits.forEach(([x, word, f]) => t(x, y, word, f, 8.9));
      y += rl;
    }));
  }
  if (signed) {
    y += row(22, 16) - rl; if (y > BOTTOM) newPage();
    t(M, y, text('prepared'), 'Regular', 9.5, MUTED); t(M + c.getTextWidth(text('prepared')) + 9, y, d.prepared_by, 'Bold', 10);
  }
  if (show('receipt')) {
    y += g(22); if (y + slip > BOTTOM) newPage();
    [['given', M], ['taken', rightHalf]].forEach(([key, x]) => {
      t(+x, y + 6, text(String(key)), 'Bold', 10, BLUE);
      ['Name', 'Signature', 'Date'].forEach((s, i) => { const ly = y + 28 + i * 22; t(+x, ly, s, 'Regular', 9.5, MUTED); line(+x + 52, ly + 3, +x + (R - M - 16) / 2, ly + 3); });
    });
    y += slip;
  }

  const pages = c.getNumberOfPages();
  if (show('footer')) for (let i = 1; i <= pages; i++) {
    c.setPage(i); box(0, H - 34, W, 34, BLUE);
    t(M, H - 13, co.name, 'Bold', 9, onMain);
    t(R, H - 13, pages > 1 ? `${d.number}  |  Page ${i} of ${pages}` : co.website, 'Medium', 9, onMain, 'right');
  }
  return c;
}
