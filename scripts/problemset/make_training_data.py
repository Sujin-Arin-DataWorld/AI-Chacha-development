#!/usr/bin/env python3
"""make_training_data (problemset) — 문제세트 JSON LoRA용 (요청 → 문제 1개 JSON) 쌍 생성기.

- 골드 출력 = problems/*/*.json 의 실제 문제들 (창작 없음, 268개 규모).
- 3b 모델 시퀀스 한계(1024~2048 토큰) 때문에 '세트 전체'가 아니라 **문제 1개 JSON**
  생성을 학습한다. 세트 조립(id/manifest/seed)은 계속 코드·사람 몫 — 정직한 범위.
- 각 쌍: system = 압축 계약(스키마 핵심+힌트 금지 규칙), user = "이 세트에 문제 추가"
  요청(세트 제목/lang/level/schema_note 포함), assistant = 실제 문제 JSON.
- 모든 골드는 validate_problem 통과 필수. 불합격 골드는 스킵하고 개수를 출력한다
  (조용한 누락 금지).

실행: python3 scripts/problemset/make_training_data.py [--out out/problemset/train]
"""
import argparse
import json
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from validate_problem import validate_problem

ROOT = Path(__file__).resolve().parents[2]
rng = random.Random(20260705)

SYSTEM = (
    "너는 문제세트 생성기다. 요청에 맞는 연습 문제 1개를 JSON 객체 하나로만 출력한다. "
    "필수 필드: id, level(기초|심화|현업), prompt, grader. "
    "SQL/Postgres는 solution_sql과 grader.type=result_set, Python/R은 grader.type=io_cases와 cases[](call/expected). "
    "hints는 2~4개, 점진적으로: ①개념 이름 ②다른 재료의 미니 예시 ③함정 경고. "
    "힌트에 이 문제의 정답 조각(조건식·완성 표현식)을 넣지 않는다. "
    "explanation은 왜 이렇게 푸는지만, JSON 밖 텍스트 금지."
)

REQUESTS = [
    "'{title}' 세트({lang})에 {level} 난이도 문제 1개를 추가해줘.\n스키마: {schema}",
    "{lang} 연습 세트 '{title}'용 {level} 문제 하나 만들어줘.\n데이터 구조: {schema}",
    "'{title}' 주제로 {level} 단계 {lang} 문제 1개. JSON만.\n스키마 요약: {schema}",
]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(ROOT / "out" / "problemset" / "train"))
    ap.add_argument("--valid-ratio", type=float, default=0.1)
    ap.add_argument("--max-chars", type=int, default=3500,
                    help="문제 JSON 직렬화 길이 상한(시퀀스 예산 보호). 초과 골드는 스킵+집계")
    args = ap.parse_args()

    samples, skipped_invalid, skipped_big = [], 0, 0
    for set_file in sorted(ROOT.glob("problems/*/*.json")):
        if set_file.name == "manifest.json":
            continue
        data = json.loads(set_file.read_text(encoding="utf-8"))
        title = data.get("title") or set_file.stem
        lang = data.get("lang") or set_file.parent.name
        schema = (data.get("schema_note") or "").strip()[:400] or "(스키마 없음 — 문제가 자체 데이터를 정의)"
        for p in data.get("problems", []):
            ok, _errors = validate_problem(p)
            if not ok:
                skipped_invalid += 1
                continue
            gold = json.dumps(p, ensure_ascii=False)
            if len(gold) > args.max_chars:
                skipped_big += 1
                continue
            req = rng.choice(REQUESTS).format(title=title, lang=lang, level=p["level"], schema=schema)
            samples.append({
                "messages": [
                    {"role": "system", "content": SYSTEM},
                    {"role": "user", "content": req},
                    {"role": "assistant", "content": gold},
                ]
            })

    rng.shuffle(samples)
    n_valid = max(8, int(len(samples) * args.valid_ratio))
    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    for name, chunk in (("valid", samples[:n_valid]), ("train", samples[n_valid:])):
        with open(out_dir / f"{name}.jsonl", "w", encoding="utf-8") as fh:
            for s in chunk:
                fh.write(json.dumps(s, ensure_ascii=False) + "\n")
    print(f"✓ train={len(samples) - n_valid}, valid={n_valid} → {out_dir}")
    print(f"  스킵: 검증 불합격 {skipped_invalid}개, 길이 초과({args.max_chars}자) {skipped_big}개")


if __name__ == "__main__":
    main()
