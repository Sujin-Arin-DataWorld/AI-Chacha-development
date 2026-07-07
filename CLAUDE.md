# Chacha 프로젝트 — 모든 세션 공통 규칙

**절대 규칙**: 거짓·환각·AI의 착각 배제. 사실에 기초해서만 작업하고 말한다.
불확실하면 불확실하다고 명시한다. 수치는 실측 후에 적는다 (추정이면 "추정"이라 표기).

## 세션 시작·종료 절차 (전체 파일을 뒤지지 말 것)

- **시작**: `STATUS.md`를 먼저 읽는다 — 모델 현황·자산 수치·다음 할 일·최근 결정이
  실측으로 요약된 진입점이다. 필요할 때만 거기 적힌 링크를 따라간다.
- **종료**: 상태가 바뀌었으면 `npm run chacha:status`로 재생성하고, MANUAL 블록
  (다음 할 일·최근 결정)을 손으로 갱신한 뒤 **커밋에 포함**한다 — 푸시 안 된 STATUS는
  다른 기기 세션에게 존재하지 않는 것과 같다.

## 세션 규율 (자동 적용)

1. **상태 측정이 먼저**: 코드를 만지기 전에 `git fetch` + 원격/로컬 상태 확인.
   "없다/안 된다" 판정도 fetch 이후에만 (스테일 체크아웃 오판 전례 2회 — traces.md 참조).
2. **성공은 즉시 저장**: 항목당 비용이 큰 루프(원격콜·모델콜)는 성공 직후 디스크 기록 +
   재실행 시 성공분 스킵. 규칙과 참조 구현은 `.agents/skills/chacha-process/code.md` 7번.
3. **세션 종료 전 트레이스 — 무조건** (사용자 지시 2026-07-05): 작업한 세션은 예외 없이
   `.agents/skills/chacha-process/traces.md`에 상황→사고→행동→결과 형식으로 append한다
   (append-only, 기존 블록 수정 금지). "의미 있는 것이 없었다"는 판단으로 생략하지 않는다 —
   그 판단 자체가 한 줄 기록감이다. 각 세션 블록에 **필수 필드 3종**을 반드시 포함한다:
   - **모델**: 작업을 수행한 모델/세션 (예: Claude Fable 5, 컨테이너/윈도우/Colab 구분)
   - **해결·검증·코딩**: 이 세션이 실제로 고치고/검증하고/작성한 것 (실측 숫자 포함)
   - **→Chacha 교육**: 이 세션에서 Chacha가 배워야 할 교훈 한 줄 (증류 때 페르소나로 들어갈 문장)
   이 파일은 모델 학습(증류) 소스다 — 기록하지 않은 세션은 Chacha에게 존재하지 않은 세션이다.
   이 `→Chacha 교육` 필드가 **round3 재증류**(process-* 소스 재증류)의 직접 입력이자
   QLoRA 직접 행(`scripts/lib/trace-sft.js`, origin trace-process)의 원천이다 —
   docs/chacha-self-learning.md "페르소나 재증류 라운드(round2→round3)" 참조.
   세션 노트는 session/<타임스탬프>/에 쌓이고 주간 `chacha:session:harvest`가 누락분
   초안을 만들어 준다 (초안은 사람이 검토·보완 후 append — 자동 append 금지).
   **기계 보증** (.claude/settings.json 훅, 2026-07-05): SessionStart가 session/<타임스탬프>/
   스켈레톤을 무조건 생성하고, SessionEnd가 트레이스 미기록 세션의 ⚠️ 스텁을 자동 append 한다
   (차단 없음). ⚠️ 스텁은 학습에서 제외되며, 스텁의 ⚠️ 필드를 채우는 것은 append-only의
   허용된 예외다 — 완성이지 수정이 아니다.
4. **검증 없이 완료 선언 금지**: 회귀망 = `chacha:router:eval`(24) · `chacha:rag-eval`(11) ·
   `office:smoke`(6) · pytest(17, scripts/) · `chacha:learn:fable:dry` · `chacha:dataset:dry` ·
   `chacha:audit:leakage`(문제 세트 정답 노출 게이트 — 계층1·2 위반 0). 실행 스크립트는
   require 금지 — `node --check`와 `--dry-run`으로만 검증. (수치는 2026-07-06 실측 —
   이전 표기 pytest 8은 실측 9와도 불일치했던 스테일 값.)
5. **실수는 기록으로**: 오판이 판명되면 숨기지 않고 traces.md에 정정 기록.
6. **브랜치는 작업 단위별 새 이름 + 머지되면 삭제** (사용자 지시 2026-07-05·2026-07-06):
   머지된 브랜치 이름을 재사용하지 않는다 — `claude/<무엇을-하는지>` 형식의 짧은 설명형
   이름으로 매번 새로 만든다. (예: claude/fix-data-think-false). 세션 기본 지정 브랜치가
   있어도 이 규칙이 이긴다. **그리고 PR이 머지되면 그 브랜치는 지체 없이 삭제한다(로컬·원격).**
   원격 자동 삭제는 GitHub repo 설정 "Automatically delete head branches"로 보장하고
   (가장 확실한 경로), 로컬은 머지 확인 후 `git branch -d` + `git fetch --prune`로 정리한다.
   주의: CCR 컨테이너의 git 프록시는 `git push origin --delete`(파괴적 ref 삭제)를 403으로
   막는다 — 컨테이너 세션은 원격 브랜치를 직접 못 지우므로 위 GitHub 설정(또는 노트북 세션)에
   의존한다. 머지를 관측하면 브랜치가 지워졌는지 확인하고, 남아 있으면 사용자에게 알린다.
7. **모델·노력 배분** (사용자 지시 2026-07-05): 작업 시작 시 난이도 L0–L3을 판정하고
   `.agents/skills/chacha-process/escalate.md`의 매핑을 따른다 — 기계적 위임은 haiku,
   ultracode는 L3 + 사용자 opt-in일 때만.
8. **실행·학습·배포 산출은 무조건 기록** (사용자 지시 2026-07-07): QLoRA 학습·GGUF 생성·
   Ollama 등록·데이터셋 스냅샷처럼 **측정 가능한 산출물을 만든 세션**(특히 노트북·Colab·Kaggle·
   윈도우 기기 세션)은 결과를 반드시 리포에 남긴다 — `docs/chacha-finetune.md` 실행기록 표
   (날짜·트랙·데이터셋 스냅샷·베이스·산출물·val loss·게이트·판정 — **전부 실측**)에 행 추가 +
   `npm run chacha:status`로 `STATUS.md` 재생성. 규칙3이 컨테이너 세션의 사고를 traces.md에
   적듯, 이 규칙은 기기에서 나온 **측정 산출물**을 실행기록 표에 적는다(둘은 짝이다). 세 상태를
   **구분해** 적는다 — **실행됨 ≠ 기록됨 ≠ 배포됨**: 수치를 아직 못 받았으면 "미회수"라 명시하되
   실행 사실을 "미실행"으로 두지 않고, Ollama 미등록이면 그렇게 적는다. 기록 안 된 학습은 Chacha
   에게 존재하지 않은 학습이다 — 다음 세션이 "미실행"으로 오판해 재작업하거나 stale 모델을 배포
   한다. GGUF 자체는 git에 넣지 않는다(멀티GB·.gitignore) — 표의 **행**이 산출물의 존재 증거다.
   (근거: v3·v4가 실제로 돌았으나 실행기록 표가 비어 STATUS가 "미실행"이라 오판을 유발한
   2026-07-07 실측. STATUS 상태줄이 .gguf 파일 유무만 보던 버그도 이때 실행기록 표를 읽도록 고침.)

## 작업 방식 플레이북

`.agents/skills/chacha-process/` — plan/debug/code/verify/research/mistakes/orchestrate/escalate/finetune/traces.
자가 개선 루프(구독 제로 운영·재학습 사이클·망각 방지 규칙): `docs/chacha-self-learning.md`.
문서 수치가 실측과 다르면 실측이 이기고, 문서를 고친다.
