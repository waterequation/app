import { useState } from 'react';
import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { db, run } from '../lib/supabase';
import { ksh } from '../lib/format';
import type { Customer, Product } from '../lib/types';
import { Confirm, Failed, Field, Loading, Modal, useBusy, useLoad, useSelection, useToast } from '../ui';

type Col = { key: string; label: string; type?: string; required?: boolean; money?: boolean };
type Row = { id: string; name: string } & Record<string, unknown>;

/** One list with add, edit, search, bulk select and bulk delete. */
function Records({ table, one, many, about, cols, warn }: { table: 'customers' | 'products'; one: string; many: string; about: string; cols: Col[]; warn: string }) {
  const toast = useToast();
  const { data, error, reload } = useLoad(async () => {
    const all: Row[] = [];
    for (let from = 0; ; from += 1000) {
      const rows = await run(db.from(table).select('*').order('name').order('id').range(from, from + 999)) as Row[];
      all.push(...rows);
      if (rows.length < 1000) return all;
    }
  }, [table]);
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<Partial<Row> | null>(null);
  const [deleting, setDeleting] = useState<Row[] | null>(null);
  const [shown, setShown] = useState(50);
  const found = (data ?? []).filter((r) => cols.some((c) => String(r[c.key] ?? '').toLowerCase().includes(q.trim().toLowerCase())));
  const rows = found.slice(0, shown);
  const sel = useSelection(rows.map((r) => r.id));
  if (error) return <Failed error={error} retry={reload} />;
  if (!data) return <Loading />;
  return (
    <>
      <div className="head"><div><h1>{many}</h1><p>{about}</p></div>
        <div className="actions"><button className="btn primary" onClick={() => setEditing({})}><Plus />Add {one}</button></div></div>
      <div className="tools"><div className="search"><Search /><input type="search" placeholder={`Search ${many.toLowerCase()}`} aria-label="Search" value={q} onChange={(e) => setQ(e.target.value)} /></div></div>
      {sel.chosen.length > 0 && <div className="bulk" role="region" aria-label="Selected"><strong>{sel.chosen.length} selected</strong>
        <button className="btn danger" onClick={() => setDeleting(rows.filter((r) => sel.has(r.id)))}><Trash2 />Delete selected</button><button className="link" onClick={sel.clear}>Clear</button></div>}
      {!rows.length ? <div className="empty card"><h2>{q ? 'Nothing matches' : `No ${many.toLowerCase()} yet`}</h2><p>{q ? 'Try another search.' : `Add your first ${one}.`}</p></div> : (
        <div className="card table"><table className={table}>
          <thead><tr><th className="tick"><input type="checkbox" aria-label="Select all shown" checked={sel.all} onChange={sel.toggleAll} /></th>
            {cols.map((c) => <th key={c.key} className={c.money ? 'num' : ''}>{c.label}</th>)}<th><span className="sr">Actions</span></th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id} className={sel.has(r.id) ? 'on' : ''}>
              <td className="tick"><input type="checkbox" aria-label={`Select ${r.name}`} checked={sel.has(r.id)} onChange={() => sel.toggle(r.id)} /></td>
              {cols.map((c, i) => <td key={c.key} className={c.money ? 'num' : i ? 'extra' : 'main'}>{c.money ? ksh(Number(r[c.key])) : i ? String(r[c.key] ?? '') : <button className="link" onClick={() => setEditing(r)}>{r.name}</button>}</td>)}
              <td className="acts"><button className="icon" onClick={() => setEditing(r)} aria-label={`Edit ${r.name}`} title="Edit"><Pencil /></button>
                <button className="icon red" onClick={() => setDeleting([r])} aria-label={`Delete ${r.name}`} title="Delete"><Trash2 /></button></td>
            </tr>))}</tbody></table></div>
      )}
      {found.length > shown && <div className="pager"><button className="btn" onClick={() => setShown(shown + 50)}>Show more ({found.length - shown})</button></div>}
      {editing && <Edit {...{ table, one, cols }} row={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); toast('Saved'); }} />}
      {deleting && <Confirm title={deleting.length === 1 ? `Delete ${deleting[0].name}?` : `Delete ${deleting.length} ${many.toLowerCase()}?`} text={warn} action="Delete" onClose={() => setDeleting(null)}
        onYes={async () => { await run(db.from(table).delete().in('id', deleting.map((r) => r.id)).select('id')); toast(`${deleting.length} deleted`); sel.clear(); reload(); }} />}
    </>
  );
}

function Edit({ table, one, cols, row, onClose, onSaved }: { table: 'customers' | 'products'; one: string; cols: Col[]; row: Partial<Row>; onClose: () => void; onSaved: () => void }) {
  const [v, setV] = useState<Record<string, string>>(Object.fromEntries(cols.map((c) => [c.key, String(row[c.key] ?? '')])));
  const { busy, go } = useBusy();
  return (
    <Modal title={row.id ? `Edit ${one}` : `Add ${one}`} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); go(async () => {
        const values = Object.fromEntries(cols.map((c) => [c.key, c.money ? Number(v[c.key]) || 0 : v[c.key].trim()])) as never;
        await run(row.id ? db.from(table).update(values).eq('id', row.id).select('id').single() : db.from(table).insert(values).select('id').single());
        onSaved();
      }); }}>
        {cols.map((c) => <Field key={c.key} label={c.label}><input type={c.money ? 'number' : c.type ?? 'text'} min={c.money ? 0 : undefined} step={c.money ? '0.01' : undefined} required={c.required} value={v[c.key]} onChange={(e) => setV({ ...v, [c.key]: e.target.value })} /></Field>)}
        <footer><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></footer>
      </form>
    </Modal>
  );
}

export const Customers = () => <Records table="customers" one="customer" many="Customers" about="People and companies you quote and invoice"
  cols={[{ key: 'name', label: 'Name', required: true }, { key: 'phone', label: 'Phone or WhatsApp', type: 'tel' }, { key: 'email', label: 'Email', type: 'email' }, { key: 'address', label: 'Address' }] satisfies (Col & { key: keyof Customer })[]}
  warn="This cannot be undone. Quotations and invoices already made keep the customer’s details." />;

export const Products = () => <Records table="products" one="product" many="Products" about="Saved items that fill in their own price. Prices are before VAT."
  cols={[{ key: 'name', label: 'Name', required: true }, { key: 'price', label: 'Unit price (KSh)', money: true, required: true }] satisfies (Col & { key: keyof Product })[]}
  warn="This cannot be undone. Quotations and invoices already made are not changed." />;
