/* ============================================
   paragraph-marks.js — علامات المتابعة على الفقرات (حفظ · مراجعة · قراءة · تفسير)

   - بجانب عنوان كل فقرة أربعة مربعات. الحد الأقصى على مستوى المصحف كله:
     حفظ 2، مراجعة 2، قراءة 1، تفسير 1. العلامة الجديدة فوق الحد تُزيل أقدم علامة من نوعها.
   - الفقرة الواحدة يجوز أن تحمل أكثر من نوع.
   - التخزين: محليًّا (quran-tadabbur-marks) وسحابيًّا في مستند pages/_marks بحقل marks،
     والأحدث وقتًا هو الذي يُعتمد، كبقية بيانات المحرك.
   - صفحة marks.html («متابعتي») تعرض كل فقرة معلَّمة بنص آياتها (بمعاني المفردات) وملاحظاتك عليها،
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
        (info.mahawir || []).forEach(m => (m.subsections || []).forEach(sub => {
          const r = /-/.test(sub.range) ? sub.range : sub.range + '-' + sub.range; // «255» ← «255-255»
          list.push({ s: +info.id, r, surah: info.name_ar, title: sub.title, mahwarTitle: m.title,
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
    // الفتح من صفحة «متابعتي» عند الفقرة نفسها: #p=من-إلى (يعمل في الصفحات القديمة التي بلا معرّف للفقرة)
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
    // زر «متابعتي» في الشريط الثابت أسفل الصفحة
    const dock = document.querySelector('.tdb-dock');
    if(dock && !dock.querySelector('.tdb-dock-marks')){
      const a = document.createElement('a');
      a.className = 'tdb-dock-btn tdb-dock-marks';
      a.href = opts.root + 'marks.html';
      a.textContent = '🔖';
      a.title = 'متابعتي: الفقرات المعلَّمة';
      a.setAttribute('aria-label', a.title);
      const next = dock.querySelector('.tdb-dock-next');
      next ? dock.insertBefore(a, next) : dock.appendChild(a);
    }
  }

  /* ============================================
     2) صفحة «متابعتي» (marks.html)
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
  function pageNotes(surah, mahwar){
    const key = surah + '_' + mahwar;
    if(notesCache.has(key)) return notesCache.get(key);
    const p = (async () => {
      let local = { data:{}, ts:0 };
      try{
        const raw = localStorage.getItem('quran-tadabbur-notes-' + surah + '-' + mahwar);
        if(raw){ const v = JSON.parse(raw); local = v && 'data' in v ? { data: v.data || {}, ts: +v.ts || 0 } : { data: v || {}, ts: 0 }; }
      }catch(e){}
      const cloud = window.TadabburCloud;
      if(cloud && cloud.user){
        try{
          const doc = await cloud.loadPage(String(surah), mahwar);
          if(doc && typeof doc.notes === 'string' && (+doc.notesTs || 0) > local.ts) return JSON.parse(doc.notes) || {};
        }catch(e){}
      }
      return local.data || {};
    })();
    notesCache.set(key, p);
    return p;
  }
  function noteList(data, group){
    const v = data[group];
    return (Array.isArray(v) ? v : (v ? [v] : [])).map(e => typeof e === 'string' ? { html: e } : e).filter(e => e && String(e.html || '').trim());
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
      title.innerHTML = '<strong></strong><span class="pm-meta"></span>';
      title.querySelector('strong').textContent = p ? 'سورة ' + p.surah + ' — ' + p.title : 'فقرة لم تعد في الفهرس';
      title.querySelector('.pm-meta').textContent = rangeLabel(m.r) + (Q ? ' · ' + positionOf(Q, m.s, m.r).text : '') + (p ? ' · ' + p.mahwarTitle : '');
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
      if(G) G.decorate(el, { type, m, i, tools });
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
        const data = await pageNotes(m.s, mahwar);
        const notes = document.createElement('div');
        notes.className = 'pm-notes';
        const groups = block ? [...block.querySelectorAll('.note-add-btn')].map(b => b.dataset.noteGroup) : [];
        groups.forEach(g => {
          const items = noteList(data, g);
          if(!items.length) return;
          const btn = block.querySelector('.note-add-btn[data-note-group="' + g + '"]');
          const ayah = btn && btn.closest('.ayah-note-block') && btn.closest('.ayah-note-block').querySelector('.tafsir-ayah');
          const box = document.createElement('section');
          box.className = 'pm-note-group';
          const h = document.createElement('h4');
          h.textContent = ayah ? 'المعنى التفصيلي — ' + ayah.textContent.trim() : (/^tadabbur/.test(g) ? 'التدبر' : 'ملاحظة');
          box.appendChild(h);
          items.forEach(e => {
            const n = document.createElement('div');
            n.className = 'pm-note' + (e.done ? ' done' : '');
            n.innerHTML = clean(e.html);
            box.appendChild(n);
          });
          notes.appendChild(box);
        });
        if(!notes.children.length){
          const none = document.createElement('p');
          none.className = 'pm-empty';
          none.textContent = 'لا ملاحظات لك على هذه الفقرة بعد.';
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
    let renderId = 0;
    async function render(){
      const id = ++renderId;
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
      if(G) sections.push(G.historySection());
      main.replaceChildren(...sections);
      status.textContent = '';
    }
    listeners.add(render);
    if(G) G.listen(render);
    await render();
    sync();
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
  /* معاني المفردات باللمس في صفحة «متابعتي» */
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
