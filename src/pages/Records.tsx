import { useState, type FormEvent, type ReactNode } from 'react';
import { Pencil, Percent, Plus, Search, Trash2 } from 'lucide-react';
import { cents, ksh } from '../lib/format';
import { put, remove, useStore, type Table } from '../lib/store';
import { ALL, KINDS } from '../lib/kinds';
import type { Customer, Kind, Product } from '../lib/types';
import { startWith } from '../ProductSearch';
import { Confirm, Field, Modal, useBusy, useSelection, useToast } from '../ui';

type Row = { id: string; name: string };
type Col<T> = { label: string; num?: boolean; cell: (r: T) => ReactNode };

/** One list with add, edit, search, bulk select and bulk delete. */
function Records<T extends Row>({ table, one, many, about, rows, cols, find, warn, tools, bulk, form }: {
  table: Table; one: string; many: string; about: string; rows: T[]; cols: Col<T>[]; find: (r: T) => string; warn: string;
  tools?: ReactNode; bulk?: (chosen: T[], clear: () => void) => ReactNode; form: (row: T | null, close: () => void) => ReactNode;
}) {
  const toast = useToast();
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<{ row: T | null } | null>(null);
  const [deleting, setDeleting] = useState<T[] | null>(null);
  const [limit, setLimit] = useState(50);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const found = rows.filter((r) => { const s = find(r).toLowerCase(); return words.every((w) => s.includes(w)); });
  const shown = found.slice(0, limit);
  // Everything that matches can be ticked, also what is further down the list.
  const sel = useSelection(found.map((r) => r.id));
  const chosen = found.filter((r) => sel.has(r.id));
  return (
    <>
      <div className="head"><div><h1>{many}</h1><p>{about}</p></div>
        <div className="actions"><button className="btn primary" onClick={() => setEditing({ row: null })}><Plus />Add {one}</button></div></div>
      <div className="tools"><div className="search"><Search /><input type="search" placeholder={`Search ${many.toLowerCase()}`} aria-label="Search" value={q} onChange={(e) => { setQ(e.target.value); setLimit(50); }} /></div>{tools}</div>
      {chosen.length > 0 && <div className="bulk" role="region" aria-label="Selected"><strong>{chosen.length} selected</strong>{bulk?.(chosen, sel.clear)}
        <button className="btn danger" onClick={() => setDeleting(chosen)}><Trash2 />Delete selected</button><button className="link" onClick={sel.clear}>Clear</button></div>}
      {!shown.length ? <div className="empty card"><h2>{rows.length ? 'Nothing matches' : `No ${many.toLowerCase()} yet`}</h2><p>{rows.length ? 'Try another search.' : `Add your first ${one}.`}</p></div> : <>
        <label className="selectall"><input type="checkbox" checked={sel.all} onChange={sel.toggleAll} />Select all {found.length}</label>
        <div className="card table"><table className={table}>
          <thead><tr><th className="tick"><span className="sr">Select</span></th><th>Name</th>{cols.map((c) => <th key={c.label} className={c.num ? 'num' : ''}>{c.label}</th>)}<th><span className="sr">Actions</span></th></tr></thead>
          <tbody>{shown.map((r) => (
            <tr key={r.id} className={sel.has(r.id) ? 'on' : ''}>
              <td className="tick"><input type="checkbox" aria-label={`Select ${r.name}`} checked={sel.has(r.id)} onChange={() => sel.toggle(r.id)} /></td>
              <td className="main"><button className="link" onClick={() => setEditing({ row: r })}>{r.name}</button></td>
              {cols.map((c) => <td key={c.label} className={c.num ? 'num' : 'extra'}>{c.cell(r)}</td>)}
              <td className="acts"><button className="icon" onClick={() => setEditing({ row: r })} aria-label={`Edit ${r.name}`} title="Edit"><Pencil /></button>
                <button className="icon red" onClick={() => setDeleting([r])} aria-label={`Delete ${r.name}`} title="Delete"><Trash2 /></button></td>
            </tr>))}</tbody></table></div></>}
      {found.length > limit && <div className="pager"><button className="btn" onClick={() => setLimit(limit + 100)}>Show more ({found.length - limit})</button></div>}
      {editing && form(editing.row, () => setEditing(null))}
      {deleting && <Confirm title={deleting.length === 1 ? `Delete ${deleting[0].name}?` : `Delete ${deleting.length} ${many.toLowerCase()}?`} text={warn} action="Delete" onClose={() => setDeleting(null)}
        onYes={async () => { await remove(table, deleting.map((r) => r.id)); toast(`${deleting.length} deleted`); sel.clear(); }} />}
    </>
  );
}

function Edit({ title, onSave, onClose, children }: { title: string; onSave: () => Promise<void>; onClose: () => void; children: ReactNode }) {
  const { busy, go } = useBusy();
  const toast = useToast();
  const submit = (e: FormEvent) => { e.preventDefault(); void go(async () => { await onSave(); toast('Saved'); onClose(); }); };
  return <Modal title={title} onClose={onClose}><form onSubmit={submit}>{children}
    <footer><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy}>Save</button></footer></form></Modal>;
}

export function Customers() {
  const { customers } = useStore();
  const rows = [...customers].sort((a, b) => a.name.localeCompare(b.name));
  return <Records<Customer> table="customers" one="customer" many="Customers" about="People and companies you quote and invoice" rows={rows} find={(r) => `${r.name} ${r.phone} ${r.email} ${r.address}`}
    cols={[{ label: 'Phone or WhatsApp', cell: (r) => r.phone }, { label: 'Email', cell: (r) => r.email }, { label: 'Address', cell: (r) => r.address }]}
    warn="This cannot be undone. Documents already made keep the customer’s details." form={(row, close) => <EditCustomer row={row} onClose={close} />} />;
}

function EditCustomer({ row, onClose }: { row: Customer | null; onClose: () => void }) {
  const [v, setV] = useState<Customer>(row ?? { id: '', name: '', phone: '', email: '', address: '' });
  const box = (k: 'name' | 'phone' | 'email' | 'address', label: string, type = 'text') =>
    <Field label={label}><input type={type} required={k === 'name'} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></Field>;
  return <Edit title={row ? 'Edit customer' : 'Add customer'} onClose={onClose} onSave={() => put('customers', [{ ...v, id: v.id || crypto.randomUUID(), name: v.name.trim(), phone: v.phone.trim(), email: v.email.trim(), address: v.address.trim() }])}>
    {box('name', 'Name')}{box('phone', 'Phone or WhatsApp', 'tel')}{box('email', 'Email', 'email')}{box('address', 'Address')}</Edit>;
}

export function Products() {
  const { products } = useStore();
  const [group, setGroup] = useState('');
  const [brand, setBrand] = useState('');
  const [pricing, setPricing] = useState<{ rows: Product[]; clear: () => void } | null>(null);
  const names = (k: 'category' | 'brand') => [...new Set(products.map((p) => p[k]).filter(Boolean))].sort();
  const rows = products.filter((p) => (!group || p.category === group) && (!brand || p.brand === brand)).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
  return (
    <>
      <Records<Product> table="products" one="product" many="Products" about={`${products.length} saved items that fill in their own price`} rows={rows} find={(r) => `${r.name} ${r.brand} ${r.category} ${r.notes}`}
        tools={<><select aria-label="Category" value={group} onChange={(e) => setGroup(e.target.value)}><option value="">All categories</option>{names('category').map((n) => <option key={n}>{n}</option>)}</select>
          <select aria-label="Brand" value={brand} onChange={(e) => setBrand(e.target.value)}><option value="">All brands</option>{names('brand').map((n) => <option key={n}>{n}</option>)}</select></>}
        bulk={(chosen, clear) => <><select aria-label="Put the selected products in a new document" value="" onChange={(e) => e.target.value && startWith(chosen, e.target.value as Kind)}>
          <option value="">New document with these…</option>{ALL.map((k) => <option key={k} value={k}>New {KINDS[k].one}</option>)}</select><button className="btn" onClick={() => setPricing({ rows: chosen, clear })}><Percent />Change prices</button></>}
        cols={[{ label: 'Category', cell: (r) => <>{[r.category, r.brand].filter(Boolean).join(', ')}{r.notes && <small>{r.notes}</small>}</> }, { label: 'In stock', num: true, cell: (r) => (r.stock == null ? '' : <span data-label="In stock: ">{Number(r.stock)}</span>) },
          { label: 'Price', num: true, cell: (r) => (+r.price > 0 ? <>{ksh(r.price)}<small>{r.vat_included ? 'with VAT' : '+ VAT'}</small></> : 'No price yet') }]}
        warn="This cannot be undone. Documents already made are not changed." form={(row, close) => <EditProduct row={row} brands={names('brand')} groups={names('category')} onClose={close} />} />
      {pricing && <Pricing {...pricing} onClose={() => setPricing(null)} />}
    </>
  );
}

function EditProduct({ row, brands, groups, onClose }: { row: Product | null; brands: string[]; groups: string[]; onClose: () => void }) {
  const [v, setV] = useState({ name: row?.name ?? '', price: row ? String(Number(row.price)) : '', vat: row?.vat_included ?? false, category: row?.category ?? '', brand: row?.brand ?? '', stock: row?.stock == null ? '' : String(Number(row.stock)), notes: row?.notes ?? '' });
  const set = (p: Partial<typeof v>) => setV({ ...v, ...p });
  return <Edit title={row ? 'Edit product' : 'Add product'} onClose={onClose} onSave={() => put('products', [{ ...row, id: row?.id ?? crypto.randomUUID(), name: v.name.trim(), price: cents(Number(v.price) || 0), vat_included: v.vat,
    category: v.category.trim(), brand: v.brand.trim(), stock: v.stock === '' ? null : Number(v.stock), notes: v.notes.trim() }])}>
    <Field label="Name"><input required value={v.name} onChange={(e) => set({ name: e.target.value })} /></Field>
    <div className="pair"><Field label="Price (KSh)"><input type="number" min="0" step="0.01" required value={v.price} onChange={(e) => set({ price: e.target.value })} /></Field>
      <Field label="This price is"><select value={v.vat ? 'in' : 'ex'} onChange={(e) => set({ vat: e.target.value === 'in' })}><option value="ex">before VAT</option><option value="in">with VAT included</option></select></Field>
      <Field label="Category"><input list="groups" value={v.category} onChange={(e) => set({ category: e.target.value })} /></Field>
      <Field label="Brand"><input list="brands" value={v.brand} onChange={(e) => set({ brand: e.target.value })} /></Field></div>
    <datalist id="groups">{groups.map((g) => <option key={g} value={g} />)}</datalist><datalist id="brands">{brands.map((g) => <option key={g} value={g} />)}</datalist>
    <Field label="In stock (optional)"><input type="number" step="0.01" value={v.stock} onChange={(e) => set({ stock: e.target.value })} /></Field>
    <Field label="Notes" hint="Only you see these. They are not on the PDF."><input value={v.notes} onChange={(e) => set({ notes: e.target.value })} /></Field></Edit>;
}

function Pricing({ rows, clear, onClose }: { rows: Product[]; clear: () => void; onClose: () => void }) {
  const [by, setBy] = useState('0');
  const [round, setRound] = useState('1');
  const [vat, setVat] = useState('');
  const next = (p: Product) => { const x = Number(p.price) * (1 + (Number(by) || 0) / 100), r = Number(round); return Number(by) ? Math.max(0, r ? Math.round(x / r) * r : cents(x)) : Number(p.price); };
  return <Edit title={`Change ${rows.length} ${rows.length === 1 ? 'price' : 'prices'}`} onClose={onClose} onSave={async () => {
    await put('products', rows.map((p) => ({ ...p, price: next(p), ...(vat ? { vat_included: vat === 'in' } : {}) }))); clear();
  }}>
    <Field label="Raise or lower by (%)" hint="10 adds 10%. -5 takes off 5%. 0 leaves the price alone."><input type="number" min="-100" step="0.01" required value={by} onChange={(e) => setBy(e.target.value)} /></Field>
    <Field label="Round to"><select value={round} onChange={(e) => setRound(e.target.value)}><option value="0">Exact cents</option><option value="1">1 shilling</option><option value="10">10 shillings</option><option value="100">100 shillings</option></select></Field>
    <Field label="These prices are" hint="This only says what the price means. It does not change the amount."><select value={vat} onChange={(e) => setVat(e.target.value)}><option value="">as they are now</option><option value="ex">before VAT</option><option value="in">with VAT included</option></select></Field>
    <p className="note">Example: {rows[0].name}, {ksh(rows[0].price)} becomes {ksh(next(rows[0]))}.</p></Edit>;
}
