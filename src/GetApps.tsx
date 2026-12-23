import { useEffect, useState } from 'react';
import { Download, Globe, Laptop, MonitorDown, Smartphone } from 'lucide-react';
import { isApp, isDesktop } from './lib/native';

const FILES = 'https://github.com/waterequation/app/raw/main/downloads/';
const WINDOWS = 'https://github.com/waterequation/app/releases/latest/download/Water-Equation-Setup.exe';
const LATEST = 'https://raw.githubusercontent.com/waterequation/app/main/downloads/version.json';
const mine = Number(import.meta.env.VITE_BUILD) || 0;

// Chrome and Edge offer this once, early, so keep it until someone presses Install.
type Offer = Event & { prompt: () => Promise<void> };
let offer: Offer | null = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); offer = e as Offer; dispatchEvent(new Event('we-offer')); });
addEventListener('appinstalled', () => { offer = null; dispatchEvent(new Event('we-offer')); });

const installed = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const iphone = /iphone|ipad/i.test(navigator.userAgent);
function useOffer() {
  const [can, setCan] = useState(!!offer);
  useEffect(() => { const f = () => setCan(!!offer); f(); addEventListener('we-offer', f); return () => removeEventListener('we-offer', f); }, []);
  return can;
}
const how = iphone ? 'In Safari, press Share, then “Add to Home Screen”.' : 'Open the browser menu and choose “Install app” or “Add to Home screen”.';

/** One button that installs the web app, for the sign-in page. */
export function InstallHere() {
  const can = useOffer();
  if (isApp || isDesktop || installed()) return null;
  return <div className="install">{can ? <button type="button" className="btn" onClick={() => { void offer?.prompt(); }}><MonitorDown />Install this app</button> : <small>To install this app: {how[0].toLowerCase() + how.slice(1)}</small>}</div>;
}

const APK = `${FILES}water-equation.apk`;
function useLatest() {
  const [latest, setLatest] = useState(0);
  useEffect(() => { fetch(LATEST).then((r) => r.json()).then((v) => setLatest(Number(v.android) || 0)).catch(() => {}); }, []);
  return { latest, newer: isApp && mine > 0 && latest > mine };
}

/** Tells people on Android that a newer version is out. Windows and the browser update by themselves. */
export function UpdateNote() {
  const { latest, newer } = useLatest();
  return newer ? <p className="note update"><span>Version 1.{latest} of the app is ready. You have 1.{mine}. Your data stays when you update.</span><a className="btn primary" href={APK} target="_blank" rel="noreferrer"><Download />Download update</a></p> : null;
}

/** Where a super admin gets the apps. */
export function InstallPage() {
  const can = useOffer();
  const { latest } = useLatest();
  const browser = !isApp && !isDesktop;
  return (
    <>
      <div className="head"><div><h1>Install the app</h1><p>Open Water Equation from your phone or laptop. All apps share the same data and work offline.</p></div></div>
      <UpdateNote />
      <div className="apps">
        <section className="card"><Smartphone /><h2>Android app{latest > 0 && ` 1.${latest}`}</h2>
          <p>Save the APK, then open it from Downloads to install. Needs Android 7 or later.</p>
          <a className="btn primary" href={APK} target="_blank" rel="noreferrer"><Download />Download Android APK</a></section>
        <section className="card"><Laptop /><h2>Web app for laptop</h2>
          <p>{isDesktop ? 'You are using it now, and it updates by itself. Download it again for another laptop.' : 'For a Windows laptop or computer. Open the downloaded file to install it. It updates by itself.'}</p>
          <a className="btn primary" href={WINDOWS} target="_blank" rel="noreferrer"><Download />Download web app</a></section>
      </div>
      <h2 className="sub">How to install</h2>
      <div className="apps">
        <section className="card"><Smartphone /><h2>Android phone</h2>
          <ol><li>Tap <strong>Download Android APK</strong>.</li><li>Open the file from Downloads.</li><li>If the phone asks, allow installs from this source.</li><li>Tap <strong>Install</strong>, open the app and sign in.</li></ol></section>
        <section className="card"><Laptop /><h2>Windows laptop</h2>
          <ol><li>Click <strong>Download web app</strong>.</li><li>Open <strong>Water-Equation-Setup.exe</strong>.</li><li>If Windows shows a blue box, click <strong>More info</strong>, then <strong>Run anyway</strong>.</li><li>Open <strong>Water Equation</strong> from the desktop and sign in.</li></ol></section>
        {browser && <section className="card"><Globe /><h2>In this browser</h2>
          <p>{installed() ? 'Installed on this device. It updates by itself.' : can ? 'Adds this page with its own icon.' : how}</p>
          {can && <button className="btn" onClick={() => { void offer?.prompt(); }}><MonitorDown />Install from browser</button>}</section>}
      </div>
    </>
  );
}
