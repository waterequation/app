import { cap, KINDS } from './kinds';
import type { Kind, Layout } from './types';

/** One thing on the PDF that can be ticked on or off, and renamed when it has words of its own. */
export type Part = { key: string; name: string; label?: string; fixed?: boolean };

export function parts(kind: Kind): [string, Part[]][] {
  const inv = kind === 'invoice', K = KINDS[kind], T = K.short;
  const p = (key: string, name: string, label?: string, fixed?: boolean): Part => ({ key, name, label, fixed });
  return [
    ['Top of the page', [p('band', 'Coloured strip'), p('logo', 'Logo'), p('location', 'Location', 'LOCATION:'), p('pobox', 'P.O. Box', 'P.O. BOX:'), p('phone', 'Phone', 'PHONE:'), p('email', 'Email', 'EMAIL:'),
      p('website', 'Website', 'WEBSITE:'), p('title', 'Title', cap(K.one)), p('intro', 'Opening line')]],
    ['Customer and details', [p('customer', 'Customer box', K.to), p('c_address', 'Customer address'), p('c_phone', 'Customer phone'), p('c_email', 'Customer email'),
      p('details', `${T} details box`, `${T} details`), p('number', 'Number', `${T} No.`), p('date', 'Date', inv ? 'Invoice date' : 'Date'),
      ...(K.valid ? [p('valid', 'Valid for', 'Valid for')] : []), ...(kind === 'quotation' ? [] : [p('ref', 'Number it was made from', 'Reference'), p('lpo', 'Customer’s order number', 'LPO No.')]), ...(K.due ? [p('due', K.due, K.due)] : [])]],
    ['Items and totals', [p('col_no', 'Item numbers', '#'), p('col_desc', 'Description', 'Description', true), p('col_qty', 'Quantity', 'Qty'), p('col_price', 'Unit price', 'Unit price (KES)'), p('col_amount', 'Amount', 'Amount (KES)'),
      p('subtotal', 'Subtotal', 'Subtotal'), p('vat', 'VAT line (VAT is still charged)', 'VAT'), ...(inv ? [p('paid', 'Paid so far', 'Paid')] : []), p('total', inv ? 'Amount due' : 'Grand total', inv ? 'Amount due' : 'Grand total'),
      p('words', 'Amount in words', 'Amount in words'), p('closing', 'Line under the table')]],
    ['Payment details', [p('payment', 'Payment details', 'Payment details'), p('bank', 'Bank transfer', 'Bank transfer'), p('b_name', 'Bank name', 'Bank'), p('b_branch', 'Branch', 'Branch'), p('b_account', 'Bank account number', 'Account No.'),
      p('mpesa', 'M-Pesa', 'M-Pesa Paybill'), p('m_paybill', 'Paybill number', 'Paybill No.'), p('m_account', 'Paybill account number', 'Account No.')]],
    ['Bottom of the page', [p('terms', 'Terms', 'Terms'), p('remarks', 'Remarks', 'Remarks'), p('prepared', 'Prepared by', 'Prepared by'),
      p('receipt', 'Space to sign'), p('given', 'Signed by us', 'Delivered by'), p('taken', 'Signed by the customer', 'Received by'), p('footer', 'Footer strip')]],
  ];
}

export const shows = (kind: Kind, layout: Layout | undefined, key: string) => layout?.show?.[key] ?? !KINDS[kind].hidden.includes(key);

export function reader(kind: Kind, layout?: Layout) {
  const words = new Map(parts(kind).flatMap(([, list]) => list.map((p) => [p.key, p.label ?? ''])));
  return {
    show: (key: string) => shows(kind, layout, key),
    named: (key: string) => !!layout?.labels?.[key]?.trim(),
    text: (key: string) => layout?.labels?.[key]?.trim() || words.get(key) || '',
  };
}
