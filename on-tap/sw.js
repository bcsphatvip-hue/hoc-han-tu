// Ôn Lướt: lưu app vào máy để mở được khi không có mạng
const CACHE = 'onluot-v14';
const DATA = 'onluot-data-v1';   // nét viết, âm thanh, font: tải một lần, dùng mãi
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'manifest.webmanifest', 'icon-192.png', 'icon-180.png',
  'data/truyen.json', 'data/np-gt.json', 'data/py-chars.json',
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

// iPhone phát âm thanh bằng các yêu cầu "Range": phải trả đúng đoạn byte (206), không thì không phát được.
async function ranged(r, range) {
  const m = range && r.ok && /bytes=(\d*)-(\d*)/.exec(range);
  if (!m) return r;
  const buf = await r.arrayBuffer(), n = buf.byteLength;
  const a = m[1] ? +m[1] : Math.max(0, n - +m[2]), b = m[1] && m[2] ? Math.min(+m[2], n - 1) : n - 1;
  return new Response(buf.slice(a, b + 1), {status: 206, headers: {'Content-Type': r.headers.get('Content-Type') || 'audio/mpeg',
    'Content-Range': `bytes ${a}-${b}/${n}`, 'Content-Length': String(b - a + 1), 'Accept-Ranges': 'bytes'}});
}

// Dùng ngay bản đã lưu trong máy (nhanh, kể cả khi mất mạng), đồng thời cập nhật ngầm khi có mạng.
// Phiên bản app mới được tải trọn gói khi đổi CACHE ở trên.
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (/\/(audio\/|data\/strokes\/|fonts\/)/.test(url.pathname)) {
    e.respondWith(caches.open(DATA).then(c => c.match(req.url).then(hit => hit ||
      fetch(req.url).then(r => { if (r.ok) c.put(req.url, r.clone()); return r; })))
      .then(r => ranged(r, req.headers.get('range'))));
    return;
  }
  // Chỉ trang chính của app được lấy từ bộ nhớ; mở file khác (vd. tải file) thì để trình duyệt tự xử lý.
  if (req.mode === 'navigate' && !/\/on-tap\/(index\.html)?$/.test(url.pathname)) return;
  const nav = req.mode === 'navigate', key = nav ? './' : req;
  const net = fetch(nav ? req : new Request(req, {cache: 'no-cache'})).then(r => {
    if (r.ok && !r.redirected) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(key, copy)); }
    return r;
  });
  e.waitUntil(net.catch(() => {}));
  e.respondWith((nav ? caches.match('./').then(r => r || caches.match('index.html')) : caches.match(req, {ignoreSearch: true}))
    .then(hit => hit || net).catch(() => Response.error()));
});
