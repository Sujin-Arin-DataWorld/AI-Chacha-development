#!/usr/bin/env python3
"""validate_problem — 문제 1개 JSON의 최소 자가검증 (의존성 없음).

schema/problemset.schema.json 전체를 재구현하지 않는다. LoRA 학습/평가 게이트에
필요한 핵심만 결정적으로 검사한다 (generate-problemset.md 저장 절차 3번과 동일 논리):
  - 필수 필드: id, level, prompt, grader
  - level ∈ {기초, 심화, 현업}
  - grader.type ∈ {result_set, io_cases}; result_set이면 solution_sql 필요,
    io_cases면 cases[]에 call/expected 필요
  - 힌트 유출: hints 안에 solution_sql 원문이 들어 있으면 위반

사용:
  python3 scripts/problemset/validate_problem.py <json파일|-(stdin)>
  (모듈로) from validate_problem import validate_problem → (ok, errors)
"""
import json
import sys

LEVELS = {"기초", "심화", "현업"}
GRADERS = {"result_set", "io_cases"}


def validate_problem(p):
    errors = []
    if not isinstance(p, dict):
        return False, ["problem은 JSON 객체여야 함"]
    for field in ("id", "level", "prompt", "grader"):
        if not p.get(field):
            errors.append(f"필수 필드 누락: {field}")
    if p.get("level") and p["level"] not in LEVELS:
        errors.append(f"level 값 오류: {p['level']} (기초/심화/현업만 허용)")
    grader = p.get("grader") or {}
    gtype = grader.get("type")
    if gtype not in GRADERS:
        errors.append(f"grader.type 오류: {gtype} (result_set/io_cases만 허용)")
    if gtype == "result_set" and not p.get("solution_sql"):
        errors.append("result_set 채점인데 solution_sql 없음")
    if gtype == "io_cases":
        cases = grader.get("cases") or []
        if not cases:
            errors.append("io_cases 채점인데 cases 비어 있음")
        for i, c in enumerate(cases):
            if not (isinstance(c, dict) and c.get("call") and c.get("expected") is not None):
                errors.append(f"cases[{i}]에 call/expected 누락")
    sol = str(p.get("solution_sql") or "").strip()
    if sol:
        for i, hint in enumerate(p.get("hints") or []):
            if sol and sol in str(hint):
                errors.append(f"hints[{i}]에 solution_sql 원문 유출")
    return not errors, errors


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else "-"
    # stdin은 파이프 기본 인코딩(윈도우: ANSI 코드페이지)을 타므로 UTF-8로 명시 디코드
    text = sys.stdin.buffer.read().decode("utf-8") if src == "-" else open(src, encoding="utf-8").read()
    try:
        data = json.loads(text)
    except json.JSONDecodeError as e:
        print(f"INVALID json: {e}")
        return 1
    ok, errors = validate_problem(data)
    if ok:
        print("OK")
        return 0
    for e in errors:
        print(f"INVALID: {e}")
    return 1


if __name__ == "__main__":
    sys.exit(main())
