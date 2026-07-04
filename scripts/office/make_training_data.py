#!/usr/bin/env python3
"""make_training_data — LoRA 파인튜닝용 (요청 → 스펙 JSON) 쌍 생성기.

- 4 문서타입 × 3언어(ko/de/en) × 주제/수치 순열 → mlx_lm chat JSONL.
- 모든 스펙은 spec_models로 검증 통과 필수(불량이면 즉시 실패).
- 시스템 프롬프트 = 런타임(office-pipeline.js)과 동일하되 one-shot 예시 제외.
  학습 후에는 예시 없이 동작하는 것이 목표(추론 비용도 절감).
- user 메시지도 런타임과 동일 형식: "<요청>\n(<언어 지시>)".

실행: .venv/bin/python scripts/office/make_training_data.py [--out out/office/train]
"""
import argparse
import json
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from spec_models import MODELS

ROOT = Path(__file__).resolve().parents[2]
SKILL_DIRS = {"docx": "office-docx", "xlsx": "office-xlsx", "pptx": "office-pptx", "design": "design-html"}
LANG_LINES = {
    "ko": "Write ALL document content in Korean (한국어).",
    "de": "Write ALL document content in German (Deutsch).",
    "en": "Write ALL document content in English.",
}

rng = random.Random(20260704)


def system_prompt(doc_type, lang):
    card = (ROOT / ".agents" / "skills" / SKILL_DIRS[doc_type] / "prompt.md").read_text(encoding="utf-8").strip()
    return f"{card}\n{LANG_LINES[lang]}"


# ---------- 언어별 소재 풀 ----------

TOPICS = {
    "ko": ["주간 업무", "월간 프로젝트", "마케팅 캠페인", "고객 만족도 조사", "재고 현황", "신제품 출시",
           "교육 프로그램", "채용 진행", "예산 집행", "데이터 파이프라인 구축", "웹사이트 개편", "보안 점검"],
    "de": ["Wochenarbeit", "Monatsprojekt", "Marketingkampagne", "Kundenzufriedenheit", "Lagerbestand",
           "Produkteinführung", "Schulungsprogramm", "Einstellungsverfahren", "Budgetverwendung",
           "Datenpipeline", "Website-Relaunch", "Sicherheitsprüfung"],
    "en": ["weekly operations", "monthly project", "marketing campaign", "customer satisfaction survey",
           "inventory status", "product launch", "training program", "hiring process", "budget execution",
           "data pipeline build", "website redesign", "security review"],
}

MONTHS = {
    "ko": ["1월", "2월", "3월", "4월", "5월", "6월"],
    "de": ["Januar", "Februar", "März", "April", "Mai", "Juni"],
    "en": ["January", "February", "March", "April", "May", "June"],
}

WORDS = {
    "ko": {"summary": "요약", "achievements": "주요 성과", "next": "다음 계획", "issues": "이슈",
           "schedule": "일정", "task": "작업", "owner": "담당", "status": "상태", "done": "완료",
           "inprogress": "진행 중", "month": "월", "revenue": "매출", "vat": "부가세", "total": "합계",
           "count": "건수", "average": "평균", "sheet": "데이터", "goal": "목표", "result": "결과",
           "problem": "문제 정의", "solution": "해결 방안", "before": "기존", "after": "개선",
           "roadmap": "로드맵", "phase": "단계", "period": "기간", "team": "팀", "item": "항목",
           "report": "보고서", "overview": "현황", "detail": "상세 내용", "note": "비고"},
    "de": {"summary": "Zusammenfassung", "achievements": "Wichtigste Ergebnisse", "next": "Nächste Schritte",
           "issues": "Probleme", "schedule": "Zeitplan", "task": "Aufgabe", "owner": "Verantwortlich",
           "status": "Status", "done": "Fertig", "inprogress": "In Arbeit", "month": "Monat",
           "revenue": "Umsatz", "vat": "MwSt", "total": "Summe", "count": "Anzahl", "average": "Durchschnitt",
           "sheet": "Daten", "goal": "Ziel", "result": "Ergebnis", "problem": "Problemstellung",
           "solution": "Lösungsansatz", "before": "Vorher", "after": "Nachher", "roadmap": "Fahrplan",
           "phase": "Phase", "period": "Zeitraum", "team": "Team", "item": "Position",
           "report": "Bericht", "overview": "Übersicht", "detail": "Details", "note": "Anmerkung"},
    "en": {"summary": "Summary", "achievements": "Key Achievements", "next": "Next Steps", "issues": "Issues",
           "schedule": "Schedule", "task": "Task", "owner": "Owner", "status": "Status", "done": "Done",
           "inprogress": "In progress", "month": "Month", "revenue": "Revenue", "vat": "VAT",
           "total": "Total", "count": "Count", "average": "Average", "sheet": "Data", "goal": "Goal",
           "result": "Result", "problem": "Problem", "solution": "Solution", "before": "Before",
           "after": "After", "roadmap": "Roadmap", "phase": "Phase", "period": "Period", "team": "Team",
           "item": "Item", "report": "Report", "overview": "Overview", "detail": "Details", "note": "Note"},
}

SENTENCES = {
    "ko": ["{topic} 관련 핵심 지표가 전월 대비 개선되었다.", "{topic} 진행 상황을 팀 전체와 공유했다.",
           "{topic}에서 발견된 문제를 정리하고 대응 방안을 마련했다.", "{topic} 관련 다음 단계 일정을 확정했다."],
    "de": ["Die Kennzahlen für {topic} haben sich gegenüber dem Vormonat verbessert.",
           "Der Fortschritt bei {topic} wurde mit dem Team geteilt.",
           "Die bei {topic} gefundenen Probleme wurden dokumentiert und Maßnahmen definiert.",
           "Der Zeitplan für die nächsten Schritte bei {topic} wurde festgelegt."],
    "en": ["Key metrics for {topic} improved compared to last month.",
           "Progress on {topic} was shared with the whole team.",
           "Issues found in {topic} were documented with mitigation plans.",
           "The schedule for next steps on {topic} was confirmed."],
}

BULLETS = {
    "ko": ["{topic} 1차 목표 달성", "{topic} 자동화 도입", "{topic} 리뷰 회의 진행", "{topic} 문서화 완료",
           "{topic} 협업 채널 정리", "{topic} 지표 대시보드 공유"],
    "de": ["Erstes Ziel bei {topic} erreicht", "Automatisierung für {topic} eingeführt",
           "Review-Meeting zu {topic} durchgeführt", "Dokumentation für {topic} abgeschlossen",
           "Zusammenarbeit bei {topic} neu organisiert", "Kennzahlen-Dashboard für {topic} geteilt"],
    "en": ["First milestone for {topic} reached", "Automation introduced for {topic}",
           "Review meeting held for {topic}", "Documentation completed for {topic}",
           "Collaboration channels organized for {topic}", "Metrics dashboard shared for {topic}"],
}

REQUESTS = {
    "docx": {
        "ko": ["{topic} 보고서 만들어줘", "{topic} 내용을 워드 문서로 정리해줘", "{topic} 관련 문서 작성해줘"],
        "de": ["Erstelle einen Bericht über {topic}", "Fasse {topic} in einem Word-Dokument zusammen",
               "Bitte erstelle ein Dokument zu {topic}"],
        "en": ["Create a report about {topic}", "Write up {topic} as a Word document",
               "Please draft a document covering {topic}"],
    },
    "xlsx": {
        "ko": ["{topic} 수치를 엑셀로 정리해줘", "{topic} 데이터 스프레드시트 만들어줘", "{topic} 표 계산 시트 작성해줘"],
        "de": ["Erstelle eine Excel-Übersicht für {topic}", "Lege eine Tabelle mit den Zahlen zu {topic} an",
               "Bitte erstelle ein Tabellenblatt für {topic}"],
        "en": ["Put the {topic} numbers into a spreadsheet", "Create an Excel overview for {topic}",
               "Build a worksheet for {topic}"],
    },
    "pptx": {
        "ko": ["{topic} 발표자료 만들어줘", "{topic} 슬라이드 덱 작성해줘", "{topic} 피치덱 준비해줘"],
        "de": ["Erstelle eine Präsentation über {topic}", "Bereite Folien zu {topic} vor",
               "Mach ein Pitchdeck für {topic}"],
        "en": ["Create a presentation about {topic}", "Prepare slides on {topic}",
               "Make a pitch deck for {topic}"],
    },
    "design": {
        "ko": ["{topic} 현황 리포트 페이지 디자인해줘", "{topic} 인포그래픽 한 장 만들어줘", "{topic} 랜딩 페이지 만들어줘"],
        "de": ["Gestalte eine Übersichtsseite für {topic}", "Erstelle eine Infografik zu {topic}",
               "Baue eine Landingpage für {topic}"],
        "en": ["Design a status report page for {topic}", "Create a one-page infographic about {topic}",
               "Build a landing page for {topic}"],
    },
}

ACCENTS = ["#0f766e", "#1d4ed8", "#b45309", "#9d174d", "#4d7c0f", "#6d28d9"]


def title_for(topic, lang, w):
    return {"ko": f"{topic} {w['report']}", "de": f"{w['report']}: {topic}", "en": f"{topic.title()} {w['report']}"}[lang]


# ---------- 타입별 스펙 생성기 (요청과 스펙이 같은 파라미터에서 나와 항상 일관) ----------

def gen_docx(topic, lang):
    w = WORDS[lang]
    sents = [s.format(topic=topic) for s in rng.sample(SENTENCES[lang], 2)]
    bullets = [b.format(topic=topic) for b in rng.sample(BULLETS[lang], 3)]
    sections = [
        {"heading": w["summary"], "level": 1, "paragraphs": [sents[0]]},
        {"heading": w["achievements"], "level": 1, "bullets": bullets},
        {"heading": w["schedule"], "level": 1,
         "table": {"headers": [w["task"], w["owner"], w["status"]],
                   "rows": [[f"{topic} A", w["team"], w["done"]], [f"{topic} B", w["team"], w["inprogress"]]]}},
    ]
    if rng.random() < 0.5:
        sections.append({"heading": w["next"], "level": 1, "paragraphs": [sents[1]]})
    return {"type": "docx", "title": title_for(topic, lang, w), "lang": lang, "sections": sections}


def gen_xlsx(topic, lang):
    w = WORDS[lang]
    months = MONTHS[lang][: rng.choice([3, 4])]
    base = rng.choice([850, 1200, 2400, 5600]) * 1000
    rows = [[m, base + i * rng.choice([50, 120, 260]) * 1000, None] for i, m in enumerate(months)]
    rate, rate_label = rng.choice([(0.1, w["vat"]), (0.19, w["vat"])])
    n = len(months)
    return {
        "type": "xlsx", "title": f"{topic} {w['overview']}",
        "sheets": [{
            "name": w["sheet"],
            "columns": [{"name": w["month"]}, {"name": w["revenue"], "format": "#,##0"},
                        {"name": rate_label, "format": "#,##0"}],
            "rows": rows,
            "formulas": [
                {"cell": "C2", "formula": f"=B2*{rate}", "fill_down": True},
                {"cell": f"B{n + 3}", "formula": f"=SUM(B2:B{n + 1})", "label": w["total"]},
            ],
        }],
    }


def gen_pptx(topic, lang):
    w = WORDS[lang]
    bullets = [b.format(topic=topic) for b in rng.sample(BULLETS[lang], 3)]
    slides = [
        {"layout": "title", "title": title_for(topic, lang, w), "subtitle": w["overview"]},
        {"layout": "bullets", "title": w["achievements"], "bullets": bullets},
        {"layout": "two-col", "title": f"{w['before']} / {w['after']}",
         "left": [f"{w['before']}: {topic} 1", f"{w['before']}: {topic} 2"],
         "right": [f"{w['after']}: {topic} 1", f"{w['after']}: {topic} 2"]},
    ]
    if rng.random() < 0.6:
        slides.append({"layout": "table", "title": w["roadmap"],
                       "table": {"headers": [w["phase"], w["period"]],
                                 "rows": [[f"{w['phase']} 1", "2026 Q3"], [f"{w['phase']} 2", "2026 Q4"]]}})
    return {"type": "pptx", "title": title_for(topic, lang, w), "slides": slides}


def gen_design(topic, lang):
    w = WORDS[lang]
    sents = [s.format(topic=topic) for s in rng.sample(SENTENCES[lang], 1)]
    labels = rng.sample(list(TOPICS[lang]), 3)
    return {
        "type": "design", "title": f"{topic} {w['overview']}",
        "theme": {"accent": rng.choice(ACCENTS)},
        "blocks": [
            {"kind": "hero", "title": f"{topic} {w['overview']}", "subtitle": w["summary"]},
            {"kind": "stats", "items": [
                {"label": w["count"], "value": str(rng.randint(24, 480))},
                {"label": w["goal"], "value": f"{rng.randint(70, 98)}%"},
                {"label": w["result"], "value": f"+{rng.randint(4, 32)}%"}]},
            {"kind": "bars", "title": w["detail"],
             "data": [{"label": lb, "value": rng.randint(8, 95)} for lb in labels]},
            {"kind": "text", "heading": w["next"], "body": sents[0]},
        ],
    }


GENERATORS = {"docx": gen_docx, "xlsx": gen_xlsx, "pptx": gen_pptx, "design": gen_design}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(ROOT / "out" / "office" / "train"))
    ap.add_argument("--per-combo", type=int, default=10, help="타입×언어 조합당 쌍 수 (12조합 × N)")
    ap.add_argument("--valid-ratio", type=float, default=0.1)
    args = ap.parse_args()

    samples = []
    for doc_type, gen in GENERATORS.items():
        for lang in ("ko", "de", "en"):
            sys_prompt = system_prompt(doc_type, lang)
            topics = TOPICS[lang]
            for i in range(args.per_combo):
                topic = topics[(i * 5 + hash((doc_type, lang)) % 7) % len(topics)]
                spec = gen(topic, lang)
                MODELS[doc_type].model_validate(spec)  # 불량이면 즉시 실패
                request = rng.choice(REQUESTS[doc_type][lang]).format(topic=topic)
                samples.append({
                    "messages": [
                        {"role": "system", "content": sys_prompt},
                        {"role": "user", "content": f"{request}\n({LANG_LINES[lang]})"},
                        {"role": "assistant", "content": json.dumps(spec, ensure_ascii=False)},
                    ]
                })

    rng.shuffle(samples)
    n_valid = max(4, int(len(samples) * args.valid_ratio))
    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    for name, chunk in (("valid", samples[:n_valid]), ("train", samples[n_valid:])):
        with open(out_dir / f"{name}.jsonl", "w", encoding="utf-8") as fh:
            for s in chunk:
                fh.write(json.dumps(s, ensure_ascii=False) + "\n")
    print(f"✓ train={len(samples) - n_valid}, valid={n_valid} → {out_dir}")


if __name__ == "__main__":
    main()
