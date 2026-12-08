// Lưu app vào máy để chạy offline
const CACHE = 'hanzi-v14';
const DATA = 'hanzi-data-v1';   // từ điển + file phát âm: tải một lần, dùng mãi
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'content-grammar.js', 'manifest.webmanifest', 'sample-deck.json',
  'data/audio.txt', 'lib/hanzi-writer.min.js', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, {cache: 'reload'})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  // không xóa bộ nhớ của Ôn Lướt (on-tap/, cùng tên miền): trong đó có gói phát âm + nét viết đã tải về máy
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== DATA && !k.startsWith('onluot')).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // Từ điển và âm thanh: dùng bản đã lưu trước, chưa có thì tải về rồi lưu
  if (/\/(data\/(dict|hanviet|chars|bothu)\.txt|data\/hsk2025\.tsv|audio\/|data\/strokes\/|fonts\/.+\.woff2)/.test(url.pathname)) {
    e.respondWith(caches.open(DATA).then(c => c.match(e.request).then(hit => hit || fetch(e.request).then(r => {
      if (r.ok) c.put(e.request, r.clone());
      return r;
    }))));
    return;
  }
  // Phần còn lại: mạng trước (để nhận bản mới), không có mạng thì dùng bản đã lưu
  e.respondWith(
    fetch(e.request, {cache: 'no-cache'}).then(r => {   // luôn hỏi lại máy chủ, bỏ qua bộ nhớ tạm của trình duyệt
      if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
      return r;
    }).catch(() => caches.match(e.request, {ignoreSearch: true}).then(r => r || (e.request.mode === 'navigate' ? caches.match('index.html') : Response.error())))
  );
});
