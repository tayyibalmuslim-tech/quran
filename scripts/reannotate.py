"""يعيد كتابة «نص الآيات» وحده في صفحات سورة مبنية من قاموس مفرداتها، ولا يمس شيئًا آخر في الصفحة
(المقدمة، المحررات، التنقل، المعرّفات). يُستعمل لتوسيع معاني المفردات في سورة منشورة.
آمن مع الهايلايت: تظليل نص الآيات يُحفظ بمواضعه في النص (v3) والنص نفسه لا يتغير، فيُعاد رسمه فوق المعاني الجديدة.
Run: python3 scripts/reannotate.py <surah-id> <surah-folder> <glossary.txt>
"""
from pathlib import Path
import re, json, html, sys, unicodedata

ROOT = Path(__file__).resolve().parents[1]
SURAH, FOLDER, GLOSS = int(sys.argv[1]), ROOT/sys.argv[2], ROOT/sys.argv[3]
AR = '٠١٢٣٤٥٦٧٨٩'
def num(n): return ''.join(AR[int(c)] for c in str(n))
def norm(s):
    s = s.replace('ٰ', 'ا').translate(str.maketrans({'ٱ':'ا','أ':'ا','إ':'ا','آ':'ا','ؤ':'و','ئ':'ي','ى':'ا','ء':'','ـ':''}))
    return ''.join(c for c in s if not unicodedata.category(c).startswith('M') and c not in '۞۩اۥۦ').strip()

quran = json.loads(re.search(r'const QURAN_DATA\s*=\s*(\[.*\]);', (ROOT/'assets/quran-data.js').read_text(), re.S)[1])
verses = next(s['verses'] for s in quran if s['id'] == SURAH)
glossary = {}
for line in GLOSS.read_text().splitlines():
    if not line or line.startswith('#'): continue
    n, *items = line.split('|')
    glossary.setdefault(int(n), []).extend(p.split('=', 1) for p in items)

def annotate(n):
    original = verses[n-1]
    tokens = list(re.finditer(r'[^\sۖۗۘۙۚۛ۞۩]+', original))
    spans = []
    for word, meaning in glossary.get(n, []):
        parts = word.split()
        found = [(c[0].start(), c[-1].end(), meaning) for i in range(len(tokens)-len(parts)+1)
                 for c in [tokens[i:i+len(parts)]] if [norm(t.group()) for t in c] == [norm(p) for p in parts]]
        if not found: raise ValueError(f'{n}: cannot locate {word!r}')
        spans.extend(found)
    spans.sort(); out, end = [], 0
    for a, b, meaning in spans:
        assert a >= end, (n, 'overlapping glossary')
        assert meaning.endswith('.') and '"' not in meaning, (n, meaning)
        out += [html.escape(original[end:a]), f'<span class="wq" data-m="{html.escape(meaning, quote=True)}">{html.escape(original[a:b])}</span>']
        end = b
    return ''.join(out) + html.escape(original[end:])

total = 0
for page in sorted((FOLDER/'mahawir-pages').glob('*.html')):
    text = page.read_text()
    def rebuild(m):
        nums = [int(''.join(str(AR.index(c)) for c in x)) for x in re.findall(r'<span class="ayah-num">\(([٠-٩]+)\)</span>', m[1])]
        assert nums == list(range(nums[0], nums[-1]+1)), (page.name, nums)
        body = ' '.join(f'{annotate(n)} <span class="ayah-num">({num(n)})</span>' for n in nums)
        return f'verses-text">﴿{body}﴾</div>'
    new, k = re.subn(r'verses-text">﴿(.*?)﴾</div>', rebuild, text, flags=re.S)
    if new != text:
        # ما خارج نص الآيات لم يتغير
        strip = lambda s: re.sub(r'verses-text">﴿.*?﴾</div>', '', s, flags=re.S)
        assert strip(new) == strip(text), page.name
        page.write_text(new)
    total += k
print(f'{FOLDER.name}: rewrote {total} verse blocks; {sum(len(v) for v in glossary.values())} glossary entries')
