import { useState, type FormEvent, type ReactNode } from 'react';
import { db } from '../lib/supabase';
import { isApp, isDesktop, WEB } from '../lib/native';
import { InstallHere } from '../GetApps';
import { Field, useBusy, useToast } from '../ui';

const Frame = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="auth"><div className="card"><img src="logo.png" alt="Water Equation & Solar System" width="230" /><h1>{title}</h1>{children}<InstallHere /></div></div>
);

export function Auth() {
  const [mode, setMode] = useState<'in' | 'up' | 'forgot'>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [note, setNote] = useState('');
  const { busy, go } = useBusy();
  const back = isApp || isDesktop ? WEB : location.origin + location.pathname;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    go(async () => {
      if (mode === 'in') {
        const { error } = await db.auth.signInWithPassword({ email, password });
        if (error) throw new Error(/not confirmed/i.test(error.message) ? 'Confirm your email first. Open the link we sent you, then sign in here.' : /invalid/i.test(error.message) ? 'The email or password is not right.' : error.message);
      } else if (mode === 'up') {
        const { error } = await db.auth.signUp({ email, password, options: { emailRedirectTo: back } });
        if (error) throw error;
        setNote(`We sent a link to ${email}. Open it to confirm your email, then come back here and sign in. If that page shows an error, your email may still be confirmed, so try signing in.`);
        setMode('in'); setPassword('');
      } else {
        const { error } = await db.auth.resetPasswordForEmail(email, { redirectTo: back });
        if (error) throw error;
        setNote(`If ${email} has an account, a reset link is on its way.${isApp || isDesktop ? ' Set the new password in your browser, then sign in here.' : ' Open it on this device, in this browser.'}`);
        setMode('in');
      }
    });
  };
  const change = (m: typeof mode) => { setMode(m); setNote(''); };
  return (
    <Frame title={mode === 'in' ? 'Sign in' : mode === 'up' ? 'Create your account' : 'Reset your password'}>
      {note && <p className="note" role="status">{note}</p>}
      <form onSubmit={submit}>
        <Field label="Email"><input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value.trim())} /></Field>
        {mode !== 'forgot' && (
          <Field label="Password" hint={mode === 'up' ? 'At least 8 characters.' : undefined}>
            <input type="password" required minLength={mode === 'up' ? 8 : undefined} autoComplete={mode === 'up' ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
        )}
        <button className="btn primary" disabled={busy}>{busy ? 'Please wait…' : mode === 'in' ? 'Sign in' : mode === 'up' ? 'Create account' : 'Send reset link'}</button>
      </form>
      <div className="links">
        {mode === 'in' ? <><button className="link" onClick={() => change('up')}>Create an account</button><button className="link" onClick={() => change('forgot')}>Forgot password?</button></>
          : <button className="link" onClick={() => change('in')}>Back to sign in</button>}
      </div>
    </Frame>
  );
}

export function NewPassword({ done }: { done: () => void }) {
  const [password, setPassword] = useState('');
  const { busy, go } = useBusy();
  const toast = useToast();
  return (
    <Frame title="Choose a new password">
      <form onSubmit={(e) => { e.preventDefault(); go(async () => { const { error } = await db.auth.updateUser({ password }); if (error) throw error; toast('Password changed'); done(); }); }}>
        <Field label="New password" hint="At least 8 characters."><input type="password" required minLength={8} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <button className="btn primary" disabled={busy}>Save password</button>
      </form>
    </Frame>
  );
}
