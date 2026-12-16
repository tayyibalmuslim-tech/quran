// NODE_PATH=/path/to/node_modules node scripts/test-anbiya.cjs   (jsdom 26)
// سورة الأنبياء: المقدمة والمحاور، ترتيب الآيات، معاني المفردات، فهرس السورة.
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
(async()=>{
 const info=JSON.parse(fs.readFileSync(path.join(root,'surahs/021-al-anbiya/info.json'),'utf8'));
 assert.equal(info.mahawir.length,6);assert.equal(info.muqaddimah.file,'00-muqaddimat-alsurah.html');
 const dir='surahs/021-al-anbiya/mahawir-pages/';let seen=[];
 for(const file of [info.muqaddimah.file,...info.mahawir.map(m=>m.file)]){
  const dom=await fixture(dir+file),w=dom.window,d=w.document;
  assert.equal(d.body.dataset.surah,'21');
  d.querySelectorAll('.tafsir-ayah').forEach(t=>{const m=t.textContent.match(/\(([٠-٩]+)\)\s*$/);seen.push(+m[1].replace(/[٠-٩]/g,c=>'٠١٢٣٤٥٦٧٨٩'.indexOf(c)));});
  // معنى المفردة يظهر باللمس ولا يخرج عن النص
  const wq=d.querySelector('.wq');if(wq){wq.dispatchEvent(new w.MouseEvent('click',{bubbles:true}));assert(wq.classList.contains('on'),'tap shows meaning '+file);assert(wq.dataset.m.endsWith('.'));}
  w.close();
 }
 assert.deepEqual(seen,Array.from({length:112},(_,i)=>i+1),'every verse once, in order');
 const dom=await fixture('surah.html?id=21');await new Promise(r=>setTimeout(r,150));const d=dom.window.document;
 info.mahawir.forEach(m=>assert(d.querySelector(`a[href$="${m.file}"]`),'surah index lists '+m.file));
 assert(d.querySelector('a[href$="00-muqaddimat-alsurah.html"]'),'intro linked');dom.window.close();
 console.log('PASS: Al-Anbiya intro + '+info.mahawir.length+' axes load without errors; 112 verses in order; word meanings on tap; surah index.');
})().catch(e=>{console.error(e);process.exit(1);});
