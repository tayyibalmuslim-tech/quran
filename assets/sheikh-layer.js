/* ============================================
   sheikh-layer.js — طبقة «ملاحظات الشيوخ»
   يحمّلها tadabbur-engine.js تلقائيًّا للسورة المسجّلة في data/sheikh-notes/index.js

   - الأصل للقراءة فقط في data/sheikh-notes/{NNN}.js (يُضاف من دروس التفسير).
   - تعديلات المستخدم فوق الأصل في حقل sheikhOverrides بمستند الصفحة نفسه
     (محلي + سحابي بنفس آلية الملاحظات)، فلا يُمس الأصل ولا تضيع التعديلات عند تحديثه:
       { "<id>": { html?, tags?, hidden?, done?, baseV? } }
   - الملاحظة تُربط ببلوك الآية برقم الآية في .tafsir-ayah (لا باسم المجموعة)،
     وملاحظات المقدمة (at:"intro") بصفحة «مقدمة السورة».
   المواصفة: «ملحق التفسير» بند 12، وproject-docs/sheikh-notes.md
   ============================================ */
(function(){
  'use strict';

  const KINDS = {
    intro:'مقدمة السورة', tafsir:'التفسير', tadabbur:'تدبّر', gharib:'غريب', nuzul:'سبب النزول',
    aqwal:'أقوال المفسرين', qiraa:'قراءة', munasaba:'المناسبة', hidaya:'هداية'
  };
  const KIND_ORDER = Object.keys(KINDS);
  const PREF_KEY = 'quran-tadabbur-layer-v1';
  const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
  const toEn = s => String(s).replace(/[٠-٩]/g, d => String(AR_DIGITS.indexOf(d)));
  const toAr = n => String(n).replace(/\d/g, d => AR_DIGITS[+d]);

  function el(tag, cls, text){
    const node = document.createElement(tag);
    if(cls) node.className = cls;
    if(text != null) node.textContent = text;
    return node;
  }
  function readPrefs(){ try{ return JSON.parse(localStorage.getItem(PREF_KEY)) || {}; }catch(e){ return {}; } }
  function writePrefs(p){ try{ localStorage.setItem(PREF_KEY, JSON.stringify(p)); }catch(e){} }
  function parseTags(value){
    const E = window.TadabburEngine;
    if(E && E.cleanTags) return E.cleanTags(value);
    return [...new Set(String(value).normalize('NFC').split(/[\s,#،]+/u)
      .map(t => t.replace(/[^\p{L}\p{M}\p{N}_-]/gu, '')).filter(Boolean))];
  }

  /* أي HTML (من المستودع أو من السحابة) يمر عبر template خامل ثم التنقية، فلا ينفّذ شيئًا */
  function safeFragment(html, sanitize){
    const tpl = document.createElement('template');
    tpl.innerHTML = String(html || '');
    const box = document.createElement('div');
    box.appendChild(tpl.content);
    sanitize(box);
    colorize(box);
    return box;
  }

  /* الألوان الدلالية (آلية العمل 5-ب): كل ما بين ﴿ ﴾ آية (.sem-aya)، والحديث يُعلَّم في البيانات بـ span.sem-hadith.
     لا يُعاد تلوين ما لُوِّن من قبل، فالنص المحفوظ بعد التعديل لا يتضاعف فيه الوسم. */
  function colorize(root){
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while(walker.nextNode()){
      const n = walker.currentNode;
      if(n.nodeValue.indexOf('\uFD3F') === -1) continue;
      if(n.parentNode && n.parentNode.closest && n.parentNode.closest('.sem-aya')) continue;
      nodes.push(n);
    }
    nodes.forEach(n=>{
      const parts = n.nodeValue.split(/(\uFD3F[^\uFD3E]*\uFD3E)/);
      if(parts.length < 2) return;
      const frag = document.createDocumentFragment();
      parts.forEach(part=>{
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
  }

  function init(api){
    const sources = window.TAFSIR_SOURCES || {};
    const all = ((window.SHEIKH_NOTES || {})[api.surah] || [])
      .filter(n => n && n.id && sources[n.src] && KINDS[n.k] && (n.at === 'intro' || Array.isArray(n.at)));
    const isIntroPage = /^00-/.test(api.mahwar);

    // ربط رقم الآية ببلوكها (البلوك قد يضم أكثر من آية)
    const blockByAyah = new Map();
    document.querySelectorAll('.ayah-note-block').forEach(block => {
      const t = block.querySelector('.tafsir-ayah');
      if(!t) return;
      for(const m of toEn(t.textContent).matchAll(/\((\d+)\)/g)){
        if(!blockByAyah.has(+m[1])) blockByAyah.set(+m[1], block);
      }
    });
    let introHost = null;
    if(isIntroPage){
      const btn = document.querySelector('.note-add-btn');
      introHost = btn && (btn.closest('.ayah-note-block') || btn.closest('.field-value'));
    }

    const placed = [];
    all.forEach(note => {
      const host = note.at === 'intro' ? introHost : blockByAyah.get(+note.at[0]);
      if(host) placed.push({ note, host });
    });
    if(!placed.length) return;
    placed.sort((a, b) =>
      (a.note.at === 'intro' ? 0 : a.note.at[0]) - (b.note.at === 'intro' ? 0 : b.note.at[0]) ||
      KIND_ORDER.indexOf(a.note.k) - KIND_ORDER.indexOf(b.note.k) ||
      a.note.id.localeCompare(b.note.id));

    let ov = api.resolveState(api.overridesKey, 'sheikhOverrides', api.cloudPage) || {};
    if(typeof ov !== 'object' || Array.isArray(ov)) ov = {};
    const save = () => api.persist(api.overridesKey, 'sheikhOverrides', ov);
    function setOv(id, patch){
      const next = Object.assign({}, ov[id] || {}, patch);
      Object.keys(next).forEach(k => { if(next[k] === undefined || next[k] === false) delete next[k]; });
      if(Object.keys(next).length) ov[id] = next; else delete ov[id];
      save();
    }

    const prefs = Object.assign({ view:'all', sheikh:'' }, readPrefs());
    const sheikhs = [...new Set(placed.map(p => sources[p.note.src].sheikh))];
    if(prefs.sheikh && !sheikhs.includes(prefs.sheikh)) prefs.sheikh = '';

    /* ---------- شريط التحكم أعلى الصفحة ---------- */
    const main = document.querySelector('main') || document.body;
    main.querySelectorAll(':scope > .sl-bar').forEach(n => n.remove());
    const bar = el('div', 'sl-bar');
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'ملاحظات الشيوخ');
    bar.appendChild(el('span', 'sl-bar-title', '🎙 ملاحظات الشيوخ'));

    const viewLabel = el('label', 'sl-field', 'العرض ');
    const viewSel = el('select', 'sl-view');
    [['all','الكل'],['mine','ملاحظاتي فقط'],['sheikhs','الشيوخ فقط']].forEach(([v, t]) => {
      const o = el('option', null, t); o.value = v; viewSel.appendChild(o);
    });
    viewSel.value = prefs.view;
    viewLabel.appendChild(viewSel);
    bar.appendChild(viewLabel);

    const sheikhLabel = el('label', 'sl-field', 'الشيخ ');
    const sheikhSel = el('select', 'sl-sheikh');
    const allOpt = el('option', null, 'كل الشيوخ'); allOpt.value = ''; sheikhSel.appendChild(allOpt);
    sheikhs.forEach(s => { const o = el('option', null, s); o.value = s; sheikhSel.appendChild(o); });
    sheikhSel.value = prefs.sheikh;
    sheikhLabel.appendChild(sheikhSel);
    if(sheikhs.length > 1) bar.appendChild(sheikhLabel);

    const trashBtn = el('button', 'sl-trash-btn');
    trashBtn.type = 'button';
    trashBtn.setAttribute('aria-expanded', 'false');
    bar.appendChild(trashBtn);
    bar.appendChild(el('p', 'sl-ai', 'ملاحظات الشيوخ مستخرجة من تفريغ دروسهم بمساعدة الذكاء الاصطناعي، وقد تحتوي أخطاء؛ يُرجى المراجعة.'));
    const trashList = el('div', 'sl-trash-list');
    trashList.hidden = true;
    bar.appendChild(trashList);
    main.insertBefore(bar, main.firstChild);

    function applyView(){
      document.body.classList.toggle('sl-view-mine', prefs.view === 'mine');
      document.body.classList.toggle('sl-view-sheikhs', prefs.view === 'sheikhs');
    }
    viewSel.addEventListener('change', () => { prefs.view = viewSel.value; writePrefs(prefs); applyView(); });
    sheikhSel.addEventListener('change', () => { prefs.sheikh = sheikhSel.value; writePrefs(prefs); render(); });
    trashBtn.addEventListener('click', () => {
      trashList.hidden = !trashList.hidden;
      trashBtn.setAttribute('aria-expanded', String(!trashList.hidden));
    });

    /* ---------- عرض الملاحظة ---------- */
    function sourceLine(note){
      const src = sources[note.src];
      const line = el('div', 'sl-src');
      line.appendChild(document.createTextNode('🎙 '));
      line.appendChild(el('b', null, src.sheikh));
      line.appendChild(document.createTextNode(' — ' + (src.series || '') + (note.refs && note.refs.length ? ': ' : '')));
      (note.refs || []).forEach((ref, i) => {
        if(i) line.appendChild(document.createTextNode(' · '));
        const lec = (src.lectures || {})[ref.l];
        const label = 'المحاضرة ' + toAr(ref.l);
        if(lec && lec.f){
          const a = el('a', null, label + ' ↗');
          a.href = (src.base || '') + lec.f + (ref.sec ? '#' + encodeURIComponent(ref.sec) : '');
          a.target = '_blank';
          a.rel = 'noopener';
          if(lec.t) a.title = lec.t;
          line.appendChild(a);
        } else {
          line.appendChild(document.createTextNode(label));
        }
      });
      return line;
    }

    function originalBody(note){
      if(note.k === 'gharib'){
        const box = el('div');
        const head = el('div', 'sl-gharib');
        head.appendChild(el('span', 'sl-word', note.word || ''));
        head.appendChild(document.createTextNode(' — '));
        head.appendChild(safeFragment(note.short || note.html || '', api.sanitize));
        head.lastChild.classList.add('sl-short');
        box.appendChild(head);
        if(note.detail){
          const more = el('button', 'sl-more', 'التفصيل');
          more.type = 'button';
          more.setAttribute('aria-expanded', 'false');
          const detail = safeFragment(note.detail, api.sanitize);
          detail.classList.add('sl-detail');
          detail.hidden = true;
          more.addEventListener('click', () => {
            detail.hidden = !detail.hidden;
            more.setAttribute('aria-expanded', String(!detail.hidden));
            more.textContent = detail.hidden ? 'التفصيل' : 'إخفاء التفصيل';
          });
          head.appendChild(more);
          box.appendChild(detail);
        }
        return box;
      }
      return safeFragment(note.html, api.sanitize);
    }

    function originalAsHtml(note){
      if(note.k !== 'gharib') return note.html || '';
      return '<b>' + (note.word || '') + '</b>: ' + (note.short || note.html || '') + (note.detail ? '<br>' + note.detail : '');
    }

    function noteItem(note){
      const o = ov[note.id] || {};
      const v = note.v || 1;
      const item = el('div', 'sl-note sl-k-' + note.k);
      item.dataset.id = note.id;
      if(o.done) item.classList.add('sl-done');

      const head = el('div', 'sl-head');
      head.appendChild(el('span', 'sl-kind', KINDS[note.k]));
      if(Array.isArray(note.at) && note.at[1] && note.at[1] !== note.at[0]){
        head.appendChild(el('span', 'sl-range', 'الآيات ' + toAr(note.at[0]) + '–' + toAr(note.at[1])));
      }
      if(o.html != null) head.appendChild(el('span', 'sl-badge', '✏️ معدّلة'));
      item.appendChild(head);

      const text = el('div', 'sl-text');
      text.appendChild(o.html != null ? safeFragment(o.html, api.sanitize) : originalBody(note));
      item.appendChild(text);

      if(o.html != null && v > (o.baseV || 1)){
        const upd = el('div', 'sl-updated');
        upd.appendChild(el('span', null, 'الأصل اتحدّث بعد تعديلك. '));
        const show = el('button', 'sl-show-new', 'اعرض الجديد');
        show.type = 'button';
        const adopt = el('button', 'sl-adopt', 'اعتمده');
        adopt.type = 'button';
        const orig = originalBody(note);
        orig.classList.add('sl-orig');
        orig.hidden = true;
        show.addEventListener('click', () => { orig.hidden = !orig.hidden; });
        adopt.addEventListener('click', () => { setOv(note.id, { html:undefined, tags:undefined, baseV:undefined }); render(); });
        upd.append(show, adopt, orig);
        item.appendChild(upd);
      }

      item.appendChild(sourceLine(note));

      const tags = Array.isArray(o.tags) ? o.tags : (note.tags || []);
      if(tags.length){
        const row = el('div', 'sl-tags');
        tags.forEach(tag => {
          const a = el('a', null, '#' + tag);
          a.href = api.root + 'hashtags.html#' + encodeURIComponent(tag);
          row.appendChild(a);
        });
        item.appendChild(row);
      }

      const actions = el('div', 'sl-actions');
      const doneLabel = el('label', 'sl-done-label');
      const done = el('input', 'sl-done-box');
      done.type = 'checkbox';
      done.checked = !!o.done;
      done.addEventListener('change', () => {
        setOv(note.id, { done: done.checked || undefined });
        item.classList.toggle('sl-done', done.checked);
      });
      doneLabel.append(done, document.createTextNode(' تمت مراجعتها'));
      const edit = el('button', 'sl-edit', '✏️ تعديل'); edit.type = 'button';
      edit.addEventListener('click', () => openEditor(item, note));
      actions.append(doneLabel, edit);
      if(o.html != null){
        const revert = el('button', 'sl-revert', '↩ الأصل'); revert.type = 'button';
        revert.addEventListener('click', () => {
          if(!confirm('ترجع لنص الشيخ الأصلي وتلغي تعديلك؟')) return;
          setOv(note.id, { html:undefined, tags:undefined, baseV:undefined });
          render();
        });
        actions.appendChild(revert);
      }
      const del = el('button', 'sl-del', '🗑️ حذف'); del.type = 'button';
      del.addEventListener('click', () => {
        if(!confirm('تخفي هذه الملاحظة من صفحتك؟ تقدر تستعيدها من «المحذوفات» أعلى الصفحة.')) return;
        setOv(note.id, { hidden:true });
        render();
      });
      actions.appendChild(del);
      item.appendChild(actions);
      return item;
    }

    /* التعديل بنفس محرر ملاحظاتك (الحجم واللون والهايلايت وإدراج الآية والاختصارات واقتراح الهاشتاجات)،
       ويُرجع للمحرر البسيط إن لم يكن محرك الصفحة قد جهّزه */
    function openEditor(item, note){
      const o = ov[note.id] || {};
      const E = window.TadabburEngine || {};
      const rich = E.createNoteEditor && E.createNoteEditor({
        className: 'sl-rich-editor',
        html: o.html != null ? o.html : originalAsHtml(note),
        tags: Array.isArray(o.tags) ? o.tags : (note.tags || []),
        placeholder: 'عدّل ملاحظة الشيخ…'
      });
      if(rich){
        rich.editor.dataset.id = note.id;
        item.replaceWith(rich.editor);
        rich.editable.focus();
        rich.cancelBtn.addEventListener('click', () => rich.editor.replaceWith(noteItem(note)));
        rich.saveBtn.addEventListener('click', () => {
          api.sanitize(rich.editable);
          const html = rich.editable.innerHTML.trim();
          if(!rich.editable.textContent.trim()) return;
          setOv(note.id, { html, tags: parseTags(rich.tagsInput.value), baseV: note.v || 1 });
          render();
        });
        return;
      }
      const editor = el('div', 'sl-editor');
      const toolbar = el('div', 'sl-toolbar');
      [['bold','B','غامق'],['italic','I','مائل'],['underline','U','تسطير']].forEach(([cmd, label, title]) => {
        const b = el('button', null, label); b.type = 'button'; b.title = title;
        b.addEventListener('mousedown', e => e.preventDefault());
        b.addEventListener('click', () => { editable.focus(); document.execCommand(cmd, false, null); });
        toolbar.appendChild(b);
      });
      const editable = el('div', 'sl-editable');
      editable.contentEditable = 'true';
      editable.setAttribute('role', 'textbox');
      editable.setAttribute('aria-multiline', 'true');
      editable.appendChild(safeFragment(o.html != null ? o.html : originalAsHtml(note), api.sanitize));
      const tagsLabel = el('label', 'sl-tags-label', 'الهاشتاجات ');
      const tagsInput = el('input', 'sl-tags-input');
      tagsInput.type = 'text';
      tagsInput.placeholder = '#الصبر #التوكل';
      tagsInput.value = (Array.isArray(o.tags) ? o.tags : (note.tags || [])).map(t => '#' + t).join(' ');
      tagsLabel.appendChild(tagsInput);
      const saveBtn = el('button', 'sl-save', 'حفظ'); saveBtn.type = 'button';
      const cancelBtn = el('button', 'sl-cancel', 'إلغاء'); cancelBtn.type = 'button';
      const row = el('div', 'sl-editor-actions');
      row.append(saveBtn, cancelBtn);
      editor.append(toolbar, editable, tagsLabel, row);
      item.replaceWith(editor);
      editable.focus();
      cancelBtn.addEventListener('click', () => editor.replaceWith(noteItem(note)));
      saveBtn.addEventListener('click', () => {
        api.sanitize(editable);
        const html = editable.innerHTML.trim();
        if(!editable.textContent.trim()) return;
        setOv(note.id, { html, tags: parseTags(tagsInput.value), baseV: note.v || 1 });
        render();
      });
    }

    /* ---------- الرسم ---------- */
    function render(){
      document.querySelectorAll('.sheikh-layer').forEach(n => n.remove());
      const byHost = new Map();
      placed.forEach(p => {
        if((ov[p.note.id] || {}).hidden) return;
        if(prefs.sheikh && sources[p.note.src].sheikh !== prefs.sheikh) return;
        if(!byHost.has(p.host)) byHost.set(p.host, []);
        byHost.get(p.host).push(p.note);
      });
      byHost.forEach((notes, host) => {
        const layer = el('div', 'sheikh-layer');
        const toggle = el('button', 'sl-toggle', '🎙 ملاحظات الشيوخ (' + toAr(notes.length) + ')');
        toggle.type = 'button';
        toggle.setAttribute('aria-expanded', 'true');
        const list = el('div', 'sl-list');
        toggle.addEventListener('click', () => {
          list.hidden = !list.hidden;
          toggle.setAttribute('aria-expanded', String(!list.hidden));
        });
        notes.forEach(n => list.appendChild(noteItem(n)));
        layer.append(toggle, list);
        const userList = host.querySelector(':scope > .notes-list');
        host.insertBefore(layer, userList || host.firstChild);
      });

      const hidden = placed.filter(p => (ov[p.note.id] || {}).hidden);
      trashBtn.textContent = 'المحذوفات (' + toAr(hidden.length) + ')';
      trashBtn.hidden = !hidden.length;
      trashList.replaceChildren();
      if(!hidden.length) trashList.hidden = true;
      hidden.forEach(({ note }) => {
        const row = el('div', 'sl-trash-row');
        const where = note.at === 'intro' ? 'المقدمة' : 'الآية ' + toAr(note.at[0]);
        const preview = safeFragment(note.k === 'gharib' ? (note.word || '') + ': ' + (note.short || '') : note.html, api.sanitize).textContent.trim();
        row.appendChild(el('span', null, KINDS[note.k] + ' — ' + where + ' — ' + sources[note.src].sheikh + ': ' + (preview.length > 60 ? preview.slice(0, 60) + '…' : preview)));
        const restore = el('button', 'sl-restore', 'استعادة'); restore.type = 'button';
        restore.addEventListener('click', () => { setOv(note.id, { hidden:undefined }); render(); });
        row.appendChild(restore);
        trashList.appendChild(row);
      });
    }

    applyView();
    render();

    /* النسخة الفعلية لملاحظات هذه الصفحة بعد تعديلات المستخدم (لبطاقات أنكي):
       المحذوف لا يُرجع، والمعدّل يُرجع بنصه وهاشتاجاته الجديدة */
    window.TadabburSheikhLayer.effective = function(){
      return placed.filter(p => !(ov[p.note.id] || {}).hidden).map(({ note }) => {
        const o = ov[note.id] || {};
        return {
          note, source: sources[note.src], edited: o.html != null,
          html: o.html != null ? o.html : originalAsHtml(note),
          tags: Array.isArray(o.tags) ? o.tags : (note.tags || []),
          done: !!o.done
        };
      });
    };
  }

  window.TadabburSheikhLayer = { init, KINDS };
})();
