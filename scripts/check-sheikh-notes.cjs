// node scripts/check-sheikh-notes.cjs — فحص ملفات ملاحظات الشيوخ في data/sheikh-notes (بلا اعتماديات)
// المواصفة: project-docs/sheikh-notes.md و«ملحق التفسير» بند 12/ز.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const window = {};
const load = f => new Function('window', fs.readFileSync(path.join(root, f), 'utf8'))(window);
load('data/sheikh-notes/index.js'); load('data/tafsir-sources.js'); load('data/note-tags.js');
const QURAN = new Function(fs.readFileSync(path.join(root, 'assets/quran-data.js'), 'utf8') + ';return QURAN_DATA;')();
const tags = new Set(window.NOTE_TAGS.map(t => t.id));
const KINDS = new Set(['intro','tafsir','tadabbur','gharib','nuzul','aqwal','qiraa','munasaba','hidaya']);
const ALLOWED = /<\/?(b|strong|i|em|u|span|br|div|p)(\s[^>]*)?\/?>/gi;
const allVerses = QURAN.flatMap(s => s.verses);
let total = 0;
assert(Array.isArray(window.SHEIKH_NOTES_INDEX));
for (const n of window.SHEIKH_NOTES_INDEX) {
  const file = 'data/sheikh-notes/' + String(n).padStart(3, '0') + '.js';
  assert(fs.existsSync(path.join(root, file)), file + ' listed in index.js but missing');
  const text = fs.readFileSync(path.join(root, file), 'utf8');
  assert(text.startsWith('/* أُعدّ هذا المحتوى بمساعدة الذكاء الاصطناعي'), file + ': AI notice header');
  load(file);
  const notes = window.SHEIKH_NOTES[n], surah = QURAN.find(s => s.id === n);
  assert(Array.isArray(notes) && notes.length, file + ': SHEIKH_NOTES[' + n + ']');
  const ids = new Set();
  for (const note of notes) {
    const where = file + ' ' + note.id;
    assert(/^\d{3}_[a-z0-9]+_\d{3}$/.test(note.id) && note.id.startsWith(String(n).padStart(3, '0') + '_'), where + ': id format');
    assert(!ids.has(note.id), where + ': duplicate id'); ids.add(note.id);
    const src = window.TAFSIR_SOURCES[note.src];
    assert(src, where + ': unknown src ' + note.src);
    assert(KINDS.has(note.k), where + ': kind');
    if (note.at === 'intro') assert.equal(note.k, 'intro', where);
    else assert(Array.isArray(note.at) && note.at[0] >= 1 && note.at[0] <= note.at[1] && note.at[1] <= surah.verses.length, where + ': at');
    (note.refs || []).forEach(r => assert(src.lectures && src.lectures[r.l], where + ': lecture ' + r.l + ' not registered'));
    assert(Array.isArray(note.tags) && note.tags.length <= 3, where + ': tags');
    note.tags.forEach(t => assert(tags.has(t), where + ': tag not in data/note-tags.js: ' + t));
    assert(Number.isInteger(note.v) && note.v >= 1, where + ': v');
    const fields = note.k === 'gharib' ? ['short', 'detail'] : ['html'];
    if (note.k === 'gharib') {
      assert(note.word && note.short, where + ': gharib needs word + short');
      const verses = surah.verses.slice(note.at[0] - 1, note.at[1]).join(' ');
      assert(verses.includes(note.word), where + ': word not cut verbatim from quran-data.js');
    }
    for (const f of fields) {
      const v = note[f] || '';
      assert(!/[<](?!\/?(b|strong|i|em|u|span|br|div|p)\b)/i.test(v.replace(ALLOWED, '')), where + ': disallowed tag in ' + f);
      for (const m of v.matchAll(/﴿([^﴾]+)﴾/g))
        assert(allVerses.some(x => x.includes(m[1])), where + ': quoted verse not verbatim: ' + m[1].slice(0, 30));
      if (note.k !== 'gharib') for (let a = note.at[0]; Array.isArray(note.at) && a <= note.at[1]; a++)
        assert(!v.includes(surah.verses[a - 1]), where + ': copies the full text of its own verse');
    }
    total++;
  }
}
console.log('PASS: ' + total + ' sheikh notes in ' + window.SHEIKH_NOTES_INDEX.length + ' surah file(s): ids, sources/lectures, kinds, verse ranges, tags, verbatim Quran words/quotes, allowed HTML.');
