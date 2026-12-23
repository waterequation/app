import { useState } from 'react';
import { Download, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { clean, download } from '../lib/docs';
import { put, remove, settle, useStore } from '../lib/store';
import { day, ksh } from '../lib/format';
import type { Doc, Kind, Settings } from '../lib/types';
import { Badge, Confirm, useBusy, useSelection, useToast } from '../ui';
import { WaIcon, WhatsApp } from '../WhatsApp';

const PAGE = 25;
export const STATUSES = { quotation: ['draft', 'sent', 'accepted', 'declined'], invoice: ['unpaid', 'part paid', 'paid'] };

export function Documents({ kind, settings }: { kind: Kind; settings: Settings }) {
  const toast = useToast();
  const { busy, go } = useBusy();
  const { documents } = useStore();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(0);
  const [sending, setSending] = useState<Doc | null>(null);
  const [deleting, setDeleting] = useState<Doc[] | null>(null);
  const word = q.trim().toLowerCase();
  const found = documents.filter((d) => d.kind === kind && (!status || d.status === status) && (!word || `${d.number} ${d.customer_name} ${d.customer_phone}`.toLowerCase().includes(word)))
    .sort((a, b) => b.doc_date.localeCompare(a.doc_date) || b.created_at.localeCompare(a.created_at));
  const pages = Math.ceil(found.length / PAGE), shown = Math.min(page, Math.max(0, pages - 1));
  const rows = found.slice(shown * PAGE, shown * PAGE + PAGE).map(clean);
  const sel = useSelection(rows.map((r) => r.id));
  const chosen = rows.filter((r) => sel.has(r.id));
  const label = kind === 'invoice' ? 'Invoices' : 'Quotations';

  const setAll = (value: string) => go(async () => {
    await put('documents', chosen.map((d) => settle(kind === 'invoice' ? { ...d, amount_paid: value === 'paid' ? d.total : 0 } : { ...d, status: value })));
    toast(`${chosen.length} marked as ${value}`); sel.clear();
  });

  return (
    <>
      <div className="head"><div><h1>{label}</h1><p>{found.length} {found.length === 1 ? kind : label.toLowerCase()}</p></div>
        <div className="actions"><a className="btn primary" href={`#/${kind}s/new`}><Plus />New {kind}</a></div></div>
      <div className="tools">
        <div className="search"><Search /><input type="search" placeholder="Search number, customer or phone" aria-label="Search" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} /></div>
        <select aria-label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }}>
          <option value="">All statuses</option>{STATUSES[kind].map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
        </select>
      </div>
      {chosen.length > 0 && (
        <div className="bulk" role="region" aria-label="Selected"><strong>{chosen.length} selected</strong>
          <select aria-label="Change status of selected" disabled={busy} value="" onChange={(e) => e.target.value && setAll(e.target.value)}>
            <option value="">Change status…</option>{(kind === 'invoice' ? ['paid', 'unpaid'] : STATUSES.quotation).map((s) => <option key={s} value={s}>Mark as {s}</option>)}
          </select>
          <button className="btn danger" disabled={busy} onClick={() => setDeleting(chosen)}><Trash2 />Delete selected</button>
          <button className="link" onClick={sel.clear}>Clear</button></div>
      )}
      {!rows.length ? (
        <div className="empty card"><h2>{q || status ? 'Nothing matches' : `No ${label.toLowerCase()} yet`}</h2>
          <p>{q || status ? 'Try another search or status.' : `Create one and it is saved here, ready to send.`}</p></div>
      ) : (
        <div className="card table"><table>
          <thead><tr><th className="tick"><input type="checkbox" aria-label="Select all on this page" checked={sel.all} onChange={sel.toggleAll} /></th>
            <th>Number</th><th>Customer</th><th>Date</th><th className="num">Total</th><th>Status</th><th><span className="sr">Actions</span></th></tr></thead>
          <tbody>{rows.map((d) => (
            <tr key={d.id} className={sel.has(d.id) ? 'on' : ''}>
              <td className="tick"><input type="checkbox" aria-label={`Select ${d.number}`} checked={sel.has(d.id)} onChange={() => sel.toggle(d.id)} /></td>
              <td className="main"><a href={`#/${kind}s/${d.id}`}>{d.number}</a></td>
              <td className="who">{d.customer_name}<small>{d.customer_phone}</small></td>
              <td className="when">{day(d.doc_date)}</td>
              <td className="num">{ksh(d.total)}{d.status === 'part paid' && <small>{ksh(d.total - d.amount_paid)} due</small>}</td>
              <td className="state"><Badge status={d.status} />{kind === 'invoice' && d.sent_at && <small>Sent {day(d.sent_at)}</small>}</td>
              <td className="acts">
                <button className="icon wa" onClick={() => setSending(d)} aria-label={`Send ${d.number} via WhatsApp`} title="Send via WhatsApp"><WaIcon /></button>
                <button className="icon" disabled={busy} onClick={() => go(() => download(d, settings.company))} aria-label={`Download ${d.number}`} title="Download PDF"><Download /></button>
                <a className="icon" href={`#/${kind}s/${d.id}`} aria-label={`Edit ${d.number}`} title="Edit"><Pencil /></a>
                <button className="icon red" onClick={() => setDeleting([d])} aria-label={`Delete ${d.number}`} title="Delete"><Trash2 /></button>
              </td>
            </tr>))}</tbody></table></div>
      )}
      {pages > 1 && <div className="pager"><button className="btn" disabled={!shown} onClick={() => setPage(shown - 1)}>Previous</button><span>Page {shown + 1} of {pages}</span>
        <button className="btn" disabled={shown + 1 >= pages} onClick={() => setPage(shown + 1)}>Next</button></div>}
      {sending && <WhatsApp doc={sending} company={settings.company} onClose={() => setSending(null)} />}
      {deleting && <Confirm title={deleting.length === 1 ? `Delete ${deleting[0].number}?` : `Delete ${deleting.length} ${label.toLowerCase()}?`}
        text="This cannot be undone." action="Delete" onClose={() => setDeleting(null)}
        onYes={async () => { await remove('documents', deleting.map((d) => d.id)); toast(`${deleting.length} deleted`); sel.clear(); }} />}
    </>
  );
}
