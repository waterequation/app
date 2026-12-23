import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { ksh } from './lib/format';
import { useStore } from './lib/store';
import type { Kind, Product } from './lib/types';
import { Modal } from './ui';

export type Chosen = { product: Product; qty: number };

// Products ticked on the Products page, on their way to a new document.
let waiting: Chosen[] = [];
export function startWith(products: Product[], kind: Kind) { waiting = products.map((product) => ({ product, qty: 1 })); location.hash = `/${kind}s/new`; }
export function takeChosen() { const c = waiting; if (c.length) setTimeout(() => { waiting = []; }, 0); return c; }

/** Search the saved products, tick as many as needed, set how many of each, and add them together. */
export function ProductSearch({ onAdd, onClose }: { onAdd: (c: Chosen[]) => void; onClose: () => void }) {
  const { products } = useStore();
  const [q, setQ] = useState('');
  const [group, setGroup] = useState('');
  const [brand, setBrand] = useState('');
  const [limit, setLimit] = useState(60);
  const [qty, setQty] = useState<Record<string, string>>({});
  const all = useMemo(() => [...products].sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true })), [products]);
  const names = (k: 'category' | 'brand') => [...new Set(products.map((p) => p[k]).filter(Boolean))].sort();
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const found = all.filter((p) => { const s = `${p.name} ${p.brand} ${p.category} ${p.notes}`.toLowerCase(); return (!group || p.category === group) && (!brand || p.brand === brand) && words.every((w) => s.includes(w)); });
  const chosen = all.filter((p) => p.id in qty);
  const ok = chosen.length > 0 && chosen.every((p) => Number(qty[p.id]) > 0);
  const tick = (id: string) => setQty((x) => { const n = { ...x }; if (id in n) delete n[id]; else n[id] = '1'; return n; });
  return (
    <Modal title="Search products" onClose={onClose} wide>
      <div className="tools"><div className="search"><Search /><input type="search" autoFocus placeholder="Name, size, brand or type" aria-label="Search products" value={q} onChange={(e) => { setQ(e.target.value); setLimit(60); }} /></div>
        <select aria-label="Category" value={group} onChange={(e) => setGroup(e.target.value)}><option value="">All categories</option>{names('category').map((n) => <option key={n}>{n}</option>)}</select>
        <select aria-label="Brand" value={brand} onChange={(e) => setBrand(e.target.value)}><option value="">All brands</option>{names('brand').map((n) => <option key={n}>{n}</option>)}</select></div>
      <ul className="found">
        {found.slice(0, limit).map((p) => (
          <li key={p.id} className={p.id in qty ? 'on' : ''}>
            <label><input type="checkbox" checked={p.id in qty} onChange={() => tick(p.id)} /><span>{p.name}<small>{+p.price > 0 ? `${ksh(p.price)} ${p.vat_included ? 'with VAT' : '+ VAT'}` : 'No price yet'}{p.stock != null && `, ${Number(p.stock)} in stock`}{p.notes && +p.price > 0 && `. ${p.notes}`}</small></span></label>
            {p.id in qty && <input type="number" min="0.01" step="0.01" aria-label={`Quantity of ${p.name}`} value={qty[p.id]} onChange={(e) => setQty({ ...qty, [p.id]: e.target.value })} />}
          </li>))}
        {found.length > limit && <li><button type="button" className="link" onClick={() => setLimit(limit + 100)}>Show more ({found.length - limit})</button></li>}
        {!found.length && <li className="none">{products.length ? 'Nothing matches. Try fewer words.' : 'No products saved yet.'}</li>}
      </ul>
      <footer><button type="button" className="btn" onClick={onClose}>Cancel</button>
        <button type="button" className="btn primary" disabled={!ok} onClick={() => { onAdd(chosen.map((product) => ({ product, qty: Number(qty[product.id]) }))); onClose(); }}>{chosen.length ? `Add ${chosen.length} ${chosen.length === 1 ? 'product' : 'products'}` : 'Add products'}</button></footer>
    </Modal>
  );
}
