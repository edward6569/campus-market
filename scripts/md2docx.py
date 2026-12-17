# 把 M1–M5 的 Markdown 文档转换成 Word 文档，输出到 docs/word/
# 依赖：pip install pypandoc_binary python-docx
# 用法：python scripts/md2docx.py            （转换全部）
#       python scripts/md2docx.py M2         （只转换文件名以 M2 开头的）
import os
import re
import subprocess
import sys
import tempfile

import pypandoc
from docx import Document
from docx.enum.section import WD_ORIENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'docs', 'word')
DOCS = ['M1-需求分析文档.md', 'M2-概要设计文档.md', 'M3-AI使用说明.md',
        'M3-代码审查记录.md', 'M4-测试用例表.md', 'M4-测试执行记录.md',
        'M5-答辩讲稿.md']
LANDSCAPE = {'M4-测试用例表.md'}   # 表格列太多，用横向页面

BODY_LATIN, BODY_CJK = 'Calibri', '宋体'
HEAD_LATIN, HEAD_CJK = 'Calibri', '黑体'
CODE_FONT = 'Consolas'


def preprocess(text):
    """Word 里不能显示的内容换成合适的写法"""
    # Mermaid 文本版和上面的 draw.io 图片内容相同，Word 里只保留图片
    text = re.sub(r'\n```mermaid\n.*?\n```\n', '\n', text, flags=re.S)
    text = text.replace('。文本版：', '。')
    text = re.sub(r'^下面是 ER 图的文本版（Mermaid）.*\n', '', text, flags=re.M)
    # 指向仓库内文件的相对链接在 Word 里打不开，只保留文字；网址链接保留
    text = re.sub(r'(?<!!)\[([^\]]+)\]\((?!https?:)[^)]*\)', r'\1', text)
    return text


def set_fonts(rpr_owner, latin, cjk, size=None, bold=None, color=None):
    font = rpr_owner.font
    font.name = latin
    rpr = rpr_owner.element.get_or_add_rPr()
    rfonts = rpr.find(qn('w:rFonts'))
    if rfonts is None:
        rfonts = OxmlElement('w:rFonts')
        rpr.insert(0, rfonts)
    for k in ('w:ascii', 'w:hAnsi', 'w:cs'):
        rfonts.set(qn(k), latin)
    rfonts.set(qn('w:eastAsia'), cjk)
    for k in ('w:asciiTheme', 'w:hAnsiTheme', 'w:eastAsiaTheme', 'w:cstheme'):
        if rfonts.get(qn(k)) is not None:
            del rfonts.attrib[qn(k)]
    if size:
        font.size = Pt(size)
    if bold is not None:
        font.bold = bold
    if color is not None:
        font.color.rgb = color


def make_reference(path):
    """生成带中文字体和表格样式的参考文档"""
    with open(path, 'wb') as f:
        f.write(subprocess.run([pypandoc.get_pandoc_path(), '--print-default-data-file', 'reference.docx'],
                               check=True, capture_output=True).stdout)
    doc = Document(path)
    st = doc.styles
    set_fonts(st['Normal'], BODY_LATIN, BODY_CJK, 10.5)
    for name in ('Body Text', 'First Paragraph', 'Compact', 'Block Text'):
        if name in [s.name for s in st]:
            set_fonts(st[name], BODY_LATIN, BODY_CJK, 10.5)
            st[name].paragraph_format.space_after = Pt(6)
            st[name].paragraph_format.line_spacing = 1.25
    sizes = {'Title': 20, 'Heading 1': 18, 'Heading 2': 14, 'Heading 3': 12, 'Heading 4': 11, 'Heading 5': 10.5}
    for name, size in sizes.items():
        if name in [s.name for s in st]:
            set_fonts(st[name], HEAD_LATIN, HEAD_CJK, size, True, RGBColor(0x1F, 0x1F, 0x1F))
            st[name].paragraph_format.space_before = Pt(12 if size >= 14 else 8)
            st[name].paragraph_format.space_after = Pt(6)
            st[name].paragraph_format.keep_with_next = True
    for name in ('Source Code', 'Verbatim Char'):
        if name in [s.name for s in st]:
            set_fonts(st[name], CODE_FONT, BODY_CJK, 9)
    doc.save(path)


def set_cell_shading(cell, fill):
    tcpr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement('w:shd')
    shd.set(qn('w:val'), 'clear')
    shd.set(qn('w:color'), 'auto')
    shd.set(qn('w:fill'), fill)
    tcpr.append(shd)


def text_units(s):
    """按显示宽度计算：中文等全角字符算 2，其余算 1"""
    return sum(2 if ord(c) > 0x2E7F else 1 for c in s)


def longest_token(s):
    """不能在中间断行的最长一段（连续的英文、数字、路径等）"""
    parts = re.findall(r'[\x21-\x7e]+', s)
    return max([len(p) for p in parts] + [0])


def set_column_widths(table, text_w_dxa, font_size):
    """按内容分配列宽：短列不被挤成一字一行，长文字列分到更多宽度"""
    rows = [[c.text.strip() for c in r.cells] for r in table.rows]
    n = len(rows[0])
    unit = font_size * 10          # 一个半角字符约等于半个字号宽，单位 dxa
    pad = 180                      # 单元格左右内边距
    avail = (text_w_dxa - n * pad) / unit
    mins, prefs = [], []
    for j in range(n):
        col = [r[j] for r in rows if j < len(r)]
        head = text_units(col[0]) + 1
        tok = min(max(longest_token(c) for c in col) + 1, 28)
        lens = sorted(text_units(c) for c in col[1:]) or [0]
        p90 = lens[int(len(lens) * 0.9) - 1 if len(lens) > 1 else 0]
        mn = max(head, tok, 4)
        mins.append(mn)
        prefs.append(max(mn, min(p90, 80)))
    if sum(prefs) <= avail:
        widths = [p * avail / sum(prefs) for p in prefs]
    elif sum(mins) <= avail:
        k = (avail - sum(mins)) / (sum(prefs) - sum(mins))
        widths = [m + (p - m) * k for m, p in zip(mins, prefs)]
    else:
        widths = [m * avail / sum(mins) for m in mins]
    dxa = [int(w * unit + pad) for w in widths]

    tbl = table._tbl
    grid = tbl.tblGrid
    for gc, w in zip(grid.findall(qn('w:gridCol')), dxa):
        gc.set(qn('w:w'), str(w))
    for row in table.rows:
        for j, cell in enumerate(row.cells):
            if j < n:
                tcpr = cell._tc.get_or_add_tcPr()
                tcw = tcpr.find(qn('w:tcW'))
                if tcw is None:
                    tcw = OxmlElement('w:tcW')
                    tcpr.insert(0, tcw)
                tcw.set(qn('w:w'), str(dxa[j]))
                tcw.set(qn('w:type'), 'dxa')
    tblpr = tbl.tblPr
    layout = tblpr.find(qn('w:tblLayout'))
    if layout is None:
        layout = OxmlElement('w:tblLayout')
        tblpr.append(layout)
    layout.set(qn('w:type'), 'fixed')
    tblw = tblpr.find(qn('w:tblW'))
    tblw.set(qn('w:type'), 'dxa')
    tblw.set(qn('w:w'), str(sum(dxa)))


def style_table(table, font_size):
    tblpr = table._tbl.tblPr
    borders = OxmlElement('w:tblBorders')
    for edge in ('top', 'left', 'bottom', 'right', 'insideH', 'insideV'):
        e = OxmlElement('w:' + edge)
        e.set(qn('w:val'), 'single')
        e.set(qn('w:sz'), '4')
        e.set(qn('w:space'), '0')
        e.set(qn('w:color'), 'A6A6A6')
        borders.append(e)
    old = tblpr.find(qn('w:tblBorders'))
    if old is not None:
        tblpr.remove(old)
    tblpr.append(borders)
    # 表格铺满版心宽度
    tblw = tblpr.find(qn('w:tblW'))
    if tblw is None:
        tblw = OxmlElement('w:tblW')
        tblpr.append(tblw)
    tblw.set(qn('w:type'), 'pct')
    tblw.set(qn('w:w'), '5000')
    # 单元格内边距
    mar = OxmlElement('w:tblCellMar')
    for edge, w in (('left', 80), ('right', 80), ('top', 30), ('bottom', 30)):
        e = OxmlElement('w:' + edge)
        e.set(qn('w:w'), str(w))
        e.set(qn('w:type'), 'dxa')
        mar.append(e)
    tblpr.append(mar)
    for ri, row in enumerate(table.rows):
        if ri == 0:
            trpr = row._tr.get_or_add_trPr()
            h = OxmlElement('w:tblHeader')   # 跨页时重复表头
            trpr.append(h)
        for cell in row.cells:
            if ri == 0:
                set_cell_shading(cell, 'EDEDED')
            for p in cell.paragraphs:
                p.paragraph_format.space_after = Pt(0)
                p.paragraph_format.space_before = Pt(0)
                p.paragraph_format.line_spacing = 1.1
                for r in p.runs:
                    r.font.size = Pt(font_size)
                    if ri == 0:
                        r.font.bold = True


def fit_images(doc, max_w, max_h):
    for shape in doc.inline_shapes:
        w, h = shape.width, shape.height
        scale = min(1.0, max_w / w, max_h / h)
        if scale < 1.0:
            shape.width = int(w * scale)
            shape.height = int(h * scale)


def convert(name, ref):
    src = os.path.join(ROOT, name)
    text = preprocess(open(src, encoding='utf8').read())
    out = os.path.join(OUT, name[:-3] + '.docx')
    with tempfile.NamedTemporaryFile('w', suffix='.md', delete=False, encoding='utf8', dir=ROOT) as tmp:
        tmp.write(text)
        tmp_path = tmp.name
    try:
        pypandoc.convert_file(tmp_path, 'docx', format='gfm', outputfile=out,
                              extra_args=['--reference-doc=' + ref, '--resource-path=' + ROOT])
    finally:
        os.remove(tmp_path)

    doc = Document(out)
    sec = doc.sections[0]
    sec.page_width, sec.page_height = Cm(21), Cm(29.7)
    if name in LANDSCAPE:
        sec.orientation = WD_ORIENT.LANDSCAPE
        sec.page_width, sec.page_height = Cm(29.7), Cm(21)
    sec.left_margin = sec.right_margin = Cm(2.2)
    sec.top_margin = sec.bottom_margin = Cm(2.2)
    text_w = sec.page_width - sec.left_margin - sec.right_margin
    text_h = sec.page_height - sec.top_margin - sec.bottom_margin - Cm(2)
    size = 8.5 if name in LANDSCAPE else 9
    for t in doc.tables:
        style_table(t, size)
        set_column_widths(t, int(text_w / 635), size)   # EMU 转 dxa
    fit_images(doc, text_w, text_h)
    doc.core_properties.title = name[:-3]
    doc.core_properties.author = '校园闲置集市项目组'
    doc.save(out)
    print('已生成', os.path.relpath(out, ROOT))


def main():
    os.makedirs(OUT, exist_ok=True)
    ref = os.path.join(tempfile.gettempdir(), 'campus-market-reference.docx')
    make_reference(ref)
    only = sys.argv[1] if len(sys.argv) > 1 else ''
    for name in DOCS:
        if name.startswith(only):
            convert(name, ref)


if __name__ == '__main__':
    main()
