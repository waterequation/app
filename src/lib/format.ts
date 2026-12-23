import type { Item } from './types';

export const money = (n: number) => Number(n || 0).toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const ksh = (n: number) => `KSh ${money(n)}`;
export const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Nairobi' });
/** 2026-12-23 becomes 23/12/2026 */
export const day = (iso: string | null) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');
export const message = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Try again.');

export const cents = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Same sums as the database trigger, for showing totals while typing. */
export function totals(items: Item[], vatRate: number, inclusive = false) {
  const sum = cents(items.reduce((s, i) => s + cents((i.qty || 0) * (i.price || 0)), 0)), rate = vatRate || 0;
  const vat = cents(inclusive ? (sum * rate) / (100 + rate) : (sum * rate) / 100);
  const subtotal = inclusive ? cents(sum - vat) : sum;
  return { subtotal, vat, total: cents(subtotal + vat) };
}

/** A price moved between "before VAT" and "VAT included". */
export const withVat = (price: number, from: boolean, to: boolean, rate: number) => (from === to ? price : cents(to ? price * (1 + rate / 100) : price / (1 + rate / 100)));

/** 0738 344 112, 738344112 and +254 738 344 112 all become 254738344112. Empty when it can't be a phone number. */
export function whatsappNumber(raw: string) {
  const first = raw.split(/[/,;]/)[0];
  let d = first.replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  else if (first.trim().startsWith('+')) { /* already international */ }
  else if (d.startsWith('0')) d = '254' + d.slice(1);
  else if (d.length === 9) d = '254' + d;
  if (d.startsWith('2540')) d = '254' + d.slice(4);
  if (d.startsWith('254') && d.length !== 12) return '';
  return d.length >= 10 && d.length <= 15 ? d : '';
}

const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
const below100 = (n: number) => (n < 20 ? ones[n] : [tens[Math.floor(n / 10)], ones[n % 10]].filter(Boolean).join(' '));
const below1000 = (n: number) =>
  [n >= 100 ? `${ones[Math.floor(n / 100)]} Hundred` : '', n % 100 ? below100(n % 100) : ''].filter(Boolean).join(' and ');

export function inWords(amount: number) {
  const whole = Math.floor(amount + 0.001);
  const c = Math.round((amount - whole) * 100);
  const parts: string[] = [];
  let n = whole;
  for (const [size, name] of [[1e9, 'Billion'], [1e6, 'Million'], [1e3, 'Thousand']] as const) {
    if (n >= size) { parts.push(`${below1000(Math.floor(n / size))} ${name}`); n %= size; }
  }
  let words = parts.join(' ');
  if (n) words += (words ? (n < 100 ? ' and ' : ' ') : '') + below1000(n);
  return `KES ${words || 'Zero'}${c > 0 ? ` and ${below100(c)} Cents` : ''} only.`;
}
