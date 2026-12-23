import type { Kind, Settings, Texts } from './types';

type Info = {
  one: string; many: string; short: string; prefix: string; statuses: string[]; to: string;
  /** Which date it carries: how long it is valid, or a due or delivery date. */
  valid?: true; due?: string;
  /** Parts of the PDF that start unticked. */
  hidden: string[]; texts: Texts;
};
const CLAIMS = 'Any claims must be submitted **within 24 hours** after delivery of the above goods.';
const NOT_US = 'We are **NOT responsible** for shortage, breakage and leakage of goods despatched by the transport and customer.';
const text = (intro: string, closing: string, ...remarks: string[]): Texts => ({ intro, closing, terms: '', remarks: remarks.join('\n') });

export const KINDS: Record<Kind, Info> = {
  quotation: { one: 'quotation', many: 'quotations', short: 'Quotation', prefix: 'WES', to: 'Prepared for', valid: true, statuses: ['draft', 'sent', 'accepted', 'declined'], hidden: ['receipt'],
    texts: text('', 'We trust this is in order and look forward to hearing from you.', CLAIMS, NOT_US, 'The grand total is **VAT inclusive.**', 'Prices are subject to **change** without prior notice.') },
  proforma: { one: 'proforma invoice', many: 'proforma invoices', short: 'Proforma', prefix: 'PRO', to: 'Bill to', valid: true, statuses: ['draft', 'sent', 'accepted', 'declined'], hidden: ['receipt'],
    texts: text('', 'This is a proforma invoice. Please pay using the details below to confirm your order.', CLAIMS, NOT_US, 'The grand total is **VAT inclusive.**', 'Prices are subject to **change** without prior notice.') },
  sales_order: { one: 'sales order', many: 'sales orders', short: 'Order', prefix: 'SO', to: 'Customer', due: 'Delivery date', statuses: ['draft', 'sent', 'confirmed', 'delivered', 'cancelled'], hidden: ['receipt'],
    texts: text('', 'Thank you for your order. Please check the details and tell us about any change before delivery.', CLAIMS, NOT_US, 'The grand total is **VAT inclusive.**') },
  delivery_note: { one: 'delivery note', many: 'delivery notes', short: 'Delivery', prefix: 'DN', to: 'Deliver to', due: 'Delivery date', statuses: ['draft', 'sent', 'delivered'],
    hidden: ['col_price', 'col_amount', 'subtotal', 'vat', 'total', 'words', 'payment', 'terms'], texts: text('', 'Please check the goods before you sign.', CLAIMS, NOT_US) },
  invoice: { one: 'invoice', many: 'invoices', short: 'Invoice', prefix: 'INV', to: 'Bill to', due: 'Due date', statuses: ['unpaid', 'part paid', 'paid'], hidden: ['receipt'],
    texts: text('', 'Thank you for your business. Please pay using the details below.', CLAIMS, NOT_US, 'The amount due is **VAT inclusive.**') },
};
export const ALL = Object.keys(KINDS) as Kind[];
export const isKind = (s: string): s is Kind => s in KINDS;
export const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
/** Where a document can go next. */
export const NEXT: Record<Kind, Kind[]> = {
  quotation: ['proforma', 'sales_order', 'delivery_note', 'invoice'], proforma: ['sales_order', 'delivery_note', 'invoice'], sales_order: ['proforma', 'delivery_note', 'invoice'],
  delivery_note: ['invoice'], invoice: ['delivery_note'],
};
/** "Quotation ref." and so on, told from the number of the document this one was made from. */
export const refName = (number: string) => { const k = ALL.find((x) => number.startsWith(`${KINDS[x].prefix}-`)); return k ? `${KINDS[k].short} ref.` : 'Reference'; };

/** Fills in the wording for document types the saved settings don't know yet. */
export const complete = (s: Settings): Settings => ({ ...s, defaults: { ...s.defaults, ...Object.fromEntries(ALL.map((k) => [k, s.defaults[k] ?? KINDS[k].texts])) } });
