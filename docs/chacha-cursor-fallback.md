# Cursor 폴백 가이드 (주력 아님 — 주력은 VS Code + Continue)

> **왜 폴백인가 (정직한 이유):** Cursor를 강하게 만드는 킬러 기능 — Tab 자동완성, Agent/Composer —
> 는 Cursor 자체 모델 위에서 돌고, 그건 **구독 결제 뒤에** 있다. 커스텀 API 키만으로 쓰는
> 무구독 Cursor는 chat 중심의 반쪽이라, "구독 제로" 목표에서는 VS Code+Continue
> (자동완성 = 로컬 qwen2.5-coder FIM, chat = chacha 모델)가 객관적으로 더 완전하다.
> 이 문서는 **나중에 Cursor를 시험하거나 구독을 결정했을 때** 꺼내 쓰는 절차다.
>
> ⚠ Cursor 요금제·커스텀 API 정책은 자주 바뀐다 (이 문서 기준: 2026-07 지식). 설치 후
> Settings → Models에서 실제 지원 범위를 확인하고 다르면 이 문서를 갱신할 것.

## A. 무구독으로 시험하기 (chat만)

1. cursor.com에서 설치 → 로그인 (Hobby/무료 티어).
2. Settings → Models → **OpenAI API Key** 항목에 NVIDIA NIM 키 입력 +
   **Override OpenAI Base URL** = `https://integrate.api.nvidia.com/v1`,
   모델명 수동 추가: `nvidia/nemotron-3-ultra-550b-a55b`.
3. 이 상태에서 되는 것: chat/Cmd-K 편집(NIM 두뇌). 안 되는 것(구독 필요): Tab 자동완성,
   Agent 멀티파일 작업, codebase 인덱싱 기반 응답 일부.
4. 로컬 Ollama 직결은 Cursor가 공식 지원하지 않는다 — Base URL을 `http://localhost:11434/v1`로
   바꾸는 우회가 커뮤니티에 있으나 버전에 따라 깨진다. 로컬 모델 중심이면 Continue를 쓰는 게 맞다.

## B. 구독을 결정했다면

- 그 시점부터는 Gemini 조언대로 Cursor가 코딩 UX의 상한이다. 다만 Chacha 스택은 그대로 가치가 있다:
  문서생성(office)·리서치·트레이너 코칭·라우터는 Cursor가 대체하지 못하는 부분.
- `.cursor/rules/chacha.mdc`가 이미 저장소에 있어서 Cursor가 열자마자 Chacha 작업방식
  (결론 우선·검증 후 완료 선언·주석 규율)을 따른다.

## C. 어느 쪽이든 공통

- 진짜 키를 저장소에 커밋하지 않는다. Cursor 설정은 로컬 앱 설정에만.
- Chacha 서버(`node server.js`)와 병행 사용 가능 — Cursor는 에디터, Chacha는 문서생성·코칭·리서치.
