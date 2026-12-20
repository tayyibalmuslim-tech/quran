// NODE_PATH=/path/to/node_modules node scripts/test-hashtags-anki.cjs   (jsdom 26)
// يغطي: تنظيف الهاشتاجات وتوحيد صيغها، الاقتراح أثناء الكتابة، إعادة التسمية/الدمج/الإزالة،
// الانتقال إلى الملاحظة، وبطاقات أنكي للمحور بنسخة المستخدم المعدّلة.
const {JSDOM,ResourceLoader,VirtualConsole}=require('jsdom');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const FAKE={
 '/data/sheikh-notes/index.js':'window.SHEIKH_NOTES_INDEX=[49];',
 '/data/tafsir-sources.js':'window.TAFSIR_SOURCES={t1:{sheikh:"الشيخ الأول",series:"سلسلة الاختبار",base:"https://lessons.test/",lectures:{3:{t:"د3",f:"s/03.html"}}}};',
 '/data/sheikh-notes/049.js':`window.SHEIKH_NOTES={49:[
  {id:"049_t1_002",src:"t1",at:[6,6],k:"tafsir",html:"النص الخام للشيخ",tags:["التثبت_من_الأخبار"],refs:[{l:3,sec:"u2"}],v:1},
  {id:"049_t1_003",src:"t1",at:[6,6],k:"gharib",word:"فَاسِقُۢ",short:"خارج عن الطاعة",detail:"أصل الفسق الخروج",tags:["الأخوة"],refs:[{l:3}],v:1},
  {id:"049_t1_005",src:"t1",at:[9,10],k:"hidaya",html:"محذوفة عندي",tags:["العدل"],refs:[],v:1}]};`
};
class Resources extends ResourceLoader {
 fetch(url){const u=new URL(url);
  if(u.hostname!=='quran.test'||u.pathname.endsWith('firebase-sync.js'))return Promise.resolve(Buffer.from(''));
  if(FAKE[u.pathname])return Promise.resolve(Buffer.from(FAKE[u.pathname]));
  return Promise.resolve(fs.readFileSync(path.join(root,u.pathname)));}
}
const downloads=[];
async function fixture(file,saved={},opts={}){
 const errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));
 const dom=new JSDOM(fs.readFileSync(path.join(root,file.split('#')[0]),'utf8'),{url:'https://quran.test/'+file,runScripts:'dangerously',resources:new Resources(),virtualConsole:vc,pretendToBeVisual:true,beforeParse(w){
  Object.entries(saved).forEach(([k,v])=>w.localStorage.setItem(k,v));
  w.fetch=async url=>{const p=new URL(url,w.location.href).pathname;const f=path.join(root,p);return {ok:fs.existsSync(f),text:async()=>fs.readFileSync(f,'utf8'),json:async()=>JSON.parse(fs.readFileSync(f,'utf8'))};};
  w.scrollTo=()=>{};w.Element.prototype.scrollIntoView=function(){w.__scrolled=this;};
  w.document.execCommand=()=>false;w.document.queryCommandState=()=>false;w.document.queryCommandSupported=()=>false;
  w.confirm=()=>true;w.prompt=()=>opts.prompt;w.alert=m=>{throw Error('alert: '+m);};
  w.URL.createObjectURL=b=>{downloads.push(b);return 'blob:x';};w.URL.revokeObjectURL=()=>{};
  if(opts.cloud)w.TadabburCloud=opts.cloud;
 }});
 await new Promise(r=>dom.window.addEventListener('load',r));await new Promise(r=>setTimeout(r,150));
 assert.deepEqual(errors,[],file);return dom;
}
const data=w=>Object.fromEntries(Object.keys(w.localStorage).map(k=>[k,w.localStorage.getItem(k)]));
const toAr=n=>String(n).replace(/\d/g,x=>'٠١٢٣٤٥٦٧٨٩'[x]);
const blockOf=(d,n)=>[...d.querySelectorAll('.ayah-note-block')].find(b=>b.querySelector('.tafsir-ayah').textContent.includes('('+toAr(n)+')'));
const P1='surahs/049-al-hujurat/mahawir-pages/01-adab-alukhuwwa-alimaniyya.html';
const NK='quran-tadabbur-notes-49-01-adab-alukhuwwa-alimaniyya',OK='quran-tadabbur-sheikh-ov-49-01-adab-alukhuwwa-alimaniyya';

(async()=>{
 /* ---------- 1) تنظيف الهاشتاج عند الحفظ + معرّف ثابت للملاحظة ---------- */
 let dom=await fixture(P1),w=dom.window,d=w.document,b=blockOf(d,6);
 b.querySelector('.note-add-btn').click();b.querySelector('.note-editable').textContent='ملاحظتي على التثبت';
 b.querySelector('.note-tags-input').value='#الصّبـر، #الصبر #أخوة؛#--';b.querySelector('.note-save-btn').click();
 let saved=data(w),mine=JSON.parse(saved[NK]).data;const g6=Object.keys(mine)[0];
 assert.deepEqual(mine[g6][0].tags,['الصبر','أخوة'],'diacritics/tatweel stripped, variants deduplicated, junk dropped');
 assert.match(mine[g6][0].id,/^[a-z0-9]{6,}$/);const myId=mine[g6][0].id;
 // الاقتراحات: من الهاشتاجات المستعملة + القائمة الثابتة، ولا تقترح ما كُتب
 b.querySelector('.note-add-btn').click();const input=b.querySelector('.note-tags-input');
 input.value='#الص';input.dispatchEvent(new w.Event('input'));await new Promise(r=>setTimeout(r,60));
 let sug=[...b.querySelectorAll('.tag-suggest-item')].map(x=>x.textContent);
 assert(sug.includes('#الصبر'),'suggests used tag');assert(sug.includes('#الصلاة'),'suggests fixed list tag');
 b.querySelector('.tag-suggest-item').click();assert.equal(input.value,'#'+sug[0].slice(1)+' ');
 input.value='#الصبر ';input.dispatchEvent(new w.Event('input'));
 assert(![...b.querySelectorAll('.tag-suggest-item')].some(x=>x.textContent==='#الصبر'),'already used tag not suggested');
 b.querySelector('.note-cancel-btn').click();
 assert.equal(b.querySelector('.note-item a').getAttribute('href'),'https://quran.test/hashtags.html#'+encodeURIComponent('الصبر'));
 // تعديل ملاحظة الشيخ: نص وهاشتاج، وحذف أخرى
 b.querySelector('[data-id="049_t1_002"] .sl-edit').click();
 b.querySelector('.sl-rich-editor .note-editable').innerHTML='نصي <b>المعدّل</b> للشيخ';b.querySelector('.sl-rich-editor .note-tags-input').value='#الاخوة #التثبت_من_الأخبار';b.querySelector('.sl-rich-editor .note-save-btn').click();
 blockOf(d,9).querySelector('[data-id="049_t1_005"] .sl-del').click();
 saved=data(w);w.close();

 /* ---------- 2) بطاقات أنكي = النسخة المعدّلة ---------- */
 dom=await fixture(P1,saved);w=dom.window;d=w.document;
 const box=d.querySelector('main > .anki-export');assert(box,'anki button at end of the mahwar');
 assert.equal(d.querySelector('main').lastElementChild,box);
 box.querySelector('.anki-export-btn').click();await new Promise(r=>setTimeout(r,150));
 const panel=box.querySelector('.anki-panel');assert(panel);
 assert(panel.textContent.includes('ملاحظات الشيوخ بعد تعديلاتي (٢)'),'hidden sheikh note excluded from count');
 assert(panel.textContent.includes('ملاحظاتي (١)'));
 let out=w.TadabburAnki.build();
 assert.equal(out.count,3);
 const lines=out.text.trim().split('\n');
 assert.deepEqual(lines.slice(0,5),['#separator:tab','#html:true','#guid column:1','#deck column:4','#tags column:5']);
 const rows=lines.slice(5).map(l=>l.split('\t').map(f=>f.replace(/^"|"$/g,'').replace(/""/g,'"')));
 assert(rows.every(r=>r.length===5));
 const tafsir=rows.find(r=>r[0]==='tadabbur_049_t1_002');
 assert(tafsir[2].includes('نصي <b>المعدّل</b> للشيخ'),'edited text exported');assert(!tafsir[2].includes('النص الخام'),'raw text not exported');
 assert(tafsir[2].includes('بعد تعديلي'));assert(tafsir[4].includes('هاشتاج::الاخوة'));assert(tafsir[4].includes('معدّلة'));
 const quranVerse=w.eval('QURAN_DATA').find(s=>s.id===49).verses[5];
 assert(tafsir[1].includes(quranVerse),'front carries the exact verse text from quran-data.js');
 assert.equal(tafsir[3],'مصحف التدبر::سورة الحجرات');assert(tafsir[4].startsWith('مصحف_التدبر::الحجرات::محور_01 '));
 const gh=rows.find(r=>r[0]==='tadabbur_049_t1_003');assert(gh[1].includes('ما معنى «<b>فَاسِقُۢ</b>» هنا؟'));assert(gh[2].includes('أصل الفسق الخروج'));
 assert(!rows.some(r=>r[0]==='tadabbur_049_t1_005'),'deleted note not exported');
 const mineRow=rows.find(r=>r[0]==='tadabbur_u_49_'+myId);assert(mineRow,'stable GUID from note id');
 assert(mineRow[1].includes('ما معناها التفصيلي؟'));assert(mineRow[4].includes('مصدر::ملاحظاتي'));assert(mineRow[4].includes('هاشتاج::الصبر'));
 assert(!/\t/.test(rows.map(r=>r.join('')).join('')),'no stray tabs inside fields');
 assert.equal(w.TadabburAnki.build({mine:false}).count,2);assert.equal(w.TadabburAnki.build({sheikh:false}).count,1);
 panel.querySelector('.anki-download').click();assert.equal(downloads.length,1);assert(panel.querySelector('.anki-status').textContent.includes('٣'));
 // ملاحظة قديمة بلا معرّف تأخذ معرّفًا ثابتًا مرة واحدة عند التصدير
 w.close();saved[NK]=JSON.stringify({ts:50,data:{...mine,[g6]:[...mine[g6],{html:'قديمة بلا معرف',tags:[]}]}});
 dom=await fixture(P1,saved);w=dom.window;
 w.TadabburAnki||await w.TadabburEngine.loadScript('https://quran.test/assets/anki-export.js');
 const first=w.TadabburAnki.build({sheikh:false}),second=w.TadabburAnki.build({sheikh:false});
 assert.equal(first.count,2);assert.equal(first.text,second.text,'GUIDs stable across exports');
 assert(JSON.parse(w.localStorage.getItem(NK)).data[g6].every(e=>e.id),'missing id saved');w.close();
 // صفحة بلا ملاحظات شيوخ ولا ملاحظات: الزر موجود ويقول لا توجد
 dom=await fixture('surahs/020-taha/mahawir-pages/01-quran-tadhkirah.html');w=dom.window;d=w.document;
 d.querySelector('.anki-export-btn').click();await new Promise(r=>setTimeout(r,150));
 assert(d.querySelector('.anki-status').textContent.includes('لا توجد ملاحظات'));w.close();

 /* ---------- 3) صفحة الهاشتاجات: توحيد الصيغ، الترتيب، الروابط، الإدارة ---------- */
 const hs={[NK]:JSON.stringify({ts:9,data:{[g6]:[{id:'a1',html:'أولى',tags:['الأخوة']},{id:'a2',html:'ثانية',tags:['الاخوة','الصبر']},{id:'a3',html:'ثالثة',tags:['الأخوّة']}]}}),
  [OK]:JSON.stringify({ts:9,data:{'049_t1_005':{hidden:true}}})};
 dom=await fixture('hashtags.html',hs);w=dom.window;d=w.document;
 const tagButtons=()=>[...d.querySelectorAll('#tags button')].map(x=>x.textContent);
 assert.equal(tagButtons()[0],'#الأخوة (4)','variants grouped under the most used form, sorted by count');
 assert.equal(tagButtons().length,3);
 d.querySelector('#search').value='اخوه';d.querySelector('#search').dispatchEvent(new w.Event('input'));assert.deepEqual(tagButtons(),['#الأخوة (4)'],'normalized search');
 d.querySelector('#search').value='';d.querySelector('#search').dispatchEvent(new w.Event('input'));
 w.location.hash=encodeURIComponent('الاخوة');await new Promise(r=>setTimeout(r,20));
 assert.equal(d.querySelectorAll('.card').length,4,'selecting any variant selects the group');
 assert(d.querySelector('#heading').textContent.includes('4 ملاحظة'));
 const myLink=[...d.querySelectorAll('.card .meta')].find(a=>a.getAttribute('href').includes('#g='));
 assert.equal(myLink.getAttribute('href'),'surahs/049-al-hujurat/mahawir-pages/01-adab-alukhuwwa-alimaniyya.html#g='+encodeURIComponent(g6));
 w.close();
 // إعادة تسمية/دمج: «الأخوة» ← «الصبر» في ملاحظاتي وفي ملاحظة الشيخ (كتعديل فوق الأصل)
 const cloudWrites=[];const cloud={ready:Promise.resolve(),user:{uid:'u'},loadAllNotes:async()=>[],saveField:(...a)=>cloudWrites.push(a)};
 dom=await fixture('hashtags.html#'+encodeURIComponent('الأخوة'),hs,{prompt:'الصّبر',cloud});w=dom.window;d=w.document;
 d.querySelector('.manage-rename').click();await new Promise(r=>setTimeout(r,200));
 let notesAfter=JSON.parse(w.localStorage.getItem(NK)).data[g6];
 assert.deepEqual(notesAfter.map(e=>e.tags),[['الصبر'],['الصبر'],['الصبر']],'merged and deduplicated');
 const ovAfter=JSON.parse(w.localStorage.getItem(OK)).data;
 assert.deepEqual(ovAfter['049_t1_003'],{tags:['الصبر']},'sheikh note retagged as an override');assert.deepEqual(ovAfter['049_t1_005'],{hidden:true},'other overrides kept');
 assert.deepEqual(cloudWrites.map(a=>a[2]).sort(),['notes','sheikhOverrides'],'synced to the cloud');
 assert.equal(decodeURIComponent(w.location.hash.slice(1)),'الصبر');assert.equal(tagButtons().length,2);
 assert(d.querySelector('#status').textContent.includes('تم تعديل 4 ملاحظة'));
 // إزالة الهاشتاج من كل الملاحظات
 d.querySelector('.manage-remove').click();await new Promise(r=>setTimeout(r,200));
 notesAfter=JSON.parse(w.localStorage.getItem(NK)).data[g6];
 assert(notesAfter.every(e=>e.tags.length===0));assert.equal(notesAfter.length,3,'notes themselves kept');
 assert.deepEqual(tagButtons(),['#التثبت_من_الأخبار (1)']);w.close();

 /* ---------- 4) الانتقال إلى الملاحظة من الرابط ---------- */
 dom=await fixture(P1+'#g='+encodeURIComponent(g6),saved);w=dom.window;
 await new Promise(r=>setTimeout(r,250));assert(w.__scrolled&&w.__scrolled.querySelector('.note-add-btn').dataset.noteGroup===g6,'scrolled to the group');w.close();
 dom=await fixture(P1+'#n=049_t1_003',saved);w=dom.window;
 await new Promise(r=>setTimeout(r,250));assert.equal(w.__scrolled&&w.__scrolled.dataset.id,'049_t1_003','scrolled to the sheikh note');w.close();

 console.log('PASS: tag cleaning/ids/suggestions; anki export uses edited sheikh notes, skips deleted, stable GUIDs, verse text, my notes, empty page; hashtags variants grouping/search/count sort/links; rename-merge-remove across my notes and sheikh overrides + cloud; jump to note.');
})().catch(e=>{console.error(e);process.exit(1);});
