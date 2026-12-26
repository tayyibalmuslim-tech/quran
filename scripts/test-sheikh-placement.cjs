// NODE_PATH=/path/to/node_modules node scripts/test-sheikh-placement.cjs   (jsdom 26)
// كل ملاحظات الشيوخ بالبيانات الحقيقية (كل المصادر عدا يوسف المختبرة في test-yusuf): كل ملاحظة تحت آيتها في صفحتها، بشارة شيخها وسلسلتها ودرسها، والغريب خلف زر، والهاشتاجات.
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
 const W={};new Function('window',fs.readFileSync(path.join(root,'data/sheikh-notes/index.js'),'utf8'))(W);
 new Function('window',fs.readFileSync(path.join(root,'data/tafsir-sources.js'),'utf8'))(W);
 const folders=fs.readdirSync(path.join(root,'surahs'));let total=0,surahs=0;
 for(const n of W.SHEIKH_NOTES_INDEX){
  new Function('window',fs.readFileSync(path.join(root,'data/sheikh-notes/'+String(n).padStart(3,'0')+'.js'),'utf8'))(W);
  const notes=W.SHEIKH_NOTES[n].filter(x=>x.src!=='amonem_yusuf'&&Array.isArray(x.at));if(!notes.length)continue;surahs++;
  const folder='surahs/'+folders.find(f=>f.startsWith(String(n).padStart(3,'0')+'-'))+'/';
  const info=JSON.parse(fs.readFileSync(path.join(root,folder+'info.json'),'utf8'));
  const pageOf=x=>info.mahawir.find(m=>{const [a,b]=m.range.split('-').map(Number);return x.at[0]>=a&&x.at[0]<=b;}).file;
  for(const file of [...new Set(notes.map(pageOf))]){
   const dom=await fixture(folder+'mahawir-pages/'+file),w=dom.window,d=w.document;
   assert(w.TadabburSheikhLayer,'layer loaded '+file);
   /* المطففين (83) ترقّم آياتها بأرقام غربية، والطبقة تقبل الصيغتين */
   const blockOf=v=>[...d.querySelectorAll('.ayah-note-block')].find(b=>{const t=b.querySelector('.tafsir-ayah').textContent;return t.includes('('+toAr(v)+')')||t.includes('('+v+')');});
   for(const x of notes.filter(x=>pageOf(x)===file)){
    const b=blockOf(x.at[0]);assert(b,'block for '+n+':'+x.at[0]);
    const el=b.querySelector(`.sl-note[data-id="${x.id}"]`);assert(el,x.id+' under its verse on '+file);
    const S=W.TAFSIR_SOURCES[x.src];assert(el.querySelector('.sl-src').textContent.includes(S.sheikh+' — '+S.series+': المحاضرة '+toAr(x.refs[0].l)),x.id+' source line');
    if(x.k==='gharib'){assert.equal(el.querySelector('.sl-word').textContent,x.word);
     const det=el.querySelector('.sl-detail');if(x.detail)assert(det&&det.hidden,x.id+' detail hidden');else assert(!det||!det.textContent.trim(),x.id+' no empty detail');}
    total++;
   }
   if(n===20&&file==='02-musa-risalah.html'){const g=d.querySelector('.sl-note.sl-k-gharib');assert(g);}
   w.close();
  }
 }
 assert(surahs>=9);
 // الهاشتاجات الجديدة تجمع ملاحظات الشيخ
 const all=[];for(const n of W.SHEIKH_NOTES_INDEX)all.push(...W.SHEIKH_NOTES[n]);
 for(const tag of ['منهج_المصلحين','الثبات_واليقين']){
  const dom=await fixture('hashtags.html#'+encodeURIComponent(tag));const d=dom.window.document;await new Promise(r=>setTimeout(r,250));
  const cards=[...d.querySelectorAll('.card')];assert.equal(cards.length,all.filter(x=>x.tags.includes(tag)).length,tag);
  assert(cards.some(c=>c.querySelector('.src-badge')&&c.querySelector('.src-badge').textContent.includes('الشيخ أحمد السيد')));dom.window.close();
 }
 console.log('PASS: sheikh notes (all sources but Yusuf) — '+total+' sheikh notes in '+surahs+' surahs, each under its verse on its own page; source line per majlis; gharib detail; new hashtags pages.');
})().catch(e=>{console.error(e);process.exit(1);});
