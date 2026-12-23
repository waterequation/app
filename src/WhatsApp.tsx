import { useEffect, useState } from 'react';
import { Copy, Share2 } from 'lucide-react';
import { db, run } from './lib/supabase';
import { shareLink } from './lib/docs';
import { ksh, message, whatsappNumber } from './lib/format';
import type { Company, Doc } from './lib/types';
import { Field, Modal, useToast } from './ui';

export const WaIcon = () => <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.5-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2c0 1.3.9 2.5 1 2.7.2.2 1.9 2.9 4.6 4 1.7.7 2.3.8 3.2.7.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z" /></svg>;

export function WhatsApp({ doc, company, onClose, onSent }: { doc: Doc; company: Company; onClose: () => void; onSent: () => void }) {
  const toast = useToast();
  const [phone, setPhone] = useState(doc.customer_phone);
  const [ready, setReady] = useState<{ url: string; file: File } | null>(null);
  const [error, setError] = useState('');
  const [text, setText] = useState('');
  const prepare = () => {
    setError('');
    shareLink(doc, company).then((r) => {
      setReady(r);
      const due = doc.total - doc.amount_paid;
      setText(`Hello ${doc.customer_name},\n\n${doc.kind === 'invoice'
        ? due > 0 ? `Here is your invoice ${doc.number}. The amount due is ${ksh(due)}.` : `Here is your paid invoice ${doc.number} for ${ksh(doc.total)}.`
        : `Here is your quotation ${doc.number} for ${ksh(doc.total)}.`}\n\nOpen the PDF: ${r.url}\n\nThank you,\n${company.name}`);
    }).catch((e) => setError(message(e)));
  };
  useEffect(prepare, []); // eslint-disable-line react-hooks/exhaustive-deps

  const number = whatsappNumber(phone);
  const canShare = !!ready && !!navigator.canShare?.({ files: [ready.file] });
  const mark = async () => {
    try {
      await run(db.from('documents').update({ sent_at: new Date().toISOString(), ...(doc.status === 'draft' ? { status: 'sent' } : {}) }).eq('id', doc.id).select('id'));
      onSent();
    } catch (e) { toast(message(e), true); }
  };
  const share = async () => {
    try { await navigator.share({ files: [ready!.file] }); await mark(); onClose(); }
    catch (e) { if ((e as Error).name !== 'AbortError') toast('This device could not share the file. Use the WhatsApp button instead.', true); }
  };

  return (
    <Modal title={`Send ${doc.number}`} onClose={onClose}>
      <Field label="Customer’s WhatsApp number" hint={number ? `Opens a chat with +${number}` : 'Enter a full number, such as 0712 345 678 or +254 712 345 678.'}>
        <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} aria-invalid={!number} />
      </Field>
      {error ? <div className="note bad"><p>{error}</p><button className="btn" onClick={prepare}>Try again</button></div>
        : !ready ? <p role="status">Preparing the PDF…</p>
        : <Field label="Message" hint="The link opens the PDF and works for 30 days. If you edit this document later, send it again."><textarea rows={9} value={text} onChange={(e) => setText(e.target.value)} /></Field>}
      <footer>
        {ready && <button className="btn" onClick={() => navigator.clipboard.writeText(ready.url).then(() => toast('PDF link copied'), () => toast('Could not copy the link', true))}><Copy />Copy link</button>}
        {canShare && <button className="btn" onClick={share}><Share2 />Share PDF file</button>}
        {ready && number
          ? <a className="btn wa" target="_blank" rel="noreferrer" href={`https://wa.me/${number}?text=${encodeURIComponent(text)}`} onClick={() => { mark(); setTimeout(onClose, 300); }}><WaIcon />Send via WhatsApp</a>
          : <button className="btn wa" disabled><WaIcon />Send via WhatsApp</button>}
      </footer>
    </Modal>
  );
}
