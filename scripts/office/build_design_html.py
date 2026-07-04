#!/usr/bin/env python3
"""build_design_html — DesignSpec JSON → 자체완결 HTML(외부 의존 0).

claude-design.md 각색 + hackathon-kit/dashboard.py 패턴 일반화.
디자인 절제 원칙을 고정 CSS 시스템으로 코드에 내장: 타입 스케일·간격 스케일·
단일 강조색·max-width 컨테이너. 모델은 내용과 강조색 하나만 고르므로
못생긴 출력이 구조적으로 불가능하다. 모든 텍스트는 HTML 이스케이프.
"""
import html
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from common import run_builder


def _e(text):
    return html.escape("" if text is None else str(text))


def _fmt(v):
    return f"{v:,.0f}" if float(v).is_integer() else f"{v:,.1f}"


def _hero(b):
    sub = f'<p class="hero-sub">{_e(b.subtitle)}</p>' if b.subtitle else ""
    return f'<header class="hero"><h1>{_e(b.title)}</h1>{sub}</header>'


def _stats(b):
    items = "".join(
        f'<div class="kpi"><div class="n">{_e(it.value)}</div><div class="l">{_e(it.label)}</div></div>'
        for it in b.items)
    return f'<div class="kpis">{items}</div>'


def _bars(b):
    vmax = max((abs(d.value) for d in b.data), default=1) or 1
    rows = "".join(
        f'<div class="bar-row"><span class="bar-name" title="{_e(d.label)}">{_e(d.label)}</span>'
        f'<span class="bar-track"><span class="bar-fill" style="width:{abs(d.value)/vmax*100:.0f}%"></span></span>'
        f'<span class="bar-val">{_fmt(d.value)}</span></div>'
        for d in b.data)
    head = f"<h2>{_e(b.title)}</h2>" if b.title else ""
    return f'<div class="card">{head}{rows}</div>'


def _table(b):
    head = "".join(f"<th>{_e(h)}</th>" for h in b.headers)
    ncols = len(b.headers)
    body = ""
    for row in b.rows:
        row = (list(row) + [""] * ncols)[:ncols]
        body += "<tr>" + "".join(f"<td>{_e(v)}</td>" for v in row) + "</tr>"
    title = f"<h2>{_e(b.title)}</h2>" if b.title else ""
    return f'<div class="card">{title}<table><tr>{head}</tr>{body}</table></div>'


def _text(b):
    heading = f"<h2>{_e(b.heading)}</h2>" if b.heading else ""
    body = f"<p>{_e(b.body)}</p>" if b.body else ""
    return f'<div class="card">{heading}{body}</div>'


RENDER = {"hero": _hero, "stats": _stats, "bars": _bars, "table": _table, "text": _text}


def build(spec, out_path):
    accent = spec.theme.accent
    blocks = "".join(RENDER[b.kind](b) for b in spec.blocks)
    page = f"""<!doctype html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>{_e(spec.title)}</title>
<style>
 :root{{--accent:{accent}}}
 body{{font-family:-apple-system,"Segoe UI","Noto Sans KR",sans-serif;margin:0;background:#f6f7f9;color:#1a2230;line-height:1.6}}
 .wrap{{max-width:880px;margin:0 auto;padding:32px 24px}}
 .hero{{padding:40px 0 24px;border-bottom:3px solid var(--accent);margin-bottom:24px}}
 .hero h1{{font-size:32px;margin:0;letter-spacing:-0.02em}}
 .hero-sub{{color:#6b7480;font-size:16px;margin:8px 0 0}}
 h2{{font-size:16px;margin:0 0 12px;color:var(--accent)}}
 .kpis{{display:flex;gap:12px;flex-wrap:wrap;margin-bottom:16px}}
 .kpi{{background:#fff;border:1px solid #e3e7ec;border-radius:12px;padding:14px 18px;flex:1;min-width:130px}}
 .kpi .n{{font-size:24px;font-weight:800;color:var(--accent)}} .kpi .l{{font-size:12px;color:#6b7480}}
 .card{{background:#fff;border:1px solid #e3e7ec;border-radius:12px;padding:18px 20px;margin-bottom:16px}}
 .bar-row{{display:flex;align-items:center;gap:10px;margin:6px 0;font-size:13px}}
 .bar-name{{width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}}
 .bar-track{{flex:1;background:#eef1f4;border-radius:6px;height:16px;overflow:hidden}}
 .bar-fill{{display:block;height:100%;background:var(--accent)}}
 .bar-val{{width:90px;text-align:right;font-variant-numeric:tabular-nums;font-weight:600}}
 table{{width:100%;border-collapse:collapse;font-size:13px}}
 th,td{{padding:6px 9px;border-bottom:1px solid #eef1f4;text-align:left}}
 th{{color:var(--accent);font-size:12px;text-transform:uppercase;letter-spacing:0.04em}}
 p{{margin:0 0 8px;font-size:14px}}
</style></head><body><div class="wrap">
{blocks}
</div></body></html>"""
    Path(out_path).write_text(page, encoding="utf-8")
    return []


if __name__ == "__main__":
    sys.exit(run_builder("design", build, "html"))
