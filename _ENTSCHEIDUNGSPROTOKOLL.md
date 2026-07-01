# Entscheidungsprotokoll (결정 로그) — 데이터 처리 기록

> 모든 **파생·보정·추정·억제** 결정을 여기 기록한다. 목적: 나중에 "이 숫자 왜 이래?" 질문에
> **재현·설명**할 수 있게(Nachvollziehbarkeit). '조용히 고치지 않는다'의 실무 도구.
> 한 줄 = 한 결정. 처리(aktion)는 korrigieren / ableiten / zurückfragen / kennzeichnen 중 하나.

## 기록 (최신이 위)

| 날짜 | 데이터셋·필드 | 처리(aktion) | 근거·방법 | 출처 | 기준일(Stand) | 상태 |
|---|---|---|---|---|---|---|
| 2026-08-05 | bevoelkerung · 2023 Diesel | ableiten | Gesamt − 나머지 = 42.500 (이웃값과 일치) | Melderegister | 2023-12-31 | geschätzt 표시 |
| 2026-08-05 | bevoelkerung · 2022 Benzin | korrigieren | Zahlendreher 8.900→89.000 (Gesamt에서 역산) | Vorsystem | 2022-12-31 | 확정, 출처 통지 |
| 2026-08-05 | pkw · 2025 Gesamt 불일치 | zurückfragen | 컬럼합 150.300 ≠ 152.300, LPG/CNG 누락 의심 | Fachbereich | — | 회신 대기 |

## 규칙
- **korrigieren**: 명백한 오류를 근거와 함께 보정 → 근거·역산식 기록, 출처에 통지.
- **ableiten**: 결측을 다른 값에서 도출 → 방법(수식) 기록, `geschätzt`/`vorläufig` 표시(kennzeichnen).
- **zurückfragen**: 임의 수정 불가 → 담당자(Datenlieferant)·회신일 기록, 그 전까지 미발행/표시.
- **kennzeichnen**: 확정 못 하는 값을 표시하고 gesicherte KPI 와 분리.

## 재현성 체크
- [ ] 출력은 canonical 정렬(같은 입력 → 같은 출력)?
- [ ] Quelle + Stichtag + Stand 가 산출물에 붙어 있나?
- [ ] 파생·추정값이 kennzeichnen 됐나?
- [ ] 스크립트·표준이 Git 으로 버전관리되나?

<!-- 새 결정은 표 맨 위 행을 복사해 추가. 트레이너 python-lineage 세트로 로직 연습. -->
