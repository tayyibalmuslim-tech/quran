// NODE_PATH=/path/to/node_modules node scripts/test-yusuf.cjs   (jsdom 26)
// سورة يوسف بالبيانات الحقيقية: صفحة المحور، وطبقة ملاحظات الشيخ، وبطاقات أنكي، والهاشتاجات، وفهرس السورة.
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
 const window={};new Function('window',fs.readFileSync(path.join(root,'data/sheikh-notes/012.js'),'utf8'))(window);
 const notes=window.SHEIKH_NOTES[12];
 const info=JSON.parse(fs.readFileSync(path.join(root,'surahs/012-yusuf/info.json'),'utf8'));
 assert.equal(info.mahawir.length,8);assert.equal(info.muqaddimah.file,'00-muqaddimat-alsurah.html');
 const dir='surahs/012-yusuf/mahawir-pages/';const P=dir+'03-bayt-alaziz.html';
 const pageOf=n=>n.at==='intro'?info.muqaddimah.file:info.mahawir.find(m=>{const [a,b]=m.range.split('-').map(Number);return n.at[0]>=a&&n.at[0]<=b;}).file;
 let placed=0,dom,w,d;
 for(const file of [info.muqaddimah.file,...info.mahawir.map(m=>m.file)]){
  dom=await fixture(dir+file);w=dom.window;d=w.document;
  assert.equal(d.body.dataset.surah,'12');assert(w.TadabburSheikhLayer,'layer loaded '+file);
  const mine=notes.filter(n=>pageOf(n)===file);
  const blockOf=n=>[...d.querySelectorAll('.ayah-note-block')].find(b=>b.querySelector('.tafsir-ayah').textContent.includes('('+toAr(n)+')'));
  mine.forEach(n=>{const host=n.at==='intro'?d:blockOf(n.at[0]);assert(host&&host.querySelector(`.sl-note[data-id="${n.id}"]`),n.id+' on '+file);});
  assert.equal(d.querySelectorAll('.sl-note').length,mine.length,file);placed+=mine.length;
  if(file!==P)w.close();
 }
 assert.equal(placed,notes.length);
 dom=await fixture(P);w=dom.window;d=w.document;
 assert.equal(d.querySelector('h1').textContent,'يوسف في بيت العزيز');
 assert.equal(d.querySelectorAll('.sub-block').length,4);assert.equal(d.querySelectorAll('.ayah-note-block').length,14);
 assert.equal(d.querySelectorAll('.sl-sheikh').length,0,'one sheikh: no sheikh filter');
 const blockOf=n=>[...d.querySelectorAll('.ayah-note-block')].find(b=>b.querySelector('.tafsir-ayah').textContent.includes('('+toAr(n)+')'));
 // الغريب: الكلمة من نص المصحف، والتفصيل خلف زر
 const g=d.querySelector('.sl-note.sl-k-gharib');assert(g.querySelector('.sl-word').textContent.length>1);assert(g.querySelector('.sl-detail').hidden);
 assert(blockOf(21).querySelector('.sl-src').textContent.includes('الشيخ أحمد عبد المنعم — تفسير سورة يوسف: المحاضرة ٣'));
 // بطاقات أنكي: كل ملاحظات الشيخ، والآية من المصحف
 await w.TadabburEngine.loadScript('https://quran.test/assets/anki-export.js');
 const out=w.TadabburAnki.build({mine:false});assert.equal(out.count,notes.filter(n=>pageOf(n)===info.mahawir[2].file).length);
 assert(out.text.includes(w.eval('QURAN_DATA').find(s=>s.id===12).verses[22]));assert(out.text.includes('مصحف_التدبر::يوسف::محور_03'));
 w.close();
 // الهاشتاجات: ملاحظات الشيخ برابط إلى الملاحظة نفسها
 dom=await fixture('hashtags.html#'+encodeURIComponent('العفة'));d=dom.window.document;await new Promise(r=>setTimeout(r,200));
 // الوسم مشترك بين المصادر: نعدّ بطاقات يوسف وحدها (كل بطاقة منها برابط إلى ملاحظتها في صفحة المحور)
 const allCards=[...d.querySelectorAll('.card')];
 const cards=allCards.filter(c=>(c.querySelector('.meta').getAttribute('href')||'').includes('#n=012_amonem_'));
 assert(allCards.length>=cards.length);
 assert.equal(cards.length,notes.filter(n=>n.tags.includes('العفة')).length);
 assert(cards.every(c=>c.querySelector('.meta').getAttribute('href').startsWith(P+'#n=012_amonem_')));
 assert(cards[0].querySelector('.src-badge').textContent.includes('الشيخ أحمد عبد المنعم'));dom.window.close();
 // فهرس السورة يعرض المحور المبني
 dom=await fixture('surah.html?id=12');await new Promise(r=>setTimeout(r,150));d=dom.window.document;
 info.mahawir.forEach(m=>assert(d.querySelector(`a[href$="${m.file}"]`),'surah index lists '+m.file));assert(d.querySelector('a[href$="00-muqaddimat-alsurah.html"]'),'intro linked');dom.window.close();
 console.log('PASS: Yusuf intro + 8 axes; '+notes.length+' sheikh notes each under its verse on its own page; gharib detail; source line; anki export; hashtags links; surah index.');
})().catch(e=>{console.error(e);process.exit(1);});
