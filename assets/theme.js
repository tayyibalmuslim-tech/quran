/* ============================================
   theme.js — المظهر الليلي لمصحف التدبر
   يحمّله firebase-sync.js في كل الصفحات، وsurah.html مباشرة.
   ألوان وعرض فقط: لا يقرأ الملاحظات أو العلامات ولا يكتب فيها.
   الاختيار محفوظ على الجهاز في مفتاح quran-theme.
   ============================================ */
(function(){
  if(window.TadabburTheme) return;
  var KEY = 'quran-theme', root = document.documentElement;
  var D = 'html[data-theme="dark"]';

  var css = `
  #themeToggle{ position:fixed; left:14px; bottom:64px; z-index:8450; width:44px; height:44px; border-radius:50%;
    display:flex; align-items:center; justify-content:center; padding:0; cursor:pointer;
    background:#FBF8F1; color:#7C6329; border:1px solid #A8863B; box-shadow:0 4px 14px rgba(0,0,0,.18); }
  [data-theme-slot] #themeToggle, .top-nav #themeToggle{ position:static; width:40px; height:40px; border-radius:10px; box-shadow:none; flex:none; }
  #themeToggle:focus-visible{ outline:3px solid #A8863B; outline-offset:2px; }
  @media print{ #themeToggle{ display:none !important; } }
  @media screen{
  ${D}{ color-scheme:dark;
    --paper:#14110D; --paper-2:#241F19; --ink:#ECE4D2; --ink-soft:#A99F8C; --gold:#C9A55A; --gold-deep:#D9BC7A;
    --line:#3A3226; --card:#1E1A15; --verse-green:#7CC596; --ayah:#7CC596; --error:#F08A80; --success:#7CC596;
    --mahwar-bg:var(--night-mahwar-bg,#2B2838); --mahwar-text:var(--night-mahwar-text,#BDB6F0); }
  ${D} body{ background-color:var(--paper); color:var(--ink); }
  ${D} #themeToggle{ background:#1E1A15; color:#D9BC7A; border-color:#C9A55A; }
  ${D} [role="note"][style*="#FFF3CD"]{ background:#2A2416 !important; color:#E3CF9A !important; border-bottom-color:#6B5620 !important; }

  /* أسطح كانت بيضاء ثابتة */
  ${D} :is(.note-toolbar select,.note-toolbar input[type="color"],.color-trigger,.color-popup,.color-popup-footer button,.hl-trigger,.hl-popup,.hl-popup .hl-none,.verse-add-btn,.verse-search-box input,.verse-range-box select,.verse-range-field input,.sl-bar select,.sl-note,.sl-editor,.sl-toolbar button,.sl-editable,.sl-tags-input,.note-tags-input,.sl-cancel,.sheikh-layer .note-editor.sl-rich-editor,.pm-tools button,.pm-note,.pm-note-group .note-editor.pm-editor,.sg-form,.sg-panel,.nt-dialog input,.nt-dialog textarea,.nt-dialog select){ background-color:#241F19; }
  ${D} :is(input,select,textarea,.color-popup-footer button,.hl-trigger,.sl-toolbar button){ color:var(--ink); }
  ${D} .note-toolbar button:hover{ background:rgba(255,255,255,.09); }
  ${D} .note-item.note-done{ background:rgba(236,228,210,.04); }
  ${D} .sg-bar{ background:#2E281F; }
  ${D} .sg-panel.done{ background:#1B2A20; }

  ${D} :is(.sg-face,.sg-log li){ background:#1E1A15; }
  ${D} .sg-panel.done .sg-face{ background:#1B2A20; }
  ${D} :is(.t-hifz,.pm-box.pm-hifz:not(:has(input:checked)),.pm-tab-hifz,.pm-section.pm-hifz,.sg-c-hifz){ --t:#6CC28A; }
  ${D} :is(.t-muraja,.pm-box.pm-muraja:not(:has(input:checked)),.pm-tab-muraja,.pm-section.pm-muraja,.sg-c-muraja){ --t:#8DB6E0; }
  ${D} :is(.t-qiraa,.pm-box.pm-qiraa:not(:has(input:checked)),.pm-tab-qiraa,.pm-section.pm-qiraa,.sg-c-qiraa){ --t:#D9BC7A; }
  ${D} :is(.t-tafsir,.pm-box.pm-tafsir:not(:has(input:checked)),.pm-tab-tafsir,.pm-section.pm-tafsir,.sg-c-tafsir){ --t:#DB97B6; }

  /* نص فوق خلفية ذهبية أو ملونة فاتحة */
  ${D} :is(.note-add-btn:hover,.note-toolbar button.active,.verse-range-add-btn,.note-save-btn,.sl-save,.tag-suggest-item:hover,.tag-suggest-item:focus-visible,.anki-export-btn,.anki-download,.tdb-dock-btn:hover,.tdb-dock-mode[aria-pressed="true"],.muqaddimah-icon,.sg-go,.sg-ok,.sg-extend,.sg-next,.filters [aria-pressed="true"]){ color:#14110D !important; }
  ${D} .wq::after{ color:#14110D; }

  /* ألوان دلالية */
  ${D} :is(.sem-aya,.sg-hifz){ color:#7CC596; }
  ${D} .sem-hadith{ color:#C9A6EE; }
  ${D} .sg-muraja{ color:#8DB6E0; }
  ${D} .sg-qiraa{ color:#D9BC7A; }
  ${D} .sg-tafsir{ color:#DB97B6; }
  ${D} .src-badge{ color:#8DB6E0; }
  ${D} :is(.sl-updated,.sg-timeout){ color:#E5A864; }
  ${D} :is(.note-item .note-delete-btn,.sl-del,.pm-tools button:last-child,.pm-note-actions .pm-del,.sg-err,.sg-end,#manage .manage-remove,.nt-status){ color:#F08A80; }
  ${D} .field-value.empty, ${D} .note-editable:empty::before, ${D} #search::placeholder{ color:#978C78; }

  /* التظليل المحفوظ يبقى بلونه ونصه داكن */
  ${D} mark[class*="hl-"]{ color:#2B2620; }
  ${D} :is(.verses-text,.pm-verses,.tafsir-ayah) mark[class*="hl-"]{ color:#1D5E34; }

  /* نص لوّنه المستخدم داخل ملاحظاته: عرض معكوس الإضاءة فقط، والمحفوظ لا يتغير */
  ${D} :is(.note-text,.note-editable,.sl-editable) [style*="background"]{ color:#2B2620; }
  ${D} :is(.note-text,.note-editable,.sl-editable) :is(font[color],[style^="color"],[style*=" color"]):not([style*="background"],[style*="background"] *,:has([style*="background"])){ filter:invert(1) hue-rotate(180deg); }
  ${D} :is(.note-text,.note-editable,.sl-editable) :is(font[color],[style^="color"],[style*=" color"]) :is(font[color],[style^="color"],[style*=" color"]){ filter:none !important; }

  /* صفحة الهاشتاجات (ألوانها ثابتة) */
  ${D} body > a, ${D} main > a, ${D} .card a{ color:var(--gold-deep,#D9BC7A); }
  ${D} .card{ background-color:#1E1A15; border-color:#3A3226; }
  ${D} .card .verse{ border-color:#3A3226; }
  ${D} :is(.meta,#status,.src-filter){ color:#A99F8C; }

  /* شاشة الدخول وشريحة الحساب */
  ${D} #tc-overlay{ background-color:#14110D; }
  ${D} .tc-box, ${D} #tc-chip{ background:#1E1A15; border-color:#3A3226; color:#A99F8C; }
  ${D} .tc-head h2, ${D} #tc-chip .tc-chip-email{ color:#D9BC7A; }
  ${D} :is(.tc-sub,.tc-note,.tc-field label,#tc-chip button){ color:#A99F8C; }
  ${D} .tc-tabs, ${D} #tc-chip button{ border-color:#3A3226; }
  ${D} .tc-tab:not(.active){ background:#14110D; color:#A99F8C; }
  ${D} .tc-tab.active, ${D} .tc-submit{ background:#C9A55A; color:#14110D; }
  ${D} .tc-field input{ background:#14110D; border-color:#3A3226; color:#ECE4D2; }
  ${D} .tc-msg.error{ color:#F08A80; }
  ${D} .tc-msg.success{ color:#7CC596; }
  }`;

  /* هاشتاجات: أزرارها وحقولها بلا أصناف، فتُحصر بالصفحة نفسها */
  if(/hashtags\.html$/.test(location.pathname)) css += `
  @media screen{
  ${D} body :is(input,select,button:not(#themeToggle,.tc-tab,.tc-submit)){ background-color:#1E1A15; border-color:#3A3226; color:#D9BC7A; }
  ${D} body a{ color:#D9BC7A; }
  ${D} body button[aria-pressed="true"]{ background-color:#C9A55A !important; color:#14110D !important; }
  }`;

  var st = document.createElement('style');
  st.id = 'themeStyle'; st.textContent = css;
  document.head.appendChild(st);

  function saved(){ try{ return localStorage.getItem(KEY) === 'dark'; }catch(e){ return false; } }
  function dark(){ return root.getAttribute('data-theme') === 'dark'; }
  /* لون المحور يختلف من صفحة لأخرى: نشتق منه درجة ليلية بدل توحيده */
  function mahwar(){
    var c = getComputedStyle(root).getPropertyValue('--mahwar-text').trim();
    if(!c || !/^#[0-9a-f]{6}$/i.test(c)) return;
    var n = [1,3,5].map(function(i){ return parseInt(c.substr(i,2),16); });
    function mix(t,k){ return 'rgb(' + n.map(function(v,i){ return Math.round(v*k + t[i]*(1-k)); }).join(',') + ')'; }
    root.style.setProperty('--night-mahwar-text', mix([255,255,255],.38));
    root.style.setProperty('--night-mahwar-bg', mix([24,20,16],.3));
  }
  var btn;
  var MOON = '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>';
  var SUN = '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5"/>';
  function apply(on){
    if(on && !dark()) mahwar();
    if(on) root.setAttribute('data-theme','dark'); else root.removeAttribute('data-theme');
    if(!btn) return;
    btn.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (on ? SUN : MOON) + '</svg>';
    btn.title = on ? 'المظهر النهاري' : 'المظهر الليلي';
    btn.setAttribute('aria-label', btn.title);
  }
  function mount(){
    btn = document.createElement('button');
    btn.type = 'button'; btn.id = 'themeToggle';
    btn.addEventListener('click', function(){
      var on = !dark();
      try{ localStorage.setItem(KEY, on ? 'dark' : 'light'); }catch(e){}
      apply(on);
    });
    (document.querySelector('[data-theme-slot]') || document.querySelector('.top-nav') || document.body).appendChild(btn);
    apply(dark());
  }
  window.TadabburTheme = { set:apply, isDark:dark };
  apply(saved());
  if(document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
  window.addEventListener('storage', function(e){ if(e.key === KEY) apply(saved()); });
})();
