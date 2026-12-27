// Offline play for O Último Dobre. The game is a single HTML file, so there is no mixture of versions to fear:
// the network always comes first and the kept copy only answers when the network doesn't.
// Other pages may live at this same address, so nothing but the game's own files is ever touched.
const PREFIX = 'ultimo-dobre-', CACHE = PREFIX + '1', WAIT = 4000;
const BASE = new URL('./', self.location.href).href;
const EXTRAS = ['manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png'].map(f => BASE + f);
const MARK = '<meta name="application-name" content="O Último Dobre">';

/** Keeps the page only when it is the whole game: not an error, a redirect or the login page of a public wifi. */
async function keepPage(res) {
  if (!res.ok || res.redirected || res.type !== 'basic') return false;
  const text = await res.clone().text();
  if (!text.includes(MARK) || !text.trimEnd().endsWith('</html>')) return false;
  await (await caches.open(CACHE)).put(BASE, res);
  return true;
}
async function keepExtra(url, res) {
  if (res.ok && !res.redirected && res.type === 'basic') await (await caches.open(CACHE)).put(url, res);
}

self.addEventListener('install', e => {
  self.skipWaiting(); // safe: a new worker never serves files that belong to another version
  e.waitUntil((async () => {
    if (!await keepPage(await fetch(BASE, { cache: 'no-cache' }))) throw new Error('this is not the game');
    await Promise.allSettled(EXTRAS.map(async u => keepExtra(u, await fetch(u))));
  })());
});

self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const name of await caches.keys()) if (name.startsWith(PREFIX) && name !== CACHE) await caches.delete(name);
  await self.clients.claim();
})()));

self.addEventListener('fetch', e => {
  const { request } = e, url = request.url.split(/[?#]/)[0];
  if (request.method !== 'GET') return;
  const page = request.mode === 'navigate' && (url === BASE || url === BASE + 'index.html');
  if (!page && !EXTRAS.includes(url)) return; // not ours: the browser goes on as if this file didn't exist
  const net = fetch(request);
  e.waitUntil(net.then(res => page ? keepPage(res.clone()) : keepExtra(url, res.clone())).catch(() => {}));
  e.respondWith((async () => {
    const kept = await caches.open(CACHE).then(c => c.match(page ? BASE : url)).catch(() => undefined);
    if (!kept) return net;
    const slow = new Promise(done => setTimeout(done, WAIT, kept));
    return Promise.race([net.then(res => res.status >= 500 ? kept : res, () => kept), slow]);
  })());
});
