import { useEffect, useState } from 'react';
import { Download, FileText, Share2 } from 'lucide-react';
import { pdfFile, saveFile } from './lib/docs';
import { isApp, isDesktop, nativePdf } from './lib/native';
import { put } from './lib/store';
import { KINDS } from './lib/kinds';
import { ksh, message, whatsappNumber } from './lib/format';
import type { Company, Doc } from './lib/types';
import { Field, Modal, useBusy, useToast } from './ui';

export const WaIcon = () => <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.5-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2c0 1.3.9 2.5 1 2.7.2.2 1.9 2.9 4.6 4 1.7.7 2.3.8 3.2.7.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z" /></svg>;

export function WhatsApp({ doc, company, onClose, onSent }: { doc: Doc; company: Company; onClose: () => void; onSent?: (d: Doc) => void }) {
  const toast = useToast();
  const { busy, go } = useBusy();
  const due = doc.total - doc.amount_paid;
  const [phone, setPhone] = useState(doc.customer_phone);
  const [ready, setReady] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [text, setText] = useState(`Hello ${doc.customer_name},\n\n${doc.kind === 'invoice'
    ? due > 0 ? `Your invoice ${doc.number} is attached. The amount due is ${ksh(due)}.` : `Your paid invoice ${doc.number} for ${ksh(doc.total)} is attached.`
    : `Your ${KINDS[doc.kind].one} ${doc.number}${doc.kind === 'delivery_note' ? '' : ` for ${ksh(doc.total)}`} is attached.`}\n\nThank you,\n${company.name}`);
  const prepare = () => {
    setError('');
    pdfFile(doc, company).then(setReady).catch((e) => setError(message(e)));
  };
  useEffect(prepare, []); // eslint-disable-line react-hooks/exhaustive-deps

  const number = whatsappNumber(phone);
  const canShare = !isApp && !!ready && !!navigator.canShare?.({ files: [ready] });
  const phoneFirst = canShare && matchMedia('(pointer: coarse)').matches;
  const mark = async () => {
    const sent = { ...doc, sent_at: new Date().toISOString(), ...(doc.status === 'draft' ? { status: 'sent' } : {}) };
    await put('documents', [sent]);
    onSent?.(sent);
  };
  const app = () => go(async () => { await nativePdf(ready!, 'whatsapp', { number, text }); await mark(); onClose(); });
  const share = () => go(async () => {
    try { await navigator.share({ files: [ready!], text }); }
    catch (e) { if ((e as Error).name === 'AbortError') return; throw new Error('This device could not share the PDF. Use “Save PDF and open chat” instead.'); }
    await mark(); onClose();
  });
  const chat = (primary: boolean) => (
    <a className={`btn${primary ? ' wa' : ''}`} target="_blank" rel="noreferrer" href={`https://wa.me/${number}?text=${encodeURIComponent(text)}`}
      onClick={() => { saveFile(ready!); mark().catch((e) => toast(message(e), true)); setTimeout(onClose, 300); }}>{primary ? <WaIcon /> : <Download />}{primary ? 'Send via WhatsApp' : 'Save PDF and open chat'}</a>);

  return (
    <Modal title={`Send ${doc.number}`} onClose={onClose}>
      <Field label="Customer’s WhatsApp number" hint={number ? `Opens the chat with +${number}` : 'Enter a full number, such as 0712 345 678 or +254 712 345 678.'}>
        <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} aria-invalid={!number} />
      </Field>
      {error ? <div className="note bad"><p>{error}</p><button className="btn" onClick={prepare}>Try again</button></div>
        : !ready ? <p role="status">Preparing the PDF…</p> : <>
          <p className="file"><FileText /><span>{ready.name}</span></p>
          <Field label="Message"><textarea rows={7} value={text} onChange={(e) => setText(e.target.value)} /></Field>
          <p className="note">{isApp ? 'WhatsApp opens with the PDF attached. If it asks who to send it to, choose the customer, then press send.'
            : phoneFirst ? `Choose WhatsApp, then ${doc.customer_name}. The PDF is attached for you.`
            : isDesktop ? 'The customer’s chat opens, and the folder with the PDF. Drag the PDF into the chat, then press send.'
            : 'The PDF downloads and the customer’s chat opens. Drag the PDF into the chat, then press send.'}</p></>}
      <footer>
        {ready && canShare && !phoneFirst && <button className="btn" disabled={busy} onClick={share}><Share2 />Share PDF</button>}
        {ready && phoneFirst && number && chat(false)}
        {ready && isApp && number ? <button className="btn wa" disabled={busy} onClick={app}><WaIcon />Send via WhatsApp</button>
          : ready && phoneFirst ? <button className="btn wa" disabled={busy} onClick={share}><WaIcon />Send via WhatsApp</button>
          : ready && number ? chat(true) : <button className="btn wa" disabled><WaIcon />Send via WhatsApp</button>}
      </footer>
    </Modal>
  );
}
