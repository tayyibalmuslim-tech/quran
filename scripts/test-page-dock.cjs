// NODE_PATH=/path/to/node_modules node scripts/test-page-dock.cjs   (jsdom 26)
// الشريط الثابت: السابق والتالي عبر السور، و«الآيات فقط».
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
(async()=>{
 const list=JSON.parse(fs.readFileSync(path.join(root,'data/surahs-list.json'),'utf8')).filter(s=>s.folder).sort((a,b)=>a.id-b.id);
 const pages=s=>{const info=JSON.parse(fs.readFileSync(path.join(root,s.folder,'info.json'),'utf8'));return [...(info.muqaddimah?[info.muqaddimah.file]:[]),...info.mahawir.map(m=>m.file)].map(f=>s.folder+'/mahawir-pages/'+f);};
 const all=list.flatMap(pages);
 async function dock(file){
  const dom=await fixture(file);await new Promise(r=>setTimeout(r,250));
  const d=dom.window.document,el=d.querySelector('.tdb-dock');assert(el,'dock on '+file);
  const href=a=>a.getAttribute('aria-disabled')==='true'?null:new URL(a.href).pathname.slice(1);
  return {dom,d,prev:href(el.querySelector('.tdb-dock-prev')),next:href(el.querySelector('.tdb-dock-next')),mode:el.querySelector('.tdb-dock-mode'),el};
 }
 // داخل السورة، وعبر حدود السور في الاتجاهين، وحدّا المصحف
 const yusuf=pages(list.find(s=>s.id===12));
 for(const [i,f] of [[3,yusuf[3]],[0,yusuf[0]],[yusuf.length-1,yusuf[yusuf.length-1]]]){
  const k=all.indexOf(f),x=await dock(f);
  assert.equal(x.prev,all[k-1]||null,'prev of '+f);assert.equal(x.next,all[k+1]||null,'next of '+f);
  if(i===yusuf.length-1){assert(x.next.startsWith(list[list.findIndex(s=>s.id===12)+1].folder));assert(x.el.querySelector('.tdb-dock-next').title.includes('سورة '));}
  x.dom.window.close();
 }
 let x=await dock(all[0]);assert.equal(x.prev,null,'first page has no previous');x.dom.window.close();
 x=await dock(all[all.length-1]);assert.equal(x.next,null,'last page has no next');x.dom.window.close();
 // «الآيات فقط»: لا يظهر في صفحة المقدمة، ويبدّل ويُحفظ في صفحات المحاور
 x=await dock(yusuf[0]);assert.equal(x.mode,null,'no verses-only toggle on intro');x.dom.window.close();
 x=await dock(yusuf[3]);
 assert.equal(x.d.body.classList.contains('tdb-verses-only'),false);
 x.mode.click();assert(x.d.body.classList.contains('tdb-verses-only'));assert.equal(x.mode.getAttribute('aria-pressed'),'true');
 assert.equal(x.dom.window.localStorage.getItem('quran-tadabbur-verses-only'),'1');
 const css=fs.readFileSync(path.join(root,'assets/tadabbur.css'),'utf8');assert(css.includes('body.tdb-verses-only .sub-block .field:not(:has(.verses-text))'));
 x.mode.click();assert(!x.d.body.classList.contains('tdb-verses-only'));assert.equal(x.dom.window.localStorage.getItem('quran-tadabbur-verses-only'),'0');
 x.dom.window.close();
 console.log('PASS: dock prev/next inside a surah, across surahs both ways, and at both ends; verses-only toggle on axis pages (not intro), persisted.');
})().catch(e=>{console.error(e);process.exit(1);});
