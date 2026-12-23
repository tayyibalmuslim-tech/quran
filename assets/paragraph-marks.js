/* ============================================
   paragraph-marks.js — علامات المتابعة على الفقرات (حفظ · مراجعة · قراءة · تفسير)

   - بجانب عنوان كل فقرة أربعة مربعات. الحد الأقصى على مستوى المصحف كله:
     حفظ 2، مراجعة 2، قراءة 1، تفسير 1. العلامة الجديدة فوق الحد تُزيل أقدم علامة من نوعها.
   - الفقرة الواحدة يجوز أن تحمل أكثر من نوع.
   - التخزين: محليًّا (quran-tadabbur-marks) وسحابيًّا في مستند pages/_marks بحقل marks،
     والأحدث وقتًا هو الذي يُعتمد، كبقية بيانات المحرك.
   - صفحة marks.html («أورادي») تعرض كل فقرة معلَّمة بنص آياتها (بمعاني المفردات) وملاحظاتك عليها،
     ومعها ملاحظات الشيوخ (data/sheikh-notes) تحت آيتها بنسختها المعدّلة، والمحذوف منها لا يظهر،
     بفلتر «العرض» و«الشيخ» المشترك مع صفحات المحاور (quran-tadabbur-layer-v1)؛
     والتعديل من الصفحة نفسها بنفس محرر المحاور (المحرك في وضع «المحرر فقط» يُحمَّل عند أول تعديل):
     ملاحظاتك (تعديل · إضافة · حذف · تمت مراجعتها) وملاحظات الشيوخ (تعديل فوق الأصل · ↩ الأصل · إخفاء · تمت مراجعتها)،
     وتُحفظ في نفس مفاتيح صفحة المحور وحقولها السحابية (notes · sheikhOverrides)، فتظهر في المحور كما هي،
     وبجانب كل علامة سهمان ينقلانها إلى الفقرة السابقة أو التالية في ترتيب المصحف،
     وزر 🎯 «هدف الجلسة» من assets/session-goals.js إن حُمّل في الصفحة.
   هذه أداة تنظيم بيانات المستخدم، فلا تحمل تنبيه الذكاء الاصطناعي.
   ============================================ */
(function(){
  'use strict';
  /* رقم النشر: تضعه خطوة النشر (scripts/stamp-version.py) فلا تُقرأ فهارس قديمة من ذاكرة المتصفح */
  const BUILD = '';
  const TYPES = [
    { id:'hifz',   label:'حفظ',    max:2 },
    { id:'muraja', label:'مراجعة', max:2 },
    { id:'qiraa',  label:'قراءة',  max:1 },
    { id:'tafsir', label:'تفسير',  max:1 }
  ];
  const KEY = 'quran-tadabbur-marks';
  const VERSES_ONLY_KEY = 'quran-tadabbur-verses-only';
  const AR = '٠١٢٣٤٥٦٧٨٩';
  const toAr = n => String(n).replace(/\d/g, d => AR[d]);
  const toEn = s => String(s).replace(/[٠-٩]/g, d => String(AR.indexOf(d)));
  const typeOf = id => TYPES.find(t => t.id === id);

  /* ---------- التخزين ---------- */
  function empty(){ const o = {}; TYPES.forEach(t => { o[t.id] = []; }); return o; }
  function normalize(data){
    const out = empty();
    if(data && typeof data === 'object'){
      TYPES.forEach(t => {
        (Array.isArray(data[t.id]) ? data[t.id] : []).forEach(m => {
          if(m && Number.isInteger(+m.s) && /^\d+-\d+$/.test(m.r)) out[t.id].push({ s:+m.s, r:m.r, ts:+m.ts || 0 });
        });
      });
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
  function emit(){ listeners.forEach(fn => { try{ fn(state); }catch(e){} }); }

  function save(){
    const ts = Date.now();
    try{ localStorage.setItem(KEY, JSON.stringify({ data: state, ts })); }catch(e){}
    const cloud = window.TadabburCloud;
    if(cloud && cloud.user) cloud.saveField('', 'marks', 'marks', JSON.stringify(state), ts);
    emit();
  }

  /* السحابة: الأحدث يفوز؛ وإن كانت النسخة المحلية أحدث تُرفع */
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
        const cloudTs = doc && +doc.marksTs || 0;
        if(doc && typeof doc.marks === 'string' && cloudTs > local.ts){
          state = normalize(JSON.parse(doc.marks));
          try{ localStorage.setItem(KEY, JSON.stringify({ data: state, ts: cloudTs })); }catch(e){}
        } else if(local.ts > cloudTs && cloud.user){
          cloud.saveField('', 'marks', 'marks', JSON.stringify(local.data), local.ts);
        }
      }catch(e){ console.error('تعذر مزامنة علامات المتابعة:', e); }
      emit();
      return state;
    })();
    return syncPromise;
  }
  window.addEventListener('storage', e => { if(e.key === KEY){ state = readLocal().data; emit(); } });

  const same = (m, s, r) => m.s === +s && m.r === r;
  function has(type, s, r){ return state[type].some(m => same(m, s, r)); }

  /* تعليم فقرة: يُرجع العلامات التي أُزيلت لأنها الأقدم فوق الحد */
  function set(type, s, r, on){
    const t = typeOf(type);
    let list = state[type].filter(m => !same(m, s, r));
    const removed = [];
    if(on){
      list.push({ s:+s, r, ts: Date.now() });
      while(list.length > t.max){
        let oldest = 0;
        list.forEach((m, i) => { if(m.ts < list[oldest].ts) oldest = i; });
        removed.push(list.splice(oldest, 1)[0]);
      }
    }
    state[type] = list;
    save();
    return removed;
  }

  /* نقل علامة إلى فقرة أخرى مع بقاء وقتها (ترتيب الأقدمية لا يتغير بالنقل) */
  function move(type, from, to){
    const list = state[type];
    const i = list.findIndex(m => same(m, from.s, from.r));
    if(i < 0) return;
    const moved = { s: to.s, r: to.r, ts: list[i].ts };
    state[type] = list.filter((m, k) => k !== i && !same(m, to.s, to.r));
    state[type].push(moved);
    save();
  }

  /* ---------- فهرس الفقرات بترتيب المصحف (للسهمين ولأسماء الفقرات) ---------- */
  let indexPromise = null;
  function fetchJSON(root, path){
    return fetch(root + path + (BUILD ? '?v=' + BUILD : '')).then(r => { if(!r.ok) throw Error(path); return r.json(); });
  }
  function paragraphIndex(root){
    if(indexPromise) return indexPromise;
    indexPromise = (async () => {
      const surahs = (await fetchJSON(root, 'data/surahs-list.json')).filter(s => s.folder).sort((a, b) => a.id - b.id);
      const infos = await Promise.all(surahs.map(s => fetchJSON(root, s.folder + '/info.json').catch(() => null)));
      const list = [];
      infos.forEach((info, k) => {
        if(!info) return;
        (info.mahawir || []).forEach((m, mi) => (m.subsections || []).forEach(sub => {
          const r = /-/.test(sub.range) ? sub.range : sub.range + '-' + sub.range; // «255» ← «255-255»
          list.push({ s: +info.id, r, surah: info.name_ar, title: sub.title, mahwarTitle: m.title, mahwarNo: mi + 1,
            url: root + surahs[k].folder + '/mahawir-pages/' + m.file });
        }));
      });
      return list;
    })();
    return indexPromise;
  }
  function rangeLabel(r){ const [a, b] = r.split('-'); return a === b ? 'الآية ' + toAr(a) : 'الآيات ' + toAr(a) + '–' + toAr(b); }

  /* ---------- الجزء والحزب والربع (data/quarters.js: بدايات أرباع الأحزاب الـ240) ---------- */
  let quartersPromise = null;
  function loadQuarters(root){
    if(window.HIZB_QUARTERS) return Promise.resolve(window.HIZB_QUARTERS);
    if(!quartersPromise){
      quartersPromise = new Promise((resolve, reject) => {
        const sc = document.createElement('script');
        sc.src = root + 'data/quarters.js' + (BUILD ? '?v=' + BUILD : '');
        sc.onload = () => resolve(window.HIZB_QUARTERS);
        sc.onerror = () => reject(Error('quarters'));
        document.head.appendChild(sc);
      });
    }
    return quartersPromise;
  }
  /* موضع آية: رقم الربع (0–239) الذي تقع فيه */
  function quarterOf(Q, s, a){
    let k = 0;
    for(let i = 0; i < Q.length; i++){
      const [qs, qa] = Q[i];
      if(qs < s || (qs === s && qa <= a)) k = i; else break;
    }
    return k;
  }
  const posText = k => 'الجزء ' + toAr(Math.floor(k / 8) + 1) + ' · الحزب ' + toAr(Math.floor(k / 4) + 1) + ' · الربع ' + toAr(k % 4 + 1);
  /* نص موضع الفقرة: موضع أول آية، وإن امتدت الفقرة إلى ربع آخر يُذكر ربع آخر آية */
  function positionOf(Q, s, r){
    const [a, b] = r.split('-').map(Number);
    const k1 = quarterOf(Q, s, a), k2 = quarterOf(Q, s, b);
    if(k1 === k2) return { text: posText(k1), title: 'موضع الفقرة: ' + posText(k1) };
    const end = Math.floor(k2 / 4) === Math.floor(k1 / 4) ? 'الربع ' + toAr(k2 % 4 + 1) : 'الحزب ' + toAr(Math.floor(k2 / 4) + 1) + ' الربع ' + toAr(k2 % 4 + 1);
    return { text: posText(k1) + ' ← ' + end, title: 'تبدأ الفقرة في ' + posText(k1) + ' وتنتهي في ' + posText(k2) };
  }

  /* ---------- إشعار صغير ---------- */
  function toast(text){
    let el = document.querySelector('.pm-toast');
    if(!el){
      el = document.createElement('div');
      el.className = 'pm-toast';
      el.setAttribute('role', 'status');
      document.body.appendChild(el);
    }
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('show'), 3800);
  }

  /* ============================================
     1) صفحة المحور: المربعات الأربعة بجانب عنوان كل فقرة
     ============================================ */
  function blockRange(block){
    const id = (block.id || '').match(/^section-(\d+)-(\d+)$/);
    if(id) return id[1] + '-' + id[2];
    const label = block.querySelector('.sub-range');
    const nums = label ? (toEn(label.textContent).match(/\d+/g) || []) : [];
    return nums.length ? nums[0] + '-' + (nums[1] || nums[0]) : '';
  }
  function initPage(opts){
    const surah = parseInt(opts.surah, 10);
    const blocks = [...document.querySelectorAll('.sub-block')].filter(b => b.querySelector('.verses-text') && b.querySelector('.sub-header'));
    if(!surah || !blocks.length) return;
    const boxes = [], positions = [];
    blocks.forEach(block => {
      const r = blockRange(block);
      if(!r || block.querySelector('.pm-bar')) return;
      const bar = document.createElement('div');
      bar.className = 'pm-bar';
      bar.setAttribute('role', 'group');
      bar.setAttribute('aria-label', 'متابعة الفقرة ' + rangeLabel(r));
      TYPES.forEach(t => {
        const label = document.createElement('label');
        label.className = 'pm-box pm-' + t.id;
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.dataset.type = t.id;
        const span = document.createElement('span');
        span.textContent = t.label;
        label.append(input, span);
        label.title = t.label + ' — الحد ' + toAr(t.max) + ' في المصحف كله، والجديد يزيل الأقدم';
        input.addEventListener('change', () => {
          const removed = set(t.id, surah, r, input.checked);
          if(removed.length){
            paragraphIndex(opts.root).then(list => {
              const p = removed[0], hit = list.find(x => x.s === p.s && x.r === p.r);
              toast('أُزيلت علامة «' + t.label + '» الأقدم: ' + (hit ? 'سورة ' + hit.surah + ' — ' : '') + rangeLabel(p.r));
            }).catch(() => toast('أُزيلت علامة «' + t.label + '» الأقدم.'));
          }
        });
        boxes.push({ input, type: t.id, r });
        bar.appendChild(label);
      });
      // سطر تحت العنوان: المربعات يمينًا، والجزء والحزب والربع يسارًا
      const header = block.querySelector('.sub-header');
      const row = document.createElement('div');
      row.className = 'pm-row';
      const pos = document.createElement('span');
      pos.className = 'pm-pos';
      row.append(bar, pos);
      header.appendChild(row);
      positions.push({ el: pos, r });
    });
    loadQuarters(opts.root).then(Q => positions.forEach(p => {
      const info = positionOf(Q, surah, p.r);
      p.el.textContent = info.text; p.el.title = info.title;
    })).catch(() => positions.forEach(p => p.el.remove()));
    // الفتح من صفحة «أورادي» عند الفقرة نفسها: #p=من-إلى (يعمل في الصفحات القديمة التي بلا معرّف للفقرة)
    const target = decodeURIComponent(location.hash).match(/^#p=(\d+-\d+)$/);
    if(target){
      const block = blocks.find(b => blockRange(b) === target[1]);
      if(block){
        block.scrollIntoView({ block: 'start' });
        block.classList.add('tdb-flash');
        setTimeout(() => block.classList.remove('tdb-flash'), 2600);
      }
    }
    const refresh = () => boxes.forEach(b => { b.input.checked = has(b.type, surah, b.r); });
    listeners.add(refresh);
    refresh();
    sync();
    // زر «أورادي» في الشريط الثابت أسفل الصفحة
    const dock = document.querySelector('.tdb-dock');
    if(dock && !dock.querySelector('.tdb-dock-marks')){
      const a = document.createElement('a');
      a.className = 'tdb-dock-btn tdb-dock-marks';
      a.href = opts.root + 'marks.html';
      a.textContent = '🔖';
      a.title = 'أورادي: الفقرات المعلَّمة';
      a.setAttribute('aria-label', a.title);
      const next = dock.querySelector('.tdb-dock-next');
      next ? dock.insertBefore(a, next) : dock.appendChild(a);
    }
  }

  /* ============================================
     2) صفحة «أورادي» (marks.html)
     ============================================ */
  const pageCache = new Map();
  function fetchPage(url){
    if(!pageCache.has(url)){
      pageCache.set(url, fetch(url).then(r => { if(!r.ok) throw Error(url); return r.text(); })
        .then(t => new DOMParser().parseFromString(t, 'text/html')));
    }
    return pageCache.get(url);
  }
  function findBlock(doc, r){
    const [a, b] = r.split('-');
    return doc.getElementById('section-' + a + '-' + b) ||
      [...doc.querySelectorAll('.sub-block')].find(x => x.querySelector('.verses-text') && blockRange(x) === r) || null;
  }
  /* تنظيف نص الملاحظة قبل عرضه: لا سكربتات ولا خصائص أحداث ولا روابط javascript */
  function clean(html){
    const doc = new DOMParser().parseFromString('<div>' + String(html || '') + '</div>', 'text/html');
    doc.querySelectorAll('script,style,iframe,object,embed,link,meta,form,input,button,textarea,select').forEach(n => n.remove());
    doc.querySelectorAll('*').forEach(n => [...n.attributes].forEach(a => {
      if(/^on/i.test(a.name) || (/^(href|src)$/i.test(a.name) && /^\s*javascript:/i.test(a.value)) || a.name === 'style') n.removeAttribute(a.name);
    }));
    return doc.body.firstChild.innerHTML;
  }
  const notesCache = new Map();
  function readLocalField(key){
    try{
      const raw = localStorage.getItem(key);
      if(raw){ const v = JSON.parse(raw); return v && 'data' in v ? { data: v.data || {}, ts: +v.ts || 0 } : { data: v || {}, ts: 0 }; }
    }catch(e){}
    return { data:{}, ts:0 };
  }
  /* بيانات صفحة المحور: ملاحظاتك (notes) وتعديلاتك على ملاحظات الشيوخ (sheikhOverrides)، والأحدث بين المحلي والسحابي يفوز */
  function pageDoc(surah, mahwar){
    const key = surah + '_' + mahwar;
    if(notesCache.has(key)) return notesCache.get(key);
    const p = (async () => {
      const notes = readLocalField('quran-tadabbur-notes-' + surah + '-' + mahwar);
      const ov = readLocalField('quran-tadabbur-sheikh-ov-' + surah + '-' + mahwar);
      const cloud = window.TadabburCloud;
      if(cloud && cloud.user){
        try{
          const doc = await cloud.loadPage(String(surah), mahwar);
          const pick = (field, local) => {
            if(doc && typeof doc[field] === 'string' && (+doc[field + 'Ts'] || 0) > local.ts){
              try{ local.data = JSON.parse(doc[field]) || {}; }catch(e){}
            }
          };
          pick('notes', notes); pick('sheikhOverrides', ov);
        }catch(e){}
      }
      const obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
      return { notes: obj(notes.data), ov: obj(ov.data) };
    })();
    notesCache.set(key, p);
    return p;
  }


  /* ---------- ملاحظات الشيوخ (للقراءة في «أورادي») ---------- */
  const LAYER_PREF_KEY = 'quran-tadabbur-layer-v1';
  const KIND_ORDER = ['intro','tafsir','tadabbur','gharib','nuzul','aqwal','qiraa','munasaba','hidaya'];
  function layerPrefs(){
    let p = {};
    try{ p = JSON.parse(localStorage.getItem(LAYER_PREF_KEY)) || {}; }catch(e){}
    return Object.assign({ view:'all', sheikh:'' }, p);
  }
  function writeLayerPrefs(p){ try{ localStorage.setItem(LAYER_PREF_KEY, JSON.stringify(p)); }catch(e){} }
  const scriptCache = new Map();
  function loadScript(root, path){
    if(!scriptCache.has(path)){
      scriptCache.set(path, new Promise((resolve, reject) => {
        const sc = document.createElement('script');
        sc.src = root + path + (BUILD ? '?v=' + BUILD : '');
        sc.onload = resolve;
        sc.onerror = () => { scriptCache.delete(path); reject(Error(path)); };
        document.head.appendChild(sc);
      }));
    }
    return scriptCache.get(path);
  }
  /* تحميل ملاحظات الشيوخ للسور المعلَّمة وحدها (المسجّلة في data/sheikh-notes/index.js) */
  async function loadSheikhNotes(root, surahs){
    await loadScript(root, 'data/sheikh-notes/index.js');
    const want = surahs.filter(n => (window.SHEIKH_NOTES_INDEX || []).includes(n));
    if(!want.length) return;
    await Promise.all([
      loadScript(root, 'data/tafsir-sources.js'),
      loadScript(root, 'assets/sheikh-layer.js'),
      ...want.map(n => loadScript(root, 'data/sheikh-notes/' + String(n).padStart(3, '0') + '.js'))
    ]);
  }
  const sheikhKinds = () => (window.TadabburSheikhLayer && window.TadabburSheikhLayer.KINDS) || {};
  /* ملاحظات الشيوخ التي تظهر تحت آيات الفقرة: أول آية في الملاحظة داخل مدى الفقرة (كما تُوضع في المحور) */
  function sheikhNotesIn(s, r){
    const sources = window.TAFSIR_SOURCES || {}, kinds = sheikhKinds();
    const [a, b] = r.split('-').map(Number);
    return ((window.SHEIKH_NOTES || {})[s] || [])
      .filter(n => n && n.id && sources[n.src] && kinds[n.k] && Array.isArray(n.at) && +n.at[0] >= a && +n.at[0] <= b)
      .sort((x, y) => x.at[0] - y.at[0] || KIND_ORDER.indexOf(x.k) - KIND_ORDER.indexOf(y.k) || x.id.localeCompare(y.id));
  }
  /* كل ما بين ﴿ ﴾ آية بلونها (آلية العمل 5-ب)، كما في طبقة الشيوخ */
  function colorize(root){
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while(walker.nextNode()){
      const n = walker.currentNode;
      if(n.nodeValue.indexOf('\uFD3F') === -1) continue;
      if(n.parentNode && n.parentNode.closest && n.parentNode.closest('.sem-aya')) continue;
      nodes.push(n);
    }
    nodes.forEach(n => {
      const parts = n.nodeValue.split(/(\uFD3F[^\uFD3E]*\uFD3E)/);
      if(parts.length < 2) return;
      const frag = document.createDocumentFragment();
      parts.forEach(part => {
        if(!part) return;
        if(part.charAt(0) === '\uFD3F' && part.charAt(part.length - 1) === '\uFD3E'){
          const span = document.createElement('span');
          span.className = 'sem-aya';
          span.textContent = part;
          frag.appendChild(span);
        } else frag.appendChild(document.createTextNode(part));
      });
      n.parentNode.replaceChild(frag, n);
    });
    return root;
  }
  function htmlBox(html, cls){
    const d = document.createElement('div');
    if(cls) d.className = cls;
    d.innerHTML = clean(html);
    return colorize(d);
  }
  function sheikhItem(note, o, root, actions){
    const src = (window.TAFSIR_SOURCES || {})[note.src];
    const el = document.createElement('div');
    el.className = 'sl-note sl-k-' + note.k + (o.done ? ' sl-done' : '');
    const head = document.createElement('div');
    head.className = 'sl-head';
    const kind = document.createElement('span');
    kind.className = 'sl-kind'; kind.textContent = sheikhKinds()[note.k];
    head.appendChild(kind);
    if(note.at[1] && +note.at[1] !== +note.at[0]){
      const rg = document.createElement('span');
      rg.className = 'sl-range'; rg.textContent = 'الآيات ' + toAr(note.at[0]) + '–' + toAr(note.at[1]);
      head.appendChild(rg);
    }
    if(o.html != null){
      const bd = document.createElement('span');
      bd.className = 'sl-badge'; bd.textContent = '✏️ معدّلة';
      head.appendChild(bd);
    }
    el.appendChild(head);
    let text;
    if(o.html != null) text = htmlBox(o.html, 'sl-text');
    else if(note.k === 'gharib'){
      text = document.createElement('div');
      text.className = 'sl-text';
      const g = document.createElement('div');
      g.className = 'sl-gharib';
      const w = document.createElement('span');
      w.className = 'sl-word'; w.textContent = note.word || '';
      const short = htmlBox(note.short || note.html || '', 'sl-short');
      g.append(w, document.createTextNode(' — '), short);
      text.appendChild(g);
      if(note.detail){
        const more = document.createElement('button');
        more.type = 'button'; more.className = 'sl-more'; more.textContent = 'التفصيل';
        more.setAttribute('aria-expanded', 'false');
        const detail = htmlBox(note.detail, 'sl-detail');
        detail.hidden = true;
        more.addEventListener('click', () => {
          detail.hidden = !detail.hidden;
          more.setAttribute('aria-expanded', String(!detail.hidden));
          more.textContent = detail.hidden ? 'التفصيل' : 'إخفاء التفصيل';
        });
        g.appendChild(more);
        text.appendChild(detail);
      }
    } else text = htmlBox(note.html, 'sl-text');
    el.appendChild(text);
    const line = document.createElement('div');
    line.className = 'sl-src';
    const b = document.createElement('b');
    b.textContent = src.sheikh;
    line.append('🎙 ', b, ' — ' + (src.series || '') + (note.refs && note.refs.length ? ': ' : ''));
    (note.refs || []).forEach((ref, i) => {
      if(i) line.append(' · ');
      const lec = (src.lectures || {})[ref.l];
      const label = 'المحاضرة ' + toAr(ref.l);
      if(lec && lec.f){
        const a = document.createElement('a');
        a.textContent = label + ' ↗';
        a.href = (src.base || '') + lec.f + (ref.sec ? '#' + encodeURIComponent(ref.sec) : '');
        a.target = '_blank'; a.rel = 'noopener';
        if(lec.t) a.title = lec.t;
        line.appendChild(a);
      } else line.append(label);
    });
    el.appendChild(line);
    const tags = Array.isArray(o.tags) ? o.tags : (note.tags || []);
    if(tags.length){
      const row = document.createElement('div');
      row.className = 'sl-tags';
      tags.forEach(t => {
        const a = document.createElement('a');
        a.textContent = '#' + t;
        a.href = root + 'hashtags.html#' + encodeURIComponent(t);
        row.appendChild(a);
      });
      el.appendChild(row);
    }
    if(actions) actions(el, note, o);
    return el;
  }
  function sheikhBox(notes, ov, root, actions){
    const box = document.createElement('div');
    box.className = 'sheikh-layer pm-sheikh';
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'sl-toggle';
    toggle.textContent = '🎙 ملاحظات الشيوخ (' + toAr(notes.length) + ')';
    toggle.setAttribute('aria-expanded', 'true');
    const list = document.createElement('div');
    list.className = 'sl-list';
    notes.forEach(n => list.appendChild(sheikhItem(n, ov[n.id] || {}, root, actions)));
    toggle.addEventListener('click', () => {
      list.hidden = !list.hidden;
      toggle.setAttribute('aria-expanded', String(!list.hidden));
    });
    box.append(toggle, list);
    return box;
  }
  /* شريط أعلى «أورادي»: العرض والشيخ (نفس اختيار صفحات المحاور) وتنبيه الذكاء الاصطناعي */
  function layerBar(sheikhs, onChange){
    const prefs = layerPrefs();
    const bar = document.createElement('div');
    bar.className = 'sl-bar pm-layer-bar';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'ملاحظات الشيوخ');
    const t = document.createElement('span');
    t.className = 'sl-bar-title'; t.textContent = '🎙 ملاحظات الشيوخ';
    bar.appendChild(t);
    const field = (label, cls, options, value, key) => {
      const l = document.createElement('label');
      l.className = 'sl-field'; l.textContent = label + ' ';
      const sel = document.createElement('select');
      sel.className = cls;
      options.forEach(([v, txt]) => { const o = document.createElement('option'); o.value = v; o.textContent = txt; sel.appendChild(o); });
      sel.value = options.some(o => o[0] === value) ? value : options[0][0];
      sel.addEventListener('change', () => { const p = layerPrefs(); p[key] = sel.value; writeLayerPrefs(p); onChange(); });
      l.appendChild(sel);
      bar.appendChild(l);
    };
    field('العرض', 'sl-view', [['all','الكل'],['mine','ملاحظاتي فقط'],['sheikhs','الشيوخ فقط']], prefs.view, 'view');
    if(sheikhs.length > 1) field('الشيخ', 'sl-sheikh', [['','كل الشيوخ']].concat(sheikhs.map(s => [s, s])), prefs.sheikh, 'sheikh');
    const ai = document.createElement('p');
    ai.className = 'sl-ai';
    ai.textContent = 'ملاحظات الشيوخ مستخرجة من تفريغ دروسهم بمساعدة الذكاء الاصطناعي، وقد تحتوي أخطاء؛ يُرجى المراجعة. وتقدر تعدّلها هنا أو في المحور، والأصل محفوظ.';
    bar.appendChild(ai);
    return bar;
  }

  /* ---------- التعديل من «أورادي»: نفس محرر المحاور ---------- */
  let editorPromise = null;
  function loadEditor(root){
    const E = window.TadabburEngine;
    if(E && E.ready && E.createNoteEditor) return Promise.resolve(E);
    if(!editorPromise){
      document.body.dataset.engine = 'editor';
      editorPromise = loadScript(root, 'assets/quran-data.js')
        .then(() => new Promise((resolve, reject) => {
          document.addEventListener('tadabbur-editor-ready', () => resolve(window.TadabburEngine), { once:true });
          loadScript(root, 'assets/tadabbur-engine.js').catch(reject);
        }))
        .catch(e => { editorPromise = null; throw e; });
    }
    return editorPromise;
  }
  const editingNow = () => !!document.querySelector('#marks .note-editor.open');
  let pendingRender = false;
  function afterEdit(){ pendingRender = false; emit(); }
  /* حفظ حقل صفحة المحور بنفس صيغة المحرك: محليًّا { ts, data } وسحابيًّا بطابع الوقت نفسه (الأحدث يفوز) */
  function savePageField(s, mahwar, field, data){
    const ts = Date.now();
    const key = (field === 'notes' ? 'quran-tadabbur-notes-' : 'quran-tadabbur-sheikh-ov-') + s + '-' + mahwar;
    try{ localStorage.setItem(key, JSON.stringify({ ts, data })); }catch(e){}
    const cloud = window.TadabburCloud;
    if(cloud && cloud.user) cloud.saveField(String(s), mahwar, field, JSON.stringify(data), ts);
  }
  function sheikhOriginalHtml(note){
    if(note.k !== 'gharib') return note.html || '';
    return '<b>' + (note.word || '') + '</b>: ' + (note.short || note.html || '') + (note.detail ? '<br>' + note.detail : '');
  }
  function smallBtn(text, cls, title, fn){
    const b = document.createElement('button');
    b.type = 'button'; b.className = cls; b.textContent = text;
    if(title){ b.title = title; b.setAttribute('aria-label', title); }
    b.addEventListener('click', fn);
    return b;
  }
  /* يفتح المحرر مكان العنصر؛ onSave(html, tags) */
  async function openEditorAt(root, host, opts, onSave){
    const wait = smallBtn('⏳ جارٍ تجهيز المحرر…', 'pm-editor-wait', '', () => {});
    wait.disabled = true;
    host.after(wait);
    let E;
    try{ E = await loadEditor(root); }
    catch(e){ wait.textContent = 'تعذر تحميل المحرر؛ تأكد من الاتصال.'; setTimeout(() => wait.remove(), 3000); return; }
    wait.remove();
    const ed = E.createNoteEditor({ className: 'pm-editor', html: opts.html, tags: opts.tags, placeholder: opts.placeholder });
    if(!ed) return;
    host.hidden = true;
    host.after(ed.editor);
    ed.editable.focus();
    const close = () => { ed.editor.remove(); host.hidden = false; if(pendingRender) afterEdit(); };
    ed.cancelBtn.addEventListener('click', close);
    ed.saveBtn.addEventListener('click', () => {
      E.sanitize(ed.editable);
      const html = ed.editable.innerHTML.trim();
      if(!ed.editable.textContent.trim()) return;
      onSave(html, E.cleanTags(ed.tagsInput.value), E);
      ed.editor.remove();
      afterEdit();
    });
  }

  async function renderMarksPage(root){
    const main = document.getElementById('marks');
    const status = document.getElementById('status');
    const list = await paragraphIndex(root);
    const Q = await loadQuarters(root).catch(() => null);
    const pos = (m) => list.findIndex(x => x.s === m.s && x.r === m.r);
    // أهداف الجلسة (session-goals.js) إن حُمّلت في الصفحة
    const G = window.TadabburGoals;
    if(G) await G.init(root, list).catch(e => console.error('تعذر تحميل بيانات أهداف الجلسة:', e));
    const step = (type, m, i, dir) => {
      const to = list[i + dir];
      if(G) G.onStep(type, m, m, to, dir);
      move(type, m, to);
    };
    async function card(type, m){
      const el = document.createElement('article');
      el.className = 'pm-card';
      const i = pos(m), p = list[i];
      const head = document.createElement('div');
      head.className = 'pm-card-head';
      const title = document.createElement('div');
      title.className = 'pm-card-title';
      title.innerHTML = '<strong></strong><span class="pm-mahwar"></span><span class="pm-meta"></span>';
      title.querySelector('strong').textContent = p ? 'سورة ' + p.surah + ' — ' + p.title : 'فقرة لم تعد في الفهرس';
      // المحور سطر مستقل في معلومات الفقرة: رقمه في السورة واسمه
      const mw = title.querySelector('.pm-mahwar');
      if(p) mw.textContent = 'المحور ' + toAr(p.mahwarNo) + ': ' + p.mahwarTitle; else mw.remove();
      title.querySelector('.pm-meta').textContent = rangeLabel(m.r) + (Q ? ' · ' + positionOf(Q, m.s, m.r).text : '');
      const tools = document.createElement('div');
      tools.className = 'pm-tools';
      const mk = (text, label, fn, disabled) => {
        const b = document.createElement('button');
        b.type = 'button'; b.textContent = text; b.title = label; b.setAttribute('aria-label', label);
        b.disabled = !!disabled;
        b.addEventListener('click', fn);
        return b;
      };
      // الصفحة من اليمين لليسار: السهم → للسابق، ← للتالي (كشريط التنقل في المحاور)
      tools.append(
        mk('→', 'نقل العلامة إلى الفقرة السابقة', () => step(type, m, i, -1), !(i > 0)),
        mk('←', 'نقل العلامة إلى الفقرة التالية (أنهيت هذه الفقرة)', () => step(type, m, i, 1), !(i >= 0 && i < list.length - 1)),
        mk('✕', 'إزالة العلامة', () => set(type, m.s, m.r, false))
      );
      head.append(title, tools);
      el.appendChild(head);
      if(!p) return el;
      if(G){ G.decorate(el, { type, m, i, tools }); el.dataset.goalKey = type + ':' + m.ts; }
      const open = document.createElement('a');
      open.className = 'pm-open';
      open.href = p.url + '#p=' + m.r;
      open.textContent = 'افتح الفقرة في المحور';
      el.appendChild(open);
      try{
        const doc = await fetchPage(p.url);
        const block = findBlock(doc, m.r);
        const verses = block && block.querySelector('.verses-text');
        const v = document.createElement('div');
        v.className = 'pm-verses verses-text';
        v.innerHTML = verses ? verses.innerHTML : '';
        el.appendChild(v);
        const mahwar = p.url.split('/').pop().replace(/\.html$/, '');
        const { notes: data, ov } = await pageDoc(m.s, mahwar);
        const prefs = layerPrefs();
        const showMine = prefs.view !== 'sheikhs', showSheikhs = prefs.view !== 'mine';
        const sources = window.TAFSIR_SOURCES || {};
        const sheikhAll = showSheikhs ? sheikhNotesIn(m.s, m.r).filter(n => !(ov[n.id] || {}).hidden &&
          (!prefs.sheikh || sources[n.src].sheikh === prefs.sheikh)) : [];
        /* ملاحظاتك: القائمة الأصلية بفهارسها (لا المصفاة)، فالتعديل يقع على عنصرها نفسه */
        const rawList = g => {
          const v = data[g];
          if(v == null) return (data[g] = []);
          const list = (Array.isArray(v) ? v : [v]).map(e => typeof e === 'string' ? { html: e, done: false } : e);
          data[g] = list;
          return list;
        };
        const saveMine = () => savePageField(m.s, mahwar, 'notes', data);
        const saveOv = () => savePageField(m.s, mahwar, 'sheikhOverrides', ov);
        const setOv = (id, patch) => {
          const next = Object.assign({}, ov[id] || {}, patch);
          Object.keys(next).forEach(k => { if(next[k] === undefined || next[k] === false) delete next[k]; });
          if(Object.keys(next).length) ov[id] = next; else delete ov[id];
          saveOv();
        };
        function myNote(g, e){
          const n = document.createElement('div');
          n.className = 'pm-note pm-mine' + (e.done ? ' done' : '');
          const body = document.createElement('div');
          body.className = 'pm-note-text';
          body.innerHTML = clean(e.html);
          n.appendChild(body);
          if(Array.isArray(e.tags) && e.tags.length){
            const row = document.createElement('div');
            row.className = 'sl-tags';
            e.tags.forEach(t => { const a = document.createElement('a'); a.textContent = '#' + t; a.href = root + 'hashtags.html#' + encodeURIComponent(t); row.appendChild(a); });
            n.appendChild(row);
          }
          const acts = document.createElement('div');
          acts.className = 'pm-note-actions';
          const doneLabel = document.createElement('label');
          const done = document.createElement('input');
          done.type = 'checkbox'; done.checked = !!e.done;
          done.addEventListener('change', () => { e.done = done.checked; n.classList.toggle('done', done.checked); saveMine(); });
          doneLabel.append(done, ' تمت مراجعتها');
          acts.append(doneLabel,
            smallBtn('✏️ تعديل', 'pm-edit', 'تعديل الملاحظة', () => openEditorAt(root, n, { html: e.html, tags: e.tags || [] }, (html, tags, E) => {
              Object.assign(e, { html, tags, id: e.id || E.newNoteId() });
              saveMine();
            })),
            smallBtn('🗑️ حذف', 'pm-del', 'حذف الملاحظة', () => {
              const text = n.querySelector('.pm-note-text').textContent.trim();
              if(!confirm('هل تريد حذف هذه الملاحظة؟\n\n"' + (text.length > 40 ? text.slice(0, 40) + '...' : text) + '"\n\nلا يمكن التراجع بعد الحذف.')) return;
              const list = rawList(g), i = list.indexOf(e);
              if(i >= 0) list.splice(i, 1);
              saveMine();
              emit();
            }));
          n.appendChild(acts);
          return n;
        }
        /* أزرار ملاحظة الشيخ: نفس طبقة المحور (التعديل فوق الأصل في sheikhOverrides) */
        function sheikhActions(item, note, o){
          const acts = document.createElement('div');
          acts.className = 'sl-actions';
          const doneLabel = document.createElement('label');
          doneLabel.className = 'sl-done-label';
          const done = document.createElement('input');
          done.type = 'checkbox'; done.className = 'sl-done-box'; done.checked = !!o.done;
          done.addEventListener('change', () => { setOv(note.id, { done: done.checked || undefined }); item.classList.toggle('sl-done', done.checked); });
          doneLabel.append(done, ' تمت مراجعتها');
          acts.append(doneLabel, smallBtn('✏️ تعديل', 'sl-edit', 'تعديل ملاحظة الشيخ (الأصل يبقى)', () =>
            openEditorAt(root, item, { html: o.html != null ? o.html : sheikhOriginalHtml(note), tags: Array.isArray(o.tags) ? o.tags : (note.tags || []), placeholder: 'عدّل ملاحظة الشيخ…' },
              (html, tags) => setOv(note.id, { html, tags, baseV: note.v || 1 }))));
          if(o.html != null) acts.appendChild(smallBtn('↩ الأصل', 'sl-revert', 'الرجوع لنص الشيخ الأصلي', () => {
            if(!confirm('ترجع لنص الشيخ الأصلي وتلغي تعديلك؟')) return;
            setOv(note.id, { html: undefined, tags: undefined, baseV: undefined });
            emit();
          }));
          acts.appendChild(smallBtn('🗑️ حذف', 'sl-del', 'إخفاء الملاحظة من صفحتك', () => {
            if(!confirm('تخفي هذه الملاحظة من صفحتك؟ تقدر تستعيدها من «المحذوفات» أعلى صفحة المحور.')) return;
            setOv(note.id, { hidden: true });
            emit();
          }));
          item.appendChild(acts);
        }
        const notes = document.createElement('div');
        notes.className = 'pm-notes';
        const groups = block ? [...block.querySelectorAll('.note-add-btn')].map(b => b.dataset.noteGroup) : [];
        // ملاحظة الشيخ تحت بلوك أول آية فيها (من رقم الآية في .tafsir-ayah) كما في المحور
        const hostOf = g => { const btn = block.querySelector('.note-add-btn[data-note-group="' + g + '"]'); return btn && btn.closest('.ayah-note-block'); };
        const groupByAyah = new Map();
        groups.forEach(g => {
          const host = hostOf(g), t = host && host.querySelector('.tafsir-ayah');
          if(!t) return;
          for(const x of toEn(t.textContent).matchAll(/\((\d+)\)/g)) if(!groupByAyah.has(+x[1])) groupByAyah.set(+x[1], g);
        });
        const sheikhByGroup = new Map(), rest = [];
        sheikhAll.forEach(n => {
          const g = groupByAyah.get(+n.at[0]);
          if(g == null){ rest.push(n); return; }
          if(!sheikhByGroup.has(g)) sheikhByGroup.set(g, []);
          sheikhByGroup.get(g).push(n);
        });
        groups.forEach(g => {
          const items = showMine && data[g] != null ? rawList(g).filter(e => e && String(e.html || '').trim()) : [];
          const sh = sheikhByGroup.get(g) || [];
          if(!items.length && !sh.length) return;
          const host = hostOf(g), ayah = host && host.querySelector('.tafsir-ayah');
          const box = document.createElement('section');
          box.className = 'pm-note-group';
          const h = document.createElement('h4');
          h.textContent = ayah ? 'المعنى التفصيلي — ' + ayah.textContent.trim() : (/^tadabbur/.test(g) ? 'التدبر' : 'ملاحظة');
          box.appendChild(h);
          if(sh.length) box.appendChild(sheikhBox(sh, ov, root, sheikhActions));
          items.forEach(e => box.appendChild(myNote(g, e)));
          if(showMine){
            const add = smallBtn('➕ إضافة ملاحظة', 'pm-add', 'إضافة ملاحظة جديدة هنا', () => {
              openEditorAt(root, add, { placeholder: 'اكتب ملاحظتك…' }, (html, tags, E) => {
                const list = rawList(g);
                list.push({ id: E.newNoteId(), html, tags, done: false });
                saveMine();
              });
            });
            box.appendChild(add);
          }
          notes.appendChild(box);
        });
        if(rest.length){
          const box = document.createElement('section');
          box.className = 'pm-note-group';
          const h = document.createElement('h4');
          h.textContent = 'ملاحظات الشيوخ';
          box.append(h, sheikhBox(rest, ov, root, sheikhActions));
          notes.appendChild(box);
        }
        if(!notes.children.length){
          const none = document.createElement('p');
          none.className = 'pm-empty';
          none.textContent = prefs.view === 'mine' ? 'لا ملاحظات لك على هذه الفقرة بعد.' :
            prefs.view === 'sheikhs' ? 'لا ملاحظات للشيوخ على هذه الفقرة.' : 'لا ملاحظات على هذه الفقرة بعد.';
          notes.appendChild(none);
        }
        el.appendChild(notes);
      }catch(e){
        const err = document.createElement('p');
        err.className = 'pm-empty';
        err.textContent = 'تعذر تحميل نص الفقرة؛ تأكد من الاتصال.';
        el.appendChild(err);
      }
      return el;
    }
    /* تبويبات الأنواع: تعرض نوعًا واحدًا أو الكل (عرض فقط، ولا تغيّر العلامات) */
    let shownType = 'all';
    function typeTabs(sections){
      const nav = document.createElement('div');
      nav.className = 'pm-tabs';
      nav.setAttribute('role', 'group');
      nav.setAttribute('aria-label', 'أنواع العلامات');
      const total = TYPES.reduce((n, t) => n + state[t.id].length, 0);
      const apply = () => {
        nav.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.show === shownType)));
        sections.forEach(sec => TYPES.forEach(t => { if(sec.classList.contains('pm-' + t.id)) sec.hidden = shownType !== 'all' && shownType !== t.id; }));
      };
      [{ id:'all', text:'الكل · ' + toAr(total) }].concat(TYPES.map(t => ({ id:t.id, text: t.label + ' ' + toAr(state[t.id].length) + ' من ' + toAr(t.max) }))).forEach(x => {
        const b = smallBtn(x.text, 'pm-tab pm-tab-' + x.id, '', () => { shownType = x.id; apply(); });
        b.dataset.show = x.id;
        nav.appendChild(b);
      });
      apply();
      return nav;
    }
    let renderId = 0;
    async function render(){
      if(editingNow()){ pendingRender = true; return; } // لا يضيع ما تكتبه بإعادة رسم الصفحة
      const id = ++renderId;
      const marked = [...new Set(TYPES.flatMap(t => state[t.id].map(m => m.s)))];
      let sheikhFailed = false;
      await loadSheikhNotes(root, marked).catch(e => { sheikhFailed = true; console.error('تعذر تحميل ملاحظات الشيوخ:', e); });
      const sources = window.TAFSIR_SOURCES || {};
      const sheikhs = [...new Set(TYPES.flatMap(t => state[t.id].flatMap(m => sheikhNotesIn(m.s, m.r).map(n => sources[n.src].sheikh))))];
      const sections = await Promise.all(TYPES.map(async t => {
        const sec = document.createElement('section');
        sec.className = 'pm-section pm-' + t.id;
        const h = document.createElement('h2');
        h.textContent = t.label + ' (' + toAr(state[t.id].length) + ' من ' + toAr(t.max) + ')';
        sec.appendChild(h);
        const marks = [...state[t.id]].sort((a, b) => pos(a) - pos(b));
        if(!marks.length){
          const p = document.createElement('p');
          p.className = 'pm-empty';
          p.textContent = 'لا فقرة معلَّمة. علّم «' + t.label + '» بجانب عنوان أي فقرة في المحاور.';
          sec.appendChild(p);
        }
        for(const m of marks) sec.appendChild(await card(t.id, m));
        return sec;
      }));
      if(id !== renderId) return;
      if(sheikhs.length) sections.unshift(layerBar(sheikhs, render));
      sections.unshift(typeTabs(sections));
      if(sheikhFailed){
        const warn = document.createElement('p');
        warn.className = 'pm-empty';
        warn.textContent = 'تعذر تحميل ملاحظات الشيوخ؛ تأكد من الاتصال.';
        sections.unshift(warn);
      }
      if(G) sections.push(G.historySection());
      main.replaceChildren(...sections);
      status.textContent = '';
    }
    listeners.add(render);
    if(G) G.listen(render);
    if(G) initGoalKeys(G, list, pos, step, editingNow);
    await render();
    sync();
  }

  /* سهما لوحة المفاتيح للهدف المفتوح: → الفقرة السابقة، ← التالية (كالزرين في البطاقة).
     الهدف المفتوح = لم يكتمل ولم ينته وقته. إن كان التركيز داخل بطاقة لها هدف مفتوح فهو المقصود،
     وإلا فآخر هدف مفتوح بدأته. لا يعمل والكتابة جارية في حقل أو محرر. */
  function initGoalKeys(G, list, pos, step, editing){
    const isOpen = g => g && !g.completedAt && !g.timedOutAt;
    const markOf = key => {
      const [type, ts] = key.split(':');
      const m = (state[type] || []).find(x => String(x.ts) === ts);
      return m ? { type, m } : null;
    };
    document.addEventListener('keydown', e => {
      if(e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      if(e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || editing()) return;
      const t = e.target;
      if(t && t.closest && t.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return;
      const active = G.state.active || {};
      let key = null;
      const card = t && t.closest && t.closest('.pm-card[data-goal-key]');
      if(card && isOpen(active[card.dataset.goalKey])) key = card.dataset.goalKey;
      if(!key){
        let best = -1;
        Object.keys(active).forEach(k => { const g = active[k]; if(isOpen(g) && markOf(k) && (g.start || 0) > best){ best = g.start || 0; key = k; } });
      }
      const hit = key && markOf(key);
      if(!hit) return;
      const dir = e.key === 'ArrowLeft' ? 1 : -1; // الصفحة من اليمين لليسار
      const i = pos(hit.m);
      if(i < 0 || !list[i + dir]) return;
      e.preventDefault();
      step(hit.type, hit.m, i, dir);
    });
  }

  /* زر عائم يظهر الملاحظات ويخفيها (الاختيار نفسه المحفوظ لزر «الآيات فقط» في المحاور) */
  function initNotesToggle(){
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pm-fab';
    const apply = on => {
      document.body.classList.toggle('tdb-verses-only', on);
      b.textContent = on ? '📝' : '📖';
      const label = on ? 'إظهار الملاحظات' : 'الآيات فقط: إخفاء الملاحظات';
      b.title = label; b.setAttribute('aria-label', label);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    };
    let on = false;
    try{ on = localStorage.getItem(VERSES_ONLY_KEY) === '1'; }catch(e){}
    apply(on);
    b.addEventListener('click', () => {
      on = !on; apply(on);
      try{ localStorage.setItem(VERSES_ONLY_KEY, on ? '1' : '0'); }catch(e){}
    });
    document.body.appendChild(b);
  }
  /* معاني المفردات باللمس في صفحة «أورادي» */
  function initWordMeanings(){
    document.addEventListener('click', e => {
      const t = e.target.closest && e.target.closest('.wq');
      document.querySelectorAll('.wq.on').forEach(el => { if(el !== t) el.classList.remove('on'); });
      if(t) t.classList.toggle('on');
    });
  }

  window.TadabburMarks = {
    TYPES, initPage, sync, set, move, has, paragraphIndex, quarterOf, positionOf, toast,
    get state(){ return state; },
    initMarksPage(root){
      initNotesToggle();
      initWordMeanings();
      const go = async () => {
        const cloud = window.TadabburCloud;
        if(cloud) await cloud.ready; // الدخول إجباري، فننتظره قبل قراءة ملاحظات الحساب
        return renderMarksPage(root || '');
      };
      const run = () => go().catch(e => {
        console.error(e);
        document.getElementById('status').textContent = 'تعذر تحميل الفهرس؛ تأكد من الاتصال وأعد تحميل الصفحة.';
      });
      if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
    }
  };
})();
