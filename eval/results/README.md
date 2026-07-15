# eval/results — fixture별 평가 세부 점수 (커밋 대상)

`chacha:learn:fable`의 evaluate 스테이지가 실행마다 `<runId>.json`을 여기에 남긴다
(R7, 2026-07-14 — 감사 F7 대응). 이전에는 세부 점수가 `session/`(gitignore)과
`out/`(gitignore)에만 있어 과거 라운드 점수를 재구성할 수 없었다.

- 내용: 모델×fixture별 judge 점수(기준별 scores·avg·verdict·근거 발췌)·judgeModel·selfJudged·carriedForward.
- **answer 원문은 없다** — 용량·정답 유출 방지. 원문은 로컬 `session/fable-learning/eval-partial.jsonl`.
- STATUS.md "최근 평가" 줄이 이 디렉터리의 최신 파일을 읽는다 (`scripts/chacha-status.js`).
- 비교 원칙(세션 AH): 같은 judge끼리만 비교한다 — 파일마다 judgeModel이 박혀 있는 이유.
