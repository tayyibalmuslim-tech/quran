// NODE_PATH=/path/to/node_modules node scripts/test-paragraph-marks.cjs   (jsdom 26)
// علامات المتابعة: المربعات الأربعة بجانب كل فقرة، الحد الأقصى وإزالة الأقدم، وصفحة «أورادي» بسهميها وملاحظاتها.
const {JSDOM,ResourceLoader,VirtualConsole}=require('jsdom');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
class Resources extends ResourceLoader {
 fetch(url){const u=new URL(url);
  if(u.hostname!=='quran.test'||u.pathname.endsWith('firebase-sync.js'))return Promise.resolve(Buffer.from(''));
  return Promise.resolve(fs.readFileSync(path.join(root,u.pathname)));}
}
async function fixture(file,seed={}){
 const errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));
 const dom=new JSDOM(fs.readFileSync(path.join(root,file),'utf8'),{url:'https://quran.test/'+file,runScripts:'dangerously',resources:new Resources(),virtualConsole:vc,pretendToBeVisual:true,beforeParse(w){
  w.fetch=async url=>{const f=path.join(root,new URL(url,w.location.href).pathname);return {ok:fs.existsSync(f),text:async()=>fs.readFileSync(f,'utf8'),json:async()=>JSON.parse(fs.readFileSync(f,'utf8'))};};
  w.scrollTo=()=>{};w.document.execCommand=()=>false;w.document.queryCommandState=()=>false;w.document.queryCommandSupported=()=>false;
  Object.entries(seed).forEach(([k,v])=>w.localStorage.setItem(k,v));
 }});
 await new Promise(r=>dom.window.addEventListener('load',r));
 return {dom,errors};
}
const wait=async(fn,ms=4000)=>{const t=Date.now();while(Date.now()-t<ms){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,40));}throw Error('timeout');};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

(async()=>{
 // 1) صفحة محور: أربعة مربعات بجانب كل فقرة
 const page='surahs/023-al-muminun/mahawir-pages/01-sifat-almuflihin.html';
 const {dom,errors}=await fixture(page);const w=dom.window,d=w.document;
 await wait(()=>d.querySelector('.pm-bar'));
 const blocks=[...d.querySelectorAll('.sub-block')].filter(b=>b.querySelector('.verses-text'));
 assert.equal(d.querySelectorAll('.pm-bar').length,blocks.length,'a bar on every paragraph');
 blocks.forEach(b=>{const labels=[...b.querySelectorAll('.pm-box span')].map(s=>s.textContent);assert.deepEqual(labels,['حفظ','مراجعة','قراءة','تفسير']);assert(b.querySelector('.sub-header .pm-bar'),'bar sits in the paragraph header');});
 assert(d.querySelector('.tdb-dock .tdb-dock-marks[href$="marks.html"]'),'dock links to marks page');
 // الجزء والحزب والربع بجانب كل فقرة
 await wait(()=>blocks.every(b=>b.querySelector('.pm-pos').textContent));
 assert.equal(blocks[0].querySelector('.pm-pos').textContent,'الجزء ١٨ · الحزب ٣٥ · الربع ١');
 const M=w.TadabburMarks,Q=w.HIZB_QUARTERS;assert.equal(Q.length,240);
 const at=(s,a)=>{const k=M.quarterOf(Q,s,a);return [Math.floor(k/8)+1,Math.floor(k/4)+1,k%4+1];};
 // علامات معروفة: «سيقول السفهاء» أول الجزء 2، و«قد سمع» أول 28، و«أفلا يعلم» آخر ربع في المصحف، و«إن الله لا يستحيي» الربع 2
 assert.deepEqual(at(2,142),[2,3,1]);assert.deepEqual(at(58,1),[28,55,1]);assert.deepEqual(at(100,9),[30,60,4]);assert.deepEqual(at(2,26),[1,1,2]);assert.deepEqual(at(2,25),[1,1,1]);assert.deepEqual(at(114,6),[30,60,4]);
 assert.equal(M.positionOf(Q,2,'20-20').text,'الجزء ١ · الحزب ١ · الربع ١'); // 2:20 داخل الربع الأول
 assert.equal(M.positionOf(Q,2,'25-26').text,'الجزء ١ · الحزب ١ · الربع ١ ← الربع ٢');
 const box=(i,type)=>blocks[i].querySelector(`input[data-type="${type}"]`);
 const click=async el=>{el.click();await sleep(5);};
 // الحفظ: 2 كحد أقصى، والثالثة تزيل الأقدم
 await click(box(0,'hifz'));await click(box(1,'hifz'));await click(box(2,'hifz'));
 assert.deepEqual([0,1,2].map(i=>box(i,'hifz').checked),[false,true,true],'third hifz removes the oldest');
 // القراءة والتفسير: 1
 await click(box(0,'qiraa'));await click(box(1,'qiraa'));
 assert.deepEqual([box(0,'qiraa').checked,box(1,'qiraa').checked],[false,true]);
 await click(box(2,'tafsir'));
 // فقرة واحدة بأكثر من نوع
 assert(box(2,'hifz').checked&&box(2,'tafsir').checked,'one paragraph may carry several marks');
 // المراجعة: 2، وإلغاء العلامة يزيلها
 await click(box(0,'muraja'));await click(box(0,'muraja'));
 assert.equal(box(0,'muraja').checked,false,'unchecking removes the mark');
 const saved=JSON.parse(w.localStorage.getItem('quran-tadabbur-marks'));
 assert.deepEqual(Object.fromEntries(Object.entries(saved.data).map(([k,v])=>[k,v.map(m=>m.s+':'+m.r)])),{hifz:['23:12-16','23:17-22'],muraja:[],qiraa:['23:12-16'],tafsir:['23:17-22']});
 assert(d.querySelector('.pm-toast'),'removing the oldest mark is announced');
 assert.deepEqual(errors,[],page);
 w.close();

 // صفحة قديمة البنية (البقرة: div بلا معرّف، وفقرة آية واحدة) والفتح عند الفقرة بـ #p=
 const old=await fixture('surahs/002-baqarah/mahawir-pages/06-qasas-kursi.html'.replace(/$/,''));const od=old.dom.window.document;
 await wait(()=>od.querySelector('.pm-bar'));
 const kursi=[...od.querySelectorAll('.sub-block')].find(b=>/255/.test(b.querySelector('.sub-range')?.textContent||''));
 assert(kursi&&kursi.querySelector('.pm-bar'),'single-verse paragraph gets boxes');
 kursi.querySelector('input[data-type="tafsir"]').click();await sleep(5);
 assert.deepEqual(JSON.parse(old.dom.window.localStorage.getItem('quran-tadabbur-marks')).data.tafsir.map(m=>m.s+':'+m.r),['2:255-255']);
 assert.equal(kursi.querySelector('.pm-pos').textContent||(await wait(()=>kursi.querySelector('.pm-pos').textContent)),'الجزء ٣ · الحزب ٥ · الربع ١');
 old.dom.window.close();

 // 2) صفحة «أورادي»
 const seed={
  'quran-tadabbur-marks':JSON.stringify({data:{hifz:[{s:23,r:'12-16',ts:1},{s:23,r:'112-118',ts:2}],muraja:[],qiraa:[{s:23,r:'1-11',ts:3}],tafsir:[]},ts:5}),
  'quran-tadabbur-notes-23-01-sifat-almuflihin':JSON.stringify({data:{'tadabbur-23-1-11':[{html:'<b>تدبري</b><img src=x onerror="window.hacked=1">'}],'tafsir-23-5':[{html:'معنى الآية الخامسة'}]},ts:4})
 };
 const m=await fixture('marks.html',seed);const mw=m.dom.window,md=mw.document;
 await wait(()=>md.querySelectorAll('.pm-card').length===3);
 const sections=[...md.querySelectorAll('.pm-section h2')].map(h=>h.textContent);
 assert.deepEqual(sections,['حفظ (٢ من ٢)','مراجعة (٠ من ٢)','قراءة (١ من ١)','تفسير (٠ من ١)','📜 سجل الجلسات (٠)']);
 const qiraa=md.querySelector('.pm-qiraa .pm-card');
 assert(qiraa.querySelector('.pm-verses .wq'),'verses come with word meanings');
 assert.match(qiraa.querySelector('.pm-verses').textContent,/أَفۡلَحَ/);
 assert.match(qiraa.querySelector('.pm-notes').textContent,/تدبري/);
 assert.match(qiraa.querySelector('.pm-notes').textContent,/معنى الآية الخامسة/);
 assert(!qiraa.querySelector('.pm-notes [onerror]'),'notes are cleaned before display');
 assert.match(qiraa.querySelector('.pm-open').getAttribute('href'),/01-sifat-almuflihin\.html#p=1-11$/);
 // الزر العائم يخفي الملاحظات ويظهرها
 const fab=md.querySelector('.pm-fab');fab.click();
 assert(md.body.classList.contains('tdb-verses-only'));fab.click();
 assert(!md.body.classList.contains('tdb-verses-only'));
 // السهم ← ينقل العلامة إلى الفقرة التالية، والسهم → إلى السابقة
 const next=qiraa.querySelector('.pm-tools button:nth-child(2)');next.click();
 await wait(()=>JSON.parse(mw.localStorage.getItem('quran-tadabbur-marks')).data.qiraa[0].r==='12-16');
 await wait(()=>/12/.test(md.querySelector('.pm-qiraa .pm-meta').textContent.replace(/[٠-٩]/g,c=>'٠١٢٣٤٥٦٧٨٩'.indexOf(c))));
 await sleep(400);
 md.querySelector('.pm-qiraa .pm-tools button:nth-child(1)').click();
 await wait(()=>JSON.parse(mw.localStorage.getItem('quran-tadabbur-marks')).data.qiraa[0].r==='1-11');
 // آخر فقرة في سورة تنتقل إلى أول فقرة في السورة التالية المبنية
 await sleep(400);
 const last=[...md.querySelectorAll('.pm-hifz .pm-card')].find(c=>/١١٢/.test(c.querySelector('.pm-meta').textContent));
 last.querySelector('.pm-tools button:nth-child(2)').click();
 await wait(()=>JSON.parse(mw.localStorage.getItem('quran-tadabbur-marks')).data.hifz.some(x=>x.s===24&&x.r==='1-3'));
 // الإزالة
 await wait(()=>md.querySelector('.pm-qiraa .pm-card'));
 await sleep(400);
 md.querySelector('.pm-qiraa .pm-tools button:last-child').click();
 await wait(()=>JSON.parse(mw.localStorage.getItem('quran-tadabbur-marks')).data.qiraa.length===0);
 await sleep(500);
 assert.equal(mw.hacked,undefined);
 assert.deepEqual(m.errors,[],'marks.html');
 mw.close();
 // 3) ملاحظات الشيوخ في «أورادي»: تحت آيتها، فوق ملاحظاتك، بتعديلاتك، والمحذوف لا يظهر، وفلتر العرض والشيخ
 const sseed={
  'quran-tadabbur-marks':JSON.stringify({data:{hifz:[],muraja:[],qiraa:[],tafsir:[{s:20,r:'1-8',ts:1}]},ts:5}),
  'quran-tadabbur-notes-20-01-quran-tadhkirah':JSON.stringify({data:{'tafsir-20-2':[{html:'ملاحظتي على الثانية'}]},ts:4}),
  'quran-tadabbur-sheikh-ov-20-01-quran-tadhkirah':JSON.stringify({data:{'020_shaarawi_002':{hidden:true},'020_shaarawi_001':{html:'نصي المعدّل <img src=x onerror="window.hacked=1">',tags:['وسمي']}},ts:4})
 };
 const sm=await fixture('marks.html',sseed);const sw=sm.dom.window,sd=sw.document;
 await wait(()=>sd.querySelector('.pm-tafsir .pm-card .sl-note'));
 global.window={};require(path.join(root,'data/sheikh-notes/020.js'));
 const inRange=window.SHEIKH_NOTES[20].filter(n=>Array.isArray(n.at)&&n.at[0]>=1&&n.at[0]<=8);
 const card=sd.querySelector('.pm-tafsir .pm-card');
 assert.equal(card.querySelectorAll('.sl-note').length,inRange.length-1,'every sheikh note of the paragraph except the hidden one');
 assert(!/القرآن كله مبني على الوصل/.test(card.textContent),'hidden sheikh note stays hidden');
 const edited=[...card.querySelectorAll('.sl-note')].find(n=>/نصي المعدّل/.test(n.textContent));
 assert(edited&&edited.querySelector('.sl-badge'),'edited note shows the user version with its badge');
 assert(/#وسمي/.test(edited.textContent)&&!edited.querySelector('[onerror]'),'edited tags shown, html cleaned');
 const g2=[...card.querySelectorAll('.pm-note-group')].find(g=>/\(٢\)/.test(g.querySelector('h4').textContent));
 assert(g2,'group of verse 2');
 assert(g2.querySelector('.sl-gharib .sl-word'),'gharib note of verse 2 sits under verse 2');
 const kids=[...g2.children];assert(kids.indexOf(g2.querySelector('.sheikh-layer'))<kids.indexOf(g2.querySelector('.pm-mine')),'sheikh notes above mine');
 assert.match(g2.querySelector('.pm-mine').textContent,/ملاحظتي على الثانية/);
 const bar=sd.querySelector('.pm-layer-bar');assert(bar&&/الذكاء الاصطناعي/.test(bar.textContent),'layer bar with AI notice');
 assert.equal(bar.querySelectorAll('.sl-sheikh option').length,1+new Set(inRange.map(n=>n.src)).size,'one option per sheikh');
 const pick=async(sel,v)=>{const el=sd.querySelector(sel);el.value=v;el.dispatchEvent(new sw.Event('change'));await sleep(300);};
 await pick('.pm-layer-bar .sl-view','mine');
 await wait(()=>!sd.querySelector('.pm-card .sl-note')&&sd.querySelector('.pm-card .pm-mine'));
 assert.equal(JSON.parse(sw.localStorage.getItem('quran-tadabbur-layer-v1')).view,'mine','view shared with mahwar pages');
 await pick('.pm-layer-bar .sl-view','sheikhs');
 await wait(()=>sd.querySelector('.pm-card .sl-note')&&!sd.querySelector('.pm-card .pm-mine'));
 await pick('.pm-layer-bar .sl-view','all');
 await wait(()=>sd.querySelector('.pm-card .pm-mine'));
 await pick('.pm-layer-bar .sl-sheikh','الشيخ مصطفى العدوي');
 await wait(()=>{const s=[...sd.querySelectorAll('.pm-card .sl-src b')].map(b=>b.textContent);return s.length&&s.every(x=>x==='الشيخ مصطفى العدوي');});
 // التعديل من «أورادي» بنفس محرر المحاور: ملاحظاتي (تعديل · إضافة · تمت مراجعتها · حذف) وملاحظات الشيوخ (تعديل · ↩ الأصل · إخفاء)
 await pick('.pm-layer-bar .sl-sheikh','');
 await wait(()=>sd.querySelector('.pm-card .pm-mine .pm-edit'));
 sw.confirm=()=>true;
 const ovOf=()=>JSON.parse(sw.localStorage.getItem('quran-tadabbur-sheikh-ov-20-01-quran-tadhkirah')).data;
 const mine=()=>JSON.parse(sw.localStorage.getItem('quran-tadabbur-notes-20-01-quran-tadhkirah')).data['tafsir-20-2'];
 const grp=()=>[...sd.querySelectorAll('.pm-note-group')].find(g=>/\(٢\)/.test(g.querySelector('h4').textContent));
 grp().querySelector('.pm-mine .pm-edit').click();
 let ed=await wait(()=>sd.querySelector('.pm-card .note-editor.pm-editor.open'),20000);
 ['bold','fontSize','foreColor','hilite','insertVerse','removeFormat'].forEach(c=>assert(ed.querySelector('[data-cmd="'+c+'"]'),'tool '+c));
 assert(ed.querySelector('.color-popup')&&ed.querySelector('.note-tags-input'),'wired like the mahwar editor');
 assert(sd.getElementById('verseModalOverlay'),'verse picker available on this page');
 assert.match(ed.querySelector('.note-editable').textContent,/ملاحظتي على الثانية/);
 ed.querySelector('[data-cmd="insertVerse"]').click();assert(sd.getElementById('verseModalOverlay').classList.contains('open'));sd.getElementById('verseModalClose').click();
 ed.querySelector('.note-editable').innerHTML='ملاحظتي <b>المعدّلة</b><img src=z onerror="window.hacked=2">';ed.querySelector('.note-tags-input').value='#الصبر';
 ed.querySelector('.note-save-btn').click();
 await wait(()=>/المعدّلة/.test(grp()?.querySelector('.pm-mine')?.textContent||''));
 assert.equal(mine()[0].html,'ملاحظتي <b>المعدّلة</b>');assert.deepEqual(mine()[0].tags,['الصبر']);assert(mine()[0].id,'note gets an id');
 assert(/#الصبر/.test(grp().querySelector('.pm-mine').textContent),'tags shown');
 // إضافة
 grp().querySelector('.pm-add').click();
 ed=await wait(()=>sd.querySelector('.pm-card .note-editor.pm-editor.open'));
 ed.querySelector('.note-editable').textContent='ملاحظة جديدة';ed.querySelector('.note-save-btn').click();
 await wait(()=>grp()?.querySelectorAll('.pm-mine').length===2);
 assert.equal(mine().length,2);
 // تمت مراجعتها ثم الحذف
 grp().querySelectorAll('.pm-mine input[type=checkbox]')[1].click();assert.equal(mine()[1].done,true);
 grp().querySelectorAll('.pm-mine .pm-del')[1].click();
 await wait(()=>grp()?.querySelectorAll('.pm-mine').length===1);assert.equal(mine().length,1);
 // ملاحظة شيخ: تعديل فوق الأصل
 const sn=()=>grp().querySelector('.sl-note:not(.sl-done) .sl-edit')?.closest('.sl-note');
 const target=sn();const before=target.querySelector('.sl-text').textContent;
 target.querySelector('.sl-edit').click();
 ed=await wait(()=>sd.querySelector('.pm-card .note-editor.pm-editor.open'));
 ed.querySelector('.note-editable').textContent='تعديلي على الشيخ';ed.querySelector('.note-save-btn').click();
 await wait(()=>/تعديلي على الشيخ/.test(grp()?.textContent||''));
 const eid=Object.entries(ovOf()).find(([k,v])=>v.html==='تعديلي على الشيخ')[0];
 assert.equal(ovOf()[eid].baseV,window.SHEIKH_NOTES[20].find(n=>n.id===eid).v||1);
 const editedNote=[...grp().querySelectorAll('.sl-note')].find(n=>/تعديلي على الشيخ/.test(n.textContent));
 assert(editedNote.querySelector('.sl-badge'));
 editedNote.querySelector('.sl-revert').click();
 await wait(()=>!/تعديلي على الشيخ/.test(grp()?.textContent||''));
 assert(!ovOf()[eid],'revert clears the override');
 assert(grp().textContent.includes(before.trim().slice(0,20)));
 // إخفاء
 const count=grp().querySelectorAll('.sl-note').length;
 grp().querySelector('.sl-note .sl-del').click();
 await wait(()=>grp()?.querySelectorAll('.sl-note').length===count-1);
 assert(Object.values(ovOf()).some(v=>v.hidden));
 await sleep(300);
 assert.equal(sw.hacked,undefined);
 assert.deepEqual(sm.errors,[],'marks.html sheikh notes');
 sw.close();
 console.log('PASS paragraph marks: juz/hizb/quarter beside each paragraph (240 quarters, known anchors); 4 boxes per paragraph; limits 2/2/1/1 drop the oldest; several marks per paragraph; marks page shows verses, notes, toggle, prev/next across surahs, removal; sheikh notes under their verses (edited, hidden, view/sheikh filters); editing from the page with the mahwar editor (my notes: edit/add/done/delete; sheikh notes: edit/revert/hide).');
})().catch(e=>{console.error(e);process.exit(1);});
