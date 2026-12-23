import { useState } from 'react';
import { Cloud, CloudOff, RefreshCw, TriangleAlert } from 'lucide-react';
import { discard, getState, retry, sync, useStore } from './lib/store';
import { Modal } from './ui';

/** Says whether work is online yet, and lets people sort out a change the server refused. */
export function SyncStatus({ short }: { short?: boolean }) {
  const s = useStore();
  const [open, setOpen] = useState(false);
  const refused = s.waiting.filter((w) => w.error), n = s.waiting.length;
  const text = refused.length ? `${refused.length} not saved online` : !s.online ? (n ? `Offline, ${n} waiting` : 'Offline') : n ? `Saving ${n}…` : 'All saved online';
  const Icon = refused.length ? TriangleAlert : !s.online ? CloudOff : n || s.syncing ? RefreshCw : Cloud;
  const name = (w: (typeof refused)[number]) => { const r = (getState()[w.table] as { id: string; name?: string; number?: string }[]).find((x) => x.id === w.id); return r?.number || r?.name || 'A deleted item'; };
  return (
    <>
      <button className={`sync${short ? ' short' : ''}${refused.length ? ' bad' : ''}`} title={text} onClick={() => (refused.length ? setOpen(true) : sync())}><Icon />{short ? <span>{refused.length ? 'Check' : !s.online ? (n ? `Offline (${n})` : 'Offline') : n ? 'Saving…' : 'Online'}</span> : <span>{text}</span>}</button>
      {open && (
        <Modal title="Not saved online" onClose={() => setOpen(false)}>
          <p>These changes are only on this device:</p>
          <ul className="people">{refused.map((w) => <li key={w.table + w.id}><span><strong>{name(w)}</strong><br /><small>{w.error}</small></span></li>)}</ul>
          <footer><button className="btn red" onClick={() => { if (confirm('Drop these changes from this device?')) { void discard(); setOpen(false); } }}>Drop changes</button>
            <button className="btn primary" onClick={() => { void retry(); setOpen(false); }}>Try again</button></footer>
        </Modal>)}
    </>
  );
}
