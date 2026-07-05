# Chacha Office Builders — deterministisch, läuft in Pyodide (Browser).
# Qualitätsregeln stecken im CODE, nicht im Modell-Prompt:
#   docx: nur eingebaute Styles (Heading 1-3, List Bullet, Table Grid)
#   xlsx: Formeln als Strings (rechnen beim Öffnen), Header bold + Freeze, ragged rows -> auffüllen + Warnung
#   pptx: Stock-Layouts, 6x6-Prinzip erzwungen (kürzen + Warnung)
# Aufruf: JS setzt SPEC_JSON + DOC_TYPE, führt diese Datei aus; letzte Zeile liefert JSON zurück.
import json, base64, io, re


def _slug(s):
    s = re.sub(r'[^0-9A-Za-z가-힣äöüÄÖÜß ]+', '', str(s or 'dokument')).strip().lower().replace(' ', '-')
    return (s[:40] or 'dokument')


def _txt(x):
    return '' if x is None else str(x)


def build_docx(spec, warnings):
    from docx import Document
    doc = Document()
    doc.add_heading(_txt(spec.get('title') or 'Dokument'), 0)
    for sec in spec.get('sections', []):
        h = sec.get('heading')
        if h:
            try:
                lvl = min(max(int(sec.get('level', 1)), 1), 3)
            except Exception:
                lvl = 1
            doc.add_heading(_txt(h), lvl)
        for p in (sec.get('paragraphs') or []):
            doc.add_paragraph(_txt(p))
        for b in (sec.get('bullets') or []):
            doc.add_paragraph(_txt(b), style='List Bullet')
        t = sec.get('table')
        if t and t.get('headers'):
            headers = [_txt(x) for x in t['headers']]
            tab = doc.add_table(rows=1, cols=len(headers))
            tab.style = 'Table Grid'
            for j, hc in enumerate(headers):
                cell = tab.rows[0].cells[j]
                cell.text = hc
                for run in cell.paragraphs[0].runs:
                    run.bold = True
            for r in (t.get('rows') or []):
                vals = [_txt(x) for x in r]
                if len(vals) != len(headers):
                    warnings.append('docx: Tabellenzeile angepasst (' + _txt(h) + ')')
                    vals = (vals + [''] * len(headers))[:len(headers)]
                cells = tab.add_row().cells
                for j, v in enumerate(vals):
                    cells[j].text = v
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def build_xlsx(spec, warnings):
    from openpyxl import Workbook
    from openpyxl.styles import Font
    wb = Workbook()
    wb.remove(wb.active)
    for sh in spec.get('sheets', []):
        ws = wb.create_sheet(_txt(sh.get('name') or 'Blatt')[:28])
        cols = sh.get('columns') or []
        cols = [_txt(c.get('name')) if isinstance(c, dict) else _txt(c) for c in cols]
        if cols:
            ws.append(cols)
            for c in ws[1]:
                c.font = Font(bold=True)
            ws.freeze_panes = 'A2'
        n = len(cols)
        for r in (sh.get('rows') or []):
            vals = list(r) if isinstance(r, (list, tuple)) else [r]
            if n and len(vals) != n:
                warnings.append('xlsx: Zeile aufgefüllt/gekürzt in "' + ws.title + '"')
                vals = (vals + [None] * n)[:n]
            ws.append(vals)
        for f in (sh.get('formulas') or []):
            cell = _txt(f.get('cell')).upper().strip()
            formula = _txt(f.get('formula')).strip()
            if not re.match(r'^[A-Z]{1,3}[0-9]{1,5}$', cell):
                warnings.append('xlsx: ungültige Zelle übersprungen: ' + cell)
                continue
            if not formula.startswith('='):
                warnings.append('xlsx: keine Formel (= fehlt) übersprungen: ' + cell)
                continue
            ws[cell] = formula
            lab = f.get('label')
            if lab:
                m = re.match(r'^([A-Z]{1,3})([0-9]+)$', cell)
                colL, row = m.group(1), m.group(2)
                if len(colL) == 1 and colL > 'A':
                    tgt = chr(ord(colL) - 1) + row
                    if ws[tgt].value in (None, ''):
                        ws[tgt] = _txt(lab)
                        ws[tgt].font = Font(bold=True)
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def build_pptx(spec, warnings):
    from pptx import Presentation
    from pptx.util import Inches
    prs = Presentation()

    def six_by_six(items, ctx):
        out = []
        for it in list(items)[:6]:
            s = _txt(it)
            if len(s) > 80:
                warnings.append('pptx: Bullet gekürzt (' + ctx + ')')
                s = s[:79] + '…'
            out.append(s)
        if len(items) > 6:
            warnings.append('pptx: Bullets auf 6 begrenzt (' + ctx + ')')
        return out

    def fill_tf(tf, items):
        tf.clear()
        for i, it in enumerate(items):
            para = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
            para.text = it

    for sl in spec.get('slides', []):
        lay = sl.get('layout', 'bullets')
        title = _txt(sl.get('title'))
        if lay == 'title':
            s = prs.slides.add_slide(prs.slide_layouts[0])
            if s.shapes.title:
                s.shapes.title.text = title
            try:
                s.placeholders[1].text = _txt(sl.get('subtitle'))
            except Exception:
                pass
        elif lay == 'two-col':
            s = prs.slides.add_slide(prs.slide_layouts[3])
            if s.shapes.title:
                s.shapes.title.text = title
            bodies = [p for p in s.placeholders if p.placeholder_format.idx != 0]
            sides = [sl.get('left') or [], sl.get('right') or []]
            for k in range(min(2, len(bodies))):
                fill_tf(bodies[k].text_frame, six_by_six(sides[k], title))
        elif lay == 'table':
            s = prs.slides.add_slide(prs.slide_layouts[5])
            if s.shapes.title:
                s.shapes.title.text = title
            t = sl.get('table') or {}
            headers = [_txt(x) for x in (t.get('headers') or [])]
            rows = t.get('rows') or []
            if headers:
                gt = s.shapes.add_table(
                    len(rows) + 1, len(headers),
                    Inches(0.7), Inches(1.7), Inches(8.6),
                    Inches(0.6 + 0.4 * max(1, len(rows)))
                ).table
                for j, hh in enumerate(headers):
                    gt.cell(0, j).text = hh
                for i, r in enumerate(rows):
                    vals = ([_txt(x) for x in r] + [''] * len(headers))[:len(headers)]
                    for j, v in enumerate(vals):
                        gt.cell(i + 1, j).text = v
        else:
            s = prs.slides.add_slide(prs.slide_layouts[1])
            if s.shapes.title:
                s.shapes.title.text = title
            try:
                fill_tf(s.placeholders[1].text_frame, six_by_six(sl.get('bullets') or [], title))
            except Exception:
                warnings.append('pptx: Body-Platzhalter fehlt (' + title + ')')
    buf = io.BytesIO()
    prs.save(buf)
    return buf.getvalue()


def build_entry():
    warnings = []
    try:
        spec = json.loads(SPEC_JSON)
        t = DOC_TYPE
        if t == 'docx':
            data, ext = build_docx(spec, warnings), '.docx'
        elif t == 'xlsx':
            data, ext = build_xlsx(spec, warnings), '.xlsx'
        elif t == 'pptx':
            data, ext = build_pptx(spec, warnings), '.pptx'
        else:
            return json.dumps({'ok': False, 'error': 'Unbekannter Typ: ' + str(t)})
        return json.dumps({
            'ok': True,
            'filename': _slug(spec.get('title')) + ext,
            'b64': base64.b64encode(data).decode('ascii'),
            'warnings': warnings
        })
    except Exception:
        import traceback
        return json.dumps({'ok': False, 'error': traceback.format_exc()[-700:]})


build_entry()
