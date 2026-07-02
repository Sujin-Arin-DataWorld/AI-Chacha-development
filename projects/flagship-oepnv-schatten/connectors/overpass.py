#!/usr/bin/env python3
"""overpass — OpenStreetMap Overpass API 어댑터 (POI · Behörden).

Overpass QL 로 bbox 안의 POI 를 뽑아 GeoJSON FeatureCollection 으로 정규화한다.
무거운 GDAL 없이 벡터(포인트) 중심 — node 는 자체 lat/lon, way/relation 은
`out center` 로 대표점(center)을 받아 Point Feature 로 변환한다.

의존성 0(표준 라이브러리만: urllib + json). fetch.py·gdi_csw.py 의 방어적
스타일과 동일하게 타임아웃·지수백오프 재시도(간헐 504 대비).

라이브 검증(2026-07-02, python 으로 실제 네트워크 호출):
  POST https://overpass-api.de/api/interpreter  (data=<Overpass QL>)
  응답 JSON: {version, generator, osm3s{timestamp_osm_base,...}, elements[]}
  - node   → {type,id,lat,lon,tags}
  - way/rel → {type,id,center:{lat,lon},tags}   ('out center' 지정 시)
  Wiesbaden bbox(50.070,8.220,50.095,8.260) 실측:
    · amenity=townhall + office=government → 29 elements
      (예 'Hessisches Kultusministerium', 'Hessischer Landtag')
    · shop=supermarket → 53 elements (node 47 + way 6; way 는 center 보유)

표준 인터페이스(hackathon-kit 규약):
  search(query, bbox=..., limit=...) -> list[dict]   # 키워드→태그 매핑해 POI 목록
  fetch(bbox, tags=..., out_path=...) -> dict|path    # GeoJSON FeatureCollection
      out_path 미지정 → dict {'geojson','meta'} 반환
      out_path 지정   → .geojson 로 저장 후 파일 경로 반환

helper:
  pois(bbox, tags)      # tag 필터 dict/list → FeatureCollection dict
  behoerden(bbox)       # 관청(townhall·office=government·office=administrative)

bbox 규약: (south, west, north, east) in EPSG:4326 (위도, 경도) — Overpass 순서.
  일부 지도 API 는 (west,south,east,north) 를 쓰므로 혼동 주의. 여기선 Overpass 원순서.

주의(§0 공공통계 정직성): OSM 은 크라우드소싱 데이터로 완전성·최신성을 보장하지
않는다(check_date 태그 참조). 값이 아니라 '위치·분류' 메타이며, 인구·통계 값과
혼동 금지. 출처=OpenStreetMap contributors(ODbL), Stand=osm3s.timestamp_osm_base.
"""
import argparse
import json
import os
import ssl
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

# 세션에서 라이브 검증된 엔드포인트(환각 금지 — 지어내지 말 것).
# 미러: overpass-api.de(주), kumi.systems 등. 주 엔드포인트가 429(Rate-Limit)
# 로 응답할 때 운영자가 OVERPASS_ENDPOINT 환경변수로 검증된 미러를 지정할 수
# 있다(데이터 자체를 바꾸지 않음 — 동일 OSM, 다른 서버). 미지정 시 주 엔드포인트.
DEFAULT_ENDPOINT = os.environ.get(
    "OVERPASS_ENDPOINT", "https://overpass-api.de/api/interpreter"
)

_CTX = ssl.create_default_context()
_UA = "hackathon-kit/0.1 (civic-tech practice; Overpass connector)"

# 키워드 → Overpass 태그 필터 매핑. search() 에서 자유어를 태그로 옮길 때 쓴다.
# 값은 (key, value) 튜플 리스트. 지어내지 말고 OSM 실사용 태그만.
_KEYWORD_TAGS = {
    "rathaus":        [("amenity", "townhall")],
    "townhall":       [("amenity", "townhall")],
    "behoerde":       [("amenity", "townhall"), ("office", "government"),
                       ("office", "administrative")],
    "behörde":        [("amenity", "townhall"), ("office", "government"),
                       ("office", "administrative")],
    "amt":            [("office", "government"), ("amenity", "townhall")],
    "government":     [("office", "government")],
    "verwaltung":     [("office", "government"), ("office", "administrative")],
    "supermarkt":     [("shop", "supermarket")],
    "supermarket":    [("shop", "supermarket")],
    "schule":         [("amenity", "school")],
    "school":         [("amenity", "school")],
    "krankenhaus":    [("amenity", "hospital")],
    "hospital":       [("amenity", "hospital")],
    "apotheke":       [("amenity", "pharmacy")],
    "pharmacy":       [("amenity", "pharmacy")],
    "kita":           [("amenity", "kindergarten")],
    "kindergarten":   [("amenity", "kindergarten")],
    "haltestelle":    [("public_transport", "stop_position"),
                       ("highway", "bus_stop")],
    "bus_stop":       [("highway", "bus_stop")],
}

# 관청(Behörden) 표준 필터 — behoerden() helper 가 사용.
_BEHOERDEN_TAGS = [
    ("amenity", "townhall"),
    ("office", "government"),
    ("office", "administrative"),
]


class OverpassError(RuntimeError):
    """Overpass 서버가 오류 본문(remark/HTML)을 돌려주거나 JSON 이 깨졌을 때."""


def _post(query, endpoint=DEFAULT_ENDPOINT, retries=3, timeout=90):
    """Overpass QL 을 POST(data=…) 로 보내고 bytes 반환.

    지수 백오프 재시도(간헐 504·429 대비). UrlNotAllowed 같은 보안검증은 여기
    엔드포인트가 고정 상수라 생략 — 사용자 URL 을 받지 않는다.
    """
    data = urllib.parse.urlencode({"data": query}).encode("utf-8")
    last = None
    for i in range(retries):
        try:
            req = urllib.request.Request(
                endpoint, data=data,
                headers={"User-Agent": _UA,
                         "Content-Type": "application/x-www-form-urlencoded"},
            )
            with urllib.request.urlopen(req, timeout=timeout, context=_CTX) as r:
                body = r.read()
            if not body:
                raise IOError("leere Antwort")
            return body
        except urllib.error.HTTPError as e:
            # 429(Too Many Requests)·504(Gateway Timeout)·502/503 은 재시도 대상.
            last = e
            wait = 2 ** i
            print(f"  ↻ Overpass HTTP {e.code} Versuch {i+1}/{retries}; "
                  f"warte {wait}s …", file=sys.stderr)
            if i < retries - 1:
                time.sleep(wait)
        except Exception as e:  # noqa: BLE001 — 네트워크 견고성용 광범위 캐치
            last = e
            wait = 2 ** i
            print(f"  ↻ Overpass Versuch {i+1}/{retries} fehlgeschlagen "
                  f"({type(e).__name__}); warte {wait}s …", file=sys.stderr)
            if i < retries - 1:
                time.sleep(wait)
    raise last


def _parse_json(body):
    """bytes → dict. Overpass 는 오류 시 HTML/텍스트 remark 를 줄 수 있어 승격."""
    try:
        doc = json.loads(body)
    except (ValueError, json.JSONDecodeError) as e:
        snippet = body[:200].decode("utf-8", "replace")
        raise OverpassError(f"Overpass-Antwort ist kein JSON: {e} — {snippet!r}") from e
    # 정상이어도 remark 에 '[timeout]' 등 경고가 실릴 수 있음 → stderr 로만 알림.
    remark = doc.get("remark")
    if remark:
        print(f"  ⚠ Overpass remark: {remark}", file=sys.stderr)
    return doc


def _normalize_tags(tags):
    """tags 인자를 (key,value) 튜플 리스트로 정규화.

    허용 형태:
      dict           {"amenity": "townhall", "shop": "supermarket"}
      (k,v) 튜플 리스트 [("amenity","townhall"), ("office","government")]
      key 리스트     ["amenity"]  → value 없이 존재만 필터 (value=None)
    """
    out = []
    if tags is None:
        return out
    if isinstance(tags, dict):
        for k, v in tags.items():
            out.append((k, v))
    elif isinstance(tags, (list, tuple)):
        for item in tags:
            if isinstance(item, (list, tuple)) and len(item) == 2:
                out.append((item[0], item[1]))
            elif isinstance(item, str):
                out.append((item, None))
            else:
                raise ValueError(f"Ungültiges tag-Element: {item!r}")
    else:
        raise ValueError(f"tags muss dict/list sein, nicht {type(tags).__name__}")
    return out


def _esc(s):
    """Overpass QL 문자열 리터럴 escape (따옴표·백슬래시)."""
    return str(s).replace("\\", "\\\\").replace('"', '\\"')


def _bbox_str(bbox):
    """bbox (south,west,north,east) → 'south,west,north,east' 검증 포함."""
    if not (isinstance(bbox, (list, tuple)) and len(bbox) == 4):
        raise ValueError(
            "bbox 는 (south, west, north, east) 4-튜플이어야 함 "
            f"(EPSG:4326, lat/lon; Overpass 순서). 받음: {bbox!r}"
        )
    s, w, n, e = (float(x) for x in bbox)
    if not (s < n and w < e):
        raise ValueError(
            f"bbox 순서 오류: south<north, west<east 필요. 받음 s={s} w={w} n={n} e={e} "
            "(Overpass 는 (south,west,north,east) 순서임에 주의)."
        )
    return f"{s},{w},{n},{e}"


def build_query(bbox, tags, timeout=25, element_types=("node", "way", "relation")):
    """bbox + tag 필터 → Overpass QL 문자열.

    각 (key,value) × element_type 마다 하나의 절을 만들어 union(;) 한다.
    'out center tags;' 로 way/relation 도 대표점(center)과 태그를 함께 받는다.
    """
    bb = _bbox_str(bbox)
    pairs = _normalize_tags(tags)
    if not pairs:
        raise ValueError("tags 가 비어 있음 — 최소 하나의 필터가 필요.")
    clauses = []
    for k, v in pairs:
        if v is None:
            sel = f'["{_esc(k)}"]'
        else:
            sel = f'["{_esc(k)}"="{_esc(v)}"]'
        for et in element_types:
            clauses.append(f"  {et}{sel}({bb});")
    body = "\n".join(clauses)
    return f"[out:json][timeout:{int(timeout)}];\n(\n{body}\n);\nout center tags;"


def _element_point(el):
    """element → (lon, lat) 또는 None. node=lat/lon, way/rel=center.{lat,lon}."""
    if "lat" in el and "lon" in el:
        return (el["lon"], el["lat"])
    c = el.get("center")
    if isinstance(c, dict) and "lat" in c and "lon" in c:
        return (c["lon"], c["lat"])
    return None


def elements_to_geojson(doc):
    """Overpass JSON → (geojson FeatureCollection dict, meta).

    좌표 없는 element(태그만 있는 way skeleton 등)는 건너뛴다. 각 Feature 의
    properties 는 OSM tags + osm_type/osm_id. geometry 는 Point(대표점).
    """
    elements = doc.get("elements") or []
    features = []
    skipped = 0
    for el in elements:
        pt = _element_point(el)
        if pt is None:
            skipped += 1
            continue
        props = dict(el.get("tags") or {})
        props["osm_type"] = el.get("type")
        props["osm_id"] = el.get("id")
        features.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [pt[0], pt[1]]},
            "properties": props,
        })
    osm3s = doc.get("osm3s") or {}
    meta = {
        "source": "OpenStreetMap contributors (ODbL)",
        "generator": doc.get("generator"),
        "stand": osm3s.get("timestamp_osm_base"),  # Stand = OSM 기준시각
        "n_elements": len(elements),
        "n_features": len(features),
        "n_skipped_no_geometry": skipped,
    }
    fc = {
        "type": "FeatureCollection",
        "features": features,
    }
    return fc, meta


def pois(bbox, tags, endpoint=DEFAULT_ENDPOINT, timeout=90):
    """bbox 안의 tag 필터 POI → GeoJSON FeatureCollection dict (meta 는 별도).

    반환: (geojson_dict, meta). 저수준 helper — fetch() 가 이걸 감싼다.
    """
    query = build_query(bbox, tags, timeout=min(int(timeout), 180))
    doc = _parse_json(_post(query, endpoint=endpoint, timeout=timeout))
    fc, meta = elements_to_geojson(doc)
    meta["query"] = query
    meta["bbox_swne"] = list(bbox)
    return fc, meta


def behoerden(bbox, endpoint=DEFAULT_ENDPOINT, timeout=90):
    """관청(Behörden) POI → GeoJSON FeatureCollection.

    필터: amenity=townhall · office=government · office=administrative.
    반환: (geojson_dict, meta). Wiesbaden bbox 실측 29건(townhall+government).
    """
    fc, meta = pois(bbox, _BEHOERDEN_TAGS, endpoint=endpoint, timeout=timeout)
    meta["filter"] = "behoerden (townhall|office=government|office=administrative)"
    return fc, meta


def search(query=None, bbox=None, limit=50, endpoint=DEFAULT_ENDPOINT, timeout=90):
    """키워드→태그 매핑으로 bbox 안 POI 를 검색해 정규화 list 반환.

    query 를 _KEYWORD_TAGS 로 태그 필터로 옮긴다(예 'rathaus'→amenity=townhall).
    매핑 없으면 자유어를 name~ 정규식 대신, 안전하게 관청(behoerden) 기본값으로.
    표준 인터페이스: list[dict] (각 dict = 정규화 POI: name·osm_type·lon·lat·tags).

    주의: Overpass 는 bbox 필수. bbox 없으면 SystemExit(전역 쿼리 금지 — 서버 과부하).
    """
    if bbox is None:
        raise SystemExit(
            "Overpass search 는 bbox=(south,west,north,east) 필수 "
            "(전역 쿼리는 서버 정책상 금지). 예: --bbox 50.070,8.220,50.095,8.260"
        )
    q = (query or "").strip().lower()
    tags = _KEYWORD_TAGS.get(q)
    if tags is None:
        if q:
            print(f"  ⚠ Keyword {query!r} 미매핑 → 기본 Behörden-Filter 사용. "
                  f"(bekannt: {', '.join(sorted(_KEYWORD_TAGS))})", file=sys.stderr)
        tags = _BEHOERDEN_TAGS
    fc, meta = pois(bbox, tags, endpoint=endpoint, timeout=timeout)
    out = []
    for feat in fc["features"][:limit]:
        props = feat["properties"]
        lon, lat = feat["geometry"]["coordinates"]
        out.append({
            "source": "overpass",
            "osm_type": props.get("osm_type"),
            "osm_id": props.get("osm_id"),
            "name": props.get("name"),
            "lon": lon,
            "lat": lat,
            "tags": {k: v for k, v in props.items()
                     if k not in ("osm_type", "osm_id")},
        })
    if out:
        out[0]["_meta"] = {"stand": meta.get("stand"),
                           "n_elements": meta.get("n_elements"),
                           "n_features": meta.get("n_features")}
    return out


def fetch(bbox, tags=None, out_path=None, endpoint=DEFAULT_ENDPOINT, timeout=90):
    """bbox + tags → GeoJSON. 표준 fetch 인터페이스.

    tags 미지정 → 관청(behoerden) 기본. out_path 미지정 → dict 반환,
    지정 → .geojson 저장 후 파일 경로 반환.
    """
    if tags is None:
        fc, meta = behoerden(bbox, endpoint=endpoint, timeout=timeout)
    else:
        fc, meta = pois(bbox, tags, endpoint=endpoint, timeout=timeout)

    if out_path:
        os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
        # meta 를 FeatureCollection 에 비표준 필드로 실어 두면 후속 도구가 Stand 추적 가능.
        payload = dict(fc)
        payload["metadata"] = {k: v for k, v in meta.items() if k != "query"}
        with open(out_path, "w", encoding="utf-8") as f:
            json.dump(payload, f, ensure_ascii=False, indent=2)
        return out_path
    return {"geojson": fc, "meta": meta}


def _fmt_bbox(s):
    parts = [p.strip() for p in s.split(",")]
    if len(parts) != 4:
        raise argparse.ArgumentTypeError(
            "bbox 는 'south,west,north,east' (콤마 4개 값)")
    return tuple(float(p) for p in parts)


def _cmd(argv=None):
    ap = argparse.ArgumentParser(
        description="Overpass (OSM) POI/Behörden 커넥터 — GeoJSON 출력")
    ap.add_argument("query", nargs="?", default=None,
                    help="키워드(rathaus·supermarkt·behoerde…). 없으면 Behörden 기본")
    ap.add_argument("--bbox", type=_fmt_bbox, required=True,
                    help="south,west,north,east (EPSG:4326). "
                         "예: 50.070,8.220,50.095,8.260 (Wiesbaden)")
    ap.add_argument("--limit", type=int, default=50)
    ap.add_argument("--geojson", default=None,
                    help="GeoJSON 출력 경로 (지정 시 파일 저장, tags=키워드 필터)")
    ap.add_argument("--timeout", type=int, default=90)
    a = ap.parse_args(argv)

    if a.geojson:
        tags = _KEYWORD_TAGS.get((a.query or "").strip().lower())  # None → behoerden
        path = fetch(a.bbox, tags=tags, out_path=a.geojson, timeout=a.timeout)
        size = os.path.getsize(path)
        doc = json.load(open(path, encoding="utf-8"))
        n = len(doc.get("features", []))
        stand = (doc.get("metadata") or {}).get("stand")
        print(f"✓ {n} Features → {path}  ({size:,} B)  Stand={stand}")
        return

    hits = search(query=a.query, bbox=a.bbox, limit=a.limit, timeout=a.timeout)
    meta = hits[0].get("_meta") if hits else None
    q = f" für {a.query!r}" if a.query else " (Behörden)"
    tail = f"  Stand={meta.get('stand')}" if meta else ""
    print(f"[Overpass] {len(hits)} POI{q}{tail}:")
    for h in hits:
        nm = h.get("name") or "(ohne Name)"
        cat = (h["tags"].get("amenity") or h["tags"].get("office")
               or h["tags"].get("shop") or "?")
        print(f"  · {str(nm)[:44]:44}  {cat:14}  "
              f"[{h['lat']:.5f},{h['lon']:.5f}]  {h['osm_type']}/{h['osm_id']}")


if __name__ == "__main__":
    _cmd()
