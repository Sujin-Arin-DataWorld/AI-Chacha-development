---
name: chacha-research
version: 1.0.0
description: 질문 분해→로컬 코퍼스+화이트리스트 fetch 수집→교차 검증→출처 표기 한국어 리포트 합성 (Nemotron 원격 필요).
license: Internal. Procedure adapted from Claude Code deep-research skill; behavior rules distilled from Perplexity + Claude citation captures.
---

# chacha-research

리서치 모드: 단발 Q&A가 아니라 **분해→수집→검증→인용 합성** 워크플로를 강제한다.

## 언제 사용

- 출처가 필요한 조사 질문: "~현황 정리해줘", "~비교해줘", 업무 리포트의 근거 조사.
- 사용하지 말 것: 단순 개념 질문(→ /api/ai/help), 파일 생성(→ office 스킬).

## 실행

```bash
npm run chacha:research -- "독일 지자체 오픈데이터 라이선스 현황 정리해줘"
npm run chacha:research -- --dry "질문"       # 로컬 수집만 (네트워크·키 불필요)
# 서버: POST /api/ai/research {"question":"...","urls":["https://www.destatis.de/..."]}
```

## 규칙 (research_persona_fable.json 증류본과 함께 주입됨)

1. 모든 핵심 주장에 소스 ID([L1] 로컬 / [W1] 웹)를 붙인다.
2. 소스 근거가 없는 내용은 "미확인(모델 지식)" 절로 분리 — 아는 척 금지.
3. fetch는 화이트리스트 도메인만(destatis·hessen·wiesbaden·govdata·공식 문서). 밖이면 거부 로그.
4. 원격 키가 없으면 정직하게 실패한다 — 로컬 3B로 리서치를 흉내내지 않는다.
