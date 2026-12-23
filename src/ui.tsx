import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { message } from './lib/format';

const ToastCtx = createContext<(text: string, bad?: boolean) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function Toasts({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ text: string; bad: boolean } | null>(null);
  const timer = useRef(0);
  const show = useCallback((text: string, bad = false) => {
    setToast({ text, bad });
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(null), bad ? 7000 : 3500);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      <div className="toasts" role="status">{toast && <div className={toast.bad ? 'toast bad' : 'toast'}>{toast.text}</div>}</div>
    </ToastCtx.Provider>
  );
}

/** Loads data and reloads on demand. */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    setError('');
    fn().then((d) => live && setData(d)).catch((e) => live && setError(message(e)));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, n]);
  return { data, error, reload: () => setN((x) => x + 1) };
}

/** Runs one action at a time, and shows what went wrong. */
export function useBusy() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const go = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try { await fn(); } catch (e) { toast(message(e), true); } finally { setBusy(false); }
  };
  return { busy, go };
}

export function Field({ label, hint, children, wide }: { label: string; hint?: string; children: ReactNode; wide?: boolean }) {
  return <label className={wide ? 'field wide' : 'field'}><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} className={wide ? 'wide' : undefined} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <header><h2>{title}</h2><button className="icon" onClick={onClose} aria-label="Close"><X /></button></header>
      {children}
    </dialog>
  );
}

export function Confirm({ title, text, action, onYes, onClose }: { title: string; text: string; action: string; onYes: () => Promise<void>; onClose: () => void }) {
  const { busy, go } = useBusy();
  return (
    <Modal title={title} onClose={onClose}>
      <p>{text}</p>
      <footer>
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn danger" disabled={busy} onClick={() => go(async () => { await onYes(); onClose(); })}>{busy ? 'Working…' : action}</button>
      </footer>
    </Modal>
  );
}

export const Failed = ({ error, retry }: { error: string; retry: () => void }) => (
  <div className="empty"><h2>This did not load</h2><p>{error}</p><button className="btn" onClick={retry}>Try again</button></div>
);
export const Loading = () => <div className="empty" role="status"><p>Loading…</p></div>;
export const Badge = ({ status }: { status: string }) => <span className={`badge ${status.replace(' ', '-')}`}>{status[0].toUpperCase() + status.slice(1)}</span>;

/** Tick boxes for a list, limited to the rows on screen. */
export function useSelection(ids: string[]) {
  const [raw, setRaw] = useState<Set<string>>(new Set());
  const chosen = ids.filter((id) => raw.has(id));
  return {
    chosen,
    has: (id: string) => raw.has(id),
    toggle: (id: string) => setRaw((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; }),
    all: ids.length > 0 && chosen.length === ids.length,
    toggleAll: () => setRaw(chosen.length === ids.length ? new Set() : new Set(ids)),
    clear: () => setRaw(new Set()),
  };
}
