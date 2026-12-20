/* ============================================
   note-hashtags.js — صفحة الهاشتاجات
   تجمع ملاحظات المستخدم (محليًّا + سحابيًّا) وملاحظات الشيوخ بعد تعديلاته، بلا فهرس منفصل.

   - المطابقة بمفتاح موحّد (بلا تشكيل/تطويل، والألف والياء والتاء المربوطة موحّدة)،
     فلا يتفرّق الهاشتاج الواحد في صيغ؛ ويُعرض بأكثر صيغه استعمالًا.
   - إدارة الهاشتاج المختار: إعادة تسمية / دمج في هاشتاج آخر / إزالته من كل الملاحظات
     (ملاحظات المستخدم، وتعديلاته على ملاحظات الشيوخ) محليًّا وسحابيًّا.
   - الرابط يفتح الصفحة عند الملاحظة نفسها (#g=المجموعة أو #n=ملاحظة الشيخ).
   ============================================ */
(function(){
  'use strict';
  const $ = id => document.getElementById(id);
  const KINDS = {intro:'مقدمة السورة', tafsir:'التفسير', tadabbur:'تدبّر', gharib:'غريب', nuzul:'سبب النزول', aqwal:'أقوال المفسرين', qiraa:'قراءة', munasaba:'المناسبة', hidaya:'هداية'};
  const MARKS = /[\u0640\u064B-\u065F\u0670\u06D6-\u06ED\u08F0-\u08F2]/g;
  // التنوين المتتابع: الحروف البديلة القديمة (U+065E/U+0657/U+0656) تُعرض بالحروف الصحيحة (U+08F1/U+08F0/U+08F2)
  const OLD_TANWEEN = {'\u065E':'\u08F1', '\u0657':'\u08F0', '\u0656':'\u08F2'};
  const fixTanween = s => String(s).replace(/[\u065E\u0657\u0656]/g, c => OLD_TANWEEN[c]);
  const tagKey = t => String(t).normalize('NFC').replace(/^#+/, '').replace(MARKS, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').toLowerCase();
  const cleanTag = t => String(t).normalize('NFC').replace(/^#+/, '').replace(MARKS, '').replace(/[^\p{L}\p{N}_-]/gu, '').replace(/^[_-]+|[_-]+$/g, '');
  const en = value => String(value).replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));

  let pages = new Map(), overridePages = new Map(), records = [], surahs = [];
  let selectedKey = '', selectedRaw = '';
  const metaCache = new Map();

  function read(value){
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && 'data' in parsed && 'ts' in parsed ? parsed : {data:parsed, ts:0};
  }
  function localData(){
    for(let i = 0; i < localStorage.length; i++){
      const key = localStorage.key(i);
      const ov = key.match(/^quran-tadabbur-sheikh-ov-(\d+)-(.+)$/);
      if(ov){ try{ overridePages.set(ov[1] + '_' + ov[2], {...read(localStorage.getItem(key)), surah:+ov[1], mahwar:ov[2]}); }catch(e){} continue; }
      const match = key.match(/^quran-tadabbur-notes-(\d+)-(.+)$/);
      if(!match) continue;
      try{ pages.set(match[1] + '_' + match[2], {...read(localStorage.getItem(key)), surah:+match[1], mahwar:match[2]}); }catch(e){}
    }
  }
  function tagsOf(list){
    const seen = new Set(), out = [];
    (Array.isArray(list) ? list : []).forEach(t => {
      if(typeof t !== 'string' || !t) return;
      const tag = t.normalize('NFC'), key = tagKey(tag);
      if(key && !seen.has(key)){ seen.add(key); out.push(tag); }
    });
    return out;
  }
  function surahFolder(surah){
    return surah.folder || 'surahs/' + String(surah.id).padStart(3, '0') + '-' + surah.name_translit.toLowerCase().replace(/'/g, '').replace(/\s+/g, '-');
  }

  // مواضع مجموعات الملاحظات في صفحة المحور (تُجلب كل صفحة مرة واحدة، والصفحات بالتوازي)
  function pageMetadata(surahNum, mahwar){
    const surah = surahs.find(s => +s.id === surahNum);
    if(!surah) return Promise.reject(Error('سورة غير موجودة'));
    const url = surahFolder(surah) + '/mahawir-pages/' + mahwar + '.html';
    if(metaCache.has(url)) return metaCache.get(url);
    const promise = (async () => {
      const response = await fetch(url);
      if(!response.ok) throw Error('تعذر تحميل مرجع الملاحظات');
      const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
      const groups = new Map();
      doc.querySelectorAll('.note-add-btn').forEach((button, order) => {
        const wrap = button.closest('.ayah-note-block') || button.closest('.field-value');
        const block = button.closest('.sub-block');
        const source = (wrap && wrap.querySelector('.tafsir-ayah')) || (block && block.querySelector('.verses-text'));
        let verses = source ? [...en(source.textContent).matchAll(/\((\d+)\)/g)].map(m => +m[1]) : [];
        if(!verses.length){
          const range = (block && block.querySelector('.sub-range')) || doc.querySelector('header .range');
          const nums = range ? (en(range.textContent).match(/\d+/g) || []).map(Number) : [];
          if(nums.length) for(let n = nums[0]; n <= (nums[1] || nums[0]); n++) verses.push(n);
        }
        verses = [...new Set(verses)].sort((a, b) => a - b);
        if(!groups.has(button.dataset.noteGroup)) groups.set(button.dataset.noteGroup, {verses, order, url, group:button.dataset.noteGroup});
      });
      return groups;
    })();
    metaCache.set(url, promise);
    promise.catch(() => metaCache.delete(url));
    return promise;
  }

  const BUILD = ''; // رقم النشر (scripts/stamp-version.py)
  function loadScript(src){
    return new Promise((resolve, reject) => {const s = document.createElement('script');s.src = BUILD ? src + '?v=' + BUILD : src;s.onload = resolve;s.onerror = () => reject(Error(src));document.head.appendChild(s);});
  }

  // ملاحظات الشيوخ (data/sheikh-notes) بعد تطبيق تعديلات المستخدم؛ المحذوف لا يظهر
  async function sheikhRecords(){
    if(!window.SHEIKH_NOTES_INDEX) await loadScript('data/sheikh-notes/index.js');
    const list = window.SHEIKH_NOTES_INDEX || [];
    if(!list.length) return [];
    if(!window.TAFSIR_SOURCES) await Promise.all([loadScript('data/tafsir-sources.js'), ...list.map(n => loadScript('data/sheikh-notes/' + String(n).padStart(3, '0') + '.js'))]);
    const sources = window.TAFSIR_SOURCES || {}, ovById = {}, out = [];
    overridePages.forEach((page, pageKey) => Object.entries(page.data || {}).forEach(([id, o]) => { ovById[id] = {o, pageKey}; }));
    for(const n of list){
      const surah = surahs.find(s => +s.id === n);
      if(!surah) continue;
      let info = null;
      try{const r = await fetch(surahFolder(surah) + '/info.json');if(r.ok) info = await r.json();}catch(e){}
      ((window.SHEIKH_NOTES || {})[n] || []).forEach(note => {
        const src = note && sources[note.src];
        if(!src || !KINDS[note.k]) return;
        const o = (ovById[note.id] || {}).o || {};
        if(o.hidden) return;
        const tags = tagsOf(Array.isArray(o.tags) ? o.tags : note.tags);
        let verses = [], file = info && info.muqaddimah && info.muqaddimah.file;
        if(Array.isArray(note.at)){
          for(let v = +note.at[0]; v <= (+note.at[1] || +note.at[0]); v++) verses.push(v);
          const m = (info && info.mahawir || []).find(m => {const [a,b] = String(m.range).split('-').map(Number);return note.at[0] >= a && note.at[0] <= (b || a);});
          file = m && m.file;
        }
        const mahwar = file ? file.replace(/\.(html|json)$/, '') : '';
        const html = o.html != null ? o.html : note.k === 'gharib' ? '<b>' + (note.word || '') + '</b>: ' + (note.short || '') + (note.detail ? '<br>' + note.detail : '') : note.html || '';
        out.push({source:'sheikh', surah:n, mahwar, noteId:note.id, verses, html, tags, order:-1, index:0,
          url: mahwar ? surahFolder(surah) + '/mahawir-pages/' + mahwar + '.html#n=' + encodeURIComponent(note.id) : 'surah.html?id=' + n,
          sheikh:src.sheikh, kind:KINDS[note.k]});
      });
    }
    return out;
  }

  function sourceFilter(){ return $('source') ? $('source').value : 'all'; }
  function visibleRecords(){
    const source = sourceFilter();
    return records.filter(r => r.tags.length && (source === 'all' || (source === 'sheikhs') === (r.source === 'sheikh')));
  }
  function labelsByKey(list){
    const variants = new Map();
    list.forEach(r => r.tags.forEach(t => {
      const k = tagKey(t);
      if(!variants.has(k)) variants.set(k, new Map());
      variants.get(k).set(t, (variants.get(k).get(t) || 0) + 1);
    }));
    const out = new Map();
    variants.forEach((v, k) => out.set(k, [...v].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ar'))[0][0]));
    return out;
  }

  function safeNote(html){
    // نسخة مقيّدة من HTML الملاحظة، ولا يُنفَّذ شيء مخزّن
    const note = document.createElement('div');note.className = 'note';
    const parsed = new DOMParser().parseFromString(html, 'text/html');
    const allowed = new Set(['B','STRONG','I','EM','U','SPAN','FONT','BR','DIV','P']);
    const drop = new Set(['SCRIPT','STYLE','IFRAME','OBJECT','EMBED','TEMPLATE','NOSCRIPT','SVG','MATH','TEXTAREA','SELECT']);
    (function copy(from,to){[...from.childNodes].forEach(child => {
      if(child.nodeType === 3){
        // الآية بين ﴿ ﴾ بلونها الدلالي (آلية العمل 5-ب)، إلا داخل ما لُوِّن من قبل
        const inAya = to.classList && to.classList.contains('sem-aya');
        fixTanween(child.textContent).split(/(\uFD3F[^\uFD3E]*\uFD3E)/).forEach(part => {
          if(!part) return;
          if(!inAya && part.charAt(0) === '\uFD3F' && part.charAt(part.length - 1) === '\uFD3E'){const s = document.createElement('span');s.className = 'sem-aya';s.textContent = part;to.appendChild(s);}
          else to.appendChild(document.createTextNode(part));
        });
        return;
      }
      if(child.nodeType !== 1 || drop.has(child.tagName.toUpperCase())) return;
      const target = allowed.has(child.tagName) ? document.createElement(child.tagName) : document.createElement('span');
      ['color','background-color','font-size','font-weight','font-style','text-decoration'].forEach(prop => {target.style.setProperty(prop, child.style.getPropertyValue(prop));});
      if(child.tagName === 'FONT' && child.getAttribute('color')) target.style.color = child.getAttribute('color');
      ['sem-aya','sem-hadith'].forEach(c => { if(child.classList && child.classList.contains(c)) target.classList.add(c); });
      copy(child,target);to.appendChild(target);
    });})(parsed.body, note);
    return note;
  }

  function render(){
    const visible = visibleRecords();
    const labels = labelsByKey(visible);
    const counts = new Map();
    visible.forEach(r => new Set(r.tags.map(tagKey)).forEach(k => counts.set(k, (counts.get(k) || 0) + 1)));
    const query = tagKey($('search').value.trim());
    $('tags').replaceChildren();
    [...counts].sort((a, b) => b[1] - a[1] || labels.get(a[0]).localeCompare(labels.get(b[0]), 'ar'))
      .filter(([k]) => !query || k.includes(query)).forEach(([k, count]) => {
        const button = document.createElement('button');button.type = 'button';
        button.textContent = '#' + labels.get(k) + ' (' + count + ')';
        button.setAttribute('aria-pressed', String(selectedKey === k));
        button.onclick = () => { location.hash = encodeURIComponent(labels.get(k)); };
        $('tags').appendChild(button);
      });
    const filtered = visible.filter(r => !selectedKey || r.tags.some(t => tagKey(t) === selectedKey));
    const label = selectedKey ? (labels.get(selectedKey) || selectedRaw) : '';
    $('heading').textContent = selectedKey ? '#' + label + (filtered.length ? ' — ' + filtered.length + ' ملاحظة' : '') : 'كل الملاحظات المصنفة';
    renderManage(label, filtered.length);
    $('notes').replaceChildren();
    filtered.forEach(r => {
      const article = document.createElement('article');article.className = 'card';
      const link = document.createElement('a');link.className = 'meta';link.href = r.url;
      const surah = QURAN_DATA.find(s => s.id === r.surah);
      link.textContent = 'سورة ' + surah.name + (r.verses.length ? ' — الآيات ' + r.verses.join('، ') : ' — مقدمة السورة');
      article.appendChild(link);
      if(r.source === 'sheikh'){const badge = document.createElement('div');badge.className = 'src-badge';badge.textContent = '🎙 ' + r.sheikh + ' — ' + r.kind;article.appendChild(badge);}
      const verse = document.createElement('div');verse.className = 'verse';
      verse.textContent = r.verses.map(n => surah.verses[n-1] ? '﴿' + surah.verses[n-1] + '﴾ (' + n + ')' : '').join(' ');
      if(!r.verses.length) verse.textContent = 'ملاحظة عامة على السورة';
      article.appendChild(verse);
      article.appendChild(safeNote(r.html));
      const tags = document.createElement('div');tags.className = 'note-tags';
      r.tags.forEach(tag => {const a = document.createElement('a');a.href = '#' + encodeURIComponent(tag);a.textContent = '#' + tag;tags.appendChild(a);});
      article.appendChild(tags);$('notes').appendChild(article);
    });
    if(!filtered.length){const empty = document.createElement('p');empty.textContent = selectedKey ? 'لا توجد ملاحظات مرتبطة بهذا الهاشتاج.' : 'أضف هاشتاجًا من محرر الملاحظة ليظهر هنا.';$('notes').appendChild(empty);}
    return filtered.length;
  }

  /* ---------- إدارة الهاشتاج المختار ---------- */
  function renderManage(label, count){
    let box = $('manage');
    if(!box){
      box = document.createElement('div');box.id = 'manage';
      $('heading').after(box);
    }
    box.replaceChildren();
    if(!selectedKey || !count) return;
    const rename = document.createElement('button');rename.type = 'button';rename.className = 'manage-rename';
    rename.textContent = '✏️ إعادة تسمية أو دمج';
    rename.onclick = () => {
      const next = prompt('الاسم الجديد للهاشتاج #' + label + '\n(لو كتبت هاشتاجًا موجودًا تُدمج الملاحظات فيه)', label);
      if(next == null) return;
      const tag = cleanTag(next);
      if(!tag){ alert('اكتب هاشتاجًا صحيحًا (حروف وأرقام و _ فقط).'); return; }
      applyTagChange(selectedKey, tag);
    };
    const remove = document.createElement('button');remove.type = 'button';remove.className = 'manage-remove';
    remove.textContent = '🗑️ إزالته من كل الملاحظات';
    remove.onclick = () => {
      if(!confirm('تزيل #' + label + ' من ' + count + ' ملاحظة؟ الملاحظات نفسها تبقى.')) return;
      applyTagChange(selectedKey, null);
    };
    box.append(rename, remove);
  }

  function replaceTags(list, fromKey, to){
    const out = [];
    let changed = false;
    tagsOf(list).forEach(t => {
      if(tagKey(t) === fromKey){ changed = true; if(to) out.push(to); }
      else out.push(t);
    });
    return {changed, tags: tagsOf(out)};
  }
  function writePage(field, surah, mahwar, data){
    const ts = Date.now();
    const key = (field === 'notes' ? 'quran-tadabbur-notes-' : 'quran-tadabbur-sheikh-ov-') + surah + '-' + mahwar;
    try{ localStorage.setItem(key, JSON.stringify({ts, data})); }catch(e){}
    if(window.TadabburCloud && window.TadabburCloud.user) window.TadabburCloud.saveField(String(surah), mahwar, field, JSON.stringify(data), ts);
    return ts;
  }
  function applyTagChange(fromKey, to){
    let changedNotes = 0;
    pages.forEach(page => {
      let pageChanged = false;
      Object.values(page.data || {}).forEach(items => (Array.isArray(items) ? items : []).forEach(entry => {
        if(!entry || !Array.isArray(entry.tags)) return;
        const r = replaceTags(entry.tags, fromKey, to);
        if(r.changed){ entry.tags = r.tags; pageChanged = true; changedNotes++; }
      }));
      if(pageChanged) page.ts = writePage('notes', page.surah, page.mahwar, page.data);
    });
    // ملاحظات الشيوخ: التغيير يُحفظ تعديلًا فوق الأصل في صفحتها
    const touched = new Map();
    records.filter(r => r.source === 'sheikh' && r.mahwar && r.tags.some(t => tagKey(t) === fromKey)).forEach(r => {
      const pageKey = r.surah + '_' + r.mahwar;
      if(!overridePages.has(pageKey)) overridePages.set(pageKey, {data:{}, ts:0, surah:r.surah, mahwar:r.mahwar});
      const page = overridePages.get(pageKey);
      page.data[r.noteId] = Object.assign({}, page.data[r.noteId], {tags: replaceTags(r.tags, fromKey, to).tags});
      touched.set(pageKey, page);changedNotes++;
    });
    touched.forEach(page => { page.ts = writePage('sheikhOverrides', page.surah, page.mahwar, page.data); });
    location.hash = to ? encodeURIComponent(to) : '';
    rebuild().then(() => { $('status').textContent = 'تم تعديل ' + changedNotes + ' ملاحظة.'; });
  }

  function hash(){
    try{ selectedRaw = decodeURIComponent(location.hash.slice(1)); }catch(e){ selectedRaw = ''; }
    selectedKey = selectedRaw ? tagKey(selectedRaw) : '';
  }

  let orphans = 0, failed = 0, cloudFailed = false, sheikhFailed = false;
  async function rebuild(){
    records = [];orphans = 0;failed = 0;sheikhFailed = false;
    const tasks = [];
    for(const [,page] of pages){
      const groups = Object.entries(page.data || {}).filter(([,items]) => Array.isArray(items) && items.some(e => e && tagsOf(e.tags).length));
      if(!groups.length) continue;
      tasks.push(pageMetadata(page.surah, page.mahwar).then(meta => {
        groups.forEach(([group, items]) => items.forEach((entry, index) => {
          const tags = tagsOf(entry && entry.tags);if(!tags.length) return;
          const ref = meta.get(group);
          if(!ref){ orphans++; return; }
          records.push({...ref, url: ref.url + '#g=' + encodeURIComponent(group), source:'mine', surah:page.surah, mahwar:page.mahwar, html:entry.html || '', tags, index});
        }));
      }, () => { failed++; }));
    }
    await Promise.all(tasks);
    try{ records = records.concat(await sheikhRecords()); }catch(e){ sheikhFailed = true; }
    records.sort((a,b) => a.surah-b.surah || (a.verses[0] || 0)-(b.verses[0] || 0) || a.mahwar.localeCompare(b.mahwar) || a.order-b.order || a.index-b.index);
    hash();render();
    $('status').textContent =
      (cloudFailed ? 'تعذر تحميل الملاحظات السحابية؛ المعروض هو المتاح على هذا الجهاز. ' : '') +
      (failed ? 'تعذر تحميل بعض صفحات المحاور؛ أعد تحميل الصفحة للمحاولة. ' : '') +
      (sheikhFailed ? 'تعذر تحميل ملاحظات الشيوخ. ' : '') +
      (orphans ? orphans + ' ملاحظة لم يعد موضعها موجودًا في صفحتها فلم تُعرض. ' : '') +
      (!records.some(r => r.tags.length) && !cloudFailed && !failed ? 'لا توجد ملاحظات بها هاشتاجات بعد. أضف هاشتاجًا من محرر أي ملاحظة.' : '');
  }

  async function load(){
    try{
      localData();
      if(window.TadabburCloud){
        await window.TadabburCloud.ready;
        try{
          for(const page of await window.TadabburCloud.loadAllNotes()){
            const match = page.id.match(/^(\d+)_(.+)$/);if(!match) continue;
            if(typeof page.sheikhOverrides === 'string'){
              const localOv = overridePages.get(page.id);
              if(!localOv || (page.sheikhOverridesTs || 0) >= localOv.ts) overridePages.set(page.id, {data:JSON.parse(page.sheikhOverrides), ts:page.sheikhOverridesTs || 0, surah:+match[1], mahwar:match[2]});
            }
            if(typeof page.notes !== 'string') continue;
            const local = pages.get(page.id);
            if(!local || (page.notesTs || 0) >= local.ts) pages.set(page.id, {surah:+match[1], mahwar:match[2], data:JSON.parse(page.notes), ts:page.notesTs || 0});
          }
        }catch(e){ cloudFailed = true; }
      }
      const response = await fetch('data/surahs-list.json');
      if(!response.ok) throw Error('فشل تحميل فهرس السور');
      surahs = await response.json();
      await rebuild();
    }catch(e){ $('status').textContent = 'تعذر تحميل الملاحظات. أعد تحميل الصفحة للمحاولة.'; }
  }

  $('search').addEventListener('input', render);
  if($('source')) $('source').addEventListener('change', render);
  window.addEventListener('hashchange', () => { hash(); render(); });
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', load, {once:true});
  else load();
})();
