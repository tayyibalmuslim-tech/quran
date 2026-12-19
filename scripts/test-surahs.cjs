// NODE_PATH=/path/to/node_modules node scripts/test-surahs.cjs   (jsdom 26)
// السور المبنية بـ scripts/surah_builder.py (المؤمنون ← العنكبوت): المقدمة والمحاور، ترتيب الآيات، معاني المفردات، فهرس السورة.
const {JSDOM,ResourceLoader,VirtualConsole}=require('jsdom');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
class Resources extends ResourceLoader {
 fetch(url){const u=new URL(url);
  if(u.hostname!=='quran.test'||u.pathname.endsWith('firebase-sync.js'))return Promise.resolve(Buffer.from(''));
  return Promise.resolve(fs.readFileSync(path.join(root,u.pathname)));}
}
async function fixture(file){
 const errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));
 const dom=new JSDOM(fs.readFileSync(path.join(root,file.split(/[?#]/)[0]),'utf8'),{url:'https://quran.test/'+file,runScripts:'dangerously',resources:new Resources(),virtualConsole:vc,pretendToBeVisual:true,beforeParse(w){
  w.fetch=async url=>{const f=path.join(root,new URL(url,w.location.href).pathname);return {ok:fs.existsSync(f),text:async()=>fs.readFileSync(f,'utf8'),json:async()=>JSON.parse(fs.readFileSync(f,'utf8'))};};
  w.scrollTo=()=>{};w.document.execCommand=()=>false;w.document.queryCommandState=()=>false;w.document.queryCommandSupported=()=>false;
 }});
 await new Promise(r=>dom.window.addEventListener('load',r));await new Promise(r=>setTimeout(r,200));
 assert.deepEqual(errors,[],file);return dom;
}
const toAr=n=>String(n).replace(/\d/g,x=>'٠١٢٣٤٥٦٧٨٩'[x]);
const KEYS=fs.readFileSync(path.join(root,'scripts/surah_builder.py'),'utf8').match(/^KEYS = \[([\s\S]*?)\]/m)[1].match(/'([^']+)'/g).map(x=>x.slice(1,-1));
async function check(key){
 const plan=fs.readFileSync(path.join(root,`project-docs/${key}-plan.md`),'utf8');
 const folder=plan.match(/\*\*المجلد:\*\*\s*`([^`]+)`/)[1],id=+folder.match(/surahs\/(\d{3})-/)[1];
 const total=JSON.parse(fs.readFileSync(path.join(root,'data/surahs-list.json'),'utf8')).find(s=>s.id===id).total_verses;
 const info=JSON.parse(fs.readFileSync(path.join(root,folder,'info.json'),'utf8'));
 assert.equal(info.muqaddimah.file,'00-muqaddimat-alsurah.html');
 const dir=folder+'/mahawir-pages/';let seen=[];
 for(const file of [info.muqaddimah.file,...info.mahawir.map(m=>m.file)]){
  const dom=await fixture(dir+file),w=dom.window,d=w.document;
  assert.equal(d.body.dataset.surah,String(id));
  d.querySelectorAll('.tafsir-ayah').forEach(t=>{const m=t.textContent.match(/\(([٠-٩]+)\)\s*$/);seen.push(+m[1].replace(/[٠-٩]/g,c=>'٠١٢٣٤٥٦٧٨٩'.indexOf(c)));});
  // لا بسملة قبل الآية الأولى (التوبة بلا بسملة، والبانِي لا يضيفها لأي سورة)
  if(file===info.mahawir[0].file){const plainText=x=>x.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g,'').replace(/ٱ/g,'ا'),t=plainText(d.querySelector('main').textContent),b=t.search(/بسم الله/);
   assert(b<0||b>t.indexOf('﴿'),'no basmala before the first verse '+key);assert(!/بسم الله/.test(plainText(d.querySelector('header').textContent)),'no basmala in header '+key);}
  // معنى المفردة يظهر باللمس ولا يخرج عن النص
  const wq=d.querySelector('.wq');if(wq){wq.dispatchEvent(new w.MouseEvent('click',{bubbles:true}));assert(wq.classList.contains('on'),'tap shows meaning '+file);assert(wq.dataset.m.endsWith('.'));}
  w.close();
 }
 const built=plan.match(/\*\*المحاور المبنية:\*\*\s*([\d،, ]+)/)[1].split(/[،,]/).filter(x=>x.trim()).length;
 assert.equal(info.mahawir.length,built);
 if(built===(plan.match(/`\d\d-[a-z0-9-]+`/g)||[]).length) assert.deepEqual(seen,Array.from({length:total},(_,i)=>i+1),'every verse once, in order '+key);
 const dom=await fixture('surah.html?id='+id);await new Promise(r=>setTimeout(r,150));const d=dom.window.document;
 info.mahawir.forEach(m=>assert(d.querySelector(`a[href$="${m.file}"]`),'surah index lists '+m.file));
 assert(d.querySelector('a[href$="00-muqaddimat-alsurah.html"]'),'intro linked');dom.window.close();
 console.log(`PASS ${key}: intro + ${info.mahawir.length} axes load without errors; ${seen.length}/${total} verses in order; word meanings on tap; surah index.`);
}
(async()=>{
 for(const key of KEYS) if(fs.existsSync(path.join(root,`project-docs/${key}-plan.md`))) await check(key);
})().catch(e=>{console.error(e);process.exit(1);});
