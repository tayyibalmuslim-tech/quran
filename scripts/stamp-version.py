"""يُشغَّل في خطوة النشر وحدها (static.yml) على نسخة البناء، ولا تُحفظ نتيجته في المستودع.

المتصفح يحتفظ بنسخ ملفات assets/ و data/ فترة، فبعد كل نشر قد يجمع صفحة جديدة مع محرك قديم
(فيرجع مثلًا تظليلًا محفوظًا بمعانٍ قديمة للمفردات). الحل: كل رابط لملف من assets/ في صفحات HTML
يأخذ ?v=<بصمة محتواه>، والملفات التي يحمّلها المحرك أثناء العمل (data/… وطبقة الشيوخ وأنكي)
تأخذ ?v=<رقم النشر>، فيتغير الرابط مع كل تغيير ويُجلب الجديد.
Run: python3 scripts/stamp-version.py <build-id>
"""
from pathlib import Path
import hashlib, re, sys

ROOT = Path(__file__).resolve().parents[1]
BUILD = re.sub(r'[^\w.-]', '', sys.argv[1] if len(sys.argv) > 1 else '')[:16]
assert BUILD, 'build id required'

# 1) رقم النشر داخل الملفات التي تحمّل غيرها أثناء العمل
for name in ['tadabbur-engine.js', 'note-hashtags.js', 'paragraph-marks.js', 'session-goals.js']:
    p = ROOT/'assets'/name
    s = p.read_text()
    assert "const BUILD = '';" in s, f'{name}: BUILD placeholder missing'
    p.write_text(s.replace("const BUILD = '';", f"const BUILD = '{BUILD}';", 1))

# 2) بصمة المحتوى لكل ملف من assets/ يُستدعى في صفحة
digest = {}
def stamp(m):
    attr, path = m[1], m[2]
    f = ROOT/'assets'/path.split('assets/', 1)[1]
    if not f.exists():
        return m[0]
    if f not in digest:
        digest[f] = hashlib.sha256(f.read_bytes()).hexdigest()[:10]
    return f'{attr}="{path}?v={digest[f]}"'

pages = 0
for html in ROOT.rglob('*.html'):
    if '.git' in html.parts or 'node_modules' in html.parts:
        continue
    s = html.read_text()
    t = re.sub(r'(src|href)="((?:\.\./)*(?:\./)?assets/[\w./-]+\.(?:js|css))"', stamp, s)
    if t != s:
        html.write_text(t); pages += 1
print(f'stamped {pages} pages, {len(digest)} assets, build {BUILD}')
