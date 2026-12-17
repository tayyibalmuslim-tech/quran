"""Validate every surah built by scripts/surah_builder.py (المؤمنون ← العنكبوت): exact Quran text,
built-axis coverage against the approved plan with stable file names, index, HTML, and editor structure.
Same checks as validate_hajj.py. Run from any directory: python3 scripts/validate_surahs.py
Uses only Python's standard library. Does not impose verse/word-count limits.
"""
from pathlib import Path
from html.parser import HTMLParser
import json
import re

ROOT = Path(__file__).resolve().parents[1]
VOID = set('area base br col embed hr img input link meta param source track wbr'.split())

class Node:
    def __init__(self, tag='', attrs=(), parent=None):
        self.tag, self.attrs, self.parent, self.children = tag, dict(attrs), parent, []
    def find(self, cls):
        return [n for n in self.walk() if cls in n.attrs.get('class', '').split()]
    def walk(self):
        for n in self.children:
            if isinstance(n, Node):
                yield n
                yield from n.walk()
    def text(self):
        return ''.join(n.text() if isinstance(n, Node) else n for n in self.children)

class Document(HTMLParser):
    def __init__(self, text):
        super().__init__(convert_charrefs=True)
        self.root = Node()
        self.current = self.root
        self.feed(text)
        assert self.current is self.root, 'Unclosed HTML tag'
    def handle_starttag(self, tag, attrs):
        n = Node(tag, attrs, self.current)
        self.current.children.append(n)
        if tag not in VOID:
            self.current = n
    def handle_endtag(self, tag):
        assert self.current.tag == tag, f'Unbalanced tag: {tag}, expected {self.current.tag}'
        self.current = self.current.parent
    def handle_data(self, data):
        self.current.children.append(data)

AR = str.maketrans('0123456789', '٠١٢٣٤٥٦٧٨٩')
def num(n):
    return str(n).translate(AR)

import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
import surah_builder as sb


def validate(key):
    p = sb.read_plan(key)
    SURAH = p['surah']
    verses = sb.quran_verses(SURAH)
    base = ROOT/p['folder']
    info = json.loads((base/'info.json').read_text())
    assert info['id'] == SURAH and info['total_verses'] == len(verses) == sb.surah_meta(SURAH)['total_verses']
    seen, groups, section_count, tooltip_count = [], [], 0, 0
    pages = ([dict(info['muqaddimah'], subsections=[])] if info.get('muqaddimah') else []) + info['mahawir']
    expected_verses = []
    for m in pages:
        path = base/'mahawir-pages'/m['file']
        text = path.read_text()
        doc = Document(text).root
        nodes = list(doc.walk())
        body = next(n for n in nodes if n.tag == 'body')
        assert body.attrs['data-surah'] == str(SURAH)
        assert body.attrs['data-mahwar'] == path.stem
        ids = [n.attrs['id'] for n in nodes if 'id' in n.attrs]
        assert len(ids) == len(set(ids)), 'Duplicate element ID'
        assert {'verseModalOverlay', 'tabSearch', 'tabRange', 'selectionMenu'} <= set(ids)
        head = next(n for n in nodes if n.tag == 'head')
        assets = [n.attrs.get('src', n.attrs.get('href', '')) for n in head.walk()]
        expected_assets = ['tadabbur.css','quran-data.js','firebase-sync.js','tadabbur-engine.js','tadabbur-toc.js']
        indices = [next(i for i, p in enumerate(assets) if p.endswith(a)) for a in expected_assets]
        assert indices == sorted(indices)
        assert 'position:sticky' in text and '.wq::after' in text
        for n in nodes:
            for attr in ['src', 'href']:
                link = n.attrs.get(attr, '')
                if link and not re.match(r'^(https?:|#)', link):
                    assert (path.parent/link.split('?')[0].split('#')[0]).resolve().exists(), link
        for button in doc.find('note-add-btn'):
            group = button.attrs['data-note-group']
            assert group not in groups, f'Duplicate note identity: {group}'
            groups.append(group)
            siblings = [n for n in button.parent.children if isinstance(n, Node)]
            editor = siblings[siblings.index(button)+1]
            assert 'note-editor' in editor.attrs.get('class', '')
            for cls in ['note-toolbar','note-editable','note-save-btn','note-cancel-btn','verse-add-btn']:
                assert editor.find(cls), f'Missing editor control: {cls}'
        for w in doc.find('wq'):
            assert w.attrs.get('data-m', '').endswith('.')
            assert not w.find('wq') and not re.search('[ۖۗۘۙۚۛ۞۩]', w.text())
            tooltip_count += 1
        blocks = [n for n in doc.find('sub-block') if 'id' in n.attrs]
        assert len(blocks) == len(m['subsections'])
        for block, sub in zip(blocks, m['subsections']):
            a, b = map(int, sub['range'].split('-'))
            assert block.find('sub-title')[0].text() == sub['title']
            assert block.find('sub-range')[0].text() == f'{num(a)}–{num(b)}'
            verseblock = block.find('verses-text')[0]
            assert 'field-value' in verseblock.attrs['class'].split(), 'Missing highlight integration'
            expected = '﴿'+' '.join(f'{verses[n-1]} ({num(n)})' for n in range(a,b+1))+'﴾'
            assert verseblock.text() == expected, f'Quran text mismatch: {sub["range"]}'
            detail = block.find('ayah-note-block')
            assert len(detail) == b-a+1
            for n, ayah in zip(range(a,b+1), detail):
                assert ayah.find('tafsir-ayah')[0].text() == f'{verses[n-1]} ({num(n)})'
                assert not ayah.find('tafsir-text'), f'Unexpected prewritten explanation: {n}'
                assert ayah.attrs['data-note-group'] == f'tafsir-{SURAH}-{n}'
                seen.append(n)
            expected_verses += list(range(a, b+1))
            section_count += 1
        if m['subsections']:
            assert m['range'] == m['subsections'][0]['range'].split('-')[0]+'-'+m['subsections'][-1]['range'].split('-')[1]
        pass
    assert seen == expected_verses and len(seen) == len(set(seen)), 'Verse gap, overlap, or reordering'
    # الملفات والحدود مطابقة للخطة المعتمدة
    plan = p['text']
    rows = [[x.strip() for x in l.strip('|').split('|')] for l in plan.splitlines() if l.startswith('| ') and '–' in l]
    axes_titles = list(dict.fromkeys(r[0] for r in rows))
    for m in info['mahawir']:
        i = int(m['file'][:2]) - 1
        assert m['file'] == p['files'][i] + '.html' and m['title'] == axes_titles[i], m['file']
        assert [s['range'] for s in m['subsections']] == [r[1].replace('–','-') for r in rows if r[0] == m['title']]
    # السورة الجاهزة = لها حقل folder في data/surahs-list.json (حلّ محل READY_SURAHS في index.html)
    assert next(s for s in json.loads((ROOT/'data/surahs-list.json').read_text()) if s['id'] == SURAH).get('folder') == p['folder']

    print(f'PASS {key}: {len(seen)} exact verses in {len(info["mahawir"])} built axes; {section_count} sections; {tooltip_count} tooltips; {len(groups)} complete editors; all links resolve.')


for key in sb.KEYS:
    if (ROOT/f'project-docs/{key}-plan.md').exists():
        validate(key)
