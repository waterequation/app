import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { FileCheck, FileText, LayoutDashboard, LogOut, Menu, MonitorDown, Package, ReceiptText, Settings as Gear, ShoppingCart, Truck, Users, X } from 'lucide-react';
import { db } from './lib/supabase';
import { start, sync, useStore, useSync, wipe } from './lib/store';
import { isKind } from './lib/kinds';
import type { Kind } from './lib/types';
import { Failed, Loading } from './ui';
import { SyncStatus } from './SyncStatus';
import { Auth, NewPassword } from './pages/Auth';
import { Dashboard } from './pages/Dashboard';
import { Documents } from './pages/Documents';
import { Editor } from './pages/Editor';
import { Customers, Products } from './pages/Records';
import { InstallPage } from './GetApps';
import { SettingsPage } from './pages/Settings';

const useRoute = () => {
  const read = () => location.hash.replace(/^#\/?/, '');
  const [route, set] = useState(read);
  useEffect(() => { const f = () => { set(read()); scrollTo(0, 0); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  return route;
};
export const go = (path: string) => { location.hash = `/${path}`; };

const menu = [
  ['Workspace', [['', 'Dashboard', LayoutDashboard]]],
  ['Sales', [['quotations', 'Quotations', FileText], ['proformas', 'Proforma invoices', FileCheck], ['sales_orders', 'Sales orders', ShoppingCart], ['delivery_notes', 'Delivery notes', Truck], ['invoices', 'Invoices', ReceiptText]]],
  ['Records', [['customers', 'Customers', Users], ['products', 'Products', Package]]],
  ['Administration', [['install', 'Install app', MonitorDown], ['settings', 'Settings', Gear]]],
] as const;

type User = { id: string; email: string };
const KEEP = 'we-user';
/** Without internet an old sign-in cannot be renewed, so remember who was signed in here. */
const remembered = (): User | null => {
  try { return Object.keys(localStorage).some((k) => /^sb-.*-auth-token$/.test(k)) ? JSON.parse(localStorage.getItem(KEEP) ?? 'null') : null; } catch { return null; }
};

export function App() {
  const [user, setUser] = useState<User | null | undefined>(() => remembered() ?? undefined);
  const [recovering, setRecovering] = useState(false);
  useEffect(() => {
    const use = (s: Session | null) => {
      if (!s) { setUser(remembered()); return; }
      const u = { id: s.user.id, email: s.user.email ?? '' };
      localStorage.setItem(KEEP, JSON.stringify(u));
      setUser((x) => (x?.id === u.id ? x : u));
    };
    db.auth.getSession().then(({ data }) => use(data.session), () => use(null));
    const { data } = db.auth.onAuthStateChange((event, s) => {
      if (event === 'SIGNED_OUT') { localStorage.removeItem(KEEP); setUser(null); return; }
      if (s) use(s);
      if (event === 'PASSWORD_RECOVERY') setRecovering(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  if (user === undefined) return <Loading />;
  if (!user) return <Auth />;
  if (recovering) return <NewPassword done={() => setRecovering(false)} />;
  return <Shell key={user.id} {...user} onOut={() => setUser(null)} />;
}

function Shell({ id, email, onOut }: User & { onOut: () => void }) {
  const route = useRoute();
  const [open, setOpen] = useState(false);
  const store = useStore();
  useSync();
  useEffect(() => setOpen(false), [route]);
  useEffect(() => { void start(id); }, [id]);
  const signOut = async () => {
    const n = store.waiting.length;
    if (n && !confirm(`${n} ${n === 1 ? 'change is' : 'changes are'} not online yet. If you sign out now, ${n === 1 ? 'it is' : 'they are'} lost. Sign out?`)) return;
    await db.auth.signOut({ scope: 'local' }).catch(() => {});
    Object.keys(localStorage).filter((k) => /^sb-.*-auth-token$/.test(k) || k === KEEP).forEach((k) => localStorage.removeItem(k));
    await wipe().catch(() => {});
    onOut();
  };

  if (!store.loaded || (!store.settings && !store.synced)) {
    return store.loaded && !store.online && !store.syncing
      ? <div className="empty"><h1>Connect to the internet once</h1><p>The app needs to load your data the first time. After that it also works offline.</p><button className="btn" onClick={() => sync()}>Try again</button><button className="link" onClick={signOut}>Sign out</button></div>
      : store.problem ? <Failed error={store.problem} retry={sync} /> : <Loading />;
  }
  if (!store.settings) {
    return (
      <div className="empty"><h1>No access yet</h1>
        <p>{email} is signed in but is not on the staff list. Ask a super admin to add this email under Settings.</p>
        <button className="btn" onClick={() => sync()}>Check again</button><button className="link" onClick={signOut}>Sign out</button></div>
    );
  }
  const s = store.settings, admin = store.role === 'super admin';
  const [section, a, b] = route.split('/');
  const kind = isKind(section.slice(0, -1)) ? section.slice(0, -1) as Kind : null;
  const page = section === '' ? <Dashboard />
    : kind && section === `${kind}s`
      ? a ? <Editor key={route} kind={kind} id={a} from={b} settings={s} /> : <Documents key={kind} kind={kind} settings={s} />
    : section === 'customers' ? <Customers /> : section === 'products' ? <Products />
    : section === 'install' && admin ? <InstallPage />
    : section === 'settings' && admin ? <SettingsPage settings={s} email={email} onSaved={sync} />
    : <div className="empty"><h1>Page not found</h1><a className="btn" href="#/">Go to dashboard</a></div>;

  return (
    <div className="shell">
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>Skip to content</a>
      <header className="topbar">
        <button className="icon" onClick={() => setOpen(true)} aria-label="Open menu"><Menu /></button>
        <strong>Water Equation</strong>
        <SyncStatus short />
      </header>
      {open && <div className="scrim" onClick={() => setOpen(false)} />}
      <aside className={open ? 'side open' : 'side'}>
        <div className="brand"><img src="icon.png" alt="" width="52" height="52" /><div><strong>Water Equation</strong><span>&amp; Solar System</span></div>
          <button className="icon close" onClick={() => setOpen(false)} aria-label="Close menu"><X /></button></div>
        <nav aria-label="Main">
          {menu.filter(([group]) => admin || group !== 'Administration').map(([group, links]) => (
            <div key={group}><h2>{group}</h2>
              {links.map(([path, label, Icon]) => <a key={path} href={`#/${path}`} aria-current={section === path ? 'page' : undefined}><Icon />{label}</a>)}
            </div>
          ))}
        </nav>
        <SyncStatus />
        <div className="me"><span title={email}>{email}<small>{admin ? 'Super admin' : 'Staff'}</small></span>
          <button className="icon" onClick={signOut} aria-label="Sign out" title="Sign out"><LogOut /></button></div>
      </aside>
      <main id="main" tabIndex={-1}>{page}</main>
    </div>
  );
}
