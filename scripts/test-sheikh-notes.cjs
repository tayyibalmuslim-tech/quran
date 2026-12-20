// NODE_PATH=/path/to/node_modules node scripts/test-sheikh-notes.cjs   (jsdom 26)
// يغطي: طبقة ملاحظات الشيوخ، إصلاح تضخم الهايلايت، صفحة الهاشتاجات، ومسارات مجلدات السور.
const {JSDOM,ResourceLoader,VirtualConsole}=require('jsdom');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');

// بيانات تجريبية تحلّ محل ملفات data/ الحقيقية (الفارغة) أثناء الاختبار
const SOURCES=`window.TAFSIR_SOURCES={t1:{sheikh:"الشيخ الأول",short:"الأول",series:"سلسلة الاختبار",base:"https://lessons.test/",lectures:{3:{t:"الدرس الثالث",f:"s/03.html"}}},
t2:{sheikh:"الشيخ الثاني",short:"الثاني",series:"سلسلة ثانية",base:"https://lessons.test/b/",lectures:{}}};`;
const notes=(v=1)=>`window.SHEIKH_NOTES=window.SHEIKH_NOTES||{};window.SHEIKH_NOTES[49]=[
{id:"049_t1_001",src:"t1",at:"intro",k:"intro",html:"مقصد السورة الأدب",tags:["الأخوة"],refs:[{l:3,sec:"u0"}],v:1},
{id:"049_t1_002",src:"t1",at:[6,6],k:"tafsir",html:"التثبت قبل الحكم<img src=x onerror=\\"window.__xss=1\\"><script>window.__xss=2<\/script>",tags:["التثبت_من_الأخبار"],refs:[{l:3,sec:"u2"}],v:${v}},
{id:"049_t1_003",src:"t1",at:[6,6],k:"gharib",word:"فَاسِقُۢ",short:"خارج عن الطاعة",detail:"أصل الفسق الخروج",tags:["البيان_القرآني"],refs:[{l:3,sec:"u2"}],v:1},
{id:"049_t2_001",src:"t2",at:[9,10],k:"hidaya",html:"الإصلاح أولًا",tags:["العدل"],refs:[{l:5}],v:1},
{id:"049_t1_004",src:"t1",at:[14,14],k:"tafsir",html:"على الصفحة الثانية",tags:[],refs:[],v:1},
{id:"049_bad",src:"none",at:[1,1],k:"tafsir",html:"مصدر غير مسجل",v:1}];`;
let notesVersion=1;
const FAKE={'/data/sheikh-notes/index.js':()=> 'window.SHEIKH_NOTES_INDEX=[49];','/data/tafsir-sources.js':()=>SOURCES,'/data/sheikh-notes/049.js':()=>notes(notesVersion)};

class Resources extends ResourceLoader {
  fetch(url){const u=new URL(url);
    if(u.hostname!=='quran.test'||u.pathname.endsWith('firebase-sync.js'))return Promise.resolve(Buffer.from(''));
    if(FAKE[u.pathname])return Promise.resolve(Buffer.from(FAKE[u.pathname]()));
    return Promise.resolve(fs.readFileSync(path.join(root,u.pathname)));}
}
async function fixture(file,saved={},opts={}){
  const errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));vc.on('error',e=>errors.push(String(e)));
  const dom=new JSDOM(fs.readFileSync(path.join(root,file.split('?')[0]),'utf8'),{url:'https://quran.test/'+file,runScripts:'dangerously',resources:new Resources(),virtualConsole:vc,pretendToBeVisual:true,beforeParse(w){
    Object.entries(saved).forEach(([k,v])=>w.localStorage.setItem(k,v));
    w.fetch=async url=>{const p=new URL(url,w.location.href).pathname;const f=path.join(root,p);return {ok:fs.existsSync(f),text:async()=>fs.readFileSync(f,'utf8'),json:async()=>JSON.parse(fs.readFileSync(f,'utf8'))};};
    w.scrollTo=()=>{};w.document.execCommand=()=>false;w.document.queryCommandState=()=>false;w.document.queryCommandSupported=()=>false;
    w.Range.prototype.getBoundingClientRect=()=>({left:0,top:0,width:10,height:10,bottom:10,right:10});
    w.confirm=()=>true;if(opts.cloud)w.TadabburCloud=opts.cloud;
  }});
  await new Promise(r=>dom.window.addEventListener('load',r));
  await new Promise(r=>setTimeout(r,150));
  assert.deepEqual(errors,[],file);return dom;
}
const data=w=>Object.fromEntries(Object.keys(w.localStorage).map(k=>[k,w.localStorage.getItem(k)]));
const P1='surahs/049-al-hujurat/mahawir-pages/01-adab-alukhuwwa-alimaniyya.html';
const P2='surahs/049-al-hujurat/mahawir-pages/02-haqiqat-aliman-wakhitam-alssura.html';
const P0='surahs/049-al-hujurat/mahawir-pages/00-muqaddimat-alsurah.html';
const toAr=n=>String(n).replace(/\d/g,x=>'٠١٢٣٤٥٦٧٨٩'[x]);
const blockOf=(d,n)=>[...d.querySelectorAll('.ayah-note-block')].find(b=>b.querySelector('.tafsir-ayah').textContent.includes('('+toAr(n)+')'));
async function highlightFirstWords(w,block){
  const d=w.document,t=block.querySelector('.tafsir-ayah').firstChild,r=d.createRange();r.setStart(t,0);r.setEnd(t,5);
  const sel=w.getSelection();sel.removeAllRanges();sel.addRange(r);d.dispatchEvent(new w.Event('selectionchange'));
  await new Promise(res=>setTimeout(res,420));d.querySelector('#selectionMenu button[data-action="hl-yellow"]').click();
}

(async()=>{
  /* ---------- 1) الطبقة تُعرض تحت الآيات الصحيحة، بأمان ---------- */
  let dom=await fixture(P1),w=dom.window,d=w.document;
  assert(w.TadabburSheikhLayer,'layer loaded');
  assert.equal(d.querySelectorAll('main > .sl-bar').length,1);
  let b6=blockOf(d,6);
  assert.deepEqual([...b6.querySelectorAll('.sl-note')].map(n=>n.dataset.id),['049_t1_002','049_t1_003']);
  assert(b6.querySelector('.sheikh-layer').nextElementSibling.classList.contains('notes-list'),'layer sits above user notes');
  assert.equal(blockOf(d,9).querySelectorAll('.sl-note').length,1);
  assert.equal(blockOf(d,9).querySelector('.sl-range').textContent,'الآيات ٩–١٠');
  assert.equal(d.querySelectorAll('.sl-note').length,3,'unknown source and other-page notes are skipped');
  assert.equal(w.__xss,undefined);assert.equal(b6.querySelectorAll('img,script').length,0);
  const link=b6.querySelector('.sl-src a');assert.equal(link.href,'https://lessons.test/s/03.html#u2');assert.equal(link.textContent,'المحاضرة ٣ ↗');
  assert(blockOf(d,9).querySelector('.sl-src').textContent.includes('المحاضرة ٥'),'unregistered lecture shown as text');
  assert.equal(b6.querySelector('.sl-tags a').getAttribute('href'),'https://quran.test/hashtags.html#'+encodeURIComponent('التثبت_من_الأخبار'));
  const more=b6.querySelector('.sl-more'),detail=b6.querySelector('.sl-detail');
  assert(detail.hidden);more.click();assert(!detail.hidden);assert.equal(more.getAttribute('aria-expanded'),'true');
  assert.equal(d.querySelectorAll('.sl-sheikh option').length,3,'sheikh filter lists both sheikhs');

  /* ---------- 2) التعديل فوق الأصل + الحذف والاستعادة + تمت المراجعة ---------- */
  // التعديل بنفس محرر ملاحظاتي: كل أدوات الشريط، وإلغاء يرجع الملاحظة كما هي
  b6.querySelector('[data-id="049_t1_002"] .sl-edit').click();
  let ed=b6.querySelector('.note-editor.sl-rich-editor.open');assert(ed,'sheikh note opens the same editor as my notes');
  const tb=ed.querySelector('.note-toolbar'),own=d.querySelector('.ayah-note-block .note-toolbar');
  ['bold','italic','underline','fontSize','foreColor','hilite','insertVerse','resetSizeHighlight','removeFormat'].forEach(c=>assert(tb.querySelector('[data-cmd="'+c+'"]'),'tool '+c));
  assert.deepEqual([...tb.querySelectorAll('[data-cmd]')].map(x=>x.dataset.cmd),[...own.querySelectorAll('[data-cmd]')].map(x=>x.dataset.cmd),'same tools as my notes, same order');
  assert(tb.querySelector('.color-popup')&&tb.querySelector('.hl-popup'),'color and highlight pickers wired');
  assert(ed.querySelector('.note-tags-input'),'hashtags field');
  await new Promise(r=>setTimeout(r,50));
  if(w.TadabburNoteTools){ed.querySelector('.note-cancel-btn').click();b6.querySelector('[data-id="049_t1_002"] .sl-edit').click();ed=b6.querySelector('.sl-rich-editor');assert(/⚡/.test(ed.querySelector('.note-toolbar').textContent),'writing shortcuts in the sheikh editor');}
  ed.querySelector('[data-cmd="insertVerse"]').click();
  assert(d.getElementById('verseModalOverlay').classList.contains('open'),'insert-verse opens the verse picker');
  d.getElementById('verseModalClose').click();
  assert.match(ed.querySelector('.note-editable').innerHTML,/./,'opens with the current text');
  ed.querySelector('.note-cancel-btn').click();
  assert(!b6.querySelector('.sl-rich-editor')&&b6.querySelector('[data-id="049_t1_002"] .sl-edit'),'cancel restores the note');
  b6.querySelector('[data-id="049_t1_002"] .sl-edit').click();
  ed=b6.querySelector('.sl-rich-editor');ed.querySelector('.note-editable').innerHTML='تعديلي <b>المهم</b><img src=y>';
  ed.querySelector('.note-tags-input').value='#الصبر #الصبر #التوكل';ed.querySelector('.note-save-btn').click();
  let n2=b6.querySelector('[data-id="049_t1_002"]');
  assert.equal(n2.querySelector('.sl-text').firstElementChild.innerHTML,'تعديلي <b>المهم</b>');assert(n2.querySelector('.sl-badge'));
  assert.deepEqual([...n2.querySelectorAll('.sl-tags a')].map(a=>a.textContent),['#الصبر','#التوكل']);
  b6.querySelector('[data-id="049_t1_003"] .sl-done-box').click();
  blockOf(d,9).querySelector('.sl-del').click();
  assert.equal(blockOf(d,9).querySelectorAll('.sheikh-layer').length,0);
  assert.equal(d.querySelector('.sl-trash-btn').textContent,'المحذوفات (١)');
  let saved=data(w);const ovKey='quran-tadabbur-sheikh-ov-49-01-adab-alukhuwwa-alimaniyya';
  const ov=JSON.parse(saved[ovKey]).data;
  assert.deepEqual(ov['049_t1_002'],{html:'تعديلي <b>المهم</b>',tags:['الصبر','التوكل'],baseV:1});
  assert.deepEqual(ov['049_t1_003'],{done:true});assert.deepEqual(ov['049_t2_001'],{hidden:true});
  assert(!saved['quran-tadabbur-notes-49-01-adab-alukhuwwa-alimaniyya'],'user notes untouched');
  w.close();

  // إعادة التحميل تحفظ كل شيء، والاستعادة ترجع الملاحظة
  dom=await fixture(P1,saved);w=dom.window;d=w.document;b6=blockOf(d,6);
  assert.equal(b6.querySelector('[data-id="049_t1_002"] .sl-text').textContent,'تعديلي المهم');
  assert(b6.querySelector('[data-id="049_t1_003"]').classList.contains('sl-done'));
  d.querySelector('.sl-trash-btn').click();d.querySelector('.sl-restore').click();
  assert.equal(blockOf(d,9).querySelectorAll('.sl-note').length,1);assert(d.querySelector('.sl-trash-btn').hidden);
  // ↩ الأصل
  b6.querySelector('[data-id="049_t1_002"] .sl-revert').click();
  assert.equal(b6.querySelector('[data-id="049_t1_002"] .sl-text').textContent,'التثبت قبل الحكم');
  // الفلاتر
  d.querySelector('.sl-view').value='mine';d.querySelector('.sl-view').dispatchEvent(new w.Event('change'));assert(d.body.classList.contains('sl-view-mine'));
  d.querySelector('.sl-sheikh').value='الشيخ الثاني';d.querySelector('.sl-sheikh').dispatchEvent(new w.Event('change'));
  assert.equal(d.querySelectorAll('.sl-note').length,1);
  saved=data(w);w.close();
  dom=await fixture(P1,saved);d=dom.window.document;
  assert(d.body.classList.contains('sl-view-mine'));assert.equal(d.querySelector('.sl-sheikh').value,'الشيخ الثاني');
  saved['quran-tadabbur-layer-v1']=JSON.stringify({view:'all',sheikh:''});dom.window.close();

  /* ---------- 3) تحديث الأصل بعد تعديل المستخدم ---------- */
  saved[ovKey]=JSON.stringify({ts:5,data:{'049_t1_002':{html:'نسختي',baseV:1}}});
  notesVersion=2;dom=await fixture(P1,saved);w=dom.window;d=w.document;b6=blockOf(d,6);
  let upd=b6.querySelector('[data-id="049_t1_002"] .sl-updated');assert(upd,'update notice shown');
  assert(upd.querySelector('.sl-orig').hidden);upd.querySelector('.sl-show-new').click();assert(!upd.querySelector('.sl-orig').hidden);
  upd.querySelector('.sl-adopt').click();
  assert.equal(b6.querySelector('[data-id="049_t1_002"] .sl-text').textContent,'التثبت قبل الحكم');
  assert.equal(JSON.parse(w.localStorage.getItem(ovKey)).data['049_t1_002'],undefined);
  notesVersion=1;w.close();

  /* ---------- 4) المقدمة والصفحة الثانية وسورة بلا ملاحظات ---------- */
  dom=await fixture(P0);d=dom.window.document;
  assert.deepEqual([...d.querySelectorAll('.sl-note')].map(n=>n.dataset.id),['049_t1_001']);dom.window.close();
  dom=await fixture(P2);d=dom.window.document;
  assert.deepEqual([...d.querySelectorAll('.sl-note')].map(n=>n.dataset.id),['049_t1_004']);dom.window.close();
  dom=await fixture('surahs/020-taha/mahawir-pages/01-quran-tadhkirah.html');
  assert.equal(dom.window.TadabburSheikhLayer,undefined,'layer not loaded for surahs without notes');
  assert.equal(dom.window.document.querySelectorAll('.sl-bar').length,0);dom.window.close();

  /* ---------- 5) الهايلايت: حفظ مختصر، بلا تكرار للواجهة، وترحيل السجل القديم ---------- */
  dom=await fixture(P1);w=dom.window;d=w.document;b6=blockOf(d,6);
  await highlightFirstWords(w,blockOf(d,1));
  saved=data(w);const hlKey='quran-tadabbur-hl-49-01-adab-alukhuwwa-alimaniyya';
  const stored=JSON.parse(saved[hlKey]).data;const id=Object.keys(stored)[0];
  assert.equal(stored[id].v,2);assert(saved[hlKey].length<2000,'compact highlight record ('+saved[hlKey].length+' bytes)');
  const legacyHtml=blockOf(d,1).closest('.field-value').innerHTML; // واجهة كاملة كما كانت تُحفظ قديمًا
  w.close();
  for(let round=0;round<3;round++){
    dom=await fixture(P1,saved);w=dom.window;d=w.document;
    const fv=blockOf(d,1).closest('.field-value');
    assert.equal(fv.querySelectorAll('mark.hl-yellow').length,1,'highlight restored');
    assert.equal(blockOf(d,1).querySelectorAll('.note-tags-input').length,1,'no duplicated tag input');
    assert.equal(blockOf(d,1).querySelectorAll('.color-popup').length,1,'no duplicated color popup');
    assert.equal(blockOf(d,6).querySelectorAll('.sheikh-layer').length,1,'layer not duplicated');
    saved=data(w);w.close();
  }
  // سجل قديم متضخم (innerHTML كامل مع واجهة مكررة) يُرحَّل للصيغة المختصرة
  saved[hlKey]=JSON.stringify({ts:1,data:{[id]:legacyHtml+legacyHtml.slice(0,50)}});
  dom=await fixture(P1,saved);w=dom.window;d=w.document;
  assert.equal(blockOf(d,1).querySelectorAll('mark.hl-yellow').length,1);
  assert.equal(blockOf(d,1).querySelectorAll('.note-tags-input').length,1);
  const migrated=JSON.parse(w.localStorage.getItem(hlKey));assert.equal(migrated.data[id].v,2);
  assert(w.localStorage.getItem(hlKey).length<2000);w.close();

  /* ---------- 6) صفحة الهاشتاجات تجمع ملاحظات الشيوخ بتعديلات المستخدم ---------- */
  const hs={'quran-tadabbur-sheikh-ov-49-01-adab-alukhuwwa-alimaniyya':JSON.stringify({ts:9,data:{'049_t1_002':{html:'معدلة',tags:['الصبر']},'049_t2_001':{hidden:true}}}),
    'quran-tadabbur-notes-49-01-adab-alukhuwwa-alimaniyya':JSON.stringify({ts:9,data:{'tafsir-49-1-6':[{html:'ملاحظتي',tags:['الصبر']}]}})};
  dom=await fixture('hashtags.html',hs);w=dom.window;d=w.document;
  const cards=()=>[...d.querySelectorAll('.card')];
  assert.equal(cards().length,4,'intro + edited tafsir + gharib + user note (hidden excluded)');
  const edited=cards().find(c=>c.querySelector('.note').textContent==='معدلة');
  assert(edited.querySelector('.src-badge').textContent.includes('الشيخ الأول'));
  assert.equal(edited.querySelector('.meta').getAttribute('href'),'surahs/049-al-hujurat/mahawir-pages/01-adab-alukhuwwa-alimaniyya.html#n=049_t1_002');
  assert.equal(cards()[0].querySelector('.meta').textContent,'سورة الحجرات — مقدمة السورة');
  d.querySelector('#source').value='mine';d.querySelector('#source').dispatchEvent(new w.Event('change'));
  assert.equal(cards().length,1);assert.equal(cards()[0].querySelector('.note').textContent,'ملاحظتي');
  d.querySelector('#source').value='sheikhs';d.querySelector('#source').dispatchEvent(new w.Event('change'));
  assert.equal(cards().length,3);
  w.location.hash=encodeURIComponent('الصبر');await new Promise(r=>setTimeout(r,10));assert.equal(cards().length,1);
  w.close();
  // تعديلات سحابية بلا ملاحظات شخصية لا تُفشل التحميل
  const cloud={ready:Promise.resolve(),loadAllNotes:async()=>[{id:'49_01-adab-alukhuwwa-alimaniyya',sheikhOverridesTs:Date.now()+1e4,sheikhOverrides:JSON.stringify({'049_t1_003':{hidden:true}})}]};
  dom=await fixture('hashtags.html',{},{cloud});d=dom.window.document;
  assert.equal(d.querySelectorAll('.card').length,3);assert(!d.querySelector('#status').textContent.includes('تعذر'));dom.window.close();

  /* ---------- 7) مجلدات السور: النبأ والنازعات تفتحان ---------- */
  for(const id of [78,79,2,49]){
    dom=await fixture('surah.html?id='+id);await new Promise(r=>setTimeout(r,100));
    const txt=dom.window.document.getElementById('content').textContent;
    assert(!txt.includes('لم يتم إعداد محتوى هذه السورة'),'surah '+id+' opens');
    assert(dom.window.document.querySelector('a[href*="mahawir-pages/"]'),'surah '+id+' lists its pages');dom.window.close();
  }
  const list=JSON.parse(fs.readFileSync(path.join(root,'data/surahs-list.json'),'utf8'));
  list.filter(s=>s.folder).forEach(s=>assert(fs.existsSync(path.join(root,s.folder,'info.json')),s.folder));
  assert.equal(list.filter(s=>s.folder).length,fs.readdirSync(path.join(root,'surahs')).length);

  console.log('PASS: sheikh layer placement/safety/links/gharib detail; edit-over-original, done, delete/restore, revert, filters persist; original-updated notice; intro/second page/no-data surah; compact highlights without UI duplication + legacy migration; hashtags merge/overrides/source filter/cloud overrides; surah folders (78, 79).');
})().catch(e=>{console.error(e);process.exit(1);});
