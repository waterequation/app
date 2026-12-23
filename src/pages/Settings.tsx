import { useState } from 'react';
import { Eye, Trash2 } from 'lucide-react';
import { db, run } from '../lib/supabase';
import { pdfFile, previewTab } from '../lib/docs';
import { today, totals } from '../lib/format';
import { ALL, cap, KINDS } from '../lib/kinds';
import { MAIN, TOTAL } from '../lib/pdf';
import type { Company, Doc, Kind, Role, Settings, Texts } from '../lib/types';
import { LayoutPicker } from '../LayoutPicker';
import { Confirm, Field, useBusy, useLoad, useToast } from '../ui';

type Key = Exclude<keyof Company, 'logo' | 'color_main' | 'color_total'>;
const company: [Key, string][] = [['name', 'Company name'], ['location', 'Location'], ['pobox', 'P.O. Box'], ['phone', 'Phone'], ['email', 'Email'], ['website', 'Website']];
const pay: [Key, string][] = [['bank', 'Bank'], ['branch', 'Branch'], ['account', 'Bank account number'], ['paybill', 'M-Pesa Paybill number'], ['paybill_account', 'Paybill account number']];

export function SettingsPage({ settings, email, onSaved }: { settings: Settings; email: string; onSaved: () => void }) {
  const toast = useToast();
  const { busy, go } = useBusy();
  const [co, setCo] = useState(settings.company);
  const [de, setDe] = useState(settings.defaults);
  const text = (kind: Kind, p: Partial<Texts>) => setDe({ ...de, [kind]: { ...de[kind], ...p } });
  const sample = (kind: Kind) => go(() => previewTab(() => {
    const items = [{ description: 'Sample item', qty: 2, price: 10400 }];
    return pdfFile({
      id: '', kind, number: `${KINDS[kind].prefix}-SAMPLE`, doc_date: today(), valid_days: KINDS[kind].valid ? de.valid_days : null, due_date: KINDS[kind].due ? today() : null, customer_ref: '', status: 'draft', customer_id: null,
      customer_name: 'Sample Customer', customer_phone: '0712 345 678', customer_email: 'customer@example.com', customer_address: 'Nairobi, Kenya', items, vat_rate: de.vat_rate, vat_inclusive: false, ...totals(items, de.vat_rate),
      amount_paid: 0, ...de[kind], layout: de[kind].layout ?? {}, prepared_by: de.prepared_by, quotation_id: null, quotation_number: kind === 'quotation' ? '' : 'WES-SAMPLE', sent_at: null, created_at: '',
    } satisfies Doc, co);
  }));
  const pickLogo = (file?: File) => file && go(async () => {
    const img = await createImageBitmap(file).catch(() => { throw new Error('That picture could not be opened. Use a PNG or JPG.'); });
    const k = Math.min(1, 1000 / img.width, 500 / img.height), c = document.createElement('canvas');
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    setCo((x) => ({ ...x, logo: c.toDataURL('image/png') }));
  });
  const inputs = (list: typeof company) => list.map(([k, label]) => <Field key={k} label={label}><input value={co[k] ?? ''} onChange={(e) => setCo({ ...co, [k]: e.target.value })} /></Field>);
  return (
    <>
      <form onSubmit={(e) => { e.preventDefault(); go(async () => { await run(db.from('settings').update({ company: co, defaults: de, updated_at: new Date().toISOString() }).eq('id', 1).select('id').single()); toast('Settings saved'); onSaved(); }); }}>
        <div className="head"><div><h1>Settings</h1><p>What appears on every document</p></div>
          <div className="actions"><button className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save settings'}</button></div></div>
        <section className="card"><h2>Company</h2><div className="grid">{inputs(company)}</div></section>
        <section className="card"><h2>Payment details</h2><div className="grid">{inputs(pay)}</div></section>
        <section className="card"><h2>Logo and colours</h2><div className="grid">
          <Field label="Logo" hint="PNG or JPG. A large, sharp picture prints best."><img className="logo" src={co.logo || 'logo.png'} alt="Current logo" /><input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => pickLogo(e.target.files?.[0])} /></Field>
          <div><Field label="Main colour"><input type="color" value={co.color_main || MAIN} onChange={(e) => setCo({ ...co, color_main: e.target.value })} /></Field>
            <Field label="Total box colour"><input type="color" value={co.color_total || TOTAL} onChange={(e) => setCo({ ...co, color_total: e.target.value })} /></Field>
            <button type="button" className="link" onClick={() => setCo({ ...co, logo: '', color_main: '', color_total: '' })}>Back to the usual logo and colours</button></div>
        </div></section>
        <section className="card"><h2>New documents start with</h2><div className="grid">
          <Field label="Prepared by"><input value={de.prepared_by} onChange={(e) => setDe({ ...de, prepared_by: e.target.value })} /></Field>
          <Field label="VAT %"><input type="number" required min="0" max="100" step="0.01" value={de.vat_rate} onChange={(e) => setDe({ ...de, vat_rate: Number(e.target.value) })} /></Field>
          <Field label="Quotations and proformas are valid for (days)"><input type="number" required min="1" max="365" value={de.valid_days} onChange={(e) => setDe({ ...de, valid_days: Number(e.target.value) })} /></Field>
        </div></section>
        {ALL.map((k) => (
          <section className="card" key={k}><details><summary>{cap(KINDS[k].one)} wording</summary><div className="grid top">
            <Field label="Opening line" wide><textarea rows={2} value={de[k].intro} onChange={(e) => text(k, { intro: e.target.value })} /></Field>
            <Field label="Line under the table" wide><textarea rows={2} value={de[k].closing} onChange={(e) => text(k, { closing: e.target.value })} /></Field>
            <Field label="Terms" hint="One per line, like Transport: Inclusive."><textarea rows={8} value={de[k].terms} onChange={(e) => text(k, { terms: e.target.value })} /></Field>
            <Field label="Remarks" hint="One per line. Put ** around words to make them bold."><textarea rows={8} value={de[k].remarks} onChange={(e) => text(k, { remarks: e.target.value })} /></Field>
          </div>
            <details><summary>What appears on the PDF</summary><LayoutPicker kind={k} value={de[k].layout ?? {}} onChange={(layout) => text(k, { layout })} /></details>
            <button type="button" className="btn" disabled={busy} onClick={() => sample(k)}><Eye />Preview sample {KINDS[k].one}</button></details>
          </section>))}
        <p className="muted">Wording and ticks here apply to new documents. Logo, colours, company and payment details apply to every PDF.</p>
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
  const { data, error, reload } = useLoad(async () => (await run(db.from('staff').select('email,role').order('email'))) as { email: string; role: Role }[], []);
  const mine = me.toLowerCase();
  return (
    <section className="card"><h2>Staff access</h2>
      <p className="muted">Only these emails can open the app. Staff work with documents, customers and products. Super admins can also change settings and access. After you add someone, they create an account with the same email.</p>
      {error && <p className="note bad">{error}</p>}
      <ul className="people">{data?.map((s) => <li key={s.email}><span>{s.email}{s.email === mine && ' (you)'}</span>
        {s.email === mine ? <strong>{s.role === 'super admin' ? 'Super admin' : 'Staff'}</strong> : <>
          <select aria-label={`Role for ${s.email}`} value={s.role} disabled={busy} onChange={(e) => { const role = e.target.value; go(async () => { await run(db.from('staff').update({ role }).eq('email', s.email).select('email').single()); toast('Role changed'); reload(); }); }}>
            <option value="staff">Staff</option><option value="super admin">Super admin</option></select>
          <button className="icon red" onClick={() => setRemove(s.email)} aria-label={`Remove ${s.email}`} title="Remove"><Trash2 /></button></>}</li>)}</ul>
      <form className="inline" onSubmit={(e) => { e.preventDefault(); go(async () => { await run(db.from('staff').insert({ email: add.trim().toLowerCase() }).select('email')); setAdd(''); toast('Added'); reload(); }); }}>
        <input type="email" required aria-label="Email to add" placeholder="name@example.com" value={add} onChange={(e) => setAdd(e.target.value)} /><button className="btn" disabled={busy}>Add person</button></form>
      {remove && <Confirm title={`Remove ${remove}?`} text="They will no longer see or change anything in the app." action="Remove" onClose={() => setRemove('')}
        onYes={async () => { await run(db.from('staff').delete().eq('email', remove).select('email')); toast('Removed'); reload(); }} />}
    </section>
  );
}
