"""Build Surah Al-Isra pages from project-docs/isra-plan.md + isra-glossary.txt (same engine as build_yusuf.py).

يبني المحاور المذكورة في سطر «المحاور المبنية» فقط، بأسماء ملفاتها الثابتة في الخطة.
لا يكتب فوق صفحة محور موجودة إلا بـ --force: إعادة توليد نص الآيات بعد استعمال الهايلايت
تمسّ البيانات المحفوظة. وinfo.json والتنقل بين المحاور يُعاد توليدهما دائمًا (خارج منطقة الهايلايت).
The Quran is read verbatim; normalization is solely for locating glossary terms.
Run: python3 scripts/build_isra.py [--force]
"""
from pathlib import Path
import re, json, html, sys, unicodedata

ROOT = Path(__file__).resolve().parents[1]
SURAH, NAME, TYPE = 17, 'الإسراء', 'مكية'
FOLDER = ROOT/'surahs/017-al-isra'
FORCE = '--force' in sys.argv
AR = str.maketrans('0123456789', '٠١٢٣٤٥٦٧٨٩')
def num(n): return str(n).translate(AR)
def norm(s):
    s = s.replace('ٰ', 'ا').translate(str.maketrans({'ٱ':'ا','أ':'ا','إ':'ا','آ':'ا','ؤ':'و','ئ':'ي','ى':'ا','ء':'','ـ':''}))
    return ''.join(c for c in s if not unicodedata.category(c).startswith('M') and c not in '۞۩اۥۦ').strip()

quran = json.loads(re.search(r'const QURAN_DATA\s*=\s*(\[.*\]);', (ROOT/'assets/quran-data.js').read_text(), re.S)[1])
verses = next(s['verses'] for s in quran if s['id'] == SURAH)
assert len(verses) == 111

glossary = {}
for line in (ROOT/'project-docs/isra-glossary.txt').read_text().splitlines():
    if not line or line.startswith('#'): continue
    n, *items = line.split('|')
    glossary[int(n)] = [p.split('=', 1) for p in items]

def annotate(n):
    original = verses[n-1]
    tokens = list(re.finditer(r'[^\sۖۗۘۙۚۛ۞۩]+', original))
    spans = []
    for word, meaning in glossary.get(n, []):
        parts = word.split()
        matches = []
        for i in range(len(tokens)-len(parts)+1):
            chunk = tokens[i:i+len(parts)]
            if [norm(t.group()) for t in chunk] == [norm(p) for p in parts]:
                matches.append((chunk[0].start(), chunk[-1].end(), meaning))
        if not matches:
            raise ValueError(f'{n}: cannot locate {word!r}; tokens: ' + ', '.join(norm(t.group()) for t in tokens))
        spans.extend(matches)
    spans.sort()
    out, end = [], 0
    for a, b, meaning in spans:
        assert a >= end, (n, 'overlapping glossary')
        assert meaning.endswith('.') and '"' not in meaning, (n, meaning)
        out.append(html.escape(original[end:a]))
        out.append(f'<span class="wq" data-m="{html.escape(meaning, quote=True)}">{html.escape(original[a:b])}</span>')
        end = b
    out.append(html.escape(original[end:]))
    return ''.join(out)

# ---------- الخطة ----------
plan = (ROOT/'project-docs/isra-plan.md').read_text()
built = {int(x) for x in re.search(r'\*\*المحاور المبنية:\*\*\s*([\d،, ]+)', plan)[1].replace('،', ',').split(',') if x.strip()}
slugs = ['alisra-bani-israel','hidayat-alquran','alwasaya','altawhid','iblis-takrim','althabat','altahaddi','musa-alkhitam']
colors = ['gold','coral','purple','teal','blue','green','coral','gold']
axes = []
for line in plan.splitlines():
    if not line.startswith('| ') or '–' not in line: continue
    title, rng, subtitle, reason = [x.strip() for x in line.strip('|').split('|')]
    a, b = map(int, rng.split('–'))
    if not axes or axes[-1]['title'] != title:
        i = len(axes)
        axes.append(dict(file=f'{i+1:02}-{slugs[i]}.html', title=title, range=f'{a}-{b}', color=colors[i], subsections=[]))
    axes[-1]['subsections'].append(dict(title=subtitle, range=f'{a}-{b}'))
    axes[-1]['range'] = axes[-1]['range'].split('-')[0] + f'-{b}'
assert len(axes) == 8 and sum(len(m['subsections']) for m in axes) == 24
covered = [n for m in axes for s in m['subsections'] for n in range(int(s['range'].split('-')[0]), int(s['range'].split('-')[1])+1)]
assert covered == list(range(1, 112)), 'plan gap/overlap'
assert built and built <= set(range(1, 9))
total = len(axes)
built_axes = [(i, m) for i, m in enumerate(axes) if i+1 in built]

# كل الآيات التي ستُبنى يجب أن تُحلّ مفرداتها قبل كتابة أي صفحة
annotated = {n: annotate(n) for i, m in built_axes for s in m['subsections']
             for n in range(int(s['range'].split('-')[0]), int(s['range'].split('-')[1])+1)}

pages = FOLDER/'mahawir-pages'; pages.mkdir(parents=True, exist_ok=True)
# صفحة المقدمة تُبنى مع المحور الأول (مكانها قبله في التنقل)
INTRO = 1 in built
intro_file = '00-muqaddimat-alsurah.html'
info = dict(id=SURAH, name_ar=NAME, type=TYPE, total_verses=111)
if INTRO: info['muqaddimah'] = dict(file=intro_file, title='مقدمة السورة')
info['mahawir'] = [m for i, m in built_axes]
(FOLDER/'info.json').write_text(json.dumps(info, ensure_ascii=False, indent=2) + '\n')

# مكونات الصفحة من سورة طه المبنية (المرجع المعتمد بعد البقرة)
reference = (ROOT/'surahs/020-taha/mahawir-pages/03-firawn-saharah.html').read_text()
prefix = reference.split('<header>')[0]
prefix = prefix.replace('data-surah="20"', f'data-surah="{SURAH}"').replace('id=20', f'id={SURAH}').replace('سورة طه', f'سورة {NAME}')
prefix = re.sub(r'<title>.*?</title>', '<title>{title} — سورة ' + NAME + '</title>', prefix)
prefix = re.sub(r'data-mahwar="[^"]+"', 'data-mahwar="{mahwar}"', prefix)
assert 'طه' not in prefix and 'data-surah="20"' not in prefix
editor = re.search(r'<div class="note-editor">.*?<div class="note-editor-actions">.*?</div>\s*</div>', reference, re.S)[0]
ending = reference[reference.index('<div id="selectionMenu">'):]
source = '<a href="https://dorar.net/tafseer/17" target="_blank" rel="noopener">معاني المفردات: صياغة تحريرية بمساعدة الذكاء الاصطناعي على ضوء التفسير الميسر وتفسيري السعدي وابن كثير — تُراجع</a>'

def note(group, placeholder):
    e = re.sub(r'data-placeholder="[^"]*"', f'data-placeholder="{placeholder}"', editor)
    return f'<div class="notes-list"></div>\n<button type="button" class="note-add-btn" data-note-group="{group}">➕ إضافة</button>\n' + e

def nav_html(pos):
    """التنقل بين المحاور المبنية فقط؛ وما لم يُبنَ بعدُ يحيل إلى فهرس السورة."""
    prev = built_axes[pos-1][1]['file'] if pos > 0 else None
    nxt = built_axes[pos+1][1]['file'] if pos+1 < len(built_axes) else None
    out = '<div class="nav-links">'
    if prev: out += f'<a href="{prev}">→ المحور السابق</a>'
    elif INTRO and built_axes[pos][0] == 0: out += f'<a href="{intro_file}">→ مقدمة السورة</a>'
    else: out += f'<a href="../../../surah.html?id={SURAH}">→ فهرس سورة {NAME}</a>'
    out += f'<a href="{nxt}">المحور التالي ←</a>' if nxt else f'<a href="../../../surah.html?id={SURAH}">فهرس سورة {NAME} ←</a>'
    return out + '</div>'

written, kept = [], []
for pos, (i, m) in enumerate(built_axes):
    target = pages/m['file']
    nav = nav_html(pos)
    if target.exists() and not FORCE:
        # الصفحة منشورة: نحدّث التنقل وحده (خارج منطقة الهايلايت) ولا نمس نص الآيات
        text = target.read_text()
        text = re.sub(r'<div class="nav-links">.*?</div>', nav, text, count=1, flags=re.S)
        target.write_text(text); kept.append(m['file']); continue
    blocks = []
    for sub in m['subsections']:
        a, b = map(int, sub['range'].split('-'))
        text = ' '.join(f'{annotated[n]} <span class="ayah-num">({num(n)})</span>' for n in range(a, b+1))
        block = f'<section class="sub-block" id="section-{a}-{b}">\n<div class="sub-header"><span class="sub-title">{sub["title"]}</span><span class="sub-range">{num(a)}–{num(b)}</span></div>\n'
        block += f'<div class="field"><div class="field-label">نص الآيات — المس الكلمة المسطرة لمعناها</div><div class="field-value verses-text">﴿{text}﴾</div></div>\n'
        block += '<div class="field"><div class="field-label">التدبر</div><div class="field-value">' + note(f'tadabbur-{SURAH}-{a}-{b}', 'اكتب تدبرك...') + '</div></div>\n'
        block += '<div class="field"><div class="field-label">المعنى التفصيلي</div><div class="field-value">\n'
        for n in range(a, b+1):
            group = f'tafsir-{SURAH}-{n}'
            block += f'<div class="ayah-note-block" data-note-group="{group}"><span class="tafsir-ayah">{html.escape(verses[n-1])} ({num(n)})</span>\n' + note(group, 'اكتب المعنى التفصيلي للآية...') + '</div>\n'
        blocks.append(block + '</div></div>\n</section>')
    a, b = map(int, m['range'].split('-'))
    head = prefix.replace('{title}', m['title']).replace('{mahwar}', m['file'][:-5])
    page = head + f'<header><span class="mahwar-badge">المحور {num(i+1)} من {num(total)}</span><h1>{m["title"]}</h1><p class="range">الآيات {num(a)}–{num(b)}</p></header>\n<main>\n' + '\n'.join(blocks) + '\n' + nav + f'\n</main>\n<footer>سورة {NAME} — مصحف التدبر<br>' + source + '</footer>\n' + ending
    target.write_text(page); written.append(m['file'])

# ---------- صفحة المقدمة ----------
def box(title, body):
    return f'<section class="sub-block"><div class="sub-header"><span class="sub-title">{title}</span></div><div class="field"><div class="field-value">{body}</div></div></section>\n'
if INTRO:
    target = pages/intro_file
    if target.exists() and not FORCE:
        kept.append(intro_file)
    else:
        words = sum(len(v.split()) for v in verses)
        intro = '<div class="info-grid">' + ''.join(f'<div class="info-card"><div class="info-label">{k}</div><div class="info-value">{v}</div></div>' for k, v in [('نوع السورة', TYPE), ('ترتيبها في المصحف', num(SURAH)), ('عدد آياتها', num(111)), ('كلمات النص المعتمد', num(words))]) + '</div>\n'
        intro += box('التعريف بالسورة', '<p>سورة الإسراء سورة مكية، ترتيبها السابعة عشرة في المصحف، وعدد آياتها مائة وإحدى عشرة آية. سُميت بالإسراء لافتتاحها بذكر إسراء النبي ﷺ من المسجد الحرام إلى المسجد الأقصى، وتسمى أيضًا سورة بني إسرائيل لما ذكرته من خبرهم في أولها وآخرها.</p><p>تفتتح بالتسبيح وتختم بالحمد والتكبير، وتدور حول القرآن الذي يهدي للتي هي أقوم، وتقرير التوحيد والبعث، وتثبيت النبي ﷺ أمام كيد المشركين ومطالبهم.</p>')
        intro += box('فضل السورة', '<div class="field-value empty">لم يُدرج هنا حديث في فضل خاص للسورة؛ يُضاف بعد التحقق من صحته ومصدره.</div>')
        intro += box('أبرز موضوعات السورة', 'تبدأ السورة بالإسراء، ثم بكتاب موسى وما قضاه الله على بني إسرائيل من الإفساد مرتين وعقوبته، ثم بهداية القرآن ومسؤولية كل إنسان عن عمله. وتجمع وصايا جامعة: التوحيد وبر الوالدين وحق القرابة والتوسط في الإنفاق وحفظ النفس والعرض ومال اليتيم والعهد والكيل والتثبت والتواضع. ثم تبطل الشرك وتقرر البعث، وتذكر قصة إبليس وتكريم بني آدم، وتثبت النبي ﷺ بالصلاة والتهجد والقرآن، وتتحدى بالقرآن وترد مطالب المشركين، وتختم بخبر موسى وفرعون ونزول القرآن بالحق، والدعاء بالأسماء الحسنى والحمد والتكبير.')
        intro += box('تدبراتي الشخصية', note(f'muqaddimah-{SURAH}-tadabbur', 'اكتب ملاحظتك العامة على السورة...'))
        head = prefix.replace('{title}', f'مقدمة سورة {NAME}').replace('{mahwar}', intro_file[:-5])
        first = built_axes[0][1]['file']
        page = head + f'<header><span class="mahwar-badge">مقدمة السورة</span><h1>مقدمة سورة {NAME}</h1><p class="range">قبل المحور الأول</p></header>\n<main>\n' + intro + f'\n<div class="nav-links"><a href="{first}">ابدأ المحور الأول ←</a></div>\n</main>\n<footer>سورة {NAME} — مصحف التدبر<br>' + source + '</footer>\n' + ending
        target.write_text(page); written.append(intro_file)

print(f'Built: {written or "—"}; kept (nav only): {kept or "—"}; info.json mahawir: {[m["file"] for i, m in built_axes]}')
