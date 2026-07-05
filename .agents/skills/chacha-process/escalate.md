# 모델·노력 배분 — 난이도 판정 먼저, 최소 비용 지능으로

> 실사례: 2026-07-05 사용자 지시 — "엄청 쉬운 걸 Fable 5 ultracode로 할 순 없잖아."
> 단가 실측(Claude Code 공식 문서 2026-07, MTok 입력/출력): Haiku 4.5 $1/$5 ·
> Sonnet 5 $3/$15 · Opus 4.8 $5/$25 · Fable 5 $10/$50 — 최저·최고 티어가 10배 차이다.
> 난이도 판정 없이 최고 티어로 일하는 것은 그 자체로 낭비다.

## 난이도 4레벨 — 판정이 먼저다

작업을 받으면 코드보다 먼저 레벨을 판정한다 (10초면 된다):

1. **L0 잡무** — 단건 조회·한 줄 수정: 오타·링크 수정, STATUS.md MANUAL 한 줄 갱신,
   npm 스크립트 이름 확인.
2. **L1 국소 수정** — 파일 하나·원인 하나: 백오프 분류 정규식 한 줄 수정(실사례:
   remote-pace.js, traces 세션 M), 가드 테스트 1건 추가(test_no_bom.py, 세션 L).
3. **L2 설계 변경** — 여러 파일·계약 준수: 라우터 valueScore/학습 로직 변경,
   HEADING_SOURCES 캐시 계약을 지키는 증류 소스 추가, 신규 프로세스 문서 작성.
4. **L3 대규모** — 다영역·높은 신뢰도 요구: 전 저장소 상태 감사(실사례: 2026-07-05
   주장 74건을 별도 검증자가 재현 — orchestrate.md), 마이그레이션급 다영역 개편.

## 레벨 → 모델·노력 매핑

| 레벨 | 사용자 레버 (/model · /effort) | 세션 자동 (위임·effort) |
|---|---|---|
| L0 | haiku · low~medium | 위임 금지 — 메인이 solo로 즉시 처리 |
| L1 | sonnet · medium~high | solo 기본, 기계적 검색만 haiku 위임 |
| L2 | opus 또는 fable · high — opusplan은 플랜=Opus→실행=Sonnet 자동 전환 | 구현 sonnet/inherit · 적대적 검증 opus 이상 |
| L3 | fable · high~max | orchestrate.md 절차 — ultracode는 여기서만 후보 |

별칭·수치 출처는 Claude Code 공식 문서(2026-07): 모델 별칭
default/best/fable/sonnet/opus/haiku/sonnet[1m]/opus[1m]/opusplan,
effort 레벨 low/medium/high/xhigh/max (Fable 5 기본 high).

## 세션 자동 규칙 — 메인 모델은 세션이 못 바꾼다

1. **사실 먼저**: CLAUDE.md와 세션 규칙은 메인 세션 모델을 바꿀 수 없다. 메인 모델은
   사용자 레버뿐이다(/model, settings "model", --model, ANTHROPIC_MODEL). 그래서
   세션이 자동으로 쓸 수 있는 무기는 아래 세 가지다.
2. **위임 기본값**: 기계적 검색·수집 → haiku, 표준 구현·조사 → sonnet 또는 inherit,
   어려운 리뷰·적대적 검증 → opus 이상. 수단은 Agent 호출별 model 파라미터
   (서브에이전트 frontmatter의 model 지정보다 호출별 지정이 우선한다).
3. **effort 하향**: 기계적 단계는 effort를 내려서 위임한다 — 워크플로 agent()는
   단계별 {model, effort} 오버라이드를 받는다.
4. **ultracode 허용 조건 — 셋 모두 충족**: ① L3 판정 ② 독립 병렬 질문이 실제로 여러 개
   ③ 사용자 opt-in(/effort ultracode 또는 프롬프트 키워드). ultracode 중에도 사소한
   하위 작업은 solo로 처리한다 — 병렬화는 규모의 도구지 기본값이 아니다.

## 승급·강등 판단

1. **업시프트는 한 레벨씩, 증거로만**: 같은 가설 2회 실패 / 연루 영역이 2개 이상으로
   판명 / 정확성 스테이크 상승(머지 직전, 데이터 파괴 가능성).
2. **업시프트 금지 사유**: "느려서", "불안해서" — 증거 없는 승급은 그 자체가 낭비다.
3. **다운시프트**: 탐색·설계가 끝나고 남은 것이 기계적 반복이면 위임·effort 하향.
   opusplan이 이 패턴의 제품화다 — 플랜은 비싸게, 실행은 싸게.

## 판단 기준

- 판정에 쓰는 10초가 판정 없이 태우는 토큰보다 싸다 (단가 10배 차이).
- 역방향도 성립한다: 싼 모델 3회 실패가 비싼 모델 1회 성공보다 비싸다 — L2 이상을
  억지로 haiku에 주지 않는다.
- 애매하면: 실패가 싸면 한 레벨 아래에서 시작해 증거로 승급하고, 실패가 비싸면
  판정된 레벨 그대로 시작한다.
- 요금·별칭·수치는 공식 문서 실측만 인용한다 (절대 규칙 — 지어낸 수치 금지).

## 로컬 Chacha를 위한 번역

1. L0–L3는 라우터 valueScore 철학과 동형이다: L0–L1 ↔ Ollama 로컬(cost=1),
   L2–L3 ↔ NIM 원격(cost=8) — 비싼 쪽은 intent가 충분히 강할 때만 이긴다
   (docs/chacha-ai-router.md 기본 정책).
2. ultracode의 번역은 critic 루프(조사→검증 역할 교대 다회 호출)다 — 같은 제한이
   적용된다: 사소한 질문에 루프를 돌리지 않는다.
3. 비용 절약 원칙(docs/chacha-skill-workflow.md)과 같은 결론: 비싼 호출의 좋은 답은
   local_hints로 승격해서 다음 호출 자체를 없앤다.
