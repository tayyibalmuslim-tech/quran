"""بانٍ عام لسور مصحف التدبر (المؤمنون ← الناس) على محرك build_hajj.py نفسه.

كل سورة يعرّفها ملفان مرجعيان فقط، بلا كود خاص بها:
  project-docs/{key}-plan.md      الخطة: المجلد، وأسماء ملفات المحاور الثابتة، وجدول المحاور والفقرات، ونص المقدمة
  project-docs/{key}-glossary.txt معاني كل الكلمات (سطر لكل آية: رقم|كلمة=معنى.|…)

البناء: python3 scripts/surah_builder.py {key} [--force]   (أو all)
عرض نص سورة مبسّطًا لكتابة مفاتيح القاموس: python3 scripts/surah_builder.py --dump {رقم السورة} [من] [إلى]

لا يكتب فوق صفحة محور موجودة إلا بـ --force: إعادة توليد نص الآيات بعد استعمال الهايلايت
تمسّ البيانات المحفوظة. وinfo.json والتنقل بين المحاور يُعاد توليدهما دائمًا (خارج منطقة الهايلايت).
The Quran is read verbatim; normalization is solely for locating glossary terms.
"""
from pathlib import Path
import re, json, html, sys, unicodedata

ROOT = Path(__file__).resolve().parents[1]
# السور المبنية بهذا البانِي، بالترتيب (المفتاح = اسم ملفي الخطة والقاموس)
KEYS = [
    'fatiha', 'imran', 'nisa', 'maida',
    'anam', 'araf', 'anfal', 'tawbah',
    'yunus', 'hud', 'rad', 'hijr', 'nahl',
    'muminun', 'nur', 'furqan', 'shuara', 'naml', 'qasas', 'ankabut', 'rum', 'luqman', 'sajda',
    'ahzab', 'saba', 'fatir', 'yasin', 'saffat', 'sad', 'zumar', 'ghafir', 'fussilat', 'shura',
    'zukhruf', 'dukhan', 'jathiya', 'ahqaf', 'muhammad', 'fath', 'qaf', 'dhariyat', 'tur', 'najm',
    'qamar', 'rahman', 'waqia', 'hadid', 'mujadala', 'hashr', 'mumtahana', 'saff', 'jumua',
    'munafiqun', 'taghabun', 'talaq', 'tahrim', 'inshiqaq', 'buruj', 'tariq', 'ala', 'ghashiya',
    'fajr', 'balad', 'shams', 'layl', 'duha', 'sharh', 'tin', 'qadr', 'bayyina', 'zalzala',
    'adiyat', 'qaria', 'takathur', 'asr', 'humaza', 'fil', 'quraysh', 'maun', 'kawthar', 'kafirun',
    'nasr', 'masad', 'ikhlas', 'falaq', 'nas'
]
COLORS = ['gold', 'coral', 'purple', 'teal', 'blue', 'green']
INTRO_FILE = '00-muqaddimat-alsurah.html'
AR = str.maketrans('0123456789', '٠١٢٣٤٥٦٧٨٩')


def num(n):
    return str(n).translate(AR)


def norm(s):
    s = s.replace('ٰ', 'ا').translate(str.maketrans({'ٱ': 'ا', 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ؤ': 'و', 'ئ': 'ي', 'ى': 'ا', 'ء': '', 'ـ': ''}))
    return ''.join(c for c in s if not unicodedata.category(c).startswith('M') and c not in '۞۩اۥۦ').strip()


def strict(s):
    """مثل norm لكن يُبقي الألف والهمزة: يمنع أن يطابق مفتاحٌ كلمةً أخرى تفترق عنه بهما وحدهما
    (ماء/ما، أكفر/كفر، ولده/والده). الألف الخنجرية والوصل تُعدّ ألفًا كما في --dump."""
    s = s.replace('ٰ', 'ا').replace('ٱ', 'ا')
    s = ''.join(c for c in s if not unicodedata.category(c).startswith('M'))
    return s.translate(str.maketrans({'ى': 'ا', 'ـ': '', 'ۥ': '', 'ۦ': '', 'أ': 'ء', 'إ': 'ء', 'ؤ': 'ء', 'ئ': 'ء', 'آ': 'ء'}))


TOKEN = re.compile(r'[^\sۖۗۘۙۚۛ۞۩]+')
_quran = None


def quran_verses(surah):
    global _quran
    if _quran is None:
        _quran = json.loads(re.search(r'const QURAN_DATA\s*=\s*(\[.*\]);', (ROOT/'assets/quran-data.js').read_text(), re.S)[1])
    return next(s['verses'] for s in _quran if s['id'] == surah)


def surah_meta(surah):
    return next(s for s in json.loads((ROOT/'data/surahs-list.json').read_text()) if s['id'] == surah)


def read_plan(key):
    """يقرأ الخطة: المجلد، وأسماء الملفات، والمحاور بفقراتها، والمحاور المبنية، ونصوص المقدمة."""
    text = (ROOT/f'project-docs/{key}-plan.md').read_text()
    folder = re.search(r'\*\*المجلد:\*\*\s*`([^`]+)`', text)[1]
    surah = int(re.search(r'surahs/(\d{3})-', folder)[1])
    files = re.findall(r'`(\d\d-[a-z0-9-]+)`', re.search(r'\*\*ملفات المحاور بأسماء ثابتة:\*\*(.*)', text)[1])
    built = {int(x) for x in re.search(r'\*\*المحاور المبنية:\*\*\s*([\d،, ]+)', text)[1].replace('،', ',').split(',') if x.strip()}
    axes = []
    for line in text.splitlines():
        if not line.startswith('| ') or '–' not in line:
            continue
        title, rng, subtitle, reason = [x.strip() for x in line.strip('|').split('|')]
        a, b = map(int, rng.split('–'))
        if not axes or axes[-1]['title'] != title:
            i = len(axes)
            axes.append(dict(file=f'{files[i]}.html', title=title, range=f'{a}-{b}', color=COLORS[i % len(COLORS)], subsections=[]))
        axes[-1]['subsections'].append(dict(title=subtitle, range=f'{a}-{b}'))
        axes[-1]['range'] = axes[-1]['range'].split('-')[0] + f'-{b}'
    intro = {}
    for title, body in re.findall(r'^### (.+?)\n(.*?)(?=^### |^## |\Z)', text.split('## المقدمة', 1)[1], re.S | re.M):
        intro[title.strip()] = [p.strip() for p in body.strip().split('\n\n') if p.strip()]
    return dict(key=key, folder=folder, surah=surah, files=files, built=built, axes=axes, intro=intro, text=text)


def read_glossary(key):
    glossary = {}
    for line in (ROOT/f'project-docs/{key}-glossary.txt').read_text().splitlines():
        if not line.strip() or line.startswith('#'):
            continue
        n, *items = line.split('|')
        assert int(n) not in glossary, f'{key}: verse {n} twice in glossary'
        glossary[int(n)] = [p.split('=', 1) for p in items]
    return glossary


def annotate(verses, glossary, n):
    original = verses[n-1]
    tokens = list(TOKEN.finditer(original))
    spans = []
    for word, meaning in glossary.get(n, []):
        parts = word.split()
        matches = []
        for i in range(len(tokens)-len(parts)+1):
            chunk = tokens[i:i+len(parts)]
            if [norm(t.group()) for t in chunk] == [norm(p) for p in parts]:
                assert [strict(t.group()) for t in chunk] == [strict(p) for p in parts], \
                    f'{n}: key {word!r} also matches {" ".join(t.group() for t in chunk)!r}; use the --dump spelling or a longer key'
                matches.append((chunk[0].start(), chunk[-1].end(), meaning))
        if not matches:
            raise ValueError(f'{n}: cannot locate {word!r}; tokens: ' + ' '.join(norm(t.group()) for t in tokens))
        spans.extend(matches)
    spans.sort()
    out, end = [], 0
    for a, b, meaning in spans:
        assert a >= end, (n, 'overlapping glossary', original[a:b])
        assert meaning.endswith('.') and '"' not in meaning, (n, meaning)
        out.append(html.escape(original[end:a]))
        out.append(f'<span class="wq" data-m="{html.escape(meaning, quote=True)}">{html.escape(original[a:b])}</span>')
        end = b
    out.append(html.escape(original[end:]))
    return ''.join(out)


def build(key, force=False):
    p = read_plan(key)
    SURAH, FOLDER = p['surah'], ROOT/p['folder']
    meta = surah_meta(SURAH)
    NAME, TYPE, TOTAL = meta['name_ar'], meta['type'], meta['total_verses']
    verses = quran_verses(SURAH)
    assert len(verses) == TOTAL, (key, len(verses))
    axes, built = p['axes'], p['built']
    assert len(axes) == len(p['files']), f'{key}: axes {len(axes)} vs files {len(p["files"])}'
    covered = [n for m in axes for s in m['subsections'] for n in range(int(s['range'].split('-')[0]), int(s['range'].split('-')[1])+1)]
    assert covered == list(range(1, TOTAL+1)), f'{key}: plan gap/overlap'
    assert built and built <= set(range(1, len(axes)+1))
    glossary = read_glossary(key)
    assert set(glossary) <= set(range(1, TOTAL+1))
    total = len(axes)
    built_axes = [(i, m) for i, m in enumerate(axes) if i+1 in built]

    # كل الآيات التي ستُبنى يجب أن تُحلّ مفرداتها قبل كتابة أي صفحة
    annotated = {n: annotate(verses, glossary, n) for i, m in built_axes for s in m['subsections']
                 for n in range(int(s['range'].split('-')[0]), int(s['range'].split('-')[1])+1)}

    pages = FOLDER/'mahawir-pages'
    pages.mkdir(parents=True, exist_ok=True)
    INTRO = 1 in built
    info = dict(id=SURAH, name_ar=NAME, type=TYPE, total_verses=TOTAL)
    if INTRO:
        info['muqaddimah'] = dict(file=INTRO_FILE, title='مقدمة السورة')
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
    source = f'<a href="https://dorar.net/tafseer/{SURAH}" target="_blank" rel="noopener">معاني المفردات: صياغة تحريرية بمساعدة الذكاء الاصطناعي على ضوء التفسير الميسر وتفسيري السعدي وابن كثير — تُراجع</a>'

    def note(group, placeholder):
        e = re.sub(r'data-placeholder="[^"]*"', f'data-placeholder="{placeholder}"', editor)
        return f'<div class="notes-list"></div>\n<button type="button" class="note-add-btn" data-note-group="{group}">➕ إضافة</button>\n' + e

    def nav_html(pos):
        """التنقل بين المحاور المبنية فقط؛ وما لم يُبنَ بعدُ يحيل إلى فهرس السورة."""
        prev = built_axes[pos-1][1]['file'] if pos > 0 else None
        nxt = built_axes[pos+1][1]['file'] if pos+1 < len(built_axes) else None
        out = '<div class="nav-links">'
        if prev:
            out += f'<a href="{prev}">→ المحور السابق</a>'
        elif INTRO and built_axes[pos][0] == 0:
            out += f'<a href="{INTRO_FILE}">→ مقدمة السورة</a>'
        else:
            out += f'<a href="../../../surah.html?id={SURAH}">→ فهرس سورة {NAME}</a>'
        out += f'<a href="{nxt}">المحور التالي ←</a>' if nxt else f'<a href="../../../surah.html?id={SURAH}">فهرس سورة {NAME} ←</a>'
        return out + '</div>'

    written, kept = [], []
    for pos, (i, m) in enumerate(built_axes):
        target = pages/m['file']
        nav = nav_html(pos)
        if target.exists() and not force:
            # الصفحة منشورة: نحدّث التنقل وحده (خارج منطقة الهايلايت) ولا نمس نص الآيات
            text = target.read_text()
            # التنقل السفلي وحده (قبل </main>)، لا رابط السورة في الشريط العلوي
            text, hits = re.subn(r'<div class="nav-links">(?:(?!</div>).)*</div>(?=\n</main>)', lambda _: nav, text, count=1, flags=re.S)
            assert hits == 1, f'{target}: bottom nav not found'
            target.write_text(text)
            kept.append(m['file'])
            continue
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
        target.write_text(page)
        written.append(m['file'])

    # ---------- صفحة المقدمة (نصوصها من قسم «المقدمة» في الخطة) ----------
    def box(title, body):
        return f'<section class="sub-block"><div class="sub-header"><span class="sub-title">{title}</span></div><div class="field"><div class="field-value">{body}</div></div></section>\n'
    if INTRO:
        target = pages/INTRO_FILE
        if target.exists() and not force:
            kept.append(INTRO_FILE)
        else:
            words = sum(len(v.split()) for v in verses)
            intro = '<div class="info-grid">' + ''.join(f'<div class="info-card"><div class="info-label">{k}</div><div class="info-value">{v}</div></div>' for k, v in [('نوع السورة', TYPE), ('ترتيبها في المصحف', num(SURAH)), ('عدد آياتها', num(TOTAL)), ('كلمات النص المعتمد', num(words))]) + '</div>\n'
            texts = p['intro']
            intro += box('التعريف بالسورة', ''.join(f'<p>{html.escape(x)}</p>' for x in texts['التعريف بالسورة']))
            fadl = texts.get('فضل السورة')
            intro += box('فضل السورة', ''.join(f'<p>{html.escape(x)}</p>' for x in fadl) if fadl else '<div class="field-value empty">لم يُدرج هنا حديث في فضل خاص للسورة؛ يُضاف بعد التحقق من صحته ومصدره.</div>')
            intro += box('أبرز موضوعات السورة', ' '.join(html.escape(x) for x in texts['أبرز موضوعات السورة']))
            intro += box('تدبراتي الشخصية', note(f'muqaddimah-{SURAH}-tadabbur', 'اكتب ملاحظتك العامة على السورة...'))
            head = prefix.replace('{title}', f'مقدمة سورة {NAME}').replace('{mahwar}', INTRO_FILE[:-5])
            first = built_axes[0][1]['file']
            page = head + f'<header><span class="mahwar-badge">مقدمة السورة</span><h1>مقدمة سورة {NAME}</h1><p class="range">قبل المحور الأول</p></header>\n<main>\n' + intro + f'\n<div class="nav-links"><a href="{first}">ابدأ المحور الأول ←</a></div>\n</main>\n<footer>سورة {NAME} — مصحف التدبر<br>' + source + '</footer>\n' + ending
            target.write_text(page)
            written.append(INTRO_FILE)

    # السورة الجاهزة = لها حقل folder في data/surahs-list.json
    lst_path = ROOT/'data/surahs-list.json'
    lst = json.loads(lst_path.read_text())
    entry = next(s for s in lst if s['id'] == SURAH)
    if entry.get('folder') != p['folder']:
        raw = lst_path.read_text()
        pat = re.compile(r'(\n {2}"id": %d,.*?"total_verses": %d)\n' % (SURAH, TOTAL), re.S)
        assert pat.search(raw), 'surahs-list layout changed'
        lst_path.write_text(pat.sub(lambda mm: mm[1] + f',\n  "folder": "{p["folder"]}"\n', raw, count=1))
    tips = sum(len(v) for v in glossary.values())
    print(f'{key}: built {written or "—"}; kept (nav only) {kept or "—"}; {len(built_axes)} axes; {tips} glossary terms')


def plain(s):
    """نص مقروء بلا تشكيل لكتابة مفاتيح القاموس (المطابقة نفسها بـ norm التي تتجاهل الألف والهمزة)."""
    s = s.replace('ٰ', 'ا').replace('ٱ', 'ا')
    return ''.join(c for c in s if not unicodedata.category(c).startswith('M') and c not in '۞۩ۥۦـ')


def dump(surah, a=1, b=None):
    verses = quran_verses(surah)
    for n in range(a, (b or len(verses))+1):
        print(f'{n}| ' + ' '.join(plain(t.group()) for t in TOKEN.finditer(verses[n-1])))


if __name__ == '__main__':
    args = [x for x in sys.argv[1:] if not x.startswith('--')]
    if '--dump' in sys.argv:
        dump(*map(int, args))
    else:
        for key in (KEYS if args == ['all'] else args):
            build(key, '--force' in sys.argv)
