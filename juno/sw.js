// Network first; the stored copy only answers when the phone is offline. The model itself is stored by its own library.
const CACHE = 'juno-6';
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(['./', 'lock.js', 'account.js', '../supabase.js', 'local.js', 'sheet.js', 'skills.js', 'words.js', 'mail.js', 'outlook.js', 'sales.js', 'voice.js', 'speech.js', 'say.js', 'worker.js', 'manifest.webmanifest', 'icon-192.png']))); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = e.request.url; if (e.request.method !== 'GET' || !(u.startsWith(self.registration.scope) || /^https:\/\/cdn/.test(u) || u.endsWith('/supabase.js'))) return;
  e.respondWith((u.startsWith(self.location.origin) ? fetch(u, { cache: 'no-cache' }) : fetch(e.request)).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
