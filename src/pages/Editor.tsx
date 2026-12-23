import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Copy, Download, Eye, Plus, ReceiptText, Save, Trash2, X } from 'lucide-react';
import { db, run } from '../lib/supabase';
import { clean, download, pdfFile, previewTab, removeDocs } from '../lib/docs';
import { ksh, money, today, totals } from '../lib/format';
import type { Customer, Doc, Kind, Product, Settings } from '../lib/types';
import { go as open } from '../App';
import { Confirm, Failed, Field, Loading, useBusy, useLoad, useToast } from '../ui';
import { LayoutPicker } from '../LayoutPicker';
import { WaIcon, WhatsApp } from '../WhatsApp';
import { STATUSES } from './Documents';

type Line = { key: number; description: string; qty: string; price: string };
type Form = Omit<Doc, 'items' | 'subtotal' | 'vat' | 'total' | 'amount_paid' | 'vat_rate' | 'valid_days' | 'created_at' | 'id'>
  & { items: Line[]; vat_rate: string; amount_paid: string; valid_days: string };
let keys = 0;
const line = (description = '', qty = '1', price = ''): Line => ({ key: ++keys, description, qty, price });

function blank(kind: Kind, s: Settings): Form {
  const d = s.defaults;
  return {
    kind, number: '', doc_date: today(), valid_days: kind === 'quotation' ? String(d.valid_days ?? 7) : '', due_date: null,
    status: kind === 'invoice' ? 'unpaid' : 'draft', customer_id: null, customer_name: '', customer_phone: '', customer_email: '', customer_address: '',
    items: [line()], vat_rate: String(d.vat_rate ?? 16), amount_paid: '0', ...{ intro: '', closing: '', terms: '', remarks: '', layout: {} }, ...d[kind],
    prepared_by: d.prepared_by ?? '', quotation_id: null, quotation_number: '', sent_at: null,
  };
}
const fromDoc = (d: Doc): Form => ({
  kind: d.kind, number: d.number, doc_date: d.doc_date, valid_days: d.valid_days ? String(d.valid_days) : '', due_date: d.due_date, status: d.status,
  customer_id: d.customer_id, customer_name: d.customer_name, customer_phone: d.customer_phone, customer_email: d.customer_email, customer_address: d.customer_address,
  items: d.items.map((i) => line(i.description, String(i.qty), String(i.price))), vat_rate: String(d.vat_rate), amount_paid: String(d.amount_paid),
  intro: d.intro, closing: d.closing, terms: d.terms, remarks: d.remarks, prepared_by: d.prepared_by,
  quotation_id: d.quotation_id, quotation_number: d.quotation_number, sent_at: d.sent_at, layout: d.layout,
});

export function Editor({ kind, id, from, settings }: { kind: Kind; id: string; from?: string; settings: Settings }) {
  const isNew = id === 'new';
  const { data, error, reload } = useLoad(async () => {
    const source = isNew ? from : id;
    const [customers, products, doc] = await Promise.all([
      run(db.from('customers').select('id,name,phone,email,address').order('name').limit(1000)) as Promise<Customer[]>,
      run(db.from('products').select('id,name,price').order('name').limit(1000)) as Promise<Product[]>,
      source ? run(db.from('documents').select('*').eq('id', source).limit(1)) as Promise<Doc[]> : Promise.resolve([]),
    ]);
    if (source && !doc.length) throw new Error('This document no longer exists. It may have been deleted.');
    let form = blank(kind, settings);
    if (doc[0]) {
      const d = clean(doc[0]);
      if (!isNew) return { customers, products, doc: d, form: fromDoc(d) };
      const copy = fromDoc(d), start = form;
      form = { ...copy, number: '', kind, doc_date: today(), status: start.status, amount_paid: '0', sent_at: null, due_date: null, quotation_id: null, quotation_number: '' };
      if (d.kind !== kind) {
        const { intro, closing, terms, remarks, valid_days, layout } = start;
        form = { ...form, intro, closing, terms, remarks, valid_days, layout, quotation_id: d.id, quotation_number: d.number };
      }
    }
    return { customers, products, doc: null, form };
  }, []);
  if (error) return <Failed error={error} retry={reload} />;
  if (!data) return <Loading />;
  return <Body {...{ kind, settings }} {...data} startDirty={isNew && !!from} />;
}

function Body({ kind, settings, customers, products, doc, form, startDirty }: {
  kind: Kind; settings: Settings; customers: Customer[]; products: Product[]; doc: Doc | null; form: Form; startDirty: boolean;
}) {
  const toast = useToast();
  const { busy, go } = useBusy();
  const [f, setF] = useState(form);
  const [saved, setSaved] = useState(doc);
  const [sending, setSending] = useState<Doc | null>(null);
  const [deleting, setDeleting] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const dirty = useRef(startDirty);
  const set = (p: Partial<Form>) => { dirty.current = true; setF((x) => ({ ...x, ...p })); };
  const setLine = (key: number, p: Partial<Line>) => set({ items: f.items.map((l) => (l.key === key ? { ...l, ...p } : l)) });

  // Ask before leaving with changes that are not saved.
  useEffect(() => {
    const leave = (e: BeforeUnloadEvent) => { if (dirty.current) e.preventDefault(); };
    const click = (e: MouseEvent) => {
      const a = (e.target as Element).closest?.('a[href^="#/"]');
      if (a && dirty.current && !confirm('Leave without saving your changes?')) { e.preventDefault(); e.stopPropagation(); }
    };
    addEventListener('beforeunload', leave); document.addEventListener('click', click, true);
    return () => { removeEventListener('beforeunload', leave); document.removeEventListener('click', click, true); };
  }, []);

  const items = useMemo(() => f.items.map((l) => ({ description: l.description.trim(), qty: Number(l.qty) || 0, price: Number(l.price) || 0 })), [f.items]);
  const sum = totals(items, Number(f.vat_rate));
  const paid = Number(f.amount_paid) || 0;
  const label = kind === 'invoice' ? 'Invoice' : 'Quotation';

  const pickCustomer = (name: string) => {
    const c = customers.find((x) => x.name.toLowerCase() === name.trim().toLowerCase());
    set(c ? { customer_name: c.name, customer_id: c.id, customer_phone: c.phone, customer_email: c.email, customer_address: c.address } : { customer_name: name, customer_id: null });
  };
  const pickProduct = (l: Line, description: string) => {
    const p = products.find((x) => x.name.toLowerCase() === description.trim().toLowerCase());
    setLine(l.key, p ? { description: p.name, price: String(p.price) } : { description });
  };

  /** Saves, and returns the document as the database now holds it. */
  const save = async (): Promise<Doc | null> => {
    if (!formRef.current!.reportValidity()) return null;
    if (saved && !dirty.current) return saved;
    if (kind === 'invoice' && paid > sum.total) throw new Error('The amount paid is more than the total.');
    let customer_id = f.customer_id;
    if (!customer_id) {
      const c = await run(db.from('customers').insert({ name: f.customer_name.trim(), phone: f.customer_phone.trim(), email: f.customer_email.trim(), address: f.customer_address.trim() }).select('id').single());
      customer_id = c.id as string;
      setF((x) => ({ ...x, customer_id }));
    }
    const row = {
      ...f, customer_id, customer_name: f.customer_name.trim(), items, vat_rate: Number(f.vat_rate) || 0, amount_paid: kind === 'invoice' ? paid : 0,
      valid_days: kind === 'quotation' && f.valid_days ? Number(f.valid_days) : null, due_date: f.due_date || null, number: f.number.trim(),
    };
    const res = saved
      ? await db.from('documents').update(row).eq('id', saved.id).select('*').maybeSingle()
      : await db.from('documents').insert(row).select('*').maybeSingle();
    if (res.error) throw new Error(res.error.code === '23505' ? `The number ${row.number} is already used. Choose another.` : res.error.message);
    if (!res.data) throw new Error('This document no longer exists. It may have been deleted.');
    const d = clean(res.data as Doc);
    dirty.current = false;
    setSaved(d); setF(fromDoc(d));
    // Same page, new address, without loading it all again.
    if (!saved) history.replaceState(null, '', `#/${kind}s/${d.id}`);
    return d;
  };
  const then = (fn?: (d: Doc) => void | Promise<void>) => go(async () => { const d = await save(); if (!d) return; if (fn) await fn(d); else toast(`${d.number} saved`); });
  /** Shows the PDF as it stands, without saving. */
  const preview = () => {
    if (!formRef.current!.reportValidity()) return;
    const d = { ...f, ...sum, id: '', created_at: '', items, vat_rate: Number(f.vat_rate) || 0, amount_paid: paid, valid_days: Number(f.valid_days) || null } as Doc;
    go(() => previewTab(() => pdfFile(d, settings.company)));
  };

  return (
    <form ref={formRef} onSubmit={(e) => { e.preventDefault(); then(); }}>
      <div className="head">
        <div><a className="back" href={`#/${kind}s`}><ArrowLeft />{label}s</a><h1>{saved ? saved.number : `New ${kind}`}</h1></div>
        <div className="actions">
          {saved && kind === 'quotation' && <button type="button" className="btn" disabled={busy} onClick={() => then((d) => open(`invoices/new/${d.id}`))}><ReceiptText />Make invoice</button>}
          {saved && <button type="button" className="btn" disabled={busy} onClick={() => then((d) => open(`${kind}s/new/${d.id}`))}><Copy />Duplicate</button>}
          {saved && <button type="button" className="btn red" onClick={() => setDeleting(true)}><Trash2 />Delete</button>}
        </div>
      </div>
      {f.quotation_number && kind === 'invoice' && <p className="note">From quotation {f.quotation_number}.</p>}

      <section className="card"><h2>Customer</h2>
        <div className="grid">
          <Field label="Name" hint={f.customer_id || !f.customer_name ? undefined : 'New customer. Saved to your customers too.'}>
            <input required list="customers" autoComplete="off" value={f.customer_name} onChange={(e) => pickCustomer(e.target.value)} />
            <datalist id="customers">{customers.map((c) => <option key={c.id} value={c.name}>{c.phone}</option>)}</datalist></Field>
          <Field label="Phone or WhatsApp"><input type="tel" placeholder="0712 345 678" value={f.customer_phone} onChange={(e) => set({ customer_phone: e.target.value })} /></Field>
          <Field label="Email"><input type="email" value={f.customer_email} onChange={(e) => set({ customer_email: e.target.value })} /></Field>
          <Field label="Address"><input value={f.customer_address} onChange={(e) => set({ customer_address: e.target.value })} /></Field>
        </div></section>

      <section className="card"><h2>Details</h2>
        <div className="grid">
          <Field label={`${label} number`}><input required={!!saved} placeholder="Given when you save" value={f.number} onChange={(e) => set({ number: e.target.value })} /></Field>
          <Field label="Date"><input type="date" required value={f.doc_date} onChange={(e) => set({ doc_date: e.target.value })} /></Field>
          {kind === 'quotation' ? <>
            <Field label="Valid for (days)"><input type="number" min="1" max="365" value={f.valid_days} onChange={(e) => set({ valid_days: e.target.value })} /></Field>
            <Field label="Status"><select value={f.status} onChange={(e) => set({ status: e.target.value })}>{STATUSES.quotation.map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}</select></Field>
          </> : <>
            <Field label="Due date (optional)"><input type="date" min={f.doc_date} value={f.due_date ?? ''} onChange={(e) => set({ due_date: e.target.value || null })} /></Field>
            <Field label="Amount paid so far (KSh)"><input type="number" min="0" step="0.01" value={f.amount_paid} onChange={(e) => set({ amount_paid: e.target.value })} /></Field>
          </>}
        </div></section>

      <section className="card"><h2>Items</h2>
        <datalist id="products">{products.map((p) => <option key={p.id} value={p.name}>{ksh(p.price)}</option>)}</datalist>
        <div className="lines">
          <div className="lhead" aria-hidden="true"><span>Description</span><span>Qty</span><span>Unit price (KSh)</span><span>Amount</span><span /></div>
          {f.items.map((l, i) => (
            <div className="lrow" key={l.key}>
              <label><span>Description</span><input required list="products" autoComplete="off" value={l.description} onChange={(e) => pickProduct(l, e.target.value)} /></label>
              <label><span>Qty</span><input required type="number" min="0.01" step="0.01" value={l.qty} onChange={(e) => setLine(l.key, { qty: e.target.value })} /></label>
              <label><span>Unit price (KSh)</span><input required type="number" min="0" step="0.01" value={l.price} onChange={(e) => setLine(l.key, { price: e.target.value })} /></label>
              <output>{money(items[i].qty * items[i].price)}</output>
              <button type="button" className="icon red" disabled={f.items.length === 1} onClick={() => set({ items: f.items.filter((x) => x.key !== l.key) })} aria-label={`Remove item ${i + 1}`}><X /></button>
            </div>))}
        </div>
        <div className="under">
          <button type="button" className="btn" onClick={() => set({ items: [...f.items, line()] })}><Plus />Add item</button>
          <dl className="sums">
            <div><dt>Subtotal</dt><dd>{money(sum.subtotal)}</dd></div>
            <div><dt><label>VAT % <input type="number" min="0" max="100" step="0.01" value={f.vat_rate} onChange={(e) => set({ vat_rate: e.target.value })} /></label></dt><dd>{money(sum.vat)}</dd></div>
            {paid > 0 && kind === 'invoice' && <div><dt>Paid</dt><dd>{money(paid)}</dd></div>}
            <div className="grand"><dt>{kind === 'invoice' ? 'Amount due' : 'Grand total'}</dt><dd>{ksh(sum.total - (kind === 'invoice' ? paid : 0))}</dd></div>
          </dl>
        </div></section>

      <section className="card"><h2>Wording</h2>
        <div className="grid">
          <Field label="Opening line" wide><textarea rows={2} value={f.intro} onChange={(e) => set({ intro: e.target.value })} /></Field>
          <Field label="Line under the table" wide><textarea rows={2} value={f.closing} onChange={(e) => set({ closing: e.target.value })} /></Field>
          <Field label="Terms" hint="One per line, like Transport: Inclusive. Leave empty to hide."><textarea rows={8} value={f.terms} onChange={(e) => set({ terms: e.target.value })} /></Field>
          <Field label="Remarks" hint="One per line. Put ** around words to make them bold."><textarea rows={8} value={f.remarks} onChange={(e) => set({ remarks: e.target.value })} /></Field>
          <Field label="Prepared by"><input value={f.prepared_by} onChange={(e) => set({ prepared_by: e.target.value })} /></Field>
        </div></section>

      <details className="card"><summary>What appears on the PDF</summary>
        <LayoutPicker kind={kind} value={f.layout} onChange={(layout) => set({ layout })} /></details>

      <div className="savebar">
        <button type="button" className="btn" disabled={busy} onClick={preview}><Eye />Preview</button>
        <button type="button" className="btn" disabled={busy} onClick={() => then((d) => download(d, settings.company))}><Download />PDF</button>
        <button type="button" className="btn wa" disabled={busy} onClick={() => then((d) => setSending(d))}><WaIcon />Send via WhatsApp</button>
        <button className="btn primary" disabled={busy}><Save />{busy ? 'Working…' : 'Save'}</button>
      </div>
      {sending && <WhatsApp doc={sending} company={settings.company} onClose={() => setSending(null)}
        onSent={async () => {
          const { data } = await db.from('documents').select('*').eq('id', sending.id).maybeSingle();
          if (data) { setSaved(clean(data as Doc)); setF((x) => ({ ...x, status: data.status, sent_at: data.sent_at })); }
        }} />}
      {deleting && saved && <Confirm title={`Delete ${saved.number}?`} text="This cannot be undone." action="Delete" onClose={() => setDeleting(false)}
        onYes={async () => { await removeDocs([saved.id]); dirty.current = false; toast(`${saved.number} deleted`); open(`${kind}s`); }} />}
    </form>
  );
}
