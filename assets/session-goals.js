/* ============================================
   session-goals.js — «هدف الجلسة» لكل علامة في صفحة «أورادي» (marks.html)

   - بجانب كل علامة (حفظ · مراجعة · قراءة · تفسير) زر 🎯 يفتح نموذج الهدف، ولكل علامة هدفها المستقل.
   - الوحدة: صفحات (مصحف المدينة 604) · فقرات · أرباع · أحزاب · أجزاء، ولكل وحدة طريقتان:
       معيّنة  : مدى محدد (مثل الصفحات 250–255)، فتنتقل العلامة إلى أول فقرة فيه، ويتم الهدف
                 حين تُنهي آخر فقرة تدخل في المدى.
       ما يعادل: كمية بحجم النص (عدد الحروف)، فـ«ما يعادل 5 صفحات» = حروف خمس صفحات وسطًا،
                 وتُحسب من أي مكان. والفقرات تُعدّ عدًّا (ما يعادل 3 فقرات = 3 فقرات).
   - سهم التالي ← يعني: أنهيت الفقرة التي كنت فيها، فيضاف حجمها إلى التقدم.
     سهم السابق → يرجع الخطوة الأخيرة فينقص التقدم.
   - الوقت: وحدة «وقت» (جلسة بالدقائق وحدها: تتم بانتهاء المدة، وتُعدّ فيها الفقرات المنتهية)،
     و«حد الوقت» اختياري مع أي وحدة أخرى: عدّ تنازلي، وتنبيه قبل النهاية بدقيقة، وعند انتهائه يتوقف الهدف
     ويُعرض التقدم، مع زر «+٥ دقائق» للتمديد أو «إنهاء» للحفظ في السجل.
   - مؤقت للجلسة (يتوقف ويستأنف)، ورسالة تهنئة عند الإتمام، وسجل للجلسات.
   - التخزين: محليًّا (quran-tadabbur-goals) وسحابيًّا في مستند pages/_marks بحقل goals، والأحدث يفوز.
   هذه أداة تنظيم بيانات المستخدم، فلا تحمل تنبيه الذكاء الاصطناعي.
   ============================================ */
(function(){
  'use strict';
  /* رقم النشر: تضعه خطوة النشر (scripts/stamp-version.py) */
  const BUILD = '';
  const KEY = 'quran-tadabbur-goals';
  const HISTORY_MAX = 200;
  const AR = '٠١٢٣٤٥٦٧٨٩';
  const toAr = n => String(n).replace(/\d/g, d => AR[d]).replace(/\./g, '٫');
  const fmt = x => toAr(Math.round(x * 10) / 10);
  const UNITS = [
    { id:'page',    label:'صفحات', one:'صفحة', count:604 },
    { id:'para',    label:'فقرات', one:'فقرة' },
    { id:'quarter', label:'أرباع', one:'ربع',  count:240 },
    { id:'hizb',    label:'أحزاب', one:'حزب',  count:60 },
    { id:'juz',     label:'أجزاء', one:'جزء',  count:30 },
    { id:'time',    label:'⏱ وقت', one:'دقيقة' }
  ];
  const MAX_MIN = 600, EXTEND_MIN = 5;
  const mins = ms => toAr(Math.round(ms / 60000 * 10) / 10) + ' دقيقة';
  const unitOf = id => UNITS.find(u => u.id === id);
  const TYPE_LABEL = { hifz:'حفظ', muraja:'مراجعة', qiraa:'قراءة', tafsir:'تفسير' };
  const keyOf = (type, m) => type + ':' + m.ts;

  /* ---------- التخزين والمزامنة ---------- */
  const empty = () => ({ active:{}, history:[] });
  function normalize(d){
    const out = empty();
    if(d && typeof d === 'object'){
      if(d.active && typeof d.active === 'object'){
        Object.entries(d.active).forEach(([k, g]) => { if(g && unitOf(g.unit) && /^(range|amount|time)$/.test(g.mode)) out.active[k] = g; });
      }
      if(Array.isArray(d.history)) out.history = d.history.filter(h => h && typeof h === 'object').slice(-HISTORY_MAX);
    }
    return out;
  }
  function readLocal(){
    try{
      const raw = localStorage.getItem(KEY);
      if(!raw) return { data: empty(), ts: 0 };
      const p = JSON.parse(raw);
      return { data: normalize(p.data), ts: +p.ts || 0 };
    }catch(e){ return { data: empty(), ts: 0 }; }
  }
  let state = readLocal().data;
  const listeners = new Set();
  const emit = () => listeners.forEach(fn => { try{ fn(state); }catch(e){} });
  function save(){
    const ts = Date.now();
    try{ localStorage.setItem(KEY, JSON.stringify({ data: state, ts })); }catch(e){}
    const cloud = window.TadabburCloud;
    if(cloud && cloud.user) cloud.saveField('', 'marks', 'goals', JSON.stringify(state), ts);
    emit();
  }
  let syncPromise = null;
  function sync(){
    if(syncPromise) return syncPromise;
    syncPromise = (async () => {
      const cloud = window.TadabburCloud;
      if(!cloud) return state;
      try{
        await cloud.ready;
        const doc = await cloud.loadPage('', 'marks');
        const local = readLocal();
        const cloudTs = doc && +doc.goalsTs || 0;
        if(doc && typeof doc.goals === 'string' && cloudTs > local.ts){
          state = normalize(JSON.parse(doc.goals));
          try{ localStorage.setItem(KEY, JSON.stringify({ data: state, ts: cloudTs })); }catch(e){}
        } else if(local.ts > cloudTs && cloud.user){
          cloud.saveField('', 'marks', 'goals', JSON.stringify(local.data), local.ts);
        }
      }catch(e){ console.error('تعذر مزامنة أهداف الجلسات:', e); }
      emit();
      return state;
    })();
    return syncPromise;
  }
  window.addEventListener('storage', e => { if(e.key === KEY){ state = readLocal().data; emit(); } });

  /* ---------- بيانات المصحف: الصفحات والأرباع وحروف الآيات ---------- */
  function loadScript(src, name){
    if(window[name]) return Promise.resolve(window[name]);
    return new Promise((resolve, reject) => {
      const sc = document.createElement('script');
      sc.src = src + (BUILD ? '?v=' + BUILD : '');
      sc.onload = () => window[name] ? resolve(window[name]) : reject(Error(name));
      sc.onerror = () => reject(Error(name));
      document.head.appendChild(sc);
    });
  }
  let D = null;        // البيانات المحسوبة
  let PARAS = [];      // فهرس الفقرات بترتيب المصحف (من paragraph-marks)
  let initPromise = null;
  function init(root, list){
    PARAS = list.map(p => Object.assign({}, p));
    if(initPromise) return initPromise.then(() => { spans(); });
    initPromise = Promise.all([
      loadScript(root + 'data/pages.js', 'MUSHAF_PAGES'),
      loadScript(root + 'data/quarters.js', 'HIZB_QUARTERS'),
      loadScript(root + 'data/verse-letters.js', 'VERSE_LETTERS')
    ]).then(([pages, quarters, letters]) => {
      const off = [0, 0];
      letters.forEach((v, i) => { off[i + 2] = off[i + 1] + v.length; });
      const N = off[letters.length + 1];
      const cum = new Float64Array(N + 1);
      let g = 0;
      letters.forEach(v => v.forEach(c => { cum[g + 1] = cum[g] + c; g++; }));
      const gid = (s, a) => off[s] + a - 1;
      D = { N, cum, gid, total: cum[N],
        pageStart: pages.map(([s, a]) => gid(s, a)),
        quarterStart: quarters.map(([s, a]) => gid(s, a)) };
      spans();
      sync();
    });
    return initPromise;
  }
  /* مدى كل فقرة بالترقيم العام للآيات */
  function spans(){
    if(!D) return;
    PARAS.forEach(p => { const [a, b] = p.r.split('-').map(Number); p.g1 = D.gid(p.s, a); p.g2 = D.gid(p.s, b); });
  }
  const vol = (a, b) => b < a ? 0 : D.cum[b + 1] - D.cum[a];
  const paraIndex = m => PARAS.findIndex(p => p.s === m.s && p.r === m.r);
  /* آخر بداية ≤ g في قائمة بدايات مرتبة */
  function slot(starts, g){
    let lo = 0, hi = starts.length - 1, k = 0;
    while(lo <= hi){ const mid = (lo + hi) >> 1; if(starts[mid] <= g){ k = mid; lo = mid + 1; } else hi = mid - 1; }
    return k;
  }
  /* الوحدة (مرقمة من 1) التي فيها الآية g */
  function unitAt(unit, g){
    if(unit === 'page') return slot(D.pageStart, g) + 1;
    const q = slot(D.quarterStart, g);
    if(unit === 'quarter') return q + 1;
    if(unit === 'hizb') return Math.floor(q / 4) + 1;
    if(unit === 'juz') return Math.floor(q / 8) + 1;
    return 0;
  }
  /* مدى الوحدات من..إلى بالترقيم العام للآيات */
  function rangeOf(unit, from, to){
    if(unit === 'para') return [PARAS[from].g1, PARAS[to].g2];
    const end = (starts, k) => k < starts.length ? starts[k] - 1 : D.N - 1;
    if(unit === 'page') return [D.pageStart[from - 1], end(D.pageStart, to)];
    const per = unit === 'quarter' ? 1 : unit === 'hizb' ? 4 : 8;
    return [D.quarterStart[(from - 1) * per], end(D.quarterStart, to * per)];
  }
  const avg = unit => D.total / unitOf(unit).count;
  const clip = (p, g) => vol(Math.max(p.g1, g.g1), Math.min(p.g2, g.g2));
  const quarterLabel = k => 'الحزب ' + toAr(Math.floor((k - 1) / 4) + 1) + ' · الربع ' + toAr((k - 1) % 4 + 1);
  function unitName(unit, n){
    if(unit === 'page') return 'صفحة ' + toAr(n);
    if(unit === 'quarter') return quarterLabel(n);
    if(unit === 'hizb') return 'الحزب ' + toAr(n);
    if(unit === 'juz') return 'الجزء ' + toAr(n);
    const p = PARAS[n];
    return p ? 'سورة ' + p.surah + ' — ' + p.title : '';
  }
  function describe(g){
    if(g.unit === 'time') return 'جلسة ' + mins(g.limit);
    return describeAmount(g) + (g.limit ? ' خلال ' + mins(g.limit) : '');
  }
  function describeAmount(g){
    const u = unitOf(g.unit);
    if(g.mode === 'amount') return 'ما يعادل ' + fmt(g.amount) + ' ' + (g.amount === 1 ? u.one : u.label);
    if(g.unit === 'para') return g.from === g.to ? unitName('para', g.from) : 'من «' + unitName('para', g.from) + '» إلى «' + unitName('para', g.to) + '»';
    if(g.unit === 'page') return g.from === g.to ? 'الصفحة ' + toAr(g.from) : 'الصفحات ' + toAr(g.from) + '–' + toAr(g.to);
    return g.from === g.to ? unitName(g.unit, g.from) : 'من ' + unitName(g.unit, g.from) + ' إلى ' + unitName(g.unit, g.to);
  }
  function progressText(g){
    const u = unitOf(g.unit);
    if(g.unit === 'time') return 'مضى ' + clock(Math.min(elapsed(g), g.limit)) + ' من ' + mins(g.limit) + (g.done ? ' · أنهيت ' + toAr(g.done) + ' فقرة' : '');
    if(g.mode === 'amount'){
      if(g.unit === 'para') return 'أنهيت ' + toAr(g.done) + ' من ' + toAr(g.amount) + ' ' + u.label;
      return 'أنهيت ما يعادل ' + fmt(Math.min(g.done, g.target) / avg(g.unit)) + ' من ' + fmt(g.amount) + ' ' + u.label;
    }
    return 'أنهيت ' + toAr(Math.round(100 * Math.min(1, g.target ? g.done / g.target : 0))) + '٪ من المدى';
  }
  const fraction = g => g.unit === 'time' ? Math.min(1, elapsed(g) / g.limit) :
    g.target ? Math.max(0, Math.min(1, g.done / g.target)) : 0;
  const remaining = g => Math.max(0, (g.limit || 0) - elapsed(g));

  /* ---------- المؤقت ---------- */
  const elapsed = g => (g.acc || 0) + (g.runSince ? Date.now() - g.runSince : 0);
  function clock(ms){
    const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
    const two = n => String(n).padStart(2, '0');
    return toAr((h ? h + ':' + two(m) : m) + ':' + two(x));
  }
  function stopClock(g){ if(g.runSince){ g.acc = (g.acc || 0) + Date.now() - g.runSince; g.runSince = 0; } }
  /* تنبيه مسموع خفيف (إن سمح المتصفح) واهتزاز على الجوال */
  function alarm(){
    try{ if(navigator.vibrate) navigator.vibrate([250, 120, 250]); }catch(e){}
    try{
      const AC = window.AudioContext || window.webkitAudioContext;
      if(!AC) return;
      const ac = new AC();
      [0, 0.35].forEach(t => {
        const o = ac.createOscillator(), v = ac.createGain();
        o.frequency.value = 880; v.gain.value = 0.12;
        o.connect(v); v.connect(ac.destination);
        o.start(ac.currentTime + t); o.stop(ac.currentTime + t + 0.22);
      });
      setTimeout(() => { try{ ac.close(); }catch(e){} }, 1200);
    }catch(e){}
  }
  const warned = new Set();
  function tick(){
    document.querySelectorAll('[data-sg-clock]').forEach(el => {
      const g = state.active[el.dataset.sgClock];
      if(g) el.textContent = clock(elapsed(g));
    });
    document.querySelectorAll('[data-sg-left]').forEach(el => {
      const g = state.active[el.dataset.sgLeft];
      if(g) el.textContent = '⏳ متبقي ' + clock(remaining(g));
    });
    document.querySelectorAll('[data-sg-timebar]').forEach(el => {
      const g = state.active[el.dataset.sgTimebar];
      if(g) el.style.setProperty('--p', Math.round(fraction(g) * 100));
    });
    let changed = false;
    Object.entries(state.active).forEach(([key, g]) => {
      if(!g.limit || g.completedAt || g.timedOutAt) return;
      const left = remaining(g);
      const t = window.TadabburMarks && window.TadabburMarks.toast;
      if(left <= 60000 && left > 0 && g.limit > 120000 && !warned.has(key)){
        warned.add(key);
        if(t) t('⏳ باقي دقيقة على جلسة «' + TYPE_LABEL[g.type] + '»');
      }
      if(left > 0) return;
      // الوقت في وقته بالضبط لا بما زاد بعد إغلاق الصفحة
      if(g.runSince){ g.acc = g.limit; g.runSince = 0; }
      if(g.unit === 'time') complete(g);
      else {
        g.timedOutAt = Date.now();
        if(t) t('⏰ انتهى وقت جلسة «' + TYPE_LABEL[g.type] + '»: ' + progressText(g));
      }
      alarm();
      changed = true;
    });
    if(changed) save();
  }
  setInterval(tick, 1000);

  /* ---------- السجل ---------- */
  function record(g, done){
    state.history.push({ type: g.type, desc: describe(g), result: done ? 'أتممته' : progressText(g) + (g.timedOutAt ? ' — انتهى الوقت' : ''),
      done: !!done, start: g.start, end: Date.now(), ms: elapsed(g) });
    if(state.history.length > HISTORY_MAX) state.history = state.history.slice(-HISTORY_MAX);
  }
  function complete(g){
    stopClock(g);
    g.completedAt = Date.now();
    record(g, true);
    const t = window.TadabburMarks && window.TadabburMarks.toast;
    if(t) t(g.unit === 'time' ? '🎉 أتممت ' + describe(g) + ' «' + TYPE_LABEL[g.type] + '»' + (g.done ? ' وأنهيت ' + toAr(g.done) + ' فقرة' : '')
      : '🎉 أتممت هدف جلسة «' + TYPE_LABEL[g.type] + '»: ' + describe(g) + ' في ' + clock(g.acc));
  }

  /* ---------- السهمان ---------- */
  function onStep(type, m, from, to, dir){
    const g = state.active[keyOf(type, m)];
    if(!g || g.completedAt || g.timedOutAt || !D || !from) return;
    const p = PARAS[paraIndex(from)];
    if(!p) return;
    if(g.unit === 'time'){
      // جلسة الوقت: الأسهم تعدّ الفقرات المنتهية فقط، والإتمام بانتهاء المدة
      if(dir > 0){ g.steps.push({ s: p.s, r: p.r, add: 1 }); g.done += 1; }
      else {
        const last = g.steps[g.steps.length - 1];
        if(last && to && last.s === to.s && last.r === to.r){ g.steps.pop(); g.done = Math.max(0, g.done - 1); }
      }
      save();
      return;
    }
    if(dir > 0){
      const add = g.mode === 'range' ? clip(p, g) : g.unit === 'para' ? 1 : vol(p.g1, p.g2);
      g.steps.push({ s: p.s, r: p.r, add });
      g.done += add;
      const next = to ? PARAS[paraIndex(to)] : null;
      const finished = g.mode === 'range' ? (p.g2 >= g.g2 || !next || next.g1 > g.g2) : g.done >= g.target - 1e-6;
      if(finished) complete(g);
    } else {
      const last = g.steps[g.steps.length - 1];
      if(last && to && last.s === to.s && last.r === to.r){ g.steps.pop(); g.done = Math.max(0, g.done - last.add); }
    }
    save();
  }

  /* ---------- بدء هدف ---------- */
  function start(type, m, spec){
    const i = paraIndex(m);
    const g = { type, unit: spec.unit, mode: spec.unit === 'time' ? 'time' : spec.mode, done: 0, steps: [], start: Date.now(), acc: 0, runSince: Date.now() };
    let moveTo = null;
    if(spec.limit != null && !Number.isNaN(spec.limit)){
      if(!(spec.limit > 0) || spec.limit > MAX_MIN) return 'مدة الجلسة لازم تكون بين دقيقة و' + toAr(MAX_MIN) + ' دقيقة.';
      g.limit = Math.round(spec.limit * 60000);
    }
    if(spec.unit === 'time'){
      if(!g.limit) return 'اكتب مدة الجلسة بالدقائق.';
      g.target = g.limit;
    } else if(spec.mode === 'amount'){
      if(!(spec.amount > 0)) return 'اكتب كمية أكبر من صفر.';
      if(spec.unit === 'para' && spec.amount % 1) return 'الفقرات تُعدّ عدًّا صحيحًا.';
      g.amount = spec.amount;
      g.target = spec.unit === 'para' ? spec.amount : spec.amount * avg(spec.unit);
    } else {
      let { from, to } = spec;
      if(!(Number.isInteger(from) && Number.isInteger(to))) return 'اختر البداية والنهاية.';
      const max = spec.unit === 'para' ? PARAS.length - 1 : unitOf(spec.unit).count, min = spec.unit === 'para' ? 0 : 1;
      if(from < min || to > max || from > to) return 'البداية لازم تكون قبل النهاية وفي حدود المصحف.';
      Object.assign(g, { from, to });
      [g.g1, g.g2] = rangeOf(spec.unit, from, to);
      const first = PARAS.findIndex(p => p.g2 >= g.g1 && p.g1 <= g.g2);
      if(first < 0) return 'هذا المدى في سور لم تُضَف إلى مصحف التدبر بعد.';
      g.target = PARAS.reduce((t, p) => t + clip(p, g), 0);
      if(first !== i){
        const dest = PARAS[first];
        if(window.TadabburMarks.has(type, dest.s, dest.r)) return 'فيه علامة «' + TYPE_LABEL[type] + '» تانية في بداية المدى؛ انقلها الأول.';
        moveTo = dest;
      }
    }
    state.active[keyOf(type, m)] = g;
    save();
    if(moveTo) window.TadabburMarks.move(type, m, { s: moveTo.s, r: moveTo.r });
    return '';
  }
  function stop(key){
    const g = state.active[key];
    if(!g) return;
    if(!g.completedAt){ stopClock(g); record(g, false); }
    delete state.active[key];
    save();
  }
  /* تمديد جلسة انتهى وقتها (أو قاربت): +٥ دقائق ويُستأنف المؤقت */
  function extend(key, minutes){
    const g = state.active[key];
    if(!g || g.completedAt || !g.limit) return;
    g.limit += (minutes || EXTEND_MIN) * 60000;
    if(g.timedOutAt){ g.timedOutAt = 0; g.runSince = Date.now(); }
    warned.delete(key);
    save();
  }
  function togglePause(key){
    const g = state.active[key];
    if(!g || g.completedAt || g.timedOutAt) return;
    if(g.runSince) stopClock(g); else g.runSince = Date.now();
    save();
  }

  /* ---------- الواجهة ---------- */
  const el = (tag, cls, text) => { const e = document.createElement(tag); if(cls) e.className = cls; if(text != null) e.textContent = text; return e; };
  const btn = (text, label, fn, cls) => { const b = el('button', cls || '', text); b.type = 'button'; b.title = label; b.setAttribute('aria-label', label); b.addEventListener('click', fn); return b; };
  let formSeq = 0;

  function panel(key, g, next){
    // الشكل: التفاصيل والأزرار يمينًا، ودائرة الوقت والتقدم يسارًا
    const box = el('div', 'sg-panel sg-c-' + g.type + (g.completedAt ? ' done' : ''));
    const body = el('div', 'sg-main');
    body.appendChild(el('div', 'sg-kicker', '🎯 جلسة ' + TYPE_LABEL[g.type]));
    body.appendChild(el('div', 'sg-title', describe(g)));
    const pct = g.completedAt ? 100 : Math.round(fraction(g) * 100);
    const ring = el('div', 'sg-ring');
    ring.setAttribute('role', 'progressbar');
    ring.setAttribute('aria-valuemin', '0'); ring.setAttribute('aria-valuemax', '100'); ring.setAttribute('aria-valuenow', String(pct));
    ring.setAttribute('aria-label', 'تقدم هدف الجلسة');
    ring.style.setProperty('--p', pct);
    if(g.unit === 'time' && !g.completedAt) ring.dataset.sgTimebar = key;
    const face = el('div', 'sg-face');
    const time = el('span', 'sg-clock', clock(g.completedAt ? g.acc : elapsed(g)));
    if(!g.completedAt) time.dataset.sgClock = key;
    face.append(time, el('span', 'sg-face-sub', g.limit ? 'من ' + mins(g.limit) : g.completedAt ? 'مدة الجلسة' : g.runSince ? 'مضى' : 'متوقفة مؤقتًا'));
    ring.appendChild(face);
    const info = el('div', 'sg-info');
    if(g.completedAt){
      info.appendChild(el('strong', 'sg-cheer', g.unit === 'time'
        ? '🎉 أتممت ' + describe(g) + (g.done ? ' وأنهيت ' + toAr(g.done) + ' فقرة' : '') + ' — بارك الله في وقتك'
        : '🎉 أتممت هدف الجلسة في ' + clock(g.acc) + ' — بارك الله في وقتك'));
    } else if(g.timedOutAt){
      info.appendChild(el('strong', 'sg-timeout', '⏰ انتهى وقت الجلسة — ' + progressText(g)));
    } else {
      info.appendChild(el('span', 'sg-progress', progressText(g)));
      if(g.limit){ const left = el('span', 'sg-left', '⏳ متبقي ' + clock(remaining(g))); left.dataset.sgLeft = key; info.appendChild(left); }
      if(g.mode === 'range' && g.unit !== 'para'){
        const m = state.active[key] && currentMark(key);
        if(m){ const p = PARAS[paraIndex(m)]; if(p) info.appendChild(el('span', 'sg-where', 'أنت الآن عند ' + unitName(g.unit, unitAt(g.unit, p.g1)))); }
      }
    }
    body.appendChild(info);
    const tools = el('div', 'sg-tools');
    if(g.completedAt){
      tools.appendChild(btn('تم', 'إغلاق الهدف المكتمل (محفوظ في السجل)', () => stop(key), 'sg-ok'));
    } else if(g.timedOutAt){
      tools.appendChild(btn('+' + toAr(EXTEND_MIN) + ' دقائق', 'تمديد الجلسة ' + toAr(EXTEND_MIN) + ' دقائق', () => extend(key), 'sg-extend'));
      tools.appendChild(btn('إنهاء', 'إنهاء الجلسة وحفظها في السجل', () => stop(key), 'sg-end'));
    } else {
      if(next) tools.appendChild(btn('أنهيت الفقرة ←', 'أنهيت هذه الفقرة: انقل العلامة إلى التالية', next, 'sg-next'));
      tools.appendChild(btn(g.runSince ? '⏸ إيقاف مؤقت' : '▶ استئناف', g.runSince ? 'إيقاف المؤقت' : 'استئناف المؤقت', () => togglePause(key), 'sg-pause'));
      tools.appendChild(btn('إنهاء الهدف', 'إنهاء الهدف قبل إتمامه (يُحفظ في السجل)', () => stop(key), 'sg-end'));
      tools.appendChild(el('span', 'sg-keys', '⌨️ → السابقة · ← التالية'));
    }
    body.appendChild(tools);
    box.append(body, ring);
    return box;
  }
  /* العلامة الحالية لهدف (بحثًا بوقت إنشائها الثابت) */
  function currentMark(key){
    const [type, ts] = key.split(':');
    const marks = window.TadabburMarks && window.TadabburMarks.state[type] || [];
    return marks.find(m => String(m.ts) === ts) || null;
  }

  function options(sel, items, value){
    sel.replaceChildren();
    items.forEach(it => {
      if(it.group){
        const og = document.createElement('optgroup'); og.label = it.group;
        it.items.forEach(x => { const o = new Option(x.label, x.value); og.appendChild(o); });
        sel.appendChild(og);
      } else sel.appendChild(new Option(it.label, it.value));
    });
    sel.value = String(value);
  }
  function unitItems(unit){
    if(unit === 'para'){
      const groups = [];
      PARAS.forEach((p, k) => {
        let g = groups[groups.length - 1];
        if(!g || g.group !== 'سورة ' + p.surah){ g = { group: 'سورة ' + p.surah, items: [] }; groups.push(g); }
        g.items.push({ value: k, label: p.title + ' (' + (p.r.split('-')[0] === p.r.split('-')[1] ? 'الآية ' + toAr(p.r.split('-')[0]) : 'الآيات ' + toAr(p.r.replace('-', '–'))) + ')' });
      });
      return groups;
    }
    const n = unitOf(unit).count, items = [];
    for(let k = 1; k <= n; k++) items.push({ value: k, label: unit === 'quarter' ? quarterLabel(k) + ' (الجزء ' + toAr(Math.floor((k - 1) / 8) + 1) + ')' : unitName(unit, k) });
    return items;
  }

  function form(type, m){
    const id = 'sg' + (++formSeq);
    const f = el('form', 'sg-form');
    f.setAttribute('aria-label', 'هدف الجلسة');
    f.hidden = true;
    const i = paraIndex(m), here = PARAS[i];
    // الوحدة
    const units = el('div', 'sg-row');
    units.appendChild(el('span', 'sg-lab', 'الوحدة:'));
    UNITS.forEach((u, k) => {
      const l = el('label', 'sg-chip');
      const r = document.createElement('input'); r.type = 'radio'; r.name = id + '-unit'; r.value = u.id; r.checked = k === 0;
      l.append(r, el('span', '', u.label));
      units.appendChild(l);
    });
    // الطريقة
    const modes = el('div', 'sg-row');
    modes.appendChild(el('span', 'sg-lab', 'الطريقة:'));
    [['range', 'معيّنة'], ['amount', 'ما يعادل']].forEach(([v, t], k) => {
      const l = el('label', 'sg-chip');
      const r = document.createElement('input'); r.type = 'radio'; r.name = id + '-mode'; r.value = v; r.checked = k === 0;
      l.append(r, el('span', '', t));
      modes.appendChild(l);
    });
    const fields = el('div', 'sg-row sg-fields');
    // حد الوقت الاختياري لأي وحدة غير «وقت»
    const limitRow = el('div', 'sg-row sg-limit');
    const limitLabel = el('label', 'sg-field');
    const limitInput = document.createElement('input');
    limitInput.type = 'number'; limitInput.name = 'limit'; limitInput.min = '1'; limitInput.max = String(MAX_MIN); limitInput.step = '1';
    limitInput.placeholder = 'بدون'; limitInput.setAttribute('inputmode', 'numeric');
    limitLabel.append(el('span', 'sg-lab', '⏱ حد الوقت:'), limitInput, el('span', '', 'دقيقة (اختياري)'));
    limitRow.appendChild(limitLabel);
    const hint = el('p', 'sg-hint');
    const err = el('p', 'sg-err'); err.setAttribute('role', 'alert');
    const go = el('button', 'sg-go', 'ابدأ الجلسة'); go.type = 'submit';
    const cancel = btn('إلغاء', 'إغلاق النموذج', () => { f.hidden = true; }, 'sg-cancel');
    const actions = el('div', 'sg-row'); actions.append(go, cancel);
    f.append(units, modes, fields, limitRow, hint, err, actions);

    const val = name => (f.querySelector('input[name="' + id + '-' + name + '"]:checked') || {}).value;
    function draw(){
      const unit = val('unit'), mode = val('mode'), u = unitOf(unit);
      err.textContent = '';
      fields.replaceChildren();
      modes.hidden = unit === 'time';
      limitRow.hidden = unit === 'time';
      if(unit === 'time'){
        const l = el('label', 'sg-field');
        const n = document.createElement('input');
        n.type = 'number'; n.name = 'minutes'; n.min = '1'; n.max = String(MAX_MIN); n.step = '1'; n.value = '30';
        n.setAttribute('inputmode', 'numeric');
        l.append(el('span', '', 'مدة الجلسة'), n, el('span', '', 'دقيقة'));
        fields.appendChild(l);
        [15, 30, 45, 60].forEach(x => fields.appendChild(btn(toAr(x), x + ' دقيقة', () => { n.value = String(x); }, 'sg-quick')));
        hint.textContent = 'الجلسة تتم بانتهاء الوقت، وكل ضغطة على ← تُعدّ فقرة أنهيتها. الإيقاف المؤقت يوقف العدّ.';
        return;
      }
      if(mode === 'amount'){
        const l = el('label', 'sg-field');
        const n = document.createElement('input');
        n.type = 'number'; n.name = 'amount'; n.min = unit === 'para' ? '1' : '0.25'; n.step = unit === 'para' ? '1' : '0.25'; n.value = '1';
        n.setAttribute('inputmode', 'decimal');
        l.append(el('span', '', 'ما يعادل'), n, el('span', '', u.label));
        fields.appendChild(l);
        hint.textContent = unit === 'para' ? 'كل ضغطة على ← تُعدّ فقرة.' : 'يُقاس بحجم النص (عدد الحروف) من مكان العلامة: كل ضغطة على ← تضيف حجم الفقرة التي أنهيتها.';
      } else {
        const cur = here ? (unit === 'para' ? i : unitAt(unit, here.g1)) : (unit === 'para' ? 0 : 1);
        ['from', 'to'].forEach(which => {
          const l = el('label', 'sg-field');
          let input;
          if(unit === 'page'){
            input = document.createElement('input'); input.type = 'number'; input.min = '1'; input.max = '604'; input.value = String(cur);
            input.setAttribute('inputmode', 'numeric');
          } else {
            input = document.createElement('select');
            options(input, unitItems(unit), cur);
          }
          input.name = which;
          l.append(el('span', '', which === 'from' ? 'من' : 'إلى'), input);
          fields.appendChild(l);
        });
        hint.textContent = 'العلامة تنتقل لأول فقرة في المدى، والهدف يتم لما تنهي آخر فقرة فيه.';
      }
    }
    f.addEventListener('change', e => { if(e.target.type === 'radio') draw(); });
    f.addEventListener('submit', e => {
      e.preventDefault();
      const unit = val('unit'), mode = val('mode');
      const num = name => { const x = f.elements[name]; return x ? Number(String(x.value).replace(/[٠-٩]/g, d => AR.indexOf(d))) : NaN; };
      let spec;
      if(unit === 'time') spec = { unit, mode: 'time', limit: num('minutes') };
      else {
        spec = mode === 'amount' ? { unit, mode, amount: num('amount') } : { unit, mode, from: num('from'), to: num('to') };
        if(String(f.elements.limit.value).trim()) spec.limit = num('limit');
      }
      const msg = start(type, m, spec);
      if(msg) err.textContent = msg;
    });
    draw();
    return f;
  }

  /* يضيف إلى بطاقة العلامة زر 🎯 ولوحة الهدف */
  function decorate(card, ctx){
    if(!D) return;
    const key = keyOf(ctx.type, ctx.m), g = state.active[key];
    const head = card.querySelector('.pm-card-head');
    // الهدف أعلى البطاقة فوق معلومات الفقرة
    if(g){
      const nx = ctx.tools.querySelector('button:nth-child(2)');
      head.before(panel(key, g, nx && !nx.disabled ? () => nx.click() : null));
      return;
    }
    const f = form(ctx.type, ctx.m);
    const b = btn('🎯', 'هدف الجلسة', () => {
      f.hidden = !f.hidden;
      b.setAttribute('aria-expanded', f.hidden ? 'false' : 'true');
      if(!f.hidden){ const x = f.querySelector('input:checked'); if(x) x.focus(); }
    }, 'sg-open');
    b.setAttribute('aria-expanded', 'false');
    const tools = ctx.tools, last = tools.lastElementChild;
    tools.insertBefore(b, last);
    head.before(f);
  }

  function historySection(){
    const sec = el('section', 'pm-section sg-history');
    const list = [...state.history].reverse();
    sec.appendChild(el('h2', '', '📜 سجل الجلسات (' + toAr(list.length) + ')'));
    if(!list.length){
      sec.appendChild(el('p', 'pm-empty', 'لا جلسات بعد. اضغط 🎯 بجانب أي علامة لتبدأ هدف جلسة.'));
      return sec;
    }
    const ul = el('ul', 'sg-log');
    list.forEach(h => {
      const li = el('li', h.done ? 'ok' : '');
      const d = new Date(h.end || h.start);
      const date = toAr(d.getDate() + '/' + (d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0'));
      li.append(el('span', 'sg-log-type sg-' + h.type, TYPE_LABEL[h.type] || ''),
        el('span', 'sg-log-desc', h.desc),
        el('span', 'sg-log-res', (h.done ? '✅ ' : '⏹ ') + h.result),
        el('span', 'sg-log-time', '⏱ ' + clock(h.ms || 0) + ' · ' + date));
      ul.appendChild(li);
    });
    sec.appendChild(ul);
    return sec;
  }

  window.TadabburGoals = {
    init, sync, onStep, decorate, historySection, start, stop, togglePause, extend, tick, describe,
    listen: fn => listeners.add(fn),
    get state(){ return state; }
  };
})();
