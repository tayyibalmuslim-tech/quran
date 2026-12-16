// NODE_PATH=/path/to/node_modules node scripts/test-highlight-verses.cjs   (jsdom 26)
// تظليل نص الآيات يُحفظ بمواضعه في النص، فيبقى بعد إضافة معانٍ جديدة للمفردات (.wq) في الصفحة،
// والسجل القديم (innerHTML كامل) يتحوّل دون أن يعيد المعاني القديمة.
const {JSDOM,ResourceLoader,VirtualConsole}=require('jsdom');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const P='surahs/020-taha/mahawir-pages/01-quran-tadhkirah.html';
class Resources extends ResourceLoader {
 fetch(url){const u=new URL(url);
  if(u.hostname!=='quran.test'||u.pathname.endsWith('firebase-sync.js'))return Promise.resolve(Buffer.from(''));
  return Promise.resolve(fs.readFileSync(path.join(root,u.pathname)));}
}
async function open(html,storage){
 const errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));
 const dom=new JSDOM(html,{url:'https://quran.test/'+P,runScripts:'dangerously',resources:new Resources(),virtualConsole:vc,pretendToBeVisual:true,beforeParse(w){
  Object.entries(storage||{}).forEach(([k,v])=>w.localStorage.setItem(k,v));
  w.fetch=async url=>{const f=path.join(root,new URL(url,w.location.href).pathname);return {ok:fs.existsSync(f),text:async()=>fs.readFileSync(f,'utf8'),json:async()=>JSON.parse(fs.readFileSync(f,'utf8'))};};
  w.scrollTo=()=>{};w.document.execCommand=()=>false;w.document.queryCommandState=()=>false;w.document.queryCommandSupported=()=>false;
 }});
 await new Promise(r=>dom.window.addEventListener('load',r));await new Promise(r=>setTimeout(r,150));
 assert.deepEqual(errors,[]);return dom;
}
(async()=>{
 const page=fs.readFileSync(path.join(root,P),'utf8');
 const surah=page.match(/data-surah="(\d+)"/)[1],mahwar=page.match(/data-mahwar="([^"]+)"/)[1];
 const KEY=`quran-tadabbur-hl-${surah}-${mahwar}`;
 // الصفحة «القديمة»: أول معنى مفردة غير موجود
 const firstWq=page.match(/<span class="wq" data-m="[^"]*">([^<]*)<\/span>/);
 const oldPage=page.replace(firstWq[0],firstWq[1]);
 let dom=await open(oldPage),d=dom.window.document;
 const v=d.querySelector('.verses-text');const id=v.dataset.hlId;
 const tn=[...v.childNodes].find(n=>n.nodeType===3&&n.textContent.trim().length>8);
 // سجل قديم: innerHTML كامل فيه تظليل لجزء من النص وبلا المعنى الأول
 const mark=d.createElement('mark');mark.className='hl-yellow';
 const r=d.createRange();r.setStart(tn,1);r.setEnd(tn,6);r.surroundContents(mark);
 const marked=mark.textContent,legacy={[id]:v.innerHTML};dom.window.close();
 const legacyStore=JSON.stringify({ts:1,data:legacy});

 // 1) السجل القديم فوق الصفحة الجديدة: التظليل يبقى، والمعنى الجديد يظهر، ويتحوّل السجل إلى v3
 dom=await open(page,{[KEY]:legacyStore});d=dom.window.document;
 let nv=d.querySelector(`[data-hl-id="${id}"]`);
 assert.equal(nv.querySelector('mark.hl-yellow').textContent,marked,'highlight kept');
 assert.equal(nv.querySelector('.wq').textContent,firstWq[1],'first (new) meaning present');
 const saved=JSON.parse(dom.window.localStorage.getItem(KEY)).data[id];
 assert.equal(saved.v,3);assert.equal(saved.n,nv.textContent.length);assert.equal(saved.r.length,1);
 const v3=dom.window.localStorage.getItem(KEY);dom.window.close();

 // 2) v3 يُعاد رسمه حرفيًا، حتى عبر حدود عنصر .wq
 dom=await open(page,{[KEY]:v3});d=dom.window.document;nv=d.querySelector(`[data-hl-id="${id}"]`);
 assert.equal([...nv.querySelectorAll('mark')].map(m=>m.textContent).join(''),marked);
 const T=nv.textContent,wq=[...nv.querySelectorAll('.wq')].find(x=>T.indexOf(x.textContent)>3),start=T.indexOf(wq.textContent)-2,end=start+wq.textContent.length+4;
 dom.window.close();
 const across=JSON.stringify({ts:2,data:{[id]:{v:3,n:T.length,r:[[start,end,'mark','hl-green']]}}});
 dom=await open(page,{[KEY]:across});d=dom.window.document;nv=d.querySelector(`[data-hl-id="${id}"]`);
 assert.equal([...nv.querySelectorAll('mark.hl-green')].map(m=>m.textContent).join(''),T.slice(start,end));
 assert.equal(nv.textContent,T,'text unchanged');assert(nv.querySelector('.wq'),'tooltip span survives');
 // وسوم غير مسموحة لا تُرسم
 dom.window.close();
 dom=await open(page,{[KEY]:JSON.stringify({ts:3,data:{[id]:{v:3,r:[[0,4,'script','x']]}}})});
 assert.equal(dom.window.document.querySelector(`[data-hl-id="${id}"] script`),null);// مواضع خارج النص تُتجاهل بلا خطأ
 dom.window.close();
 dom=await open(page,{[KEY]:JSON.stringify({ts:4,data:{[id]:{v:3,r:[[-2,3,'mark','hl-green'],[0,1e6,'mark','hl-green']]}}})});
 assert.equal(dom.window.document.querySelector(`[data-hl-id="${id}"] mark`),null);dom.window.close();
 console.log('PASS: verse highlights stored by text offsets; legacy records migrate without restoring old glossary; ranges across tooltip spans.');
})().catch(e=>{console.error(e.name,e.message,e.stack);process.exit(1);});
