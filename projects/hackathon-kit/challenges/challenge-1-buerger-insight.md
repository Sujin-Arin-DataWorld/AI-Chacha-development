# 🏙️ Challenge 1 — Bürger-Insight in 4 Stunden

> **미션**: Wiesbaden 오픈데이터 **하나**로 시민 인사이트 데모 + **1분 피치**를 4시간 안에.
> 이 킷(`projects/hackathon-kit/`)만으로 solo 완주 가능. 목표는 완벽한 분석이 아니라 **정직한 end-to-end 데모**: 데이터 → 게이트 통과 → 대시보드 → 한 문장 인사이트.

솔로/2인 스프린트. 채점 루브릭은 맨 아래. 타임박스는 **엄수** — 막히면 버퍼 30분으로 넘기고, 오프라인 폴백으로 데모는 무조건 살린다.

---

## 준비 (스프린트 전 5분)

```bash
cd projects/hackathon-kit
pip install pandas pandera        # 최초 1회
python run.py --offline           # 네트워크 없이 전체 파이프라인 스모크테스트
```

`--offline`이 대시보드까지 만들면 파이프라인은 살아있다. 이제 라이브 데이터로 간다.
막판에 포털이 죽어도 `--offline` 데모는 항상 돌아간다 = **너의 안전망**.

---

## 타임박스 (총 4h + 버퍼 30분)

### ⏱️ 0:00–0:30 — 데이터 선정 · fetch (30분)
**목표**: 시민에게 말이 되는 데이터셋 **하나** 확정 + 로컬로 받기.

```bash
python fetch.py list --portal wiesbaden --q "Bevölkerung"    # 후보 훑기
python fetch.py list --portal wiesbaden --q "..."            # 다른 주제어도 시도
```

- 주제어는 시민 관점에서: Bevölkerung, Wohnen, Verkehr, Kita, Grün… 검색해보고 **CSV가 실제로 붙는 것**을 고른다.
- 골랐으면 받기: `python fetch.py get --url <csv_url>` (fetch는 재시도·캐시·오프라인 폴백 내장, 표준라이브러리).
- **선정 기준**: ① Ortsbezirk/지역 단위로 쪼개지는가(지도·비교가 됨) ② 컬럼 하나가 명확한 "값"인가 ③ 한 문장으로 시민에게 설명되는가.
- ⚠️ Frankfurt 포털(offenedaten.frankfurt.de)은 이 킷에서 CKAN 404로 미지원. wiesbaden·hessen·govdata만 검증됨. **Wiesbaden으로 시작하라.**

**게이트**: 0:30에 로컬 CSV가 손에 없으면 → 후보 고민 멈추고 `--offline` 번들로 진행. 데모 완주가 우선.

---

### ⏱️ 0:30–1:30 — clean · validate (1h)
**목표**: 독일 로캘 파싱 + 품질 게이트 통과(HART 0건).

```bash
python clean.py <csv> [--keep-text a,b] [--decimal-point]
python validate.py <clean.csv>            # exit 0 = 통과, 1 = HART 위반
python validate.py <clean.csv> --strict   # WEICH도 실패로 승격
```

- **clean**이 하는 일: `parse_de`(1.234,5 → 숫자), ID→text 매핑, 독일 로캘. 천단위·소수점이 어긋나면 `--decimal-point`, 코드가 숫자로 오해되면 `--keep-text 컬럼명`.
- **validate 게이트 규칙**(외워둘 것 — 피치의 "정직성" 근거):
  - **HART**(치명, exit 1): H1 빈 데이터 · H2 완전결측 컬럼 · H3 중복행 · H4 numeric 타입 위반.
  - **WEICH**(경고): W1 중복 PK · W2 결측>50% · W3 음수.
- HART가 뜨면 **왜** 떴는지 이해하고 clean 옵션으로 되돌린다. 게이트를 숨기지 말고 **피치에 실어라**("우리 데이터는 H1–H4 자동검증을 통과했다").

**게이트**: 1:30에 `validate` exit 0을 못 만들면 → 문제 컬럼을 `--keep-text`로 빼거나, 그래도 안 되면 데이터셋을 바꾼다(0:00–0:30 후보 중 2순위).

---

### ⏱️ 1:30–2:30 — analyze · dashboard (1h)
**목표**: 자동 인사이트 + 자체완결 HTML 대시보드(막대+표, 선택 시 코로플레스).

```bash
# 한 명령 오케스트레이션 (fetch→clean→validate→analyze→dashboard):
python run.py --portal wiesbaden --q "..."                 # 라이브 막대+표
python run.py --url <csv_url> --label <컬럼> --value <컬럼> # 컬럼 직접 지정
python run.py --q "..." --weight <컬럼>                     # 가중평균

# 지도까지 (구역 경계 GeoJSON이 있으면):
python run.py --q "..." \
  --geojson data/sample/ortsbezirke_illustrativ.geojson \
  --join-prop name
```

- **analyze**: 라벨·값 컬럼 자동선택, 평균·합계·범위·Top, "vs 평균" 편차. `--weight`로 가중평균, `--top N`으로 상위 개수.
- **dashboard**: 의존성 없는 단일 HTML. `--geojson`+`--join-prop`을 주면 SVG 코로플레스가 붙는다(`ortsbezirke_illustrativ.geojson`은 번들 = illustrativ, 실제 경계는 라이브로 교체).
- 결과 보기: `make serve` (localhost:8000) 또는 `out/`의 HTML 직접 열기.
- ⚠️ **run은 게이트가 HART면 대시보드를 만들지 않고 exit 1** 한다. 즉 대시보드가 나왔다 = 데이터가 검증을 통과했다는 뜻. 급하면 `--allow-dirty`가 있지만 **피치에서는 clean pass를 자랑하는 게 낫다.**

**게이트**: 2:30에 대시보드 HTML이 `out/`에 없으면 → 코로플레스를 버리고 막대+표만(`--geojson` 없이). 지도는 nice-to-have, 인사이트가 본체.

---

### ⏱️ 2:30–3:30 — 피치 + 리허설 (1h)
**목표**: **1분** 안에 문제→데이터→데모→인사이트→정직성을 말한다. 2회 이상 소리내어 리허설.

1분 피치 5블록 (각 ~12초, 독일어 실무 톤):
1. **Problem** — "Bürger:innen / Verwaltung wissen nicht, wie sich [주제] über die Ortsbezirke verteilt."
2. **Daten** — "Offene Daten der Stadt Wiesbaden, [Datensatz-Name], [N] Ortsbezirke."
3. **Demo** — 화면 전환, 대시보드 가리키며: "Balken zeigt … , die Karte …" (라이브 클릭).
4. **Insight** — **한 문장**: "Der auffälligste Befund: [구역]이 평균 대비 [방향]." (숫자는 네 화면에서 읽어 말한다.)
5. **Ehrlichkeit** — "Automatische Qualitätsprüfung: keine HART-Verstöße (H1–H4). Grenzen: [예: illustrative Geometrie / Stichjahr]."

리허설 규칙:
- **타이머 켜고** 실측. 60초 넘으면 Insight를 한 문장으로 더 줄인다.
- 대시보드는 **미리 브라우저에 띄워둔다**(`make serve`). 라이브에서 fetch 하지 말 것.
- Q&A 대비 한 줄씩: "Warum diese Daten? / Wie geprüft? / Was fehlt noch?"

**게이트**: 3:30에 60초 안에 못 끝내면 → Demo·Insight만 남기고 나머지는 한 문장씩으로 압축.

---

### ⏱️ 3:30–4:00 — 버퍼 (30분)
막힌 것 복구, 오타·라벨 정리, 대시보드 제목 다듬기. 남으면:
- 2순위 주제어로 대시보드 하나 더(비교용).
- `--strict`로 돌려 WEICH 경고까지 클린한지 확인 → 피치 "정직성" 강화.
- 스크린샷 백업 저장(라이브 실패 대비).

---

## 산출물 체크리스트 (제출 전)

- [ ] `out/`에 대시보드 HTML 1개 이상 (validate 통과 = HART 0)
- [ ] 1분 피치 5블록, 타이머로 ≤60초 실측
- [ ] 인사이트 **한 문장** (화면에서 읽히는 수치 근거)
- [ ] 정직성 슬라이드/멘트: 게이트 결과 + 한계 명시
- [ ] `--offline` 백업 데모 동작 확인 (라이브 실패 안전망)

---

## 채점 루브릭 (재게시)

`hack4GDI_DE`와 동일 4기준 — 이 킷 데모를 그 기준으로 자가채점:

| 기준 (DE) | 이 데모에서 보는 것 | 자가채점 질문 |
|---|---|---|
| **Konzept** | 시민 문제 정의가 명확한가 | 문제 한 문장이 "그래서 뭐?"에 답하나 |
| **Kreativität** | 데이터 선택·앵글이 진부하지 않은가 | 왜 이 데이터·이 구역 비교인가 |
| **Visualisierung** | 대시보드가 인사이트를 즉시 보여주나 | 막대/지도만 봐도 결론이 읽히나 |
| **Abschlusspräsentation** | 1분 피치가 명료·정직한가 | 60초 안에 문제→데모→정직성이 다 들어갔나 |

**이 킷의 차별점 = Ehrlichkeit(정직성).** 자동 품질 게이트(HART/WEICH)를 통과한 데이터로만 대시보드가 나온다는 점을 피치에서 **명시적으로** 말하면 Konzept·Abschlusspräsentation 점수가 오른다. 대부분의 해커톤 팀은 검증 없이 예쁜 차트만 낸다 — 너는 "검증 통과"를 무기로 삼는다.

---

## 참고

- 킷 실행 전반: `../RUN.md` (있으면) · 킷 루트 `README`
- Geodaten 심화 리허설: [hack4gdi-de.md](hack4gdi-de.md)
- 상위 준비 문서: [../../../HACKATHON.md](../../../HACKATHON.md)
