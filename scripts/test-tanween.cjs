// التنوين المتتابع في الرسم العثماني:
// نص Tanzil الأصلي يكتبه بحروف بديلة (U+065E فتحة بنقطتين، U+0657 ضمة مقلوبة، U+0656 ألف تحتية)
// يرسمها خط Amiri بشكلها الحرفي فتظهر علامات غريبة فوق الهمزة والتاء وغيرهما.
// الصحيح: U+08F1 (ضمتان متتابعتان)، U+08F0 (فتحتان متتابعتان)، U+08F2 (كسرتان متتابعتان).
// هذا الاختبار يمنع رجوع الحروف القديمة مع أي سورة جديدة أو نص قرآن مستورد.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { execSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const OLD = /[\u065E\u0657\u0656]/;
const files = execSync('git ls-files', { cwd: ROOT, encoding: 'utf8' }).split('\n')
  .filter(f => /\.(html|js|json|txt|md)$/.test(f) && f !== 'scripts/test-tanween.cjs');

const bad = [];
for (const f of files) {
  const text = fs.readFileSync(path.join(ROOT, f), 'utf8');
  const lines = text.split('\n');
  lines.forEach((line, i) => { if (OLD.test(line)) bad.push(`${f}:${i + 1}`); });
}
assert.deepStrictEqual(bad.slice(0, 20), [],
  `حروف تنوين قديمة (U+065E/U+0657/U+0656) في ${bad.length} سطر — حوّلها إلى U+08F1/U+08F0/U+08F2`);

const quran = fs.readFileSync(path.join(ROOT, 'assets/quran-data.js'), 'utf8');
for (const [mark, name] of [['\u08F1', 'ضمتان متتابعتان'], ['\u08F0', 'فتحتان متتابعتان'], ['\u08F2', 'كسرتان متتابعتان']]) {
  assert.ok(quran.split(mark).length > 500, `نص القرآن يستعمل ${name} بالحرف الصحيح`);
}
assert.ok(quran.includes('\u0621\u08F1') && quran.includes('\u0629\u08F1'), 'التنوين فوق الهمزة والتاء المربوطة (مثل: شفاءٌ ورحمةٌ)');

console.log(`PASS: ${files.length} files free of legacy tanween marks; Quran text uses U+08F0-U+08F2.`);
