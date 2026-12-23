// Writes the service worker with the exact list of built files, so the site works offline
// after the first visit and a new build replaces the old one completely.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
const files = walk('dist').map((f) => relative('dist', f).replaceAll('\\', '/')).filter((f) => !['sw.js', 'og.jpg'].includes(f)).sort();
const hash = createHash('sha256');
files.forEach((f) => hash.update(f).update(readFileSync(join('dist', f))));
const version = hash.digest('hex').slice(0, 12);
const list = ['./', ...files.filter((f) => f !== 'index.html')];

writeFileSync('dist/sw.js', `const CACHE = 'gpu-city-${version}';
const FILES = ${JSON.stringify(list)};
self.addEventListener('install', (e) => e.waitUntil(
  caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('gpu-city-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || !url.href.startsWith(self.registration.scope)) return;
  if (e.request.mode === 'navigate') {
    // Fresh page when the network answers within 3 seconds, the saved one otherwise.
    const saved = () => caches.match('./', { cacheName: CACHE });
    const timeout = new Promise((r) => setTimeout(r, 3000)).then(saved);
    const fresh = fetch(e.request).then((r) => (r.ok ? r : saved().then((s) => s || r)));
    e.respondWith(Promise.race([fresh, timeout.then((s) => s || fresh)]).catch(() => saved()));
    return;
  }
  e.respondWith(caches.match(e.request, { cacheName: CACHE, ignoreSearch: true }).then((r) => r || fetch(e.request)));
});
`);
const total = files.reduce((n, f) => n + statSync(join('dist', f)).size, 0);
console.log(`service worker ${version}: ${files.length} files, ${(total / 1024).toFixed(0)} KB`);
