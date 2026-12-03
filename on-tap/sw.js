// Ôn Lướt: lưu app vào máy để mở được khi không có mạng
const CACHE = 'onluot-v6';
const DATA = 'onluot-data-v1';   // nét viết, âm thanh, font: tải một lần, dùng mãi
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'manifest.webmanifest', 'icon-192.png', 'icon-180.png',
  'data/truyen.json', 'data/np-gt.json',
  'data/gt1.json', 'data/gt2.json', 'data/gt3.json', 'data/gt4.json', 'data/gt5.json', 'data/gt6.json',
  'data/hsk1.json', 'data/hsk2.json', 'data/hsk3.json', 'data/hsk4.json', 'data/hsk5.json', 'data/hsk6.json',
  '../lib/hanzi-writer.min.js', '../content-grammar.js',
  '../data/chars.txt', '../data/bothu.txt', '../data/hanviet.txt', '../data/audio.txt'];

// Tải từng file riêng: một file lỗi không làm hỏng cả bộ nhớ đệm.
const save = (c, f) => fetch(new Request(f, {cache: 'reload'})).then(r => r.ok && c.put(f, r)).catch(() => {});
self.addEventListener('install', e => {
  e.waitUntil(Promise.all([
    caches.open(CACHE).then(c => Promise.all(FILES.map(f => save(c, f)))),
    caches.open(DATA).then(c => c.match('../fonts/noto-sans-sc.woff2').then(hit => hit || save(c, '../fonts/noto-sans-sc.woff2')))
  ]).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('onluot') && k !== CACHE && k !== DATA).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Mạng chậm quá 3 giây thì dùng bản đã lưu, không để màn hình trắng.
const timeout = (p, ms) => new Promise((ok, no) => { const t = setTimeout(() => no(new Error('timeout')), ms); p.then(r => { clearTimeout(t); ok(r); }, x => { clearTimeout(t); no(x); }); });
const fromCache = req => caches.match(req, {ignoreSearch: true}).then(r => r || (req.mode === 'navigate' ? caches.match('./').then(r2 => r2 || caches.match('index.html')) : undefined))
  .then(r => r || Response.error());

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (/\/(audio\/|data\/strokes\/|fonts\/)/.test(url.pathname)) {
    e.respondWith(caches.open(DATA).then(c => c.match(req).then(hit => hit || fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; }))));
    return;
  }
  const net = fetch(req.mode === 'navigate' ? req : new Request(req, {cache: 'no-cache'})).then(r => {
    if (r.ok && !r.redirected) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(req.mode === 'navigate' ? './' : req, copy)); }
    return r;
  });
  e.respondWith(timeout(net, 3000).catch(() => fromCache(req)));
  e.waitUntil(net.catch(() => {}));
});
