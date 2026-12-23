import { useEffect, useState } from 'react';
import { Download, Globe, MonitorDown, Smartphone } from 'lucide-react';
import { isApp, WEB } from './lib/native';

const FILES = 'https://github.com/waterequation/app/raw/main/downloads/';
const LATEST = 'https://raw.githubusercontent.com/waterequation/app/main/downloads/version.json';
const mine = Number(import.meta.env.VITE_BUILD) || 0;

// Chrome and Edge offer this once, early, so keep it until someone presses Install.
type Offer = Event & { prompt: () => Promise<void> };
let offer: Offer | null = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); offer = e as Offer; dispatchEvent(new Event('we-offer')); });
addEventListener('appinstalled', () => { offer = null; dispatchEvent(new Event('we-offer')); });

/** Where a super admin gets the Android app and the web app. */
export function GetApps() {
  const [can, setCan] = useState(!!offer);
  const [latest, setLatest] = useState(0);
  useEffect(() => {
    const f = () => setCan(!!offer);
    addEventListener('we-offer', f);
    fetch(LATEST).then((r) => r.json()).then((v) => setLatest(Number(v.android) || 0)).catch(() => {});
    return () => removeEventListener('we-offer', f);
  }, []);
  const newer = isApp && mine > 0 && latest > mine;
  return (
    <section className="card"><h2>Get the apps</h2>
      <div className="apps">
        <div><h3><Smartphone />Android app{latest > 0 && ` 1.${latest}`}</h3>
          <p>{newer ? `You have version 1.${mine}. Download the new one and open it to update. Your data stays.` : 'Download on an Android phone, open the file and allow the install. Works offline.'}</p>
          <a className={newer ? 'btn primary' : 'btn'} href={`${FILES}water-equation.apk`} target="_blank" rel="noreferrer"><Download />{newer ? 'Download update' : 'Download Android app'}</a></div>
        {!isApp && <div><h3><MonitorDown />On this computer or phone</h3>
          <p>{can ? 'Adds the app with its own icon. Works offline and updates by itself.' : 'Open the browser menu and choose “Install app” or “Add to Home screen”. If the app is already installed, there is nothing to do.'}</p>
          {can && <button className="btn" onClick={() => { void offer?.prompt(); }}><MonitorDown />Install</button>}</div>}
        <div><h3><Globe />Web app files</h3>
          <p>For whoever looks after the hosting: upload and extract in the folder of {new URL(WEB).host}.</p>
          <a className="btn" href={`${FILES}water-equation-web.zip`} target="_blank" rel="noreferrer"><Download />Download web app</a></div>
      </div>
    </section>
  );
}
