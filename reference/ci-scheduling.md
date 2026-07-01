# CI · 스케줄링 — 검증 게이트 자동화 (T15, 비채점 블루프린트)

> 트레이너의 검증 로직(validation-gate)·표준(de-standards)을 **자동으로, 주기적으로** 돌리는 실무 층.
> 원칙: *„veröffentlicht wird nur, was die Prüfung besteht"* — 게이트를 사람이 아니라 CI 가 지킨다.

## 1. GitHub Actions — 발행 게이트 (PR/푸시마다)
`.github/workflows/audit.yml`:
```yaml
name: opendata-audit
on: [push, pull_request]
jobs:
  audit:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with: { python-version: '3.12' }
      - run: pip install pandas pandera frictionless
      - run: python audit.py            # pandera lazy validate → 위반 있으면 exit 1
      - run: dbt test                    # (선택) 웨어하우스 test → 실패 시 exit 1
      - name: Prüfbericht 업로드
        if: always()                     # 실패해도 리포트는 남김
        uses: actions/upload-artifact@v4
        with: { name: pruefbericht, path: pruefbericht.json }
      # audit/dbt 가 통과해야만 다음 job(publish)이 실행됨
  publish:
    needs: audit                         # ← 게이트: audit 성공이 전제
    if: github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    steps:
      - run: echo "발행 스크립트 (audit 통과분만)"
```
- **핵심**: `needs: audit` — 검증 job 이 실패(exit 1)하면 publish 는 안 돈다. 나쁜 데이터가 새는 걸 구조적으로 차단.
- **Prüfbericht 아티팩트**: `if: always()` 로 실패해도 감사보고를 남겨(Nachvollziehbarkeit) 어떤 규칙이 왜 깨졌는지 추적.

## 2. 스케줄링 — 주기적 인제스트·감시 (cron)
```yaml
on:
  schedule:
    - cron: '0 6 * * 1'      # 매주 월 06:00 UTC — 인제스트 + 최신성(Stale) 검사
  workflow_dispatch: {}       # 수동 실행도 허용
```
- 오픈데이터 254개의 최신성(d5 Aktualität) 자동 점검 → 낡은 데이터셋 알림.
- 인제스트(api-ingest: 증분 last_sync)를 주기 실행 → 새/변경분만 수집.

## 3. 로컬 오케스트레이션 — Makefile (WAP 게이트)
```makefile
audit:      ## 검증 실행 (실패 시 exit 1)
	python audit.py
publish: audit   ## audit 통과가 전제
	python publish.py
```
- `make publish` 는 `audit` 를 먼저 요구 → 게이트가 로컬에서도 강제됨. GitHub Actions 는 이걸 CI 로 올린 것.

## 4. 재현성 연결 (T8)
- CI 는 **같은 입력 → 같은 출력**(재현성)을 보장하는 환경: 고정 파이썬·라이브러리 버전(requirements.txt 핀), canonical 정렬(lineage l1).
- 모든 실행이 로그·아티팩트로 남아 **감사추적**이 자동 축적된다.

## 성숙도 사다리
1. 손으로 검사 → 2. `make audit`(로컬 게이트) → 3. **GitHub Actions**(PR 게이트) → 4. **cron 스케줄**(주기 감시) → 5. dbt/Great Expectations + Data Docs(거버넌스 리포트).

## 면접/실무 멘트 (DE)
> „Die Prüfung läuft nicht per Hand, sondern in der CI: Bei jedem Push validiert pandera, und nur wenn der Audit-Job grün ist, läuft der Publish-Job. Der Prüfbericht wird als Artefakt gespeichert — nachvollziehbar."
