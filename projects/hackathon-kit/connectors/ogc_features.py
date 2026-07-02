"""ogc_features 커넥터 — OGC API - Features 범용 클라이언트(벡터 GeoJSON).

OGC API - Features (구 WFS3) 어느 구현이든 붙이는 범용 클라이언트다. 표준 리소스
경로를 따른다:
    <base>/collections            -> 컬렉션 목록
    <base>/collections/<id>       -> 컬렉션 메타
    <base>/collections/<id>/items -> Feature(GeoJSON) — bbox·limit·datetime 필터

의존성 0(표준 라이브러리만). 응답은 벡터 GeoJSON(FeatureCollection)이라 무거운
래스터/GDAL을 피한다. CRS는 OGC 규약상 기본 CRS84(EPSG:4326, lon/lat)로 내려온다
(라이브 확인, 아래). 다른 CRS가 필요하면 crs= 로 서버에 위임한다 — 이 커넥터는
로컬 재투영(pyproj)을 하지 않는다(kit 환경에 pyproj 미설치, §0 정직성).

비표준 구현 대응(라이브 재탐색 결과, 2026-07-02):
  geoportal.rlp.de/spatial-objects/519 ("WFS RP ALKIS Vereinfacht", ogcapifeatures_wfs)
  는 표준과 다음이 다르다:
    1) /collections 경로가 랜딩과 같은 응답을 주기도 함 → 랜딩 JSON에 이미 박혀
       있는 "collections" 배열을 폴백으로 읽는다.
    2) 컬렉션 식별자가 표준 "id" 가 아니라 "name" 키(예: 'ave:Flurstueck').
       → _collection_id() 가 id→name 순으로 해석.
    3) items 의 limit 이 자유값이 아니라 이산 enum(1,5,10,20,50,100,200,500,
       1000,2000,3000,4000). 잘못된 값이면 200 + 비-JSON 에러 텍스트를 준다.
       → 서버가 준 에러 텍스트를 그대로 예외로 올려 원인 노출(환각 금지).

라이브 검증(2026-07-02, python으로 실제 호출):
  - RLP: collections 3개(ave:Flurstueck / ave:GebaeudeBauwerk / ave:Nutzung).
    items(ave:Flurstueck, bbox=8.27,50.00,8.28,50.01, limit=1) → FeatureCollection,
    numberMatched=561, Polygon, 좌표=[8.27555, 50.000547](=CRS84 lon/lat 확인),
    properties: gml_id, flstkennz, gemarkung, flur, flaeche …
  - pygeoapi 레퍼런스(demo.pygeoapi.io/master): 표준형. collections 17개,
    첫 id='obs'. items(lakes, limit=2) → 2 features. (표준 id-키 경로 검증용)

표준 인터페이스(hackathon-kit 규약):
  search(query=None) -> list[dict]         # 컬렉션 목록(질의어로 title/id 필터)
  fetch(collection=..., bbox=..., limit=...) -> (path, dict)   # items GeoJSON 저장 + 파싱본
  fetch(url=...) -> (path, dict)            # 임의 items URL 직접
"""
import hashlib
import json
import os
import ssl
import urllib.error
import urllib.parse
import urllib.request

_CTX = ssl.create_default_context()
_UA = "hackathon-kit/0.1 (civic-tech practice; ogc-features connector)"

HERE = os.path.dirname(os.path.abspath(__file__))
# connectors/ 아래에서 실행 → 캐시는 상위 kit 의 data/cache 공유(다른 커넥터와 동일).
CACHE = os.path.join(HERE, "..", "data", "cache")

# 세션에서 라이브 검증된 base(환각 금지). 다른 OGC-API도 base만 주면 동작.
RLP_ALKIS = "https://www.geoportal.rlp.de/spatial-objects/519"
PYGEOAPI_DEMO = "https://demo.pygeoapi.io/master"
DEFAULT_BASE = RLP_ALKIS

# RLP 등 일부 구현은 limit 이 이산 enum. 요청값을 허용 목록으로 스냅(가장 가까운 ≤ 값,
# 단 최소 요청값 미만으로는 내려가지 않게 최소 enum 값으로 바닥 처리).
_RLP_LIMIT_ENUM = (1, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 3000, 4000)
# 이 host 들만 이산 limit enum 을 강제(라이브 검증됨). 표준 서버엔 스냅하지 않는다
# — 그러지 않으면 limit=2 를 1 로 깎는 등 요청을 조용히 왜곡한다.
_LIMIT_ENUM_HOSTS = {"www.geoportal.rlp.de", "geoportal.rlp.de"}


def _host(url):
    return (urllib.parse.urlparse(url).hostname or "").lower()


class OgcError(RuntimeError):
    """OGC-API 호출 실패(비-JSON 에러 텍스트·HTTP 오류 등). 원인 메시지 보존."""


def _get(url, timeout=60):
    """GET → bytes. Accept: application/geo+json 우선(items), application/json 폴백."""
    req = urllib.request.Request(
        url,
        headers={"User-Agent": _UA, "Accept": "application/geo+json, application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout, context=_CTX) as r:
            return r.read()
    except urllib.error.HTTPError as e:
        body = b""
        try:
            body = e.read()
        except Exception:  # noqa: BLE001
            pass
        raise OgcError(
            f"HTTP {e.code} von {url}: {body[:300].decode('utf-8', 'replace')}"
        ) from e


def _get_json(url, timeout=60):
    """GET → JSON. 일부 비표준 서버는 오류를 200 + 비-JSON 텍스트로 주므로
    JSON 파싱 실패 시 그 텍스트를 OgcError 로 노출(원인 그대로, §0)."""
    raw = _get(url, timeout=timeout)
    try:
        return json.loads(raw)
    except json.JSONDecodeError as e:
        raise OgcError(
            f"Keine JSON-Antwort von {url}: {raw[:300].decode('utf-8', 'replace')!r}"
        ) from e


def _with_query(url, params):
    """기존 URL 에 쿼리 파라미터를 병합(None 값은 제외). 기존 쿼리는 보존."""
    parts = urllib.parse.urlparse(url)
    q = dict(urllib.parse.parse_qsl(parts.query, keep_blank_values=True))
    for k, v in params.items():
        if v is None:
            continue
        q[k] = str(v)
    new_q = urllib.parse.urlencode(q)
    return urllib.parse.urlunparse(parts._replace(query=new_q))


def _collection_id(c):
    """컬렉션 식별자 해석. 표준은 'id', RLP 비표준은 'name'(예 'ave:Flurstueck')."""
    return c.get("id") or c.get("name")


def _collections_raw(base, timeout=60):
    """컬렉션 배열을 반환. 표준 /collections 우선, 실패·비표준이면 랜딩의 embedded.

    RLP 처럼 /collections 가 랜딩과 같은 응답을 주는 경우를 위해, 결과 JSON 에
    'collections' 키가 있으면 그걸 쓰고, 없으면 랜딩(base?f=json)에서 다시 시도.
    """
    base = base.rstrip("/")
    # 1) 표준 경로
    try:
        j = _get_json(base + "/collections?f=json", timeout=timeout)
        cols = j.get("collections")
        if isinstance(cols, list) and cols:
            return cols
    except OgcError:
        pass
    # 2) 랜딩 페이지에 embedded 된 collections (RLP 폴백)
    j = _get_json(base + "?f=json", timeout=timeout)
    cols = j.get("collections")
    if isinstance(cols, list):
        return cols
    raise OgcError(f"Keine collections gefunden unter {base} (weder /collections noch Landing).")


def search(query=None, base=DEFAULT_BASE, limit=50, timeout=60):
    """OGC-API 컬렉션 목록. query 로 id/title/description 부분일치 필터(대소문자 무시).

    반환: list[dict] — 각 항목:
      portal='ogc_features', base, id, title, description(축약),
      item_types(geometry hint는 서버가 안 주는 경우 많음 → 생략), links(items URL 포함)
    """
    cols = _collections_raw(base, timeout=timeout)
    q = (query or "").lower().strip()
    out = []
    for c in cols:
        cid = _collection_id(c)
        title = c.get("title") or cid
        desc = c.get("description") or ""
        hay = " ".join(str(x) for x in (cid, title, desc)).lower()
        if q and q not in hay:
            continue
        items_url = None
        for l in c.get("links", []) or []:
            if l.get("rel") in ("items", "item"):
                items_url = l.get("href")
                break
        out.append({
            "portal": "ogc_features",
            "base": base.rstrip("/"),
            "id": cid,
            "title": title,
            "description": (desc[:120] + "…") if len(desc) > 120 else desc,
            "items_url": items_url,
        })
        if len(out) >= limit:
            break
    return out


def _items_url(base, collection):
    base = base.rstrip("/")
    # collection 이 'ave:Flurstueck' 처럼 콜론을 포함해도 경로 세그먼트로 안전 인코딩.
    seg = urllib.parse.quote(str(collection), safe=":")
    return f"{base}/collections/{seg}/items"


def _snap_limit(limit):
    """이산 limit enum 서버(RLP)용 — 요청값 이하 중 가장 큰 허용값으로 스냅.
    요청값이 최소 enum(1)보다 작으면 최소 enum 으로 올린다(0·음수 방어).
    이 함수는 enum 을 강제하는 host 에만 적용한다(_LIMIT_ENUM_HOSTS 참조).
    """
    if limit is None:
        return None
    if limit in _RLP_LIMIT_ENUM:
        return limit
    lower = [v for v in _RLP_LIMIT_ENUM if v <= limit]
    return lower[-1] if lower else _RLP_LIMIT_ENUM[0]


def get_items(base=DEFAULT_BASE, collection=None, url=None, bbox=None,
              limit=10, datetime=None, crs=None, extra=None, timeout=90,
              snap_limit=True):
    """items(FeatureCollection) 를 받아 dict 로 반환(디스크 저장 없음).

    - url 지정: 그 items URL 을 그대로 호출(bbox/limit 등 아래 파라미터로 덮어씀).
    - collection 지정: <base>/collections/<collection>/items 구성.
    bbox: (minx,miny,maxx,maxy) tuple/list 또는 "minx,miny,maxx,maxy" 문자열(CRS84).
    crs: 다른 좌표계 필요 시 서버에 위임(예 'http://www.opengis.net/def/crs/EPSG/0/25832').
    snap_limit: True(기본)면 이산 limit enum 을 강제하는 host(RLP)에 한해 limit 을
      허용값으로 스냅한다. 표준 서버에는 스냅하지 않아 요청 limit 을 그대로 보낸다
      (그래야 limit=2 가 1 로 깎이지 않음). False 면 어떤 host 든 스냅 안 함.
    """
    if not url:
        if not collection:
            raise ValueError("collection 또는 url 중 하나는 필요합니다.")
        url = _items_url(base, collection)

    if isinstance(bbox, (list, tuple)):
        bbox = ",".join(str(x) for x in bbox)

    # 이산 enum 을 강제하는 host 에만 스냅. 그 외 표준 서버는 요청 limit 그대로.
    eff_limit = _snap_limit(limit) if (snap_limit and _host(url) in _LIMIT_ENUM_HOSTS) else limit
    params = {"f": "json", "bbox": bbox, "limit": eff_limit,
              "datetime": datetime, "crs": crs}
    if extra:
        params.update(extra)
    full = _with_query(url, params)
    fc = _get_json(full, timeout=timeout)
    if fc.get("type") != "FeatureCollection":
        raise OgcError(f"Erwartet FeatureCollection, bekam type={fc.get('type')!r} von {full}")
    fc["_request_url"] = full
    return fc


def _cache_name(url):
    h = hashlib.sha1(url.encode("utf-8")).hexdigest()[:10]
    base = url.rstrip("/").split("/")[-1].split("?")[0] or "items"
    base = "".join(c if (c.isalnum() or c in "-_.") else "_" for c in base)[:40]
    if not base.lower().endswith(".geojson"):
        base += ".geojson"
    return f"{base}__{h}"


def fetch(base=DEFAULT_BASE, collection=None, url=None, bbox=None,
          limit=10, datetime=None, crs=None, extra=None,
          use_cache=True, timeout=90):
    """items GeoJSON 을 디스크로 확보해 (경로, dict) 반환.

    반환 dict 는 파싱된 FeatureCollection(+_request_url). get_items 를 호출해
    받은 응답을 그대로 .geojson 으로 저장한다. 캐시 키는 최종 요청 URL 해시.
    """
    fc = get_items(base=base, collection=collection, url=url, bbox=bbox,
                   limit=limit, datetime=datetime, crs=crs, extra=extra, timeout=timeout)
    req_url = fc.get("_request_url") or url or _items_url(base, collection or "")
    os.makedirs(CACHE, exist_ok=True)
    dest = os.path.join(CACHE, _cache_name(req_url))
    if not (use_cache and os.path.exists(dest)):
        with open(dest, "w", encoding="utf-8") as f:
            json.dump({k: v for k, v in fc.items() if k != "_request_url"},
                      f, ensure_ascii=False)
    meta = {
        "source": "ogc_features",
        "portal": "ogc_features",
        "base": base.rstrip("/"),
        "collection": collection,
        "url": req_url,
        "n_features": len(fc.get("features", []) or []),
        "number_matched": fc.get("numberMatched"),
        "number_returned": fc.get("numberReturned"),
    }
    return dest, meta


if __name__ == "__main__":
    # 라이브 스모크: 실제 네트워크로 받아 개수/필드 로그(환각 방지).
    print("=== OGC API - Features Smoke (2026) ===")

    # 1) RLP ALKIS(비표준: name-키 컬렉션 + 이산 limit) — 검증된 기본 소스.
    print(f"\n[RLP] {RLP_ALKIS}")
    cols = search(base=RLP_ALKIS)
    print(f"  collections: {len(cols)}")
    for c in cols:
        print(f"    - {c['id']:24} {str(c['title'])[:32]}")
    if cols:
        target = cols[0]["id"]  # 예: ave:Flurstueck
        # Mainz 근처 작은 bbox, limit=1(enum)
        path, meta = fetch(base=RLP_ALKIS, collection=target,
                           bbox=(8.27, 50.00, 8.28, 50.01), limit=1)
        print(f"  items({target}) → n_features={meta['n_features']} "
              f"numberMatched={meta['number_matched']}")
        fc = json.load(open(path, encoding="utf-8"))
        if fc.get("features"):
            f0 = fc["features"][0]
            geom = (f0.get("geometry") or {}).get("type")
            coords = f0["geometry"]["coordinates"]
            c = coords
            while isinstance(c, list) and c and isinstance(c[0], list):
                c = c[0]
            props = list((f0.get("properties") or {}).keys())[:8]
            print(f"    geom={geom} first_coord={c} (CRS84 lon/lat) props={props}")
        print(f"    saved → {os.path.relpath(path, HERE)}")

    # 2) pygeoapi 레퍼런스(표준 id-키) — 범용성 확인.
    print(f"\n[pygeoapi] {PYGEOAPI_DEMO}")
    try:
        cols2 = search(base=PYGEOAPI_DEMO, query="lake")
        print(f"  collections(q='lake'): {len(cols2)} → {[c['id'] for c in cols2]}")
        if cols2:
            _, meta2 = fetch(base=PYGEOAPI_DEMO, collection=cols2[0]["id"], limit=2)
            print(f"  items({cols2[0]['id']}) → n_features={meta2['n_features']}")
    except OgcError as e:
        print(f"  (optional) pygeoapi nicht erreichbar: {e}")
