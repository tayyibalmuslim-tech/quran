/* ============================================
   anki-export.js — بطاقات أنكي لمحور واحد (زر في آخر صفحة المحور)
   يحمّله tadabbur-engine.js عند الضغط على الزر.

   البطاقات = الملاحظات **بنسختها الحالية**:
   - ملاحظات الشيوخ بعد تعديلات المستخدم (النص والهاشتاجات المعدّلة، والمحذوف لا يُصدَّر).
   - ملاحظات المستخدم الشخصية (اختياريًّا).
   الوجه الأمامي: الآية (من quran-data.js) + سؤال بحسب نوع الملاحظة؛ والخلفي: نص الملاحظة ومصدرها.
   GUID ثابت لكل ملاحظة، فإعادة الاستيراد بعد التعديل تحدّث البطاقة ولا تكررها (وتحفظ مراجعاتها).
   صيغة الملف نفس صيغة ilm-anki.js: TSV بأسطر إعداد، وأعمدة GUID · أمام · خلف · رزمة · وسوم.
   ============================================ */
(function(){
  'use strict';

  const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
  const toEn = s => String(s).replace(/[٠-٩]/g, d => String(AR_DIGITS.indexOf(d)));
  const toAr = n => String(n).replace(/\d/g, d => AR_DIGITS[+d]);
  const KINDS = {
    intro:'مقدمة السورة', tafsir:'التفسير', tadabbur:'تدبّر', gharib:'غريب', nuzul:'سبب النزول',
    aqwal:'أقوال المفسرين', qiraa:'قراءة', munasaba:'المناسبة', hidaya:'هداية'
  };
  const QUESTIONS = {
    tafsir:'ما تفسيرها؟', tadabbur:'ما وقفة التدبر فيها؟', nuzul:'ما سبب نزولها؟',
    aqwal:'ما الأقوال في معناها؟ وما الراجح؟', qiraa:'ما القراءة الواردة فيها؟ وما أثرها في المعنى؟',
    munasaba:'ما صلتها بما قبلها؟', hidaya:'إلامَ تهدي؟'
  };
  const FONT = "font-family:Cairo,'Segoe UI',Tahoma,sans-serif";
  const QURAN_FONT = 'font-family:Amiri,KFGQPC Uthmanic Script HAFS,Noto Naskh Arabic,serif';

  const engine = () => window.TadabburEngine || {};
  const surahId = () => parseInt(engine().surah, 10);
  function surahData(){
    const list = typeof QURAN_DATA !== 'undefined' ? QURAN_DATA : [];
    return list.find(s => s.id === surahId()) || { name:'', verses:[] };
  }
  function clean(html){
    const tpl = document.createElement('template');
    tpl.innerHTML = String(html || '');
    const box = document.createElement('div');
    box.appendChild(tpl.content);
    if(engine().sanitize) engine().sanitize(box);
    return box.innerHTML.trim();
  }
  const tagPart = s => String(s).trim().replace(/\s+/g, '_').replace(/::/g, ':');

  /* أرقام آيات مجموعة ملاحظات المستخدم (بلوك الآية، أو آيات الفقرة، أو نطاقها) */
  function groupVerses(group){
    const btn = [...document.querySelectorAll('.note-add-btn')].find(b => b.dataset.noteGroup === group);
    if(!btn) return [];
    const wrap = btn.closest('.ayah-note-block') || btn.closest('.field-value');
    const block = btn.closest('.sub-block');
    const source = (wrap && wrap.querySelector('.tafsir-ayah')) || (block && block.querySelector('.verses-text'));
    let verses = source ? [...toEn(source.textContent).matchAll(/\((\d+)\)/g)].map(m => +m[1]) : [];
    if(!verses.length){
      const range = (block && block.querySelector('.sub-range')) || document.querySelector('header .range, .range');
      const nums = range ? (toEn(range.textContent).match(/\d+/g) || []).map(Number) : [];
      if(nums.length) for(let n = nums[0]; n <= (nums[1] || nums[0]); n++) verses.push(n);
    }
    return [...new Set(verses)].sort((a, b) => a - b);
  }
  function groupOrder(){
    const order = new Map();
    document.querySelectorAll('.note-add-btn').forEach((b, i) => { if(!order.has(b.dataset.noteGroup)) order.set(b.dataset.noteGroup, i); });
    return order;
  }

  function verseBlock(nums){
    const s = surahData();
    const text = nums.filter(n => s.verses[n - 1]).map(n => s.verses[n - 1] + ' (' + toAr(n) + ')').join(' ');
    return text ? "<div style='" + QURAN_FONT + ";font-size:24px;line-height:2.1;color:#2E7D4F;margin:8px 0'>﴿" + text + "﴾</div>" : '';
  }
  function versesLabel(nums){
    if(!nums.length) return '';
    return nums.length === 1 ? 'الآية ' + toAr(nums[0]) : 'الآيات ' + toAr(nums[0]) + '–' + toAr(nums[nums.length - 1]);
  }
  function front(meta, nums, question){
    return "<div dir='rtl' style='text-align:right;" + FONT + ";line-height:1.9'>" +
      "<div style='font-size:13px;color:#7C6329'>" + meta + '</div>' + verseBlock(nums) +
      "<div style='font-size:18px;font-weight:700;color:#2B2620'>" + question + '</div></div>';
  }
  function back(html, sourceLine, extra){
    return "<div dir='rtl' style='text-align:right;" + FONT + ";line-height:1.9;font-size:17px;color:#2B2620'>" + html +
      (sourceLine ? "<div style='margin-top:10px;font-size:13px;color:#6B6355'>" + sourceLine + '</div>' : '') +
      (extra ? "<div style='font-size:12px;color:#8a4b08'>" + extra + '</div>' : '') + '</div>';
  }
  function escapeText(s){ return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  // حقل TSV: بين علامتي تنصيص، والتنصيص الداخلي مضاعف، وبلا تاب ولا سطر جديد
  const field = v => '"' + String(v).replace(/\t/g, ' ').replace(/\r?\n/g, '<br>').replace(/"/g, '""') + '"';

  function mahwarNumber(){ const m = String(engine().mahwar).match(/^(\d+)/); return m ? m[1].padStart(2, '0') : '00'; }
  function mahwarTitle(){ const h = document.querySelector('h1'); return h ? h.textContent.trim() : ''; }

  function sheikhCards(){
    const layer = window.TadabburSheikhLayer;
    if(!layer || typeof layer.effective !== 'function') return [];
    const s = surahData();
    return layer.effective().map(({ note, source, html, tags, edited }) => {
      const nums = Array.isArray(note.at) ? (() => { const out = []; for(let n = +note.at[0]; n <= (+note.at[1] || +note.at[0]); n++) out.push(n); return out; })() : [];
      const meta = ['سورة ' + s.name, note.at === 'intro' ? 'مقدمة السورة' : versesLabel(nums), KINDS[note.k], source.sheikh].filter(Boolean).join(' · ');
      let question;
      if(note.at === 'intro') question = 'ما الذي قرّره ' + escapeText(source.sheikh) + ' في مقدمة سورة ' + escapeText(s.name) + '؟';
      else if(note.k === 'gharib') question = 'ما معنى «<b>' + escapeText(note.word || '') + '</b>» هنا؟';
      else question = QUESTIONS[note.k] || 'ما الفائدة فيها؟';
      const refs = (note.refs || []).map(r => 'المحاضرة ' + toAr(r.l)).join('، ');
      return {
        guid: 'tadabbur_' + note.id,
        front: front(meta, nums, question),
        back: back(clean(html), '🎙 ' + escapeText(source.sheikh) + ' — ' + escapeText(source.series || '') + (refs ? '، ' + refs : ''), edited ? '✏️ بعد تعديلي' : ''),
        tags: ['مصدر::' + tagPart(source.sheikh), 'نوع::' + tagPart(KINDS[note.k])].concat(edited ? ['معدّلة'] : []),
        hashtags: tags
      };
    });
  }

  // assignIds=false للعدّ فقط: لا نكتب في بيانات المستخدم لمجرد فتح اللوحة
  function myCards(assignIds){
    const E = engine();
    if(typeof E.getNotes !== 'function') return [];
    if(assignIds !== false && E.ensureNoteIds) E.ensureNoteIds();
    const notes = E.getNotes() || {}, order = groupOrder(), s = surahData(), out = [];
    Object.keys(notes).filter(g => order.has(g)).sort((a, b) => order.get(a) - order.get(b)).forEach(group => {
      const nums = groupVerses(group);
      const isTafsir = /^tafsir/.test(group);
      (notes[group] || []).forEach(entry => {
        if(!entry || (!entry.id && assignIds !== false)) return;
        const html = clean(entry.html);
        const tpl = document.createElement('template');
        tpl.innerHTML = html;
        if(!tpl.content.textContent.trim()) return;
        const meta = ['سورة ' + s.name, versesLabel(nums) || 'المقدمة', 'ملاحظتي'].join(' · ');
        out.push({
          guid: 'tadabbur_u_' + surahId() + '_' + entry.id,
          front: front(meta, nums, isTafsir ? 'ما معناها التفصيلي؟' : 'ما تدبّري فيها؟'),
          back: back(html, '', ''),
          tags: ['مصدر::ملاحظاتي', 'نوع::' + (isTafsir ? 'المعنى_التفصيلي' : 'تدبر')],
          hashtags: Array.isArray(entry.tags) ? entry.tags : []
        });
      });
    });
    return out;
  }

  function build(opts){
    const options = Object.assign({ sheikh:true, mine:true }, opts || {});
    const cards = (options.sheikh ? sheikhCards() : []).concat(options.mine ? myCards() : []);
    const s = surahData();
    const deck = 'مصحف التدبر::سورة ' + s.name;
    const base = ['مصحف_التدبر::' + tagPart(s.name) + '::محور_' + mahwarNumber()];
    const lines = ['#separator:tab', '#html:true', '#guid column:1', '#deck column:4', '#tags column:5'];
    cards.forEach(c => {
      const tags = base.concat(c.tags, (c.hashtags || []).map(t => 'هاشتاج::' + tagPart(t)));
      lines.push([c.guid, c.front, c.back, deck, tags.join(' ')].map(field).join('\t'));
    });
    const filename = ('مصحف-التدبر_سورة-' + s.name + '_محور-' + mahwarNumber()).replace(/[^\p{L}\p{N}_-]+/gu, '-') + '.txt';
    return { text: lines.join('\n') + '\n', count: cards.length, filename };
  }

  function download(text, filename){
    const blob = new Blob([text], { type:'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  function toggle(box, btn){
    let panel = box.querySelector('.anki-panel');
    if(panel){
      panel.hidden = !panel.hidden;
      btn.setAttribute('aria-expanded', String(!panel.hidden));
      if(!panel.hidden) refresh(panel);
      return;
    }
    panel = document.createElement('div');
    panel.className = 'anki-panel';
    panel.innerHTML =
      "<label><input type='checkbox' class='anki-sheikh' checked> <span class='anki-sheikh-label'></span></label>" +
      "<label><input type='checkbox' class='anki-mine' checked> <span class='anki-mine-label'></span></label>" +
      "<button type='button' class='anki-download'>تحميل الملف</button>" +
      "<p class='anki-status' role='status'></p>" +
      "<p class='anki-help'>في أنكي: File ← Import، ونوع الملاحظة «Basic / أساسي». ولو عدّلت ملاحظة ثم حمّلت الملف واستوردته من جديد، تتحدّث بطاقتها ولا تتكرر.</p>";
    box.appendChild(panel);
    btn.setAttribute('aria-expanded', 'true');
    panel.querySelector('.anki-download').addEventListener('click', () => {
      const result = build({ sheikh: panel.querySelector('.anki-sheikh').checked, mine: panel.querySelector('.anki-mine').checked });
      const status = panel.querySelector('.anki-status');
      if(!result.count){ status.textContent = 'لا توجد ملاحظات بهذا الاختيار في هذا المحور.'; return; }
      download(result.text, result.filename);
      status.textContent = 'تم تجهيز ' + toAr(result.count) + ' بطاقة.';
    });
    refresh(panel);
  }
  function refresh(panel){
    const sheikh = sheikhCards().length, mine = myCards(false).length;
    panel.querySelector('.anki-sheikh-label').textContent = 'ملاحظات الشيوخ بعد تعديلاتي (' + toAr(sheikh) + ')';
    panel.querySelector('.anki-mine-label').textContent = 'ملاحظاتي (' + toAr(mine) + ')';
    panel.querySelector('.anki-sheikh').disabled = !sheikh;
    panel.querySelector('.anki-sheikh').closest('label').hidden = !sheikh;
    panel.querySelector('.anki-status').textContent = !sheikh && !mine ? 'لا توجد ملاحظات في هذا المحور بعد.' : '';
  }

  window.TadabburAnki = { build, toggle };
})();
