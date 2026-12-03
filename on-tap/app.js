/* Ôn Lướt – ôn từ vựng tiếng Trung kiểu danh sách lướt. Không cần máy chủ, dữ liệu học lưu trên máy. */
'use strict';
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const isHan = c => /[㐀-鿿豈-﫿]/.test(c);
const hanSpans = s => [...s].map(c => isHan(c) ? `<span data-c="${c}">${c}</span>` : esc(c)).join('');

/* ---------- Lưu trữ trên máy ---------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem('ol-' + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('ol-' + k, JSON.stringify(v)); } catch { alert('Bộ nhớ trình duyệt đã đầy, không lưu được.'); } }
};
const miss = store.get('miss', {});           // số lần phải bấm "Hiển thị" cho mỗi từ
const scrolls = store.get('scroll', {});
let fs = store.get('fs', 30);
document.documentElement.style.setProperty('--fs', fs + 'px');

/* ---------- Nhóm từ vựng ---------- */
const GROUPS = [
  ...[1, 2, 3, 4, 5, 6].map(n => ({id: 'gt' + n, kind: 'gt', name: 'Giáo trình Hán ngữ · Quyển ' + n, short: 'Quyển ' + n, big: n, gram: [0, 1, 2, 3, 3, 4, 4][n]})),
  ...[1, 2, 3, 4, 5, 6].map(n => ({id: 'hsk' + n, kind: 'hsk', name: 'HSK ' + n + ' (bản 2025)', short: 'HSK ' + n, big: n, gram: n <= 4 ? n : 0,
    count: [0, 300, 197, 491, 990, 1579, 1777][n]}))
];
const group = id => GROUPS.find(g => g.id === id);
const cache = {};
async function lessons(g) {
  if (g.kind === 'gt') return store.get(g.id, []);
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
const player = new Audio();
async function say(text) {
  if (!AUDIO) AUDIO = await fetch('../data/audio.txt').then(r => r.text()).then(t => new Set(t.split('\n').map(s => s.trim()))).catch(() => new Set());
  if (AUDIO.has(text)) { player.src = '../audio/' + encodeURIComponent(text) + '.mp3'; player.play().catch(() => tts(text)); }
  else tts(text);
}
function tts(text) {
  if (!('speechSynthesis' in window)) return;
  const u = new SpeechSynthesisUtterance(text); u.lang = 'zh-CN'; u.rate = .85;
  const v = speechSynthesis.getVoices().find(v => /zh[-_]CN/i.test(v.lang)); if (v) u.voice = v;
  speechSynthesis.cancel(); speechSynthesis.speak(u);
}

/* ---------- Điều hướng ---------- */
const view = $('#view'), tabs = $('#tabs');
let navId = 0;
function setTop(title, back) { $('#title').textContent = title; document.title = title === 'Ôn Lướt' ? 'Ôn Lướt – Từ vựng tiếng Trung' : title + ' – Ôn Lướt'; $('#back').hidden = !back; }
$('#back').onclick = () => { const p = location.hash.replace(/^#\/?/, '').split('/'); location.hash = p[0] === 'g' && p.length > 2 && p[2] !== 'tu-vung' ? (p[2] === 'ex' ? `#/g/${p[1]}/bai-tap` : p[2] === 'kh' ? `#/g/${p[1]}/bai-doc` : `#/g/${p[1]}`) : p[0] === 'doc' && store.get('docs', []).find(d => d.id === p[1]) ? '#/g/' + store.get('docs', []).find(d => d.id === p[1]).g + '/bai-doc' : '#/'; };
$('#size').onclick = () => { fs = {26: 30, 30: 36, 36: 42, 42: 26}[fs] || 30; store.set('fs', fs); document.documentElement.style.setProperty('--fs', fs + 'px'); };
window.addEventListener('hashchange', route);
let saveScroll = null;
window.addEventListener('scroll', () => { if (saveScroll) { clearTimeout(saveScroll.t); saveScroll.t = setTimeout(() => { scrolls[saveScroll.k] = Math.round(scrollY); store.set('scroll', scrolls); }, 300); } }, {passive: true});

async function route() {
  const id = ++navId; closeSheet(); saveScroll = null;
  const p = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  tabs.hidden = true; view.innerHTML = '';
  try {
    if (p[0] === 'g' && group(p[1])) {
      const g = group(p[1]); const t = p[2] || 'tu-vung';
      if (t === 'ex') return await exercise(g, +p[3], id);
      if (t === 'nhap') return importView(g);
      if (t === 'kh') return await khoaView(g, +p[3], id);
      setTop(g.short, true); showTabs(g, t);
      if (t === 'tu-vung') return await vocab(g, id);
      if (t === 'ngu-phap') return grammar(g);
      if (t === 'bai-tap') return await exList(g, id);
      if (t === 'bai-doc') return docList(g);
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

/* ---------- Trang chủ ---------- */
function home() {
  setTop('Ôn Lướt', false);
  const gtCount = g => store.get(g.id, []).reduce((s, l) => s + l.w.length, 0);
  const card = g => { const n = g.kind === 'gt' ? gtCount(g) : g.count;
    return `<a class="card" href="#/g/${g.id}"><span class="big zh">${g.kind === 'gt' ? 'Q' + g.big : g.big}</span>
      <span class="txt"><b>${esc(g.short)}</b><small>${g.kind === 'gt' && !n ? 'Chưa có từ — bấm để thêm' : n + ' từ'}</small></span><span class="go">›</span></a>`; };
  view.innerHTML = `
    <div class="sec">Giáo trình Hán ngữ (6 quyển)</div>${GROUPS.filter(g => g.kind === 'gt').map(card).join('')}
    <div class="bar"><label class="pill">Nhập file giáo trình (.json)<input type="file" id="pack" accept=".json,application/json" hidden></label></div>
    <div class="sec">HSK 2025</div>${GROUPS.filter(g => g.kind === 'hsk').map(card).join('')}
    <p class="note">Cách học: lướt danh sách, từ nào quên thì bấm <b>Hiển thị</b>. Giữ ngón tay trên một dòng 3 giây để xem câu ví dụ. Chạm vào từng chữ Hán để xem cách viết, bộ thủ và chuyện nhớ chữ.</p>`;
  $('#pack').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const j = JSON.parse(await f.text()); if (j.type !== 'onluot-gthn' || !j.books) throw 0;
      let n = 0; for (const [k, ls] of Object.entries(j.books)) if (group(k)) { store.set(k, ls); n += ls.reduce((s, l) => s + l.w.length, 0); }
      alert(`Đã nhập ${n} từ của Giáo trình Hán ngữ.`); home();
    } catch { alert('File không đúng định dạng của Ôn Lướt.'); }
  };
}

/* ---------- Từ vựng: danh sách lướt ---------- */
let showAll = false, onlyMiss = false;
const seen = new Set();
async function vocab(g, id) {
  const ls = await lessons(g); if (id !== navId) return;
  if (!ls.length) return emptyGt(g);
  const rows = (l, li) => l.w.map((w, wi) => (!onlyMiss || miss[w.h]) ? `
    <div class="row${showAll ? ' open' : ''}" data-l="${li}" data-i="${wi}">
      ${miss[w.h] ? '<i class="miss" title="Đã từng quên"></i>' : ''}
      <div class="main"><div class="w zh">${hanSpans(w.h)}</div><button class="show">Hiển thị</button></div>
      ${showAll ? ansHtml(w) : ''}<i class="hold"></i></div>` : '').join('');
  const total = ls.reduce((s, l) => s + l.w.length, 0), nMiss = ls.reduce((s, l) => s + l.w.filter(w => miss[w.h]).length, 0);
  view.innerHTML = `
    <div class="bar"><button class="pill${showAll ? ' on' : ''}" id="all">Hiện hết đáp án</button>
      <button class="pill${onlyMiss ? ' on' : ''}" id="om">Từ hay quên (${nMiss})</button>
      ${g.kind === 'gt' ? `<a class="pill" href="#/g/${g.id}/nhap">Thêm / sửa từ</a>` : ''}</div>
    <div class="tip">${total} từ · Bấm <b>Hiển thị</b> khi quên · Giữ 3 giây để xem ví dụ · Chạm chữ Hán để xem cấu tạo</div>
    ${ls.map((l, li) => { const r = rows(l, li); return r ? `<div class="lesson">${esc(l.t)}</div>${r}<a class="endl" href="#/g/${g.id}/ex/${li}">Làm bài tập ${esc(l.t.split(' · ')[0])} (dịch Việt → Trung) ›</a>` : ''; }).join('')
      || '<p class="note">Chưa có từ nào bạn từng phải bấm Hiển thị.</p>'}`;
  $('#all').onclick = () => { showAll = !showAll; route(); };
  $('#om').onclick = () => { onlyMiss = !onlyMiss; scrolls[g.id] = 0; route(); };
  bindRows(view, (li, wi) => ls[li].w[wi]);
  const k = g.id + (onlyMiss ? '-m' : '');
  requestAnimationFrame(() => { scrollTo(0, scrolls[k] || 0); saveScroll = {k}; });
}
function emptyGt(g) {
  view.innerHTML = `<div class="note"><p><b>${esc(g.name)}</b> chưa có danh sách từ.</p>
    <p>Bạn dán danh sách "Từ mới" của từng bài trong sách vào đây (chỉ cần chữ Hán, app tự điền pinyin, nghĩa và câu ví dụ cho các từ có trong HSK).</p>
    <p><a class="pill" href="#/g/${g.id}/nhap">Thêm từ vựng</a></p></div>`;
}
const ansHtml = w => `<div class="ans"><span class="py" data-say="${esc(w.h)}">${esc(w.p || '')}</span>${w.v ? `<span class="hv">${esc(w.v)}</span>` : ''}
  <div class="m">${esc(w.m || '')}</div></div>`;
const exHtml = w => w.e ? `<div class="ex"><div class="z zh">${hanSpans(w.e[0])}</div><div class="p">${esc(w.e[1])}</div><div class="v">${esc(w.e[2])}</div></div>`
  : `<div class="ex"><div class="v">Chưa có câu ví dụ cho từ này.</div></div>`;

function bindRows(root, getW) {
  let press = null, fired = false;
  const cancel = () => { if (press) { clearTimeout(press.t); press.bar.classList.remove('go'); press = null; } };
  root.addEventListener('pointerdown', e => {
    const row = e.target.closest('.row'); if (!row || e.target.closest('.show') || e.button > 0) return;
    cancel(); fired = false;
    const bar = $('.hold', row); bar.classList.remove('go'); void bar.offsetWidth; bar.classList.add('go');
    press = {row, bar, x: e.clientX, y: e.clientY, t: setTimeout(() => {
      fired = true; bar.classList.remove('go'); press = null;
      const w = getW(+row.dataset.l, +row.dataset.i), old = $('.ex', row);
      if (old) old.remove(); else $('.hold', row).insertAdjacentHTML('beforebegin', exHtml(w));
      if (navigator.vibrate) navigator.vibrate(15);
    }, 3000)};
  });
  root.addEventListener('pointermove', e => { if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) cancel(); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(t => root.addEventListener(t, cancel));
  root.addEventListener('contextmenu', e => { if (e.target.closest('.row')) e.preventDefault(); });
  root.addEventListener('click', e => {
    if (fired) { fired = false; e.preventDefault(); return; }
    const row = e.target.closest('.row'); if (!row) return;
    const w = getW(+row.dataset.l, +row.dataset.i);
    const sp = e.target.closest('[data-say]'); if (sp) return say(sp.dataset.say);
    const c = e.target.closest('span[data-c]'); if (c) return openChar(c.dataset.c, e.target.closest('.ex') ? null : w);
    if (e.target.closest('.show')) {
      const a = $('.ans', row);
      if (a) { a.remove(); row.classList.remove('open'); return; }
      $('.main', row).insertAdjacentHTML('afterend', ansHtml(w)); row.classList.add('open');
      if (!seen.has(w.h)) { seen.add(w.h); miss[w.h] = (miss[w.h] || 0) + 1; store.set('miss', miss);
        if (!$('.miss', row)) row.insertAdjacentHTML('afterbegin', '<i class="miss"></i>'); }
    }
  });
}

/* ---------- Bảng chữ: nét viết, cấu tạo, bộ thủ, chuyện nhớ ---------- */
const sheet = $('#sheet');
function closeSheet() { sheet.hidden = true; $('.sheet-box', sheet).innerHTML = ''; }
$('.sheet-bg', sheet).onclick = closeSheet;
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });
async function openChar(ch, w) {
  await charData();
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
    <div class="stroke"><div class="box" id="hw"></div><div class="btns"><button class="btn" id="hw-play">▶ Xem nét viết</button><button class="btn" id="hw-quiz">✎ Tự viết thử</button></div></div>
    ${parts.length ? `<div class="h3">Cấu tạo</div><div class="parts">${parts.map(c => `<div class="part"><span class="zh">${c}</span>${esc(partName(c))}</div>`).join('')}</div>` : ''}
    ${typ ? `<div class="h3">Loại chữ</div><div>${typ}</div>` : ''}
    ${story ? `<div class="h3">Chuyện nhớ chữ</div><div class="story">${esc(story)}</div>` : ''}
    ${w && w.n ? `<div class="h3">Mẹo nhớ cả từ ${esc(w.h)}</div><div class="story">${esc(w.n)}</div>` : ''}`;
  $('.close', box).onclick = closeSheet;
  box.querySelectorAll('.chs button').forEach(b => b.onclick = () => openChar(b.dataset.c, w));
  box.scrollTop = 0;
  if (!window.HanziWriter) return;
  const hw = HanziWriter.create('hw', ch, {width: 150, height: 150, padding: 10, showOutline: true, strokeAnimationSpeed: 1, delayBetweenStrokes: 250,
    strokeColor: '#000', outlineColor: '#ddd', drawingColor: '#000', highlightColor: '#888',
    charDataLoader: (c, done, err) => fetch('../data/strokes/' + encodeURIComponent(c) + '.json').then(r => { if (!r.ok) throw 0; return r.json(); }).then(done)
      .catch(() => { $('#hw').innerHTML = '<p class="muted" style="padding:10px;font-size:13px">Chưa có dữ liệu nét cho chữ này.</p>'; err && err(); })});
  hw.animateCharacter();
  $('#hw-play').onclick = () => { hw.cancelQuiz && hw.cancelQuiz(); hw.showCharacter(); hw.animateCharacter(); };
  $('#hw-quiz').onclick = () => { hw.quiz({showHintAfterMisses: 2}); };
}

/* ---------- Ngữ pháp ---------- */
function grammar(g) {
  const list = (window.GRAMMAR || []).filter(x => x.lv === g.gram);
  if (!g.gram || !list.length) { view.innerHTML = '<p class="note">Phần ngữ pháp cho nhóm này chưa có. Hiện có ngữ pháp HSK 1–4.</p>'; return; }
  view.innerHTML = (g.kind === 'gt' ? `<p class="tip">Ngữ pháp tương đương trình độ HSK ${g.gram} (${list.length} điểm).</p>` : `<p class="tip">${list.length} điểm ngữ pháp HSK ${g.gram}.</p>`) +
    list.map((x, i) => `<div class="g"><button data-i="${i}"><b>${esc(x.t)}</b><small class="zh">${esc(x.f)}</small></button></div>`).join('');
  view.onclick = e => {
    const b = e.target.closest('.g > button'); if (b) { const box = b.parentNode, open = $('.body', box);
      if (open) return open.remove();
      const x = list[+b.dataset.i];
      b.insertAdjacentHTML('afterend', `<div class="body"><div class="f zh">${esc(x.f)}</div><p>${esc(x.x)}</p>
        ${x.ex.map(e => `<div class="ex" style="margin:0 0 8px"><div class="z zh">${hanSpans(e[0])}</div><div class="p">${esc(e[1])}</div><div class="v">${esc(e[2])}</div></div>`).join('')}</div>`); return; }
    const c = e.target.closest('span[data-c]'); if (c) openChar(c.dataset.c, null);
  };
}

/* ---------- Bài tập: dịch Việt → Trung ---------- */
async function exList(g, id) {
  const ls = await lessons(g); if (id !== navId) return;
  if (!ls.length) return emptyGt(g);
  const done = store.get('ex', {});
  view.innerHTML = `<p class="tip">Mỗi bài: đọc câu tiếng Việt, tự dịch sang tiếng Trung (gõ hoặc nghĩ trong đầu), rồi xem đáp án. Câu sai sẽ được hỏi lại ở cuối bài.</p>` +
    ls.map((l, i) => { const r = done[g.id + ':' + i]; return `<a class="card" href="#/g/${g.id}/ex/${i}"><span class="txt"><b>${esc(l.t)}</b><small>${l.w.length} câu${r ? ' · lần trước đúng ' + r : ''}</small></span><span class="go">›</span></a>`; }).join('');
}
const norm = s => s.replace(/[\s，。！？、,.!?;；:："“”'‘’—\-]/g, '');
async function exercise(g, li, id) {
  const ls = await lessons(g); if (id !== navId) return;
  const l = ls[li]; if (!l) { location.hash = '#/g/' + g.id + '/bai-tap'; return; }
  setTop(l.t.split(' · ')[0] + ' · Bài tập', true); tabs.hidden = true;
  const q = l.w.map(w => w.e ? {vi: w.e[2], zh: w.e[0], py: w.e[1], key: w.h, kind: 'câu'} : {vi: w.m, zh: w.h, py: w.p, key: w.h, kind: 'từ'});
  let i = 0, right = 0, first = q.length; const wrong = [];
  const step = () => {
    if (i >= q.length) {
      const r = `${right}/${first}`; const all = store.get('ex', {}); all[g.id + ':' + li] = r; store.set('ex', all);
      view.innerHTML = `<div class="q"><div class="vi">Xong bài! Đúng ngay lần đầu: ${r}</div>
        <div class="act"><a class="btn" href="#/g/${g.id}/bai-tap" style="text-align:center;text-decoration:none">Danh sách bài</a>
        ${ls[li + 1] ? `<a class="btn k" href="#/g/${g.id}/ex/${li + 1}" style="text-align:center;text-decoration:none">Bài tiếp ›</a>` : ''}</div></div>`; return;
    }
    const x = q[i];
    view.innerHTML = `<div class="prog"><i style="width:${i / q.length * 100}%"></i></div><div class="q">
      <div class="hint">Câu ${i + 1}/${q.length} · Dịch ${x.kind} này sang tiếng Trung${i >= first ? ' (làm lại)' : ''}</div>
      <div class="vi">${esc(x.vi)}</div>
      <input id="ans" class="zh" placeholder="Gõ chữ Hán (không bắt buộc)" autocomplete="off" lang="zh">
      <div class="act"><button class="btn k" id="see">Xem đáp án</button></div><div id="res"></div></div>`;
    const inp = $('#ans'); inp.focus({preventScroll: true});
    const reveal = () => {
      const typed = norm(inp.value), ok = typed && typed === norm(x.zh);
      $('#res').innerHTML = `<div class="res">${typed ? `<div>${ok ? '✓ Chính xác!' : '✗ Chưa đúng. Đáp án:'}</div>` : ''}<div class="z zh">${hanSpans(x.zh)}</div><div class="p">${esc(x.py)}</div></div>
        <div class="act">${ok ? '<button class="btn k" id="ok">Tiếp ›</button>' : '<button class="btn" id="no">Mình sai</button><button class="btn k" id="ok">Mình đúng</button>'}</div>`;
      $('.act').remove();
      $('#res').onclick = e => { const c = e.target.closest('span[data-c]'); if (c) openChar(c.dataset.c, null); };
      $('#ok').onclick = () => { if (i < first) right++; i++; step(); };
      const no = $('#no'); if (no) no.onclick = () => { if (i < first) q.push(x); i++; step(); };
    };
    $('#see').onclick = reveal;
    inp.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) reveal(); };
  };
  step();
}

/* ---------- Bài đọc (bài khóa) ---------- */
function docList(g) {
  const docs = store.get('docs', []).filter(d => d.g === g.id);
  const kh = g.kind === 'gt' ? store.get(g.id, []).map((l, i) => l.k ? `<a class="card" href="#/g/${g.id}/kh/${i}"><span class="txt"><b>${esc(l.t)}</b><small class="zh">${esc(l.k.replace(/\s+/g, ' ').slice(0, 30))}…</small></span><span class="go">›</span></a>` : '').join('') : '';
  view.innerHTML = `<p class="tip">Nơi gom các bài khóa để đọc lại. Bài đọc chỉ lưu trên máy của bạn.</p>${kh}
    ${docs.map(d => `<a class="card" href="#/doc/${d.id}"><span class="txt"><b>${esc(d.t)}</b><small class="zh">${esc(d.x.slice(0, 40))}…</small></span><span class="go">›</span></a>`).join('') || '<p class="note">Chưa có bài đọc nào.</p>'}
    <div class="bar"><a class="pill" href="#/doc-sua/${g.id}/moi">+ Thêm bài đọc</a></div>`;
}
function docView(id) {
  const d = store.get('docs', []).find(x => x.id === id); if (!d) { location.hash = '#/'; return; }
  setTop(d.t, true);
  view.innerHTML = `<div class="doc"><div class="zh">${hanSpans(d.x)}</div></div>
    <div class="bar"><a class="pill" href="#/doc-sua/${d.g}/${d.id}">Sửa</a><button class="pill" id="del">Xóa</button><button class="pill" id="rd">🔊 Nghe</button></div>`;
  view.onclick = e => { const c = e.target.closest('span[data-c]'); if (c) openChar(c.dataset.c, null); };
  $('#rd').onclick = () => tts(d.x);
  $('#del').onclick = () => { if (confirm('Xóa bài đọc này?')) { store.set('docs', store.get('docs', []).filter(x => x.id !== id)); location.hash = '#/g/' + d.g + '/bai-doc'; } };
}
function docEdit(gid, id) {
  const g = group(gid); if (!g) { location.hash = '#/'; return; }
  const docs = store.get('docs', []), d = docs.find(x => x.id === id) || {t: '', x: ''};
  setTop(id === 'moi' ? 'Thêm bài đọc' : 'Sửa bài đọc', true);
  view.innerHTML = `<div class="form"><label>Tên bài<input class="inp" id="t" value="${esc(d.t)}" placeholder="Bài 5 · 这是王老师"></label>
    <label>Nội dung (chữ Hán)<textarea id="x" class="zh" placeholder="Dán hoặc gõ bài khóa vào đây">${esc(d.x)}</textarea></label>
    <button class="btn k" id="sv">Lưu</button></div>`;
  $('#sv').onclick = () => {
    const t = $('#t').value.trim() || 'Bài đọc', x = $('#x').value.trim(); if (!x) return;
    if (id === 'moi') { const nid = Date.now().toString(36); docs.push({id: nid, g: gid, t, x}); store.set('docs', docs); location.hash = '#/doc/' + nid; }
    else { Object.assign(d, {t, x}); store.set('docs', docs); location.hash = '#/doc/' + id; }
  };
}

async function khoaView(g, li, id) {
  const l = (await lessons(g))[li]; if (id !== navId) return; if (!l || !l.k) { location.hash = '#/g/' + g.id + '/bai-doc'; return; }
  setTop(l.t, true);
  view.innerHTML = `<div class="doc"><div class="zh">${hanSpans(l.k)}</div></div>
    <div class="bar">${li > 0 ? `<a class="pill" href="#/g/${g.id}/kh/${li - 1}">‹ Bài trước</a>` : ''}<button class="pill" id="rd">🔊 Nghe</button>
    ${(await lessons(g))[li + 1] ? `<a class="pill" href="#/g/${g.id}/kh/${li + 1}">Bài sau ›</a>` : ''}</div>`;
  view.onclick = e => { const c = e.target.closest('span[data-c]'); if (c) openChar(c.dataset.c, null); };
  $('#rd').onclick = () => tts(l.k);
}

/* ---------- Nhập từ vựng cho Giáo trình Hán ngữ ---------- */
function importView(g) {
  setTop('Thêm từ · ' + g.short, true);
  const cur = store.get(g.id, []);
  const asText = cur.map(l => '# ' + l.t + '\n' + l.w.map(w => [w.h, w.p, w.m].join(' | ')).join('\n')).join('\n\n');
  view.innerHTML = `<div class="form">
    <p style="margin:0">Mỗi bài bắt đầu bằng một dòng <b># Tên bài</b>, sau đó mỗi dòng một từ: <b>chữ Hán | pinyin | nghĩa</b>. Chỉ cần chữ Hán cũng được: từ nào có trong HSK sẽ được tự điền pinyin, nghĩa và câu ví dụ.</p>
    <pre class="fmt"># Bài 1 · 你好
你好
一 | yī | một
五 | wǔ | năm

# Bài 2 · 汉语不难
忙
很</pre>
    <label>Danh sách từ của ${esc(g.short)}<textarea id="tx" class="zh">${esc(asText)}</textarea></label>
    <label>Hoặc chọn file .csv / .txt (cột: bai, hanzi, pinyin, nghia)<input type="file" id="fi" accept=".csv,.txt,.tsv"></label>
    <button class="btn k" id="sv">Lưu danh sách</button><div id="msg" class="muted"></div></div>`;
  $('#fi').onchange = async e => { const f = e.target.files[0]; if (f) $('#tx').value = csvToText(await f.text()); };
  $('#sv').onclick = async () => {
    const ls = parseList($('#tx').value); const idx = await hskIndex(); let filled = 0, n = 0;
    for (const l of ls) { const o = cur.find(x => x.t === l.t); if (o && o.k) l.k = o.k; }
    const oldW = {}; for (const l of cur) for (const w of l.w) oldW[w.h] = w;
    for (const l of ls) for (const w of l.w) { n++; const o = oldW[w.h]; if (o) { w.p = w.p || o.p; w.m = w.m || o.m; if (o.e) w.e = o.e; if (o.v) w.v = o.v; if (o.n) w.n = o.n; } const h = idx[w.h]; if (h) { filled++; w.p = w.p || h.p; w.m = w.m || h.m; w.v = w.v || h.v; if (h.e && !w.e) w.e = h.e; if (h.n && !w.n) w.n = h.n; } }
    store.set(g.id, ls);
    $('#msg').textContent = `Đã lưu ${n} từ trong ${ls.length} bài (${filled} từ tự điền từ dữ liệu HSK).`;
    setTimeout(() => { location.hash = '#/g/' + g.id; }, 900);
  };
}
function csvToText(t) {
  const rows = t.replace(/^﻿/, '').split(/\r?\n/).filter(Boolean).map(r => r.split(/\t|,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(c => c.replace(/^"|"$/g, '').trim()));
  let head = rows[0].map(h => h.toLowerCase()); const has = head.includes('hanzi');
  const col = k => head.indexOf(k); if (has) rows.shift(); else head = ['bai', 'hanzi', 'pinyin', 'nghia'];
  let last = null, out = [];
  for (const r of rows) { const b = r[col('bai')] || ''; if (b !== last) { out.push('\n# ' + (b || 'Bài')); last = b; } out.push([r[col('hanzi')], r[col('pinyin')], r[col('nghia')]].filter(x => x !== undefined).join(' | ')); }
  return out.join('\n').trim();
}
function parseList(t) {
  const ls = []; let cur = null;
  for (let line of t.split(/\r?\n/)) {
    line = line.trim(); if (!line) continue;
    if (line.startsWith('#')) { cur = {t: line.replace(/^#+\s*/, '') || 'Bài ' + (ls.length + 1), w: []}; ls.push(cur); continue; }
    const f = line.split(/\s*[|\t]\s*/); if (!f[0] || ![...f[0]].some(isHan)) continue;
    if (!cur) { cur = {t: 'Bài 1', w: []}; ls.push(cur); }
    cur.w.push({h: f[0], p: f[1] || '', m: f.slice(2).join('; ')});
  }
  return ls.filter(l => l.w.length);
}

/* ---------- Khởi động ---------- */
route();
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').then(r => r.update()).catch(() => {});
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded && navigator.serviceWorker.controller) { reloaded = true; location.reload(); } });
}
