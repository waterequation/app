import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { FileText, LayoutDashboard, LogOut, Menu, Package, ReceiptText, Settings as Gear, Users, X } from 'lucide-react';
import { db } from './lib/supabase';
import type { Kind, Role, Settings } from './lib/types';
import { Failed, Loading, useLoad } from './ui';
import { Auth, NewPassword } from './pages/Auth';
import { Dashboard } from './pages/Dashboard';
import { Documents } from './pages/Documents';
import { Editor } from './pages/Editor';
import { Customers, Products } from './pages/Records';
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
  ['Sales', [['quotations', 'Quotations', FileText], ['invoices', 'Invoices', ReceiptText]]],
  ['Records', [['customers', 'Customers', Users], ['products', 'Products', Package]]],
  ['System', [['settings', 'Settings', Gear]]],
] as const;

export function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [recovering, setRecovering] = useState(false);
  useEffect(() => {
    db.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = db.auth.onAuthStateChange((event, s) => { setSession(s); if (event === 'PASSWORD_RECOVERY') setRecovering(true); });
    return () => data.subscription.unsubscribe();
  }, []);
  if (session === undefined) return <Loading />;
  if (!session) return <Auth />;
  if (recovering) return <NewPassword done={() => setRecovering(false)} />;
  return <Shell key={session.user.id} email={session.user.email ?? ''} />;
}

function Shell({ email }: { email: string }) {
  const route = useRoute();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [route]);
  const { data, error, reload } = useLoad(async () => {
    const { data, error } = await db.from('settings').select('company,defaults').maybeSingle();
    if (error) throw new Error(error.message);
    const me = await db.from('staff').select('role').eq('email', email.toLowerCase()).maybeSingle();
    return { settings: data as Settings | null, role: (me.data?.role ?? 'staff') as Role };
  }, []);

  if (error) return <Failed error={error} retry={reload} />;
  if (!data) return <Loading />;
  if (!data.settings) {
    return (
      <div className="empty"><h1>No access yet</h1>
        <p>{email} is signed in but is not on the staff list. Ask someone with access to add this email under Settings, then reload this page.</p>
        <button className="btn" onClick={() => db.auth.signOut()}>Sign out</button></div>
    );
  }
  const s = data.settings, admin = data.role === 'super admin';
  const [section, a, b] = route.split('/');
  const kind: Kind = section === 'invoices' ? 'invoice' : 'quotation';
  const page = section === '' ? <Dashboard />
    : section === 'quotations' || section === 'invoices'
      ? a ? <Editor key={route} kind={kind} id={a} from={b} settings={s} /> : <Documents key={kind} kind={kind} settings={s} />
    : section === 'customers' ? <Customers /> : section === 'products' ? <Products />
    : section === 'settings' && admin ? <SettingsPage settings={s} email={email} onSaved={reload} />
    : <div className="empty"><h1>Page not found</h1><a className="btn" href="#/">Go to dashboard</a></div>;

  return (
    <div className="shell">
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>Skip to content</a>
      <header className="topbar">
        <button className="icon" onClick={() => setOpen(true)} aria-label="Open menu"><Menu /></button>
        <strong>Water Equation</strong>
      </header>
      {open && <div className="scrim" onClick={() => setOpen(false)} />}
      <aside className={open ? 'side open' : 'side'}>
        <div className="brand"><img src="/icon.png" alt="" width="52" height="52" /><div><strong>Water Equation</strong><span>&amp; Solar System</span></div>
          <button className="icon close" onClick={() => setOpen(false)} aria-label="Close menu"><X /></button></div>
        <nav aria-label="Main">
          {menu.filter(([group]) => admin || group !== 'System').map(([group, links]) => (
            <div key={group}><h2>{group}</h2>
              {links.map(([path, label, Icon]) => <a key={path} href={`#/${path}`} aria-current={section === path ? 'page' : undefined}><Icon />{label}</a>)}
            </div>
          ))}
        </nav>
        <div className="me"><span title={email}>{email}<small>{admin ? 'Super admin' : 'Staff'}</small></span>
          <button className="icon" onClick={() => db.auth.signOut()} aria-label="Sign out" title="Sign out"><LogOut /></button></div>
      </aside>
      <main id="main" tabIndex={-1}>{page}</main>
    </div>
  );
}
