#!/usr/bin/env python3
"""validate_problem — 문제 1개 JSON의 최소 자가검증 (의존성 없음).

schema/problemset.schema.json 전체를 재구현하지 않는다. LoRA 학습/평가 게이트에
필요한 핵심만 결정적으로 검사한다 (generate-problemset.md 저장 절차 3번과 동일 논리):
  - 필수 필드: id, level, prompt, grader
  - level ∈ {기초, 심화, 현업}
  - grader.type ∈ {result_set, io_cases}; result_set이면 solution_sql 필요,
    io_cases면 cases[]에 call/expected 필요
  - 힌트 유출: hints 안에 solution_sql 원문이 들어 있으면 위반
  - 스타터 유출: starter(학습자가 채울 칸)에 정답이 미리 적혀 있으면 위반
    (b4e8f40 재발 방지 게이트 — 규칙 원문: prompts/generate-problemset.md "스타터 유출 금지" 절.
     JS 원천 구현: scripts/lib/starter-gate.js — 두 구현은 problems-audit --self-test
     공유 픽스처로 패리티를 유지한다. 임계값·토큰을 바꾸면 양쪽을 함께 바꿀 것.)

사용:
  python3 scripts/problemset/validate_problem.py <json파일|-(stdin)>
  (모듈로) from validate_problem import validate_problem → (ok, errors)
"""
import difflib
import json
import re
import sys

LEVELS = {"기초", "심화", "현업"}
GRADERS = {"result_set", "io_cases"}

# --- 스타터 유출 게이트 (scripts/lib/starter-gate.js 미러) ---
PLACEHOLDERS = ("/* ??? */", "???", "TODO", "____", "...")
STUB_TOKENS = ("...", "pass", "TODO")
TRIVIAL_EXPECTED = {"0", "1", "[]", "{}", "()", "none", "null", "true", "false", "''", '""', "na", "c()"}
SIMILARITY_THRESHOLD = 0.88
MIN_SOLUTION_NORM_LEN = 20


def _norm_sql(text):
    t = str(text or "")
    t = t.replace("\\n", " ")  # 리터럴 백슬래시-n (과거 데이터 입력 버그)
    t = re.sub(r"/\*.*?\*/", " ", t, flags=re.S)
    t = re.sub(r"--[^\n]*", " ", t)
    t = t.lower()
    t = re.sub(r"\s+", " ", t).strip()
    t = re.sub(r";+\s*$", "", t).strip()
    return t


def check_starter_leak(starter, solution_sql):
    """sql/postgres: 유출이면 사유 문자열, 아니면 None."""
    raw = str(starter or "")
    if not raw.strip():
        return None
    sol = _norm_sql(solution_sql)
    if not sol:
        return None
    st = _norm_sql(raw)
    if len(sol) > MIN_SOLUTION_NORM_LEN and sol in st:
        return "starter가 solution 전체를 포함 (주석·공백 정규화 후)"
    if not any(t in raw for t in PLACEHOLDERS):
        ratio = difflib.SequenceMatcher(None, st, sol).ratio()
        if ratio >= SIMILARITY_THRESHOLD:
            return f"placeholder 없이 solution과 유사도 {ratio:.2f} >= {SIMILARITY_THRESHOLD}"
    return None


def _non_comment_code(text):
    return "\n".join(re.sub(r"#.*$", "", line) for line in str(text or "").splitlines())


def check_stub_starter(starter, grader):
    """python/r: starter는 시그니처+목표 주석+stub만. 유출이면 사유, 아니면 None."""
    raw = str(starter or "")
    if not raw.strip():
        return None
    code = _non_comment_code(raw)
    if not any(t in raw for t in STUB_TOKENS):
        lines = [l.strip() for l in code.splitlines() if l.strip() and l.strip() not in ("{", "}")]
        if len(lines) > 3:
            return "stub 토큰(..., pass, TODO) 없이 본문 코드가 김"
    for c in (grader or {}).get("cases") or []:
        exp = str(c.get("expected") if isinstance(c, dict) else "").strip()
        if len(exp) >= 3 and exp.lower() not in TRIVIAL_EXPECTED and exp in code:
            return f"grader expected 값이 starter 코드에 그대로 있음: {exp[:40]}"
    return None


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
    if gtype == "result_set":
        leak = check_starter_leak(p.get("starter"), p.get("solution_sql"))
        if leak:
            errors.append(f"starter 정답 유출: {leak}")
    elif gtype == "io_cases":
        leak = check_stub_starter(p.get("starter"), grader)
        if leak:
            errors.append(f"starter 정답 유출: {leak}")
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
