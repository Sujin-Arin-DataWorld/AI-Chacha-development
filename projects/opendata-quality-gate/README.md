# Open-Data 품질 게이트 미니 프로젝트 (실제 실행 + CI)

> **진짜로 돌아가는** 검증 게이트 — pandera 로 10 Prüfroutinen 을 선언하고, 통과한 데이터만 발행.
> 브라우저 트레이너의 `python-validation-gate` 로직을 실무 도구(pandera)로 구현. **CI(GitHub Actions)** 에서 자동 실행.
> Leitprinzip: *„veröffentlicht wird nur, was die Prüfung besteht."*

## 실행
```bash
./run.sh                                  # venv + pandera 설치 후 clean/broken 검증
# 또는 수동:
pip install pandas pandera
python audit.py data/bevoelkerung_clean.csv    # → exit 0 (통과)
python audit.py data/bevoelkerung_broken.csv   # → exit 1 + pruefbericht.json
make audit    # clean 검증   |   make publish   # audit 통과가 전제
```

## 검증된 출력 (로컬 실행 결과)
```
① clean:  ✓ AUDIT OK: bevoelkerung_clean.csv — 5 Zeilen, alle Prüfungen bestanden.   exit=0
② broken: ✗ AUDIT FEHLGESCHLAGEN — 6 Befund(e). → pruefbericht.json                  exit=1
   check                              column            failure_case
   R-SUM: Teilsummen != Gesamt (00)   None              False          ← 구역합 ≠ 합계행
   field_uniqueness                   ortsbezirk_id     01             ← PK 중복
   R-FK: id nicht in Referenztabelle  ortsbezirk_id     99             ← 참조에 없는 키
   not_nullable                       einwohner         NaN            ← 필수필드 결측
   R-Anteil: 0-100                    auslaenderanteil  150.0          ← 범위 초과
```

## 구성
| 파일 | 역할 |
|---|---|
| `schema.py` | pandera DataFrameSchema — Pflichtfelder·PK·FK·범위·**Summenprüfung**(표 전체 대사) |
| `audit.py` | CSV 읽기(`;`·`,` 독일 로캘) → `validate(lazy=True)` → 통과 exit 0 / 위반 exit 1 + Prüfbericht |
| `Makefile` | `make audit` / `make publish`(audit 통과가 전제 = 게이트) |
| `data/*.csv` | clean(통과용) + broken(의도적 5종 오류) |
| `ortsbezirke_referenz.csv` | 참조테이블(SSoT) — FK 검증 기준 |
| `.github/workflows/opendata-audit.yml` | **CI**: push마다 clean 통과 + broken 거부 확인, Prüfbericht 아티팩트 |

## 핵심
- **`lazy=True`**: 첫 오류에서 안 멈추고 **모든 위반을 한 번에** 수집 → 기계가독 Prüfbericht.
- **게이트**: broken 은 exit 1 → `make publish` 나 CI 의 publish job 이 실행 안 됨. 나쁜 데이터가 새는 걸 구조적으로 차단.
- **참조테이블 FK**: 이름이 아니라 ID 로 무결성 검증(면접 제안 ①).
- 트레이너(로직 손에 익히기) → 이 프로젝트(pandera 로 선언) → CI(자동 게이트)로 성숙.

## 면접/실무 멘트 (DE)
> „Die Prüfroutinen sind deklarativ in pandera und laufen in der CI. Schlägt eine Prüfung fehl, bricht der Build ab und nichts wird veröffentlicht — der Prüfbericht bleibt als Nachweis."
