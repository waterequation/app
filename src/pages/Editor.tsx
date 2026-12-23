import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Copy, Download, Eye, Plus, RefreshCw, Save, Search, Trash2, X } from 'lucide-react';
import { clean, download, pdfFile, previewTab } from '../lib/docs';
import { ksh, money, today, totals, withVat } from '../lib/format';
import { ProductSearch, takeChosen, type Chosen } from '../ProductSearch';
import { getState, nextNumber, put, reserveNumber, remove, settle, useStore } from '../lib/store';
import { cap, KINDS, NEXT } from '../lib/kinds';
import type { Doc, Kind, Product, Settings } from '../lib/types';
import { go as open } from '../App';
import { Picker } from '../Picker';
import { Confirm, Field, useBusy, useToast } from '../ui';
import { LayoutPicker } from '../LayoutPicker';
import { WaIcon, WhatsApp } from '../WhatsApp';

type Line = { key: number; description: string; qty: string; price: string; product?: string };
type Form = Omit<Doc, 'items' | 'subtotal' | 'vat' | 'total' | 'amount_paid' | 'vat_rate' | 'valid_days' | 'created_at' | 'updated_at' | 'id'>
  & { items: Line[]; vat_rate: string; amount_paid: string; valid_days: string };
let keys = 0;
const line = (description = '', qty = '1', price = ''): Line => ({ key: ++keys, description, qty, price });

function blank(kind: Kind, s: Settings): Form {
  const d = s.defaults;
  return {
    kind, number: '', doc_date: today(), valid_days: KINDS[kind].valid ? String(d.valid_days ?? 7) : '', due_date: null,
    status: kind === 'invoice' ? 'unpaid' : 'draft', customer_id: null, customer_name: '', customer_phone: '', customer_email: '', customer_address: '',
    items: [line()], vat_rate: String(d.vat_rate ?? 16), amount_paid: '0', ...{ intro: '', closing: '', terms: '', remarks: '', layout: {} }, ...d[kind],
    vat_inclusive: false, customer_ref: '', prepared_by: d.prepared_by ?? '', quotation_id: null, quotation_number: '', sent_at: null,
  };
}
const fromDoc = (d: Doc): Form => ({
  kind: d.kind, number: d.number, doc_date: d.doc_date, valid_days: d.valid_days ? String(d.valid_days) : '', due_date: d.due_date, status: d.status,
  customer_id: d.customer_id, customer_name: d.customer_name, customer_phone: d.customer_phone, customer_email: d.customer_email, customer_address: d.customer_address,
  items: d.items.map((i) => line(i.description, String(i.qty), String(i.price))), vat_rate: String(d.vat_rate), amount_paid: String(d.amount_paid),
  intro: d.intro, closing: d.closing, terms: d.terms, remarks: d.remarks, prepared_by: d.prepared_by,
  customer_ref: d.customer_ref, quotation_id: d.quotation_id, quotation_number: d.quotation_number, sent_at: d.sent_at, layout: d.layout, vat_inclusive: d.vat_inclusive,
});

const priceOf = (p: Product, inclusive: boolean, rate: number) => withVat(+p.price, p.vat_included, inclusive, rate);
/** Left empty when the product has no price yet, so the form asks for one. */
const fill = (p: Product, inclusive: boolean, rate: number) => (+p.price > 0 ? String(priceOf(p, inclusive, rate)) : '');
/** Rewrites prices that came from saved products. Typed prices stay as typed. */
const reprice = (f: Form, inclusive: boolean, products: Product[]): Form => {
  const rate = Number(f.vat_rate) || 0;
  return { ...f, vat_inclusive: inclusive, items: f.items.map((l) => {
    const p = products.find((x) => x.id === l.product);
    return p && +p.price > 0 && Number(l.price) === priceOf(p, f.vat_inclusive, rate) ? { ...l, price: fill(p, inclusive, rate) } : l;
  }) };
};
/**
 * Whether item prices contain VAT once these products are in. Products priced with VAT win, because taking VAT out
 * of a price can leave the total a cent short. A choice the person made, or a price they typed, is never overruled.
 */
function modeWith(f: Form, coming: Product[], fixed: boolean) {
  const typed = f.items.some((l) => !l.product && Number(l.price) > 0), priced = f.items.some((l) => Number(l.price) > 0);
  if (fixed || typed) return f.vat_inclusive;
  return coming.some((p) => p.vat_included) || (priced && f.vat_inclusive);
}
function addProducts(f: Form, chosen: Chosen[], products: Product[], fixed: boolean): Form {
  const base = reprice({ ...f, items: f.items.filter((l) => l.description.trim() || Number(l.price) > 0) }, modeWith(f, chosen.map((c) => c.product), fixed), products);
  const added = chosen.map(({ product: p, qty }): Line => ({ ...line(p.name, String(qty), fill(p, base.vat_inclusive, Number(f.vat_rate) || 0)), product: p.id }));
  return { ...base, items: [...base.items, ...added] };
}

export function Editor({ kind, id, from, settings }: { kind: Kind; id: string; from?: string; settings: Settings }) {
  const isNew = id === 'new';
  // Read once, so a sync in the background never changes what someone is typing.
  const [data] = useState(() => {
    const source = isNew ? from : id;
    const found = getState().documents.find((d) => d.id === source);
    if (source && !found) return null;
    const start = blank(kind, settings);
    if (!found) { const chosen = takeChosen(); return { doc: null, form: chosen.length ? addProducts(start, chosen, getState().products, false) : start }; }
    const d = clean(found);
    if (!isNew) return { doc: d, form: fromDoc(d) };
    let form: Form = { ...fromDoc(d), number: '', kind, doc_date: today(), status: start.status, amount_paid: '0', sent_at: null, due_date: null, quotation_id: null, quotation_number: '' };
    if (d.kind !== kind) {
      const { intro, closing, remarks, valid_days, layout } = start;
      // A proforma or an order keeps the terms that were agreed.
      const terms = kind === 'proforma' || kind === 'sales_order' ? d.terms : start.terms;
      form = { ...form, intro, closing, terms, remarks, valid_days, layout, quotation_id: d.id, quotation_number: d.number,
        // A delivery note may have no prices, so ask for them.
        items: kind === 'delivery_note' ? form.items : form.items.map((l) => (Number(l.price) > 0 ? l : { ...l, price: '' })) };
    }
    return { doc: null, form };
  });
  if (!data) return <div className="empty"><h1>Not found</h1><p>This document may have been deleted.</p><a className="btn" href={`#/${kind}s`}>Back to {kind}s</a></div>;
  return <Body {...{ kind, settings }} {...data} startDirty={isNew && (!!from || !!data.form.items[0].description)} />;
}

function Body({ kind, settings, doc, form, startDirty }: { kind: Kind; settings: Settings; doc: Doc | null; form: Form; startDirty: boolean }) {
  const { customers, products } = useStore();
  const toast = useToast();
  const { busy, go } = useBusy();
  const [f, setF] = useState(form);
  const [saved, setSaved] = useState(doc);
  const [sending, setSending] = useState<Doc | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [searching, setSearching] = useState(false);
  const auto = useRef('');
  const chose = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const dirty = useRef(startDirty);
  const set = (p: Partial<Form>) => { dirty.current = true; setF((x) => ({ ...x, ...p })); };
  const setLine = (key: number, p: Partial<Line>) => set({ items: f.items.map((l) => (l.key === key ? { ...l, ...p } : l)) });

  // A new document gets its number straight away, and a fresh one when its date changes.
  useEffect(() => {
    if (saved || (f.number && f.number !== auto.current)) return;
    let live = true;
    reserveNumber(kind, f.doc_date || today()).then((n) => { if (live) setF((x) => (x.number && x.number !== auto.current ? x : (auto.current = n, { ...x, number: n }))); }).catch(() => {});
    return () => { live = false; };
  }, [f.doc_date, saved]); // eslint-disable-line react-hooks/exhaustive-deps
  const renumber = () => go(async () => { const n = await nextNumber(kind, f.doc_date || today()); auto.current = n; set({ number: n }); });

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
  const rate = Number(f.vat_rate) || 0;
  const sum = totals(items, rate, f.vat_inclusive);
  const paid = Number(f.amount_paid) || 0;
  const { one, many, short, valid, due, statuses } = KINDS[kind], priced = kind !== 'delivery_note';

  const people = useMemo(() => [...customers].sort((a, b) => a.name.localeCompare(b.name)).map((c) => ({ id: c.id, name: c.name, note: c.phone, find: `${c.name} ${c.phone}`.toLowerCase() })), [customers]);
  const goods = useMemo(() => [...products].sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true })).map((p) => ({
    id: p.id, name: p.name, note: `${+p.price > 0 ? ksh(p.price) + (p.vat_included ? ' with VAT' : ' + VAT') : 'No price yet'}${p.stock != null ? `, ${Number(p.stock)} in stock` : ''}`, find: `${p.name} ${p.brand} ${p.category}`.toLowerCase(),
  })), [products]);
  const typeCustomer = (name: string) => {
    const c = customers.find((x) => x.name.toLowerCase() === name.trim().toLowerCase());
    if (c) pickCustomer(c.id); else set({ customer_name: name, customer_id: null });
  };
  const pickCustomer = (cid: string) => {
    const c = customers.find((x) => x.id === cid)!;
    set({ customer_name: c.name, customer_id: c.id, customer_phone: c.phone, customer_email: c.email, customer_address: c.address });
  };
  const pickProduct = (l: Line, pid: string) => {
    const p = products.find((x) => x.id === pid)!;
    const others = { ...f, items: f.items.map((x) => (x.key === l.key ? { ...x, price: '', product: undefined } : x)) };
    const next = reprice(others, modeWith(others, [p], chose.current), products);
    set({ ...next, items: next.items.map((x) => (x.key === l.key ? { ...x, description: p.name, price: fill(p, next.vat_inclusive, rate), product: p.id } : x)) });
  };
  /** Adds a line that is not a product, such as labour, and puts the cursor on its price. An empty line is used up first. */
  const addNamed = (name: string) => {
    const next = line(name);
    set({ items: [...f.items.filter((l) => l.description.trim() || Number(l.price) > 0), next] });
    setTimeout(() => formRef.current?.querySelector<HTMLInputElement>('.lrow:last-child input[type=number][min="0"]')?.focus());
  };
  const setInclusive = (inclusive: boolean) => { chose.current = true; set(reprice(f, inclusive, products)); };

  /** Saves on this device, then online when it can. Returns the saved document. */
  const save = async (): Promise<Doc | null> => {
    if (!formRef.current!.reportValidity()) return null;
    if (saved && !dirty.current) return saved;
    if (kind === 'invoice' && paid > sum.total) throw new Error('The amount paid is more than the total.');
    const used = (n: string) => getState().documents.some((d) => d.number === n && d.id !== saved?.id);
    let number = f.number.trim();
    if (!number || (number === auto.current && used(number))) number = await nextNumber(kind, f.doc_date);
    if (used(number)) throw new Error(`The number ${number} is already used. Choose another.`);
    let customer_id = f.customer_id;
    if (!customer_id) {
      customer_id = crypto.randomUUID();
      await put('customers', [{ id: customer_id, name: f.customer_name.trim(), phone: f.customer_phone.trim(), email: f.customer_email.trim(), address: f.customer_address.trim() }]);
    }
    const d = settle({
      ...f, id: saved?.id ?? crypto.randomUUID(), created_at: saved?.created_at ?? new Date().toISOString(), subtotal: 0, vat: 0, total: 0,
      customer_id, customer_name: f.customer_name.trim(), items, vat_rate: rate, amount_paid: kind === 'invoice' ? paid : 0,
      valid_days: valid && f.valid_days ? Number(f.valid_days) : null, due_date: f.due_date || null, number,
    });
    await put('documents', [d]);
    dirty.current = false;
    setSaved(d); setF((x) => ({ ...fromDoc(d), items: x.items }));
    // Same page, new address, without loading it all again.
    if (!saved) history.replaceState(null, '', `#/${kind}s/${d.id}`);
    return d;
  };
  const then = (fn?: (d: Doc) => void | Promise<void>) => go(async () => { const d = await save(); if (!d) return; if (fn) await fn(d); else toast(getState().online ? `${d.number} saved` : `${d.number} saved on this device. It goes online when you have internet.`); });
  /** Shows the PDF as it stands, without saving. */
  const preview = () => {
    if (!formRef.current!.reportValidity()) return;
    const d = { ...f, ...sum, id: '', created_at: '', items, vat_rate: rate, amount_paid: paid, valid_days: Number(f.valid_days) || null } as Doc;
    go(() => previewTab(() => pdfFile(d, settings.company)));
  };

  return (
    <form ref={formRef} onSubmit={(e) => { e.preventDefault(); then(); }}>
      <div className="head">
        <div><a className="back" href={`#/${kind}s`}><ArrowLeft />{cap(many)}</a><h1>{saved ? saved.number : `New ${one}`}</h1></div>
        <div className="actions">
          {saved && <select className="pick" aria-label="Make another document from this one" value="" disabled={busy} onChange={(e) => { const next = e.target.value; if (next) then((d) => open(`${next}s/new/${d.id}`)); }}>
            <option value="">Make from this…</option>{NEXT[kind].map((k) => <option key={k} value={k}>{cap(KINDS[k].one)}</option>)}</select>}
          {saved && <button type="button" className="btn" disabled={busy} onClick={() => then((d) => open(`${kind}s/new/${d.id}`))}><Copy />Duplicate</button>}
          {saved && <button type="button" className="btn red" onClick={() => setDeleting(true)}><Trash2 />Delete</button>}
        </div>
      </div>
      {f.quotation_number && <p className="note">Made from {f.quotation_number}.</p>}

      <section className="card"><h2>Customer</h2>
        <div className="grid">
          <Field label="Name" hint={f.customer_id || !f.customer_name ? undefined : 'New customer. Saved to your customers too.'}>
            <Picker required value={f.customer_name} options={people} onText={typeCustomer} onPick={pickCustomer} /></Field>
          <Field label="Phone or WhatsApp"><input type="tel" placeholder="0712 345 678" value={f.customer_phone} onChange={(e) => set({ customer_phone: e.target.value })} /></Field>
          <Field label="Email"><input type="email" value={f.customer_email} onChange={(e) => set({ customer_email: e.target.value })} /></Field>
          <Field label="Address"><input value={f.customer_address} onChange={(e) => set({ customer_address: e.target.value })} /></Field>
        </div></section>

      <section className="card"><h2>Details</h2>
        <div className="grid">
          <Field label={`${short} number`} hint={saved ? undefined : 'Made for you. You can change it.'}><span className="withbtn"><input required={!!saved} placeholder="Making a number…" value={f.number} onChange={(e) => set({ number: e.target.value })} />
            {!saved && <button type="button" className="icon" disabled={busy} onClick={renumber} aria-label="Make another number" title="Make another number"><RefreshCw /></button>}</span></Field>
          <Field label="Date"><input type="date" required value={f.doc_date} onChange={(e) => set({ doc_date: e.target.value })} /></Field>
          {valid && <Field label="Valid for (days)"><input type="number" min="1" max="365" value={f.valid_days} onChange={(e) => set({ valid_days: e.target.value })} /></Field>}
          {due && <Field label={`${due} (optional)`}><input type="date" min={f.doc_date} value={f.due_date ?? ''} onChange={(e) => set({ due_date: e.target.value || null })} /></Field>}
          {kind === 'invoice' ? <Field label="Amount paid so far (KSh)"><input type="number" min="0" step="0.01" value={f.amount_paid} onChange={(e) => set({ amount_paid: e.target.value })} /></Field>
            : <Field label="Status"><select value={f.status} onChange={(e) => set({ status: e.target.value })}>{statuses.map((s) => <option key={s} value={s}>{cap(s)}</option>)}</select></Field>}
          {kind !== 'quotation' && <Field label="Customer’s order number or LPO (optional)"><input value={f.customer_ref} onChange={(e) => set({ customer_ref: e.target.value })} /></Field>}
        </div></section>

      <section className="card"><h2>Items</h2>
        {!priced && <p className="muted">Prices are optional and stay off a delivery note, unless you tick them under “What appears on the PDF”.</p>}
        {priced && <label className="vatmode">Item prices are <select value={f.vat_inclusive ? 'in' : 'ex'} onChange={(e) => setInclusive(e.target.value === 'in')}>
          <option value="ex">before VAT (VAT is added)</option><option value="in">with VAT already included</option></select></label>}
        <div className="lines">
          <div className="lhead" aria-hidden="true"><span>Description</span><span>Qty</span><span>Unit price (KSh)</span><span>Amount</span><span /></div>
          {f.items.map((l, i) => (
            <div className="lrow" key={l.key}>
              <label><span>Description</span><Picker required value={l.description} options={goods} onText={(description) => setLine(l.key, { description, product: undefined })} onPick={(pid) => pickProduct(l, pid)} /></label>
              <label><span>Qty</span><input required type="number" min="0.01" step="0.01" value={l.qty} onChange={(e) => setLine(l.key, { qty: e.target.value })} /></label>
              <label><span>Unit price (KSh)</span><input required={priced} type="number" min="0" step="0.01" value={l.price} onChange={(e) => setLine(l.key, { price: e.target.value, product: undefined })} /></label>
              <output>{money(items[i].qty * items[i].price)}</output>
              <button type="button" className="icon red" disabled={f.items.length === 1} onClick={() => set({ items: f.items.filter((x) => x.key !== l.key) })} aria-label={`Remove item ${i + 1}`}><X /></button>
            </div>))}
        </div>
        <div className="under">
          <div className="actions"><button type="button" className="btn primary" onClick={() => setSearching(true)}><Search />Search products</button>
            <button type="button" className="btn" onClick={() => set({ items: [...f.items, line()] })}><Plus />Add item</button>
            <button type="button" className="btn" onClick={() => addNamed('Labour')}><Plus />Labour</button>
            <button type="button" className="btn" onClick={() => addNamed('Assorted items')}><Plus />Assorted items</button></div>
          {(priced || sum.total > 0) && <dl className="sums">
            <div><dt>{f.vat_inclusive ? 'Before VAT' : 'Subtotal'}</dt><dd>{money(sum.subtotal)}</dd></div>
            <div><dt><label>VAT % <input type="number" min="0" max="100" step="0.01" value={f.vat_rate} onChange={(e) => set({ vat_rate: e.target.value })} /></label></dt><dd>{money(sum.vat)}</dd></div>
            {paid > 0 && kind === 'invoice' && <div><dt>Paid</dt><dd>{money(paid)}</dd></div>}
            <div className="grand"><dt>{kind === 'invoice' ? 'Amount due' : 'Grand total'}</dt><dd>{ksh(sum.total - (kind === 'invoice' ? paid : 0))}</dd></div>
          </dl>}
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
      {searching && <ProductSearch onClose={() => setSearching(false)} onAdd={(chosen) => { set(addProducts(f, chosen, products, chose.current)); toast(`${chosen.length} ${chosen.length === 1 ? 'product' : 'products'} added`); }} />}
      {sending && <WhatsApp doc={sending} company={settings.company} onClose={() => setSending(null)}
        onSent={(d) => { setSaved(d); setF((x) => ({ ...x, status: d.status, sent_at: d.sent_at })); }} />}
      {deleting && saved && <Confirm title={`Delete ${saved.number}?`} text="This cannot be undone." action="Delete" onClose={() => setDeleting(false)}
        onYes={async () => { await remove('documents', [saved.id]); dirty.current = false; toast(`${saved.number} deleted`); open(`${kind}s`); }} />}
    </form>
  );
}
