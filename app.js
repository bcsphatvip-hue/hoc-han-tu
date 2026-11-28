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
  front: 'hanzi', imgFront: true, autoSpeak: true, remindTime: '20:00', toneColor: true, hzFont: 'kai', dirVH: false, dirAu: false,
  vacation: null, vacations: [], lastBackup: 0, firstUse: 0,
  humanVoice: true, voice: '', rate: 0.85, theme: 'dark',
};
let S = {...DEFAULTS};          // cài đặt
let cards = [];                 // toàn bộ thẻ
let day = {day: 0, newDone: 0, revDone: 0};

/* ---------- Thời gian: ngày mới bắt đầu lúc 4 giờ sáng như Anki ---------- */
const MIN = 60e3, DAY = 864e5;
function today(now = Date.now()) { const d = new Date(now - 4 * 3600e3); return Math.floor((d - d.getTimezoneOffset() * MIN) / DAY); }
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

/* ---------- Hàng đợi học hôm nay ----------
   Mỗi từ có thể ôn theo 3 chiều, mỗi chiều có lịch riêng:
   hv = nhìn chữ Hán nhớ nghĩa (chiều chính, c.srs) · vh = nhìn nghĩa nhớ chữ Hán · au = nghe nhớ nghĩa.
   Chiều phụ chỉ mở khi từ đã qua giai đoạn học (thuộc lần đầu). */
const DIR_NAME = {hv: 'Hán → Việt', vh: 'Việt → Hán', au: 'Nghe → nghĩa'};
const getSrs = (c, d) => d === 'hv' ? c.srs : (c.srs2 && c.srs2[d]) || newSrs();
function setSrs(c, d, s) { if (d === 'hv') c.srs = s; else { c.srs2 = {...(c.srs2 || {}), [d]: s}; } }
const dirsOn = () => ['hv', ...(S.dirVH ? ['vh'] : []), ...(S.dirAu ? ['au'] : [])];

async function loadDay() {
  const d = await DB.get('day'); const t = today();
  day = d && d.day === t ? {newDirDone: 0, ...d} : {day: t, newDone: 0, revDone: 0, newDirDone: 0};
}
function queues(now = Date.now()) {
  const learn = [], learnLater = [], rev = [], neu = [], neu2 = [];
  const t = today(), dirs = dirsOn();
  const pool = focus ? cards.filter(c => focus.set.has(c.hanzi)) : cards;
  for (const c of pool) for (const d of dirs) {
    if (d !== 'hv' && c.srs.type !== 2) continue;
    const s = getSrs(c, d), it = {c, d, s};
    if (s.type === 1 || s.type === 3) (s.due <= now ? learn : learnLater).push(it);
    else if (s.type === 2 && s.due <= t) rev.push(it);
    else if (s.type === 0) (d === 'hv' ? neu : neu2).push(it);
  }
  learn.sort((a, b) => a.s.due - b.s.due);
  learnLater.sort((a, b) => a.s.due - b.s.due);
  rev.sort((a, b) => a.s.due - b.s.due);
  neu.sort((a, b) => a.c.order - b.c.order);
  neu2.sort((a, b) => a.c.order - b.c.order);
  const revLeft = Math.max(0, S.maxReviews - day.revDone);
  const newLeft = focus ? Infinity : Math.max(0, S.newPerDay - day.newDone);   // học theo bài: không giới hạn từ mới
  const new2Left = focus ? Infinity : Math.max(0, S.newPerDay - (day.newDirDone || 0));
  return {learn, learnLater, rev: rev.slice(0, revLeft), neu: neu.slice(0, newLeft).concat(neu2.slice(0, new2Left)), totalNew: neu.length};
}
/* Chọn thẻ tiếp theo. timed: buổi học theo phút thì ôn thẻ đến hạn trước rồi mới tới từ mới.
   avoid: tránh hiện lại ngay cùng một từ (ở chiều khác) nếu còn lựa chọn khác. */
function nextCard(timed = false, avoid = null) {
  const q = queues();
  const pick = list => list.find(x => x.c.id !== avoid) || list[0];
  if (q.learn.length) return pick(q.learn);
  if (timed && q.rev.length) return pick(q.rev);
  // Xen kẽ: cứ 3 thẻ ôn thì có 1 thẻ mới
  if (q.rev.length && q.neu.length) return (day.revDone + day.newDone) % 4 === 3 ? pick(q.neu) : pick(q.rev);
  if (q.rev.length) return pick(q.rev);
  if (q.neu.length) return pick(q.neu);
  // Hết thẻ khác: cho học trước thẻ đang học nếu chỉ còn dưới 20 phút
  if (q.learnLater.length && q.learnLater[0].s.due - Date.now() < 20 * MIN) return q.learnLater[0];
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
  hsk: ['hskcap', 'hsk', 'caphsk', 'capdo', 'level'],
  chude: ['chudelon', 'topic', 'chudechinh'],
  bai: ['baihoc', 'lesson'],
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
    hsk: String(o.hsk || '').trim().replace(/^hsk\s*/i, 'HSK'), chude: String(o.chude || '').trim(), bai: String(o.bai || '').trim(),
  };
  if (o.srs) c.srs = o.srs; if (o.srs2) c.srs2 = o.srs2; if (o.id) c.id = o.id; if (o.order != null) c.order = o.order;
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
      for (const k of ['pinyin', 'hanviet', 'nghia', 'tuloai', 'phantich', 'meonho', 'emoji', 'image', 'tags', 'hsk', 'chude', 'bai']) if (n[k]) old[k] = n[k];
      if (n.vidu.length) old.vidu = n.vidu;
      if (keepProgress && n.srs) old.srs = n.srs;
      if (keepProgress && n.srs2) old.srs2 = n.srs2;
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


/* ---------- Biểu tượng nét mảnh ---------- */
const ICONS = {
  home: '<path d="M4 10.5 12 4l8 6.5V20h-5v-5.5H9V20H4z"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.4-4.4"/>',
  cards: '<rect x="3.5" y="7" width="13" height="13" rx="2.2"/><path d="M7.5 4h10.3A2.2 2.2 0 0 1 20 6.2v10.3"/>',
  book: '<path d="M5 18.5V5.5a2 2 0 0 1 2-2h12v14H7a2 2 0 0 0-2 2 2 2 0 0 0 2 2h12v-4"/>',
  sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  sound: '<path d="M4 9.5v5h3.5L12 18V6L7.5 9.5z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11"/>',
  edit: '<path d="M4 20h4L19 9a2.1 2.1 0 0 0-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  import: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5"/><path d="M5 19.5h14"/>',
  export: '<path d="M12 15V4M7.5 8.5 12 4l4.5 4.5"/><path d="M5 19.5h14"/>',
  image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.2"/><circle cx="9" cy="10" r="1.8"/><path d="m20.5 15.5-4.5-4.5-8.5 8.5"/>',
  trash: '<path d="M4.5 7h15M10 11v6M14 11v6M6.5 7l.9 12.2A1.5 1.5 0 0 0 8.9 20.5h6.2a1.5 1.5 0 0 0 1.5-1.3L17.5 7M9 7V4.5h6V7"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
  chevron: '<path d="m9.5 5.5 6.5 6.5-6.5 6.5"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z"/>',
  flip: '<path d="M4.5 11A7.5 7.5 0 0 1 17.6 6.6L20 9"/><path d="M20 4.5V9h-4.5"/><path d="M19.5 13a7.5 7.5 0 0 1-13.1 4.4L4 15"/><path d="M4 19.5V15h4.5"/>',
  external: '<path d="M14 4h6v6M20 4l-8.5 8.5"/><path d="M18 13.5V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5.5"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.8v.1"/>',
  file: '<path d="M6.5 3h7.5l4.5 4.5v13.5h-12z"/><path d="M14 3v4.5h4.5"/>',
  clipboard: '<rect x="5.5" y="4.5" width="13" height="16.5" rx="2"/><path d="M9 4.5V3h6v1.5"/>',
  sparkle: '<path d="M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9z"/><path d="M18.5 16.5v4M16.5 18.5h4"/>',
  reset: '<path d="M4 4.5V9h4.5"/><path d="M4.6 9A8 8 0 1 1 4 12.5"/>',
  device: '<rect x="7" y="2.5" width="10" height="19" rx="2.2"/><path d="M11 18.5h2"/>',
  dict: '<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v18H6.5A1.5 1.5 0 0 1 5 19.5z"/><path d="M9 8h6M9 12h4"/>',
  wave: '<path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 10.5v3"/>',
  path: '<circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/><path d="M8 18h7.5a3 3 0 0 0 0-6h-7a3 3 0 0 1 0-6H16"/>',
  flame: '<path d="M12 3.5c.6 3 4.5 5.2 4.5 9.7a4.5 4.5 0 0 1-9 0c0-2 1-3.4 2-4.3.3 1.5 1 2.4 1.9 2.8-.2-2.8.1-5.6.6-8.2z"/>',
  timer: '<circle cx="12" cy="13.5" r="7"/><path d="M12 13.5V10M9.5 3h5M18.5 7l1.2-1.2"/>',
  shield: '<path d="M12 3.5 5 6v5.5c0 4.3 3 7.6 7 9 4-1.4 7-4.7 7-9V6z"/><path d="m9 12 2.2 2.2L15.5 10"/>',
};
const icon = (n, cls = '') => `<svg class="ic${n === 'play' ? ' fill' : ''}${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;
function paintIcons(root = document) {
  root.querySelectorAll('[data-icon]').forEach(el => { if (!el.querySelector(':scope > svg.ic')) el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon)); });
}
const isHan = ch => /\p{Script=Han}/u.test(ch);
const hanOnly = s => [...String(s || '')].filter(isHan).join('');
const fmtNum = n => n.toLocaleString('vi-VN');

/* ---------- Phát âm: ưu tiên giọng người thật, sau đó giọng máy tốt nhất ---------- */
let AUDIO_SET = new Set(), voices = [], zhVoice = null;
const player = new Audio(); player.preload = 'auto';

function voiceScore(v) {
  const lang = v.lang.replace('_', '-').toLowerCase(), all = v.lang + ' ' + v.name;
  if (!/^(zh|cmn)/.test(lang) && !/chinese|普通话|中文/i.test(v.name)) return -1;
  if (/hk|yue|cantonese|粤|粵|hong ?kong/i.test(all)) return -1;          // bỏ giọng Quảng Đông
  let s = /cn|hans/.test(lang) || lang === 'zh' ? 10 : /tw|hant|taiwan/.test(all.toLowerCase()) ? 1 : 5;
  if (/natural|neural|online/i.test(v.name)) s += 50;                    // Edge: Xiaoxiao, Yunxi...
  if (/premium|enhanced|高音质|siri/i.test(v.name)) s += 40;              // iOS/macOS bản nâng cao
  if (/google/i.test(v.name)) s += 30;                                   // Chrome / Android
  if (/xiaoxiao|yunxi|xiaoyi|yunjian|yunyang|xiaochen|xiaohan|xiaomo|tingting|lili|lilian|yu-?shu|yaoyao|huihui|kangkang/i.test(v.name)) s += 10;
  return s;
}
function loadVoices() {
  if (!('speechSynthesis' in window)) return;
  voices = speechSynthesis.getVoices().map(v => ({v, s: voiceScore(v)})).filter(x => x.s >= 0).sort((a, b) => b.s - a.s).map(x => x.v);
  zhVoice = voices.find(v => v.voiceURI === S.voice) || voices[0] || null;
  if (route === 'settings' && $('#voiceSel')) fillVoiceSelect();
}

function tts(text) {
  if (!('speechSynthesis' in window) || !text) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = zhVoice ? zhVoice.lang : 'zh-CN'; u.rate = +S.rate || 0.85; if (zhVoice) u.voice = zhVoice;
  speechSynthesis.speak(u);
}
function audioKey(text) {
  const t = String(text || '').trim();
  if (AUDIO_SET.has(t)) return t;
  const h = hanOnly(t); return AUDIO_SET.has(h) ? h : null;
}
const hasHuman = text => S.humanVoice && !!audioKey(text);
function playWord(text) {
  text = String(text || '').trim(); if (!text) return;
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  const k = S.humanVoice && audioKey(text);
  if (k) {
    player.onerror = () => tts(text);
    player.src = 'audio/' + encodeURIComponent(k) + '.mp3';
    player.play().catch(err => { if (err && err.name !== 'AbortError') tts(text); });
    return;
  }
  player.pause(); tts(text);
}
const speak = playWord;
function loadAudioIndex() {
  return fetch('data/audio.txt').then(r => r.ok ? r.text() : '').then(t => { AUDIO_SET = new Set(t.split('\n').map(s => s.trim()).filter(Boolean)); }).catch(() => {});
}

/* ---------- Từ điển (CVDICT + Thiều Chửu) ---------- */
const D = {ready: null, loaded: false, s: [], t: [], p: [], d: [], idx: new Map(), hv: new Map(), k: null, l: null, f: null};
function loadDict() {
  if (D.ready) return D.ready;
  D.ready = Promise.all([
    fetch('data/dict.txt').then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); }),
    fetch('data/hanviet.txt').then(r => r.ok ? r.text() : ''),
  ]).then(([a, b]) => {
    const add = (k, i) => { const x = D.idx.get(k); x ? x.push(i) : D.idx.set(k, [i]); };
    for (const line of a.split('\n')) {
      if (!line) continue;
      const [s, t, p, d] = line.split('\t'); const i = D.s.length;
      D.s.push(s); D.t.push(t || ''); D.p.push(p || ''); D.d.push(d || '');
      add(s, i); if (t) add(t, i);
    }
    for (const line of b.split('\n')) { const [c, r] = line.split('\t'); if (r) D.hv.set(c, r.trim().split(',')); }
    D.loaded = true;
  }).catch(e => { D.ready = null; throw e; });
  return D.ready;
}
const fold = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');
const pyKey = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/v/g, 'u').replace(/[^a-z]/g, '');
const isPinyinLike = q => /^[a-zA-Züāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ0-9\s'·:-]+$/.test(q);
const isVariant = i => /^(biến thể|dạng cổ|cách viết)/.test(D.d[i]);
const isProper = i => /^[A-Z]/.test(D.p[i]);
const hvOf = ch => D.hv.get(ch) || [];

function entriesOf(w) {
  const ids = D.idx.get(w) || []; if (!ids.length) return [];
  const simp = D.s[ids[0]];
  return (D.idx.get(simp) || []).filter(i => D.s[i] === simp);
}
function mainEntries(w) {
  let e = entriesOf(w);
  const a = e.filter(i => !isProper(i)); if (a.length) e = a;
  const b = e.filter(i => !isVariant(i)); if (b.length) e = b;
  return e;
}
const sensesOf = i => D.d[i].split('/').map(s => s.trim()).filter(Boolean);
const isClassifier = s => /^Lượng từ/.test(s) || /^([\p{Script=Han}]+ ?\([^)]+\)[,、 ]*)+$/u.test(s);
const joinPy = p => p.replace(/\s+/g, '');

function rankOf(i, deck) {
  const w = D.s[i]; let r = [...w].length * 3;
  if (deck.has(w)) r -= 200;
  if (AUDIO_SET.has(w)) r -= 60;
  if (isProper(i)) r += 80;
  if (isVariant(i)) r += 100;
  return r;
}
function segment(h) {
  const ch = [...h], out = [];
  for (let i = 0; i < ch.length;) {
    let L = Math.min(8, ch.length - i);
    while (L > 1 && !D.idx.has(ch.slice(i, i + L).join(''))) L--;
    out.push(ch.slice(i, i + L).join('')); i += L;
  }
  return out;
}
function searchDict(q) {
  q = q.trim(); if (!q) return {ids: []};
  const deck = new Set(cards.map(c => c.hanzi)), out = [], seen = new Set();
  const push = (arr, sort = true) => {
    if (sort) arr.sort((a, b) => rankOf(a, deck) - rankOf(b, deck) || a - b);
    for (const i of arr) if (!seen.has(i)) { seen.add(i); out.push(i); }
  };
  const N = D.s.length;
  if (isHan(q)) {
    const h = hanOnly(q);
    push(D.idx.get(h) || [], false);
    const pre = [], con = [];
    for (let i = 0; i < N && pre.length < 500; i++) {
      const s = D.s[i], t = D.t[i];
      if (s === h || t === h) continue;
      if (s.startsWith(h) || (t && t.startsWith(h))) pre.push(i);
      else if (con.length < 500 && (s.includes(h) || (t && t.includes(h)))) con.push(i);
    }
    push(pre); push(con);
    const seg = [...h].length > 1 ? segment(h) : null;
    return {ids: out, seg: seg && seg.length > 1 ? seg : null};
  }
  const low = q.toLowerCase();
  let pyPre = [];
  // Có dấu kiểu tiếng Việt (à, á...) mà không có dấu riêng của pinyin (ǎ, ǐ, ā...) thì ưu tiên nghĩa tiếng Việt
  const viFirst = /[^\x00-\x7f]/.test(q) && !/[āēīōūǖǎěǐǒǔǚü]/i.test(q);
  const pyExact = [];
  if (isPinyinLike(q)) {
    const k = pyKey(q);
    if (!D.k) D.k = D.p.map(pyKey);
    if (k) {
      const ex = [];
      for (let i = 0; i < N; i++) { const kk = D.k[i]; if (kk === k) pyExact.push(i); else if (pyPre.length < 300 && kk.length > k.length && kk.startsWith(k)) pyPre.push(i); }
      if (!viFirst) push(pyExact);
    }
  }
  const byMeaning = (hay, needle) => {
    const exact = [], word = [], part = [];
    const edge = c => !c || /[\s/,;()（）.:!?"“”'-]/.test(c);
    for (let i = 0; i < N; i++) {
      const d = hay[i], pos = d.indexOf(needle); if (pos < 0) continue;
      if (d.split('/').some(x => { x = x.trim(); return x === needle || x.replace(/\([^)]*\)/g, '').trim() === needle; })) exact.push(i);
      else if (edge(d[pos - 1]) && edge(d[pos + needle.length])) word.push(i);
      else if (part.length < 200) part.push(i);
    }
    return {exact, word, part};
  };
  if (!D.l) D.l = D.d.map(s => s.toLowerCase());
  let m = byMeaning(D.l, low);
  if (m.exact.length + m.word.length < 5) {
    if (!D.f) D.f = D.d.map(fold);
    const mf = byMeaning(D.f, fold(q));
    m = {exact: m.exact.concat(mf.exact), word: m.word.concat(mf.word), part: m.part.concat(mf.part)};
  }
  push(m.exact); push(pyExact); push(pyPre.slice(0, 60)); push(m.word.slice(0, 600));
  if (out.length < 20) push(m.part);
  return {ids: out};
}
/* Gom các âm đọc của cùng một từ thành một dòng */
function groupIds(ids, limit = 60) {
  const map = new Map();
  for (const i of ids) { const w = D.s[i]; if (!map.has(w)) { if (map.size >= limit) continue; map.set(w, []); } map.get(w).push(i); }
  return [...map.entries()];
}
function shortDef(ids, max = 3) {
  return ids.map(i => sensesOf(i).filter(s => !isClassifier(s)).slice(0, max).join('; ')).filter(Boolean).join(' · ');
}

/* Tạo thẻ từ dữ liệu từ điển */
function dictInfo(w) {
  const e = mainEntries(w); if (!e.length) return null;
  const simp = D.s[e[0]], chars = [...simp].filter(isHan);
  const pinyin = [...new Set(e.map(i => joinPy(D.p[i])))].join(' / ');
  const nghia = e.length > 1
    ? e.map(i => `(${joinPy(D.p[i])}) ${sensesOf(i).filter(s => !isClassifier(s)).slice(0, 3).join(', ')}`).join('; ')
    : sensesOf(e[0]).filter(s => !isClassifier(s)).slice(0, 4).join(', ');
  const hanviet = chars.length === 1 ? hvOf(chars[0]).slice(0, 3).join(', ') : chars.map(ch => hvOf(ch)[0] || '?').join(' ');
  const phantich = chars.length > 1 ? chars.map(ch => {
    const ce = mainEntries(ch), py = ce.length ? D.p[ce[0]] : '', hv = hvOf(ch)[0] || '';
    const mean = ce.length ? (sensesOf(ce[0]).filter(s => !isClassifier(s))[0] || '') : '';
    return `${ch} (${[py, hv].filter(Boolean).join(' – ')}${mean ? ': ' + mean.slice(0, 28) : ''})`;
  }).join(' + ') : '';
  const cl = e.flatMap(sensesOf).filter(isClassifier).map(s => s.replace(/^Lượng từ:\s*/, ''));
  return {hanzi: simp, pinyin, hanviet, nghia, phantich, tuloai: cl.length ? 'Lượng từ: ' + cl.join(', ') : ''};
}
function fillFromDict(c) {
  const info = dictInfo(c.hanzi); if (!info) return false;
  let ch = false;
  for (const k of ['pinyin', 'hanviet', 'nghia', 'phantich']) if (!c[k] && info[k]) { c[k] = info[k]; ch = true; }
  return ch;
}

/* ---------- Thanh điệu: tô màu pinyin và chữ Hán ---------- */
const TONE_MARK = {};
'āáǎà a|ēéěè e|īíǐì i|ōóǒò o|ūúǔù u|ǖǘǚǜ ü'.split('|').forEach(g => {
  const [m, b] = g.split(' ');
  [...m].forEach((ch, i) => { TONE_MARK[ch] = [b, i + 1]; TONE_MARK[ch.toUpperCase()] = [b, i + 1]; });
});
const PY_SET = new Set();
{
  const fin = 'a o e ai ei ao ou an en ang eng ong er i ia ie iao iu ian in iang ing iong u ua uo uai ui uan un uang ueng ü üe üan ün ue ve van'.split(' ');
  const ini = ['', 'b', 'p', 'm', 'f', 'd', 't', 'n', 'l', 'g', 'k', 'h', 'j', 'q', 'x', 'zh', 'ch', 'sh', 'r', 'z', 'c', 's', 'y', 'w'];
  ini.forEach(i => fin.forEach(f => PY_SET.add(i + f)));
}
/* Tách pinyin thành âm tiết: [{x: chữ gốc, tone: 1–5}] hoặc {x} cho phần không phải âm tiết */
function pyTokens(py) {
  const ch = [...String(py || '').normalize('NFC')];
  const base = ch.map(c => (TONE_MARK[c] ? TONE_MARK[c][0] : c.toLowerCase().replace('v', 'ü')));
  const out = []; let i = 0, anyTone = false;
  while (i < ch.length) {
    if (!/[a-zü]/.test(base[i])) { out.push({x: ch[i]}); i++; continue; }
    let j = i; while (j < ch.length && /[a-zü]/.test(base[j])) j++;
    // Quy hoạch động: ít âm tiết nhất
    const n = j - i, best = Array(n + 1).fill(Infinity), from = Array(n + 1).fill(-1); best[0] = 0;
    for (let a = 0; a < n; a++) if (best[a] < Infinity) for (let L = 1; L <= 6 && a + L <= n; L++) {
      const syl = base.slice(i + a, i + a + L).join('');
      const cost = PY_SET.has(syl) ? 1 : syl === 'r' && a > 0 ? 3 : Infinity;
      if (best[a] + cost < best[a + L]) { best[a + L] = best[a] + cost; from[a + L] = a; }
    }
    if (best[n] === Infinity) { out.push({x: ch.slice(i, j).join('')}); i = j; continue; }
    const cuts = []; for (let k = n; k > 0; k = from[k]) cuts.unshift([from[k], k]);
    const digit = /^[1-5]$/.test(ch[j] || '') ? +ch[j] : 0;
    cuts.forEach(([a, b], k) => {
      const part = ch.slice(i + a, i + b); let tone = 0;
      for (const c of part) if (TONE_MARK[c]) tone = TONE_MARK[c][1];
      if (!tone && digit && k === cuts.length - 1) tone = digit;
      if (tone) anyTone = true;
      out.push({x: part.join(''), tone: tone || 5, syl: true});
    });
    i = j; if (digit) i++;
  }
  return anyTone ? out : null;
}
function colorPy(py) {
  if (!S.toneColor || !py) return esc(py);
  const t = pyTokens(py); if (!t) return esc(py);
  return t.map(k => k.syl ? `<span class="t${k.tone}">${esc(k.x)}</span>` : esc(k.x)).join('');
}
function tonesFor(h, py) {
  const t = pyTokens(String(py || '').split('/')[0]); if (!t) return null;
  let tones = t.filter(k => k.syl).map(k => k.tone);
  const n = [...h].filter(isHan).length;
  if (tones.length !== n) { const t2 = t.filter(k => k.syl && k.x !== 'r').map(k => k.tone); if (t2.length === n) tones = t2; else return null; }
  return tones;
}
function colorHanzi(h, py) {
  if (!S.toneColor) return esc(h);
  const tones = tonesFor(h, py); if (!tones) return esc(h);
  let k = 0; return [...h].map(c => isHan(c) ? `<span class="t${tones[k++]}">${esc(c)}</span>` : esc(c)).join('');
}
/* Ghi chú biến điệu: 不, 一 và hai thanh 3 liền nhau */
function sandhiNotes(h, py) {
  const t = tonesFor(h, py); if (!t) return [];
  const ch = [...h].filter(isHan), out = [];
  for (let i = 0; i < ch.length - 1; i++) {
    const nx = t[i + 1];
    if (ch[i] === '不' && t[i] === 4 && nx === 4) out.push('不 đứng trước thanh 4 thì đọc thành bú (thanh 2).');
    if (ch[i] === '一' && t[i] === 1 && nx && nx <= 4) out.push(nx === 4 ? '一 đứng trước thanh 4 thì đọc thành yí (thanh 2).' : '一 đứng trước thanh 1, 2, 3 thì đọc thành yì (thanh 4).');
    if (t[i] === 3 && nx === 3) out.push(`${ch[i]}${ch[i + 1]}: hai thanh 3 liền nhau thì chữ đầu đọc thành thanh 2.`);
  }
  return [...new Set(out)];
}

/* ---------- Chuỗi ngày học, đóng băng chuỗi, nghỉ phép ---------- */
let LOG = {};   // số lượt học theo ngày: {ngày: số lượt}
async function logStudy(d, delta) { LOG[d] = Math.max(0, (LOG[d] || 0) + delta); if (!LOG[d]) delete LOG[d]; await DB.set('log', LOG); }
const monthOf = d => { const x = new Date(d * DAY); return x.getUTCFullYear() * 12 + x.getUTCMonth(); };
const fmtDate = d => { const x = new Date(d * DAY); return `${x.getUTCDate()}/${x.getUTCMonth() + 1}/${x.getUTCFullYear()}`; };
const inVacation = d => (S.vacations || []).some(([a, b]) => d >= a && d <= b) || (S.vacation != null && d >= S.vacation);
const FREEZE_PER_MONTH = 2;
function streakInfo() {
  const t = today(), used = {}; let n = 0, pending = [];
  const keys = Object.keys(LOG).map(Number), first = keys.length ? Math.min(...keys) : t;
  for (let d = LOG[t] > 0 ? t : t - 1; d >= first; d--) {
    if (LOG[d] > 0) { n++; pending.forEach(m => used[m] = (used[m] || 0) + 1); pending = []; continue; }
    if (inVacation(d)) continue;
    const m = monthOf(d);
    if ((used[m] || 0) + pending.filter(x => x === m).length < FREEZE_PER_MONTH) { pending.push(m); continue; }
    break;
  }
  return {n, left: Math.max(0, FREEZE_PER_MONTH - (used[monthOf(t)] || 0)), todayDone: LOG[t] > 0};
}
function heatHtml() {
  const t = today(), wk = (t + 3) % 7;          // 0 = thứ Hai
  const end = t + 6 - wk, start = end - 7 * 17 + 1;
  const lv = n => !n ? 0 : n < 10 ? 1 : n < 30 ? 2 : n < 60 ? 3 : 4;
  let h = '';
  for (let d = start; d <= end; d++) {
    const n = LOG[d] || 0;
    h += `<i class="${d > t ? 'f' : 'l' + lv(n)}${d === t ? ' now' : ''}" title="${fmtDate(d)}: ${n} lượt"></i>`;
  }
  return `<div class="heat">${h}</div><div class="heat-legend"><span>17 tuần qua</span><span>Ít <i class="l1"></i><i class="l2"></i><i class="l3"></i><i class="l4"></i> Nhiều</span></div>`;
}
function hskBars() {
  const lv = new Map();
  for (const c of cards) if (c.hsk) { const x = lv.get(c.hsk) || [0, 0]; x[1]++; if (c.srs.type === 2) x[0]++; lv.set(c.hsk, x); }
  if (!lv.size) return '';
  return `<div class="bars">${[...lv].sort((a, b) => a[0].localeCompare(b[0], 'vi', {numeric: true})).map(([l, [k, n]]) =>
    `<div class="bar"><span>${esc(l)}</span><div><i style="width:${k / n * 100}%"></i></div><small>${fmtNum(k)}/${fmtNum(n)}</small></div>`).join('')}</div>`;
}
async function setVacation(on) {
  const t = today();
  if (on) { S.vacation = t; }
  else if (S.vacation != null) {
    const delta = t - S.vacation;
    if (delta > 0) {
      // Lùi lịch ôn đúng số ngày nghỉ để không bị dồn thẻ
      for (const c of cards) for (const d of ['hv', 'vh', 'au']) {
        if (d !== 'hv' && !(c.srs2 && c.srs2[d])) continue;
        const s = {...getSrs(c, d)};
        if (s.type === 2) s.due += delta; else if (s.type === 1 || s.type === 3) s.due += delta * DAY; else continue;
        setSrs(c, d, s);
      }
      await DB.putMany(cards);
      S.vacations = [...(S.vacations || []), [S.vacation, t - 1]];
    }
    S.vacation = null;
  }
  await DB.set('settings', S);
}

/* ---------- Sao lưu, bảo vệ dữ liệu ---------- */
async function exportBackup() {
  const data = JSON.stringify({app: 'hoc-han-tu', v: 2, at: new Date().toISOString(), settings: S, cards, log: LOG, prog: PROG, hist: HISTW});
  const name = `hoc-han-tu-sao-luu-${new Date().toISOString().slice(0, 10)}.json`;
  let shared = false;
  try {
    const file = new File([data], name, {type: 'application/json'});
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({files: [file]})) {
      await navigator.share({files: [file], title: 'Sao lưu Học Hán Tự'}); shared = true;
    }
  } catch (e) { if (e.name === 'AbortError') return; }
  if (!shared) download(name, data, 'application/json');
  S.lastBackup = Date.now(); await DB.set('settings', S);
  toast('Đã tạo bản sao lưu. Hãy cất file vào Drive, iCloud hoặc gửi cho chính mình.', 4500);
}
async function importBackup() {
  const f = await pickFile('.json,application/json'); if (!f) return;
  try {
    const j = JSON.parse(await f.text());
    if (!confirm(`Khôi phục ${j.cards?.length || 0} từ? Từ trùng sẽ được ghi đè cả tiến độ học.`)) return;
    const res = await importRecords(j.cards || [], true);
    if (j.settings) { S = {...DEFAULTS, ...j.settings}; await DB.set('settings', S); applyTheme(); }
    if (j.log) { for (const [d, n] of Object.entries(j.log)) LOG[d] = Math.max(LOG[d] || 0, n); await DB.set('log', LOG); }
    if (j.prog) { for (const [k, v] of Object.entries(j.prog)) PROG[k] = Math.max(PROG[k] || 0, v); await DB.set('prog', PROG); }
    if (j.hist) { HISTW = [...new Set([...HISTW, ...j.hist])].slice(0, 30); await DB.set('hist', HISTW); }
    toast(`Đã khôi phục: thêm ${res.added}, cập nhật ${res.updated}`); go('home');
  } catch (e) { toast('File sao lưu không hợp lệ'); }
}
const daysSinceBackup = () => Math.floor((Date.now() - (S.lastBackup || S.firstUse || Date.now())) / DAY);
const backupDue = () => cards.length >= 5 && daysSinceBackup() >= 7;
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;

/* ---------- Cấu tạo chữ, bộ thủ (Make Me a Hanzi + 214 bộ Khang Hy) ---------- */
const CH = {ready: null, map: new Map(), rad: new Map(), hv: new Map()};
function loadChars() {
  if (CH.ready) return CH.ready;
  const get = u => fetch(u).then(r => r.ok ? r.text() : '');
  CH.ready = Promise.all([get('data/chars.txt'), get('data/bothu.txt'), get('data/hanviet.txt')]).then(([a, b, c]) => {
    for (const l of a.split('\n')) { if (!l) continue; const [ch, r, dec, t, sem, ph] = l.split('\t'); CH.map.set(ch, {r, dec, t, sem, ph}); }
    for (const l of b.split('\n')) { if (!l) continue; const [f, n, k, name, mean] = l.split('\t'); CH.rad.set(f, {n: +n, k, name, mean}); }
    for (const l of c.split('\n')) { const [ch, r] = l.split('\t'); if (r) CH.hv.set(ch, r.trim().split(',')); }
  }).catch(() => { CH.ready = null; });
  return CH.ready;
}
/* ---------- Hình minh họa tự gợi ý: emoji theo chú thích Unicode CLDR (data/emoji.txt) ---------- */
const EMO = {ready: null, z: new Map(), v: new Map()};
function loadEmoji() {
  if (EMO.ready) return EMO.ready;
  EMO.ready = fetch('data/emoji.txt').then(r => r.ok ? r.text() : '').then(t => {
    for (const l of t.split('\n')) { const [p, k, e] = l.split('\t'); if (e) (p === 'z' ? EMO.z : EMO.v).set(k, e); }
  }).catch(() => { EMO.ready = null; });
  return EMO.ready;
}
function autoEmoji(c) {
  const h = (c.hanzi || '').trim();
  if (EMO.z.has(h)) return EMO.z.get(h);
  if (c.tuloai && !/danh/i.test(c.tuloai)) return '';      // nghĩa tiếng Việt chỉ tin khi là danh từ
  const first = (c.nghia || '').split(/[;,，；/]/)[0].replace(/\([^)]*\)/g, '').trim().toLowerCase();
  if (!first) return '';
  return EMO.v.get(first) || EMO.v.get(first.replace(/^(con|quả|trái|cái|chiếc|tờ|cuốn|quyển) /, '')) || '';
}
const IDC = {'⿰': 'trái – phải', '⿱': 'trên – dưới', '⿲': 'trái – giữa – phải', '⿳': 'trên – giữa – dưới', '⿴': 'bao quanh', '⿵': 'bao từ trên',
  '⿶': 'bao từ dưới', '⿷': 'bao từ trái', '⿸': 'bao trên trái', '⿹': 'bao trên phải', '⿺': 'bao dưới trái', '⿻': 'đan xen'};
const CTYPE = {h: 'Hình thanh', y: 'Hội ý', t: 'Tượng hình'};
function compLabel(x) {
  const r = CH.rad.get(x), hv = (CH.hv.get(x) || [])[0];
  return hv || (r ? `bộ ${r.name}` : '');
}
function charInfo(ch) {
  const m = CH.map.get(ch); if (!m) return null;
  const parts = [...(m.dec || '')].filter(x => !IDC[x] && x !== '？');
  return {ch, rad: m.r, radInfo: CH.rad.get(m.r), layout: IDC[[...(m.dec || '')][0]] || '', parts, type: m.t, sem: m.sem, ph: m.ph};
}
/* Một dòng ngắn trên mặt sau thẻ */
function charLine(ch) {
  const i = charInfo(ch); if (!i) return '';
  const bits = [];
  if (i.radInfo) bits.push(`Bộ <span class="hz">${esc(i.rad)}</span> ${esc(i.radInfo.name)} (${esc(i.radInfo.mean)})`);
  if (i.parts.length > 1) bits.push(i.parts.map(x => `<span class="hz">${esc(x)}</span>${compLabel(x) ? ` ${esc(compLabel(x))}` : ''}`).join(' + '));
  if (i.type === 'h' && i.sem && i.ph) bits.push(`<span class="hz">${esc(i.sem)}</span> chỉ nghĩa, <span class="hz">${esc(i.ph)}</span> gợi âm`);
  if (!bits.length) return '';
  return `<div class="cl"><a href="#" class="hz" data-w="${esc(ch)}">${esc(ch)}</a><span>${bits.join(' · ')}</span></div>`;
}
/* Khối phân tích đầy đủ trên trang tra từ */
function charPanel(ch) {
  const i = charInfo(ch); if (!i) return '';
  const hv = (CH.hv.get(ch) || []).slice(0, 3).join(', ');
  const ri = i.radInfo;
  return `<div class="panel cpanel"><div class="cbig hz">${esc(ch)}</div><div class="grow">
    ${hv ? `<div class="crow"><span>Hán Việt</span><div>${esc(hv)}</div></div>` : ''}
    ${ri ? `<div class="crow"><span>Bộ thủ</span><div><a href="#" class="hz" data-w="${esc(i.rad)}">${esc(i.rad)}</a> ${esc(ri.name)} · ${esc(ri.mean)}${ri.k !== i.rad ? ` <span class="dim">(dạng của <span class="hz">${esc(ri.k)}</span>)</span>` : ''} <span class="dim">· bộ số ${ri.n}</span></div></div>` : ''}
    ${i.parts.length > 1 ? `<div class="crow"><span>Cấu tạo</span><div>${i.parts.map(x => `<a href="#" class="hz" data-w="${esc(x)}">${esc(x)}</a>${compLabel(x) ? ` <span class="dim">${esc(compLabel(x))}</span>` : ''}`).join(' + ')}${i.layout ? ` <span class="dim">· ghép ${i.layout}</span>` : ''}</div></div>` : ''}
    ${i.type ? `<div class="crow"><span>Loại chữ</span><div>${CTYPE[i.type]}${i.type === 'h' && i.sem && i.ph ? `: <span class="hz">${esc(i.sem)}</span> chỉ nghĩa, <span class="hz">${esc(i.ph)}</span> gợi âm` : i.type === 'y' ? ': ghép nghĩa các thành phần' : i.type === 't' ? ': vẽ lại hình sự vật' : ''}</div></div>` : ''}
  </div></div>`;
}

/* ---------- Thứ tự nét viết (Hanzi Writer + dữ liệu nét Make Me a Hanzi) ---------- */
let HWP = null;
function loadHW() {
  if (HWP) return HWP;
  HWP = new Promise((ok, fail) => {
    const s = document.createElement('script'); s.src = 'lib/hanzi-writer.min.js';
    s.onload = () => ok(window.HanziWriter); s.onerror = () => { HWP = null; fail(new Error('hw')); };
    document.head.appendChild(s);
  });
  return HWP;
}
const strokeLoader = (ch, done, err) => fetch('data/strokes/' + encodeURIComponent(ch) + '.json')
  .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(done).catch(err);
function strokeColors() {
  const cs = getComputedStyle(document.documentElement), v = k => cs.getPropertyValue(k).trim();
  return {strokeColor: v('--text'), radicalColor: v('--t2'), outlineColor: v('--surface-3'), highlightColor: v('--blue'), drawingColor: v('--text')};
}
/* Ô vẽ chữ có lưới chữ 米 */
const strokeBoxes = (chars, size) => `<div class="strokes">${chars.map(ch => `<div class="scell"><div class="sbox" style="width:${size}px;height:${size}px" data-stroke="${esc(ch)}"></div><small data-scount="${esc(ch)}"></small></div>`).join('')}</div>`;
async function mountStrokes(root, size, {auto = false} = {}) {
  const boxes = [...root.querySelectorAll('[data-stroke]')]; if (!boxes.length) return [];
  let HW; try { HW = await loadHW(); } catch { return []; }
  const col = strokeColors(), ws = [];
  for (const box of boxes) {
    if (!box.isConnected) continue;
    const ch = box.dataset.stroke;
    const w = HW.create(box, ch, {
      width: size, height: size, padding: Math.round(size * .06), showOutline: true, showCharacter: true,
      strokeAnimationSpeed: 1.1, delayBetweenStrokes: 160, charDataLoader: strokeLoader, ...col,
      onLoadCharDataSuccess: d => { const c = root.querySelector(`[data-scount="${CSS.escape(ch)}"]`); if (c) c.textContent = `${d.strokes.length} nét`; },
      onLoadCharDataError: () => { box.classList.add('nodata'); box.textContent = ch; },
    });
    box._w = w; ws.push(w);
    box.onclick = e => { e.stopPropagation(); w.animateCharacter(); };
  }
  if (auto) playStrokes(ws);
  return ws;
}
async function playStrokes(ws) {
  for (const w of ws) await new Promise(r => { try { w.animateCharacter({onComplete: r}); } catch { r(); } });
}

/* ---------- Lộ trình HSK 2025: cấp → chủ đề → bài ---------- */
const HSK = {ready: null, lessons: new Map(), levels: []};
function loadHsk() {
  if (HSK.ready) return HSK.ready;
  HSK.ready = fetch('data/hsk2025.tsv').then(r => { if (!r.ok) throw new Error(r.status); return r.text(); }).then(t => {
    for (const l of t.split('\n')) {
      if (!l) continue;
      const [hanzi, pinyin, hanviet, nghia, tuloai, hsk, chude, nhom, bai] = l.split('\t');
      let L = HSK.lessons.get(bai);
      if (!L) { L = {bai, hsk, chude, nhom: [], words: []}; HSK.lessons.set(bai, L); if (!HSK.levels.includes(hsk)) HSK.levels.push(hsk); }
      if (nhom && !L.nhom.includes(nhom)) L.nhom.push(nhom);
      L.words.push({hanzi, pinyin, hanviet, nghia, tuloai, hsk, chude, bai, tags: `${hsk} · ${chude.replace(/^\d+\.\s*/, '')}`});
    }
  }).catch(e => { HSK.ready = null; throw e; });
  return HSK.ready;
}
const lessonNo = L => (L.bai.match(/Bài\s*(\d+)/) || [])[1] || '';
const lessonName = L => L.bai.replace(/^.*?Bài\s*\d+\s*·\s*/, '');
function lessonStat(L, deck) {
  let inDeck = 0, known = 0;
  for (const w of L.words) { const c = deck.get(w.hanzi); if (c) { inDeck++; if (c.srs.type === 2) known++; } }
  return {inDeck, known, n: L.words.length};
}
async function addLesson(L) {
  const deck = new Map(cards.map(c => [c.hanzi, c])), add = [], upd = [];
  for (const w of L.words) {
    const c = deck.get(w.hanzi);
    if (!c) add.push({...w});
    else if (!c.bai) { Object.assign(c, {bai: L.bai, hsk: c.hsk || w.hsk, chude: c.chude || w.chude}); upd.push(c); }
  }
  if (add.length) await importRecords(add);
  if (upd.length) await DB.putMany(upd);
  return add.length;
}
let focus = null;   // học riêng một bài: {bai, set, title, L}

/* ---------- Khung giao diện ---------- */
const view = () => $('#view');
let route = 'home', backFn = null;
const TAB_OF = {home: 'home', path: 'home', lesson: 'home', study: 'home', dict: 'dict', word: 'dict', list: 'list', edit: 'list', import: 'list', grammar: 'grammar', gram: 'grammar', quiz: 'grammar', settings: 'settings'};
const DEFAULT_BACK = {path: 'home', lesson: 'path', study: 'home', word: 'dict', edit: 'list', import: 'list', gram: 'grammar'};
const setTitle = t => { $('#title').textContent = t; document.title = t === 'Học Hán Tự' ? t : `${t} · Học Hán Tự`; };
function setActions(list = []) {
  const box = $('#topActions');
  box.innerHTML = list.map((a, k) => `<button class="iconbtn" data-a="${k}" aria-label="${esc(a.label)}" title="${esc(a.label)}">${icon(a.icon)}</button>`).join('');
  box.querySelectorAll('button').forEach(b => b.onclick = () => list[+b.dataset.a].fn());
}
let navId = 0;   // tăng mỗi lần chuyển màn hình, để màn hình tải chậm không vẽ đè màn hình mới
function go(r, opts = {}) {
  route = r; navId++;
  const b = 'back' in opts ? opts.back : DEFAULT_BACK[r];
  backFn = typeof b === 'function' ? b : b ? () => go(b) : null;
  document.body.classList.toggle('studying', r === 'study' || r === 'quiz');
  document.querySelectorAll('.tabs button').forEach(t => t.classList.toggle('on', t.dataset.go === TAB_OF[r]));
  $('#btnBack').hidden = !backFn;
  setActions();
  view().onpaste = null;
  window.scrollTo(0, 0);
  ({home: renderHome, path: renderPath, lesson: renderLesson, study: renderStudy, dict: renderDict, word: renderWord, list: renderList, edit: renderEdit, import: renderImport,
    settings: renderSettings, grammar: renderGrammarList, gram: renderGrammar, quiz: renderQuiz})[r](opts);
}
const goBack = () => backFn ? backFn() : go('home');

function bindCommon(root = view()) {
  root.querySelectorAll('[data-say]').forEach(b => b.onclick = e => { e.stopPropagation(); playWord(b.dataset.say); });
  root.querySelectorAll('[data-w]').forEach(b => b.onclick = e => {
    e.preventDefault(); e.stopPropagation();
    const ret = currentReturn(); go('word', {w: b.dataset.w, back: ret});
  });
}
/* Hàm quay lại đúng màn hình hiện tại (dùng khi mở từ điển từ nơi khác) */
let returnHook = null;
function currentReturn() {
  if (returnHook) return returnHook;
  const b = backFn, r = route;
  return () => go(r, {back: b});
}

function sayBtn(text, sm = true) { return `<button class="rbtn${sm ? ' sm' : ''}" data-say="${esc(text)}" aria-label="Nghe">${icon('sound')}</button>`; }
function exRow(zh, py, vi) {
  return `<div class="ex">${sayBtn(zh)}<div class="body"><div class="z hz">${esc(zh)}</div>${py ? `<div class="p">${colorPy(py)}</div>` : ''}${vi ? `<div class="v">${esc(vi)}</div>` : ''}</div></div>`;
}

/* ---------- Trang chủ ---------- */
function renderHome() {
  setTitle('Học Hán Tự'); returnHook = null; focus = null;
  const q = queues(); const learnCount = q.learn.length + q.learnLater.length;
  const total = q.learn.length + q.rev.length + q.neu.length;
  const mature = cards.filter(c => c.srs.type === 2 && c.srs.ivl >= 21).length;
  const nextLearn = q.learnLater[0];
  const soon = nextLearn && nextLearn.s.due - Date.now() < 20 * MIN;
  const st = streakInfo();
  view().innerHTML = `
  <button class="searchlink" id="hs">${icon('search')}<span>Tra từ: chữ Hán, pinyin, tiếng Việt</span></button>
  <div class="panel hero">
    <div class="stats">
      <div><b class="c-new">${q.neu.length}</b><small>Từ mới</small></div>
      <div><b class="c-learn">${learnCount}</b><small>Đang học</small></div>
      <div><b class="c-due">${q.rev.length}</b><small>Cần ôn</small></div>
    </div>
    <button class="btn primary block" id="go" ${total || soon ? '' : 'disabled'}>${total || soon ? icon('play') + 'Bắt đầu học' : icon('check') + 'Đã xong hôm nay'}</button>
    ${total ? `<div class="quick">${[5, 10, 15].map(m => `<button class="btn sm" data-min="${m}">${icon('timer')}${m} phút</button>`).join('')}</div>` : ''}
    <p class="note">${!total && nextLearn ? `Còn ${q.learnLater.length} thẻ đang học, quay lại sau ${fmtWait(nextLearn.s)}. ` : ''}Hôm nay: ${day.newDone} từ mới · ${day.revDone} lượt ôn</p>
  </div>
  ${backupDue() ? `<div class="group"><button class="rowi" id="bk">${icon('shield')}<div class="grow"><div class="t">Sao lưu tiến độ học</div><div class="s" style="white-space:normal">${S.lastBackup ? `Lần sao lưu gần nhất cách đây ${daysSinceBackup()} ngày.` : 'Bạn chưa sao lưu lần nào.'} Phòng khi trình duyệt xóa dữ liệu.</div></div>${icon('chevron', 'chev')}</button></div>` : ''}
  ${cards.length ? '' : `<div class="panel"><h2>Bắt đầu</h2><p class="muted">Chưa có từ nào. Nhập danh sách từ của bạn, thêm từ khi tra từ điển, hoặc dùng thử bộ mẫu 20 từ.</p>
    <div class="btns"><button class="btn primary" id="toImport">${icon('import')}Nhập từ vựng</button><button class="btn" id="sample">Dùng bộ mẫu</button></div></div>`}
  <div class="panel progress-panel">
    <div class="streak"><span class="flame${st.n ? ' on' : ''}">${icon('flame')}</span>
      <div class="grow"><b>${st.n} ngày liên tiếp</b><small>${S.vacation != null ? 'Đang nghỉ phép, chuỗi được giữ nguyên' : st.todayDone ? 'Hôm nay đã học, chuỗi được giữ' : st.n ? 'Học hôm nay để nối dài chuỗi' : 'Học hôm nay để bắt đầu chuỗi'} · còn ${st.left} lượt đóng băng tháng này</small></div></div>
    ${heatHtml()}
    ${hskBars()}
  </div>
  <div class="group">
    <button class="rowi" data-to="path">${icon('path')}<div class="grow"><div class="t">Lộ trình HSK 2025</div><div class="s">Học theo cấp, chủ đề và bài nhỏ</div></div>${icon('chevron', 'chev')}</button>
    <button class="rowi" data-to="list">${icon('cards')}<div class="grow"><div class="t">Từ vựng</div><div class="s">${fmtNum(cards.length)} từ · ${mature} đã thuộc</div></div>${icon('chevron', 'chev')}</button>
    <button class="rowi" data-to="grammar">${icon('book')}<div class="grow"><div class="t">Ngữ pháp</div><div class="s">${doneCount('g:', GRAMMAR)}/${GRAMMAR.length} bài HSK 1–3</div></div>${icon('chevron', 'chev')}</button>
    <button class="rowi" data-to="import">${icon('import')}<div class="grow"><div class="t">Nhập từ vựng</div><div class="s">Excel, Word, CSV, TXT, Anki</div></div>${icon('chevron', 'chev')}</button>
  </div>
  ${installHint()}`;
  $('#hs').onclick = () => go('dict');
  $('#go').onclick = () => { timer = null; sessionDone = 0; go('study'); };
  view().querySelectorAll('[data-min]').forEach(b => b.onclick = () => { timer = {end: Date.now() + b.dataset.min * MIN, min: +b.dataset.min}; sessionDone = 0; go('study'); });
  view().querySelectorAll('[data-to]').forEach(b => b.onclick = () => go(b.dataset.to, {back: 'home'}));
  $('#bk') && ($('#bk').onclick = async () => { await exportBackup(); if (route === 'home') renderHome(); });
  $('#toImport') && ($('#toImport').onclick = () => go('import', {back: 'home'}));
  $('#sample') && ($('#sample').onclick = loadSample);
  updateBadge();
}
function installHint() {
  if (isStandalone()) return '';
  const ua = navigator.userAgent;
  const how = isIOS() ? 'Mở bằng Safari, bấm nút Chia sẻ rồi chọn <b>Thêm vào MH chính</b>. Trên iPhone, app đã cài sẽ không bị Safari tự xóa tiến độ học khi lâu không mở.'
    : /Android/.test(ua) ? 'Mở bằng Chrome, bấm menu ⋮ rồi chọn <b>Cài đặt ứng dụng</b>.'
    : 'Mở bằng Chrome hoặc Edge, bấm biểu tượng <b>Cài đặt</b> ở cuối thanh địa chỉ.';
  return `<div class="group"><div class="rowi" style="cursor:default">${icon('device')}<div class="grow"><div class="t">Cài app vào máy</div><div class="s" style="white-space:normal">${how} Sau khi cài, app chạy cả khi không có mạng.</div></div></div></div>`;
}
async function loadSample() {
  const r = await fetch('sample-deck.json').then(r => r.json());
  const res = await importRecords(r.cards); toast(`Đã thêm ${res.added} từ mẫu`); go('home');
}

/* ---------- Màn hình lộ trình ---------- */
let pathLv = 'HSK1';
async function renderPath(opts = {}) {
  setTitle('Lộ trình HSK 2025'); returnHook = null; const my = navId;
  view().innerHTML = `<div class="loading"><span class="spin"></span>Đang tải lộ trình…</div>`;
  try { await loadHsk(); } catch { if (navId === my) view().innerHTML = `<div class="empty">${icon('info')}Không tải được lộ trình. Kiểm tra kết nối mạng.</div>`; return; }
  if (navId !== my) return;
  if (opts.lv) pathLv = opts.lv;
  if (!HSK.levels.includes(pathLv)) pathLv = HSK.levels[0];
  const deck = new Map(cards.map(c => [c.hanzi, c]));
  const lessons = [...HSK.lessons.values()].filter(L => L.hsk === pathLv);
  const topics = new Map(); for (const L of lessons) { if (!topics.has(L.chude)) topics.set(L.chude, []); topics.get(L.chude).push(L); }
  let tot = 0, kn = 0; const st = new Map(lessons.map(L => { const s = lessonStat(L, deck); tot += s.n; kn += s.known; return [L, s]; }));
  const next = lessons.find(L => st.get(L).known < st.get(L).n);
  view().innerHTML = `
    <div class="chipbar">${HSK.levels.map(l => `<button class="${l === pathLv ? 'on' : ''}" data-lv="${esc(l)}">${esc(l.replace('HSK', 'HSK '))}</button>`).join('')}</div>
    <div class="panel">
      <div class="lv-sum"><div><b>${fmtNum(tot)}</b><small>từ</small></div><div><b>${lessons.length}</b><small>bài</small></div><div><b>${topics.size}</b><small>chủ đề</small></div><div><b>${fmtNum(kn)}</b><small>đã thuộc</small></div></div>
      <div class="pbar"><i style="width:${tot ? kn / tot * 100 : 0}%"></i></div>
      ${next ? `<button class="btn primary block" id="cont" style="margin-top:14px">${icon('play')}${st.get(next).inDeck ? 'Học tiếp' : 'Bắt đầu'}: Bài ${lessonNo(next)} · ${esc(lessonName(next))}</button>` : `<p class="note center">Bạn đã thuộc hết từ của cấp này.</p>`}
    </div>
    ${[...topics].map(([t, Ls]) => `<div class="label">${esc(t.replace(/^\d+\.\s*/, ''))}</div><div class="group">${Ls.map(L => {
      const s = st.get(L), done = s.known === s.n;
      return `<button class="rowi" data-bai="${esc(L.bai)}"><span class="lnum${done ? ' done' : s.inDeck ? ' on' : ''}">${done ? icon('check') : lessonNo(L)}</span>
        <div class="grow"><div class="t">${esc(lessonName(L))}</div><div class="s">${s.n} từ · ${esc(L.nhom.slice(0, 3).join(', '))}</div></div>
        <span class="end small">${s.inDeck ? `${s.known}/${s.n}` : ''}</span>${icon('chevron', 'chev')}</button>`;
    }).join('')}</div>`).join('')}
    <p class="small dim" style="margin-top:14px">Từ vựng theo đề cương HSK 3.0 (2025), chia theo chủ đề ngữ nghĩa, mỗi bài 8 đến 20 từ. Học xong một bài, từ sẽ được ôn lại theo lịch như các thẻ khác.</p>`;
  view().querySelectorAll('[data-lv]').forEach(b => b.onclick = () => go('path', {lv: b.dataset.lv, back: backFn}));
  view().querySelectorAll('[data-bai]').forEach(b => b.onclick = () => go('lesson', {bai: b.dataset.bai}));
  $('#cont') && ($('#cont').onclick = () => go('lesson', {bai: next.bai}));
}
async function renderLesson(opts) {
  const my = navId;
  try { await loadHsk(); } catch { if (navId === my) view().innerHTML = `<div class="empty">${icon('info')}Không tải được lộ trình. Kiểm tra kết nối mạng.</div>`; return; }
  if (navId !== my) return;
  const L = HSK.lessons.get(opts.bai); if (!L) return go('path');
  const self = {bai: L.bai, back: backFn};
  returnHook = () => go('lesson', self);
  setTitle(`${L.hsk.replace('HSK', 'HSK ')} · Bài ${lessonNo(L)}`);
  const deck = new Map(cards.map(c => [c.hanzi, c])), s = lessonStat(L, deck);
  const list = [...HSK.lessons.values()], idx = list.indexOf(L), nextL = list[idx + 1];
  view().innerHTML = `
    <div class="panel">
      <h2>${esc(lessonName(L))}</h2>
      <p class="muted small" style="margin:0 0 12px">${s.n} từ · ${esc(L.nhom.join(', '))}</p>
      <div class="pbar"><i style="width:${s.known / s.n * 100}%"></i></div>
      <p class="small dim" style="margin:6px 0 14px">${s.inDeck ? `Đã thêm ${s.inDeck}/${s.n} từ vào bộ thẻ · thuộc ${s.known} từ` : 'Chưa thêm vào bộ thẻ'}</p>
      <button class="btn primary block" id="learn">${icon('play')}Học bài này</button>
      <div class="btns" style="margin-top:8px">${s.inDeck < s.n ? `<button class="btn" id="addL">${icon('plus')}Thêm vào bộ thẻ</button>` : ''}${nextL ? `<button class="btn ghost" id="nextL">Bài tiếp${icon('chevron')}</button>` : ''}</div>
    </div>
    <div class="group">${L.words.map(w => {
      const c = deck.get(w.hanzi), sr = c && c.srs;
      const b = !c ? ['Chưa thêm', ''] : sr.type === 0 ? ['Mới', 'new'] : sr.type === 2 ? [fmtDays(sr.due - today()), 'rev'] : ['Đang học', 'learn'];
      return `<button class="word" data-word="${esc(w.hanzi)}"><div class="h hz">${colorHanzi(w.hanzi, w.pinyin)}</div>
        <div class="m"><div class="p">${colorPy(w.pinyin)} <span class="dim small">${esc(w.hanviet.toLowerCase())}</span></div><div class="d">${esc(w.nghia)}</div></div>
        <span class="tag ${b[1]}">${b[0]}</span></button>`;
    }).join('')}</div>`;
  view().querySelectorAll('[data-word]').forEach(b => b.onclick = () => go('word', {w: b.dataset.word, back: () => go('lesson', self)}));
  $('#learn').onclick = async () => {
    const n = await addLesson(L);
    focus = {bai: L.bai, set: new Set(L.words.map(w => w.hanzi)), title: `Bài ${lessonNo(L)} · ${lessonName(L)}`, L};
    timer = null; sessionDone = 0;
    if (n) toast(`Đã thêm ${n} từ vào bộ thẻ`);
    go('study', {back: () => { focus = null; go('lesson', self); }});
  };
  $('#addL') && ($('#addL').onclick = async () => { const n = await addLesson(L); toast(`Đã thêm ${n} từ. Từ mới sẽ xuất hiện trong lượt học hằng ngày.`); go('lesson', self); });
  $('#nextL') && ($('#nextL').onclick = () => go('lesson', {bai: nextL.bai, back: self.back}));
}

/* ---------- Tra từ ---------- */
let dictQ = '', HISTW = [];
async function addHist(w) { HISTW = [w, ...HISTW.filter(x => x !== w)].slice(0, 30); await DB.set('hist', HISTW); }
function renderDict() {
  setTitle('Tra từ'); returnHook = null;
  view().innerHTML = `<div class="search">${icon('search')}<input id="dq" type="search" enterkeyhint="search" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Chữ Hán, pinyin hoặc tiếng Việt" value="${esc(dictQ)}"></div><div id="dres"></div>`;
  const inp = $('#dq'); let h;
  const run = async () => {
    const box = $('#dres'); if (!box) return;
    if (!D.loaded) box.innerHTML = `<div class="loading"><span class="spin"></span>Đang tải từ điển (khoảng 4 MB, chỉ lần đầu)…</div>`;
    try { await loadDict(); } catch (e) {
      box.innerHTML = `<div class="empty">${icon('info')}Không tải được từ điển. Kiểm tra kết nối mạng rồi thử lại.<div style="margin-top:12px"><button class="btn sm" id="retry">Thử lại</button></div></div>`;
      $('#retry').onclick = run; return;
    }
    if (route !== 'dict' || !$('#dres')) return;
    drawDictResults(box);
  };
  inp.oninput = () => { dictQ = inp.value; clearTimeout(h); h = setTimeout(run, 180); };
  inp.onkeydown = e => { if (e.key === 'Enter') { clearTimeout(h); dictQ = inp.value; run(); inp.blur(); } };
  run();
  if (matchMedia('(pointer: fine)').matches) inp.focus();
}
function wordRow(w, ids, deck) {
  const pys = [...new Set(ids.map(i => D.p[i]))];
  return `<button class="word" data-word="${esc(w)}"><div class="h hz">${pys.length === 1 ? colorHanzi(w, pys[0]) : esc(w)}</div><div class="m"><div class="p">${pys.map(colorPy).join(' · ')}${deck.has(w) ? ' <span class="pill">Đã có thẻ</span>' : ''}</div><div class="d">${esc(shortDef(ids))}</div></div></button>`;
}
function drawDictResults(box) {
  const q = dictQ.trim(), deck = new Set(cards.map(c => c.hanzi));
  const bindRows = () => box.querySelectorAll('[data-word]').forEach(b => b.onclick = () => go('word', {w: b.dataset.word, back: 'dict'}));
  if (!q) {
    const hist = HISTW.filter(w => D.idx.has(w));
    box.innerHTML = hist.length
      ? `<div class="label">Tra gần đây</div><div class="group">${hist.slice(0, 15).map(w => wordRow(w, entriesOf(w), deck)).join('')}</div>`
      : `<div class="empty">${icon('dict')}${fmtNum(D.s.length)} mục từ Trung – Việt<div class="small dim" style="margin-top:6px">Gõ chữ Hán (giản thể hoặc phồn thể), pinyin không cần dấu như <i>nihao</i>, hoặc nghĩa tiếng Việt như <i>máy tính</i>. Có thể dán cả câu để tách từ.</div></div>`;
    bindRows(); return;
  }
  const t0 = performance.now();
  const res = searchDict(q), groups = groupIds(res.ids);
  const segHtml = res.seg ? `<div class="label">Tách từ trong câu</div><div class="seglist" style="margin-bottom:6px">${res.seg.map(s => `<button class="hz" data-word="${esc(s)}">${esc(s)}</button>`).join('')}</div>` : '';
  box.innerHTML = segHtml + (groups.length
    ? `<div class="count">${groups.length >= 60 ? 'Hơn 60' : groups.length} kết quả · ${Math.max(1, Math.round(performance.now() - t0))} ms</div><div class="group">${groups.map(([w, ids]) => wordRow(w, ids, deck)).join('')}</div>`
    : res.seg ? '' : `<div class="empty">${icon('search')}Không tìm thấy “${esc(q)}”.</div>`);
  bindRows();
}

async function renderWord(opts) {
  const w = opts.w, my = navId; setTitle(w);
  view().innerHTML = `<div class="loading"><span class="spin"></span>Đang tải từ điển…</div>`;
  try { await Promise.all([loadDict(), loadChars()]); } catch { if (navId === my) view().innerHTML = `<div class="empty">${icon('info')}Không tải được từ điển. Kiểm tra kết nối mạng.</div>`; return; }
  if (navId !== my) return;
  const e = entriesOf(w), simp = e.length ? D.s[e[0]] : w;
  const trad = [...new Set(e.map(i => D.t[i]).filter(Boolean))].join(', ');
  const chars = [...simp].filter(isHan);
  const card = cards.find(c => c.hanzi === simp || c.hanzi === w);
  const self = {w, back: backFn};
  returnHook = () => go('word', self);
  if (e.length) addHist(simp);
  const human = !!audioKey(simp);
  const senseHtml = i => sensesOf(i).map(s => {
    const cl = isClassifier(s);
    const txt = esc(cl ? s.replace(/^Lượng từ:\s*/, '') : s).replace(/(\p{Script=Han}+)/gu, '<a href="#" class="hz" data-w="$1">$1</a>');
    return `<li>${cl ? '<span class="dim">Lượng từ: </span>' : ''}${txt}</li>`;
  }).join('');
  const charsHtml = chars.length > 1 ? `<div class="label">Từng chữ</div><div class="group">${[...new Set(chars)].map(ch => {
    const ce = mainEntries(ch);
    return `<button class="word" data-word="${esc(ch)}"><div class="h hz">${esc(ch)}</div><div class="m"><div class="p">${[...new Set(ce.map(i => D.p[i]))].map(colorPy).join(' · ') || '—'}${hvOf(ch).length ? ` <span class="dim">· ${esc(hvOf(ch).slice(0, 3).join(', '))}</span>` : ''}</div><div class="d">${esc(shortDef(ce.slice(0, 2), 2))}</div></div>${icon('chevron', 'chev')}</button>`;
  }).join('')}</div>` : '';
  let related = '';
  if (chars.length === 1 && e.length) {
    const deck = new Set(cards.map(c => c.hanzi)), list = [];
    for (let i = 0; i < D.s.length; i++) if (D.s[i] !== simp && D.s[i].includes(simp) && [...D.s[i]].length <= 4 && !isProper(i)) list.push(i);
    list.sort((a, b) => rankOf(a, deck) - rankOf(b, deck));
    const g = groupIds(list, 10);
    if (g.length) related = `<div class="label">Từ thường gặp có chữ ${esc(simp)}</div><div class="group">${g.map(([x, ids]) => wordRow(x, ids, deck)).join('')}</div>`;
  }
  view().innerHTML = `
    <div class="entry-head">
      <div class="big hz">${e.length && new Set(e.map(i => D.p[i])).size === 1 ? colorHanzi(simp, D.p[e[0]]) : esc(simp)}</div>
      ${trad ? `<div class="trad">Phồn thể <span class="hz">${esc(trad)}</span></div>` : ''}
      ${chars.some(ch => hvOf(ch).length) ? `<div class="chips">${chars.map(ch => `<button class="chip" data-word="${esc(ch)}"><b class="hz">${esc(ch)}</b><span>${esc(hvOf(ch).slice(0, 3).join(', ') || '—')}</span></button>`).join('')}</div>` : ''}
    </div>
    ${e.length ? e.map((i, k) => `<div class="panel">
      <div class="reading">${sayBtn(simp, false)}<span class="py">${colorPy(D.p[i])}</span>${k === 0 ? `<span style="flex:1"></span><span class="badge-voice">${icon('wave')}${human && S.humanVoice ? 'Giọng người thật' : 'Giọng máy'}</span>` : ''}</div>
      <ol class="senses">${senseHtml(i)}</ol></div>`).join('')
      : `<div class="empty">${icon('info')}Từ này chưa có trong từ điển offline.</div>`}
    <div class="btns" style="margin:4px 0 4px">
      ${e.length ? (card ? `<button class="btn" id="open">${icon('cards')}Mở thẻ của từ này</button>` : `<button class="btn primary" id="add">${icon('plus')}Thêm vào bộ thẻ</button>`) : ''}
      <a class="btn ghost" href="https://hanzii.net/search/word/${encodeURIComponent(simp)}?hl=vi" target="_blank" rel="noopener">${icon('external')}Xem ví dụ trên Hanzii</a>
    </div>
    ${chars.length ? `<div class="label">Thứ tự nét viết</div><div class="panel spanel">${strokeBoxes([...new Set(chars)], 132)}
      <div class="btns" style="margin-top:12px"><button class="btn sm" id="sPlay">${icon('play')}Xem lại cách viết</button><button class="btn sm" id="sQuiz">${icon('edit')}Tập viết</button></div>
      <p class="small dim" id="sMsg" style="margin:8px 0 0">Chạm vào từng chữ để xem lại. Nét màu cam là bộ thủ.</p></div>` : ''}
    ${chars.some(ch => CH.map.has(ch)) ? `<div class="label">Cấu tạo chữ, bộ thủ</div>${[...new Set(chars)].map(charPanel).join('')}` : ''}
    ${charsHtml}${related}
    <p class="small dim" style="margin-top:16px">Nghĩa tiếng Việt từ CVDICT (dịch máy từ CC-CEDICT, có thể chưa chính xác). Âm Hán Việt theo Thiều Chửu.</p>`;
  bindCommon();
  view().querySelectorAll('[data-word]').forEach(b => b.onclick = () => go('word', {w: b.dataset.word, back: () => go('word', self)}));
  if (chars.length) mountStrokes(view(), 132, {auto: true}).then(ws => {
    if (!ws.length) return;
    $('#sPlay') && ($('#sPlay').onclick = () => { ws.forEach(w => w.showCharacter()); playStrokes(ws); });
    $('#sQuiz') && ($('#sQuiz').onclick = () => {
      $('#sMsg').textContent = 'Viết từng nét vào ô theo đúng thứ tự. Sai 2 lần sẽ có gợi ý.';
      let k = 0;
      const next = () => {
        if (k >= ws.length) { $('#sMsg').textContent = 'Bạn đã viết xong. Bấm “Tập viết” để luyện lại.'; return; }
        const w = ws[k++];
        w.quiz({showHintAfterMisses: 2, onComplete: s => { toast(s.totalMistakes ? `Xong “${s.character}”, sai ${s.totalMistakes} lần` : `Viết đúng “${s.character}”`); next(); }});
      };
      ws.forEach(w => w.hideCharacter()); next();
    });
  });
  $('#add') && ($('#add').onclick = async () => {
    const info = dictInfo(simp); if (!info) return;
    const res = await importRecords([info]);
    toast(res.added ? `Đã thêm “${simp}” vào bộ thẻ` : 'Từ này đã có trong bộ thẻ');
    go('word', self);
  });
  $('#open') && ($('#open').onclick = () => go('edit', {id: card.id, back: () => go('word', self)}));
}

/* ---------- Ngữ pháp ---------- */
let PROG = {};
const doneCount = (pre, list) => list.filter(x => PROG[pre + x.id] === 100).length;
async function saveProg(key, pct) { PROG[key] = Math.max(PROG[key] || 0, pct); await DB.set('prog', PROG); }

function renderGrammarList() {
  setTitle('Ngữ pháp'); returnHook = null;
  view().innerHTML = `<p class="muted small" style="margin:4px 4px 0">Học lần lượt từ trên xuống. Mỗi bài gồm công thức, giải thích, ví dụ có phát âm và 2 câu luyện tập.</p>` +
    [1, 2, 3].map(l => `<div class="label">HSK ${l}</div><div class="group">${GRAMMAR.filter(g => g.lv === l).map(g => {
      const p = PROG['g:' + g.id];
      return `<button class="rowi" data-id="${g.id}"><div class="grow"><div class="t">${esc(g.t)}</div><div class="s hz">${esc(g.f)}</div></div>
        <span class="end">${p === 100 ? icon('check') : p != null ? p + '%' : ''}</span>${icon('chevron', 'chev')}</button>`;
    }).join('')}</div>`).join('');
  view().querySelectorAll('[data-id]').forEach(el => el.onclick = () => go('gram', {id: el.dataset.id}));
}
function renderGrammar(opts) {
  const id = opts.id, i = GRAMMAR.findIndex(g => g.id === id), g = GRAMMAR[i];
  setTitle(`HSK ${g.lv}`);
  view().innerHTML = `<div class="panel"><h2>${esc(g.t)}</h2>
      <div class="formula hz">${esc(g.f)}</div>
      <p style="margin:0">${esc(g.x)}</p></div>
    <div class="label">Ví dụ</div>
    <div class="panel" style="padding:6px 16px">${g.ex.map(e => exRow(e[0], e[1], e[2])).join('')}</div>
    <button class="btn primary block" id="doQuiz">${icon('edit')}Luyện tập (${g.q.length} câu)</button>
    <div class="btns" style="margin-top:8px">${i > 0 ? `<button class="btn ghost" id="prev">${icon('back')}Bài trước</button>` : ''}${i < GRAMMAR.length - 1 ? `<button class="btn ghost" id="next">Bài sau${icon('chevron')}</button>` : ''}</div>`;
  bindCommon();
  $('#doQuiz').onclick = () => startQuiz({title: g.t, qs: g.q, key: 'g:' + g.id, back: () => go('gram', {id})});
  $('#prev') && ($('#prev').onclick = () => go('gram', {id: GRAMMAR[i - 1].id}));
  $('#next') && ($('#next').onclick = () => go('gram', {id: GRAMMAR[i + 1].id}));
}
let QZ = null;
function startQuiz(cfg) { QZ = {...cfg, i: 0, right: 0, wrong: [], answered: false}; go('quiz', {back: cfg.back}); }
function renderQuiz() {
  const z = QZ; setTitle('Luyện tập');
  if (z.i >= z.qs.length) {
    const pct = Math.round(z.right / z.qs.length * 100); saveProg(z.key, pct);
    view().innerHTML = `<div class="done"><div class="mark">${icon(pct === 100 ? 'check' : 'reset')}</div>
      <h2>Đúng ${z.right}/${z.qs.length} câu</h2><p class="muted">${pct === 100 ? 'Bạn đã nắm vững điểm ngữ pháp này.' : 'Xem lại đáp án bên dưới rồi làm lại nhé.'}</p></div>
      ${z.wrong.length ? `<div class="group">${z.wrong.map(q => `<div class="rowi" style="cursor:default;align-items:flex-start"><div class="grow"><div class="t hz">${esc(q.q)}</div><div class="s" style="white-space:normal">Đáp án: <b>${esc(q.o[q.a])}</b>. ${esc(q.e)}</div></div></div>`).join('')}</div>` : ''}
      <div class="btns"><button class="btn" id="again">${icon('reset')}Làm lại</button><button class="btn primary" id="fin">Xong</button></div>`;
    $('#again').onclick = () => startQuiz(z); $('#fin').onclick = () => z.back();
    return;
  }
  const q = z.qs[z.i]; z.answered = false;
  view().innerHTML = `<div class="studybar"><div class="progress"><div style="width:${z.i / z.qs.length * 100}%"></div></div><span>${z.i + 1}/${z.qs.length}</span></div>
    <div class="panel"><div class="qtext hz">${esc(q.q)}</div></div>
    <div id="opts">${q.o.map((o, k) => `<button class="opt hz" data-k="${k}">${esc(o)}</button>`).join('')}</div>
    <div id="fb"></div>`;
  view().querySelectorAll('.opt').forEach(b => b.onclick = () => {
    if (z.answered) return; z.answered = true; const k = +b.dataset.k, ok = k === q.a;
    if (ok) z.right++; else z.wrong.push(q);
    view().querySelectorAll('.opt').forEach(x => { const kk = +x.dataset.k; x.classList.add(kk === q.a ? 'ok' : kk === k ? 'bad' : 'dim'); });
    $('#fb').innerHTML = `<div class="feedback">${ok ? '<b class="ok">Chính xác.</b>' : '<b class="bad">Chưa đúng.</b>'} ${esc(q.e)}</div><button class="btn primary block" id="nx">Tiếp tục</button>`;
    $('#nx').onclick = () => { z.i++; renderQuiz(); };
  });
}

/* ---------- Màn hình học: lật qua lại, hoàn tác, 3 chiều ôn, buổi học theo phút ---------- */
let cur = null, curDir = 'hv', shown = false, revealed = false, sessionDone = 0, flipping = false, busy = false;
let timer = null, tick = null;   // timer: {end, min} khi học theo phút
const HIST = [];   // các lần chấm điểm gần nhất, để hoàn tác
function illusHtml(c, back) {
  if (c.image) return `<div class="illus"><img src="${esc(c.image)}" alt="Minh họa ${esc(c.hanzi)}" onerror="this.parentNode.innerHTML='<div class=&quot;emo&quot;>${esc(c.emoji || autoEmoji(c))}</div>'"></div>`;
  if (c.emoji) return `<div class="illus"><div class="emo">${esc(c.emoji)}</div></div>`;
  if (!back) return '';     // hình tự gợi ý chỉ hiện ở mặt sau để không lộ nghĩa
  const a = autoEmoji(c);
  if (a) return `<div class="illus"><div class="emo" title="Hình gợi ý tự động">${esc(a)}</div></div>`;
  return `<div class="illus"><button class="addimg" id="addImg">${icon('image')}Thêm hình minh họa</button></div>`;
}
function frontHtml(c, d) {
  const hint = `<div class="hint">${icon('flip')}Chạm để lật thẻ</div>`;
  if (d === 'vh') return `<div class="prompt">Nhớ chữ Hán và cách đọc</div>${S.imgFront ? illusHtml(c) : ''}
    <div class="meaning-front">${esc(c.nghia || '(chưa có nghĩa)')}</div>${c.hanviet ? `<div class="hvf">${esc(c.hanviet)}</div>` : ''}${c.tuloai ? `<div class="pos">${esc(c.tuloai)}</div>` : ''}${hint}`;
  if (d === 'au') return `<div class="prompt">Nghe và nhớ nghĩa</div>
    <button class="rbtn listen" data-say="${esc(c.hanzi)}" aria-label="Nghe lại">${icon('sound')}</button>
    <div class="hint">${icon('flip')}Chạm loa để nghe lại, chạm thẻ để lật</div>`;
  return `${S.imgFront ? illusHtml(c) : ''}<div class="hanzi hz${[...c.hanzi].length > 3 ? ' long' : ''}">${esc(c.hanzi)}</div>${hint}`;
}
function backHtml(c, d) {
  const chars = [...c.hanzi].filter(isHan);
  const long = (c.nghia || '').length > 40;
  const notes = sandhiNotes(c.hanzi, c.pinyin);
  return `<div class="back">
    ${illusHtml(c, true)}
    <div class="head">
      <div class="hz">${colorHanzi(c.hanzi, c.pinyin)}</div>
      <p class="pinyin">${colorPy(c.pinyin) || '<span class="dim">(chưa có pinyin)</span>'}</p>
      ${c.hanviet ? `<div class="hv">${esc(c.hanviet)}</div>` : ''}
      <div class="meaning${long ? ' long' : ''}">${esc(c.nghia) || '<span class="dim">(chưa có nghĩa)</span>'}</div>
      ${c.tuloai ? `<div class="pos">${esc(c.tuloai)}</div>` : ''}
      ${notes.length ? `<div class="sandhi">${notes.map(esc).join('<br>')}</div>` : ''}
    </div>
    <div class="sect"><h3>Phân tích</h3>
      ${c.phantich ? `<div class="txt">${esc(c.phantich)}</div>` : `<div class="txt hz">${chars.map(ch => `<a href="#" data-w="${esc(ch)}">${esc(ch)}</a>`).join(' + ')}</div>`}</div>
    ${chars.length ? `<div class="sect"><h3>Thứ tự nét · chạm để xem</h3>${strokeBoxes([...new Set(chars)], 88)}</div>` : ''}
    ${CH.map.size && chars.some(ch => CH.map.has(ch)) ? `<div class="sect"><h3>Bộ thủ, cấu tạo</h3>${[...new Set(chars)].map(charLine).join('')}</div>` : ''}
    ${c.meonho ? `<div class="sect"><h3>Mẹo nhớ</h3><div class="txt">${esc(c.meonho)}</div></div>` : ''}
    ${c.vidu.length ? `<div class="sect"><h3>Ví dụ</h3>${c.vidu.map(e => exRow(e.zh, e.py, e.vi)).join('')}</div>` : ''}
    <div class="sect btns"><button class="btn sm ghost" data-w="${esc(c.hanzi)}">${icon('dict')}Từ điển</button><button class="btn sm ghost" id="memeCur">${icon('image')}Tìm meme</button></div>
  </div>`;
}
const fmtClock = ms => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
function startTick() {
  clearInterval(tick);
  const upd = () => { const el = $('#tmr'); if (!el || !timer || route !== 'study') { clearInterval(tick); return; } el.textContent = fmtClock(Math.max(0, timer.end - Date.now())); };
  upd(); tick = setInterval(upd, 1000);
}
function doneScreen(timeUp) {
  view().innerHTML = `<div class="done"><div class="mark">${icon(timeUp ? 'timer' : 'check')}</div><h2>${timeUp ? `Hết ${timer.min} phút` : focus ? 'Xong bài này' : 'Xong rồi'}</h2>
    <p class="muted">Bạn đã học ${sessionDone} thẻ trong lượt này.<br>${timeUp ? 'Các thẻ còn lại vẫn chờ bạn ở lần sau.' : 'Các từ sẽ quay lại đúng lúc bạn sắp quên.'}</p>
    <div class="btns">${HIST.length ? `<button class="btn" id="undo">${icon('undo')}Hoàn tác</button>` : ''}${timeUp ? `<button class="btn" id="more5">${icon('timer')}Thêm 5 phút</button>` : ''}<button class="btn primary" id="home">${focus ? 'Về bài học' : 'Về trang chủ'}</button></div></div>`;
  $('#home').onclick = () => { sessionDone = 0; timer = null; if (focus) { const b = focus.L.bai; focus = null; go('lesson', {bai: b}); } else go('home'); };
  $('#undo') && ($('#undo').onclick = undo);
  $('#more5') && ($('#more5').onclick = () => { timer = {end: Date.now() + 5 * MIN, min: timer.min + 5}; renderStudy(); });
  updateBadge();
}
function renderStudy(opts = {}) {
  setTitle(focus ? focus.title : timer ? `Học ${timer.min} phút` : 'Học'); returnHook = null;
  let it = null;
  if (opts.card) { const c = cards.find(x => x.id === opts.card); if (c) it = {c, d: opts.dir || 'hv'}; }
  const timeUp = !it && timer && Date.now() >= timer.end;
  if (!it && !timeUp) it = nextCard(!!timer, opts.avoid);
  cur = it && it.c; curDir = it ? it.d : 'hv';
  shown = revealed = !!(opts.card && opts.revealed && it);
  if (!it) return doneScreen(timeUp);
  const q = queues(); const left = q.learn.length + q.rev.length + q.neu.length;
  const pct = sessionDone / Math.max(1, sessionDone + left) * 100;
  const s = getSrs(cur, curDir);
  const tag = {0: ['Từ mới', 'new'], 1: ['Đang học', 'learn'], 3: ['Học lại', 'learn'], 2: ['Ôn tập', 'rev']}[s.type];
  view().innerHTML = `
    <div class="studybar"><div class="progress"><div style="width:${pct}%"></div></div>
      <span class="tag ${tag[1]}">${tag[0]}${dirsOn().length > 1 ? ' · ' + DIR_NAME[curDir] : ''}</span>${timer ? `<span id="tmr" class="tmr"></span>` : `<span>${left}</span>`}</div>
    <div class="stage"><div class="card" id="card" role="button" tabindex="0" aria-label="Lật thẻ"></div></div>
    <div class="toolbar">
      <button class="rbtn" id="tUndo" aria-label="Hoàn tác, quay lại từ trước" title="Hoàn tác (Z)" ${HIST.length ? '' : 'disabled'}>${icon('undo')}</button>
      <button class="rbtn" id="tSay" aria-label="Nghe phát âm" title="Nghe (R)">${icon('sound')}</button>
      <button class="rbtn" id="tFlip" aria-label="Lật thẻ" title="Lật (F)">${icon('flip')}</button>
      <button class="rbtn" id="tEdit" aria-label="Sửa thẻ" title="Sửa (E)">${icon('edit')}</button>
    </div>
    <div class="answers" id="answers"></div>`;
  $('#card').onclick = e => { if (e.target.closest('button,a,img') || String(getSelection())) return; flip(); };
  $('#tUndo').onclick = undo;
  $('#tSay').onclick = () => playWord(cur.hanzi);
  $('#tFlip').onclick = flip;
  $('#tEdit').onclick = editCur;
  drawCard(); drawAnswers();
  if (timer) startTick();
  if (curDir === 'au' && !shown) playWord(cur.hanzi);
}
function editCur() {
  if (!cur) return; const id = cur.id, d = curDir, rv = revealed;
  go('edit', {id, fromStudy: true, back: () => go('study', {card: id, dir: d, revealed: rv})});
}
function drawCard() {
  const el = $('#card'); if (!el || !cur) return;
  el.classList.toggle('back-side', shown);
  el.innerHTML = shown ? backHtml(cur, curDir) : frontHtml(cur, curDir);
  const id = cur.id, d = curDir;
  returnHook = () => go('study', {card: id, dir: d, revealed: true});
  bindCommon(el);
  if (shown) mountStrokes(el, 88);
  if (shown && !EMO.z.size) loadEmoji().then(() => { if (cur && cur.id === id && shown && $('#addImg') && autoEmoji(cur)) drawCard(); });
  $('#addImg') && ($('#addImg').onclick = e => { e.stopPropagation(); editCur(); });
  $('#memeCur') && ($('#memeCur').onclick = e => { e.stopPropagation(); window.open(memeLinks(cur.hanzi).baidu, '_blank'); });
}
function drawAnswers() {
  const box = $('#answers'); if (!box) return;
  if (!revealed) {
    box.innerHTML = `<button class="btn primary block" id="show" style="grid-column:1/-1">Lật xem đáp án</button>`;
    $('#show').onclick = flip; return;
  }
  const s = getSrs(cur, curDir), labels = ['Quên', 'Khó', 'Nhớ', 'Dễ'];
  box.innerHTML = labels.map((l, i) => `<button class="a${i + 1}" data-r="${i + 1}">${l}<small>${fmtWait(schedule(s, i + 1))}</small></button>`).join('');
  box.querySelectorAll('button').forEach(b => b.onclick = () => answer(+b.dataset.r));
}
function flip() {
  const el = $('#card'); if (!el || !cur || flipping) return;
  flipping = true; el.classList.add('turn');
  const first = !shown && !revealed;
  if (first && S.autoSpeak && curDir !== 'au') playWord(cur.hanzi);   // gọi ngay trong lúc chạm để iOS cho phép phát âm
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  setTimeout(() => {
    shown = !shown;
    if (first) { revealed = true; drawAnswers(); }
    drawCard();
    requestAnimationFrame(() => { el.classList.remove('turn'); setTimeout(() => flipping = false, reduce ? 0 : 170); });
  }, reduce ? 0 : 170);
}
async function answer(r) {
  if (!cur || !revealed || busy) return;
  busy = true; const id = cur.id;
  try {
    const s = getSrs(cur, curDir), was = s.type;
    HIST.push({id, d: curDir, srs: {...s}, last: cur.last, day: {...day}, done: sessionDone, t: today()});
    if (HIST.length > 200) HIST.shift();
    setSrs(cur, curDir, schedule(s, r)); cur.last = Date.now();
    if (was === 0) { if (curDir === 'hv') day.newDone++; else day.newDirDone = (day.newDirDone || 0) + 1; }
    else if (was === 2) day.revDone++;
    sessionDone++;
    await DB.put(cur); await DB.set('day', day); await logStudy(today(), 1);
  } finally { busy = false; }
  renderStudy({avoid: id});
}
async function undo() {
  if (busy) return;
  const u = HIST.pop(); if (!u) return toast('Chưa có lượt nào để hoàn tác');
  const c = cards.find(x => x.id === u.id); if (!c) return undo();
  busy = true;
  try {
    setSrs(c, u.d || 'hv', u.srs); c.last = u.last;
    if (u.day.day === day.day) day = u.day;
    sessionDone = u.done;
    await DB.put(c); await DB.set('day', day); await logStudy(u.t, -1);
  } finally { busy = false; }
  const o = {card: c.id, dir: u.d || 'hv', revealed: true};
  if (route === 'study') renderStudy(o); else go('study', o);
  toast(`Đã hoàn tác “${c.hanzi}”. Chọn lại mức nhớ.`);
}
document.addEventListener('keydown', e => {
  if (route !== 'study' || e.target.matches('input,textarea,select') || e.altKey) return;
  const k = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); undo(); return; }
  if (e.ctrlKey || e.metaKey) return;
  if (k === ' ' || k === 'enter') { e.preventDefault(); revealed && shown ? answer(3) : flip(); }
  else if (k === 'f' || k === 'arrowup' || k === 'arrowdown') { e.preventDefault(); flip(); }
  else if (k === 'z' || k === 'backspace') { e.preventDefault(); undo(); }
  else if (k === 'r' || k === 'p') cur && playWord(cur.hanzi);
  else if (k === 'e') editCur();
  else if (revealed && '1234'.includes(k)) answer(+k);
});

/* ---------- Danh sách từ ---------- */
let listFilter = '', listLevel = '', listShow = 200;
function renderList() {
  setTitle('Từ vựng'); returnHook = null;
  setActions([{icon: 'import', label: 'Nhập từ vựng', fn: () => go('import')}, {icon: 'plus', label: 'Thêm từ', fn: () => go('edit')}]);
  const groups = new Map();   // cấp độ → các chủ đề
  for (const c of [...cards].sort((a, b) => a.order - b.order)) {
    const l = c.hsk || (c.chude ? 'Khác' : ''); if (!l) continue;
    if (!groups.has(l)) groups.set(l, new Set()); if (c.chude) groups.get(l).add(c.chude);
  }
  const hasF = groups.size > 0;
  if (listLevel && !hasF) listLevel = '';
  view().innerHTML = `<div class="search">${icon('search')}<input id="q" type="search" autocomplete="off" placeholder="Tìm trong ${fmtNum(cards.length)} từ của bạn" value="${esc(listFilter)}"></div>
    ${hasF ? `<select id="lv" style="margin-bottom:12px"><option value="">Tất cả từ</option>${[...groups].map(([l, ts]) => `<optgroup label="${esc(l)}"><option value="${esc('l:' + l)}">${esc(l)} · tất cả</option>${[...ts].map(t => `<option value="${esc('t:' + l + '|' + t)}">${esc(t)}</option>`).join('')}</optgroup>`).join('')}</select>` : ''}
    <div id="items"></div>`;
  const draw = () => {
    const f = norm(listFilter);
    const list = cards.filter(c => (!f || norm(c.hanzi + c.pinyin + c.nghia + c.hanviet + c.tags).includes(f))
      && (!listLevel || (listLevel.startsWith('l:') ? (c.hsk || 'Khác') === listLevel.slice(2) : (c.hsk || 'Khác') + '|' + c.chude === listLevel.slice(2)))).sort((a, b) => a.order - b.order);
    const rows = list.slice(0, listShow).map(c => {
      const s = c.srs; const b = s.type === 0 ? ['Mới', 'new'] : s.type === 2 ? [fmtDays(s.due - today()), 'rev'] : ['Đang học', 'learn'];
      return `<button class="word" data-id="${c.id}"><div class="h hz">${esc(c.hanzi)}</div>
        <div class="m"><div class="p">${colorPy(c.pinyin)}</div><div class="d">${esc(c.nghia) || '<span class="dim">chưa có nghĩa</span>'}</div></div>
        <span class="tag ${b[1]}">${b[0]}</span></button>`;
    }).join('');
    $('#items').innerHTML = list.length
      ? `<div class="count">${fmtNum(list.length)} từ</div><div class="group">${rows}</div>${list.length > listShow ? `<button class="btn block ghost" id="more">Xem thêm</button>` : ''}`
      : `<div class="empty">${icon('cards')}${cards.length ? 'Không có từ nào khớp.' : 'Chưa có từ nào. Bấm biểu tượng nhập ở góc trên để thêm danh sách từ.'}</div>`;
    $('#items').querySelectorAll('[data-id]').forEach(el => el.onclick = () => go('edit', {id: el.dataset.id}));
    $('#more') && ($('#more').onclick = () => { listShow += 300; draw(); });
  };
  $('#q').oninput = e => { listFilter = e.target.value; listShow = 200; draw(); };
  $('#lv') && ($('#lv').value = listLevel);
  $('#lv') && ($('#lv').onchange = e => { listLevel = e.target.value; listShow = 200; draw(); });
  draw();
}

/* ---------- Sửa từ ---------- */
function renderEdit(opts = {}) {
  const c = cards.find(x => x.id === opts.id) || {hanzi: opts.hanzi || '', pinyin: '', hanviet: '', nghia: '', tuloai: '', phantich: '', meonho: '', vidu: [], emoji: '', image: '', tags: ''};
  const isNew = !c.id;
  setTitle(isNew ? 'Thêm từ' : 'Sửa từ'); returnHook = null;
  let image = c.image;
  const field = (k, label, ph = '') => `<label class="lb">${label}</label><input data-k="${k}" value="${esc(c[k])}" placeholder="${esc(ph)}">`;
  view().innerHTML = `<div class="panel">
    ${field('hanzi', 'Chữ Hán', '电脑')}${field('pinyin', 'Pinyin', 'diànnǎo')}${field('hanviet', 'Âm Hán Việt', 'điện não')}
    ${field('nghia', 'Nghĩa tiếng Việt', 'máy tính')}${field('tuloai', 'Từ loại', 'danh từ')}
    ${field('phantich', 'Phân tích từ', '电 (diàn – điện) + 脑 (nǎo – não)')}${field('meonho', 'Mẹo nhớ', 'Bộ não chạy bằng điện')}
    <label class="lb">Câu ví dụ, mỗi dòng: câu | pinyin | nghĩa</label>
    <textarea data-k="vidu" placeholder="我的电脑坏了。| Wǒ de diànnǎo huài le. | Máy tính của tôi hỏng rồi.">${esc(c.vidu.map(e => [e.zh, e.py, e.vi].filter(Boolean).join(' | ')).join('\n'))}</textarea>
    ${field('tags', 'Chủ đề', 'công sở')}
    <div class="btns" style="margin-top:14px"><button class="btn sm" id="fill">${icon('dict')}Điền chỗ trống từ từ điển</button><button class="btn sm ghost" id="look">${icon('search')}Tra từ này</button></div>
  </div>
  <div class="label">Hình minh họa</div>
  <div class="panel">
    <div class="imgbox" id="imgbox" tabindex="0"></div>
    <p class="muted small">Tìm một meme hoặc ảnh hợp với từ, lưu hoặc sao chép ảnh, rồi quay lại bấm “Chọn ảnh” hoặc “Dán ảnh”.</p>
    <div class="btns"><button class="btn sm" id="baidu">${icon('external')}Meme Baidu</button><button class="btn sm" id="google">${icon('external')}Google Ảnh</button></div>
    <div class="btns" style="margin-top:8px"><button class="btn sm" id="pick">${icon('image')}Chọn ảnh</button><button class="btn sm" id="paste">${icon('clipboard')}Dán ảnh</button><button class="btn sm ghost" id="rmimg">${icon('trash')}Xóa ảnh</button></div>
    ${field('emoji', 'Emoji (dùng khi chưa có ảnh)', (c.hanzi && autoEmoji(c)) || '💻')}
  </div>
  <button class="btn primary block" id="save">${icon('check')}Lưu</button>
  ${isNew ? '' : `<div class="group" style="margin-top:12px">
    <button class="rowi" id="reset">${icon('reset')}<div class="grow"><div class="t">Học lại từ đầu</div></div></button>
    <button class="rowi" id="del" style="color:var(--red)">${icon('trash')}<div class="grow"><div class="t">Xóa từ</div></div></button></div>`}`;
  const drawImg = () => $('#imgbox').innerHTML = image ? `<img src="${esc(image)}" alt="">` : 'Chưa có ảnh. Có thể dán ảnh (Ctrl+V) vào đây.';
  drawImg();
  const inp = k => $(`[data-k="${k}"]`), val = k => inp(k).value.trim();
  const setImg = async blob => { try { image = await shrinkImage(blob); drawImg(); toast('Đã thêm ảnh, nhớ bấm Lưu'); } catch (e) { toast(e.message); } };
  $('#fill').onclick = async () => {
    const h = val('hanzi'); if (!h) return toast('Nhập chữ Hán trước');
    try { await loadDict(); } catch { return toast('Không tải được từ điển'); }
    const tmp = {hanzi: h}; for (const k of ['pinyin', 'hanviet', 'nghia', 'phantich']) tmp[k] = val(k);
    if (!fillFromDict(tmp)) return toast(dictInfo(h) ? 'Các ô đã có nội dung, không cần điền' : 'Từ điển không có từ này');
    for (const k of ['pinyin', 'hanviet', 'nghia', 'phantich']) inp(k).value = tmp[k] || '';
    emoPh(); toast('Đã điền từ từ điển. Kiểm tra lại rồi bấm Lưu.');
  };
  const emoPh = () => { inp('emoji').placeholder = autoEmoji({hanzi: val('hanzi'), nghia: val('nghia'), tuloai: val('tuloai')}) || '💻'; };
  for (const k of ['hanzi', 'nghia', 'tuloai']) inp(k).addEventListener('change', emoPh);
  $('#look').onclick = () => { const h = val('hanzi'); if (h) { const b = backFn, id = c.id; go('word', {w: h, back: () => go('edit', {id, hanzi: h, back: b})}); } };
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
    if (cards.some(x => x.hanzi === h && x.id !== c.id)) return toast('Từ này đã có trong bộ thẻ');
    Object.assign(c, {hanzi: h, pinyin: val('pinyin'), hanviet: val('hanviet'), nghia: val('nghia'), tuloai: val('tuloai'), phantich: val('phantich'),
      meonho: val('meonho'), vidu: parseExamples(val('vidu')), emoji: val('emoji'), tags: val('tags'), image});
    if (isNew) { c.id = uid(); c.order = cards.reduce((m, x) => Math.max(m, x.order || 0), 0) + 1; c.srs = newSrs(); c.added = Date.now(); cards.push(c); }
    await DB.put(c); toast('Đã lưu');
    goBack();
  };
  if (!isNew) {
    $('#reset').onclick = async () => { if (!confirm('Đưa từ này về trạng thái từ mới?')) return; c.srs = newSrs(); c.srs2 = {}; await DB.put(c); toast('Đã đặt lại'); };
    $('#del').onclick = async () => {
      if (!confirm(`Xóa “${c.hanzi}”?`)) return;
      cards = cards.filter(x => x !== c); await DB.del(c.id); toast('Đã xóa');
      if (cur && cur.id === c.id) cur = null;
      opts.fromStudy ? go('study') : go('list');
    };
  }
}

/* ---------- Nhập từ ---------- */
function renderImport() {
  setTitle('Nhập từ vựng'); returnHook = null;
  const lacking = cards.filter(missing);
  const noBasic = cards.filter(c => !c.pinyin || !c.nghia || !c.hanviet);
  view().innerHTML = `
  <div class="label">Từ file</div>
  <div class="panel">
    <p class="muted small" style="margin-top:0">Excel (.xlsx), Word (.docx), CSV, TXT (Anki: <i>Ghi chú dạng văn bản thuần</i>) hoặc JSON. Từ đã có sẽ được cập nhật, giữ nguyên tiến độ học.</p>
    <div class="btns"><button class="btn primary" id="file">${icon('file')}Chọn file từ vựng</button><button class="btn" id="tpl">${icon('import')}Tải file mẫu</button></div>
  </div>
  <div class="label">Hoặc dán danh sách</div>
  <div class="panel">
    <textarea id="paste" placeholder="Mỗi dòng một từ, ví dụ:&#10;电脑&#10;手机&#10;开会"></textarea>
    <label class="lb" style="display:flex;align-items:center;gap:10px;margin-top:12px"><input type="checkbox" class="sw" id="autoFill" checked><span>Tự điền pinyin, Hán Việt, nghĩa từ từ điển</span></label>
    <div class="btns" style="margin-top:12px"><button class="btn primary" id="doPaste">${icon('plus')}Thêm vào bộ thẻ</button><button class="btn" id="ai">${icon('sparkle')}Nhờ AI phân tích</button></div>
  </div>
  <div class="label">Bổ sung thông tin</div>
  <div class="group">
    <button class="rowi" id="fillAll" ${noBasic.length ? '' : 'disabled'}>${icon('dict')}<div class="grow"><div class="t">Điền từ từ điển</div><div class="s">${noBasic.length ? `${noBasic.length} từ còn thiếu pinyin, Hán Việt hoặc nghĩa` : 'Không có từ nào thiếu'}</div></div></button>
    <button class="rowi" id="aiMissing" ${lacking.length ? '' : 'disabled'}>${icon('sparkle')}<div class="grow"><div class="t">Sao chép yêu cầu cho AI</div><div class="s">${lacking.length} từ còn thiếu ví dụ, mẹo nhớ</div></div></button>
  </div>
  <p class="muted small" style="margin:0 4px 12px">Từ điển điền nhanh pinyin, âm Hán Việt và nghĩa. Để có câu ví dụ và mẹo nhớ, sao chép yêu cầu, dán vào Claude, rồi dán bảng CSV nhận được vào ô phía trên.</p>
  <div class="label">Định dạng cột</div>
  <div class="panel">
    <pre>hanzi,pinyin,hanviet,nghia,tuloai,phantich,meonho,vidu,emoji,anh,tags</pre>
    <p class="muted small" style="margin-bottom:0">Tên cột tiếng Việt cũng được (Chữ Hán, Nghĩa, Ví dụ...). Cột <code>vidu</code>: <code>câu | pinyin | nghĩa</code>, nhiều câu cách nhau bằng <code>||</code>. Có thể thêm cột <code>hsk_cap</code>, <code>chu_de_lon</code> để lọc theo cấp độ, chủ đề.</p>
    ${cards.length ? '' : `<button class="btn" id="sample" style="margin-top:12px">Dùng bộ từ mẫu (20 từ)</button>`}
  </div>`;
  const done = async (recs, auto) => {
    const res = await importRecords(recs);
    let filled = 0;
    if (auto) {
      try {
        await loadDict(); const set = new Set(recs.map(r => (r.hanzi || '').trim())); const ch = [];
        for (const c of cards) if (set.has(c.hanzi) && fillFromDict(c)) { ch.push(c); filled++; }
        if (ch.length) await DB.putMany(ch);
      } catch {}
    }
    toast(`Thêm ${res.added} từ mới, cập nhật ${res.updated} từ${filled ? `, điền ${filled} từ từ từ điển` : ''}`, 4000); if (route === 'import') renderImport();
  };
  $('#file').onclick = async () => {
    const f = await pickFile(''); if (!f) return;
    try {
      const recs = textToRecords(await readVocabFile(f));
      if (!recs.some(r => r.hanzi)) throw new Error('không tìm thấy chữ Hán nào trong file');
      await done(recs, false);
    } catch (e) { console.error(e); toast('Không đọc được file: ' + e.message, 7000); }
  };
  $('#doPaste').onclick = async () => {
    const t = $('#paste').value; if (!t.trim()) return toast('Chưa có nội dung');
    try { await done(textToRecords(t), $('#autoFill').checked); } catch (e) { toast('Lỗi: ' + e.message, 4000); }
  };
  const copy = async text => { try { await navigator.clipboard.writeText(text); toast('Đã sao chép. Dán vào Claude để nhận bảng CSV.', 3500); } catch { $('#paste').value = text; toast('Không sao chép được. Yêu cầu đã được đặt vào ô dán, hãy tự sao chép.', 4000); } };
  $('#ai').onclick = () => {
    const words = $('#paste').value.split(/\r?\n/).map(l => l.split(/[,\t;]/)[0].trim()).filter(Boolean);
    if (!words.length) return toast('Dán danh sách từ vào ô trước');
    copy(aiPrompt(words));
  };
  $('#aiMissing').onclick = () => copy(aiPrompt(lacking.map(c => c.hanzi)));
  $('#fillAll').onclick = async () => {
    toast('Đang tải từ điển…', 8000);
    try { await loadDict(); } catch { return toast('Không tải được từ điển'); }
    const ch = noBasic.filter(fillFromDict); await DB.putMany(ch);
    toast(`Đã điền thông tin cho ${ch.length} từ`); if (route === 'import') renderImport();
  };
  $('#tpl').onclick = () => download('mau-tu-vung.csv', '﻿hanzi,pinyin,hanviet,nghia,tuloai,phantich,meonho,vidu,emoji,anh,tags\n' +
    '"电脑","diànnǎo","điện não","máy tính","danh từ","电 (diàn – điện) + 脑 (nǎo – não: bộ não)","Bộ não chạy bằng điện","我的电脑坏了。 | Wǒ de diànnǎo huài le. | Máy tính của tôi hỏng rồi. || 我用电脑工作。 | Wǒ yòng diànnǎo gōngzuò. | Tôi làm việc bằng máy tính.","💻","","công sở"\n', 'text/csv');
  $('#sample') && ($('#sample').onclick = loadSample);
}

/* ---------- Cài đặt ---------- */
function applyFont() {
  const f = S.hzFont || 'kai';
  document.documentElement.dataset.hzfont = f;
  if (f === 'kai' && !$('#kaiCss')) document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" id="kaiCss" href="fonts/kai.css">');
}
function applyTheme() {
  applyFont();
  const t = S.theme === 'auto' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : (S.theme || 'dark');
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name=theme-color]').content = t === 'light' ? '#f5f5f7' : '#000000';
}
matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', () => S.theme === 'auto' && applyTheme());
function fillVoiceSelect() {
  const sel = $('#voiceSel'); if (!sel) return;
  const best = voices[0];
  sel.innerHTML = `<option value="">Tự chọn giọng tốt nhất${best ? ` (${esc(best.name)})` : ''}</option>` +
    voices.map(v => `<option value="${esc(v.voiceURI)}"${v.voiceURI === S.voice ? ' selected' : ''}>${esc(v.name)} · ${esc(v.lang)}</option>`).join('');
  if (!voices.length) sel.innerHTML = '<option value="">Máy này chưa có giọng tiếng Trung</option>';
}
function voiceTip() {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1))
    return 'Trên iPhone/iPad: vào Cài đặt → Trợ năng → Nội dung được đọc → Giọng nói → Tiếng Trung (Trung Quốc đại lục), tải giọng <b>Nâng cao</b> (Tingting, Lilian) để nghe tự nhiên hơn.';
  if (/Android/.test(ua)) return 'Trên Android: vào Cài đặt → Hệ thống → Ngôn ngữ → Chuyển văn bản thành giọng nói, chọn Google và tải dữ liệu giọng <b>Tiếng Trung (Trung Quốc)</b>.';
  if (/Edg\//.test(ua)) return 'Bạn đang dùng Edge: các giọng <b>Microsoft Xiaoxiao / Yunxi Online (Natural)</b> rất giống người thật và đã được ưu tiên.';
  if (/Windows/.test(ua)) return 'Trên Windows: mở app bằng <b>Microsoft Edge</b> để có giọng Xiaoxiao, Yunxi (Natural), gần như người thật.';
  if (/Mac/.test(ua)) return 'Trên Mac: Cài đặt hệ thống → Trợ năng → Nội dung được đọc → Giọng hệ thống → Quản lý giọng, tải giọng Tiếng Trung (Trung Quốc đại lục) bản Nâng cao.';
  return 'Dùng Chrome hoặc Edge để có giọng máy tiếng Trung chất lượng tốt.';
}
function renderSettings() {
  setTitle('Cài đặt'); returnHook = null;
  const sw = (k, title, sub = '') => `<label class="field"><span>${title}${sub ? `<small>${sub}</small>` : ''}</span><input type="checkbox" class="sw" data-k="${k}" ${S[k] ? 'checked' : ''}></label>`;
  const num = (k, title, min, max) => `<label class="field"><span>${title}</span><input type="number" inputmode="numeric" data-k="${k}" min="${min}" max="${max}" value="${S[k]}"></label>`;
  const seg = (k, title, list) => `<div class="field"><span>${title}</span><div class="seg" data-seg="${k}">${list.map(([v, l]) => `<button data-v="${v}" class="${String(S[k]) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div></div>`;
  view().innerHTML = `
  <div class="label">Phát âm</div>
  <div class="group">
    ${sw('humanVoice', 'Ưu tiên giọng người thật', `${fmtNum(AUDIO_SET.size)} từ do người bản xứ thu âm (giọng phổ thông chuẩn). Từ khác dùng giọng máy.`)}
    <div class="field col"><span>Giọng máy</span><select id="voiceSel"></select></div>
    ${seg('rate', 'Tốc độ giọng máy', [[0.7, 'Chậm'], [0.85, 'Vừa'], [1, 'Thường']])}
    ${sw('autoSpeak', 'Tự đọc khi lật thẻ')}
    <button class="rowi" id="test">${icon('sound')}<div class="grow"><div class="t">Nghe thử</div><div class="s">学习 · 你好，很高兴认识你。</div></div></button>
  </div>
  <p class="muted small" style="margin:0 4px 4px">${voiceTip()}</p>

  <div class="label">Học tập</div>
  <div class="group">
    ${num('newPerDay', 'Từ mới mỗi ngày', 0, 500)}${num('maxReviews', 'Lượt ôn tối đa mỗi ngày', 0, 9999)}
    ${sw('imgFront', 'Hiện ảnh minh họa ở mặt trước')}
  </div>

  <div class="label">Chiều ôn</div>
  <div class="group">
    <div class="field"><span>Hán → Việt<small>Nhìn chữ Hán, nhớ nghĩa. Luôn bật.</small></span><input type="checkbox" class="sw" checked disabled></div>
    ${sw('dirVH', 'Việt → Hán', 'Nhìn nghĩa và âm Hán Việt, nhớ chữ Hán và pinyin.')}
    ${sw('dirAu', 'Nghe → nghĩa', 'Chỉ nghe phát âm, nhớ nghĩa. Luyện kỹ năng nghe.')}
  </div>
  <p class="muted small" style="margin:0 4px 4px">Mỗi chiều có lịch ôn riêng. Chiều mới chỉ mở cho từ đã thuộc lần đầu, nên số thẻ không tăng gấp ba ngay.</p>

  <div class="label">Chuỗi ngày học</div>
  <div class="group">
    <label class="field"><span>Chế độ nghỉ phép<small>${S.vacation != null ? `Đang nghỉ từ ${fmtDate(S.vacation)}. Khi tắt, lịch ôn được lùi lại đúng số ngày nghỉ.` : 'Đi xa vài ngày? Bật lên để giữ chuỗi ngày học và không bị dồn thẻ.'}</small></span><input type="checkbox" class="sw" id="vac" ${S.vacation != null ? 'checked' : ''}></label>
  </div>
  <p class="muted small" style="margin:0 4px 4px">Mỗi tháng có ${FREEZE_PER_MONTH} lượt đóng băng: lỡ quên học 1 ngày, chuỗi vẫn được giữ.</p>

  <div class="label">Nhắc học</div>
  <div class="group">
    <label class="field"><span>Giờ học mỗi ngày</span><input type="time" id="rt" value="${S.remindTime}"></label>
    <button class="rowi" id="ics">${icon('calendar')}<div class="grow"><div class="t">Thêm lời nhắc vào Lịch</div><div class="s">Nhắc hằng ngày qua app Lịch của máy</div></div>${icon('chevron', 'chev')}</button>
  </div>
  <p class="muted small" style="margin:0 4px 4px">Biểu tượng app trên màn hình chính cũng hiện số thẻ cần ôn (Android, Windows, iOS 16.4+).</p>

  <div class="label">Giao diện</div>
  <div class="group">${seg('theme', 'Màu nền', [['dark', 'Tối'], ['light', 'Sáng'], ['auto', 'Theo máy']])}
    <div class="field col"><span>Font chữ Hán</span>
      <div class="fontpick">${[['kai', 'HHT Kai', 'Viết tay chuẩn', 'Nét như chữ viết tay, dễ học cách viết'], ['sans', 'HHT Sans', 'Hiện đại', 'Nét đều, gọn, giống sách in'], ['system', '', 'Của máy', 'Font có sẵn trên thiết bị']].map(([v, fam, name, sub]) =>
        `<button data-font="${v}" class="${(S.hzFont || 'kai') === v ? 'on' : ''}"><b style="font-family:${fam ? `'${fam}', ` : ''}var(--hz-sys)">汉字</b><span>${name}</span><small>${sub}</small></button>`).join('')}</div></div>
    ${sw('toneColor', 'Tô màu theo thanh điệu', '<span class="t1">thanh 1</span> · <span class="t2">thanh 2</span> · <span class="t3">thanh 3</span> · <span class="t4">thanh 4</span> · <span class="t5">thanh nhẹ</span>')}</div>

  <div class="label">Nâng cao (giống Anki)</div>
  <div class="group">
    <label class="field"><span>Bước học từ mới (phút)</span><input data-k="steps" value="${esc(S.steps)}" style="width:96px;text-align:right"></label>
    <label class="field"><span>Bước học lại khi quên (phút)</span><input data-k="relearnSteps" value="${esc(S.relearnSteps)}" style="width:96px;text-align:right"></label>
    ${num('gradIvl', 'Khoảng cách khi thuộc (ngày)', 1, 365)}${num('easyIvl', 'Khoảng cách khi bấm Dễ (ngày)', 1, 365)}
  </div>
  <p class="muted small" style="margin:0 4px 4px">Mỗi lần bấm “Nhớ”, khoảng cách ôn nhân lên khoảng 2,5 lần (1, 3, 7, 18 ngày...). Bấm “Quên” thì từ quay lại học ngay. Bấm nhầm thì dùng nút hoàn tác ↶.</p>

  <div class="label">Sao lưu</div>
  <div class="group">
    <div class="field"><span>${icon('shield')}</span><span id="persist" class="small muted" style="flex:20">Đang kiểm tra…</span></div>
    <button class="rowi" id="exp">${icon('export')}<div class="grow"><div class="t">Sao lưu ngay</div><div class="s">${S.lastBackup ? `Lần gần nhất: ${new Date(S.lastBackup).toLocaleDateString('vi-VN')}` : 'Chưa sao lưu lần nào'} · gồm từ, tiến độ, chuỗi ngày</div></div></button>
    <button class="rowi" id="imp">${icon('import')}<div class="grow"><div class="t">Khôi phục từ bản sao lưu</div></div></button>
    <button class="rowi" id="wipe" style="color:var(--red)">${icon('trash')}<div class="grow"><div class="t">Xóa toàn bộ dữ liệu</div></div></button>
  </div>

  <div class="label">Nguồn dữ liệu và giấy phép</div>
  <div class="panel credits">
    <p><b>Từ điển Trung – Việt:</b> CVDICT của Phong Phan, dịch từ CC-CEDICT, giấy phép CC BY-SA 4.0. Bản dịch có hỗ trợ của máy nên có thể còn chỗ chưa chính xác.</p>
    <p><b>Âm Hán Việt:</b> Hán Việt tự điển của Thiều Chửu, bản số hóa của dự án catusf/tudien (CC0).</p>
    <p><b>Giọng đọc người thật:</b> dự án audio-cmn (Hugo Lopez), giọng Yue Tan, giấy phép CC BY-SA.</p>
    <p><b>Cấu tạo chữ, bộ thủ:</b> dữ liệu Make Me a Hanzi (Shaunak Kishore, từ Unihan và CJKlib), giấy phép LGPL v3. Tên 214 bộ thủ theo cách gọi Hán Việt thông dụng.</p>
    <p><b>Font chữ Hán:</b> LXGW WenKai GB Screen (LXGW) và Noto Sans SC (Google, Adobe), giấy phép SIL Open Font License 1.1.</p>
    <p><b>Thứ tự nét viết:</b> thư viện Hanzi Writer (David Chanin, MIT) với dữ liệu nét của Make Me a Hanzi (Arphic Public License).</p>
    <p><b>Hình minh họa tự gợi ý:</b> emoji chọn theo chú thích tiếng Trung, tiếng Việt của Unicode CLDR (Unicode License v3). Ảnh hiển thị theo font emoji của máy.</p>
    <p><b>Lộ trình HSK 2025:</b> danh sách từ theo đề cương HSK 3.0, chia chủ đề dựa trên Từ lâm đồng nghĩa (同义词词林扩展版).</p>
  </div>
  <p class="center small dim">Học Hán Tự · bản 4 · chạy offline</p>`;
  fillVoiceSelect();
  view().querySelectorAll('[data-font]').forEach(b => b.onclick = async () => {
    S.hzFont = b.dataset.font; applyFont(); await DB.set('settings', S);
    view().querySelectorAll('[data-font]').forEach(x => x.classList.toggle('on', x === b));
  });
  if (!$('#kaiCss')) document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" id="kaiCss" href="fonts/kai.css">');   // để xem trước
  $('#vac').onchange = async e => { await setVacation(e.target.checked); toast(e.target.checked ? 'Đã bật nghỉ phép' : 'Đã tắt nghỉ phép, lịch ôn đã được lùi lại'); if (route === 'settings') renderSettings(); };
  (async () => {
    const el = $('#persist'); let p = false;
    try { p = navigator.storage && await navigator.storage.persisted(); } catch {}
    if (el) el.innerHTML = p ? 'Trình duyệt đã cam kết giữ dữ liệu lâu dài. Vẫn nên sao lưu định kỳ để chuyển máy.'
      : `Dữ liệu chỉ nằm trên máy này và trình duyệt có thể xóa nếu lâu không mở app.${isIOS() && !isStandalone() ? ' Hãy cài app vào màn hình chính và' : ' Hãy'} sao lưu mỗi tuần.`;
  })();
  const save = async () => { await DB.set('settings', S); };
  view().querySelectorAll('[data-k]').forEach(el => el.onchange = async () => {
    const k = el.dataset.k; S[k] = el.type === 'checkbox' ? el.checked : el.type === 'number' ? Math.max(0, +el.value || 0) : el.value;
    await save(); toast('Đã lưu');
  });
  view().querySelectorAll('[data-seg]').forEach(box => box.querySelectorAll('button').forEach(b => b.onclick = async () => {
    const k = box.dataset.seg; S[k] = k === 'rate' ? +b.dataset.v : b.dataset.v;
    box.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    if (k === 'theme') applyTheme();
    await save();
  }));
  $('#voiceSel').onchange = async e => { S.voice = e.target.value; loadVoices(); await save(); tts('你好，很高兴认识你。'); };
  $('#test').onclick = () => {
    playWord('学习');
    const wait = hasHuman('学习') ? 1300 : 900;
    setTimeout(() => tts('你好，很高兴认识你。'), wait);
  };
  $('#rt').onchange = async e => { S.remindTime = e.target.value; await save(); };
  $('#ics').onclick = () => {
    const [h, m] = (S.remindTime || '20:00').split(':'); const d = new Date(); d.setHours(+h, +m, 0, 0);
    const p = n => String(n).padStart(2, '0');
    const dt = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}T${p(h)}${p(m)}00`;
    download('nhac-hoc-tieng-trung.ics', ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//HocHanTu//VI', 'BEGIN:VEVENT', `UID:${uid()}@hochantu`,
      `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`, `DTSTART:${dt}`, 'DURATION:PT15M', 'RRULE:FREQ=DAILY',
      'SUMMARY:Ôn từ vựng tiếng Trung', `DESCRIPTION:Mở app Học Hán Tự để ôn bài. ${location.href.split('#')[0]}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Đến giờ ôn từ vựng tiếng Trung', 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n'), 'text/calendar');
  };
  $('#exp').onclick = async () => { await exportBackup(); if (route === 'settings') renderSettings(); };
  $('#imp').onclick = importBackup;
  $('#wipe').onclick = async () => {
    if (!confirm('Xóa TẤT CẢ từ vựng và tiến độ học? Không thể hoàn tác.')) return;
    await DB.clear(); cards = []; HIST.length = 0; LOG = {}; await DB.set('log', LOG); day = {day: today(), newDone: 0, revDone: 0}; await DB.set('day', day); toast('Đã xóa'); go('home');
  };
}

/* ---------- Khởi động ---------- */
paintIcons();
document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => go(b.dataset.go, {back: null}));
$('#btnBack').onclick = goBack;
addEventListener('scroll', () => $('.top').classList.toggle('scrolled', scrollY > 4), {passive: true});
(async () => {
  await DB.open();
  S = {...DEFAULTS, ...(await DB.get('settings') || {})};
  applyTheme();
  if ('speechSynthesis' in window) { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; }
  PROG = (await DB.get('prog')) || {};
  HISTW = (await DB.get('hist')) || [];
  if (!S.firstUse) { S.firstUse = Date.now(); await DB.set('settings', S); }
  cards = (await DB.all()) || [];
  cards.forEach(c => { c.vidu = c.vidu || []; c.srs = c.srs || newSrs(); });
  await loadDay();
  LOG = await DB.get('log');
  if (!LOG) {   // lần đầu: dựng lịch sử từ lần học cuối của từng thẻ
    LOG = {}; for (const c of cards) if (c.last) { const d = today(c.last); LOG[d] = (LOG[d] || 0) + 1; }
    await DB.set('log', LOG);
  }
  go('home');
  loadAudioIndex(); loadChars(); loadEmoji();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  document.addEventListener('visibilitychange', async () => { if (!document.hidden) { await loadDay(); if (route === 'home') renderHome(); updateBadge(); } });
})();
