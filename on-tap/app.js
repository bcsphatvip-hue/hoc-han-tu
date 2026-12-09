/* Ôn Lướt – ôn từ vựng tiếng Trung kiểu danh sách lướt. Không cần máy chủ, dữ liệu học lưu trên máy. */
'use strict';
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const isHan = c => /[㐀-鿿豈-﫿]/.test(c);
const hanSpans = s => [...s].map(c => isHan(c) ? `<span data-c="${c}">${c}</span>` : esc(c)).join('');

/* ---------- Lưu trữ trên máy ---------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem('ol-' + k), r = v ? JSON.parse(v) : d;   // dữ liệu hỏng hoặc sai kiểu: dùng mặc định
    return d === undefined || r !== null && typeof r === typeof d && Array.isArray(r) === Array.isArray(d) ? r : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('ol-' + k, JSON.stringify(v)); } catch { if (!store.full) { store.full = true; alert('Bộ nhớ trình duyệt đã đầy, không lưu được.'); } } }
};
const miss = store.get('miss', {});           // số lần phải bấm "Hiển thị" cho mỗi từ
const scrolls = store.get('scroll', {});
const known = store.get('nho', {});          // từ đã bấm "Nhớ": không hiện lại trong danh sách
let fs = store.get('fs', 30); if (![26, 30, 36, 42].includes(fs)) fs = 30;   // cỡ chữ hỏng thì về mặc định
document.documentElement.style.setProperty('--fs', fs + 'px');

/* ---------- Nhóm từ vựng ---------- */
const GT_COUNT = [0, 344, 517, 397, 421, 630, 784], GT_LESSONS = [0, 15, 15, 10, 10, 13, 13];   // build.py điền số liệu
const khoa = (g, li) => (store.get('khoa', {})[g.id] || [])[li] || '';
const GROUPS = [
  ...[1, 2, 3, 4, 5, 6].map(n => ({id: 'gt' + n, kind: 'gt', name: 'Giáo trình Hán ngữ · Quyển ' + n, short: 'Quyển ' + n, big: n, gram: [0, 1, 2, 3, 3, 4, 4][n],
    count: GT_COUNT[n], lessonsN: GT_LESSONS[n]})),
  ...[1, 2, 3, 4, 5, 6].map(n => ({id: 'hsk' + n, kind: 'hsk', name: 'HSK ' + n + ' (bản 2025)', short: 'HSK ' + n, big: n, gram: n <= 4 ? n : 0,
    count: [0, 300, 197, 491, 990, 1579, 1777][n]}))
];
const group = id => GROUPS.find(g => g.id === id);
const cache = {};
async function lessons(g) {
  if (!cache[g.id]) cache[g.id] = await fetch('data/' + g.id + '.json').then(r => r.json());
  return cache[g.id];
}
async function hskIndex() {   // tra từ trong toàn bộ HSK để tự điền pinyin, nghĩa, ví dụ
  const idx = {};
  for (const n of [6, 5, 4, 3, 2, 1]) for (const l of await lessons(group('hsk' + n))) for (const w of l.w) idx[w.h] = w;
  return idx;
}

/* ---------- Dữ liệu chữ: cấu tạo, bộ thủ, Hán Việt, chuyện nhớ chữ ---------- */
let CH = null;
async function charData() {
  if (CH) return CH;
  const [chars, bothu, hv, story] = await Promise.all([
    fetch('../data/chars.txt').then(r => r.text()), fetch('../data/bothu.txt').then(r => r.text()),
    fetch('../data/hanviet.txt').then(r => r.text()), fetch('data/truyen.json').then(r => r.json())]);
  CH = {c: {}, b: {}, hv: {}, story};
  for (const l of chars.split('\n')) { const f = l.split('\t'); if (f[0]) CH.c[f[0]] = {rad: f[1], dec: f[2], typ: f[3], sem: f[4], pho: f[5]}; }
  for (const l of bothu.split('\n')) { const f = l.split('\t'); if (f[2]) CH.b[f[2]] = {name: f[3], mean: f[4]}; }
  for (const l of hv.split('\n')) { const f = l.split('\t'); if (f[0] && !CH.hv[f[0]]) CH.hv[f[0]] = (f[1] || '').split(',').filter(Boolean).slice(0, 2).join(', '); }
  return CH;
}
const partName = c => { const b = CH.b[c]; if (b) return `bộ ${b.name} – ${b.mean}`; return CH.hv[c] ? CH.hv[c] : ''; };
function autoStory(ch, d) {
  const parts = [...(d.dec || '')].filter(c => !/[⿰-⿻？]/.test(c));
  const nm = c => `${c}${partName(c) ? ' (' + partName(c) + ')' : ''}`;
  if (d.typ === 'h' && d.sem && d.pho) return `Chữ hình thanh: phần ${nm(d.sem)} gợi nghĩa, phần ${nm(d.pho)} gợi cách đọc.`;
  if (d.typ === 'y' && parts.length > 1) return `Chữ hội ý: ghép ${parts.map(nm).join(' + ')} lại để gợi ra nghĩa của chữ.`;
  if (d.typ === 't') return 'Chữ tượng hình: nét chữ vẽ lại hình dáng sự vật.';
  if (parts.length > 1) return `Chữ được ghép từ ${parts.map(nm).join(' + ')}.`;
  return '';
}

/* ---------- Phát âm ---------- */
let AUDIO = null;
// Phát bằng Web Audio, không dùng thẻ <audio>: trên iPhone, sau khi thẻ <audio> phát xong,
// nhận giọng nói có thể "đang nghe" mãi mà không trả chữ.
let actx = null, src = null, sayN = 0;   // sayN: số lượt bấm nghe; bản ghi tải xong muộn của lượt cũ thì bỏ, không phát chồng
// iPhone tắt tiếng Web Audio khi gạt nút im lặng (WebKit 237322): xin phiên âm thanh "phát" để luôn nghe được.
// Trước khi nghe giọng nói thì trả về "auto" (để kiểu "phát" khi đang nghe có thể làm micro không nhận).
const session = t => { try { if (navigator.audioSession && navigator.audioSession.type !== t) navigator.audioSession.type = t; } catch {} };
const audioCtx = () => {
  session('playback');
  // sau khi dùng micro / có cuộc gọi, iPhone có thể để bộ phát ở trạng thái "interrupted" mãi: tạo bộ mới ngay trong lúc bấm
  if (actx && (actx.state === 'closed' || actx.state === 'interrupted')) { try { actx.close(); } catch {} actx = null; }
  if (!actx) { const AC = window.AudioContext || window.webkitAudioContext; if (AC) actx = new AC(); }
  if (actx && actx.state !== 'running') actx.resume().catch(() => {});
  return actx; };
// Dự phòng khi bộ phát Web Audio không chạy được: phát bằng thẻ <audio>
let tag = null;
const playTag = url => new Promise((ok, no) => { if (tag) tag.pause(); tag = new Audio(url); tag.onerror = () => no(0); tag.play().then(ok, no); });
// Danh sách từ có bản ghi: tải sẵn khi mở app để lần bấm đầu đọc máy ngay trong lúc bấm (iPhone chỉ cho đọc khi đang bấm)
let audioP = null;
const audioList = () => audioP || (audioP = fetch('../data/audio.txt').then(r => { if (!r.ok) throw 0; return r.text(); })
  .then(t => AUDIO = new Set(t.split('\n').map(s => s.trim()))).catch(() => { audioP = null; return new Set(); }));   // lỗi mạng: lần sau tải lại
// Dừng mọi tiếng đang phát hoặc đang tải (đổi màn hình, bật micro)
function hush() {
  sayN++; if (src) { try { src.stop(); } catch {} src = null; } if (tag) { tag.pause(); tag = null; }
  if (window.speechSynthesis && (speechSynthesis.speaking || speechSynthesis.pending)) speechSynthesis.cancel();
}
async function say(text) {
  const ctx = audioCtx();   // mở khóa âm thanh ngay trong lúc bấm (yêu cầu của iPhone)
  hush(); const n = sayN;
  const list = AUDIO || await audioList(); if (n !== sayN) return;
  if (!list.has(text)) return tts(text);
  const url = new URL('../audio/' + encodeURIComponent(text) + '.mp3', location.href).href;
  if (!ctx) return playTag(url).catch(() => { if (n === sayN) tts(text); });
  try {
    const buf = await fetch(url).then(r => { if (!r.ok) throw 0; return r.arrayBuffer(); });
    if (n !== sayN) return;
    const ab = await new Promise((ok, no) => ctx.decodeAudioData(buf, ok, () => no('hỏng')));
    if (n !== sayN) return;
    if (ctx.state !== 'running') await Promise.race([ctx.resume().catch(() => {}), wait(400)]);
    if (n !== sayN) return;
    if (ctx.state !== 'running') return playTag(url).catch(() => { if (n === sayN) tts(text); });   // bộ phát vẫn bị khóa: dùng thẻ <audio>
    src = ctx.createBufferSource(); src.buffer = ab; src.connect(ctx.destination); src.start();
  } catch (e) {
    // tệp hỏng (vd. mạng wifi công cộng trả về trang đăng nhập) đã lỡ lưu trong máy: xóa để lần sau tải lại
    if (e === 'hỏng' && window.caches) caches.open('onluot-data-v1').then(c => c.delete(url)).catch(() => {});
    if (n === sayN) tts(text);
  }
}
function tts(text) {
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
  const u = new SpeechSynthesisUtterance(text); u.lang = 'zh-CN'; u.rate = .85;
  const v = speechSynthesis.getVoices().find(v => /zh[-_]CN/i.test(v.lang)); if (v) u.voice = v;
  session('playback');
  if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel();   // gọi cancel khi không cần: iPhone có lúc bỏ luôn câu đọc ngay sau đó
  speechSynthesis.speak(u);
  return u;
}
// Nút 🔊 Nghe cả bài: bấm lần nữa để dừng
function readAloud(btn, text) {
  const off = () => { btn.u = null; btn.classList.remove('on'); btn.textContent = '🔊 Nghe'; };
  if (btn.u) { hush(); return off(); }
  const u = tts(text); if (!u) return;
  btn.u = u; btn.classList.add('on'); btn.textContent = '■ Dừng';
  u.onend = u.onerror = () => { if (btn.u === u) off(); };
}

/* ---------- Điều hướng ---------- */
const view = $('#view'), tabs = $('#tabs');
let navId = 0;
function setTop(title, back) { $('#title').textContent = title; document.title = title === 'Ôn Lướt' ? 'Ôn Lướt – Từ vựng tiếng Trung' : title + ' – Ôn Lướt'; $('#back').hidden = !back; }
$('#back').onclick = () => {
  const p = location.hash.replace(/^#\/?/, '').split('/'), d = p[0] === 'doc' && store.get('docs', []).find(d => d.id === p[1]);
  location.hash = p[0] === 'g' && p.length > 2 && p[2] !== 'tu-vung' ? (p[2] === 'ex' || p[2] === 'ex-ok' ? `#/g/${p[1]}/bai-tap` : p[2] === 'kh' ? `#/g/${p[1]}/bai-doc` : `#/g/${p[1]}`)
    : d ? '#/g/' + d.g + '/bai-doc' : p[0] === 'doc-sua' && group(p[1]) ? (p[2] === 'moi' ? `#/g/${p[1]}/bai-doc` : '#/doc/' + p[2]) : '#/'; };
$('#size').onclick = () => { fs = {26: 30, 30: 36, 36: 42, 42: 26}[fs] || 30; store.set('fs', fs); document.documentElement.style.setProperty('--fs', fs + 'px'); };
let saveScroll = null, updReady = false;
// có bản mới đang chờ: chuyển màn hình là lúc tải lại an toàn — trừ khi bộ nghe giọng nói còn chạy (không được cắt ngang trên iPhone): đợi lần chuyển sau
window.addEventListener('hashchange', () => updReady && !rec ? location.reload() : route());
// Nhớ vị trí cuộn của màn hình đang xem (lấy vị trí ngay lúc cuộn: đổi màn hình trong 300ms vẫn lưu đúng chỗ),
// và lưu ngay khi trang bị tải lại / đóng (vd. tải lại để dùng bản mới).
const keepScroll = () => { if (saveScroll) { scrolls[saveScroll.k] = Math.round(scrollY); store.set('scroll', scrolls); } };
window.addEventListener('scroll', () => { const s = saveScroll; if (s) { clearTimeout(s.t); const y = Math.round(scrollY); s.t = setTimeout(() => { scrolls[s.k] = y; store.set('scroll', scrolls); }, 300); } }, {passive: true});
window.addEventListener('pagehide', keepScroll);

async function route() {
  const id = ++navId; closeSheet(); hush(); saveScroll = null; micStop(true);
  const p = location.hash.replace(/^#\/?/, '').split('/').map(x => { try { return decodeURIComponent(x); } catch { return x; } });
  tabs.hidden = true; view.innerHTML = '';
  ['onclick', 'onpointerdown', 'onpointermove', 'onpointerup', 'onpointercancel', 'onpointerleave', 'oncontextmenu'].forEach(k => view[k] = null);
  try {
    if (p[0] === 'g' && group(p[1])) {
      const g = group(p[1]); const t = ['ex', 'kh', 'ex-ok', 'ngu-phap', 'bai-tap', 'bai-doc'].includes(p[2]) ? p[2] : 'tu-vung';   // tab lạ: về Từ vựng
      if (t === 'ex') return await exercise(g, +p[3], id);
      if (t === 'kh') return await khoaView(g, +p[3], id);
      if (t === 'ex-ok') return await exOkList(g, id);
      setTop(g.short, true); showTabs(g, t);
      if (t === 'tu-vung') return await vocab(g, id);
      if (t === 'ngu-phap') return await grammar(g, id);
      if (t === 'bai-tap') return await exList(g, id);
      if (t === 'bai-doc') return await docList(g, id);
    }
    if (p[0] === 'doc') return docView(p[1]);
    if (p[0] === 'doc-sua') return docEdit(p[1], p[2]);
    home();
  } catch (e) { console.error(e); view.innerHTML = `<p class="note">Không tải được dữ liệu. Kiểm tra mạng rồi mở lại.</p>`; }
}
function showTabs(g, cur) {
  tabs.hidden = false;
  tabs.innerHTML = [['tu-vung', 'Từ vựng'], ['ngu-phap', 'Ngữ pháp'], ['bai-tap', 'Bài tập'], ['bai-doc', 'Bài đọc']]
    .map(([k, n]) => `<button class="${k === cur ? 'on' : ''}" data-k="${k}">${n}</button>`).join('');
  tabs.onclick = e => { const b = e.target.closest('button'); if (b) location.hash = `#/g/${g.id}/${b.dataset.k}`; };
}

/* ---------- Tải phát âm + nét viết để dùng offline ---------- */
let packing = false, packMsg = '';
async function offlinePack() {
  if (packing || !('caches' in window)) return; packing = true;
  const box = () => $('#off'), msg = t => { packMsg = t; if (box()) box().innerHTML = t; };
  // xin trình duyệt giữ lâu dài, không tự xóa gói tải về khi máy thiếu chỗ / lâu không mở
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  let full = false;
  try {
    const list = await fetch('data/offline.json').then(r => r.json());
    const urls = [...list.a.map(w => '../audio/' + encodeURIComponent(w) + '.mp3'), ...list.s.map(c => '../data/strokes/' + encodeURIComponent(c) + '.json')]
      .map(u => new URL(u, location.href).href);
    const c = await caches.open('onluot-data-v1');
    const have = new Set((await c.keys()).map(r => r.url)), todo = urls.filter(u => !have.has(u));
    let done = urls.length - todo.length, fail = 0, i = 0;
    const show = () => msg(`Đang tải về máy… ${Math.floor(done * 100 / urls.length)}% (${done}/${urls.length}). Giữ app mở cho tới khi xong.`);
    show();
    await Promise.all(Array.from({length: 8}, async () => {
      while (i < todo.length && !full) { const u = todo[i++];
        try { const r = await fetch(u); if (r.ok && !r.redirected && !/text\/html/i.test(r.headers.get('Content-Type') || '')) await c.put(u, r); else fail++; } catch (e) { fail++; if (e && e.name === 'QuotaExceededError') full = true; }
        done++; if (done % 25 === 0) show(); }
    }));
    if (full || fail > todo.length / 2) throw 0;
    const d = new Date(); store.set('offline', `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}${fail ? `, thiếu ${fail} tệp` : ''}`);
    msg(`Xong! Phát âm và nét viết đã có trên máy${fail ? ` (thiếu ${fail} tệp, bấm Tải về máy lần nữa khi có mạng)` : ''}.`);
  } catch { msg(full ? 'Máy hết chỗ lưu, chưa tải xong. Xóa bớt ảnh/ứng dụng rồi bấm Thử lại (phần đã tải vẫn giữ). <button class="pill" id="offgo">Thử lại</button>'
    : 'Không tải được. Hãy kết nối mạng rồi thử lại. <button class="pill" id="offgo">Thử lại</button>'); }
  if ($('#offgo')) $('#offgo').onclick = offlinePack;
  packing = false;
}

/* ---------- Trang chủ ---------- */
function home() {
  setTop('Ôn Lướt', false);
  const card = g => { const n = g.count;
    if (!n) return `<div class="card" style="opacity:.45"><span class="big zh">Q${g.big}</span><span class="txt"><b>${esc(g.short)}</b><small>Đang cập nhật</small></span></div>`;
    return `<a class="card" href="#/g/${g.id}"><span class="big zh">${g.kind === 'gt' ? 'Q' + g.big : g.big}</span>
      <span class="txt"><b>${esc(g.short)}</b><small>${g.kind === 'gt' ? g.lessonsN + ' bài · ' : ''}${n} từ</small></span><span class="go">›</span></a>`; };
  view.innerHTML = `
    <div class="sec">Giáo trình Hán ngữ (6 quyển)</div>${GROUPS.filter(g => g.kind === 'gt').map(card).join('')}
    <div class="bar"><label class="pill">Nhập file bài khóa (.json)<input type="file" id="pack" accept=".json,application/json" hidden></label>
      <span class="muted" style="font-size:13px;align-self:center">${Object.keys(store.get('khoa', {})).length ? 'Đã có bài khóa' : 'Chưa nhập bài khóa'}</span></div>
    <div class="sec">HSK 2025</div>${GROUPS.filter(g => g.kind === 'hsk').map(card).join('')}
    <p class="note">Cách học: lướt danh sách, từ nào quên thì bấm <b>Hiển thị</b>. Giữ ngón tay trên một dòng 1 giây để xem câu ví dụ. Chạm vào từng chữ Hán để xem cách viết, bộ thủ và chuyện nhớ chữ.</p>
    <div class="sec">Dùng khi không có mạng</div>
    <div class="note" id="off">${packing ? packMsg : store.get('offline') ? `Đã tải phát âm và nét viết về máy (${esc(store.get('offline'))}). <button class="pill" id="offgo">Tải lại</button>` : 'Tải phát âm và nét viết của toàn bộ từ trong app về máy (khoảng 24 MB, nên dùng Wi‑Fi) để học khi không có mạng. <button class="pill" id="offgo">Tải về máy</button>'}</div>
    ${/iPhone|iPad/.test(navigator.userAgent) && !navigator.standalone ? '<p class="note"><b>Cài Ôn Lướt lên iPhone:</b> trong Safari bấm <b>Chia sẻ</b> → <b>Thêm vào MH chính</b>, bật <b>Mở dưới dạng ứng dụng web</b> → <b>Thêm</b>.</p>' : ''}
    <p class="note" style="text-align:center;font-size:12px">Phiên bản 17 (9/12/2026)</p>`;
  if ($('#offgo')) $('#offgo').onclick = offlinePack;
  $('#pack').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const j = JSON.parse(await f.text()); if (j.type !== 'onluot-baikhoa' || !j.books || typeof j.books !== 'object') throw 0;
      // kiểm tra hết rồi mới lưu: file sai không được làm hỏng tab Bài đọc
      if (!Object.values(j.books).every(b => Array.isArray(b) && b.every(x => !x || typeof x === 'string'))) throw 0;
      const n = Object.values(j.books).reduce((s, b) => s + b.filter(Boolean).length, 0); store.set('khoa', j.books);
      alert(`Đã nhập ${n} bài khóa. Xem trong tab Bài đọc của từng quyển.`); home();
    } catch { alert('File không đúng định dạng của Ôn Lướt.'); }
  };
}

/* ---------- Từ vựng: danh sách lướt ---------- */
let showAll = false, mode = '';   // mode: '' = từ đang học, 'm' = từ hay quên, 'k' = từ đã nhớ
const seen = new Set();
async function vocab(g, id) {
  const ls = await lessons(g); if (id !== navId) return;
  const pick = w => mode === 'k' ? known[w.h] : !known[w.h] && (mode !== 'm' || miss[w.h]);
  const rows = (l, li) => l.w.map((w, wi) => pick(w) ? `
    <div class="row${showAll ? ' open' : ''}" data-l="${li}" data-i="${wi}">
      ${miss[w.h] ? '<i class="miss" title="Đã từng quên"></i>' : ''}
      <div class="main"><div class="w zh">${hanSpans(w.h)}</div><button class="show">Hiển thị</button><button class="nho">${mode === 'k' ? 'Học lại' : 'Nhớ'}</button></div>
      ${showAll ? ansHtml(w) : ''}<i class="hold"></i></div>` : '').join('');
  const cnt = f => ls.reduce((s, l) => s + l.w.filter(f).length, 0);
  const total = cnt(w => !known[w.h]), nMiss = cnt(w => miss[w.h] && !known[w.h]), nKnown = cnt(w => known[w.h]);
  view.innerHTML = `
    <div class="bar"><button class="pill${showAll ? ' on' : ''}" id="all">Hiện hết đáp án</button>
      <button class="pill${mode === 'm' ? ' on' : ''}" id="om">Từ hay quên (<span id="nm">${nMiss}</span>)</button>
      <button class="pill${mode === 'k' ? ' on' : ''}" id="ok">Đã nhớ (<span id="nk">${nKnown}</span>)</button></div>
    <div class="tip">${mode === 'k' ? `${nKnown} từ đã nhớ · Bấm <b>Học lại</b> để đưa từ về danh sách học` : `${total} từ · Bấm <b>Hiển thị</b> khi quên · Bấm <b>Nhớ</b> để ẩn từ đã thuộc · Giữ 1 giây để xem ví dụ · Chạm chữ Hán để xem cấu tạo`}</div>
    ${ls.map((l, li) => { const r = rows(l, li); return r ? `<div class="lesson">${esc(l.t)}</div>${r}<a class="endl" href="#/g/${g.id}/ex/${li}">Làm bài tập ${esc(l.t.split(' · ')[0])} (dịch Việt → Trung) ›</a>` : ''; }).join('')
      || `<p class="note">${mode === 'k' ? 'Chưa có từ nào được đánh dấu đã nhớ.' : mode === 'm' ? 'Chưa có từ nào bạn từng phải bấm Hiển thị.' : 'Bạn đã nhớ hết từ của phần này. Xem lại ở mục Đã nhớ.'}</p>`}`;
  $('#all').onclick = () => { showAll = !showAll; route(); };
  const setMode = m => { mode = mode === m ? '' : m; if (mode) scrolls[g.id + '-' + mode] = 0; route(); };
  $('#om').onclick = () => setMode('m'); $('#ok').onclick = () => setMode('k');
  bindRows(view, (li, wi) => ls[li].w[wi], () => { const nm = $('#nm'); if (nm) nm.textContent = cnt(w => miss[w.h] && !known[w.h]); });   // số từ hay quên cập nhật ngay
  const k = g.id + (mode ? '-' + mode : '');
  requestAnimationFrame(() => { if (id !== navId) return; scrollTo(0, scrolls[k] || 0); saveScroll = {k}; });
}
const ansHtml = w => `<div class="ans"><span class="py" data-say="${esc(w.h)}">${esc(w.p || '')}</span>${w.v ? `<span class="hv">${esc(w.v)}</span>` : ''}
  <div class="m">${esc(w.m || '')}</div></div>`;
const exHtml = w => w.e ? `<div class="ex"><div class="z zh">${hanSpans(w.e[0])}</div><div class="p" data-say="${esc(w.e[0])}">${esc(w.e[1])}</div><div class="v">${esc(w.e[2])}</div></div>`
  : `<div class="ex"><div class="v">Chưa có câu ví dụ cho từ này.</div></div>`;

function bindRows(root, getW, changed = () => {}) {
  let press = null, fired = false;
  const cancel = () => { if (press) { clearTimeout(press.t); press.bar.classList.remove('go'); press = null; } };
  root.onpointerdown = e => {
    fired = false;   // máy không gửi click sau khi giữ lâu: chạm kế tiếp (kể cả nút Hiển thị/Nhớ) vẫn phải chạy
    const row = e.target.closest('.row'); if (!row || e.target.closest('.show, .nho') || e.button > 0) return;
    cancel();
    const bar = $('.hold', row); bar.classList.remove('go'); void bar.offsetWidth; bar.classList.add('go');
    press = {row, bar, x: e.clientX, y: e.clientY, t: setTimeout(() => {
      fired = true; bar.classList.remove('go'); press = null;
      const w = getW(+row.dataset.l, +row.dataset.i), old = $('.ex', row);
      if (old) old.remove(); else $('.hold', row).insertAdjacentHTML('beforebegin', exHtml(w));
      if (navigator.vibrate) navigator.vibrate(15);
    }, 1000)};
  };
  root.onpointermove = e => { if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) cancel(); };
  root.onpointerup = root.onpointercancel = root.onpointerleave = cancel;
  root.oncontextmenu = e => { if (e.target.closest('.row')) e.preventDefault(); };
  root.onclick = e => {
    if (fired) { fired = false; e.preventDefault(); return; }
    const row = e.target.closest('.row'); if (!row) return;
    const w = getW(+row.dataset.l, +row.dataset.i);
    const sp = e.target.closest('[data-say]'); if (sp) return say(sp.dataset.say);
    const c = e.target.closest('span[data-c]'); if (c) return openChar(c.dataset.c, e.target.closest('.ex') ? null : w);
    if (e.target.closest('.nho')) {
      if (known[w.h]) delete known[w.h]; else known[w.h] = Date.now();
      store.set('nho', known); row.remove();
      const nk = $('#nk'); if (nk) nk.textContent = +nk.textContent + (mode === 'k' ? -1 : 1);
      return changed();
    }
    if (e.target.closest('.show')) {
      const a = $('.ans', row);
      if (a) { a.remove(); row.classList.remove('open'); return; }
      $('.main', row).insertAdjacentHTML('afterend', ansHtml(w)); row.classList.add('open');
      if (!seen.has(w.h)) { seen.add(w.h); miss[w.h] = (miss[w.h] || 0) + 1; store.set('miss', miss);
        if (!$('.miss', row)) row.insertAdjacentHTML('afterbegin', '<i class="miss"></i>'); changed(); }
    }
  };
}

/* ---------- Bảng chữ: nét viết, cấu tạo, bộ thủ, chuyện nhớ ---------- */
const sheet = $('#sheet');
let HW = null;   // {box, w}: bảng nét viết dùng chung
function closeSheet() { sheet.hidden = true; $('.sheet-box', sheet).innerHTML = ''; }
$('.sheet-bg', sheet).onclick = closeSheet;
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });
async function openChar(ch, w) {
  const id = navId; await charData(); if (id !== navId) return;   // đã sang màn hình khác trong lúc tải
  const box = $('.sheet-box', sheet); sheet.hidden = false;
  const d = CH.c[ch] || {}, parts = [...(d.dec || '')].filter(c => !/[⿰-⿻？]/.test(c) && c !== ch);
  const typ = {t: 'Tượng hình (vẽ hình sự vật)', y: 'Hội ý (ghép nghĩa)', h: 'Hình thanh (một phần chỉ nghĩa, một phần chỉ âm)'}[d.typ] || '';
  const story = CH.story[ch] || autoStory(ch, d);
  const py1 = w && [...w.h].length === 1 ? w.p : '';
  box.innerHTML = `
    <div class="sh-top"><div class="ch zh">${ch}</div>
      <div class="info"><b>${esc((CH.hv[ch] || '').toUpperCase())}</b> ${py1 ? `<span class="muted">${esc(py1)}</span>` : ''}
        ${d.rad ? `<div class="muted">Bộ thủ: <span class="zh">${d.rad}</span> ${esc(partName(d.rad))}</div>` : ''}</div>
      <button class="close" aria-label="Đóng">×</button></div>
    ${w && [...w.h].length > 1 ? `<div class="chs">${[...w.h].filter(isHan).map(c => `<button class="zh${c === ch ? ' on' : ''}" data-c="${c}">${c}</button>`).join('')}</div>` : ''}
    <div class="stroke"><div class="box" id="hw"></div><p class="muted" id="hw-err" hidden style="padding:10px;font-size:13px;width:150px"></p><div class="btns"><button class="btn" id="hw-play">▶ Xem nét viết</button><button class="btn" id="hw-quiz">✎ Tự viết thử</button></div></div>
    ${parts.length ? `<div class="h3">Cấu tạo</div><div class="parts">${parts.map(c => `<div class="part"><span class="zh">${c}</span>${esc(partName(c))}</div>`).join('')}</div>` : ''}
    ${typ ? `<div class="h3">Loại chữ</div><div>${typ}</div>` : ''}
    ${story ? `<div class="h3">Chuyện nhớ chữ</div><div class="story">${esc(story)}</div>` : ''}
    ${w && w.n ? `<div class="h3">Mẹo nhớ cả từ ${esc(w.h)}</div><div class="story">${esc(w.n)}</div>` : ''}`;
  $('.close', box).onclick = closeSheet;
  box.querySelectorAll('.chs button').forEach(b => b.onclick = () => openChar(b.dataset.c, w));
  box.scrollTop = 0;
  if (!window.HanziWriter) return;
  // Dùng lại một bảng nét viết cho mọi chữ: mỗi HanziWriter gắn sự kiện vào document mà không gỡ được,
  // tạo mới mỗi lần mở bảng chữ sẽ giữ lại bảng cũ trong bộ nhớ.
  if (HW) { $('#hw').replaceWith(HW.box); HW.box.hidden = false; HW.w.setCharacter(ch); }
  else HW = {box: $('#hw'), w: HanziWriter.create('hw', ch, {width: 150, height: 150, padding: 10, showOutline: true, strokeAnimationSpeed: 1, delayBetweenStrokes: 250,
    strokeColor: '#000', outlineColor: '#ddd', drawingColor: '#000', highlightColor: '#888',
    onLoadCharDataError: () => { const e = $('#hw-err'); if (!e) return; HW.box.hidden = true; e.hidden = false;
      e.textContent = navigator.onLine || store.get('offline', '') ? 'Chưa có dữ liệu nét cho chữ này.' : 'Chưa có nét viết của chữ này trên máy (cần mạng, hoặc bấm Tải về máy ở trang chủ).'; },
    charDataLoader: (c, done, err) => fetch('../data/strokes/' + encodeURIComponent(c) + '.json').then(r => { if (!r.ok) throw 0; return r.json(); }).then(done).catch(err)})};
  const hw = HW.w; hw.animateCharacter();
  $('#hw-play').onclick = () => { if (HW.box.hidden) return; hw.cancelQuiz(); hw.showCharacter(); hw.animateCharacter(); };
  $('#hw-quiz').onclick = () => { if (!HW.box.hidden) hw.quiz({showHintAfterMisses: 2}); };
}

/* ---------- Ngữ pháp ---------- */
let NP = null;
async function grammar(g, id) {
  let list, heads = [];
  if (g.kind === 'gt') {
    if (!NP) NP = await fetch('data/np-gt.json').then(r => r.json()).catch(() => null);
    if (id !== navId) return;
    const ls = await lessons(g); if (id !== navId) return;
    list = [];
    (NP && NP[g.id] || []).forEach((ps, li) => { if (ps.length) heads[list.length] = ls[li] ? ls[li].t : ''; ps.forEach(x => list.push({t: x.t, f: x.f, x: x.d, ex: x.e})); });
  } else list = (window.GRAMMAR || []).filter(x => x.lv === g.gram);
  if (!list.length) { view.innerHTML = '<p class="note">Phần ngữ pháp cho nhóm này chưa có.</p>'; return; }
  view.innerHTML = (g.kind === 'gt' ? `<p class="tip">${list.length} điểm ngữ pháp theo từng bài của giáo trình. Bấm vào một điểm để xem cách dùng và ví dụ.</p>` : `<p class="tip">${list.length} điểm ngữ pháp HSK ${g.gram}.</p>`) +
    list.map((x, i) => `${heads[i] ? `<div class="lesson">${esc(heads[i])}</div>` : ''}<div class="g"><button data-i="${i}"><b>${esc(x.t)}</b>${x.f ? `<small class="zh">${esc(x.f)}</small>` : ''}</button></div>`).join('');
  view.onclick = e => {
    const sp = e.target.closest('[data-say]'); if (sp) return say(sp.dataset.say);
    const b = e.target.closest('.g > button'); if (b) { const box = b.parentNode, open = $('.body', box);
      if (open) return open.remove();
      const x = list[+b.dataset.i];
      b.insertAdjacentHTML('afterend', `<div class="body"><p>${esc(x.x)}</p>
        ${x.ex.map(e => `<div class="ex" style="margin:0 0 8px"><div class="z zh">${hanSpans(e[0])}</div>${e[1] ? `<div class="p" data-say="${esc(e[0])}">${esc(e[1])}</div>` : ''}<div class="v">${esc(e[2])}</div></div>`).join('')}</div>`); return; }
    const c = e.target.closest('span[data-c]'); if (c) openChar(c.dataset.c, null);
  };
}

/* ---------- Bài tập: dịch Việt → Trung ---------- */
// Câu hỏi của một bài: mỗi câu ví dụ chỉ hỏi một lần trong cả quyển; từ nào có câu đã hỏi rồi thì hỏi chính từ đó.
// Từ lặp lại ở bài sau (đã hỏi ở bài trước) thì không hỏi lại; câu/từ không có nghĩa tiếng Việt thì bỏ qua.
const EXQ = new WeakMap();
function exQuestions(ls, li) {
  if (!EXQ.has(ls)) {
    const all = [], used = new Set(), asked = new Set();
    for (const l of ls) {
      const out = [], here = new Set();
      for (const w of l.w) {
        let x = w.e && w.e[2] && !used.has(w.e[0]) && !here.has(w.e[0]) && !asked.has(w.e[0]) ? {vi: w.e[2], zh: w.e[0], py: w.e[1], kind: 'câu'} : {vi: w.m, zh: w.h, py: w.p, kind: 'từ'};
        if (!x.vi || here.has(x.zh) || asked.has(x.zh)) continue;
        here.add(x.zh); out.push(x);
      }
      for (const w of l.w) if (w.e) used.add(w.e[0]);
      for (const x of out) asked.add(x.zh);
      all.push(out);
    }
    EXQ.set(ls, all);
  }
  return EXQ.get(ls)[li] || [];
}
const exOk = () => store.get('exok', {});          // câu đã làm đúng: {"gt1:câu chữ Hán": ngày}
const okKey = (g, zh) => g.id + ':' + zh;

async function exList(g, id) {
  const ls = await lessons(g); if (id !== navId) return;
  const done = store.get('ex', {}), ok = exOk(), errs = store.get('exerr', {});
  const nOk = ls.reduce((n, l, i) => n + exQuestions(ls, i).filter(x => ok[okKey(g, x.zh)]).length, 0);   // chỉ đếm câu còn trong bài (khớp với trang Đã đúng)
  const top = Object.entries(errs).sort((a, b) => b[1] - a[1]).slice(0, 3).filter(e => ERR_TIP[e[0]]);
  view.innerHTML = `<p class="tip">Đọc câu tiếng Việt, gõ câu tiếng Trung (bàn phím tiếng Trung giản thể, kiểu Pinyin) rồi bấm Kiểm tra. App chỉ ra chỗ sai, giải thích ngữ pháp trong câu. Câu đúng được cất vào mục Đã đúng và không hỏi lại.</p>
    ${top.length ? `<div class="note"><b>Lỗi bạn hay mắc:</b><br>${top.map(e => `• ${ERR_TIP[e[0]]} <span class="muted">(${e[1]} lần)</span>`).join('<br>')}</div>` : ''}
    <div class="bar"><a class="pill" href="#/g/${g.id}/ex-ok">Đã đúng (${nOk})</a></div>` +
    ls.map((l, i) => { const qs = exQuestions(ls, i), left = qs.filter(x => !ok[okKey(g, x.zh)]).length, r = done[g.id + ':' + i];
      return `<a class="card" href="#/g/${g.id}/ex/${i}"><span class="txt"><b>${esc(l.t)}</b><small>${left ? `còn ${left}/${qs.length} câu` : 'Đã đúng hết ✓'}${r ? ' · lần trước đúng ' + r : ''}</small></span><span class="go">›</span></a>`; }).join('');
}
async function exOkList(g, id) {
  const ls = await lessons(g); if (id !== navId) return;
  setTop(g.short + ' · Đã đúng', true); tabs.hidden = true;
  const ok = exOk(), rows = [];
  ls.forEach((l, i) => exQuestions(ls, i).forEach(x => { if (ok[okKey(g, x.zh)]) rows.push({...x, t: l.t.split(' · ')[0]}); }));
  view.innerHTML = `<p class="tip">${rows.length} câu bạn đã dịch đúng. Bấm Làm lại để đưa câu về bài tập.</p>` + (rows.map((x, n) => `
    <div class="row" style="padding:10px 16px"><div class="muted" style="font-size:13px">${esc(x.t)} · ${esc(x.vi)}</div>
      <div style="display:flex;align-items:center;gap:8px"><div class="zh" style="flex:1;font-size:22px">${hanSpans(x.zh)}</div><button class="nho" data-n="${n}">Làm lại</button></div></div>`).join('')
    || '<p class="note">Chưa có câu nào.</p>');
  view.onclick = e => {
    const b = e.target.closest('[data-n]'); if (b) { const o = exOk(); delete o[okKey(g, rows[+b.dataset.n].zh)]; store.set('exok', o); b.closest('.row').remove(); return; }
    const c = e.target.closest('span[data-c]'); if (c) openChar(c.dataset.c, null);
  };
}

/* ---- Nói thay vì gõ: nhận giọng nói tiếng Trung, so theo pinyin để không bắt lỗi oan chữ đồng âm ---- */
let PYC = null;
const loadPYC = async () => PYC || (PYC = await fetch('data/py-chars.json').then(r => r.json()).catch(() => ({})));
// 0 = khác âm, 1 = cùng âm (không tính thanh điệu), 2 = gần âm (lỗi người Việt hay gặp: z/zh, c/ch, s/sh, -n/-ng)
const near = y => y.replace(/^([zcs])h/, '$1').replace(/ng$/, 'n');
function soundCmp(a, b) {
  if (a === b) return 1;
  const A = PYC && PYC[a], B = PYC && PYC[b]; if (!A || !B) return 0;
  const x = A.split(' '), y = B.split(' ');
  if (x.some(t => y.includes(t))) return 1;
  const ny = y.map(near); return x.some(t => ny.includes(near(t))) ? 2 : 0;
}
const sameSound = (a, b) => soundCmp(a, b) > 0;
// Máy nghe có thể trả về số (18, 601, 2个, 100块): đổi sang chữ Hán, chọn cách đọc có trong đáp án
const DIG = '零一二三四五六七八九';
const read4 = n => { const s = String(n); let out = '', z = false;
  [...s].forEach((c, k) => { if (c === '0') return z = true; if (z) { out += '零'; z = false; } out += DIG[c] + ['', '十', '百', '千'][s.length - 1 - k]; }); return out; };
const readNum = n => (n < 10 ? DIG[n] : n < 1e4 ? read4(n) : read4(Math.floor(n / 1e4)) + '万' + (n % 1e4 ? (n % 1e4 < 1000 ? '零' : '') + read4(n % 1e4) : '')).replace(/^一十/, '十');
function numZh(t, ans) {
  return t.replace(/\d+/g, d => { if ((ans.match(/\d+/g) || []).includes(d)) return d;
    const n = +d, digits = [...d].map(c => DIG[c]).join('');
    if (d.length > 1 && d[0] === '0' || d.length > 8) return digits;
    const r = readNum(n), opts = [r, r.replace(/^二(?=[百千万]|$)/, '两'), r.replace(/([百千])([一二三四五六七八九])十$/, '$1$2'), digits];
    return opts.find(o => ans.includes(o)) || (n >= 100 ? digits : r); });
}
// Thay chữ máy nghe ra bằng chữ của đáp án khi hai chữ cùng âm (他/她, 在/再…) hoặc gần âm, giữ nguyên chỗ khác.
// Chữ nghe ra vốn có trong đáp án thì không đổi theo âm gần (nói 四十 cho đáp án 十四 là sai, không phải đọc gần đúng).
function fixHomophones(heard, ans) {
  heard = numZh(heard, ans);
  const A = [...heard], B = [...ans], n = A.length, m = B.length, L = Array.from({length: n + 1}, () => new Array(m + 1).fill(0));
  const inAns = new Set(B), cmp = (a, b) => { const k = soundCmp(a, b); return k === 2 && inAns.has(a) ? 0 : k; };
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = cmp(A[i], B[j]) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  let i = 0, j = 0, out = '', fixed = [], nearly = [];
  while (i < n && j < m) {
    const k = cmp(A[i], B[j]);
    if (k) { if (A[i] !== B[j]) (k === 1 ? fixed : nearly).push([A[i], B[j]]); out += B[j]; i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) { out += A[i]; i++; } else j++;
  }
  return {text: out + A.slice(i).join(''), fixed, nearly, score: L[0][0] / Math.max(m, 1)};
}
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
/* iPhone có lỗi (WebKit 321436): nếu một lượt nghe bị cắt ngang bằng stop()/abort() thì mọi lượt sau
   "điếc" (micro bật nhưng không ra chữ) cho tới khi tắt hẳn app. Cách duy nhất được xác nhận chạy lặp lại:
   trước mỗi lượt đọc một câu nhắc ngắn bằng giọng máy, mở bộ nghe mới 0,4 giây sau khi câu nhắc xong,
   và để bộ nghe TỰ kết thúc (không bao giờ cắt). Vì vậy:
   - nghe cho tới khi bạn nói xong cả câu (iPhone tự dừng khi bạn ngừng nói), chữ chỉ được điền vào ô;
     bạn xem lại, sửa nếu cần rồi tự bấm Kiểm tra. Bấm "Xong" chỉ dừng hiển thị, bộ nghe tự tắt sau;
   - lần bấm 🎤 sau chờ bộ nghe cũ tắt xong mới mở bộ mới. */
let rec = null, recEnd = Promise.resolve(), busy = false;
const wait = ms => new Promise(r => setTimeout(r, ms));
function cue() {
  return new Promise(res => {
    if (!('speechSynthesis' in window) || !window.SpeechSynthesisUtterance) return res();
    const vs = speechSynthesis.getVoices(), vi = vs.find(v => /^vi/i.test(v.lang)), zh = vs.find(v => /zh[-_]CN/i.test(v.lang));
    const u = new SpeechSynthesisUtterance(vi || !zh ? 'Mời bạn đọc' : '请说');
    u.lang = vi || !zh ? 'vi-VN' : 'zh-CN'; if (vi || zh) u.voice = vi || zh; u.rate = 1.1;
    let ok = false; const go = () => { if (ok) return; ok = true; clearTimeout(t); setTimeout(res, 400); };
    const t = setTimeout(go, 3000);   // câu nhắc không báo xong: vẫn tiếp tục
    u.onend = go; u.onerror = go;
    if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel();
    speechSynthesis.speak(u);
  });
}
// Giống nhau theo âm (LCS, chữ cùng/gần âm coi như giống) — để phân biệt máy "sửa lại chữ" với "bắt đầu câu mới"
const slcs = (a, b) => { const A = [...a], B = [...b]; let p = new Array(B.length + 1).fill(0);
  for (const x of A) { const q = [0]; B.forEach((y, j) => q.push(sameSound(x, y) ? p[j] + 1 : Math.max(p[j + 1], q[j]))); p = q; } return p[B.length]; };
const nch = s => [...s].length;
// Câu mới c vẫn là bản sửa của câu cũ p: giữ được ít nhất 2/3 số chữ (theo âm), hoặc đang nói liền mạch và câu không ngắn đi.
// Sau khi ngừng thì bản sửa phải bắt đầu cùng âm với câu cũ: câu mới chỉ na ná âm (喜欢→西方, 丹尼丝→你是什, 这不是→药这是) là câu nói tiếp.
const alike = (p, c, slow) => (!slow || sameSound([...p][0], [...c][0])) && slcs(p, c) >= nch(p) - Math.floor(nch(p) / 3) || (!slow && nch(c) >= nch(p));
// Máy trả lại cả câu đã giữ ở đầu (gộp kết quả): t bắt đầu bằng đúng các âm của kept, hoặc t gần như là kept + chữ đang hiện
const covers = (kept, t, shown) => { const K = [...kept], T = [...t], ks = kept + shown; return K.length > 0 && T.length > K.length &&
  (K.every((c, i) => sameSound(c, T[i])) || slcs(ks, t) >= nch(ks) - Math.floor(nch(ks) / 4)); };
const headSame = (a, b) => { const A = [...a], B = [...b]; let k = 0; while (k < A.length && A[k] === B[k]) k++; return k; };
let micStop = () => {};   // dừng hiển thị lượt nghe đang chạy (true = im lặng, không ghi gì vào ô)
async function listen(ans, btn, onText, onFail, onPartial, onStatus) {
  if (!SR) return onFail('no');
  if (busy) return; busy = true;
  loadPYC(); hush(); session('auto');
  let best = null, live = true, started = false, heard = false, cap = 0, dog = 0, kept = '', prev = [], shown = '', lastAt = 0, lastTop = '';
  const status = t => onStatus && onStatus(t);
  // Kết thúc phần hiển thị (không đụng tới bộ nghe: để nó tự tắt)
  const finish = quiet => {
    if (!live) return; live = false; busy = false; clearTimeout(cap); clearTimeout(dog);
    if (quiet === true) return;
    if (!started) return onFail('cancel');
    if (best && best.raw) onText(best.text, best.raw); else onFail(heard ? 'no-speech' : 'stuck');
  };
  micStop = finish;
  btn.classList.add('rec'); btn.textContent = '● Chờ một chút…'; btn.onclick = finish;
  if (rec) {   // bộ nghe lần trước chưa tự tắt: chờ (tối đa 20 giây), quá lâu mới buộc tắt
    status('Đang chờ micro lần trước tắt…');
    await Promise.race([recEnd, wait(20000)]);
    if (rec) { try { rec.abort(); } catch {} rec = null; }
    if (!live) return;
  }
  status('Nghe câu nhắc, rồi đọc câu tiếng Trung');
  await cue(); if (!live) return;
  const r = new SR(); r.lang = 'zh-CN'; r.interimResults = true; r.maxAlternatives = 5; r.continuous = false;
  let kill = 0;
  rec = r; recEnd = new Promise(res => { r.onend = () => { clearTimeout(kill); if (rec === r) rec = null; res(); finish(); }; });
  r.onaudiostart = () => { heard = true; clearTimeout(dog); if (live) status('Đang nghe… hãy đọc câu tiếng Trung'); };
  r.onspeechstart = () => { if (live) status('Đã nghe thấy giọng nói…'); };
  r.onresult = e => {
    if (!live) return; heard = true;
    // ghép mọi đoạn đã nghe; với đoạn cuối thử cả 5 cách nghe và chọn cách giống đáp án nhất (theo âm)
    const head = [...e.results].slice(0, -1).map(x => x[0].transcript).join(''), last = e.results[e.results.length - 1];
    // iPhone có lúc trả về cả câu trong đoạn cuối: khi đó không ghép thêm phần đầu kẻo bị lặp
    const cands = [...last].map(x => norm(x.transcript.includes(head) ? x.transcript : head + x.transcript)).filter(Boolean);
    if (!cands.length) return;
    // Ngừng nói: tính từ lúc chữ đổi lần cuối (lúc ngừng máy hay gửi lại y nguyên chữ cũ). Kết quả cuối (isFinal)
    // thường đến muộn sau khi ngừng và chỉ sửa chữ đang hiện, nên không coi là ngừng.
    const now = Date.now(), slow = !last.isFinal && now - lastAt > 1000;
    if (cands[0] !== lastTop) { lastAt = now; lastTop = cands[0]; }
    // phần mới sau chữ đã giữ (nếu máy trả lại cả câu trước ở đầu thì bỏ phần đó đi, kẻo lặp)
    const tails = () => cands.map(t => covers(kept, t, shown) ? [...t].slice(nch(kept)).join('') : t);
    // Ngừng một lúc rồi nói tiếp: iPhone có lúc bắt đầu lại từ đầu và bỏ mất câu trước. Khi chữ mới không phải
    // bản sửa của chữ đang hiện (khác âm nhiều, hoặc ngắn lại hẳn) thì giữ chữ đang hiện và nối câu mới vào sau.
    if (prev.length && !tails().some(c => prev.some(p => alike(p, c, slow)))) kept += shown;
    const ts = tails();
    // điểm bằng nhau: chọn cách nghe khớp phần đầu đáp án dài hơn
    const scored = ts.map(t => ({...fixHomophones(kept + t, ans), raw: kept + t, tail: t})).map(x => ({...x, head: headSame(x.text, ans)}))
      .sort((a, b) => b.score - a.score || b.head - a.head);
    best = scored[0]; shown = best.tail; prev = [...new Set([shown, ts[0]])];
    if (onPartial) onPartial(best.text);
  };
  r.onerror = e => {
    if (!live || ['no-speech', 'aborted'].includes(e.error)) return;
    live = false; busy = false; clearTimeout(cap); clearTimeout(dog); onFail(e.error);
  };
  btn.textContent = '● Đang nghe… bấm khi nói xong';
  try { r.start(); started = true; }
  catch { rec = null; live = false; busy = false; return onFail('no'); }
  cap = setTimeout(finish, 20000);
  dog = setTimeout(() => { if (!heard && !best) finish(); }, 5000);   // micro không phản hồi: báo cách khác
  kill = setTimeout(() => { if (rec === r) { try { r.abort(); } catch {} } }, 30000);   // chốt cuối, gần như không xảy ra
}
const MIC_HELP = {
  'no': 'Máy này chưa cho app dùng nhận giọng nói. Cách thay thế: bấm vào ô trả lời, chuyển sang bàn phím tiếng Trung (简体拼音) rồi bấm biểu tượng 🎤 trên bàn phím để đọc.',
  'not-allowed': 'Bạn chưa cho phép dùng micro. Vào Cài đặt → Safari (hoặc Quyền riêng tư → Micro / Nhận dạng giọng nói) để bật, hoặc dùng 🎤 trên bàn phím tiếng Trung.',
  'service-not-allowed': 'iPhone chặn nhận giọng nói trong app ở màn hình chính. Hãy dùng 🎤 trên bàn phím tiếng Trung (简体拼音), kết quả cũng như vậy.',
  'network': 'Cần có mạng để nhận giọng nói. Kết nối mạng rồi thử lại.',
  'no-speech': 'Chưa nghe thấy gì. Bấm 🎤 và đọc to, rõ hơn nhé.',
  'stuck': 'Micro của iPhone chưa phản hồi. Bấm 🎤 Nói lại. Nếu vẫn không được: vuốt tắt hẳn app (vuốt lên từ đáy màn hình, đẩy app lên) rồi mở lại. Hoặc bấm vào ô trả lời, chuyển sang bàn phím tiếng Trung (简体拼音) và bấm 🎤 trên bàn phím; đọc xong bấm Kiểm tra.',
  'cancel': '',
  'audio-capture': 'Không mở được micro (có thể app khác đang dùng). Đóng app đó rồi thử lại.',
  'language-not-supported': 'Máy chưa hỗ trợ nhận giọng nói tiếng Trung. Vào Cài đặt → Siri, bật Siri, rồi thử lại; hoặc dùng 🎤 trên bàn phím tiếng Trung.'
};

// bỏ dấu câu, khoảng trắng; số/chữ La-tinh toàn khổ (１８) đổi về thường
const norm = s => s.replace(/[０-９Ａ-Ｚａ-ｚ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/[\s，。！？、,.!?;；:："“”'‘’—\-…《》()（）「」『』〈〉【】～~·]/g, '');
// đúng khi giống hệt đáp án, kể cả khi viết số bằng chữ số (18 ↔ 十八, 601 ↔ 六零一)
const sameAns = (typed, ans) => !!typed && (typed === ans || numZh(typed, ans) === ans || numZh(typed, '') === numZh(ans, ''));
// So từng chữ (LCS): đánh dấu chữ đúng / thiếu / thừa.
function diffChars(a, b) {   // a = bài làm, b = đáp án
  const A = [...a], B = [...b], n = A.length, m = B.length, L = Array.from({length: n + 1}, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const ops = []; let i = 0, j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && A[i] === B[j]) { ops.push(['=', A[i]]); i++; j++; }
    else if (j < m && (i >= n || L[i][j + 1] >= L[i + 1][j])) { ops.push(['+', B[j]]); j++; }   // thiếu trong bài làm
    else { ops.push(['-', A[i]]); i++; }                                                      // thừa trong bài làm
  }
  return ops;
}
const MW = '个本张件杯口位条辆双块只家把节层次遍趟岁斤瓶碗套首部支台座封种些';
const ERR_TIP = {
  '了': 'Thiếu 了: việc đã xảy ra/đã xong (V + 了) hoặc tình huống đã thay đổi (cuối câu + 了).',
  '吗': 'Thiếu 吗: câu hỏi có/không cần 吗 ở cuối câu.',
  '呢': 'Thiếu 呢: hỏi "còn … thì sao?" hoặc nhấn mạnh việc đang diễn ra.',
  '吧': 'Thiếu 吧: đề nghị, rủ rê, hoặc phỏng đoán cần xác nhận.',
  '的': 'Thiếu 的: định ngữ/sở hữu đứng trước danh từ cần 的 (我的书), hoặc cấu trúc 是…的.',
  '得': 'Thiếu 得: bổ ngữ trạng thái/khả năng là "động từ + 得 + …" (说得很好).',
  '地': 'Thiếu 地: trạng ngữ miêu tả cách làm đứng trước động từ cần 地 (高兴地说).',
  '过': 'Thiếu 过: nói từng trải qua việc gì dùng V + 过.',
  '着': 'Thiếu 着: trạng thái đang kéo dài dùng V + 着.',
  '很': 'Thiếu 很: tính từ làm vị ngữ thường cần 很 phía trước (我很忙).',
  '都': 'Thiếu 都: "đều/tất cả" đặt trước động từ, sau chủ ngữ.',
  '也': 'Thiếu 也: "cũng" đặt trước động từ, sau chủ ngữ.',
  '不': 'Thiếu 不: phủ định hiện tại/tương lai/thói quen dùng 不 trước động từ.',
  '没': 'Thiếu 没: phủ định việc đã xảy ra hoặc 有 dùng 没 (没去, 没有).',
  '在': 'Thiếu 在: chỉ nơi chốn "在 + nơi + V" hoặc việc đang làm "在 + V".',
  '是': 'Thiếu 是: "A là B" với B là danh từ cần 是.',
  '把': 'Thiếu 把: câu chữ 把 "S + 把 + vật + V + kết quả".',
  '被': 'Thiếu 被: câu bị động "S + 被 + người + V + …".',
  '比': 'Thiếu 比: so sánh hơn "A 比 B + tính từ".',
  '给': 'Thiếu 给: "cho ai" dùng 给 + người + V.',
  '跟': 'Thiếu 跟: "cùng/với ai" dùng 跟 + người.',
  'MW': 'Thiếu lượng từ: giữa số đếm/这/那/几 và danh từ phải có lượng từ (一个人, 两本书).',
  '+是': 'Thừa 是: tính từ làm vị ngữ không dùng 是 (sai: 我是忙 → đúng: 我很忙).',
  '+了': 'Thừa 了: câu phủ định với 没 hoặc việc chưa xảy ra không dùng 了.',
  'order': 'Đủ chữ nhưng sai trật tự: nhớ thứ tự "Chủ ngữ + Thời gian + Nơi chốn + Động từ + Tân ngữ", định ngữ đứng trước danh từ.',
  'sub': 'Viết nhầm chữ: so lại các chữ đánh dấu đỏ, xem cấu tạo chữ để nhớ.'
};
function analyse(typed, ans) {
  const ops = diffChars(typed, ans), miss = ops.filter(o => o[0] === '+').map(o => o[1]), extra = ops.filter(o => o[0] === '-').map(o => o[1]);
  const notes = [], keys = [];
  const sameSet = [...typed].sort().join('') === [...ans].sort().join('');
  if (sameSet) { notes.push(ERR_TIP.order); keys.push('order'); }
  else {
    // chữ viết nhầm: trong mỗi đoạn sai liền nhau, chữ thừa thứ k ghép với chữ thiếu thứ k
    const subs = [];
    for (let k = 0; k < ops.length;) {
      if (ops[k][0] === '=') { k++; continue; }
      const run = []; while (k < ops.length && ops[k][0] !== '=') run.push(ops[k++]);
      const wr = run.filter(o => o[0] === '-'), ri = run.filter(o => o[0] === '+');
      for (let t = 0; t < Math.min(wr.length, ri.length); t++) subs.push([wr[t][1], ri[t][1]]);
    }
    let nSub = 0;
    for (const [wr, ri] of subs) {
      if (wr === '是' && !ans.includes('是')) { notes.push(ERR_TIP['+是']); keys.push('+是'); miss.splice(miss.indexOf(ri), 1); extra.splice(extra.indexOf(wr), 1); continue; }
      const hv1 = CH && CH.hv[wr], hv2 = CH && CH.hv[ri], d1 = CH && CH.c[wr], d2 = CH && CH.c[ri];
      let why = '';
      if (hv1 && hv2 && hv1.split(', ')[0] === hv2.split(', ')[0]) why = ` (hai chữ cùng âm Hán Việt "${hv2.split(', ')[0]}", dễ nhầm)`;
      else if (d1 && d2 && d1.rad && d1.rad === d2.rad) why = ` (cùng bộ ${d1.rad}, mặt chữ gần giống)`;
      nSub++; notes.push(`Viết <span class="zh bad">${esc(wr)}</span> thay cho <span class="zh good">${esc(ri)}</span>${hv2 ? ` (${esc(hv2.toUpperCase())})` : ''}${why}.`);
      miss.splice(miss.indexOf(ri), 1); extra.splice(extra.indexOf(wr), 1);
    }
    if (nSub) keys.push('sub');
    for (const c of miss) if (ERR_TIP[c]) { notes.push(ERR_TIP[c]); keys.push(c); } else if (MW.includes(c)) { notes.push(ERR_TIP.MW + ` Ở đây là <span class="zh">${c}</span>.`); keys.push('MW'); }
    const otherMiss = miss.filter(c => !ERR_TIP[c] && !MW.includes(c));
    if (otherMiss.length) {   // gom các chữ thiếu liền nhau thành cụm từ
      const left = [...otherMiss], runs = []; let cur = '';
      for (const o of ops) { const k = o[0] === '+' ? left.indexOf(o[1]) : -1; if (k >= 0) { cur += o[1]; left.splice(k, 1); } else if (cur) { runs.push(cur); cur = ''; } }
      if (cur) runs.push(cur);
      notes.push(`Còn thiếu: <span class="zh good">${esc(runs.join(' · '))}</span>.`);
    }
    if (extra.includes('是') && !ans.includes('是')) { notes.push(ERR_TIP['+是']); keys.push('+是'); }
    else if (extra.includes('了') && !ans.includes('了')) { notes.push(ERR_TIP['+了']); keys.push('+了'); }
    const otherExtra = extra.filter(c => !(c === '是' && !ans.includes('是')) && !(c === '了' && !ans.includes('了')));
    if (otherExtra.length) notes.push(`Thừa: <span class="zh">${esc(otherExtra.join(' '))}</span>.`);
  }
  const mark = (want) => ops.filter(o => o[0] === '=' || o[0] === want).map(o => o[0] === '=' ? esc(o[1]) : `<span class="${want === '+' ? 'good' : 'bad'}">${esc(o[1])}</span>`).join('');
  return {notes, keys, mine: mark('-'), right: mark('+')};
}

// Từ vựng & ngữ pháp có trong câu đáp án
const STOPG = /句|补语|表达|词组|动词|形容词|名词|代词|状语|定语|语序|重叠|变调|声调|音节|轻声|拼音|称数|序数|概数|号码|疑问|方位词|数量|时间|人民币|姓名|单位|读法|进行|完成|持续|存在|可能|结果|趋向|经历|变化|比较|被动/;
const MANUAL = {'比字句': ['比'], '被字句': ['被'], '是…的': ['是', '的'], '“有”字句': ['有']};
let GMARK = null;
function grammarMarks(g) {
  const src = [];
  if (g.kind === 'gt' && NP && NP[g.id]) NP[g.id].forEach((ps, li) => ps.forEach(x => src.push({li, t: x.t, f: x.f, d: x.d, e: x.e})));
  (window.GRAMMAR || []).forEach(x => src.push({li: 999, t: x.t, f: x.f, d: x.x, e: x.ex}));
  for (const x of src) {
    const head = x.t.split(/\s(?=[A-Za-zÀ-ỹĐđ])/)[0];
    let parts = [];
    const q = [...x.t.matchAll(/[“"]([^”"]+)[”"]/g)].map(m => m[1]);
    if (MANUAL[head]) parts = MANUAL[head];
    else if (q.length) parts = q.flatMap(s => s.split(/…+|\.\.\./)).filter(Boolean);
    else parts = (head.match(/[一-鿿…]+/g) || []).filter(s => !STOPG.test(s)).flatMap(s => s.split(/…+/)).filter(s => s && s.length <= 4);
    x.mk = parts.filter(s => /^[一-鿿]+$/.test(s));
  }
  return src.filter(x => x.mk.length);
}
function grammarIn(g, li, zh) {
  if (!GMARK || GMARK.g !== g.id) { const dict = new Set(); (cache[g.id] || []).forEach(l => l.w.forEach(w => dict.add(w.h))); GMARK = {g: g.id, list: grammarMarks(g), dict}; }
  // mẫu chỉ có một chữ (会, 过, 行…) mà mọi chỗ chữ đó đều nằm trong một từ nhiều chữ (开会, 难过, 银行) thì không phải ngữ pháp đó
  const s = [...zh], inWord = [];
  for (let i = 0; i < s.length;) { let n = Math.min(4, s.length - i); while (n > 1 && !GMARK.dict.has(s.slice(i, i + n).join(''))) n--; if (n > 1) s.slice(i, i + n).forEach((_, k) => inWord[i + k] = s.slice(i, i + n).join('')); i += n; }
  const partOfWord = x => x.mk.length === 1 && x.mk[0].length === 1 && !/变调/.test(x.t) &&
    s.every((c, k) => c !== x.mk[0] || inWord[k] && !x.t.includes(inWord[k]) && !(k && x.t.includes(s[k - 1] + c)) && !(k + 1 < s.length && x.t.includes(c + s[k + 1])));
  const hit = GMARK.list.filter(x => { let at = 0; return x.mk.every(m => { const k = zh.indexOf(m, at); if (k < 0) return false; at = k + m.length; return true; }) && !partOfWord(x); });
  const score = x => (x.li === li ? 0 : x.li < li ? 1 : 2) * 100 - x.mk.join('').length;
  const seen = new Set();
  return hit.sort((a, b) => score(a) - score(b)).filter(x => { const k = x.mk.join('+'); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 3);
}
function wordsIn(ls, zh) {
  const dict = {}; for (const l of ls) for (const w of l.w) if (!dict[w.h]) dict[w.h] = w;
  const out = [], s = [...zh];
  for (let i = 0; i < s.length;) {
    let hit = null;
    for (let n = Math.min(4, s.length - i); n >= 1; n--) { const t = s.slice(i, i + n).join(''); if (dict[t]) { hit = dict[t]; break; } }
    if (hit) { if (!out.includes(hit)) out.push(hit); i += [...hit.h].length; } else i++;
  }
  return out;
}

async function exercise(g, li, id) {
  const ls = await lessons(g); if (id !== navId) return;
  if (g.kind === 'gt' && !NP) NP = await fetch('data/np-gt.json').then(r => r.json()).catch(() => null);
  await charData().catch(() => {}); if (id !== navId) return;
  const l = ls[li]; if (!l) { location.hash = '#/g/' + g.id + '/bai-tap'; return; }
  setTop(l.t.split(' · ')[0] + ' · Bài tập', true); tabs.hidden = true;
  const ok0 = exOk(), q = exQuestions(ls, li).filter(x => !ok0[okKey(g, x.zh)]);
  let i = 0, right = 0; const first = q.length;
  const step = () => {
    micStop(true);
    if (i >= q.length) {
      const r = `${right}/${first}`; const all = store.get('ex', {}); if (first) { all[g.id + ':' + li] = r; store.set('ex', all); }
      view.innerHTML = `<div class="q"><div class="vi">${first ? `Xong bài! Đúng ngay lần đầu: ${r}` : 'Bạn đã làm đúng hết các câu của bài này.'}</div>
        <p class="hint">Các câu đúng nằm trong mục <a href="#/g/${g.id}/ex-ok">Đã đúng</a>.</p>
        <div class="act"><a class="btn" href="#/g/${g.id}/bai-tap" style="text-align:center;text-decoration:none">Danh sách bài</a>
        ${ls[li + 1] ? `<a class="btn k" href="#/g/${g.id}/ex/${li + 1}" style="text-align:center;text-decoration:none">Bài tiếp ›</a>` : ''}</div></div>`; return;
    }
    const x = q[i];
    view.innerHTML = `<div class="prog"><i style="width:${i / q.length * 100}%"></i></div><div class="q">
      <div class="hint">Câu ${i + 1}/${q.length} · Dịch ${x.kind} này sang tiếng Trung${i >= first ? ' (làm lại)' : ''}</div>
      <div class="vi">${esc(x.vi)}</div>
      <input id="ans" class="zh" placeholder="Gõ chữ Hán hoặc bấm 🎤 để nói…" autocomplete="off" autocorrect="off" lang="zh">
      <div class="act"><button class="btn" id="mic">🎤 Nói</button><button class="btn k" id="see">Kiểm tra</button></div><div id="mhelp" class="hint"></div><div id="res"></div></div>`;
    const inp = $('#ans'); if (!SR) inp.focus({preventScroll: true});
    if (SR) loadPYC();
    let voice = null;   // {raw: chữ máy nghe được, fixed: [[nghe, sửa]]} khi trả lời bằng giọng nói
    const mic = $('#mic'), mh = $('#mhelp');
    const micLabel = () => { if (!mic.classList.contains('rec')) mic.textContent = inp.value ? '🎤 Nói tiếp' : '🎤 Nói'; };
    const micReset = () => { mic.classList.remove('rec'); micLabel(); mic.onclick = startMic; };
    inp.oninput = () => { if (!norm(inp.value)) voice = null; micLabel(); };   // xóa hết chữ: quên phần máy đã nghe
    // Mỗi lần nói được NỐI vào sau chữ đang có trong ô (không xóa câu trước); muốn bỏ thì tự xóa trong ô.
    const startMic = () => { mh.textContent = ''; const base = inp.value; listen(norm(x.zh), mic,
      (text, raw) => { inp.value = base + text; voice = {raw: (voice ? voice.raw : '') + raw}; micReset();
        mh.textContent = 'Xem lại chữ trong ô (chữ cùng âm đã được đổi theo đáp án), sửa hoặc nói tiếp nếu cần, rồi bấm Kiểm tra.'; },
      err => { inp.value = base; micReset(); mh.textContent = err in MIC_HELP ? MIC_HELP[err] : MIC_HELP.no; },
      t => { inp.value = base + t; }, t => { mh.textContent = t; }); };
    mic.onclick = startMic;
    const done = good => {
      if (good) { const o = exOk(); o[okKey(g, x.zh)] = Date.now(); store.set('exok', o); if (i < first) right++; }
      else if (i < first) q.push(x);
      i++; step();
    };
    const reveal = () => {
      micStop();   // đang nghe mà bấm Kiểm tra: lấy chữ đã nghe tới lúc này, chữ đến sau không ghi đè
      if (voice) { const f = fixHomophones(voice.raw, norm(x.zh)); voice.fixed = f.fixed; voice.nearly = f.nearly; }   // trả lời bằng giọng nói: chữ đồng âm coi là đúng
      const typed = norm(inp.value), ans = norm(x.zh), ok = sameAns(typed, ans);
      let html = '';
      const vnote = voice ? `<div class="hint" style="margin-bottom:6px">🎤 Máy nghe được: <span class="zh">${esc(voice.raw)}</span>${voice.fixed.length ? ` · coi là đúng vì cùng âm: ${voice.fixed.map(f => `<span class="zh">${esc(f[0])}→${esc(f[1])}</span>`).join(', ')}` : ''}${voice.nearly.length ? ` · <b>gần đúng</b>, nên đọc rõ hơn: ${voice.nearly.map(f => `<span class="zh">${esc(f[1])}</span> <span class="muted">${esc(PYC[f[1]] || '')}</span> (máy nghe thành <span class="zh">${esc(f[0])}</span> ${esc(PYC[f[0]] || '')})`).join(', ')}` : ''}</div>` : '';
      if (ok) html = `<div class="res">${vnote}<div class="okmsg">✓ Chính xác! Câu này được cất vào mục Đã đúng.</div><div class="z zh">${hanSpans(x.zh)}</div><div class="p" data-say="${esc(x.zh)}">${esc(x.py)}</div></div>`;
      else if (typed) {
        const a = analyse(typed, ans);
        const errs = store.get('exerr', {}); a.keys.forEach(k => errs[k] = (errs[k] || 0) + 1); store.set('exerr', errs);
        html = `<div class="res">${vnote}<div class="h3" style="margin-top:0">Bài của bạn</div><div class="z zh cmp">${a.mine}</div>
          <div class="h3">Đáp án</div><div class="z zh cmp">${a.right}</div><div class="p" data-say="${esc(x.zh)}">${esc(x.py)}</div>
          ${a.notes.length ? `<div class="h3">Phân tích lỗi</div><ul class="why">${a.notes.map(n => `<li>${n}</li>`).join('')}</ul>` : ''}
          <p class="muted" style="font-size:13px;margin:8px 0 0">Câu dịch có thể có nhiều cách đúng. Nếu câu của bạn cũng đúng nghĩa, bấm "Mình đúng".</p></div>`;
      } else html = `<div class="res"><div class="z zh">${hanSpans(x.zh)}</div><div class="p" data-say="${esc(x.zh)}">${esc(x.py)}</div></div>`;
      // Từ và ngữ pháp trong câu
      const ws = wordsIn(ls, x.zh), gs = grammarIn(g, li, x.zh);
      if (ws.length > 1 || (ws.length === 1 && x.kind === 'câu')) html += `<div class="h3">Từ trong câu</div><div class="ws">${ws.map(w => `<div><span class="zh">${hanSpans(w.h)}</span> <span class="muted">${esc(w.p)}</span> ${esc(w.m)}</div>`).join('')}</div>`;
      if (gs.length) html += `<div class="h3">Ngữ pháp, cách nói trong câu</div>` + gs.map(p => `<div class="gp"><b>${esc(p.t)}</b>${p.f ? ` <span class="zh muted">${esc(p.f)}</span>` : ''}<div>${esc(p.d)}</div>
        ${(p.e || []).slice(0, 2).map(e => `<div class="ex" style="margin:6px 0 0"><div class="z zh">${hanSpans(e[0])}</div>${e[1] ? `<div class="p" data-say="${esc(e[0])}">${esc(e[1])}</div>` : ''}<div class="v">${esc(e[2])}</div></div>`).join('')}</div>`).join('');
      html += `<div class="act">${ok ? '<button class="btn k" id="ok">Tiếp ›</button>' : '<button class="btn" id="no">Mình sai</button><button class="btn k" id="ok">Mình đúng</button>'}</div>`;
      $('#res').innerHTML = html; $('.q > .act').remove(); mh.remove(); inp.disabled = true;
      $('#res').onclick = e => {
        const sp = e.target.closest('[data-say]'); if (sp) return say(sp.dataset.say);
        const c = e.target.closest('span[data-c]'); if (c) openChar(c.dataset.c, null);
      };
      $('#ok').onclick = () => done(true);
      const no = $('#no'); if (no) no.onclick = () => done(false);
    };
    $('#see').onclick = reveal;
    inp.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) reveal(); };   // 229: Enter chọn chữ của bộ gõ (Safari)
  };
  step();
}

/* ---------- Bài đọc (bài khóa) ---------- */
async function docList(g, id) {
  await lessons(g); if (id !== navId) return;
  const docs = store.get('docs', []).filter(d => d.g === g.id);
  const kh = g.kind === 'gt' ? (cache[g.id] || []).map((l, i) => khoa(g, i) ? `<a class="card" href="#/g/${g.id}/kh/${i}"><span class="txt"><b>${esc(l.t)}</b><small class="zh">${esc(khoa(g, i).replace(/\s+/g, ' ').slice(0, 30))}…</small></span><span class="go">›</span></a>` : '').join('') : '';
  view.innerHTML = `<p class="tip">Nơi gom các bài khóa để đọc lại. Bài đọc chỉ lưu trên máy của bạn.</p>${g.kind === 'gt' && !kh ? '<p class="note">Bài khóa của giáo trình chưa có trên máy này. Ở trang chủ, bấm <b>Nhập file bài khóa</b> và chọn file <b>bai-khoa-giao-trinh-han-ngu.json</b>.</p>' : ''}${kh}
    ${docs.map(d => `<a class="card" href="#/doc/${d.id}"><span class="txt"><b>${esc(d.t)}</b><small class="zh">${esc(d.x.slice(0, 40))}…</small></span><span class="go">›</span></a>`).join('') || '<p class="note">Chưa có bài đọc nào.</p>'}
    <div class="bar"><a class="pill" href="#/doc-sua/${g.id}/moi">+ Thêm bài đọc</a></div>`;
}
function docView(id) {
  const d = store.get('docs', []).find(x => x.id === id); if (!d) { location.hash = '#/'; return; }
  setTop(d.t, true);
  view.innerHTML = `<div class="doc"><div class="zh">${hanSpans(d.x)}</div></div>
    <div class="bar"><a class="pill" href="#/doc-sua/${d.g}/${d.id}">Sửa</a><button class="pill" id="del">Xóa</button><button class="pill" id="rd">🔊 Nghe</button></div>`;
  view.onclick = e => { const c = e.target.closest('span[data-c]'); if (c) openChar(c.dataset.c, null); };
  $('#rd').onclick = e => readAloud(e.currentTarget, d.x);
  $('#del').onclick = () => { if (confirm('Xóa bài đọc này?')) { store.set('docs', store.get('docs', []).filter(x => x.id !== id)); location.hash = '#/g/' + d.g + '/bai-doc'; } };
}
function docEdit(gid, id) {
  const g = group(gid); if (!g) { location.hash = '#/'; return; }
  const docs = store.get('docs', []), d = docs.find(x => x.id === id) || {t: '', x: ''};
  if (id !== 'moi' && !docs.includes(d)) { location.hash = '#/g/' + gid + '/bai-doc'; return; }   // bài đã xóa: không cho sửa (sẽ mất chữ)
  setTop(id === 'moi' ? 'Thêm bài đọc' : 'Sửa bài đọc', true);
  view.innerHTML = `<div class="form"><label>Tên bài<input class="inp" id="t" value="${esc(d.t)}" placeholder="Bài 5 · 这是王老师"></label>
    <label>Nội dung (chữ Hán)<textarea id="x" class="zh" placeholder="Dán hoặc gõ bài khóa vào đây">${esc(d.x)}</textarea></label>
    <button class="btn k" id="sv">Lưu</button></div>`;
  $('#sv').onclick = () => {
    const t = $('#t').value.trim() || 'Bài đọc', x = $('#x').value.trim(); if (!x) return;
    if (id === 'moi' || !docs.includes(d)) { const nid = Date.now().toString(36); docs.push({id: nid, g: gid, t, x}); store.set('docs', docs); location.hash = '#/doc/' + nid; }
    else { Object.assign(d, {t, x}); store.set('docs', docs); location.hash = '#/doc/' + id; }
  };
}

async function khoaView(g, li, id) {
  const ls = await lessons(g), l = ls[li]; if (id !== navId) return; const k = khoa(g, li); if (!l || !k) { location.hash = '#/g/' + g.id + '/bai-doc'; return; }
  setTop(l.t, true);
  const prev = [...ls.keys()].reverse().find(i => i < li && khoa(g, i)), next = [...ls.keys()].find(i => i > li && khoa(g, i));   // bỏ qua bài chưa có chữ
  view.innerHTML = `<div class="doc"><div class="zh">${hanSpans(k)}</div></div>
    <div class="bar">${prev !== undefined ? `<a class="pill" href="#/g/${g.id}/kh/${prev}">‹ Bài trước</a>` : ''}<button class="pill" id="rd">🔊 Nghe</button>
    ${next !== undefined ? `<a class="pill" href="#/g/${g.id}/kh/${next}">Bài sau ›</a>` : ''}</div>`;
  view.onclick = e => { const c = e.target.closest('span[data-c]'); if (c) openChar(c.dataset.c, null); };
  $('#rd').onclick = e => readAloud(e.currentTarget, k);
}

/* ---------- Khởi động ---------- */
route(); audioList();
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  // Lần đầu mở (chưa có bộ nhớ của Ôn Lướt) thì trang đang chạy đã là bản mới nhất: không cần tải lại.
  let hadSW = /\/on-tap\/sw\.js$/.test((navigator.serviceWorker.controller || {}).scriptURL);
  navigator.serviceWorker.register('sw.js', {updateViaCache: 'none'}).then(r => {
    r.update().catch(() => {});
    // iPhone không tải lại app khi mở lại từ nền: kiểm tra bản mới mỗi lần app hiện lên.
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') r.update().catch(() => {}); });
  }).catch(() => {});
  // Có bản mới: tải lại ngay nếu đang ở màn hình xem; đang làm bài tập, sửa bài đọc, xem bảng chữ hay đang nói
  // (kể cả khi bộ nghe vẫn chưa tự tắt) thì chờ tới lần chuyển màn hình kế tiếp, để không mất chữ đang gõ / đang nói và tiến độ của bài.
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!navigator.serviceWorker.controller || updReady) return;
    if (!hadSW) { hadSW = true; return; }
    updReady = true;
    if (!busy && !rec && sheet.hidden && !/^#\/(g\/[^/]+\/ex\/|doc-sua\/)/.test(location.hash)) location.reload();
  });
}
