export type Kind = 'quotation' | 'proforma' | 'sales_order' | 'delivery_note' | 'invoice';
/** Parts not listed show, with their usual words. */
export type Layout = { show?: Record<string, boolean>; labels?: Record<string, string> };
export type Role = 'super admin' | 'staff';
export type Item = { description: string; qty: number; price: number };

export type Doc = {
  id: string; kind: Kind; number: string; doc_date: string; valid_days: number | null; due_date: string | null; status: string;
  customer_id: string | null; customer_name: string; customer_phone: string; customer_email: string; customer_address: string;
  items: Item[]; vat_rate: number; subtotal: number; vat: number; total: number; amount_paid: number;
  intro: string; closing: string; terms: string; remarks: string; prepared_by: string;
  /** The document this one was made from, of any type. */
  quotation_id: string | null; quotation_number: string;
  /** The customer's own order number. */
  customer_ref: string;
  sent_at: string | null; created_at: string; updated_at?: string; layout: Layout;
  /** The item prices already contain VAT. */
  vat_inclusive: boolean;
};

export type Customer = { id: string; name: string; phone: string; email: string; address: string };
export type Product = { id: string; name: string; price: number; vat_included: boolean; category: string; brand: string; stock: number | null; notes: string };

export type Company = Record<'name' | 'location' | 'pobox' | 'phone' | 'email' | 'website' | 'bank' | 'branch' | 'account' | 'paybill' | 'paybill_account', string>
  & { logo?: string; color_main?: string; color_total?: string };
export type Texts = { intro: string; closing: string; terms: string; remarks: string; layout?: Layout };
export type Settings = { company: Company; defaults: { prepared_by: string; vat_rate: number; valid_days: number } & Record<Kind, Texts> };
