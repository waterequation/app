import { useEffect, useState } from 'react';
import { Download, Globe, MonitorDown, Smartphone } from 'lucide-react';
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

/** Where a super admin gets the Android and Windows apps. */
export function GetApps() {
  const can = useOffer();
  const [latest, setLatest] = useState(0);
  useEffect(() => { fetch(LATEST).then((r) => r.json()).then((v) => setLatest(Number(v.android) || 0)).catch(() => {}); }, []);
  const newer = isApp && mine > 0 && latest > mine;
  return (
    <section className="card"><h2>Get the apps</h2>
      <div className="apps">
        <div><h3><Smartphone />Android app{latest > 0 && ` 1.${latest}`}</h3>
          <p>{newer ? `You have version 1.${mine}. Download the new one and open it to update. Your data stays.` : 'Download on an Android phone, open the file and allow the install. Works offline.'}</p>
          <a className={newer ? 'btn primary' : 'btn'} href={`${FILES}water-equation.apk`} target="_blank" rel="noreferrer"><Download />{newer ? 'Download update' : 'Download Android app'}</a></div>
        <div><h3><MonitorDown />Windows app</h3>
          <p>{isDesktop ? 'You are using it now. It updates by itself.' : 'Download on a Windows laptop or computer and open the file to install. Works offline and updates by itself.'}</p>
          <a className="btn" href={WINDOWS} target="_blank" rel="noreferrer"><Download />Download Windows app</a></div>
        {!isApp && !isDesktop && <div><h3><Globe />In this browser</h3>
          <p>{installed() ? 'Installed on this device. It updates by itself and works offline.' : can ? 'Installs this page with its own icon. Works offline and updates by itself.' : how}</p>
          {can && <button className="btn" onClick={() => { void offer?.prompt(); }}><MonitorDown />Install</button>}</div>}
      </div>
    </section>
  );
}
