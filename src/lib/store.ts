// Keeps everyone's documents, customers and products on this device, so the app works without internet.
// A change is saved here first, listed as waiting, and sent to Supabase as soon as it can be reached.
import { useEffect, useSyncExternalStore } from 'react';
import { db } from './supabase';
import type { Customer, Doc, Kind, Product, Role, Settings } from './types';
import { cents, totals } from './format';
import { complete, KINDS } from './kinds';

export type Table = 'documents' | 'customers' | 'products';
type Rows = { documents: Doc[]; customers: Customer[]; products: Product[] };
type Waiting = { table: Table; id: string; del?: true; stamp: number; error?: string };
type Saved = Rows & { waiting: Waiting[]; settings: Settings | null; role: Role; synced: string };
export type State = Saved & { loaded: boolean; online: boolean; syncing: boolean; problem: string };

const empty: Saved = { documents: [], customers: [], products: [], waiting: [], settings: null, role: 'staff', synced: '' };
let state: State = { ...empty, loaded: false, online: navigator.onLine, syncing: false, problem: '' };
let user = '';
const listeners = new Set<() => void>();
const set = (p: Partial<State>) => { state = { ...state, ...p }; listeners.forEach((f) => f()); };
export const getState = () => state;
export const useStore = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, getState);

// ---- device storage
let opening: Promise<IDBDatabase> | undefined;
const open = () => (opening ??= new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open('water-equation', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
}).catch((e) => { opening = undefined; throw e; }));
const kv = async <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest | void): Promise<T> => {
  const t = (await open()).transaction('kv', mode, mode === 'readwrite' ? { durability: 'strict' } : undefined);
  const r = fn(t.objectStore('kv'));
  return new Promise((ok, no) => { t.oncomplete = () => ok(r?.result as T); t.onerror = t.onabort = () => no(new Error('This device could not save. Free some space and try again.')); });
};
const read = (): Promise<Saved> => (async () => ({ ...empty, ...(await kv<Saved | undefined>('readonly', (s) => s.get(user))) }))()
  .then((s: Saved) => (s.settings ? { ...s, settings: complete(s.settings) } : s));
const alone = <T>(name: string, fn: () => Promise<T>): Promise<T> => (navigator.locks ? navigator.locks.request(name, fn) as Promise<T> : fn());
const channel = 'BroadcastChannel' in window ? new BroadcastChannel('water-equation') : null;

/** Changes what is stored. Reads it first, so two open tabs never lose each other's work. */
const change = (fn: (s: Saved) => Partial<Saved>) => alone('we-data', async () => {
  const who = user, now = await read();
  if (!who) return;
  const next = { ...now, ...fn(now) };
  await kv('readwrite', (s) => { s.put(next, who); });
  if (who === user) set(next);
  channel?.postMessage(who);
});
channel?.addEventListener('message', async (e) => { if (user && e.data === user) set(await read()); });

// ---- changes made in the app
const byId = <T extends { id: string }>(rows: T[], changed: T[]) => {
  const map = new Map(changed.map((r) => [r.id, r]));
  return [...rows.filter((r) => !map.has(r.id)), ...changed];
};
const queue = (w: Waiting[], table: Table, ids: string[], del?: true): Waiting[] => {
  const s = new Set(ids), stamp = Date.now() + Math.random();
  return [...w.filter((x) => !(x.table === table && s.has(x.id))), ...ids.map((id) => ({ table, id, stamp, ...(del ? { del } : {}) }))];
};
export async function put<T extends Table>(table: T, rows: Rows[T][number][]) {
  await change((s) => ({ [table]: byId(s[table] as { id: string }[], rows as { id: string }[]), waiting: queue(s.waiting, table, rows.map((r) => r.id)) }));
  void sync();
}
export async function remove(table: Table, ids: string[]) {
  const gone = new Set(ids);
  await change((s) => ({
    [table]: (s[table] as { id: string }[]).filter((r) => !gone.has(r.id)),
    ...(table === 'customers' ? { documents: s.documents.map((d) => (d.customer_id && gone.has(d.customer_id) ? { ...d, customer_id: null } : d)) } : {}),
    ...(table === 'documents' ? { documents: s.documents.filter((d) => !gone.has(d.id)).map((d) => (d.quotation_id && gone.has(d.quotation_id) ? { ...d, quotation_id: null } : d)) } : {}),
    waiting: queue(s.waiting, table, ids, true),
  }));
  void sync();
}

/** The same sums and status the database works out. */
export function settle(d: Doc): Doc {
  const t = totals(d.items, d.vat_rate, d.vat_inclusive);
  const amount_paid = d.kind === 'invoice' ? cents(d.amount_paid) : 0;
  return { ...d, ...t, amount_paid, status: d.kind === 'invoice' ? (amount_paid >= t.total ? 'paid' : amount_paid > 0 ? 'part paid' : 'unpaid') : d.status, updated_at: new Date().toISOString() };
}

/** The next number from the office count. Without internet, a number that only this device gives out. */
export async function nextNumber(kind: Kind, day: string) {
  if (navigator.onLine) {
    const { data } = await db.rpc('next_number', { doc_kind: kind, doc_day: day }).abortSignal(AbortSignal.timeout(6000));
    if (data) return data as string;
  }
  let device = localStorage.getItem('we-device');
  if (!device) {
    const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    device = [...crypto.getRandomValues(new Uint8Array(4))].map((n) => letters[n % 32]).join('');
    localStorage.setItem('we-device', device);
  }
  const start = `${KINDS[kind].prefix}-${day.replaceAll('-', '')}-${device}`;
  const key = `we-count-${start}`;
  let n = Number(localStorage.getItem(key)) || 0;
  do n++; while (state.documents.some((d) => d.number === `${start}${n}`));
  localStorage.setItem(key, String(n));
  return `${start}${n}`;
}

/** A number for a document that is being started. If it is never saved, the next new document gets it. */
export async function reserveNumber(kind: Kind, day: string) {
  const key = `we-next-${kind}`;
  const [d, kept] = (localStorage.getItem(key) ?? '').split(' ');
  const official = /-\d+$/.test(kept ?? '');
  if (kept && d === day && (official || !navigator.onLine) && !state.documents.some((x) => x.number === kept)) return kept;
  const number = await nextNumber(kind, day);
  localStorage.setItem(key, `${day} ${number}`);
  return number;
}

// ---- sync
type Problem = { message: string; code?: string };
/** No answer, a server hiccup or an expired sign-in: the change is fine, so try again later. */
const later = (e: Problem) => !e.code || /^(PGRST30|PGRST00|57|53|08)/.test(e.code);
const limit = () => AbortSignal.timeout(20_000);

async function everything<T>(table: Table): Promise<T[]> {
  const all: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from(table).select('*').order('id').range(from, from + 999).abortSignal(limit());
    if (error) throw error;
    all.push(...(data as T[]));
    if (data.length < 1000) return all;
  }
}

async function push() {
  const s = await read();
  // Customers go before the documents that use them, and a document before the ones made from it. Deletions go last.
  const rank = (w: Waiting) => (w.del ? 2 : w.table !== 'documents' ? 0 : 1);
  const born = (w: Waiting) => s.documents.find((d) => d.id === w.id)?.created_at ?? '';
  for (const w of [...s.waiting].sort((a, b) => rank(a) - rank(b) || born(a).localeCompare(born(b)) || a.stamp - b.stamp)) {
    let error: Problem | null = null;
    if (w.del) {
      ({ error } = await db.from(w.table).delete().eq('id', w.id).abortSignal(limit()));
      // Earlier versions sent links to stored PDFs. This stops those from working.
      if (!error && w.table === 'documents') await db.storage.from('documents').remove([`${w.id}.pdf`]);
    } else {
      const row = (s[w.table] as { id: string }[]).find((r) => r.id === w.id);
      if (row) {
        const send = (r: object) => db.from(w.table).upsert(r).abortSignal(limit());
        ({ error } = await send(row));
        // Someone deleted the customer or quotation it points to. The details are on the document anyway.
        if (error?.code === '23503') ({ error } = await send({ ...row, customer_id: null, quotation_id: null }));
      }
    }
    if (error && later(error)) throw error;
    const text = error?.code === '23505' ? 'This number is already used by another document. Open it and change the number.' : error?.message;
    await change((n) => ({ waiting: text ? n.waiting.map((x) => (x.stamp === w.stamp && x.id === w.id ? { ...x, error: text } : x)) : n.waiting.filter((x) => !(x.stamp === w.stamp && x.id === w.id)) }));
  }
}

async function pull() {
  const who = user;
  const { data: set1, error } = await db.from('settings').select('company,defaults').abortSignal(limit()).maybeSingle();
  if (error) throw error;
  if (!set1) { // Not on the staff list, or taken off it.
    await alone('we-data', () => kv('readwrite', (s) => { s.delete(who); }));
    if (who === user) set({ ...empty, synced: new Date().toISOString() });
    return;
  }
  const { data: auth } = await db.auth.getSession();
  const [me, documents, customers, products] = await Promise.all([
    db.from('staff').select('role').eq('email', auth.session?.user.email?.toLowerCase() ?? '').abortSignal(limit()).maybeSingle(),
    everything<Doc>('documents'), everything<Customer>('customers'), everything<Product>('products'),
  ]);
  if (me.error) throw me.error;
  if (who !== user) return;
  await change((s) => {
    const merge = <T extends { id: string }>(table: Table, server: T[], mine: T[]) => {
      const held = new Set(s.waiting.filter((w) => w.table === table).map((w) => w.id));
      return held.size ? [...server.filter((r) => !held.has(r.id)), ...mine.filter((r) => held.has(r.id))] : server;
    };
    return {
      documents: merge('documents', documents, s.documents), customers: merge('customers', customers, s.customers), products: merge('products', products, s.products),
      settings: complete(set1 as Settings), role: (me.data?.role ?? 'staff') as Role, synced: new Date().toISOString(),
    };
  });
}

let again = false;
export async function sync() {
  if (!user || !state.loaded) return;
  if (state.syncing) { again = true; return; }
  if (!navigator.onLine) { set({ online: false }); return; }
  set({ syncing: true });
  try {
    // Without a live sign-in the server would answer with nothing, which must not empty this device.
    const { data } = await db.auth.getSession();
    if (data.session?.user.id !== user) throw { message: 'sign-in' };
    await alone('we-sync', async () => { do { again = false; await push(); await pull(); } while (again); });
    set({ online: true, problem: '' });
  } catch (e) {
    const p = e as Problem;
    set(later(p) ? { online: false } : { online: true, problem: p.message });
  } finally { set({ syncing: false }); }
  if (again) { again = false; setTimeout(sync, 0); }
}

export async function start(id: string) {
  if (user === id && state.loaded) return;
  user = id;
  set({ ...empty, loaded: false, problem: '' });
  const s = await read().catch(() => empty);
  if (user !== id) return;
  set({ ...s, loaded: true });
  void sync();
}
/** Signing out takes the customer and bank details off this device. */
export async function wipe() {
  const who = user; user = '';
  if (who) await alone('we-data', () => kv('readwrite', (s) => { s.delete(who); }));
  set({ ...empty, loaded: false });
}
export const retry = async () => { await change((s) => ({ waiting: s.waiting.map(({ error: _, ...w }) => w) })); await sync(); };
/** Gives up on changes the server refused, and takes the server's version. */
export const discard = async () => { await change((s) => ({ waiting: s.waiting.filter((w) => !w.error) })); await sync(); };

export function useSync() {
  useEffect(() => {
    const on = () => void sync(), off = () => set({ online: false }), see = () => { if (!document.hidden) void sync(); };
    addEventListener('online', on); addEventListener('offline', off); document.addEventListener('visibilitychange', see);
    const t = setInterval(() => { if (!document.hidden) void sync(); }, 60_000);
    return () => { removeEventListener('online', on); removeEventListener('offline', off); document.removeEventListener('visibilitychange', see); clearInterval(t); };
  }, []);
}
