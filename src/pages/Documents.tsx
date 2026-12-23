import { useEffect, useState } from 'react';
import { Download, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { db, run } from '../lib/supabase';
import { clean, download, removeDocs } from '../lib/docs';
import { day, ksh } from '../lib/format';
import type { Doc, Kind, Settings } from '../lib/types';
import { Badge, Confirm, Failed, Loading, useBusy, useLoad, useSelection, useToast } from '../ui';
import { WaIcon, WhatsApp } from '../WhatsApp';

const PAGE = 25;
export const STATUSES = { quotation: ['draft', 'sent', 'accepted', 'declined'], invoice: ['unpaid', 'part paid', 'paid'] };

export function Documents({ kind, settings }: { kind: Kind; settings: Settings }) {
  const toast = useToast();
  const { busy, go } = useBusy();
  const [typed, setTyped] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(0);
  const [sending, setSending] = useState<Doc | null>(null);
  const [deleting, setDeleting] = useState<Doc[] | null>(null);
  useEffect(() => { const id = setTimeout(() => { setQ(typed.trim()); setPage(0); }, 300); return () => clearTimeout(id); }, [typed]);

  const { data, error, reload } = useLoad(async () => {
    let query = db.from('documents').select('*', { count: 'exact' }).eq('kind', kind)
      .order('doc_date', { ascending: false }).order('created_at', { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1);
    if (status) query = query.eq('status', status);
    const word = q.replace(/[%_,()"\\*]/g, ' ').trim();
    if (word) query = query.or(`number.ilike."%${word}%",customer_name.ilike."%${word}%",customer_phone.ilike."%${word}%"`);
    const { data, error, count } = await query;
    if (error) throw new Error(error.message);
    return { rows: (data as Doc[]).map(clean), count: count ?? 0 };
  }, [kind, q, status, page]);
  const rows = data?.rows ?? [];
  const sel = useSelection(rows.map((r) => r.id));
  const chosen = rows.filter((r) => sel.has(r.id));
  const label = kind === 'invoice' ? 'Invoices' : 'Quotations';
  useEffect(() => { if (data && !rows.length && page > 0) setPage(page - 1); }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  const setAll = (value: string) => go(async () => {
    if (kind === 'invoice') {
      // Paid means the full amount came in, which differs per invoice.
      for (const d of chosen) await run(db.from('documents').update({ amount_paid: value === 'paid' ? d.total : 0 }).eq('id', d.id).select('id'));
    } else await run(db.from('documents').update({ status: value }).in('id', sel.chosen).select('id'));
    toast(`${chosen.length} marked as ${value}`); sel.clear(); reload();
  });
  const pages = Math.ceil((data?.count ?? 0) / PAGE);

  return (
    <>
      <div className="head"><div><h1>{label}</h1><p>{data ? `${data.count} ${data.count === 1 ? kind : label.toLowerCase()}` : ' '}</p></div>
        <div className="actions"><a className="btn primary" href={`#/${kind}s/new`}><Plus />New {kind}</a></div></div>
      <div className="tools">
        <div className="search"><Search /><input type="search" placeholder="Search number, customer or phone" aria-label="Search" value={typed} onChange={(e) => setTyped(e.target.value)} /></div>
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
      {error ? <Failed error={error} retry={reload} /> : !data ? <Loading /> : !rows.length ? (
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
      {pages > 1 && <div className="pager"><button className="btn" disabled={!page} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page + 1} of {pages}</span>
        <button className="btn" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Next</button></div>}
      {sending && <WhatsApp doc={sending} company={settings.company} onClose={() => setSending(null)} onSent={reload} />}
      {deleting && <Confirm title={deleting.length === 1 ? `Delete ${deleting[0].number}?` : `Delete ${deleting.length} ${label.toLowerCase()}?`}
        text="This cannot be undone. PDF links already sent for them will stop working." action="Delete" onClose={() => setDeleting(null)}
        onYes={async () => { await removeDocs(deleting.map((d) => d.id)); toast(`${deleting.length} deleted`); sel.clear(); reload(); }} />}
    </>
  );
}
