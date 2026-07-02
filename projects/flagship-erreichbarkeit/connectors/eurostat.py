#!/usr/bin/env python3
"""Eurostat 커넥터 — SDMX/JSON-stat dissemination API → tidy records.

의존성 0 (표준 라이브러리만). 세션에서 실제로 검증한 구조만 반영(환각 금지):

  GET https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/<code>
      ?geo=DE71&format=JSON&lang=EN

JSON-stat 2.0 응답 구조(라이브 확인, 2026-07):
  - "id":   차원 이름 순서 리스트           예 ['freq','sex','unit','age','geo','time']
  - "size": 각 차원 크기(id 와 평행)         예 [1, 3, 1, 22, 1, 12]  (곱 = 셀 수)
  - "value": {flat_index(str) -> number}    희소(dict). flat_index 는 row-major
             (마지막 차원이 가장 빨리 변함) 로 size 위를 훑은 선형 인덱스.
  - "dimension"[dim]["category"]["index"]: {code -> position}
  - "dimension"[dim]["category"]["label"]: {code -> 사람이 읽는 라벨}
  - "status": {flat_index(str) -> flag}     예 ':'(결측)·'p'(잠정)·'e'(추정)
  - "label"/"source"/"updated": 데이터셋 제목·출처·Stand

demo_r_pjangrp3(지역 인구, NUTS2 DE71=Darmstadt) 로 실호출·인덱스 디코딩 검증 완료.

표준 인터페이스(portals.py 의 어댑터들과 정합):
  search(query) -> list[dict]          # 데이터셋 코드 후보(정적 카탈로그 + 필터)
  fetch(code, geo=..., **params) -> (path|dict)
      path=None 이면 dict(tidy records) 반환; out_path 주면 CSV 로 저장 후 경로 반환.

CLI:
  python eurostat.py search --q population
  python eurostat.py fetch  --code demo_r_pjangrp3 --geo DE71 [--csv out.csv]

주의(공공통계 정직성): 값은 Eurostat 원자료. status 플래그(':' 결측 등)를 보존한다.
인과 해석 금지, 출처·Stand(updated) 를 meta 에 담아 그대로 노출.
"""
import argparse
import csv
import json
import os
import ssl
import sys
import urllib.error
import urllib.parse
import urllib.request

BASE = "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data"
_CTX = ssl.create_default_context()
_UA = "hackathon-kit/0.1 (civic-tech practice; Eurostat connector)"

# 라이브 검증했거나 문서상 안정적인 소수의 데이터셋만. 지어내지 말 것.
# 해커톤 실습에서 바로 쓸 수 있는 지역(NUTS) 코드 위주.
KNOWN_DATASETS = [
    {
        "code": "demo_r_pjangrp3",
        "title": "Population on 1 January by age group, sex and NUTS 2 region",
        "topics": ["population", "demography", "bevoelkerung", "age", "nuts2"],
        "example_geo": "DE71",  # Darmstadt (Hessen 남부, Wiesbaden 포함 지역)
    },
    {
        "code": "demo_r_d2jan",
        "title": "Population on 1 January by age, sex and NUTS 2 region",
        "topics": ["population", "demography", "bevoelkerung", "nuts2"],
        "example_geo": "DE71",
    },
    {
        "code": "nama_10r_2gdp",
        "title": "Gross domestic product (GDP) at current market prices by NUTS 2 region",
        "topics": ["gdp", "economy", "bip", "wirtschaft", "nuts2"],
        "example_geo": "DE71",
    },
    {
        "code": "lfst_r_lfu3rt",
        "title": "Unemployment rates by sex, age and NUTS 2 region (%)",
        "topics": ["unemployment", "labour", "arbeitslosigkeit", "nuts2"],
        "example_geo": "DE71",
    },
]


def _get(url, timeout=40):
    req = urllib.request.Request(url, headers={"User-Agent": _UA})
    with urllib.request.urlopen(req, timeout=timeout, context=_CTX) as r:
        return r.read()


def search(query=None, limit=20):
    """정적 카탈로그에서 코드 후보를 필터링해 반환.

    Eurostat 에는 CKAN/piveau 식 자유텍스트 검색 API 가 없어(dissemination API 는
    코드 지정 fetch 전용), 여기서는 세션 검증된 소수 데이터셋 카탈로그를 대상으로
    간단 매칭한다. 반환 형식은 portals.py search() 와 유사한 dict 리스트.
    """
    q = (query or "").strip().lower()
    out = []
    for d in KNOWN_DATASETS:
        hay = " ".join([d["code"], d["title"], *d["topics"]]).lower()
        if not q or q in hay:
            out.append({
                "portal": "eurostat",
                "id": d["code"],
                "title": d["title"],
                "example_geo": d["example_geo"],
                "topics": d["topics"],
            })
        if len(out) >= limit:
            break
    return out


def _strides(size):
    """row-major(마지막 차원이 가장 빠름) strides. flat = Σ pos_i * stride_i."""
    n = len(size)
    strides = [1] * n
    for i in range(n - 2, -1, -1):
        strides[i] = strides[i + 1] * size[i + 1]
    return strides


def _pos_to_code(dimension, name):
    """dimension[name].category.index 를 position->code 역맵으로.

    index 는 보통 {code:pos} dict. 드물게 [code,...] 리스트일 수도 있어 둘 다 처리.
    """
    cat = (dimension.get(name) or {}).get("category") or {}
    idx = cat.get("index")
    if isinstance(idx, dict):
        return {int(pos): code for code, pos in idx.items()}
    if isinstance(idx, list):
        return {i: code for i, code in enumerate(idx)}
    return {}


def _labels(dimension, name):
    return ((dimension.get(name) or {}).get("category") or {}).get("label") or {}


def parse_jsonstat(doc):
    """JSON-stat 2.0 dataset → (records, meta).

    records: 각 셀당 dict. {차원code..., 각 차원 label..., 'value', 'status'}
             value 가 없는(희소 dict 에 미존재) 셀은 건너뛴다.
    meta:    출처·Stand·차원 순서 등.
    """
    ids = doc.get("id") or []
    size = doc.get("size") or []
    dimension = doc.get("dimension") or {}
    values = doc.get("value") or {}
    status = doc.get("status") or {}

    if len(ids) != len(size):
        raise ValueError(f"id({len(ids)}) 와 size({len(size)}) 길이 불일치 — JSON-stat 손상 의심.")

    strides = _strides(size)
    pos2code = {name: _pos_to_code(dimension, name) for name in ids}
    labels = {name: _labels(dimension, name) for name in ids}

    def decode(flat):
        out = {}
        for i, name in enumerate(ids):
            pos = (flat // strides[i]) % size[i]
            code = pos2code[name].get(pos)
            out[name] = code
            out[f"{name}_label"] = labels[name].get(code)
        return out

    # value(+status) 는 문자열 flat index 로 옴. value 존재 셀만 tidy 행으로.
    records = []
    for k, v in values.items():
        flat = int(k)
        row = decode(flat)
        row["value"] = v
        row["status"] = status.get(k)  # 없으면 None
        records.append(row)
    records.sort(key=lambda r: [str(r.get(n)) for n in ids])

    meta = {
        "source_label": doc.get("label"),
        "source": doc.get("source"),
        "updated": doc.get("updated"),   # Stand
        "dimensions": ids,
        "size": size,
        "n_cells_total": int(_product(size)) if size else 0,
        "n_records": len(records),
    }
    return records, meta


def _product(xs):
    p = 1
    for x in xs:
        p *= x
    return p


def _build_url(code, params):
    p = {"format": "JSON", "lang": params.pop("lang", "EN")}
    p.update({k: v for k, v in params.items() if v is not None})
    return f"{BASE}/{urllib.parse.quote(code)}?" + urllib.parse.urlencode(p)


def fetch(code, geo=None, out_path=None, lang="EN", **params):
    """Eurostat 데이터셋 code 를 tidy records 로.

    표준 인터페이스: out_path 미지정 → dict {'records','meta','url'} 반환.
                     out_path 지정   → CSV 로 저장 후 파일 경로 반환.

    geo 및 임의 필터(sex, age, unit, time, sinceTimePeriod …)는 쿼리 파라미터로 전달.
    예: fetch("demo_r_pjangrp3", geo="DE71", sex="T", age="TOTAL")
    """
    if geo is not None:
        params["geo"] = geo
    params["lang"] = lang
    url = _build_url(code, params)
    try:
        raw = _get(url)
    except urllib.error.HTTPError as e:
        raise SystemExit(f"Eurostat HTTP {e.code} für code={code!r} ({url}) — "
                         f"Code/Parameter prüfen.")
    doc = json.loads(raw)
    records, meta = parse_jsonstat(doc)
    meta["code"] = code
    meta["url"] = url

    if out_path:
        _write_csv(records, meta, out_path)
        return out_path
    return {"records": records, "meta": meta, "url": url}


def _write_csv(records, meta, out_path):
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    if not records:
        # 헤더 없는 빈 결과라도 파일은 만들되, 호출자가 알 수 있게 stderr.
        print("⚠ Keine Datensätze (leeres value-Objekt).", file=sys.stderr)
        open(out_path, "w", encoding="utf-8").close()
        return
    # dims + dims_label + value + status 순서로 고정 헤더.
    dims = meta["dimensions"]
    header = []
    for n in dims:
        header += [n, f"{n}_label"]
    header += ["value", "status"]
    with open(out_path, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=header)
        w.writeheader()
        for r in records:
            w.writerow({k: r.get(k) for k in header})


def _cmd_search(a):
    hits = search(query=a.q, limit=a.limit)
    print(f"[eurostat] {len(hits)} Datensatz-Kandidat(en)" + (f" für {a.q!r}" if a.q else "") + ":")
    for h in hits:
        print(f"  {h['id']:20}  {h['title'][:56]:56}  z.B. geo={h['example_geo']}")


def _cmd_fetch(a):
    if a.csv:
        path = fetch(a.code, geo=a.geo, out_path=a.csv, lang=a.lang)
        size = os.path.getsize(path)
        print(f"✓ {a.code} (geo={a.geo}) → {path}  ({size:,} B)")
    else:
        res = fetch(a.code, geo=a.geo, lang=a.lang)
        m = res["meta"]
        print(f"✓ {m.get('source_label') or a.code}")
        print(f"  Quelle: {m.get('source')}   Stand(updated): {m.get('updated')}")
        print(f"  Dimensionen: {m['dimensions']}  size={m['size']}")
        print(f"  Records: {m['n_records']} / Zellen gesamt {m['n_cells_total']}")
        for r in res["records"][:5]:
            g = r.get("geo"); t = r.get("time"); v = r.get("value"); st = r.get("status")
            extra = " ".join(f"{k}={r.get(k)}" for k in m["dimensions"] if k not in ("geo", "time"))
            print(f"    geo={g} time={t} value={v}" + (f" status={st}" if st else "") + f"   [{extra}]")


def main(argv=None):
    ap = argparse.ArgumentParser(description="Eurostat SDMX/JSON-stat Konnektor")
    sub = ap.add_subparsers(dest="cmd", required=True)

    s = sub.add_parser("search", help="statische Katalog-Suche")
    s.add_argument("--q", default=None, help="Suchbegriff (z.B. population, gdp)")
    s.add_argument("--limit", type=int, default=20)

    f = sub.add_parser("fetch", help="Datensatz per Code laden")
    f.add_argument("--code", required=True, help="Eurostat Datensatz-Code, z.B. demo_r_pjangrp3")
    f.add_argument("--geo", default=None, help="Geo-Filter, z.B. DE71")
    f.add_argument("--lang", default="EN", help="Sprache der Labels (EN/DE/FR)")
    f.add_argument("--csv", default=None, help="Ausgabepfad; sonst Konsolen-Vorschau")

    a = ap.parse_args(argv)
    {"search": _cmd_search, "fetch": _cmd_fetch}[a.cmd](a)


if __name__ == "__main__":
    main()
