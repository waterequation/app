import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { db, run } from '../lib/supabase';
import type { Company, Kind, Settings, Texts } from '../lib/types';
import { Confirm, Field, useBusy, useLoad, useToast } from '../ui';

const company: [keyof Company, string][] = [['name', 'Company name'], ['location', 'Location'], ['pobox', 'P.O. Box'], ['phone', 'Phone'], ['email', 'Email'], ['website', 'Website']];
const pay: [keyof Company, string][] = [['bank', 'Bank'], ['branch', 'Branch'], ['account', 'Bank account number'], ['paybill', 'M-Pesa Paybill number'], ['paybill_account', 'Paybill account number']];

export function SettingsPage({ settings, email, onSaved }: { settings: Settings; email: string; onSaved: () => void }) {
  const toast = useToast();
  const { busy, go } = useBusy();
  const [co, setCo] = useState(settings.company);
  const [de, setDe] = useState(settings.defaults);
  const text = (kind: Kind, p: Partial<Texts>) => setDe({ ...de, [kind]: { ...de[kind], ...p } });
  const inputs = (list: typeof company) => list.map(([k, label]) => <Field key={k} label={label}><input value={co[k] ?? ''} onChange={(e) => setCo({ ...co, [k]: e.target.value })} /></Field>);
  return (
    <>
      <form onSubmit={(e) => { e.preventDefault(); go(async () => { await run(db.from('settings').update({ company: co, defaults: de, updated_at: new Date().toISOString() }).eq('id', 1).select('id').single()); toast('Settings saved'); onSaved(); }); }}>
        <div className="head"><div><h1>Settings</h1><p>What appears on every quotation and invoice</p></div>
          <div className="actions"><button className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save settings'}</button></div></div>
        <section className="card"><h2>Company</h2><div className="grid">{inputs(company)}</div></section>
        <section className="card"><h2>Payment details</h2><div className="grid">{inputs(pay)}</div></section>
        <section className="card"><h2>New documents start with</h2><div className="grid">
          <Field label="Prepared by"><input value={de.prepared_by} onChange={(e) => setDe({ ...de, prepared_by: e.target.value })} /></Field>
          <Field label="VAT %"><input type="number" required min="0" max="100" step="0.01" value={de.vat_rate} onChange={(e) => setDe({ ...de, vat_rate: Number(e.target.value) })} /></Field>
          <Field label="Quotations are valid for (days)"><input type="number" required min="1" max="365" value={de.valid_days} onChange={(e) => setDe({ ...de, valid_days: Number(e.target.value) })} /></Field>
        </div></section>
        {(['quotation', 'invoice'] as const).map((k) => (
          <section className="card" key={k}><h2>{k === 'quotation' ? 'Quotation wording' : 'Invoice wording'}</h2><div className="grid">
            <Field label="Opening line" wide><textarea rows={2} value={de[k].intro} onChange={(e) => text(k, { intro: e.target.value })} /></Field>
            <Field label="Line under the table" wide><textarea rows={2} value={de[k].closing} onChange={(e) => text(k, { closing: e.target.value })} /></Field>
            <Field label="Terms" hint="One per line, like Transport: Inclusive."><textarea rows={8} value={de[k].terms} onChange={(e) => text(k, { terms: e.target.value })} /></Field>
            <Field label="Remarks" hint="One per line. Put ** around words to make them bold."><textarea rows={8} value={de[k].remarks} onChange={(e) => text(k, { remarks: e.target.value })} /></Field>
          </div></section>))}
      </form>
      <Staff me={email} />
    </>
  );
}

function Staff({ me }: { me: string }) {
  const toast = useToast();
  const { busy, go } = useBusy();
  const [add, setAdd] = useState('');
  const [remove, setRemove] = useState('');
  const { data, error, reload } = useLoad(async () => (await run(db.from('staff').select('email').order('email'))) as { email: string }[], []);
  return (
    <section className="card"><h2>Staff access</h2>
      <p className="muted">Only these emails can open the app. After you add one, that person creates an account with the same email.</p>
      {error && <p className="note bad">{error}</p>}
      <ul className="people">{data?.map((s) => <li key={s.email}><span>{s.email}{s.email === me.toLowerCase() && ' (you)'}</span>
        {s.email !== me.toLowerCase() && <button className="icon red" onClick={() => setRemove(s.email)} aria-label={`Remove ${s.email}`} title="Remove"><Trash2 /></button>}</li>)}</ul>
      <form className="inline" onSubmit={(e) => { e.preventDefault(); go(async () => { await run(db.from('staff').insert({ email: add.trim().toLowerCase() }).select('email')); setAdd(''); toast('Added'); reload(); }); }}>
        <input type="email" required aria-label="Email to add" placeholder="name@example.com" value={add} onChange={(e) => setAdd(e.target.value)} /><button className="btn" disabled={busy}>Add person</button></form>
      {remove && <Confirm title={`Remove ${remove}?`} text="They will no longer see or change anything in the app." action="Remove" onClose={() => setRemove('')}
        onYes={async () => { await run(db.from('staff').delete().eq('email', remove).select('email')); toast('Removed'); reload(); }} />}
    </section>
  );
}
