import { createRoot } from 'react-dom/client';
import { App } from './App';
import { isApp, isDesktop } from './lib/native';
import './GetApps';
import { Toasts } from './ui';
import './styles.css';

// After an update, a page that is still open may ask for a file that is gone. Load the new version once.
addEventListener('vite:preloadError', (e) => {
  if (sessionStorage.getItem('we-reloaded')) return;
  e.preventDefault(); sessionStorage.setItem('we-reloaded', '1'); location.reload();
});
if (!isApp && !isDesktop && import.meta.env.PROD && 'serviceWorker' in navigator) addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
// Ask the browser not to clear saved work when space runs low.
navigator.storage?.persist?.().catch(() => {});

createRoot(document.getElementById('root')!).render(<Toasts><App /></Toasts>);
