import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** Writes sw.js, which keeps every file of this build on the device so the web app opens without internet. */
const offline = (): Plugin => ({
  name: 'offline', apply: 'build',
  closeBundle() {
    const files = (readdirSync('out', { recursive: true, withFileTypes: true })).filter((f) => f.isFile() && !/^(\.|sw\.js|serve\.json)/.test(f.name)).map((f) => join(f.parentPath, f.name)).sort();
    const version = createHash('sha256');
    files.forEach((f) => version.update(f).update(readFileSync(f)));
    const urls = files.map((f) => './' + relative('out', f).replaceAll('\\', '/')).filter((u) => u !== './index.html');
    writeFileSync('out/sw.js', `const NAME = 'we-${version.digest('hex').slice(0, 12)}';
const FILES = ${JSON.stringify(['./', ...urls])};
self.addEventListener('install', (e) => e.waitUntil(caches.open(NAME).then((c) => c.addAll(FILES.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((n) => n.startsWith('we-') && n !== NAME).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // The page itself: newest version first, the kept one after 4 seconds or without internet.
  if (e.request.mode === 'navigate') {
    const kept = () => caches.match('./');
    e.respondWith(Promise.race([fetch(e.request).then((r) => (r.ok ? r : kept())), new Promise((ok) => setTimeout(ok, 4000)).then(kept)]).then((r) => r || fetch(e.request)).catch(kept));
    return;
  }
  e.respondWith(caches.match(url.origin + url.pathname).then((r) => r || fetch(e.request)));
});
`);
  },
});

export default defineConfig({ base: './', plugins: [react(), offline()], build: { outDir: 'out' } });
