# Corpus 공식 출처 교체 런북 (RAG 지식베이스)

> **왜 이 문서**: `corpus/`의 `seed-*` 문서 4종은 Fable 5 지식(컷오프 2026-01)으로 채운 **임시 시드**다.
> 내용은 정확하지만 "공식 출처"가 아니라, 각 문서 프론트매터의 `replaceWith:` URL로 교체하는 게 목표다.
> **교체는 네트워크가 필요해 컨테이너에서 불가**(egress 차단, `CONNECT 403` 실측 2026-07-08) — 아래를
> 네트워크 되는 기기(윈도우)에서 실행한다. `pdf-extract` 문서(genesis·opendata-leitfaden 2종)는 이미
> 공식 PDF에서 추출한 것이라 교체 대상이 **아니다**.

## 교체 대상 4종 → 공식 URL

| seed 파일 | 주제 | 교체할 공식 소스 |
|---|---|---|
| `seed-sql-window-functions.md` | SQL 윈도우 함수 | https://www.postgresql.org/docs/current/tutorial-window.html |
| `seed-pandas-groupby-merge.md` | pandas groupby·merge | https://pandas.pydata.org/docs/user_guide/groupby.html |
| `seed-postgis-spatial-index.md` | PostGIS 공간 인덱스 | https://postgis.net/workshops/postgis-intro/indexing.html |
| `seed-maplibre-geodata.md` | MapLibre GeoJSON | https://maplibre.org/maplibre-gl-js/docs/ |

## 실행 절차 (윈도우, 네트워크 필요)

```powershell
# 1) 각 공식 소스를 corpus에 추가 (URL 본문을 md로 추출·저장)
npm run chacha:corpus -- add https://www.postgresql.org/docs/current/tutorial-window.html
npm run chacha:corpus -- add https://pandas.pydata.org/docs/user_guide/groupby.html
npm run chacha:corpus -- add https://postgis.net/workshops/postgis-intro/indexing.html
npm run chacha:corpus -- add https://maplibre.org/maplibre-gl-js/docs/

# 2) 교체된 seed- 문서 삭제 (공식본이 대체하므로)
Remove-Item corpus\seed-sql-window-functions.md, corpus\seed-pandas-groupby-merge.md, `
            corpus\seed-postgis-spatial-index.md, corpus\seed-maplibre-geodata.md

# 3) 청크 인덱스 재생성 (RAG 검색 반영)
npm run chacha:corpus:index

# 4) 커밋 — corpus/ 와 knowledge/corpus_index.json 변경분
```

## 주의

- `chacha:corpus add <URL>`이 공식 페이지를 md로 추출해 `corpus/`에 저장한다. 추출 실패·페이월·JS 렌더
  페이지면 대신 공식 PDF를 받아 `chacha:corpus pdf <경로>` 또는 로컬 md를 `chacha:corpus md <경로>`로 넣는다.
- seed 문서를 지우지 않고 공식본을 추가만 하면 **중복 지식**이 인덱스에 들어가 검색이 흐려진다 — 2번(삭제)을
  빠뜨리지 말 것.
- 교체 후 `npm run chacha:rag-eval`(11)이 그대로 그린인지 확인한다(검색 회귀 방지).
- 신규 도메인 seed(예: `seed-postgresql-basics.md`, `seed-geopandas-spatial.md`)도 같은 방식으로 공식
  소스가 있으면 교체 대상이다 — 프론트매터 `replaceWith:`를 따른다.
