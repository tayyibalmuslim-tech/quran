/* ============================================
   tadabbur-engine.js  (نسخة المزامنة السحابية)
   المحرك المشترك لنظام الهايلايت + الملاحظات + إدراج الآيات
   يُستخدم في كل صفحات المحاور بكل السور

   يعتمد على وجود البيانات دي في وسم <body>:
   <body data-surah="2" data-mahwar="01-muqaddimah">

   ويعتمد على:
   1) تحميل quran-data.js قبله (فيه QURAN_DATA)
   2) تحميل assets/firebase-sync.js في نفس الصفحة
      (لو مش موجود، المحرك يشتغل محلياً فقط كما السابق)

   منطق المزامنة:
   - القراءة: نقارن طابع الوقت المحلي والسحابي ونأخذ الأحدث
   - الكتابة: نحفظ محلياً فوراً + سحابياً بشكل مؤجَّل
   - بيانات المستخدم القديمة (قبل السحابة) تُرفع تلقائياً أول مرة
   ============================================ */

(function(){
  'use strict';

  // ---------- قراءة هوية الصفحة الحالية (سورة + محور) ----------
  const body = document.body;
  /* وضع «المحرر فقط» (data-engine="editor" على body، مثل صفحة «أورادي»): لا هايلايت ولا ملاحظات صفحة،
     بل أدوات المحرر وحدها: TadabburEngine.createNoteEditor وإدراج الآيات والاختصارات والهاشتاجات */
  const EDITOR_ONLY = body.dataset.engine === 'editor';
  const SURAH_ID = body.dataset.surah || 'unknown';
  const MAHWAR_ID = body.dataset.mahwar || 'unknown';

  // مفاتيح تخزين ديناميكية: كل سورة/محور له مفتاحه الخاص تلقائياً
  const STORAGE_KEY = `quran-tadabbur-hl-${SURAH_ID}-${MAHWAR_ID}`;
  const NOTES_KEY = `quran-tadabbur-notes-${SURAH_ID}-${MAHWAR_ID}`;

  // جذر الموقع يُستنتج من مسار هذا الملف (assets/tadabbur-engine.js) لتحميل ملفات data/
  const ENGINE_SRC = (document.currentScript && document.currentScript.src) || '';
  const SITE_ROOT = ENGINE_SRC ? new URL('../', ENGINE_SRC).href : new URL('../../../', location.href).href;

  /* ---------- الهاشتاجات: تنظيف موحّد ومفتاح مطابقة ----------
     التنظيف: بلا تشكيل ولا تطويل، وحروف وأرقام و _ - فقط، وبلا تكرار.
     المفتاح (للمطابقة والبحث فقط، لا للعرض): يوحّد الألف والياء والتاء المربوطة،
     فلا يتفرّق «الأخوة» و«الاخوة» و«الصّبر» و«الصبر» في هاشتاجين. */
  const TAG_MARKS = /[\u0640\u064B-\u065F\u0670\u06D6-\u06ED\u08F0-\u08F2]/g;

  /* ---------- التنوين المتتابع في الرسم العثماني ----------
     نص Tanzil كان يكتب التنوين المتتابع بحروف بديلة (U+065E و U+0657 و U+0656)،
     وخط Amiri يرسمها بشكلها الحرفي (فتحة بنقطتين، ضمة مقلوبة، ألف تحتية) فتظهر علامات غريبة
     فوق الهمزة والتاء وغيرهما. النص في المستودع صُحّح إلى الحروف المخصوصة U+08F1 و U+08F0 و U+08F2،
     وهذه الدالة تصحّح أي تظليل أو ملاحظة محفوظة قبل التصحيح عند عرضها. */
  const OLD_TANWEEN = {'\u065E':'\u08F1', '\u0657':'\u08F0', '\u0656':'\u08F2'};
  function fixTanween(value){
    return String(value == null ? '' : value).replace(/[\u065E\u0657\u0656]/g, c => OLD_TANWEEN[c]);
  }
  function tagKey(tag){
    return String(tag).normalize('NFC').replace(/^#+/, '').replace(TAG_MARKS, '')
      .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').toLowerCase();
  }
  function cleanTags(value){
    const seen = new Set(), out = [];
    String(value || '').normalize('NFC').split(/[\s,#،؛;]+/u).forEach(raw => {
      const tag = raw.replace(TAG_MARKS, '').replace(/[^\p{L}\p{N}_-]/gu, '').replace(/^[_-]+|[_-]+$/g, '');
      const key = tagKey(tag);
      if(tag && !seen.has(key)){ seen.add(key); out.push(tag); }
    });
    return out;
  }
  function newNoteId(){ return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  /* ---------- تنقية HTML الملاحظات (مشتركة بين ملاحظات المستخدم وطبقة الشيوخ) ---------- */
  const ALLOWED_TAGS = new Set(['B','STRONG','I','EM','U','FONT','SPAN','BR','DIV','P']);
  // عناصر يُحذف محتواها كله (لا يُترك نص الكود ظاهرًا في الملاحظة)
  const DROP_TAGS = new Set(['SCRIPT','STYLE','TEMPLATE','IFRAME','OBJECT','EMBED','NOSCRIPT','TEXTAREA','SELECT','SVG','MATH']);
  function sanitize(node){
    [...node.childNodes].forEach(child=>{
      if(child.nodeType === 1){
        if(DROP_TAGS.has(child.tagName.toUpperCase())){ child.remove(); return; }
        if(!ALLOWED_TAGS.has(child.tagName)){
          while(child.firstChild) child.parentNode.insertBefore(child.firstChild, child);
          child.remove();
          return;
        }
        [...child.attributes].forEach(attr=>{
          if(!['color','style','size','class','contenteditable'].includes(attr.name)) child.removeAttribute(attr.name);
        });
        if(child.hasAttribute('style')){
          const style = child.getAttribute('style');
          const safe = style.split(';').filter(s=>{
            const prop = s.split(':')[0].trim().toLowerCase();
            return ['color','background-color','font-size','font-weight','font-style','text-decoration'].includes(prop);
          }).join(';');
          child.setAttribute('style', safe);
        }
        sanitize(child);
      } else if(child.nodeType === 3){
        if(/[\u065E\u0657\u0656]/.test(child.nodeValue)) child.nodeValue = fixTanween(child.nodeValue);
      } else {
        child.remove();
      }
    });
  }

  /* ============================================
     0) طبقة التخزين المزدوج (محلي + سحابي)
     ============================================ */

  // قراءة من localStorage مع دعم الصيغة القديمة (بيانات مباشرة بدون طابع وقت)
  function readLocal(key){
    try{
      const raw = JSON.parse(localStorage.getItem(key));
      if(raw && typeof raw === 'object' && 'data' in raw && 'ts' in raw) return raw;
      if(raw && typeof raw === 'object') return { ts: 0, data: raw }; // صيغة قديمة
    }catch(e){}
    return null;
  }

  function writeLocal(key, data, ts){
    try{ localStorage.setItem(key, JSON.stringify({ ts: ts, data: data })); }catch(e){}
  }

  // حفظ موحّد: محلي فوراً + سحابي مؤجَّل
  function persist(key, field, data){
    const ts = Date.now();
    writeLocal(key, data, ts);
    if(window.TadabburCloud && window.TadabburCloud.user){
      window.TadabburCloud.saveField(SURAH_ID, MAHWAR_ID, field, JSON.stringify(data), ts);
    }
  }

  // اختيار الأحدث بين المحلي والسحابي + مزامنة الطرف المتأخر
  function resolveState(key, field, cloudPage){
    const local = readLocal(key);

    let cloudData;
    let cloudTs = 0;
    if(cloudPage && typeof cloudPage[field] === 'string'){
      try{
        cloudData = JSON.parse(cloudPage[field]);
        cloudTs = cloudPage[field + 'Ts'] || 0;
      }catch(e){ cloudData = undefined; }
    }

    let data = {};
    let winner = 'none';

    if(local && cloudData !== undefined){
      if(local.ts > cloudTs){ data = local.data; winner = 'local'; }
      else{ data = cloudData; winner = 'cloud'; }
    } else if(local){
      data = local.data; winner = 'local';
    } else if(cloudData !== undefined){
      data = cloudData; winner = 'cloud';
    }

    // مزامنة الطرف المتأخر
    if(winner === 'local' && window.TadabburCloud && window.TadabburCloud.user){
      const ts = local.ts || Date.now();
      window.TadabburCloud.saveField(SURAH_ID, MAHWAR_ID, field, JSON.stringify(data), ts);
      writeLocal(key, data, ts);
    }
    if(winner === 'cloud'){
      writeLocal(key, data, cloudTs);
    }

    return data;
  }

  if(EDITOR_ONLY){
    const startEditorOnly = () => {
      if(!document.getElementById('verseModalOverlay')) document.body.insertAdjacentHTML('beforeend', VERSE_MODAL_HTML);
      initNotesSystem(null);
      initVerseModal();
      window.TadabburEngine.ready = true;
      document.dispatchEvent(new Event('tadabbur-editor-ready'));
    };
    // بعد اكتمال تعريفات الملف (الثوابت التالية)، لا في منتصفها
    if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startEditorOnly); else Promise.resolve().then(startEditorOnly);
  }

  if(!EDITOR_ONLY) document.addEventListener('DOMContentLoaded', async function(){
    // ننتظر تسجيل الدخول ثم نحمّل بيانات هذه الصفحة من السحابة
    let cloudPage = null;
    if(window.TadabburCloud){
      try{
        await window.TadabburCloud.ready;
        cloudPage = await window.TadabburCloud.loadPage(SURAH_ID, MAHWAR_ID);
      }catch(e){
        console.error('تعذر تحميل البيانات السحابية، سيتم العمل محلياً:', e);
      }
    }
    initHighlightSystem(cloudPage);
    initNotesSystem(cloudPage);
    initVerseModal();
    initTabs();
    initSheikhLayer(cloudPage);
    initAnkiButton();
    initPageDock();
    initTopLinks();
    initParagraphMarks();
    scrollToHashTarget();
  });

  /* ---------- علامات المتابعة (حفظ · مراجعة · قراءة · تفسير) بجانب عنوان كل فقرة — المنطق في assets/paragraph-marks.js ---------- */
  function initParagraphMarks(){
    if(!document.querySelector('.sub-block .verses-text')) return;
    loadScript(SITE_ROOT + 'assets/paragraph-marks.js')
      .then(()=> window.TadabburMarks.initPage({ surah: SURAH_ID, root: SITE_ROOT }))
      .catch(e => console.error('تعذر تحميل علامات المتابعة:', e));
  }

  /* ============================================
     طبقة «ملاحظات الشيوخ»: بياناتها في data/ ومنطقها في assets/sheikh-layer.js
     تُحمَّل عند الحاجة فقط (سورة لها ملاحظات شيوخ)، فلا تثقل باقي الصفحات
     ============================================ */
  /* رقم النشر: تضعه خطوة النشر (scripts/stamp-version.py) فيتجدد رابط كل ملف يُحمَّل أثناء العمل */
  const BUILD = '';
  function loadScript(src){
    return new Promise((resolve, reject)=>{
      const s = document.createElement('script');
      s.src = BUILD ? src + (src.includes('?') ? '&' : '?') + 'v=' + BUILD : src;
      s.onload = resolve;
      s.onerror = ()=> reject(new Error('تعذر تحميل ' + src));
      document.head.appendChild(s);
    });
  }

  /* ---------- واجهة المحرك للوحدات الأخرى (طبقة الشيوخ، بطاقات أنكي) ---------- */
  window.TadabburEngine = Object.assign(window.TadabburEngine || {}, {
    root: SITE_ROOT, surah: SURAH_ID, mahwar: MAHWAR_ID,
    sanitize, cleanTags, tagKey, newNoteId, loadScript, fixTanween
  });

  /* ---------- اقتراح الهاشتاجات أثناء الكتابة ----------
     المصدر: هاشتاجات ملاحظات المستخدم في كل الصفحات (محليًّا) + القائمة الثابتة data/note-tags.js،
     مرتبة بكثرة الاستعمال. السبب: كتابة الهاشتاج من الذاكرة كانت تفرّقه في صيغ متعددة. */
  let tagListPromise = null;
  function knownTags(){
    const counts = new Map(), label = new Map();
    function add(tag, n){
      const key = tagKey(tag);
      if(!key) return;
      counts.set(key, (counts.get(key) || 0) + n);
      if(!label.has(key)) label.set(key, tag);
    }
    try{
      for(let i = 0; i < localStorage.length; i++){
        const k = localStorage.key(i);
        if(!/^quran-tadabbur-(notes|sheikh-ov)-/.test(k)) continue;
        const parsed = readLocal(k);
        const data = parsed ? parsed.data : null;
        if(!data || typeof data !== 'object') continue;
        Object.values(data).forEach(v => {
          (Array.isArray(v) ? v : [v]).forEach(e => { if(e && Array.isArray(e.tags)) e.tags.forEach(t => add(t, 2)); });
        });
      }
    }catch(e){}
    (window.NOTE_TAGS || []).forEach(t => add(t.id, 1));
    return [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a) || label.get(a).localeCompare(label.get(b), 'ar')).map(k => label.get(k));
  }
  function attachTagSuggestions(input){
    const box = document.createElement('div');
    box.className = 'tag-suggest';
    box.setAttribute('aria-label', 'هاشتاجات مقترحة');
    (input.closest('label') || input).after(box);
    function currentToken(){ return input.value.split(/[\s,#،]+/u).pop() || ''; }
    function show(){
      if(!tagListPromise && !window.NOTE_TAGS){
        tagListPromise = loadScript(SITE_ROOT + 'data/note-tags.js').then(show, ()=>{});
      }
      const used = new Set(cleanTags(input.value).map(tagKey));
      const token = tagKey(currentToken());
      const list = knownTags().filter(t => !used.has(tagKey(t)) || (token && tagKey(t) === token))
        .filter(t => !token || tagKey(t).includes(token)).slice(0, 8);
      box.replaceChildren();
      list.forEach(tag => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'tag-suggest-item';
        b.textContent = '#' + tag;
        b.addEventListener('mousedown', e => e.preventDefault());
        b.addEventListener('click', () => {
          const token = currentToken();
          const base = token ? input.value.slice(0, input.value.length - token.length).replace(/#$/, '') : input.value.replace(/\s*$/, input.value.trim() ? ' ' : '');
          input.value = base + '#' + tag + ' ';
          input.focus();
          show();
        });
        box.appendChild(b);
      });
    }
    input.addEventListener('focus', show);
    input.addEventListener('input', show);
    input.addEventListener('blur', ()=> setTimeout(()=> box.replaceChildren(), 150));
  }

  /* ---------- الانتقال إلى ملاحظة من صفحة الهاشتاجات: #g=<المجموعة> أو #n=<ملاحظة شيخ> ---------- */
  function scrollToHashTarget(){
    let hash = '';
    try{ hash = decodeURIComponent(location.hash.slice(1)); }catch(e){ return; }
    const m = hash.match(/^([gn])=(.+)$/);
    if(!m) return;
    let tries = 0;
    (function find(){
      let el = null;
      if(m[1] === 'g'){
        const btn = [...document.querySelectorAll('.note-add-btn')].find(b => b.dataset.noteGroup === m[2]);
        el = btn && (btn.closest('.ayah-note-block') || btn.closest('.field-value'));
      } else {
        el = [...document.querySelectorAll('.sl-note')].find(n => n.dataset.id === m[2]);
      }
      if(!el){ if(++tries < 25) setTimeout(find, 160); return; }
      window.TadabburTabs.reveal(el);
      el.scrollIntoView({ behavior:'smooth', block:'center' });
      el.classList.add('tdb-flash');
      setTimeout(()=> el.classList.remove('tdb-flash'), 2600);
    })();
  }

  /* ============================================
     تبويبات الفقرة: التدبر · المعنى التفصيلي · ملاحظات الشيوخ
     عرض فقط: لا يُنقل عنصر من مكانه ولا يُضاف شيء داخل .field-value (مواضع التظليل محفوظة فيها)،
     فمعرّفات الملاحظات (data-note-group) والحفظ والتظليل كما هي. التبويب صنف على الفقرة، والإخفاء في tadabbur.css.
     آخر تبويب تختاره يُفتح أولًا في باقي الفقرات والصفحات.
     ============================================ */
  const TAB_KEY = 'quran-para-tab';
  const TABS = [['tadabbur','التدبر'],['tafsir','المعنى التفصيلي'],['sheikhs','ملاحظات الشيوخ']];
  const toArabic = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
  const tabSetters = new Map();
  window.TadabburTabs = {
    /* يفتح التبويب الذي فيه العنصر إن كان مخفيًّا (الفهرس وروابط الهاشتاجات) */
    reveal(el){
      const block = el && el.closest && el.closest('.sub-block'), set = block && tabSetters.get(block);
      if(!set || el.offsetParent !== null || el === block) return;
      set(el.closest('.sheikh-layer') ? 'sheikhs' : el.closest('.tdb-f-tadabbur') ? 'tadabbur' : 'tafsir');
    }
  };
  function initTabs(){
    let pref = '';
    try{ pref = localStorage.getItem(TAB_KEY) || ''; }catch(e){}
    document.querySelectorAll('.sub-block').forEach((block, n) => {
      const fields = [...block.querySelectorAll(':scope > .field')];
      const fT = fields.find(f => f.querySelector('.note-add-btn[data-note-group^="tadabbur"]') && !f.querySelector('.ayah-note-block'));
      const fD = fields.find(f => f.querySelector('.ayah-note-block'));
      if(!fT || !fD || !block.querySelector('.verses-text')) return;
      fT.classList.add('tdb-panel', 'tdb-f-tadabbur');
      fD.classList.add('tdb-panel', 'tdb-f-tafsir');
      const bar = document.createElement('div');
      bar.className = 'tdb-tabs';
      bar.setAttribute('role', 'group');
      bar.setAttribute('aria-label', 'طبقات الفقرة');
      const buttons = {};
      let current = '', chosen = false;
      const set = id => {
        current = id;
        TABS.forEach(([t]) => {
          block.classList.toggle('tdb-tab-' + t, t === id);
          buttons[t].setAttribute('aria-pressed', String(t === id));
        });
      };
      TABS.forEach(([id, label]) => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'tdb-tab'; b.dataset.tab = id;
        b.append(label + ' ');
        const c = document.createElement('span'); c.className = 'tdb-tab-n';
        b.appendChild(c);
        b.addEventListener('click', () => {
          chosen = true; set(id);
          try{ localStorage.setItem(TAB_KEY, id); }catch(e){}
        });
        buttons[id] = b;
        bar.appendChild(b);
      });
      const first = fT.compareDocumentPosition(fD) & Node.DOCUMENT_POSITION_FOLLOWING ? fT : fD;
      block.insertBefore(bar, first);
      const count = () => {
        const n = { tadabbur: fT.querySelectorAll('.notes-list > .note-item').length,
          tafsir: fD.querySelectorAll('.notes-list > .note-item').length,
          sheikhs: fD.querySelectorAll('.sl-note').length };
        TABS.forEach(([t]) => {
          const c = buttons[t].querySelector('.tdb-tab-n');
          const text = n[t] ? toArabic(n[t]) : '';
          if(c.textContent !== text) c.textContent = text;
        });
        const hasLayer = !!n.sheikhs || !!fD.querySelector('.sheikh-layer');
        buttons.sheikhs.hidden = !hasLayer;
        if(!hasLayer && current === 'sheikhs') set('tadabbur');
        else if(hasLayer && !chosen && !block.querySelector('.note-editor.open') && (pref === 'sheikhs' || !pref) && current === 'tadabbur' && !n.tadabbur) set('sheikhs');
      };
      set(pref === 'tafsir' ? 'tafsir' : 'tadabbur');
      count();
      let timer = 0;
      new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(count, 30); }).observe(block, { childList: true, subtree: true });
      tabSetters.set(block, id => { chosen = true; set(id); });
      document.body.classList.add('tdb-tabbed');
    });
  }
  /* روابط «أورادي» و«الهاشتاجات» في الشريط العلوي، وآخر صفحة قرأتها لبطاقة «تابع من حيث توقفت» في الرئيسية */
  function initTopLinks(){
    const groups = document.querySelectorAll('.top-nav .nav-links'), last = groups[groups.length - 1];
    if(last) [['marks.html','أورادي'],['hashtags.html','# الهاشتاجات']].forEach(([file, text]) => {
      if(document.querySelector('.top-nav a[href$="' + file + '"]')) return;
      const a = document.createElement('a'); a.href = SITE_ROOT + file; a.textContent = text; last.appendChild(a);
    });
    const h1 = document.querySelector('header h1');
    if(h1 && SURAH_ID && MAHWAR_ID){
      try{ localStorage.setItem('quran-last-page', JSON.stringify({ s: +SURAH_ID, file: MAHWAR_ID, title: h1.textContent.trim(), range: (document.querySelector('header .range') || { textContent:'' }).textContent.trim(), ts: Date.now() })); }catch(e){}
    }
  }

  /* ---------- زر بطاقات أنكي في آخر كل محور (المنطق في assets/anki-export.js، يُحمَّل عند الضغط) ---------- */
  /* ============================================
     شريط ثابت أسفل الصفحة: المحور السابق · «الآيات فقط» · المحور التالي
     - «الآيات فقط» يخفي التدبر والمعنى التفصيلي فلا يبقى إلا نص الفقرات، ويُحفظ الاختيار لكل الصفحات.
     - التنقل يمر على صفحات السورة بترتيبها (المقدمة ثم المحاور)، وبعد آخر محور ينتقل إلى أول صفحة
       في السورة التالية المبنية، وقبل أول صفحة إلى آخر محور في السورة السابقة المبنية.
     ============================================ */
  const VERSES_ONLY_KEY = 'quran-tadabbur-verses-only';
  function fetchJSON(path){
    const url = SITE_ROOT + path + (BUILD ? '?v=' + BUILD : '');
    return fetch(url).then(r => { if(!r.ok) throw new Error(path); return r.json(); });
  }
  function pagesOf(folder, info){
    const list = [];
    if(info.muqaddimah) list.push({ file: info.muqaddimah.file, title: 'مقدمة سورة ' + info.name_ar });
    (info.mahawir || []).forEach(m => list.push({ file: m.file, title: m.title }));
    return list.map(p => ({ ...p, url: SITE_ROOT + folder + '/mahawir-pages/' + p.file, surah: info.name_ar }));
  }
  async function neighbours(){
    const surahs = (await fetchJSON('data/surahs-list.json')).filter(s => s.folder).sort((a, b) => a.id - b.id);
    const i = surahs.findIndex(s => String(s.id) === String(SURAH_ID));
    if(i < 0) return {};
    const infoOf = s => fetchJSON(s.folder + '/info.json').then(info => pagesOf(s.folder, info)).catch(() => []);
    const here = await infoOf(surahs[i]);
    const k = here.findIndex(p => p.file.replace(/\.html$/, '') === MAHWAR_ID);
    if(k < 0) return {};
    let prev = here[k-1], next = here[k+1];
    if(!prev && i > 0){ const l = await infoOf(surahs[i-1]); prev = l[l.length-1] && { ...l[l.length-1], other: true }; }
    if(!next && i < surahs.length-1){ const l = await infoOf(surahs[i+1]); next = l[0] && { ...l[0], other: true }; }
    return { prev, next, here, k };
  }
  function initPageDock(){
    if(!document.querySelector('main') || document.querySelector('.tdb-dock')) return;
    const hasVerses = !!document.querySelector('.verses-text');
    const dock = document.createElement('nav');
    dock.className = 'tdb-dock';
    dock.setAttribute('aria-label', 'التنقل بين المحاور');
    const mk = (cls, text, label) => {
      const a = document.createElement(cls === 'tdb-dock-mode' ? 'button' : 'a');
      a.className = 'tdb-dock-btn ' + cls;
      const icon = document.createElement('span'); icon.className = 'tdb-dock-icon'; icon.textContent = text;
      const words = document.createElement('span'); words.className = 'tdb-dock-text';
      const small = document.createElement('small'), name = document.createElement('span');
      name.textContent = label; words.append(small, name); a.append(icon, words);
      a.setAttribute('aria-label', label); a.title = label;
      if(a.tagName === 'BUTTON') a.type = 'button'; else a.setAttribute('aria-disabled', 'true');
      return a;
    };
    const prev = mk('tdb-dock-prev', '→', 'المحور السابق');
    const next = mk('tdb-dock-next', '←', 'المحور التالي');
    dock.appendChild(prev);
    if(hasVerses){
      const mode = mk('tdb-dock-mode', '📖', 'الآيات فقط');
      const apply = on => {
        document.body.classList.toggle('tdb-verses-only', on);
        mode.setAttribute('aria-pressed', on ? 'true' : 'false');
        const label = on ? 'إظهار التدبر والمعنى التفصيلي' : 'الآيات فقط: إخفاء التدبر والمعنى التفصيلي';
        mode.setAttribute('aria-label', label); mode.title = label;
        mode.querySelector('.tdb-dock-icon').textContent = on ? '📝' : '📖';
        mode.querySelector('.tdb-dock-text span').textContent = on ? 'إظهار الشرح' : 'الآيات فقط';
      };
      let on = false;
      try{ on = localStorage.getItem(VERSES_ONLY_KEY) === '1'; }catch(e){}
      apply(on);
      mode.addEventListener('click', ()=>{
        const anchor = [...document.querySelectorAll('.sub-block')].find(b => b.getBoundingClientRect().bottom > 80);
        on = !on; apply(on);
        try{ localStorage.setItem(VERSES_ONLY_KEY, on ? '1' : '0'); }catch(e){}
        if(anchor) anchor.scrollIntoView({ block: 'start' }); // يبقى القارئ عند الفقرة نفسها
      });
      dock.appendChild(mode);
    }
    if(document.querySelector('script[src*="tadabbur-toc.js"]')){
      const toc = mk('tdb-dock-toc', '☰', 'الفهرس');
      toc.setAttribute('role', 'button'); toc.removeAttribute('aria-disabled'); toc.href = '#';
      toc.addEventListener('click', e => { e.preventDefault(); const f = document.querySelector('.tocFab'); if(f) f.click(); });
      dock.appendChild(toc);
      document.body.classList.add('tdb-has-dock-toc');
    }
    dock.appendChild(next);
    document.body.appendChild(dock);
    const set = (a, page, word) => {
      if(!page) return;
      a.href = page.url; a.removeAttribute('aria-disabled');
      const label = word + ': ' + (page.other ? 'سورة ' + page.surah + ' — ' : '') + page.title;
      a.setAttribute('aria-label', label); a.title = label;
      a.querySelector('small').textContent = word + (page.other ? ' · سورة ' + page.surah : '');
      a.querySelector('.tdb-dock-text span').textContent = page.title;
    };
    /* موقع المحور في السورة: شرطة لكل صفحة */
    const steps = (here, k) => {
      const range = document.querySelector('header .range') || document.querySelector('header h1');
      if(!range || !here || here.length < 2 || document.querySelector('.tdb-steps')) return;
      const nav = document.createElement('nav');
      nav.className = 'tdb-steps'; nav.setAttribute('aria-label', 'محاور السورة');
      here.forEach((p, i) => {
        const x = document.createElement('a'); x.href = p.url; x.title = p.title; x.setAttribute('aria-label', p.title);
        if(i === k) x.setAttribute('aria-current', 'page');
        nav.appendChild(x);
      });
      range.after(nav);
    };
    neighbours().then(({ prev: p, next: n, here, k }) => {
      steps(here, k);
      set(prev, p, 'السابق'); set(next, n, 'التالي');
    }).catch(()=>{});
  }

  function initAnkiButton(){
    const main = document.querySelector('main');
    if(!main || !document.querySelector('.note-add-btn') || main.querySelector(':scope > .anki-export')) return;
    const box = document.createElement('div');
    box.className = 'anki-export';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'anki-export-btn';
    btn.textContent = '📥 بطاقات أنكي لهذا المحور';
    btn.setAttribute('aria-expanded', 'false');
    box.appendChild(btn);
    main.appendChild(box);
    btn.addEventListener('click', async ()=>{
      try{
        if(!window.TadabburAnki) await loadScript(SITE_ROOT + 'assets/anki-export.js');
        window.TadabburAnki.toggle(box, btn);
      }catch(e){
        alert('تعذر تحميل أداة البطاقات. تأكد من الاتصال وأعد المحاولة.');
      }
    });
  }

  async function initSheikhLayer(cloudPage){
    if(!document.querySelector('.note-add-btn')) return;
    try{
      await loadScript(SITE_ROOT + 'data/sheikh-notes/index.js');
      const surah = parseInt(SURAH_ID, 10);
      if(!(window.SHEIKH_NOTES_INDEX || []).includes(surah)) return;
      await Promise.all([
        loadScript(SITE_ROOT + 'data/tafsir-sources.js'),
        loadScript(SITE_ROOT + 'data/note-tags.js'),
        loadScript(SITE_ROOT + 'data/sheikh-notes/' + String(surah).padStart(3, '0') + '.js'),
        loadScript(SITE_ROOT + 'assets/sheikh-layer.js')
      ]);
      window.TadabburSheikhLayer.init({
        surah, mahwar: MAHWAR_ID, root: SITE_ROOT, cloudPage,
        persist, resolveState, sanitize,
        overridesKey: `quran-tadabbur-sheikh-ov-${SURAH_ID}-${MAHWAR_ID}`
      });
    }catch(e){
      console.error('تعذر تحميل ملاحظات الشيوخ:', e);
    }
  }

  /* ============================================
     1) نظام الهايلايت والشطب
     ============================================ */
  function initHighlightSystem(cloudPage){
    const content = document.querySelector('main');
    const menu = document.getElementById('selectionMenu');
    if(!content || !menu) return;

    let savedRange = null;

    const blocks = content.querySelectorAll('.field-value, .glossary-item');
    blocks.forEach((el, i)=>{ if(!el.dataset.hlId) el.dataset.hlId = 'b' + i; });

    function showMenuForRange(range){
      savedRange = range.cloneRange();
      const rect = range.getBoundingClientRect();
      if(rect.width === 0 && rect.height === 0) return;
      let x = rect.left + window.scrollX + rect.width/2 - menu.offsetWidth/2;
      let y = rect.bottom + window.scrollY + 10;
      x = Math.max(8, Math.min(x, window.scrollX + document.documentElement.clientWidth - menu.offsetWidth - 8));
      menu.style.left = x + 'px';
      menu.style.top = y + 'px';
      menu.classList.add('show');
      requestAnimationFrame(()=>{
        let x2 = rect.left + window.scrollX + rect.width/2 - menu.offsetWidth/2;
        x2 = Math.max(8, Math.min(x2, window.scrollX + document.documentElement.clientWidth - menu.offsetWidth - 8));
        menu.style.left = x2 + 'px';
      });
    }
    function hideMenu(){ menu.classList.remove('show'); }

    let selTimer = null;
    function checkSelection(){
      const sel = window.getSelection();
      if(!sel || sel.isCollapsed || sel.rangeCount === 0){ hideMenu(); return; }
      const range = sel.getRangeAt(0);
      let anc = range.commonAncestorContainer;
      if(anc.nodeType === 3) anc = anc.parentElement;
      if(!content.contains(anc)){ hideMenu(); return; }
      if(anc.closest && anc.closest('.note-editable')){ hideMenu(); return; }
      if(sel.toString().trim().length === 0){ hideMenu(); return; }
      showMenuForRange(range);
    }
    document.addEventListener('selectionchange', ()=>{
      clearTimeout(selTimer);
      selTimer = setTimeout(checkSelection, 350);
    });

    ['mousedown','touchstart'].forEach(ev=>{
      menu.addEventListener(ev, (e)=>{ e.preventDefault(); }, {passive:false});
    });

    function getTextNodesInRange(range){
      let root = range.commonAncestorContainer;
      if(root.nodeType === 3) root = root.parentNode;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
      const nodes = [];
      let n;
      while((n = walker.nextNode())){
        if(!range.intersectsNode(n)) continue;
        if(n.textContent === '') continue;
        if(!content.contains(n)) continue;
        nodes.push(n);
      }
      return nodes;
    }

    function wrapRange(range, tagName, className){
      if(!range || range.collapsed) return;

      if(range.startContainer === range.endContainer && range.startContainer.nodeType === 3){
        try{
          const w = document.createElement(tagName);
          w.className = className;
          range.surroundContents(w);
          return;
        }catch(e){ /* fall through */ }
      }

      const nodes = getTextNodesInRange(range);
      if(nodes.length === 0) return;

      const last = nodes[nodes.length - 1];
      if(last === range.endContainer && range.endOffset < last.length){
        last.splitText(range.endOffset);
      }
      const first = nodes[0];
      if(first === range.startContainer && range.startOffset > 0){
        nodes[0] = first.splitText(range.startOffset);
      }

      nodes.forEach(node=>{
        if(node.textContent === '') return;
        const p = node.parentElement;
        if(p && p.tagName.toLowerCase() === tagName && p.className === className) return;
        const w = document.createElement(tagName);
        w.className = className;
        node.parentNode.insertBefore(w, node);
        w.appendChild(node);
      });
    }

    function unwrapNode(node){
      const parent = node.parentNode;
      while(node.firstChild) parent.insertBefore(node.firstChild, node);
      parent.removeChild(node);
      parent.normalize();
    }

    function removeFormattingInRange(range){
      if(!range) return;
      const marks = content.querySelectorAll('mark, del');
      let removed = false;
      marks.forEach(m=>{
        if(range.intersectsNode(m)){ unwrapNode(m); removed = true; }
      });
      if(!removed){
        let node = range.commonAncestorContainer;
        if(node.nodeType === 3) node = node.parentElement;
        const target = node && node.closest ? node.closest('mark, del') : null;
        if(target) unwrapNode(target);
      }
    }

    menu.addEventListener('click', (e)=>{
      const btn = e.target.closest('button');
      if(!btn || !savedRange) return;
      const action = btn.dataset.action;

      if(action === 'strike'){
        wrapRange(savedRange, 'del', 'hl-strike');
      } else if(action === 'remove'){
        removeFormattingInRange(savedRange);
      } else if(action && action.startsWith('hl-')){
        wrapRange(savedRange, 'mark', action);
      }

      const sel = window.getSelection();
      if(sel) sel.removeAllRanges();
      savedRange = null;
      hideMenu();
      saveHighlights();
    });

    document.addEventListener('mousedown', (e)=>{
      if(!menu.contains(e.target)) hideMenu();
    });

    /* البلوك الذي فيه محرر ملاحظات يحتوي واجهة متغيّرة (قائمة الملاحظات، خانة الهاشتاجات،
       نوافذ الألوان، طبقة الشيوخ). حفظ innerHTML كاملًا كان يخزّن ~100KB للمعنى التفصيلي،
       ويكرّر خانة الهاشتاجات ونافذة الألوان مع كل إعادة تحميل. لذلك يُحفظ فيه نص الآيات وحده:
       { v:2, u:{ رقم الآية داخل البلوك: innerHTML } }، وتبقى البلوكات الأخرى على صيغتها القديمة. */
    function hasNoteUI(el){ return !!el.querySelector('.note-editor'); }
    function unitsOf(el){ return [...el.querySelectorAll('.tafsir-ayah')]; }

    /* بلوك نص الآيات يحمل معاني المفردات (.wq) داخله. حفظه كـ innerHTML كان يعيد معاني قديمة
       فوق نسخة أحدث من الصفحة بعد إضافة معانٍ جديدة. لذلك يُحفظ فيه موضع كل تظليل في النص:
       { v:3, n: طول النص, r:[[بداية, نهاية, الوسم, الصنف], …] } ويُعاد رسمه فوق الصفحة الحالية. */
    function isVerseBlock(el){ return el.classList.contains('verses-text'); }
    function rangesOf(root){
      const out = [];
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
      let pos = 0, n;
      while((n = walker.nextNode())){
        const len = n.textContent.length;
        let m = n.parentNode;
        while(m && m !== root && !(m.tagName && /^(MARK|DEL)$/.test(m.tagName))) m = m.parentNode;
        if(m && m !== root && len){
          const tag = m.tagName.toLowerCase(), cls = m.className || '';
          const last = out[out.length-1];
          if(last && last[1] === pos && last[2] === tag && last[3] === cls) last[1] = pos + len;
          else out.push([pos, pos + len, tag, cls]);
        }
        pos += len;
      }
      return out;
    }
    function pointAt(root, offset){
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
      let pos = 0, n, last = null;
      while((n = walker.nextNode())){
        const len = n.textContent.length;
        if(offset <= pos + len && len) return [n, offset - pos];
        pos += len; last = n;
      }
      return last ? [last, last.textContent.length] : null;
    }
    function applyRanges(el, ranges){
      (ranges || []).forEach(([a, b, tag, cls])=>{
        if(!(a >= 0 && b > a && b <= el.textContent.length) || !/^(mark|del)$/.test(tag)) return;
        const s = pointAt(el, a), e = pointAt(el, b);
        if(!s || !e) return;
        try{
          const r = document.createRange();
          r.setStart(s[0], s[1]); r.setEnd(e[0], e[1]);
          wrapRange(r, tag, String(cls || '').replace(/[^\w -]/g, ''));
        }catch(err){ /* موضع لا يناسب النص الحالي: يُترك */ }
      });
    }

    function saveHighlights(){
      const data = {};
      blocks.forEach(el=>{
        if(!el.querySelector('mark, del')) return;
        if(isVerseBlock(el)){
          data[el.dataset.hlId] = { v:3, n: el.textContent.length, r: rangesOf(el) };
        } else if(hasNoteUI(el)){
          const u = {};
          unitsOf(el).forEach((unit, i)=>{ if(unit.querySelector('mark, del')) u[i] = unit.innerHTML; });
          if(Object.keys(u).length) data[el.dataset.hlId] = { v:2, u };
        } else {
          data[el.dataset.hlId] = el.innerHTML;
        }
      });
      persist(STORAGE_KEY, 'highlights', data);
    }

    function applyUnits(el, saved){
      const units = unitsOf(el);
      Object.entries(saved || {}).forEach(([i, html])=>{ if(units[i]) units[i].innerHTML = fixTanween(html); });
    }

    function loadHighlights(){
      const data = resolveState(STORAGE_KEY, 'highlights', cloudPage) || {};
      let migrated = false;
      blocks.forEach(el=>{
        const saved = data[el.dataset.hlId];
        if(!saved) return;
        if(typeof saved === 'object' && saved.v === 2){ applyUnits(el, saved.u); return; }
        if(typeof saved === 'object' && saved.v === 3){ applyRanges(el, saved.r); return; }
        if(typeof saved !== 'string') return;
        if(isVerseBlock(el)){
          // صيغة قديمة: نأخذ مواضع التظليل وحدها ونرسمها فوق نص الآيات الحالي بمعانيه الأحدث
          const tpl = document.createElement('template');
          tpl.innerHTML = fixTanween(saved);
          if(tpl.content.textContent === el.textContent){
            applyRanges(el, rangesOf(tpl.content));
            migrated = true;
          } else {
            el.innerHTML = fixTanween(saved); // نص مختلف: نحافظ على تظليل صاحب الحساب كما كان
          }
        } else if(hasNoteUI(el)){
          // صيغة قديمة: نأخذ نص الآيات المظلَّل وحده ونترك واجهة الملاحظات الحالية كما هي
          const tpl = document.createElement('template');
          tpl.innerHTML = saved;
          const u = {};
          [...tpl.content.querySelectorAll('.tafsir-ayah')].forEach((unit, i)=>{ if(unit.querySelector('mark, del')) u[i] = unit.innerHTML; });
          applyUnits(el, u);
          migrated = true;
        } else {
          el.innerHTML = fixTanween(saved);
        }
      });
      if(migrated) saveHighlights(); // يحوّل السجل القديم المتضخم إلى الصيغة المختصرة
    }

    loadHighlights();
  }

  /* ============================================
     2) نظام الملاحظات (المعنى التفصيلي + التدبر)
     ============================================ */
  /* شريط أدوات المحرر حين لا يوجد في الصفحة محرر نأخذ منه القالب (وضع «المحرر فقط») — مطابق لشريط صفحات المحاور */
  function defaultToolbar(){
    const t = document.createElement('div');
    t.className = 'note-toolbar';
    t.innerHTML = '<button type="button" data-cmd="bold" title="غامق">B</button>' +
      '<button type="button" data-cmd="italic" title="مائل">I</button>' +
      '<button type="button" data-cmd="underline" title="تسطير">U</button>' +
      '<span class="toolbar-sep"></span>' +
      '<select data-cmd="fontSize" title="حجم الخط"><option value="2">صغير</option><option value="3" selected>عادي</option>' +
      '<option value="4">متوسط</option><option value="5">كبير</option><option value="6">كبير جداً</option></select>' +
      '<button type="button" class="color-trigger" data-cmd="foreColor" title="لون النص"><span class="color-swatch"></span></button>' +
      '<span class="toolbar-sep"></span>' +
      '<button type="button" class="hl-trigger" data-cmd="hilite" title="هايلايت">🖊️</button>' +
      '<span class="toolbar-sep"></span>' +
      '<button type="button" class="verse-add-btn" data-cmd="insertVerse" title="إضافة آية">📖 آية</button>' +
      '<span class="toolbar-sep"></span>' +
      '<button type="button" data-cmd="removeFormat" title="إزالة التنسيق">✕</button>';
    return t;
  }
  /* نافذة إدراج الآية (موجودة في صفحات المحاور، وتُنشأ في وضع «المحرر فقط») */
  const VERSE_MODAL_HTML = "<div class=\"verse-modal-overlay\" id=\"verseModalOverlay\">\n  <div class=\"verse-modal\">\n    <div class=\"verse-modal-header\">\n      <h3>➕ إضافة آية</h3>\n      <button class=\"verse-modal-close\" id=\"verseModalClose\">✕</button>\n    </div>\n    <div class=\"verse-tabs\">\n      <button class=\"verse-tab active\" data-tab=\"search\">🔍 بحث</button>\n      <button class=\"verse-tab\" data-tab=\"range\">📑 مجموعة آيات</button>\n    </div>\n\n    <div class=\"verse-tab-panel\" id=\"tabSearch\">\n      <div class=\"verse-search-box\">\n        <input type=\"text\" id=\"verseSearchInput\" placeholder=\"اكتب جزء من الآية، أو اسم السورة، أو 'البقرة 255'...\">\n        <div class=\"verse-search-hint\">مثال: \"الرحمن الرحيم\" أو \"البقرة 255\" أو \"يس\"</div>\n      </div>\n      <div class=\"verse-results\" id=\"verseResults\">\n        <div class=\"verse-no-results\">اكتب في الأعلى للبحث عن آية</div>\n      </div>\n    </div>\n\n    <div class=\"verse-tab-panel\" id=\"tabRange\" style=\"display:none;\">\n      <div class=\"verse-range-box\">\n        <select id=\"rangeSurahSelect\"></select>\n        <div class=\"verse-range-inputs\">\n          <div class=\"verse-range-field\">\n            <label>من آية</label>\n            <input type=\"number\" id=\"rangeFromInput\" min=\"1\" value=\"1\">\n          </div>\n          <div class=\"verse-range-field\">\n            <label>إلى آية</label>\n            <input type=\"number\" id=\"rangeToInput\" min=\"1\" value=\"1\">\n          </div>\n        </div>\n        <button class=\"verse-range-add-btn\" id=\"rangeAddBtn\">➕ إضافة المجموعة</button>\n        <div class=\"verse-range-preview\" id=\"rangePreview\"></div>\n      </div>\n    </div>\n  </div>\n</div>";

  function initNotesSystem(cloudPage){
    let notesData = resolveState(NOTES_KEY, 'notes', cloudPage) || {};
    // قالب شريط الأدوات قبل ربطه (لمحررات تُنشأ لاحقًا، مثل تعديل ملاحظات الشيوخ): الأزرار ذات data-cmd والفواصل وحدها
    const firstToolbar = document.querySelector('.note-editor .note-toolbar');
    const TOOLBAR_TEMPLATE = firstToolbar ? firstToolbar.cloneNode(true) : defaultToolbar();
    if(TOOLBAR_TEMPLATE){
      [...TOOLBAR_TEMPLATE.children].forEach(c => { if(!c.matches('button[data-cmd], select[data-cmd], .toolbar-sep')) c.remove(); });
      TOOLBAR_TEMPLATE.querySelectorAll('.active').forEach(b => b.classList.remove('active'));
    }

    // ---------- تطبيع البيانات القديمة: تحويل أي ملاحظة مخزّنة كنص خام لصيغة {html, done} ----------
    Object.keys(notesData).forEach(group=>{
      const items = notesData[group] || [];
      notesData[group] = items.map(entry=>{
        if(typeof entry === 'string') return { html: entry, done: false };
        return { ...entry, html: entry.html || '', done: !!entry.done };
      });
    });

    function saveNotes(){
      persist(NOTES_KEY, 'notes', notesData);
    }

    /* ---------- تعديل الترتيب يدوياً عبر كتابة رقم بجانب الملاحظة ---------- */
    function applyManualOrder(group, fromIdx, rawValue, total){
      let toIdx = parseInt(rawValue, 10);
      if(isNaN(toIdx)){
        renderGroup(group); // رجّع الرقم القديم لو الإدخال غير صالح
        return;
      }
      toIdx = Math.max(1, Math.min(total, toIdx)) - 1; // تحويل لأساس-صفر وتقييد داخل النطاق
      if(toIdx === fromIdx){
        renderGroup(group);
        return;
      }
      const items = notesData[group] || [];
      const [moved] = items.splice(fromIdx, 1);
      items.splice(toIdx, 0, moved);
      notesData[group] = items;
      saveNotes();
      renderGroup(group);
    }

    function renderGroup(group){
      document.querySelectorAll(`[data-note-group="${group}"].note-add-btn`).forEach(btn=>{
        const wrap = btn.closest('.ayah-note-block') || btn.closest('.field-value');
        const list = wrap.querySelector('.notes-list');
        const items = notesData[group] || [];
        list.innerHTML = '';
        items.forEach((entry, idx)=>{
          const item = document.createElement('div');
          item.className = 'note-item';
          item.dataset.idx = idx;
          if(entry.done) item.classList.add('note-done');

          const doneCheckbox = document.createElement('input');
          doneCheckbox.type = 'checkbox';
          doneCheckbox.className = 'note-done-checkbox';
          doneCheckbox.title = 'وضع علامة كملاحظة مكتملة/تمت مراجعتها';
          doneCheckbox.checked = !!entry.done;
          doneCheckbox.addEventListener('click', (e)=> e.stopPropagation());
          doneCheckbox.addEventListener('mousedown', (e)=> e.stopPropagation());
          doneCheckbox.addEventListener('change', ()=>{
            const arr = notesData[group] || [];
            if(arr[idx]){
              arr[idx].done = doneCheckbox.checked;
              saveNotes();
              item.classList.toggle('note-done', doneCheckbox.checked);
            }
          });
          item.appendChild(doneCheckbox);

          if(items.length > 1){
            const handle = document.createElement('span');
            handle.className = 'note-drag-handle';
            handle.title = 'اسحب لإعادة الترتيب';
            handle.textContent = '⠿';
            item.appendChild(handle);

            const orderInput = document.createElement('input');
            orderInput.type = 'number';
            orderInput.className = 'note-order-input';
            orderInput.title = 'رقم الترتيب — عدّله لنقل الملاحظة لمكان جديد';
            orderInput.min = '1';
            orderInput.max = String(items.length);
            orderInput.value = String(idx + 1);
            orderInput.addEventListener('click', (e)=> e.stopPropagation());
            orderInput.addEventListener('mousedown', (e)=> e.stopPropagation());
            orderInput.addEventListener('keydown', (e)=>{
              if(e.key === 'Enter'){ e.preventDefault(); orderInput.blur(); }
            });
            orderInput.addEventListener('change', ()=>{
              applyManualOrder(group, idx, orderInput.value, items.length);
            });
            item.appendChild(orderInput);
          }

          const p = document.createElement('div');
          p.className = 'note-text';
          p.innerHTML = fixTanween(entry.html);

          const actionsRow = document.createElement('div');
          actionsRow.className = 'note-item-actions';

          const editBtn = document.createElement('button');
          editBtn.className = 'note-edit-btn';
          editBtn.textContent = '✏️ تعديل';
          editBtn.addEventListener('click', ()=> openEditor(group, wrap, idx));

          const deleteBtn = document.createElement('button');
          deleteBtn.className = 'note-delete-btn';
          deleteBtn.textContent = '🗑️ حذف';
          deleteBtn.addEventListener('click', ()=> deleteNote(group, wrap, idx));

          actionsRow.appendChild(editBtn);
          actionsRow.appendChild(deleteBtn);
          item.appendChild(p);
          const tagsRow = document.createElement('div');
          tagsRow.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap';
          (entry.tags || []).forEach(tag => {
            const link = document.createElement('a');
            link.textContent = '#' + tag;
            link.href = SITE_ROOT + 'hashtags.html#' + encodeURIComponent(tag);
            tagsRow.appendChild(link);
          });
          item.appendChild(tagsRow);
          item.appendChild(actionsRow);
          list.appendChild(item);
        });

        if(items.length > 1) setupDragReorder(list, group);
      });
    }

    /* ---------- إعادة الترتيب بالسحب والإفلات (فأرة + لمس) ---------- */
    function setupDragReorder(list, group){
      let dragIdx = null;
      let dragItem = null;
      let placeholder = null;

      // ---------- التمرير التلقائي عند الاقتراب من حافة الشاشة أثناء السحب ----------
      const EDGE_ZONE = 70;       // px من حافة الشاشة يبدأ عندها السكرول
      const MAX_SCROLL_SPEED = 18; // أقصى سرعة سكرول (px لكل فريم)
      let lastClientX = 0, lastClientY = 0;
      let autoScrollRAF = null;

      function autoScrollTick(){
        if(!dragItem){ autoScrollRAF = null; return; }
        const vh = window.innerHeight;
        let dy = 0;
        if(lastClientY < EDGE_ZONE){
          dy = -MAX_SCROLL_SPEED * (1 - lastClientY / EDGE_ZONE);
        } else if(lastClientY > vh - EDGE_ZONE){
          dy = MAX_SCROLL_SPEED * (1 - (vh - lastClientY) / EDGE_ZONE);
        }
        if(dy !== 0){
          window.scrollBy(0, dy);
          // إعادة حساب موضع العنصر والـ placeholder بعد السكرول لأن fixed منسوب للشاشة
          moveDrag(lastClientX, lastClientY);
        }
        autoScrollRAF = requestAnimationFrame(autoScrollTick);
      }

      function startAutoScroll(){
        if(autoScrollRAF == null) autoScrollRAF = requestAnimationFrame(autoScrollTick);
      }
      function stopAutoScroll(){
        if(autoScrollRAF != null){ cancelAnimationFrame(autoScrollRAF); autoScrollRAF = null; }
      }

      function getItems(){ return [...list.querySelectorAll('.note-item')]; }

      function reorderData(fromIdx, toIdx){
        const items = notesData[group] || [];
        if(fromIdx === toIdx || fromIdx == null || toIdx == null) return;
        const [moved] = items.splice(fromIdx, 1);
        items.splice(toIdx, 0, moved);
        notesData[group] = items;
        saveNotes();
      }

      function startDrag(item, clientX, clientY){
        dragItem = item;
        dragIdx = parseInt(item.dataset.idx);
        item.classList.add('dragging');
        placeholder = document.createElement('div');
        placeholder.className = 'note-item-placeholder';
        placeholder.style.height = item.offsetHeight + 'px';
        item.after(placeholder);
        const rect = item.getBoundingClientRect();
        item.style.position = 'fixed';
        item.style.zIndex = '2000';
        item.style.width = rect.width + 'px';
        item.style.top = rect.top + 'px';
        item.style.left = rect.left + 'px';
        item.dataset.grabOffsetY = String(clientY - rect.top);
        lastClientX = clientX;
        lastClientY = clientY;
        startAutoScroll();
      }

      function moveDrag(clientX, clientY){
        if(!dragItem) return;
        lastClientX = clientX;
        lastClientY = clientY;
        const offsetY = parseFloat(dragItem.dataset.grabOffsetY) || 0;
        dragItem.style.top = (clientY - offsetY) + 'px';

        const below = document.elementFromPoint(clientX, clientY);
        const overItem = below ? below.closest('.note-item') : null;
        if(overItem && overItem !== dragItem && list.contains(overItem)){
          const overIdx = getItems().indexOf(overItem);
          const placeholderIdx = getItems().indexOf(placeholder);
          if(overIdx < placeholderIdx) overItem.before(placeholder);
          else overItem.after(placeholder);
        }
      }

      function endDrag(){
        if(!dragItem) return;
        stopAutoScroll();
        dragItem.style.position = '';
        dragItem.style.zIndex = '';
        dragItem.style.top = '';
        dragItem.style.left = '';
        dragItem.style.width = '';
        delete dragItem.dataset.grabOffsetY;
        dragItem.classList.remove('dragging');

        const toIdx = placeholder ? getItems().indexOf(placeholder) : dragIdx;
        placeholder && placeholder.remove();
        reorderData(dragIdx, toIdx);
        renderGroup(group);
        dragItem = null;
        placeholder = null;
        dragIdx = null;
      }

      list.querySelectorAll('.note-item').forEach(item=>{
        const handle = item.querySelector('.note-drag-handle');
        if(!handle) return;

        // ---------- سحب بالفأرة/تراكباد (Desktop) — مبني يدوياً بدل HTML5 Drag API ----------
        // (تفادياً لتجمد التمرير في الصفحة أثناء السحب الذي تسببه واجهة السحب الأصلية في بعض المتصفحات)
        handle.addEventListener('mousedown', (e)=>{
          e.preventDefault();
          startDrag(item, e.clientX, e.clientY);

          function onMouseMove(ev){ moveDrag(ev.clientX, ev.clientY); }
          function onMouseUp(){
            document.removeEventListener('mousemove', onMouseMove);
            document.removeEventListener('mouseup', onMouseUp);
            endDrag();
          }
          document.addEventListener('mousemove', onMouseMove);
          document.addEventListener('mouseup', onMouseUp);
        });

        // ---------- سحب باللمس (Mobile) — عبر مقبض السحب فقط ----------
        handle.addEventListener('touchstart', (e)=>{
          const touch = e.touches[0];
          startDrag(item, touch.clientX, touch.clientY);
        }, { passive:true });

        handle.addEventListener('touchmove', (e)=>{
          if(!dragItem) return;
          e.preventDefault();
          const touch = e.touches[0];
          moveDrag(touch.clientX, touch.clientY);
        }, { passive:false });

        handle.addEventListener('touchend', endDrag);
      });
    }

    function deleteNote(group, wrap, idx){
      const items = notesData[group] || [];
      const preview = (items[idx] ? items[idx].html : '').replace(/<[^>]*>/g, '').trim();
      const shortPreview = preview.length > 40 ? preview.slice(0, 40) + '...' : preview;
      const confirmed = confirm(`هل تريد حذف هذه الفقرة؟\n\n"${shortPreview}"\n\nلا يمكن التراجع بعد الحذف.`);
      if(!confirmed) return;
      items.splice(idx, 1);
      notesData[group] = items;
      saveNotes();
      renderGroup(group);
    }

    function openEditor(group, wrap, editIndex){
      const editor = wrap.querySelector('.note-editor');
      const editable = editor.querySelector('.note-editable');
      const items = notesData[group] || [];
      editable.innerHTML = (editIndex !== undefined && editIndex !== null) ? (items[editIndex] ? fixTanween(items[editIndex].html) : '') : '';
      editor.querySelector('.note-tags-input').value = editIndex != null ? (items[editIndex]?.tags || []).map(tag => '#' + tag).join(' ') : '';
      editor.dataset.editIndex = (editIndex !== undefined && editIndex !== null) ? editIndex : '';
      editor.classList.add('open');
      editable.focus();
    }

    function closeEditor(wrap){
      const editor = wrap.querySelector('.note-editor');
      editor.classList.remove('open');
      editor.querySelector('.note-editable').innerHTML = '';
      editor.dataset.editIndex = '';
    }

    document.querySelectorAll('.note-add-btn').forEach(btn=>{
      btn.addEventListener('click', ()=>{
        const wrap = btn.closest('.ayah-note-block') || btn.closest('.field-value');
        openEditor(btn.dataset.noteGroup, wrap, null);
      });
    });

    const GDOCS_COLORS = [
      ['#ffffff','#f3f3f3','#efefef','#d9d9d9','#cccccc','#b7b7b7','#999999','#666666','#434343','#000000'],
      ['#f4cccc','#fce5cd','#fff2cc','#d9ead3','#d0e0e3','#c9daf8','#cfe2f3','#d9d2e9','#ead1dc','#ffffff'],
      ['#ea9999','#f9cb9c','#ffe599','#b6d7a8','#a2c4c9','#a4c2f4','#9fc5e8','#b4a7d6','#d5a6bd','#e6e6e6'],
      ['#e06666','#f6b26b','#ffd966','#93c47d','#76a5af','#6d9eeb','#6fa8dc','#8e7cc3','#c27ba0','#cccccc'],
      ['#cc0000','#e69138','#f1c232','#6aa84f','#45818e','#3c78d8','#3d85c6','#674ea7','#a64d79','#999999'],
      ['#990000','#b45f06','#bf9000','#38761d','#134f5c','#1155cc','#0b5394','#351c75','#741b47','#666666'],
      ['#660000','#783f04','#7f6000','#274e13','#0c343d','#1c4587','#073763','#20124d','#4c1130','#000000']
    ];

    function buildColorPopup(){
      const popup = document.createElement('div');
      popup.className = 'color-popup';
      const grid = document.createElement('div');
      grid.className = 'color-grid';
      GDOCS_COLORS.forEach(row=>{
        row.forEach(hex=>{
          const sw = document.createElement('button');
          sw.type = 'button';
          sw.className = 'swatch';
          sw.style.background = hex;
          sw.dataset.color = hex;
          sw.title = hex;
          grid.appendChild(sw);
        });
      });
      popup.appendChild(grid);

      const footer = document.createElement('div');
      footer.className = 'color-popup-footer';

      const dropperBtn = document.createElement('button');
      dropperBtn.type = 'button';
      dropperBtn.className = 'dropper-btn';
      dropperBtn.title = 'قطّارة الألوان — اختر لون من أي مكان في الشاشة';
      dropperBtn.textContent = '💧';
      footer.appendChild(dropperBtn);

      const customBtn = document.createElement('button');
      customBtn.type = 'button';
      customBtn.className = 'custom-btn';
      customBtn.title = 'افتح منتقي الألوان الكامل لاختيار أي لون آخر';
      customBtn.innerHTML = '+ لون آخر';
      const customInput = document.createElement('input');
      customInput.type = 'color';
      customInput.className = 'custom-color-input';
      footer.appendChild(customBtn);
      footer.appendChild(customInput);

      popup.appendChild(footer);
      return { popup, grid, dropperBtn, customBtn, customInput };
    }

    function setupColorPicker(triggerBtn, editable){
      const { popup, grid, dropperBtn, customBtn, customInput } = buildColorPopup();
      triggerBtn.parentElement.style.position = 'relative';
      triggerBtn.parentElement.appendChild(popup);
      const swatch = triggerBtn.querySelector('.color-swatch');
      let savedSel = null;

      function saveSelection(){
        const sel = window.getSelection();
        if(sel && sel.rangeCount > 0){
          const r = sel.getRangeAt(0);
          if(editable.contains(r.commonAncestorContainer)) savedSel = r.cloneRange();
        }
      }
      editable.addEventListener('mouseup', saveSelection);
      editable.addEventListener('keyup', saveSelection);

      function applyColor(hex){
        editable.focus();
        const sel = window.getSelection();
        sel.removeAllRanges();
        if(savedSel) sel.addRange(savedSel);
        try{ document.execCommand('styleWithCSS', false, true); }catch(e){}
        const ok = document.execCommand('foreColor', false, hex);
        if(!ok || !savedSel || savedSel.collapsed){
          if(savedSel && !savedSel.collapsed){
            try{
              const span = document.createElement('span');
              span.style.color = hex;
              savedSel.surroundContents(span);
            }catch(e){}
          }
        }
        if(swatch) swatch.style.background = hex;
        popup.classList.remove('open');
      }

      triggerBtn.addEventListener('mousedown', (e)=>{ e.preventDefault(); saveSelection(); });
      triggerBtn.addEventListener('click', (e)=>{
        e.stopPropagation();
        document.querySelectorAll('.color-popup.open').forEach(p=>{ if(p!==popup) p.classList.remove('open'); });
        popup.classList.toggle('open');
      });

      grid.addEventListener('mousedown', (e)=> e.preventDefault());
      grid.addEventListener('click', (e)=>{
        const sw = e.target.closest('.swatch');
        if(!sw) return;
        applyColor(sw.dataset.color);
      });

      dropperBtn.addEventListener('mousedown', (e)=> e.preventDefault());
      dropperBtn.addEventListener('click', async ()=>{
        if(!window.EyeDropper){
          alert('قطّارة الألوان غير مدعومة في هذا المتصفح، جرّب Chrome أو Edge.');
          return;
        }
        try{
          const result = await new EyeDropper().open();
          applyColor(result.sRGBHex);
        }catch(e){ /* المستخدم ألغى الاختيار */ }
      });

      customBtn.addEventListener('mousedown', (e)=> e.preventDefault());
      customBtn.addEventListener('click', ()=> customInput.click());
      customInput.addEventListener('input', ()=> applyColor(customInput.value));

      document.addEventListener('mousedown', (e)=>{
        if(!popup.contains(e.target) && e.target !== triggerBtn && !triggerBtn.contains(e.target)){
          popup.classList.remove('open');
        }
      });
    }

    const HL_COLORS = [
      {hex:'#fde68a', label:'أصفر'},
      {hex:'#bbf7d0', label:'أخضر'},
      {hex:'#fbcfe8', label:'وردي'},
      {hex:'#bfdbfe', label:'أزرق'}
    ];

    function setupHighlightPicker(triggerBtn, editable){
      const popup = document.createElement('div');
      popup.className = 'hl-popup';
      HL_COLORS.forEach(c=>{
        const sw = document.createElement('button');
        sw.type = 'button';
        sw.className = 'hl-swatch';
        sw.style.background = c.hex;
        sw.title = c.label;
        sw.dataset.color = c.hex;
        popup.appendChild(sw);
      });
      const noneBtn = document.createElement('button');
      noneBtn.type = 'button';
      noneBtn.className = 'hl-none';
      noneBtn.title = 'إزالة الهايلايت';
      noneBtn.textContent = '✕';
      popup.appendChild(noneBtn);

      triggerBtn.parentElement.style.position = 'relative';
      triggerBtn.parentElement.appendChild(popup);

      let savedSel = null;
      function saveSelection(){
        const sel = window.getSelection();
        if(sel && sel.rangeCount > 0){
          const r = sel.getRangeAt(0);
          if(editable.contains(r.commonAncestorContainer)) savedSel = r.cloneRange();
        }
      }
      editable.addEventListener('mouseup', saveSelection);
      editable.addEventListener('keyup', saveSelection);

      function applyHighlight(hex){
        editable.focus();
        const sel = window.getSelection();
        sel.removeAllRanges();
        if(savedSel) sel.addRange(savedSel);
        try{ document.execCommand('styleWithCSS', false, true); }catch(e){}
        const cmd = document.queryCommandSupported && document.queryCommandSupported('hiliteColor') ? 'hiliteColor' : 'backColor';
        const ok = document.execCommand(cmd, false, hex || 'transparent');
        if((!ok || !savedSel || savedSel.collapsed) && savedSel && !savedSel.collapsed && hex){
          try{
            const span = document.createElement('span');
            span.style.backgroundColor = hex;
            savedSel.surroundContents(span);
          }catch(e){}
        }
        popup.classList.remove('open');
      }

      triggerBtn.addEventListener('mousedown', (e)=>{ e.preventDefault(); saveSelection(); });
      triggerBtn.addEventListener('click', (e)=>{
        e.stopPropagation();
        document.querySelectorAll('.hl-popup.open, .color-popup.open').forEach(p=>{ if(p!==popup) p.classList.remove('open'); });
        popup.classList.toggle('open');
      });

      popup.addEventListener('mousedown', (e)=> e.preventDefault());
      popup.addEventListener('click', (e)=>{
        const sw = e.target.closest('.hl-swatch');
        if(sw){ applyHighlight(sw.dataset.color); return; }
        if(e.target.closest('.hl-none')){ applyHighlight(null); }
      });

      document.addEventListener('mousedown', (e)=>{
        if(!popup.contains(e.target) && e.target !== triggerBtn && !triggerBtn.contains(e.target)){
          popup.classList.remove('open');
        }
      });
    }

    /* ربط محرر ملاحظة: الهاشتاجات واقتراحاتها، وأزرار التنسيق والحجم واللون والهايلايت.
       مشترك بين محررات ملاحظاتك ومحرر تعديل ملاحظات الشيوخ (createNoteEditor) */
    function wireEditor(editor){
      const editable = editor.querySelector('.note-editable');
      const tagsLabel = document.createElement('label');
      tagsLabel.className = 'note-tags-label';
      tagsLabel.textContent = 'الهاشتاجات ';
      const tagsInput = document.createElement('input');
      tagsInput.className = 'note-tags-input';
      tagsInput.type = 'text';
      tagsInput.placeholder = '#الصبر #الصلاة (افصل بمسافة)';
      tagsInput.setAttribute('autocomplete', 'off');
      tagsLabel.appendChild(tagsInput);
      editable.after(tagsLabel);
      attachTagSuggestions(tagsInput);
      const toolbar = editor.querySelector('.note-toolbar');

      const stateBtns = toolbar.querySelectorAll('button[data-cmd="bold"], button[data-cmd="italic"], button[data-cmd="underline"]');
      function refreshToolbarState(){
        stateBtns.forEach(b=>{
          try{ b.classList.toggle('active', document.queryCommandState(b.dataset.cmd)); }catch(e){}
        });
      }

      if(!toolbar.querySelector('[data-cmd="resetSizeHighlight"]')){
        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.dataset.cmd = 'resetSizeHighlight';
        resetBtn.title = 'حجم عادي + إزالة الهايلايت (بدون تغيير اللون)';
        resetBtn.textContent = '🧹';
        const removeBtn = toolbar.querySelector('button[data-cmd="removeFormat"]');
        if(removeBtn) removeBtn.insertAdjacentElement('beforebegin', resetBtn);
        else toolbar.appendChild(resetBtn);
      }

      toolbar.querySelectorAll('button[data-cmd]').forEach(tBtn=>{
        tBtn.addEventListener('mousedown', (e)=> e.preventDefault());
        tBtn.addEventListener('click', ()=>{
          editable.focus();
          if(tBtn.dataset.cmd === 'resetSizeHighlight'){
            try{ document.execCommand('styleWithCSS', false, true); }catch(e){}
            document.execCommand('fontSize', false, '3');
            const hlCmd = document.queryCommandSupported && document.queryCommandSupported('hiliteColor') ? 'hiliteColor' : 'backColor';
            document.execCommand(hlCmd, false, 'transparent');
            refreshToolbarState();
            return;
          }
          document.execCommand(tBtn.dataset.cmd, false, null);
          refreshToolbarState();
        });
      });
      editable.addEventListener('keyup', refreshToolbarState);
      editable.addEventListener('mouseup', refreshToolbarState);
      editable.addEventListener('focus', refreshToolbarState);

      const sizeSelect = toolbar.querySelector('select[data-cmd="fontSize"]');
      if(sizeSelect){
        sizeSelect.addEventListener('mousedown', (e)=> e.stopPropagation());
        sizeSelect.addEventListener('change', ()=>{
          editable.focus();
          document.execCommand('fontSize', false, sizeSelect.value);
        });
      }

      const colorBtn = toolbar.querySelector('.color-trigger');
      if(colorBtn){
        setupColorPicker(colorBtn, editable);
      }

      const hlBtn = toolbar.querySelector('.hl-trigger');
      if(hlBtn){
        setupHighlightPicker(hlBtn, editable);
      }
      return { editable, tagsInput };
    }

    document.querySelectorAll('.note-editor').forEach(editor=>{
      const wrap = editor.closest('.ayah-note-block') || editor.closest('.field-value');
      const group = wrap.querySelector('.note-add-btn').dataset.noteGroup;
      const { editable, tagsInput } = wireEditor(editor);
      const saveBtn = editor.querySelector('.note-save-btn');
      const cancelBtn = editor.querySelector('.note-cancel-btn');

      saveBtn.addEventListener('click', ()=>{
        sanitize(editable);
        const html = editable.innerHTML.trim();
        const text = editable.textContent.trim();
        if(!text) return;
        if(!notesData[group]) notesData[group] = [];
        const tags = cleanTags(tagsInput.value);
        const idx = editor.dataset.editIndex;
        if(idx !== '' && idx !== undefined){
          const existing = notesData[group][parseInt(idx)];
          notesData[group][parseInt(idx)] = { ...existing, id: (existing && existing.id) || newNoteId(), html, tags, done: existing ? !!existing.done : false };
        } else {
          notesData[group].push({ id: newNoteId(), html, tags, done: false });
        }
        saveNotes();
        renderGroup(group);
        closeEditor(wrap);
      });

      cancelBtn.addEventListener('click', ()=> closeEditor(wrap));
    });

    document.querySelectorAll('.note-add-btn').forEach(btn=> renderGroup(btn.dataset.noteGroup));

    /* محرر جديد بنفس أدوات ملاحظاتك (طبقة الشيوخ تستعمله للتعديل):
       يُرجع { editor, editable, tagsInput, saveBtn, cancelBtn }، والحفظ والإلغاء على المستدعي */
    function createNoteEditor(opts){
      opts = opts || {};
      if(!TOOLBAR_TEMPLATE) return null;
      const editor = document.createElement('div');
      editor.className = 'note-editor open' + (opts.className ? ' ' + opts.className : '');
      const toolbar = TOOLBAR_TEMPLATE.cloneNode(true);
      const editable = document.createElement('div');
      editable.className = 'note-editable';
      editable.contentEditable = 'true';
      editable.setAttribute('role', 'textbox');
      editable.setAttribute('aria-multiline', 'true');
      if(opts.placeholder) editable.dataset.placeholder = opts.placeholder;
      const actions = document.createElement('div');
      actions.className = 'note-editor-actions';
      const saveBtn = document.createElement('button');
      saveBtn.type = 'button'; saveBtn.className = 'note-save-btn'; saveBtn.textContent = opts.saveLabel || 'حفظ';
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button'; cancelBtn.className = 'note-cancel-btn'; cancelBtn.textContent = 'إلغاء';
      actions.append(saveBtn, cancelBtn);
      editor.append(toolbar, editable, actions);
      const { tagsInput } = wireEditor(editor);
      if(opts.html) editable.innerHTML = fixTanween(String(opts.html));
      tagsInput.value = (opts.tags || []).map(tag => '#' + tag).join(' ');
      const E = window.TadabburEngine || {};
      if(E.attachVerseInsert) E.attachVerseInsert(editor);
      if(window.TadabburNoteTools && window.TadabburNoteTools.attach) window.TadabburNoteTools.attach(editor);
      return { editor, editable, tagsInput, saveBtn, cancelBtn };
    }
    window.TadabburEngine = Object.assign(window.TadabburEngine || {}, { createNoteEditor });

    // لبطاقات أنكي: الملاحظات الحالية، وإعطاء معرّف ثابت لما ليس له معرّف (حتى لا تتكرر البطاقة عند إعادة الاستيراد)
    window.TadabburEngine = Object.assign(window.TadabburEngine || {}, {
      getNotes: ()=> notesData,
      ensureNoteIds(){
        let changed = false;
        Object.values(notesData).forEach(items => (items || []).forEach(entry => {
          if(entry && !entry.id){ entry.id = newNoteId(); changed = true; }
        }));
        if(changed) saveNotes();
        return changed;
      }
    });
  }

  /* ============================================
     3) نافذة البحث عن الآيات وإدراجها
     ============================================ */
  function initVerseModal(){
    if(typeof QURAN_DATA === 'undefined'){
      console.error('ملف quran-data.js غير محمّل');
      return;
    }

    const overlay = document.getElementById('verseModalOverlay');
    if(!overlay) return;
    const closeBtn = document.getElementById('verseModalClose');
    const searchInput = document.getElementById('verseSearchInput');
    const resultsBox = document.getElementById('verseResults');

    function normalize(text){
      return text
        .replace(/[\u0610-\u061A\u064B-\u065F\u06D6-\u06ED\u0670\u08F0-\u08F2]/g, '')
        .replace(/[إأآٱا]/g, 'ا')
        .replace(/ى/g, 'ي')
        .replace(/ة/g, 'ه')
        .replace(/ؤ/g, 'و')
        .replace(/ئ/g, 'ي')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();
    }

    const normalizedSurahNames = QURAN_DATA.map(s => normalize(s.name));

    function tryParseReference(query){
      const parts = query.trim().split(/\s+/);
      if(parts.length < 2) return null;
      const lastPart = parts[parts.length - 1];
      const ayahNum = parseInt(lastPart);
      if(isNaN(ayahNum)) return null;
      const surahQuery = normalize(parts.slice(0, -1).join(' '));
      if(!surahQuery) return null;

      for(let i = 0; i < QURAN_DATA.length; i++){
        if(normalizedSurahNames[i].includes(surahQuery) || surahQuery.includes(normalizedSurahNames[i])){
          const surah = QURAN_DATA[i];
          if(ayahNum >= 1 && ayahNum <= surah.verses.length){
            return { surahIndex: i, ayahIndex: ayahNum - 1 };
          }
        }
      }
      return null;
    }

    function searchByText(query, limit){
      const nq = normalize(query);
      if(nq.length < 2) return [];
      const results = [];
      for(let si = 0; si < QURAN_DATA.length && results.length < limit; si++){
        const surah = QURAN_DATA[si];
        for(let vi = 0; vi < surah.verses.length; vi++){
          const verseText = surah.verses[vi];
          if(normalize(verseText).includes(nq)){
            results.push({ surahIndex: si, ayahIndex: vi });
            if(results.length >= limit) break;
          }
        }
      }
      return results;
    }

    function renderResults(refs, query){
      resultsBox.innerHTML = '';
      if(refs.length === 0){
        resultsBox.innerHTML = '<div class="verse-no-results">لا توجد نتائج مطابقة</div>';
        return;
      }
      refs.forEach(ref=>{
        const surah = QURAN_DATA[ref.surahIndex];
        const verseText = surah.verses[ref.ayahIndex];
        const item = document.createElement('div');
        item.className = 'verse-result-item';
        const refLabel = document.createElement('div');
        refLabel.className = 'verse-result-ref';
        refLabel.textContent = `سورة ${surah.name} — آية ${ref.ayahIndex + 1}`;
        const textLabel = document.createElement('div');
        textLabel.className = 'verse-result-text';
        textLabel.textContent = `﴿${verseText}﴾`;
        item.appendChild(refLabel);
        item.appendChild(textLabel);
        item.addEventListener('click', ()=> insertVerse(surah, ref.ayahIndex));
        resultsBox.appendChild(item);
      });
    }

    function runSearch(query){
      if(!query || query.trim().length === 0){
        resultsBox.innerHTML = '<div class="verse-no-results">اكتب في الأعلى للبحث عن آية</div>';
        return;
      }
      const ref = tryParseReference(query);
      if(ref){
        renderResults([ref], query);
        return;
      }
      const results = searchByText(query, 30);
      renderResults(results, query);
    }

    let searchTimer = null;
    searchInput.addEventListener('input', ()=>{
      clearTimeout(searchTimer);
      searchTimer = setTimeout(()=> runSearch(searchInput.value), 200);
    });

    let activeEditable = null;
    let savedInsertRange = null;

    function insertVerses(refs){
      if(!activeEditable || refs.length === 0) return;

      let combinedText = '';
      refs.forEach(ref=>{
        const surah = QURAN_DATA[ref.surahIndex];
        combinedText += `﴿${surah.verses[ref.ayahIndex]}﴾ `;
      });

      let refLabel;
      if(refs.length === 1){
        const surah = QURAN_DATA[refs[0].surahIndex];
        refLabel = `(سورة ${surah.name} — آية ${refs[0].ayahIndex + 1}) `;
      } else {
        const firstSurah = QURAN_DATA[refs[0].surahIndex];
        const lastSurah = QURAN_DATA[refs[refs.length-1].surahIndex];
        if(firstSurah.id === lastSurah.id){
          refLabel = `(سورة ${firstSurah.name} — الآيات ${refs[0].ayahIndex + 1}-${refs[refs.length-1].ayahIndex + 1}) `;
        } else {
          refLabel = `(من سورة ${firstSurah.name} آية ${refs[0].ayahIndex + 1} إلى سورة ${lastSurah.name} آية ${refs[refs.length-1].ayahIndex + 1}) `;
        }
      }

      const wrapper = document.createElement('span');
      wrapper.className = 'inserted-verse';
      wrapper.textContent = combinedText;

      const refSpan = document.createElement('span');
      refSpan.className = 'iv-ref';
      refSpan.textContent = refLabel;
      wrapper.appendChild(refSpan);

      activeEditable.focus();
      const sel = window.getSelection();
      sel.removeAllRanges();

      if(savedInsertRange && activeEditable.contains(savedInsertRange.startContainer)){
        sel.addRange(savedInsertRange);
        const range = sel.getRangeAt(0);
        range.deleteContents();
        range.insertNode(wrapper);
        range.setStartAfter(wrapper);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
      } else {
        activeEditable.appendChild(wrapper);
        const range = document.createRange();
        range.setStartAfter(wrapper);
        range.collapse(true);
        sel.addRange(range);
      }

      closeModal();
    }

    function insertVerse(surah, ayahIndex){
      insertVerses([{ surahIndex: QURAN_DATA.indexOf(surah), ayahIndex }]);
    }

    function openModal(editable){
      activeEditable = editable;
      const sel = window.getSelection();
      if(sel && sel.rangeCount > 0 && editable.contains(sel.getRangeAt(0).startContainer)){
        savedInsertRange = sel.getRangeAt(0).cloneRange();
      } else {
        savedInsertRange = null;
      }
      overlay.classList.add('open');
      searchInput.value = '';
      resultsBox.innerHTML = '<div class="verse-no-results">اكتب في الأعلى للبحث عن آية</div>';
      document.querySelector('.verse-tab[data-tab="search"]').click();
      setTimeout(()=> searchInput.focus(), 50);
    }

    function closeModal(){
      overlay.classList.remove('open');
      activeEditable = null;
    }

    closeBtn.addEventListener('click', closeModal);
    overlay.addEventListener('click', (e)=>{ if(e.target === overlay) closeModal(); });
    document.addEventListener('keydown', (e)=>{ if(e.key === 'Escape' && overlay.classList.contains('open')) closeModal(); });

    const tabSearchBtn = document.querySelector('.verse-tab[data-tab="search"]');
    const tabRangeBtn = document.querySelector('.verse-tab[data-tab="range"]');
    const tabSearchPanel = document.getElementById('tabSearch');
    const tabRangePanel = document.getElementById('tabRange');

    tabSearchBtn.addEventListener('click', ()=>{
      tabSearchBtn.classList.add('active');
      tabRangeBtn.classList.remove('active');
      tabSearchPanel.style.display = 'flex';
      tabRangePanel.style.display = 'none';
      setTimeout(()=> searchInput.focus(), 50);
    });
    tabRangeBtn.addEventListener('click', ()=>{
      tabRangeBtn.classList.add('active');
      tabSearchBtn.classList.remove('active');
      tabRangePanel.style.display = 'flex';
      tabSearchPanel.style.display = 'none';
    });

    const rangeSurahSelect = document.getElementById('rangeSurahSelect');
    const rangeFromInput = document.getElementById('rangeFromInput');
    const rangeToInput = document.getElementById('rangeToInput');
    const rangeAddBtn = document.getElementById('rangeAddBtn');
    const rangePreview = document.getElementById('rangePreview');

    QURAN_DATA.forEach((surah, i)=>{
      const opt = document.createElement('option');
      opt.value = i;
      opt.textContent = `${surah.id}. ${surah.name} (${surah.verses.length} آية)`;
      rangeSurahSelect.appendChild(opt);
    });

    function updateRangePreview(){
      const si = parseInt(rangeSurahSelect.value);
      const surah = QURAN_DATA[si];
      const from = parseInt(rangeFromInput.value) || 1;
      const to = parseInt(rangeToInput.value) || 1;
      if(!surah || from < 1 || to < from || to > surah.verses.length){
        rangePreview.textContent = 'حدد مدى آيات صحيح داخل عدد آيات السورة';
        rangeAddBtn.disabled = true;
        return;
      }
      const count = to - from + 1;
      rangePreview.textContent = `سيتم إضافة ${count} آية من سورة ${surah.name} (من آية ${from} إلى آية ${to})`;
      rangeAddBtn.disabled = false;
    }

    rangeSurahSelect.addEventListener('change', ()=>{
      const si = parseInt(rangeSurahSelect.value);
      rangeFromInput.max = QURAN_DATA[si].verses.length;
      rangeToInput.max = QURAN_DATA[si].verses.length;
      updateRangePreview();
    });
    rangeFromInput.addEventListener('input', updateRangePreview);
    rangeToInput.addEventListener('input', updateRangePreview);
    updateRangePreview();

    rangeAddBtn.addEventListener('click', ()=>{
      const si = parseInt(rangeSurahSelect.value);
      const from = parseInt(rangeFromInput.value);
      const to = parseInt(rangeToInput.value);
      const refs = [];
      for(let ayah = from; ayah <= to; ayah++){
        refs.push({ surahIndex: si, ayahIndex: ayah - 1 });
      }
      insertVerses(refs);
    });

    function attachVerseButton(btn){
      btn.addEventListener('mousedown', (e)=> e.preventDefault());
      btn.addEventListener('click', ()=>{
        const toolbar = btn.closest('.note-toolbar');
        const editor = toolbar.closest('.note-editor');
        const editable = editor.querySelector('.note-editable');
        openModal(editable);
      });
    }
    document.querySelectorAll('.verse-add-btn').forEach(attachVerseButton);
    document.querySelectorAll('.note-editable').forEach(attachParenTrigger);
    // للمحررات التي تُنشأ بعد تحميل الصفحة (تعديل ملاحظات الشيوخ)
    window.TadabburEngine = Object.assign(window.TadabburEngine || {}, {
      attachVerseInsert(editor){
        editor.querySelectorAll('.verse-add-btn').forEach(attachVerseButton);
        editor.querySelectorAll('.note-editable').forEach(attachParenTrigger);
      }
    });

    function attachParenTrigger(editable){
      editable.addEventListener('keydown', (e)=>{
        if(e.key !== '(') return;
        const sel = window.getSelection();
        if(!sel || sel.rangeCount === 0) return;
        const range = sel.getRangeAt(0);
        const node = range.startContainer;
        const offset = range.startOffset;
        if(node.nodeType !== 3) return;
        const charBefore = node.textContent.charAt(offset - 1);
        if(charBefore !== '(') return;

        e.preventDefault();
        node.textContent = node.textContent.slice(0, offset - 1) + node.textContent.slice(offset);
        const newRange = document.createRange();
        newRange.setStart(node, offset - 1);
        newRange.collapse(true);
        sel.removeAllRanges();
        sel.addRange(newRange);

        openModal(editable);
      });
    }
  }

})();

// Shared note enhancements are loaded relative to this engine on every surah page.
(function () {
  if (window.__tadabburNoteToolsLoading) return;
  window.__tadabburNoteToolsLoading = true;
  const source = document.currentScript;
  if (!source || !source.src) return;
  const script = document.createElement('script');
  script.src = new URL('note-tools.js', source.src).href;
  document.head.appendChild(script);
})();

(function(){
  const source = [...document.scripts].find(s => /tadabbur-engine\.js(?:[?#]|$)/.test(s.src));
  if(!source || document.body.dataset.engine === 'editor') return;
  const link = document.createElement('a');
  link.href = new URL('../hashtags.html', source.src).href;
  link.textContent = '# الهاشتاجات';
  link.className = 'hashtags-fab';
  link.style.cssText = 'position:fixed;left:16px;bottom:18px;z-index:8400;background:#FBF8F1;color:#7C6329;padding:10px 14px;border:1px solid #A8863B;border-radius:24px;text-decoration:none';
  document.body.appendChild(link);
})();
