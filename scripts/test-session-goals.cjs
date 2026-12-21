// NODE_PATH=/path/to/node_modules node scripts/test-session-goals.cjs   (jsdom 26)
// «هدف الجلسة» في صفحة «أورادي»: الوحدات الخمس بطريقتيها (معيّنة / ما يعادل)، والسهمان، والمؤقت، والسجل.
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
  w.scrollTo=()=>{};
  Object.entries(seed).forEach(([k,v])=>w.localStorage.setItem(k,v));
 }});
 await new Promise(r=>dom.window.addEventListener('load',r));
 return {dom,errors};
}
const wait=async(fn,ms=5000)=>{const t=Date.now();while(Date.now()-t<ms){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,40));}throw Error('timeout');};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const en=s=>String(s).replace(/[٠-٩]/g,c=>'٠١٢٣٤٥٦٧٨٩'.indexOf(c));

(async()=>{
 const seed={'quran-tadabbur-marks':JSON.stringify({data:{hifz:[{s:23,r:'1-11',ts:10}],muraja:[],qiraa:[{s:23,r:'51-56',ts:11}],tafsir:[{s:23,r:'1-11',ts:12}]},ts:5})};
 const {dom,errors}=await fixture('marks.html',seed);const w=dom.window,d=w.document;
 await wait(()=>d.querySelectorAll('.pm-card').length===3&&d.querySelector('.sg-open'));
 const store=()=>JSON.parse(w.localStorage.getItem('quran-tadabbur-goals')||'{"data":{"active":{},"history":[]}}').data;
 const marks=()=>JSON.parse(w.localStorage.getItem('quran-tadabbur-marks')).data;
 const card=t=>d.querySelector('.pm-'+t+' .pm-card');
 const tool=(t,n)=>card(t).querySelector('.pm-tools button:nth-child('+n+')');
 // زر 🎯 بجانب كل علامة، و✕ يبقى آخر الأزرار
 [...d.querySelectorAll('.pm-card')].forEach(c=>{assert(c.querySelector('.pm-tools .sg-open'),'goal button on every mark');assert.equal(c.querySelector('.pm-tools button:last-child').textContent,'✕');});
 assert.match(d.querySelector('.sg-history h2').textContent,/سجل الجلسات \(٠\)/);
 const open=async t=>{const b=card(t).querySelector('.sg-open');b.click();assert.equal(card(t).querySelector('.sg-form').hidden,false);return card(t).querySelector('.sg-form');};
 const pick=(f,v)=>{const r=f.querySelector('input[type=radio][value="'+v+'"]');r.click();};
 const go=f=>f.querySelector('.sg-go').click();

 // 1) ما يعادل فقرتين (قراءة): ← يزيد، → يرجع، والإتمام بعد فقرتين
 let f=await open('qiraa');
 assert.deepEqual([...f.querySelectorAll('.sg-chip span')].map(s=>s.textContent),['صفحات','فقرات','أرباع','أحزاب','أجزاء','⏱ وقت','معيّنة','ما يعادل']);
 pick(f,'para');pick(f,'amount');f.elements.amount.value='2';go(f);
 await wait(()=>card('qiraa').querySelector('.sg-panel'));
 assert.match(card('qiraa').querySelector('.sg-title').textContent,/ما يعادل ٢ فقرات/);
 assert.match(card('qiraa').querySelector('.sg-progress').textContent,/أنهيت ٠ من ٢ فقرات/);
 // الهدف أعلى البطاقة فوق معلومات الفقرة، والمحور سطر مستقل في المعلومات
 assert(card('qiraa').firstElementChild.classList.contains('sg-panel'),'goal panel on top of the card');
 assert.match(card('qiraa').querySelector('.pm-card-title .pm-mahwar').textContent,/^المحور [٠-٩]+: \S/);
 assert.doesNotMatch(card('qiraa').querySelector('.pm-meta').textContent,/المحور/);
 // سهما لوحة المفاتيح للهدف المفتوح: ← التالية، → السابقة، ولا يعملان داخل حقل كتابة
 const key=(k,target=d.body)=>target.dispatchEvent(new w.KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true}));
 const inp=d.createElement('input');d.body.appendChild(inp);key('ArrowLeft',inp);inp.remove();
 await sleep(200);assert.equal(marks().qiraa[0].r,'51-56','no move while typing in a field');
 key('ArrowLeft');
 await wait(()=>marks().qiraa[0].r==='57-62'&&/أنهيت ١ من ٢/.test(card('qiraa')?.querySelector('.sg-progress')?.textContent||''));
 assert.equal(marks().hifz[0].r,'1-11','other marks stay');
 await sleep(300);key('ArrowRight');
 await wait(()=>marks().qiraa[0].r==='51-56'&&/أنهيت ٠ من ٢/.test(card('qiraa')?.querySelector('.sg-progress')?.textContent||''));
 await sleep(300);
 tool('qiraa',2).click();
 await wait(()=>marks().qiraa[0].r==='57-62'&&/أنهيت ١ من ٢/.test(card('qiraa')?.querySelector('.sg-progress')?.textContent||''));
 await sleep(300);tool('qiraa',1).click();
 await wait(()=>marks().qiraa[0].r==='51-56'&&/أنهيت ٠ من ٢/.test(card('qiraa')?.querySelector('.sg-progress')?.textContent||''));
 assert.equal(Object.values(store().active)[0].done,0,'back arrow takes the step back');
 await sleep(300);tool('qiraa',2).click();
 await wait(()=>marks().qiraa[0].r==='57-62');await sleep(300);tool('qiraa',2).click();
 await wait(()=>card('qiraa')?.querySelector('.sg-panel.done'));
 assert.match(card('qiraa').querySelector('.sg-cheer').textContent,/أتممت هدف الجلسة/);
 assert.match(d.querySelector('.pm-toast').textContent,/🎉/);
 assert.equal(store().history.length,1);assert.equal(store().history[0].done,true);
 assert.match(d.querySelector('.sg-history h2').textContent,/\(١\)/);
 card('qiraa').querySelector('.sg-ok').click();
 await wait(()=>!Object.keys(store().active).length&&card('qiraa')?.querySelector('.sg-open'));

 // 2) صفحة معيّنة (حفظ): العلامة تنتقل لأول فقرة في الصفحة، والإتمام بعد آخر فقرة فيها
 const P=w.MUSHAF_PAGES;const pg=P.findIndex(([s,a])=>s===23&&a>12)+1; // أول صفحة تبدأ داخل المؤمنون بعد الآية 12
 const [ps,pa]=P[pg-1],[,pb]=P[pg];
 f=await open('hifz');pick(f,'page');pick(f,'range');
 assert.equal(f.elements.from.value,String(P.findIndex(([s,a])=>s===23&&a===1)+1),'defaults to the page of the mark');
 f.elements.from.value=String(pg);f.elements.to.value=String(pg);go(f);
 const paras=JSON.parse(fs.readFileSync(path.join(root,'surahs/023-al-muminun/info.json'),'utf8')).mahawir.flatMap(m=>m.subsections.map(s=>s.range.split('-').map(Number)));
 const firstP=paras.find(([a,b])=>b>=pa);
 await wait(()=>marks().hifz[0].r===firstP.join('-')&&card('hifz')?.querySelector('.sg-panel'));
 assert.equal(marks().hifz[0].ts,10,'the mark keeps its identity when moved to the range');
 assert.match(card('hifz').querySelector('.sg-title').textContent,new RegExp('الصفحة '+[...String(pg)].map(c=>'٠١٢٣٤٥٦٧٨٩'[c]).join('')));
 assert.match(card('hifz').querySelector('.sg-where').textContent,/أنت الآن عند صفحة/);
 const inRange=paras.filter(([a,b])=>b>=pa&&a<=pb-1).length;
 for(let k=0;k<inRange;k++){
  await sleep(300);
  assert(!store().active['hifz:10'].completedAt,'not complete before the last paragraph of the range');
  tool('hifz',2).click();
  await wait(()=>store().active['hifz:10'].steps.length===k+1);
 }
 await wait(()=>card('hifz')?.querySelector('.sg-panel.done'));
 const gh=store().active['hifz:10'];assert(Math.abs(gh.done-gh.target)<1e-6,'range progress sums to the range');
 // المدى يقيس حروف الصفحة وحدها
 const L=w.VERSE_LETTERS[22];const want=L.slice(pa-1,pb-1).reduce((a,b)=>a+b,0);assert.equal(gh.target,want);

 // 3) ما يعادل نصف صفحة (تفسير): بحجم النص
 f=await open('tafsir');pick(f,'page');pick(f,'amount');f.elements.amount.value='0.5';go(f);
 await wait(()=>card('tafsir')?.querySelector('.sg-panel'));
 const total=w.VERSE_LETTERS.flat().reduce((a,b)=>a+b,0);
 let gt=store().active['tafsir:12'];assert(Math.abs(gt.target-total/604/2)<1e-6,'half a page of letters');
 // المؤقت: إيقاف واستئناف
 card('tafsir').querySelector('.sg-pause').click();
 await wait(()=>store().active['tafsir:12'].runSince===0&&/استئناف/.test(card('tafsir')?.querySelector('.sg-pause')?.textContent||''));
 card('tafsir').querySelector('.sg-pause').click();
 await wait(()=>store().active['tafsir:12'].runSince>0);
 assert.match(card('tafsir').querySelector('.sg-clock').textContent,/^[٠-٩]+:[٠-٩]{2}$/);
 await sleep(300);tool('tafsir',2).click();
 await wait(()=>store().active['tafsir:12'].steps.length===1);
 gt=store().active['tafsir:12'];
 assert.equal(gt.done,L.slice(0,11).reduce((a,b)=>a+b,0),'a finished paragraph adds its letters');
 assert.equal(!!gt.completedAt,gt.done>=gt.target,'complete exactly when the volume is reached');
 await sleep(300);
 if(!gt.completedAt){card('tafsir').querySelector('.sg-end').click();}else{card('tafsir').querySelector('.sg-ok').click();}
 await wait(()=>!store().active['tafsir:12']);
 assert.equal(store().history.length,3);

 // 4) مدى في سور لم تُضف بعد: رسالة لا هدف
 await wait(()=>card('tafsir')?.querySelector('.sg-open'));
 f=await open('tafsir');pick(f,'juz');pick(f,'range');
 assert.equal(f.elements.from.options.length,30);
 // أول جزء لم تُبنَ أي سورة فيه (يُحسب من البيانات حتى لا يكسره بناء سور جديدة)؛ ولو اكتمل المصحف يُتخطى الفحص
 const Q=new Function('window',fs.readFileSync(path.join(root,'data/quarters.js'),'utf8')+';return window.HIZB_QUARTERS;')({});
 const built=new Set(JSON.parse(fs.readFileSync(path.join(root,'data/surahs-list.json'),'utf8')).filter(s=>s.folder).map(s=>s.id));
 const juzSurahs=j=>{const a=Q[(j-1)*8][0],n=Q[j*8];const b=n?(n[1]===1?n[0]-1:n[0]):114;return Array.from({length:b-a+1},(_,i)=>a+i);};
 const freeJuz=Array.from({length:30},(_,i)=>i+1).find(j=>juzSurahs(j).every(s=>!built.has(s)));
 if(freeJuz){
  f.elements.from.value=String(freeJuz);f.elements.to.value=String(freeJuz);go(f);
  await wait(()=>/لم تُضَف/.test(card('tafsir').querySelector('.sg-err').textContent));
  assert(!store().active['tafsir:12']);
 }
 // الأرباع ٢٤٠ والأحزاب ٦٠ والفقرات بمجموعات السور
 pick(f,'quarter');assert.equal(f.elements.from.options.length,240);
 pick(f,'hizb');assert.equal(f.elements.from.options.length,60);
 pick(f,'para');assert(f.elements.from.querySelector('optgroup[label="سورة المؤمنون"]'));
 // البداية بعد النهاية
 f.elements.from.value='5';f.elements.to.value='3';go(f);
 await wait(()=>/قبل النهاية/.test(card('tafsir').querySelector('.sg-err').textContent));

 // 5) السجل
 const log=[...d.querySelectorAll('.sg-log li')];
 assert.equal(log.length,3);assert(log[log.length-1].classList.contains('ok'),'oldest entry: the completed paragraphs goal');
 assert.match(log[0].textContent,/تفسير/);
 assert.deepEqual(errors,[],'marks.html');
 w.close();

 // 6) الوقت: جلسة بالدقائق وحدها، وحد وقت اختياري مع أي هدف (تنبيه، انتهاء، تمديد، إنهاء)
 {
 const {dom,errors}=await fixture('marks.html',{'quran-tadabbur-marks':JSON.stringify({data:{hifz:[{s:23,r:'1-11',ts:10}],muraja:[],qiraa:[{s:23,r:'51-56',ts:11}],tafsir:[]},ts:5})});
 const w=dom.window,d=w.document,G=w.TadabburGoals;
 await wait(()=>d.querySelectorAll('.pm-card').length===2&&d.querySelector('.sg-open'));
 const store=()=>JSON.parse(w.localStorage.getItem('quran-tadabbur-goals')||'{"data":{"active":{},"history":[]}}').data;
 const card=t=>d.querySelector('.pm-'+t+' .pm-card');
 const open=t=>{card(t).querySelector('.sg-open').click();return card(t).querySelector('.sg-form');};
 const pick=(f,v)=>f.querySelector('input[type=radio][value="'+v+'"]').click();
 const live=k=>G.state.active[k];
 // جلسة وقت: المدة مطلوبة، والطريقة وحد الوقت يختفيان
 let f=open('qiraa');pick(f,'time');
 assert(f.querySelector('.sg-row:nth-child(2)').hidden&&f.querySelector('.sg-limit').hidden,'mode and optional limit hidden for a time session');
 assert.equal(f.elements.minutes.value,'30');
 f.querySelectorAll('.sg-quick')[1].click();assert.equal(f.elements.minutes.value,'30');f.elements.minutes.value='';f.querySelector('.sg-go').click();
 assert.match(card('qiraa').querySelector('.sg-err').textContent,/مدة الجلسة/);
 f.elements.minutes.value='1';f.querySelector('.sg-go').click();
 await wait(()=>card('qiraa')?.querySelector('.sg-panel'));
 const kq=Object.keys(G.state.active).find(k=>k.startsWith('qiraa'));
 assert.match(card('qiraa').querySelector('.sg-title').textContent,/جلسة ١ دقيقة/);
 assert(card('qiraa').querySelector('[data-sg-left]')&&card('qiraa').querySelector('[data-sg-timebar]'),'countdown and time bar');
 // ← تعدّ الفقرات في جلسة الوقت ولا تتمها
 card('qiraa').querySelector('.pm-tools button:nth-child(2)').click();
 await wait(()=>/أنهيت ١ فقرة/.test(card('qiraa')?.querySelector('.sg-progress')?.textContent||''));
 assert(!live(kq).completedAt);
 // انتهاء المدة يتم الجلسة
 live(kq).acc=60000;live(kq).runSince=0;G.tick();
 await wait(()=>card('qiraa')?.querySelector('.sg-panel.done'));
 assert.match(card('qiraa').querySelector('.sg-cheer').textContent,/أتممت جلسة ١ دقيقة وأنهيت ١ فقرة/);
 assert.equal(store().history.at(-1).done,true);assert.equal(store().history.at(-1).ms,60000);
 // حد وقت مع هدف فقرات (حفظ)
 await sleep(300);
 f=open('hifz');pick(f,'para');pick(f,'amount');f.elements.amount.value='3';f.elements.limit.value='5';f.querySelector('.sg-go').click();
 await wait(()=>card('hifz')?.querySelector('.sg-panel'));
 const kh=Object.keys(G.state.active).find(k=>k.startsWith('hifz'));
 assert.match(card('hifz').querySelector('.sg-title').textContent,/ما يعادل ٣ فقرات خلال ٥ دقيقة/);
 assert.equal(live(kh).limit,300000);
 live(kh).acc=250000;live(kh).runSince=0;G.tick();
 assert.match(d.querySelector('.pm-toast').textContent,/باقي دقيقة/);
 live(kh).acc=300001;G.tick();
 await wait(()=>card('hifz')?.querySelector('.sg-timeout'));
 assert.match(card('hifz').querySelector('.sg-timeout').textContent,/انتهى وقت الجلسة — أنهيت ٠ من ٣ فقرات/);
 assert.match(d.querySelector('.pm-toast').textContent,/⏰/);
 assert(!card('hifz').querySelector('.sg-pause'),'no pause after timeout');
 // الأسهم بعد انتهاء الوقت لا تُحسب، والتمديد يعيده
 card('hifz').querySelector('.sg-extend').click();
 await wait(()=>card('hifz')?.querySelector('.sg-progress')&&!card('hifz').querySelector('.sg-timeout'));
 assert.equal(live(kh).limit,600000);assert(live(kh).runSince>0,'clock resumes');
 live(kh).acc=600000;live(kh).runSince=0;G.tick();
 await wait(()=>card('hifz')?.querySelector('.sg-timeout'));
 card('hifz').querySelector('.sg-end').click();
 await wait(()=>!Object.keys(G.state.active).some(k=>k.startsWith('hifz')));
 assert.match(store().history.at(-1).result,/انتهى الوقت/);assert.equal(store().history.at(-1).done,false);
 assert.match(store().history.at(-1).desc,/خلال ١٠ دقيقة/);
 await sleep(600);
 assert.deepEqual(errors,[],'marks.html time goals');
 w.close();
 }
 console.log('PASS session goals: goal button per mark; amount by paragraphs counts steps and the back arrow undoes one; a specific page moves the mark and completes after its last paragraph with the page letters as target; amount by pages measures letters; pause/resume clock; unbuilt ranges refused; history logged; goal panel on top with the mahwar in the paragraph info; keyboard arrows step the open goal; time sessions (count paragraphs, complete at the end) and an optional time limit on any goal (1-minute warning, timeout, +5 extend, end to history).');
})().catch(e=>{console.error(e);process.exit(1);});
