/* Học Hán Tự – flashcard tiếng Trung kiểu Anki. Chạy hoàn toàn trên máy, không cần tài khoản. */
'use strict';

/* ---------- Lưu trữ (IndexedDB) ---------- */
const DB = {
  db: null,
  open() {
    return new Promise((ok, fail) => {
      const r = indexedDB.open('hanzi-app', 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('cards', {keyPath: 'id'}); r.result.createObjectStore('kv'); };
      r.onsuccess = () => { this.db = r.result; ok(); };
      r.onerror = () => fail(r.error);
    });
  },
  tx(store, mode, fn) {
    return new Promise((ok, fail) => {
      const t = this.db.transaction(store, mode); const s = t.objectStore(store);
      const res = fn(s); t.oncomplete = () => ok(res && res.result); t.onerror = () => fail(t.error);
    });
  },
  all() { return this.tx('cards', 'readonly', s => s.getAll()); },
  put(c) { return this.tx('cards', 'readwrite', s => s.put(c)); },
  putMany(cs) { return this.tx('cards', 'readwrite', s => cs.forEach(c => s.put(c))); },
  del(id) { return this.tx('cards', 'readwrite', s => s.delete(id)); },
  clear() { return this.tx('cards', 'readwrite', s => s.clear()); },
  get(k) { return this.tx('kv', 'readonly', s => s.get(k)); },
  set(k, v) { return this.tx('kv', 'readwrite', s => s.put(v, k)); },
};

const DEFAULTS = {
  newPerDay: 20, maxReviews: 200, steps: '1 10', relearnSteps: '10', gradIvl: 1, easyIvl: 4,
  front: 'hanzi', imgFront: true, autoSpeak: true, remindTime: '20:00',
};
let S = {...DEFAULTS};          // cài đặt
let cards = [];                 // toàn bộ thẻ
let day = {day: 0, newDone: 0, revDone: 0};

/* ---------- Thời gian: ngày mới bắt đầu lúc 4 giờ sáng như Anki ---------- */
const MIN = 60e3, DAY = 864e5;
function today() { const d = new Date(Date.now() - 4 * 3600e3); return Math.floor((d - d.getTimezoneOffset() * MIN) / DAY); }
function stepsOf(str) { return String(str).split(/[\s,]+/).map(Number).filter(n => n > 0); }

/* ---------- Thuật toán ôn tập (SM-2 như Anki) ----------
   type: 0 mới · 1 đang học · 2 ôn tập · 3 học lại (sau khi quên)
   Thẻ đang học: due là mốc thời gian (ms). Thẻ ôn tập: due là số ngày. */
function newSrs() { return {type: 0, due: 0, ivl: 0, ease: 2.5, step: 0, reps: 0, lapses: 0}; }

function schedule(srs, rating, now = Date.now()) {
  const c = {...srs}; c.reps++;
  const learnSteps = stepsOf(c.type === 3 ? S.relearnSteps : S.steps);
  const graduate = (ivl) => { c.type = 2; c.ivl = Math.max(1, ivl); c.step = 0; c.due = today() + c.ivl; };

  if (c.type === 0 || c.type === 1 || c.type === 3) {
    if (c.type === 0) { c.type = 1; c.step = 0; }
    if (rating === 1) { c.step = 0; c.due = now + (learnSteps[0] || 1) * MIN; }
    else if (rating === 2) {
      const a = learnSteps[c.step] || 1, b = learnSteps[c.step + 1];
      c.due = now + (c.step === 0 && b ? (a + b) / 2 : a) * MIN;
    } else if (rating === 3) {
      c.step++;
      if (c.step >= learnSteps.length) graduate(c.type === 3 ? c.ivl : +S.gradIvl);
      else c.due = now + learnSteps[c.step] * MIN;
    } else {
      graduate(c.type === 3 ? c.ivl + 1 : +S.easyIvl);
    }
    return c;
  }
  // Thẻ ôn tập
  const late = Math.max(0, today() - c.due);
  if (rating === 1) {
    c.lapses++; c.ease = Math.max(1.3, c.ease - 0.2);
    c.ivl = Math.max(1, Math.round(c.ivl * 0.2));
    const rs = stepsOf(S.relearnSteps);
    if (rs.length) { c.type = 3; c.step = 0; c.due = now + rs[0] * MIN; } else c.due = today() + c.ivl;
    return c;
  }
  const hard = Math.max(c.ivl + 1, Math.round(c.ivl * 1.2));
  const good = Math.max(hard + 1, Math.round((c.ivl + late / 2) * c.ease));
  const easy = Math.max(good + 1, Math.round((c.ivl + late) * c.ease * 1.3));
  if (rating === 2) { c.ivl = hard; c.ease = Math.max(1.3, c.ease - 0.15); }
  if (rating === 3) c.ivl = good;
  if (rating === 4) { c.ivl = easy; c.ease += 0.15; }
  c.ivl = Math.min(c.ivl, 36500); c.due = today() + c.ivl;
  return c;
}

function fmtWait(srs, now = Date.now()) {
  if (srs.type === 2) return fmtDays(srs.due - today());
  const m = Math.round((srs.due - now) / MIN);
  return m < 60 ? `${Math.max(1, m)} phút` : `${Math.round(m / 60)} giờ`;
}
function fmtDays(d) {
  if (d < 1) return 'hôm nay';
  if (d < 31) return `${d} ngày`;
  if (d < 365) return `${(d / 30).toFixed(d < 300 ? 1 : 0).replace('.0', '')} tháng`;
  return `${(d / 365).toFixed(1).replace('.0', '')} năm`;
}

/* ---------- Hàng đợi học hôm nay ---------- */
async function loadDay() {
  const d = await DB.get('day'); const t = today();
  day = d && d.day === t ? d : {day: t, newDone: 0, revDone: 0};
}
function queues(now = Date.now()) {
  const learn = [], learnLater = [], rev = [], neu = [];
  const t = today();
  for (const c of cards) {
    const s = c.srs;
    if (s.type === 1 || s.type === 3) (s.due <= now ? learn : learnLater).push(c);
    else if (s.type === 2 && s.due <= t) rev.push(c);
    else if (s.type === 0) neu.push(c);
  }
  learn.sort((a, b) => a.srs.due - b.srs.due);
  learnLater.sort((a, b) => a.srs.due - b.srs.due);
  rev.sort((a, b) => a.srs.due - b.srs.due);
  neu.sort((a, b) => a.order - b.order);
  const revLeft = Math.max(0, S.maxReviews - day.revDone);
  const newLeft = Math.max(0, S.newPerDay - day.newDone);
  return {learn, learnLater, rev: rev.slice(0, revLeft), neu: neu.slice(0, newLeft), totalNew: neu.length};
}
function nextCard() {
  const q = queues();
  if (q.learn.length) return q.learn[0];
  // Xen kẽ: cứ 3 thẻ ôn thì có 1 thẻ mới
  if (q.rev.length && q.neu.length) return (day.revDone + day.newDone) % 4 === 3 ? q.neu[0] : q.rev[0];
  if (q.rev.length) return q.rev[0];
  if (q.neu.length) return q.neu[0];
  // Hết thẻ khác: cho học trước thẻ đang học nếu chỉ còn dưới 20 phút
  if (q.learnLater.length && q.learnLater[0].srs.due - Date.now() < 20 * MIN) return q.learnLater[0];
  return null;
}
function updateBadge() {
  const q = queues(); const n = q.learn.length + q.rev.length + q.neu.length;
  if (navigator.setAppBadge) (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {});
}

/* ---------- Tiện ích ---------- */
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
function toast(msg, ms = 2500) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(t._h); t._h = setTimeout(() => t.hidden = true, ms); }
function download(name, text, type = 'text/plain') {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], {type})); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function pickFile(accept) {
  return new Promise(ok => { const f = $('#filePick'); if (accept) f.accept = accept; else f.removeAttribute('accept'); f.value = ''; f.onchange = () => ok(f.files[0]); f.click(); });
}

let zhVoice = null;
function loadVoices() { zhVoice = speechSynthesis.getVoices().find(v => /zh[-_]CN/i.test(v.lang)) || speechSynthesis.getVoices().find(v => /^zh/i.test(v.lang)) || null; }
if ('speechSynthesis' in window) { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; }
function speak(text) {
  if (!('speechSynthesis' in window) || !text) return;
  speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text);
  u.lang = 'zh-CN'; u.rate = 0.85; if (zhVoice) u.voice = zhVoice; speechSynthesis.speak(u);
}

function memeLinks(h) {
  const q = encodeURIComponent(h + ' 表情包');
  return {baidu: `https://image.baidu.com/search/index?tn=baiduimage&word=${q}`,
          google: `https://www.google.com/search?tbm=isch&q=${q}`};
}

/* Thu nhỏ ảnh cho nhẹ trước khi lưu */
function shrinkImage(blob, max = 640) {
  return new Promise((ok, fail) => {
    if (blob.type === 'image/gif' && blob.size < 2e6) { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(blob); return; }
    const img = new Image(); img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const cv = document.createElement('canvas'); cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
      const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height);
      ok(cv.toDataURL('image/jpeg', 0.82)); URL.revokeObjectURL(img.src);
    };
    img.onerror = () => fail(new Error('Không đọc được ảnh')); img.src = URL.createObjectURL(blob);
  });
}

/* ---------- Nhập dữ liệu ---------- */
const ALIASES = {
  hanzi: ['hanzi', 'chuhan', 'tu', 'word', 'front', 'chinese', '汉字', '词', '词语', 'tuvung', 'mattruoc'],
  pinyin: ['pinyin', 'phienam', '拼音', 'cachdoc'],
  hanviet: ['hanviet', 'amhanviet'],
  nghia: ['nghia', 'meaning', 'back', 'ynghia', 'tiengviet', 'dich', 'matsau', 'vietnamese'],
  tuloai: ['tuloai', 'loai', 'loaitu'],
  phantich: ['phantich', 'cautao', 'breakdown', 'bothu'],
  meonho: ['meonho', 'meo', 'mnemonic', 'cachnho'],
  vidu: ['vidu', 'example', 'examples', 'cauvidu'],
  emoji: ['emoji'],
  anh: ['anh', 'image', 'hinh', 'hinhanh', 'img'],
  tags: ['tags', 'tag', 'chude', 'nhan'],
};
const FIELDS = Object.keys(ALIASES);
const norm = s => String(s).trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/[\s_\-]/g, '');

function parseCSV(text, delim) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"' && cell === '') q = true;
    else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim() !== ''));
}
const stripHtml = s => String(s ?? '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').trim();

function parseExamples(v) {
  if (Array.isArray(v)) return v.map(e => Array.isArray(e) ? {zh: e[0] || '', py: e[1] || '', vi: e[2] || ''} : {zh: e.zh || '', py: e.py || e.pinyin || '', vi: e.vi || e.nghia || ''}).filter(e => e.zh);
  return String(v || '').split(/\|\||\n/).map(s => s.trim()).filter(Boolean).map(s => {
    const p = s.split('|').map(x => x.trim()); return {zh: p[0] || '', py: p[1] || '', vi: p[2] || ''};
  });
}

function textToRecords(text) {
  text = text.replace(/^﻿/, '');
  const trimmed = text.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const j = JSON.parse(trimmed); return Array.isArray(j) ? j : (j.cards || []);
  }
  const lines = text.split(/\r?\n/).filter(l => !l.startsWith('#'));
  const body = lines.join('\n'); const first = lines.filter(l => l.trim()).slice(0, 8).join('\n');
  const delim = first.includes('\t') ? '\t' : (first.split(';').length > first.split(',').length ? ';' : ',');
  let rows = parseCSV(body, delim);
  if (!rows.length) return [];
  // Có dòng tiêu đề không?
  let map = {}, hasHeader = false;
  for (let r = 0; r < Math.min(6, rows.length) && !hasHeader; r++) {
    const m = {};
    rows[r].forEach((h, i) => { const n = norm(h); for (const f of FIELDS) if (ALIASES[f].includes(n) && !(f in m)) m[f] = i; });
    if ('hanzi' in m && Object.keys(m).length >= 2) { map = m; hasHeader = true; rows = rows.slice(r + 1); }
  }
  if (!hasHeader) {
    const n = Math.max(...rows.map(r => r.length)); const order = n === 2 ? ['hanzi', 'nghia'] : n === 3 ? ['hanzi', 'pinyin', 'nghia'] : ['hanzi', 'pinyin', 'hanviet', 'nghia', 'tuloai', 'phantich', 'meonho', 'vidu', 'emoji', 'anh', 'tags'];
    order.forEach((f, i) => { if (i < n) map[f] = i; });
  }
  return rows.map(r => { const o = {}; for (const f in map) o[f] = stripHtml(r[map[f]]); return o; });
}

function recordToCard(o) {
  const c = {
    hanzi: (o.hanzi || o.front || '').trim(), pinyin: o.pinyin || '', hanviet: o.hanviet || '', nghia: o.nghia || o.meaning || '',
    tuloai: o.tuloai || '', phantich: o.phantich || '', meonho: o.meonho || '', vidu: parseExamples(o.vidu),
    emoji: o.emoji || '', image: o.image || o.anh || '', tags: o.tags || '',
  };
  if (o.srs) c.srs = o.srs; if (o.id) c.id = o.id; if (o.order != null) c.order = o.order;
  return c;
}

async function importRecords(recs, keepProgress = false) {
  const byHanzi = new Map(cards.map(c => [c.hanzi, c]));
  let added = 0, updated = 0, maxOrder = cards.reduce((m, c) => Math.max(m, c.order || 0), 0);
  const changed = [];
  for (const r of recs) {
    const n = recordToCard(r); if (!/\p{Script=Han}/u.test(n.hanzi)) continue;
    const old = byHanzi.get(n.hanzi);
    if (old) {
      for (const k of ['pinyin', 'hanviet', 'nghia', 'tuloai', 'phantich', 'meonho', 'emoji', 'image', 'tags']) if (n[k]) old[k] = n[k];
      if (n.vidu.length) old.vidu = n.vidu;
      if (keepProgress && n.srs) old.srs = n.srs;
      changed.push(old); updated++;
    } else {
      const c = {...n, id: (keepProgress && n.id) || uid(), order: ++maxOrder, srs: (keepProgress && n.srs) || newSrs(), added: Date.now()};
      cards.push(c); byHanzi.set(c.hanzi, c); changed.push(c); added++;
    }
  }
  await DB.putMany(changed);
  return {added, updated};
}

const missing = c => !c.pinyin || !c.nghia || !c.vidu.length;
function aiPrompt(words) {
  return `Bạn là giáo viên tiếng Trung cho người Việt. Với mỗi từ dưới đây, hãy tạo bảng CSV (phân cách bằng dấu phẩy, có dòng tiêu đề, mỗi ô bọc trong dấu ngoặc kép) với đúng các cột:
hanzi,pinyin,hanviet,nghia,tuloai,phantich,meonho,vidu,emoji,tags
Yêu cầu:
- pinyin: có dấu thanh (vd: diànnǎo)
- hanviet: âm Hán Việt
- nghia: nghĩa tiếng Việt ngắn gọn, đúng ngữ cảnh thường dùng
- tuloai: danh từ / động từ / tính từ...
- phantich: tách từng chữ và bộ thủ, dạng: 电 (diàn – điện: điện) + 脑 (nǎo – não: bộ não)
- meonho: một mẹo nhớ ngắn, logic, dựa vào phần phân tích
- vidu: 2 câu ví dụ đơn giản, mỗi câu dạng: câu tiếng Trung | pinyin | nghĩa tiếng Việt ; hai câu cách nhau bằng ||
- emoji: 1–2 emoji minh họa sát nghĩa
- tags: chủ đề
Chỉ trả về CSV, không giải thích.

Danh sách từ:
${words.join('\n')}`;
}


/* ---------- Đọc file từ vựng: CSV/TXT/JSON, Excel (.xlsx), Word (.docx) ---------- */
async function unzip(buf) {
  const dv = new DataView(buf), u8 = new Uint8Array(buf), files = {};
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('file nén bị hỏng');
  let p = dv.getUint32(eocd + 16, true); const n = dv.getUint16(eocd + 10, true);
  for (let k = 0; k < n; k++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true), elen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
    const off = dv.getUint32(p + 42, true); const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nlen));
    files[name] = {method, csize, off}; p += 46 + nlen + elen + clen;
  }
  return {
    names: Object.keys(files),
    async text(name) {
      const f = files[name]; if (!f) return null;
      const start = f.off + 30 + dv.getUint16(f.off + 26, true) + dv.getUint16(f.off + 28, true);
      const data = u8.subarray(start, start + f.csize);
      if (f.method === 0) return new TextDecoder().decode(data);
      const ds = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new Response(ds).text();
    },
  };
}
const xmlDoc = s => new DOMParser().parseFromString(s, 'application/xml');
const csvCell = v => /[",\n\t]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;

async function xlsxToText(z) {
  const ss = await z.text('xl/sharedStrings.xml');
  const shared = ss ? [...xmlDoc(ss).getElementsByTagName('si')].map(si => [...si.getElementsByTagName('t')].map(t => t.textContent).join('')) : [];
  const sheetName = z.names.filter(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort((a, b) => parseInt(a.match(/\d+/)) - parseInt(b.match(/\d+/)))[0];
  const doc = xmlDoc(await z.text(sheetName));
  const colIdx = ref => { let c = 0; for (const ch of ref.replace(/\d+/g, '')) c = c * 26 + ch.charCodeAt(0) - 64; return c - 1; };
  return [...doc.getElementsByTagName('row')].map(row => {
    const out = [];
    for (const c of row.getElementsByTagName('c')) {
      const t = c.getAttribute('t'), v = c.getElementsByTagName('v')[0];
      let val = t === 's' ? shared[+v?.textContent] ?? '' : t === 'inlineStr' ? [...c.getElementsByTagName('t')].map(x => x.textContent).join('') : v?.textContent ?? '';
      out[colIdx(c.getAttribute('r') || 'A')] = val;
    }
    return Array.from(out, v => csvCell(v ?? '')).join('\t');
  }).join('\n');
}
async function docxToText(z) {
  const doc = xmlDoc(await z.text('word/document.xml'));
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const txt = el => [...el.getElementsByTagNameNS(W, 't')].map(t => t.textContent).join('');
  const lines = [];
  for (const el of doc.getElementsByTagNameNS(W, 'body')[0].children) {
    if (el.localName === 'tbl') for (const tr of el.getElementsByTagNameNS(W, 'tr')) lines.push([...tr.getElementsByTagNameNS(W, 'tc')].map(tc => csvCell(txt(tc).trim())).join('\t'));
    else if (el.localName === 'p') { const t = txt(el).trim(); if (t) lines.push(t); }
  }
  return lines.join('\n');
}
async function readVocabFile(f) {
  const buf = await f.arrayBuffer(); const u8 = new Uint8Array(buf);
  if (u8[0] === 0x50 && u8[1] === 0x4b) {
    const z = await unzip(buf);
    if (z.names.some(n => n.startsWith('xl/'))) return xlsxToText(z);
    if (z.names.includes('word/document.xml')) return docxToText(z);
    if (z.names.some(n => /collection\.anki2/.test(n)))
      throw new Error('file .apkg của Anki chưa đọc trực tiếp được. Trong Anki hãy chọn Tệp → Xuất → "Ghi chú dạng văn bản thuần (.txt)" rồi chọn file .txt đó.');
    throw new Error('không nhận ra loại file nén này');
  }
  if (u8[0] === 0xd0 && u8[1] === 0xcf) throw new Error('file Excel/Word đời cũ (.xls/.doc). Hãy mở và lưu lại thành .xlsx hoặc .csv.');
  if (u8[0] === 0x25 && u8[1] === 0x50) throw new Error('chưa đọc được PDF. Hãy gửi file này cho Claude để chuyển thành CSV.');
  if (u8[0] === 0xff && u8[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf);
  if (u8[0] === 0xfe && u8[1] === 0xff) return new TextDecoder('utf-16be').decode(buf);
  try { return new TextDecoder('utf-8', {fatal: true}).decode(buf); }
  catch { for (const enc of ['gb18030', 'big5', 'windows-1258']) { try { return new TextDecoder(enc, {fatal: true}).decode(buf); } catch {} } return new TextDecoder('gb18030').decode(buf); }
}

/* ---------- Giao diện ---------- */
const view = () => $('#view');
let route = 'home', backTo = null;

function go(r, opts = {}) {
  route = r; backTo = opts.back || (r === 'grammar' ? 'home' : null);
  document.body.classList.toggle('studying', r === 'study' || r === 'quiz');
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.go === r));
  $('#btnBack').hidden = !backTo;
  view().scrollTop = 0; window.scrollTo(0, 0);
  ({home: renderHome, study: renderStudy, list: renderList, edit: () => renderEdit(opts.id), import: renderImport, settings: renderSettings,
    grammar: renderGrammarList, gram: () => renderGrammar(opts.id), quiz: renderQuiz})[r]();
}

function renderHome() {
  $('#title').textContent = 'Học Hán Tự';
  const q = queues(); const learnCount = q.learn.length + q.learnLater.length;
  const total = q.learn.length + q.rev.length + q.neu.length;
  const mature = cards.filter(c => c.srs.type === 2 && c.srs.ivl >= 21).length;
  const nextLearn = q.learnLater[0];
  view().innerHTML = `
  <div class="box">
    <h2>Hôm nay</h2>
    <div class="stats">
      <div><b class="c-new">${q.neu.length}</b><small>Từ mới</small></div>
      <div><b class="c-learn">${learnCount}</b><small>Đang học</small></div>
      <div><b class="c-due">${q.rev.length}</b><small>Cần ôn</small></div>
    </div>
    <button class="big" id="go" ${total || (nextLearn && nextLearn.srs.due - Date.now() < 20 * MIN) ? '' : 'disabled'}>${total ? '▶ Bắt đầu học' : 'Đã xong hôm nay 🎉'}</button>
    ${!total && nextLearn ? `<p class="muted">Còn ${q.learnLater.length} thẻ đang học, quay lại sau ${fmtWait(nextLearn.srs)}.</p>` : ''}
    <p class="muted">Đã học hôm nay: ${day.newDone} từ mới · ${day.revDone} lượt ôn</p>
  </div>
  <div class="tiles">
    <button class="tile" data-to="list"><span>🃏</span><b>Từ vựng</b><small>${cards.length} từ · ${mature} đã thuộc</small></button>
    <button class="tile" data-to="grammar"><span>📐</span><b>Ngữ pháp</b><small>${doneCount('g:', GRAMMAR)}/${GRAMMAR.length} bài</small></button>
  </div>
  ${cards.length ? '' : `<div class="box"><p>Chưa có từ nào. <a href="#" id="toImport">Nhập danh sách từ</a> hoặc dùng bộ mẫu 20 từ.</p><button class="sec" id="sample">Dùng bộ từ mẫu</button></div>`}
  ${installHint()}`;
  $('#go').onclick = () => go('study');
  view().querySelectorAll('.tile').forEach(b => b.onclick = () => { const t = b.dataset.to; go(t, {back: t === 'list' ? null : 'home'}); });
  $('#toImport') && ($('#toImport').onclick = e => { e.preventDefault(); go('import'); });
  $('#sample') && ($('#sample').onclick = loadSample);
  updateBadge();
}

function installHint() {
  if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) return '';
  const ua = navigator.userAgent;
  const how = /iPhone|iPad|iPod/.test(ua) ? 'Trên iPhone/iPad: mở bằng Safari → bấm nút Chia sẻ <b>⬆︎</b> → <b>Thêm vào MH chính</b>.'
    : /Android/.test(ua) ? 'Trên Android: mở bằng Chrome → menu <b>⋮</b> → <b>Cài đặt ứng dụng</b> (hoặc Thêm vào màn hình chính).'
    : 'Trên máy tính: mở bằng Chrome hoặc Edge → bấm biểu tượng <b>Cài đặt</b> (⊕) ở cuối thanh địa chỉ.';
  return `<div class="box"><h2>📲 Cài app vào máy</h2><p class="muted">${how} Sau khi cài, app chạy cả khi không có mạng.</p></div>`;
}

async function loadSample() {
  const r = await fetch('sample-deck.json').then(r => r.json());
  const res = await importRecords(r.cards); toast(`Đã thêm ${res.added} từ mẫu`); go('home');
}


/* ---------- Ngữ pháp ---------- */
let PROG = {};
const doneCount = (pre, list) => list.filter(x => PROG[pre + x.id] === 100).length;
async function saveProg(key, pct) { PROG[key] = Math.max(PROG[key] || 0, pct); await DB.set('prog', PROG); }

function renderGrammarList() {
  $('#title').textContent = 'Ngữ pháp';
  const lv = [1, 2, 3];
  view().innerHTML = `<p class="muted">Học theo thứ tự từ trên xuống. Mỗi bài: công thức → giải thích → ví dụ → 2 câu bài tập. Làm đúng hết sẽ được ✅.</p>` +
    lv.map(l => `<div class="box"><h2>HSK ${l}</h2>${GRAMMAR.filter(g => g.lv === l).map(g => {
      const p = PROG['g:' + g.id];
      return `<div class="item" data-id="${g.id}"><div class="m"><div style="color:var(--ink);font-size:16px">${esc(g.t)}</div><div class="muted zh">${esc(g.f)}</div></div>
        <span class="badge ${p === 100 ? 'rev' : p != null ? 'learn' : 'new'}">${p === 100 ? '✅ Xong' : p != null ? p + '%' : 'Chưa học'}</span></div>`;
    }).join('')}</div>`).join('');
  view().querySelectorAll('.item').forEach(el => el.onclick = () => go('gram', {id: el.dataset.id, back: 'grammar'}));
}

function exHtml(e) {
  return `<div class="ex"><div class="z">${esc(e[0])} <button class="speak" data-say="${esc(e[0])}" aria-label="Nghe">🔊</button></div><div class="p">${esc(e[1])}</div><div class="v">${esc(e[2])}</div></div>`;
}
function bindSpeak(root = view()) { root.querySelectorAll('[data-say]').forEach(b => b.onclick = () => speak(b.dataset.say)); }

function renderGrammar(id) {
  const i = GRAMMAR.findIndex(g => g.id === id), g = GRAMMAR[i];
  $('#title').textContent = `Ngữ pháp HSK ${g.lv}`;
  view().innerHTML = `<div class="box"><h2>${esc(g.t)}</h2>
      <div class="formula zh">${esc(g.f)}</div>
      <p>${esc(g.x)}</p>
      <div class="sect"><h3>Ví dụ</h3>${g.ex.map(exHtml).join('')}</div>
    </div>
    <button class="big" id="doQuiz">✏️ Làm bài tập (${g.q.length} câu)</button>
    <div class="row" style="margin-top:10px">${i > 0 ? '<button class="sec" id="prev">‹ Bài trước</button>' : ''}${i < GRAMMAR.length - 1 ? '<button class="sec" id="next">Bài sau ›</button>' : ''}</div>`;
  bindSpeak();
  $('#doQuiz').onclick = () => startQuiz({title: g.t, qs: g.q, key: 'g:' + g.id, back: () => go('gram', {id, back: 'grammar'})});
  $('#prev') && ($('#prev').onclick = () => go('gram', {id: GRAMMAR[i - 1].id, back: 'grammar'}));
  $('#next') && ($('#next').onclick = () => go('gram', {id: GRAMMAR[i + 1].id, back: 'grammar'}));
}

/* Bài tập trắc nghiệm */
let QZ = null;
function startQuiz(cfg) { QZ = {...cfg, i: 0, right: 0, wrong: [], answered: false}; go('quiz'); }
function renderQuiz() {
  const z = QZ; $('#title').textContent = z.title; $('#btnBack').hidden = false;
  $('#btnBack').onclick = () => { $('#btnBack').onclick = () => go(backTo || 'home'); z.back(); };
  if (z.i >= z.qs.length) {
    const pct = Math.round(z.right / z.qs.length * 100); saveProg(z.key, pct);
    view().innerHTML = `<div class="done"><div class="emo">${pct === 100 ? '🎉' : pct >= 50 ? '👍' : '💪'}</div>
      <h2>Đúng ${z.right}/${z.qs.length} câu</h2>
      ${z.wrong.map(q => `<div class="ex" style="text-align:left"><div>${esc(q.q)}</div><div class="p">Đáp án: ${esc(q.o[q.a])}</div><div class="v">${esc(q.e)}</div></div>`).join('')}
      <div class="row"><button class="sec" id="again">↺ Làm lại</button><button id="fin">Xong</button></div></div>`;
    $('#again').onclick = () => startQuiz(z); $('#fin').onclick = () => { $('#btnBack').onclick = () => go(backTo || 'home'); z.back(); };
    return;
  }
  const q = z.qs[z.i]; z.answered = false;
  view().innerHTML = `<div class="progress"><div style="width:${z.i / z.qs.length * 100}%"></div></div>
    <p class="muted">Câu ${z.i + 1}/${z.qs.length}</p>
    <div class="box"><div class="qtext zh">${esc(q.q)}</div></div>
    <div id="opts">${q.o.map((o, k) => `<button class="opt zh" data-k="${k}">${esc(o)}</button>`).join('')}</div>
    <div id="fb"></div>`;
  view().querySelectorAll('.opt').forEach(b => b.onclick = () => {
    if (z.answered) return; z.answered = true; const k = +b.dataset.k, ok = k === q.a;
    if (ok) z.right++; else z.wrong.push(q);
    view().querySelectorAll('.opt').forEach(x => { const kk = +x.dataset.k; x.classList.add(kk === q.a ? 'ok' : kk === k ? 'bad' : 'dim'); });
    $('#fb').innerHTML = `<div class="tip" style="margin-top:12px">${ok ? '✅ Chính xác!' : '❌ Chưa đúng.'} ${esc(q.e)}</div><button class="big" id="nx">Tiếp ›</button>`;
    $('#nx').onclick = () => { z.i++; renderQuiz(); };
  });
}

/* --- Màn hình học --- */
let cur = null, shown = false, sessionDone = 0;
function illusHtml(c) {
  if (c.image) return `<div class="illus"><img src="${esc(c.image)}" alt="Minh họa ${esc(c.hanzi)}" onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'emo',textContent:'${esc(c.emoji || '🖼️')}'}))"></div>`;
  if (c.emoji) return `<div class="illus"><div class="emo">${esc(c.emoji)}</div></div>`;
  return '';
}
function backHtml(c) {
  const chars = [...c.hanzi].filter(ch => /\p{Script=Han}/u.test(ch));
  return `
  <div class="back">
    ${S.front === 'meaning' ? `<div class="hanzi">${esc(c.hanzi)}</div>` : ''}
    <p class="pinyin">${esc(c.pinyin) || '<span class="muted">(chưa có pinyin)</span>'} <button class="speak" data-say="${esc(c.hanzi)}" aria-label="Nghe">🔊</button></p>
    ${c.hanviet ? `<div class="hv">Hán Việt: ${esc(c.hanviet)}</div>` : ''}
    ${S.front === 'meaning' ? '' : `<div class="meaning"${(c.nghia || '').length > 40 ? ' style="font-size:17px;font-weight:500"' : ''}>${esc(c.nghia) || '<span class="muted">(chưa có nghĩa)</span>'}</div>`}
    ${c.tuloai ? `<div class="pos">${esc(c.tuloai)}</div>` : ''}
    <div class="sect"><h3>Phân tích từ</h3>
      ${c.phantich ? `<div>${esc(c.phantich)}</div>` : `<div class="chars">${chars.map(ch => `<div><b>${ch}</b></div>`).join('')}</div>`}
    </div>
    ${c.meonho ? `<div class="sect"><h3>Mẹo nhớ</h3><div class="tip">💡 ${esc(c.meonho)}</div></div>` : ''}
    ${c.vidu.length ? `<div class="sect"><h3>Ví dụ</h3>${c.vidu.map(e => `
      <div class="ex"><div class="z">${esc(e.zh)} <button class="speak" data-say="${esc(e.zh)}" aria-label="Nghe câu">🔊</button></div>
      ${e.py ? `<div class="p">${esc(e.py)}</div>` : ''}${e.vi ? `<div class="v">${esc(e.vi)}</div>` : ''}</div>`).join('')}</div>` : ''}
    ${missing(c) ? `<p class="muted">⚠ Từ này còn thiếu thông tin. Vào <b>Nhập từ</b> → “Nhờ AI bổ sung” để điền tự động.</p>` : ''}
    <div class="sect row"><button class="sec small" id="editCur">✏️ Sửa / thêm ảnh</button>
      <button class="sec small" id="memeCur">🔎 Tìm meme</button></div>
  </div>`;
}
function renderStudy() {
  $('#title').textContent = 'Đang học'; $('#btnBack').hidden = false; backTo = 'home';
  cur = nextCard(); shown = false;
  if (!cur) {
    view().innerHTML = `<div class="done"><div class="emo">🎉</div><h2>Xong rồi!</h2><p>Bạn đã học ${sessionDone} thẻ trong lượt này.</p>
      <p class="muted">Các từ đã thuộc sẽ quay lại đúng lúc bạn sắp quên.</p><button id="home">Về trang chủ</button></div>`;
    $('#home').onclick = () => { sessionDone = 0; go('home'); }; updateBadge(); return;
  }
  const q = queues(); const left = q.learn.length + q.rev.length + q.neu.length;
  const pct = sessionDone / Math.max(1, sessionDone + left) * 100;
  const front = S.front === 'meaning'
    ? `<div class="meaning" style="font-size:28px;margin-top:20px">${esc(cur.nghia || cur.hanzi)}</div>${cur.tuloai ? `<div class="pos">${esc(cur.tuloai)}</div>` : ''}<p class="muted">Từ tiếng Trung là gì?</p>`
    : `<div class="hanzi">${esc(cur.hanzi)}</div>`;
  const tag = {0: ['Từ mới', 'new'], 1: ['Đang học', 'learn'], 3: ['Học lại', 'learn'], 2: ['Ôn tập', 'rev']}[cur.srs.type];
  view().innerHTML = `
    <div class="progress"><div style="width:${pct}%"></div></div>
    <div class="row muted" style="margin-bottom:8px"><span>Còn ${left} thẻ</span><span style="text-align:right"><span class="badge ${tag[1]}">${tag[0]}</span></span></div>
    <div class="card" id="card">
      ${S.imgFront || S.front === 'meaning' ? illusHtml(cur) : ''}
      ${front}
      <div id="backSlot" style="width:100%"></div>
    </div>
    <div class="answers" id="answers"><button class="big" id="show" style="grid-column:1/-1;margin:0">Hiện đáp án</button></div>`;
  $('#show').onclick = reveal;
  $('#card').onclick = e => { if (!shown && !e.target.closest('button')) reveal(); };
}
function reveal() {
  if (shown || !cur) return; shown = true;
  const c = cur;
  if (!S.imgFront && S.front !== 'meaning') $('#card').insertAdjacentHTML('afterbegin', illusHtml(c));
  $('#backSlot').innerHTML = backHtml(c);
  $('#backSlot').querySelectorAll('[data-say]').forEach(b => b.onclick = () => speak(b.dataset.say));
  $('#editCur').onclick = () => go('edit', {id: c.id, back: 'study'});
  $('#memeCur').onclick = () => window.open(memeLinks(c.hanzi).baidu, '_blank');
  const labels = ['Quên', 'Khó', 'Nhớ', 'Dễ'];
  $('#answers').innerHTML = labels.map((l, i) => `<button class="a${i + 1}" data-r="${i + 1}">${l}<small>${fmtWait(schedule(c.srs, i + 1))}</small></button>`).join('');
  $('#answers').querySelectorAll('button').forEach(b => b.onclick = () => answer(+b.dataset.r));
  if (S.autoSpeak) speak(c.hanzi);
}
async function answer(r) {
  if (!cur || !shown) return;
  const was = cur.srs.type;
  cur.srs = schedule(cur.srs, r); cur.last = Date.now();
  if (was === 0) day.newDone++; else if (was === 2) day.revDone++;
  sessionDone++;
  await DB.put(cur); await DB.set('day', day);
  renderStudy();
}
document.addEventListener('keydown', e => {
  if (route !== 'study' || e.target.matches('input,textarea')) return;
  if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); shown ? answer(3) : reveal(); }
  else if (shown && '1234'.includes(e.key)) answer(+e.key);
});

/* --- Danh sách từ --- */
let listFilter = '';
function renderList() {
  $('#title').textContent = 'Từ vựng';
  view().innerHTML = `<input id="q" placeholder="🔍 Tìm chữ Hán, pinyin hoặc nghĩa..." value="${esc(listFilter)}">
    <div class="row" style="margin:10px 0"><button class="small" id="add">＋ Thêm từ</button></div><div id="items"></div>`;
  const draw = () => {
    const f = norm(listFilter);
    const list = cards.filter(c => !f || norm(c.hanzi + c.pinyin + c.nghia + c.hanviet + c.tags).includes(f)).sort((a, b) => a.order - b.order);
    $('#items').innerHTML = list.length ? list.map(c => {
      const s = c.srs; const b = s.type === 0 ? ['Mới', 'new'] : s.type === 2 ? [`ôn sau ${fmtDays(s.due - today())}`, 'rev'] : ['Đang học', 'learn'];
      return `<div class="item" data-id="${c.id}"><div class="h">${esc(c.hanzi)}</div>
        <div class="m"><div>${esc(c.pinyin)}</div><div>${esc(c.nghia)}${missing(c) ? ' <span class="muted">⚠ thiếu</span>' : ''}</div></div>
        <span class="badge ${b[1]}">${b[0]}</span></div>`;
    }).join('') : '<p class="muted">Không có từ nào.</p>';
    $('#items').querySelectorAll('.item').forEach(el => el.onclick = () => go('edit', {id: el.dataset.id, back: 'list'}));
  };
  $('#q').oninput = e => { listFilter = e.target.value; draw(); };
  $('#add').onclick = () => go('edit', {back: 'list'});
  draw();
}

/* --- Sửa từ --- */
function renderEdit(id) {
  const c = cards.find(x => x.id === id) || {hanzi: '', pinyin: '', hanviet: '', nghia: '', tuloai: '', phantich: '', meonho: '', vidu: [], emoji: '', image: '', tags: ''};
  const isNew = !c.id;
  $('#title').textContent = isNew ? 'Thêm từ' : 'Sửa từ';
  let image = c.image;
  const field = (k, label, ph = '') => `<label>${label}</label><input data-k="${k}" value="${esc(c[k])}" placeholder="${esc(ph)}">`;
  view().innerHTML = `<div class="box">
    ${field('hanzi', 'Chữ Hán *', '电脑')}${field('pinyin', 'Pinyin', 'diànnǎo')}${field('hanviet', 'Âm Hán Việt', 'điện não')}
    ${field('nghia', 'Nghĩa tiếng Việt', 'máy tính')}${field('tuloai', 'Từ loại', 'danh từ')}
    ${field('phantich', 'Phân tích từ', '电 (diàn – điện) + 脑 (nǎo – não: bộ não)')}${field('meonho', 'Mẹo nhớ', '“Bộ não chạy bằng điện”')}
    <label>Câu ví dụ (mỗi dòng: câu | pinyin | nghĩa)</label>
    <textarea data-k="vidu" placeholder="我的电脑坏了。| Wǒ de diànnǎo huài le. | Máy tính của tôi hỏng rồi.">${esc(c.vidu.map(e => [e.zh, e.py, e.vi].filter(Boolean).join(' | ')).join('\n'))}</textarea>
    ${field('tags', 'Chủ đề', 'công sở')}
  </div>
  <div class="box"><h2>Hình minh họa</h2>
    <div class="imgbox" id="imgbox" tabindex="0"></div>
    <p class="muted">Tìm một meme / ảnh hợp với từ, lưu hoặc sao chép ảnh, rồi quay lại bấm “Chọn ảnh” hoặc “Dán ảnh”.</p>
    <div class="row"><button class="sec small" id="baidu">🔎 Meme trên Baidu</button><button class="sec small" id="google">🔎 Google Ảnh</button></div>
    <div class="row" style="margin-top:8px"><button class="sec small" id="pick">🖼️ Chọn ảnh</button><button class="sec small" id="paste">📋 Dán ảnh</button><button class="sec small" id="rmimg">🗑️ Xóa ảnh</button></div>
    ${field('emoji', 'Emoji (dùng khi chưa có ảnh)', '💻')}
  </div>
  <div class="row"><button id="save">💾 Lưu</button>${isNew ? '' : '<button class="sec" id="reset">↺ Học lại từ đầu</button><button class="sec" id="del" style="color:#c0392b">Xóa từ</button>'}</div>`;
  const drawImg = () => $('#imgbox').innerHTML = image ? `<img src="${esc(image)}" alt="">` : '<span class="muted">Chưa có ảnh. Có thể dán ảnh (Ctrl+V) vào đây.</span>';
  drawImg();
  const val = k => $(`[data-k="${k}"]`).value.trim();
  const setImg = async blob => { try { image = await shrinkImage(blob); drawImg(); toast('Đã thêm ảnh, nhớ bấm Lưu'); } catch (e) { toast(e.message); } };
  $('#baidu').onclick = () => window.open(memeLinks(val('hanzi') || c.hanzi).baidu, '_blank');
  $('#google').onclick = () => window.open(memeLinks(val('hanzi') || c.hanzi).google, '_blank');
  $('#pick').onclick = async () => { const f = await pickFile('image/*'); if (f) setImg(f); };
  $('#rmimg').onclick = () => { image = ''; drawImg(); };
  $('#paste').onclick = async () => {
    try {
      for (const it of await navigator.clipboard.read()) { const t = it.types.find(t => t.startsWith('image/')); if (t) return setImg(await it.getType(t)); }
      const txt = (await navigator.clipboard.readText()).trim();
      if (/^https?:\/\//.test(txt)) { image = txt; drawImg(); toast('Đã dùng link ảnh (cần mạng để hiện)'); } else toast('Bộ nhớ tạm không có ảnh');
    } catch { toast('Trình duyệt chặn dán. Hãy nhấn Ctrl+V (hoặc giữ để Dán) vào khung ảnh.'); }
  };
  view().onpaste = e => {
    if (e.target.matches('input,textarea')) return;
    const f = [...e.clipboardData.files].find(f => f.type.startsWith('image/')); if (f) { e.preventDefault(); setImg(f); }
  };
  $('#save').onclick = async () => {
    const h = val('hanzi'); if (!h) return toast('Cần nhập chữ Hán');
    if (cards.some(x => x.hanzi === h && x.id !== c.id)) return toast('Từ này đã có trong kho');
    Object.assign(c, {hanzi: h, pinyin: val('pinyin'), hanviet: val('hanviet'), nghia: val('nghia'), tuloai: val('tuloai'), phantich: val('phantich'),
      meonho: val('meonho'), vidu: parseExamples(val('vidu')), emoji: val('emoji'), tags: val('tags'), image});
    if (isNew) { c.id = uid(); c.order = cards.reduce((m, x) => Math.max(m, x.order || 0), 0) + 1; c.srs = newSrs(); c.added = Date.now(); cards.push(c); }
    await DB.put(c); toast('Đã lưu');
    if (backTo === 'study' && cur && cur.id === c.id) { go('study'); } else go(backTo || 'list');
  };
  if (!isNew) {
    $('#reset').onclick = async () => { if (!confirm('Đưa từ này về trạng thái từ mới?')) return; c.srs = newSrs(); await DB.put(c); toast('Đã đặt lại'); };
    $('#del').onclick = async () => { if (!confirm(`Xóa “${c.hanzi}”?`)) return; cards = cards.filter(x => x !== c); await DB.del(c.id); toast('Đã xóa'); go('list'); };
  }
}

/* --- Nhập từ --- */
function renderImport() {
  $('#title').textContent = 'Nhập từ vựng';
  const lacking = cards.filter(missing);
  view().innerHTML = `
  <div class="box"><h2>1. Chọn file</h2>
    <p class="muted">Hỗ trợ Excel (.xlsx), Word (.docx), CSV, TXT (xuất từ Anki: <i>Ghi chú dạng văn bản thuần</i>) và JSON.</p>
    <div class="row"><button id="file">📂 Chọn file từ vựng</button><button class="sec" id="tpl">⬇️ Tải file mẫu</button></div>
  </div>
  <div class="box"><h2>2. Hoặc dán danh sách</h2>
    <p class="muted">Mỗi dòng một từ. Có thể chỉ cần chữ Hán, hoặc dán nguyên bảng CSV.</p>
    <textarea id="paste" placeholder="电脑&#10;手机&#10;开会"></textarea>
    <div class="row" style="margin-top:8px"><button id="doPaste">Thêm vào kho</button><button class="sec" id="ai">🤖 Nhờ AI phân tích</button></div>
  </div>
  <div class="box"><h2>🤖 Bổ sung pinyin, nghĩa, ví dụ bằng AI</h2>
    <p class="muted">App không tự đoán nghĩa để tránh sai. Cách làm miễn phí: bấm nút dưới để sao chép yêu cầu, dán vào Claude (hoặc AI bất kỳ), rồi dán kết quả CSV vào ô ở mục 2 và bấm “Thêm vào kho”. Từ đã có sẽ được điền thêm thông tin, giữ nguyên tiến độ học.</p>
    <button class="sec" id="aiMissing" ${lacking.length ? '' : 'disabled'}>Sao chép yêu cầu cho ${lacking.length} từ còn thiếu</button>
  </div>
  <div class="box"><h2>Định dạng cột</h2>
    <pre>hanzi,pinyin,hanviet,nghia,tuloai,phantich,meonho,vidu,emoji,anh,tags</pre>
    <p class="muted">Tên cột tiếng Việt cũng được (Chữ Hán, Nghĩa, Ví dụ...). Cột <code>vidu</code>: <code>câu | pinyin | nghĩa</code>, nhiều câu cách nhau bằng <code>||</code>. File Anki 2 cột sẽ được hiểu là chữ Hán + nghĩa.</p>
    ${cards.length ? '' : '<button class="sec" id="sample">Dùng bộ từ mẫu (20 từ)</button>'}
  </div>`;
  const done = res => { toast(`Thêm ${res.added} từ mới, cập nhật ${res.updated} từ`); renderImport(); };
  $('#file').onclick = async () => {
    const f = await pickFile(''); if (!f) return;
    try {
      const recs = textToRecords(await readVocabFile(f));
      if (!recs.some(r => r.hanzi)) throw new Error('không tìm thấy chữ Hán nào trong file');
      done(await importRecords(recs));
    } catch (e) { console.error(e); toast('Không đọc được file: ' + e.message, 7000); }
  };
  $('#doPaste').onclick = async () => {
    const t = $('#paste').value; if (!t.trim()) return toast('Chưa có nội dung');
    try { done(await importRecords(textToRecords(t))); } catch (e) { toast('Lỗi: ' + e.message, 4000); }
  };
  const copy = async text => { try { await navigator.clipboard.writeText(text); toast('Đã sao chép. Dán vào Claude để nhận bảng CSV.', 3500); } catch { $('#paste').value = text; toast('Không sao chép được. Yêu cầu đã được đặt vào ô dán, hãy tự sao chép.', 4000); } };
  $('#ai').onclick = () => {
    const words = $('#paste').value.split(/\r?\n/).map(l => l.split(/[,\t;]/)[0].trim()).filter(Boolean);
    if (!words.length) return toast('Dán danh sách từ vào ô trước');
    copy(aiPrompt(words));
  };
  $('#aiMissing').onclick = () => copy(aiPrompt(lacking.map(c => c.hanzi)));
  $('#tpl').onclick = () => download('mau-tu-vung.csv', '﻿hanzi,pinyin,hanviet,nghia,tuloai,phantich,meonho,vidu,emoji,anh,tags\n' +
    '"电脑","diànnǎo","điện não","máy tính","danh từ","电 (diàn – điện) + 脑 (nǎo – não: bộ não)","Bộ não chạy bằng điện","我的电脑坏了。 | Wǒ de diànnǎo huài le. | Máy tính của tôi hỏng rồi. || 我用电脑工作。 | Wǒ yòng diànnǎo gōngzuò. | Tôi làm việc bằng máy tính.","💻","","công sở"\n', 'text/csv');
  $('#sample') && ($('#sample').onclick = loadSample);
}

/* --- Cài đặt --- */
function renderSettings() {
  $('#title').textContent = 'Cài đặt';
  const num = (k, label, min, max) => `<label>${label}</label><input type="number" data-k="${k}" min="${min}" max="${max}" value="${S[k]}">`;
  view().innerHTML = `
  <div class="box"><h2>⏰ Nhắc lịch học</h2>
    <label>Giờ học mỗi ngày</label><input type="time" id="rt" value="${S.remindTime}">
    <p class="muted">Bấm nút dưới để thêm lời nhắc lặp lại hằng ngày vào ứng dụng Lịch của điện thoại / máy tính (mở file vừa tải). Biểu tượng app trên màn hình chính cũng hiện số thẻ cần ôn (Android, Windows, iOS 16.4+).</p>
    <button class="sec" id="ics">📅 Thêm nhắc nhở vào Lịch</button>
  </div>
  <div class="box"><h2>📚 Học tập</h2>
    ${num('newPerDay', 'Số từ mới mỗi ngày', 0, 500)}${num('maxReviews', 'Số lượt ôn tối đa mỗi ngày', 0, 9999)}
    <label>Mặt trước thẻ</label><select data-k="front"><option value="hanzi">Chữ Hán → đoán nghĩa</option><option value="meaning">Nghĩa tiếng Việt → nhớ chữ Hán</option></select>
    <label><input type="checkbox" data-k="imgFront" style="width:auto" ${S.imgFront ? 'checked' : ''}> Hiện ảnh minh họa ở mặt trước</label>
    <label><input type="checkbox" data-k="autoSpeak" style="width:auto" ${S.autoSpeak ? 'checked' : ''}> Tự đọc phát âm khi lật thẻ</label>
  </div>
  <div class="box"><h2>⚙️ Nâng cao (giống Anki)</h2>
    <label>Các bước học từ mới (phút)</label><input data-k="steps" value="${esc(S.steps)}">
    <label>Các bước học lại khi quên (phút)</label><input data-k="relearnSteps" value="${esc(S.relearnSteps)}">
    ${num('gradIvl', 'Khoảng cách khi thuộc (ngày)', 1, 365)}${num('easyIvl', 'Khoảng cách khi bấm Dễ (ngày)', 1, 365)}
    <p class="muted">Mỗi lần bạn bấm “Nhớ”, khoảng cách ôn nhân lên khoảng 2,5 lần (1 → 3 → 7 → 18 ngày...). Bấm “Quên” thì từ quay lại học ngay.</p>
  </div>
  <div class="box"><h2>💾 Sao lưu</h2>
    <p class="muted">Dữ liệu chỉ nằm trên máy này. Sao lưu để chuyển sang máy khác hoặc phòng khi xóa trình duyệt.</p>
    <div class="row"><button class="sec" id="exp">⬇️ Xuất bản sao lưu</button><button class="sec" id="imp">⬆️ Khôi phục</button></div>
    <div class="row" style="margin-top:8px"><button class="sec" id="wipe" style="color:#c0392b">Xóa toàn bộ dữ liệu</button></div>
  </div>
  <p class="muted" style="text-align:center">Học Hán Tự · bản 1 · chạy offline</p>`;
  $('[data-k="front"]').value = S.front;
  view().querySelectorAll('[data-k]').forEach(el => el.onchange = async () => {
    const k = el.dataset.k; S[k] = el.type === 'checkbox' ? el.checked : el.type === 'number' ? Math.max(0, +el.value || 0) : el.value;
    await DB.set('settings', S); toast('Đã lưu cài đặt');
  });
  $('#rt').onchange = async e => { S.remindTime = e.target.value; await DB.set('settings', S); };
  $('#ics').onclick = () => {
    const [h, m] = (S.remindTime || '20:00').split(':'); const d = new Date(); d.setHours(+h, +m, 0, 0);
    const p = n => String(n).padStart(2, '0');
    const dt = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}T${p(h)}${p(m)}00`;
    download('nhac-hoc-tieng-trung.ics', ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//HocHanTu//VI', 'BEGIN:VEVENT', `UID:${uid()}@hochantu`,
      `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`, `DTSTART:${dt}`, 'DURATION:PT15M', 'RRULE:FREQ=DAILY',
      'SUMMARY:📚 Ôn từ vựng tiếng Trung', `DESCRIPTION:Mở app Học Hán Tự để ôn bài. ${location.href.split('#')[0]}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Đến giờ ôn từ vựng tiếng Trung', 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n'), 'text/calendar');
  };
  $('#exp').onclick = () => download(`hoc-han-tu-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({app: 'hoc-han-tu', v: 1, settings: S, cards}), 'application/json');
  $('#imp').onclick = async () => {
    const f = await pickFile('.json,application/json'); if (!f) return;
    try {
      const j = JSON.parse(await f.text()); if (!confirm(`Khôi phục ${j.cards?.length || 0} từ? Từ trùng sẽ bị ghi đè cả tiến độ.`)) return;
      const res = await importRecords(j.cards || [], true); if (j.settings) { S = {...DEFAULTS, ...j.settings}; await DB.set('settings', S); }
      toast(`Đã khôi phục: thêm ${res.added}, cập nhật ${res.updated}`); go('home');
    } catch (e) { toast('File không hợp lệ'); }
  };
  $('#wipe').onclick = async () => {
    if (!confirm('Xóa TẤT CẢ từ vựng và tiến độ học? Không thể hoàn tác.')) return;
    await DB.clear(); cards = []; day = {day: today(), newDone: 0, revDone: 0}; await DB.set('day', day); toast('Đã xóa'); go('home');
  };
}

/* ---------- Khởi động ---------- */
document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => go(b.dataset.go));
$('#btnBack').onclick = () => go(backTo || 'home');
(async () => {
  await DB.open();
  S = {...DEFAULTS, ...(await DB.get('settings') || {})};
  PROG = (await DB.get('prog')) || {};
  cards = (await DB.all()) || [];
  cards.forEach(c => { c.vidu = c.vidu || []; c.srs = c.srs || newSrs(); });
  await loadDay();
  go('home');
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  document.addEventListener('visibilitychange', async () => { if (!document.hidden) { await loadDay(); if (route === 'home') renderHome(); updateBadge(); } });
})();
