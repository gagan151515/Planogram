// GitHub Pages lets the browser keep files for 10 minutes without asking, so a refresh could still show the old website.
// This asks the server each time whether a file changed. An unchanged file is not downloaded again.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || !r.url.startsWith(self.location.origin) || ['image', 'font'].includes(r.destination)) return;
  e.respondWith(fetch(r, { cache: 'no-cache' }).then(res => {
    // Without this the open tab's own memory would still reuse the file for 10 minutes.
    const headers = new Headers(res.headers);
    headers.set('cache-control', 'no-cache');
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  }).catch(() => fetch(r)));
});
