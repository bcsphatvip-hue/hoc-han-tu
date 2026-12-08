// Ôn Lướt: lưu app vào máy để mở được khi không có mạng
const CACHE = 'onluot-v16';
const DATA = 'onluot-data-v1';   // nét viết, âm thanh, font: tải một lần, dùng mãi
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'manifest.webmanifest', 'icon-192.png', 'icon-180.png',
  'data/truyen.json', 'data/np-gt.json', 'data/py-chars.json',
  'data/gt1.json', 'data/gt2.json', 'data/gt3.json', 'data/gt4.json', 'data/gt5.json', 'data/gt6.json',
  'data/hsk1.json', 'data/hsk2.json', 'data/hsk3.json', 'data/hsk4.json', 'data/hsk5.json', 'data/hsk6.json',
  '../lib/hanzi-writer.min.js', '../content-grammar.js',
  '../data/chars.txt', '../data/bothu.txt', '../data/hanviet.txt', '../data/audio.txt'];

// Tải từng file riêng: một file lỗi không làm hỏng cả bộ nhớ đệm. Mạng chập chờn đúng lúc cài bản mới
// thì giữ bản cũ của file đó (nếu có), để khi mất mạng app vẫn mở được; lần mở sau sẽ tự cập nhật ngầm.
const old = f => caches.keys().then(ks => ks.filter(k => /^onluot-v\d+$/.test(k) && k !== CACHE)
  .reduce((p, k) => p.then(r => r || caches.open(k).then(c => c.match(f))), Promise.resolve()));
// Chỉ lưu bản thật: bỏ trang chuyển hướng / trang HTML lạ (vd. trang đăng nhập Wi‑Fi công cộng trả về thay cho file).
const good = (r, f) => r.ok && !r.redirected && (/(\/|\.html)$/.test(f) || !/text\/html/i.test(r.headers.get('Content-Type') || ''));
const save = (c, f) => fetch(new Request(f, {cache: 'reload'})).then(r => { if (!good(r, f)) throw 0; return c.put(f, r); })
  .catch(() => old(f).then(r => r && c.put(f, r))).catch(() => {});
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
  if (a > b) return new Response(null, {status: 416, headers: {'Content-Range': `bytes */${n}`}});
  return new Response(buf.slice(a, b + 1), {status: 206, headers: {'Content-Type': r.headers.get('Content-Type') || 'audio/mpeg',
    'Content-Range': `bytes ${a}-${b}/${n}`, 'Content-Length': String(b - a + 1), 'Accept-Ranges': 'bytes'}});
}

// Dùng ngay bản đã lưu trong máy (nhanh, kể cả khi mất mạng), đồng thời cập nhật ngầm khi có mạng.
// Phiên bản app mới được tải trọn gói khi đổi CACHE ở trên.
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (/\/(audio\/|data\/strokes\/|fonts\/)/.test(url.pathname)) {
    e.respondWith(caches.open(DATA).then(c => c.match(req.url).then(hit => hit && good(hit, url.pathname) ? hit :
      fetch(req.url).then(r => { if (good(r, url.pathname)) c.put(req.url, r.clone()); return r; })))
      .then(r => ranged(r, req.headers.get('range'))));
    return;
  }
  // Chỉ trang chính của app được lấy từ bộ nhớ; mở file khác (vd. tải file) thì để trình duyệt tự xử lý.
  if (req.mode === 'navigate' && !/\/on-tap\/(index\.html)?$/.test(url.pathname)) return;
  const nav = req.mode === 'navigate', key = nav ? './' : req;
  const net = fetch(nav ? req : new Request(req, {cache: 'no-cache'})).then(r => {
    if (good(r, url.pathname)) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(key, copy)); }
    return r;
  });
  e.waitUntil(net.catch(() => {}));
  // Chỉ tìm trong bộ nhớ của Ôn Lướt: caches.match() tìm cả bộ nhớ của app Học Hán Tự (cùng tên miền), nơi có thể còn
  // bản cũ của chính các file này (lưu lúc mở Ôn Lướt lần đầu) → kẹt mãi ở bản cũ dù đã có bản mới.
  e.respondWith(caches.open(CACHE).then(c => nav ? c.match('./').then(r => r || c.match('index.html')) : c.match(req, {ignoreSearch: true}))
    .then(hit => hit || net).catch(() => Response.error()));
});
