import { AlertCircle, CalendarDays, FileText, Plus, ReceiptText, TrendingUp, Users, Wallet } from 'lucide-react';
import { clean } from '../lib/docs';
import { useStore } from '../lib/store';
import { day, ksh, today } from '../lib/format';
import { ALL, cap, KINDS } from '../lib/kinds';
import type { Doc } from '../lib/types';
import { UpdateNote } from '../GetApps';
import { Badge } from '../ui';

type Row = Doc;
const NewDocument = () => (
  <select className="pick" aria-label="More new documents" value="" onChange={(e) => { if (e.target.value) location.hash = `/${e.target.value}s/new`; }}>
    <option value="">Other documents…</option>{ALL.filter((k) => k !== 'quotation' && k !== 'invoice').map((k) => <option key={k} value={k}>New {KINDS[k].one}</option>)}</select>
);

export function Dashboard() {
  const { documents, customers } = useStore();
  const data = { docs: [...documents].map(clean).sort((a, b) => b.created_at.localeCompare(a.created_at)), customers: customers.length };

  const now = today(), month = now.slice(0, 7);
  const sum = (rows: Row[], f: (r: Row) => number) => rows.reduce((s, r) => s + f(r), 0);
  const invoices = data.docs.filter((d) => d.kind === 'invoice'), quotes = data.docs.filter((d) => d.kind === 'quotation');
  const owing = invoices.filter((d) => d.status !== 'paid');
  const inMonth = (d: Row) => d.doc_date.startsWith(month);
  const stats = [
    ['Invoiced today', ksh(sum(invoices.filter((d) => d.doc_date === now), (d) => +d.total)), ReceiptText, 'blue'],
    ['Invoiced this month', ksh(sum(invoices.filter(inMonth), (d) => +d.total)), TrendingUp, 'green'],
    ['Outstanding balances', ksh(sum(owing, (d) => d.total - d.amount_paid)), Wallet, 'purple'],
    ['Unpaid invoices', owing.length, AlertCircle, 'amber'],
    ['Quotations this month', quotes.filter(inMonth).length, FileText, 'blue'],
    ['Customers', data.customers, Users, 'green'],
  ] as const;
  const list = (rows: Row[], none: string, owed = false) => rows.length ? (
    <ul className="mini">{rows.slice(0, 6).map((d) => (
      <li key={d.id}><a href={`#/${d.kind}s/${d.id}`}>
        <span><strong>{d.customer_name}</strong><small>{cap(KINDS[d.kind]?.one ?? 'document')} {d.number}, {owed && d.due_date ? `due ${day(d.due_date)}` : day(d.doc_date)}</small></span>
        <span><b>{ksh(owed ? d.total - d.amount_paid : d.total)}</b><Badge status={d.status} /></span></a></li>))}</ul>
  ) : <p className="muted">{none}</p>;

  return (
    <>
      <div className="head">
        <div><h1>Dashboard</h1><p>Sales overview</p></div>
        <div className="actions"><span className="date"><CalendarDays />{new Date().toLocaleDateString('en-GB', { timeZone: 'Africa/Nairobi', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</span>
          <NewDocument /><a className="btn" href="#/quotations/new"><Plus />New quotation</a><a className="btn primary" href="#/invoices/new"><Plus />New invoice</a></div>
      </div>
      <UpdateNote />
      <div className="stats">{stats.map(([label, value, Icon, tone]) => (
        <div className="card stat" key={label}><i className={tone}><Icon /></i><div><span>{label}</span><strong>{value}</strong></div></div>))}</div>
      <div className="two">
        <section className="card"><h2>Recent documents</h2>{list(data.docs, 'Nothing here yet. Create your first quotation or invoice.')}</section>
        <section className="card"><h2>Waiting for payment</h2>{list([...owing].sort((a, b) => (a.due_date ?? a.doc_date).localeCompare(b.due_date ?? b.doc_date)), 'No unpaid invoices.', true)}</section>
      </div>
    </>
  );
}
