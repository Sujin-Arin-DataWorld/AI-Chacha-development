"""data.europa.eu 커넥터 — EU 오픈데이터 포털(piveau) 검색 어댑터.

기존 portals.py 의 PiveauPortal 패턴을 재사용한다(같은 hub/search/search API·
distributions[].access_url 리스트 구조). 의존성 0(표준 라이브러리만).

라이브 검증(2026-07-02, python으로 실제 호출):
  GET https://data.europa.eu/api/hub/search/search?filters=dataset&limit=N&q=...
  → result.count ≈ 123,382 datasets, result.results[] 반환.
  distributions[].access_url 는 **리스트**(Wiesbaden piveau 와 동일),
  format.id 예: CSV · GEOJSON · WMS_SRVC · XLS · HTML.
  'Bevölkerung Hessen CSV' 15건 중 CSV 10 · GEOJSON 1 확인.

표준 인터페이스(hackathon-kit 규약):
  search(query) -> list[dict]           # 데이터셋 목록 + csv_urls / geojson_urls
  fetch(query=..., prefer=...) -> (path, meta)   # 첫 매치 1건을 디스크로 내려받음
  fetch(url=...) -> (path, meta)         # 직접 URL

주의(§0 정직성): 이 포털은 EU 전역 카탈로그라 값의 출처·Stand 가 데이터셋마다
다르다. meta['url']·meta['title'] 로 출처를 항상 추적할 것. 인과 해석 금지.
"""
import hashlib
import json
import os
import ssl
import urllib.parse
import urllib.request

BASE = "https://data.europa.eu"
_SEARCH = BASE + "/api/hub/search/search"
_CTX = ssl.create_default_context()
_UA = "hackathon-kit/0.1 (civic-tech practice; data.europa connector)"

HERE = os.path.dirname(os.path.abspath(__file__))
# connectors/ 아래에서 실행되므로 캐시는 상위 kit 의 data/cache 를 공유.
CACHE = os.path.join(HERE, "..", "data", "cache")

# 이 커넥터가 이해하는 다운로드 가능 포맷(벡터 중심; WMS 등 서비스 포맷은 제외).
_CSV_FMTS = {"CSV"}
_GEO_FMTS = {"GEOJSON", "GEO_JSON", "JSON"}  # piveau 는 보통 GEOJSON, 일부 JSON 로 표기


def _get(url, timeout=40):
    req = urllib.request.Request(url, headers={"User-Agent": _UA})
    with urllib.request.urlopen(req, timeout=timeout, context=_CTX) as r:
        return r.read()


def _download_atomic(url, dest):
    """URL → dest, 원자적 쓰기. 다운로드가 도중에 실패하면 부분/빈 파일이
    캐시에 남지 않는다(다음 use_cache 호출이 깨진 파일을 히트로 오인 방지).
    빈 응답도 오류로 취급."""
    data = _get(url)
    if not data:
        raise IOError(f"leere Antwort von {url!r}")
    tmp = dest + ".part"
    with open(tmp, "wb") as f:
        f.write(data)
    os.replace(tmp, dest)
    return dest


def _first_url(u):
    """access_url 이 리스트로 오는 piveau 대응 — 첫 URL 반환(없으면 None)."""
    if isinstance(u, list):
        return u[0] if u else None
    return u


def _pick_title(t):
    """title 이 다국어 dict 로 오면 de→en→아무거나 순으로 고른다."""
    if isinstance(t, dict):
        if t.get("de"):
            return t["de"]
        if t.get("en"):
            return t["en"]
        for v in t.values():
            if v:
                return v
        return None
    return t


def _dist_url(d):
    """distribution 에서 다운로드 URL 해석(access_url 우선, 없으면 download_url)."""
    return _first_url(d.get("access_url") or d.get("download_url"))


def search(query=None, limit=20):
    """data.europa 데이터셋 검색.

    반환: list[dict] — 각 항목:
      portal='data_europa', id, title, formats(정렬된 set),
      csv_urls(list), geojson_urls(list)
    """
    params = {"filters": "dataset", "limit": str(limit), "page": "0"}
    if query:
        params["q"] = query
    url = _SEARCH + "?" + urllib.parse.urlencode(params)
    data = json.loads(_get(url))
    results = data.get("result", {}).get("results", []) or []
    out = []
    for r in results:
        dists = r.get("distributions", []) or []
        csv_urls, geo_urls = [], []
        for d in dists:
            fid = ((d.get("format") or {}).get("id") or "").upper()
            u = _dist_url(d)
            if not u:
                continue
            if fid in _CSV_FMTS:
                csv_urls.append(u)
            elif fid in _GEO_FMTS or u.lower().endswith(".geojson"):
                geo_urls.append(u)
        out.append({
            "portal": "data_europa",
            "id": r.get("id"),
            "title": _pick_title(r.get("title")) or r.get("id"),
            "formats": sorted({((d.get("format") or {}).get("id") or "?").upper() for d in dists}),
            "csv_urls": csv_urls,
            "geojson_urls": geo_urls,
        })
    return out


def _cache_name(url, ext):
    h = hashlib.sha1(url.encode("utf-8")).hexdigest()[:10]
    base = url.rstrip("/").split("/")[-1] or "dataset"
    base = "".join(c if (c.isalnum() or c in "-_.") else "_" for c in base)[:40]
    if not base.lower().endswith(ext):
        base = base + ext
    return f"{base}__{h}"


def fetch(query=None, url=None, prefer="csv", limit=20, use_cache=True):
    """데이터셋 1건을 디스크로 확보해 (경로, meta) 반환.

    - url 지정 시: 그 URL 을 직접 내려받음(prefer 는 확장자 힌트).
    - query 지정 시: search 후 prefer('csv'|'geojson') 매치 첫 건을 내려받음.

    SSRF/URL 검증은 이 커넥터에선 하지 않는다 — 프로덕션 다운로드는 kit 의
    fetch.py fetch_csv(url=...) 를 쓰면 _validate_url 방어가 적용된다.
    이 함수는 커넥터 단독 라이브 확인·데모용.
    """
    os.makedirs(CACHE, exist_ok=True)
    ext = ".geojson" if prefer == "geojson" else ".csv"

    if url:
        dest = os.path.join(CACHE, _cache_name(url, ext))
        if not (use_cache and os.path.exists(dest)):
            _download_atomic(url, dest)
        return dest, {"source": "url", "portal": "data_europa", "title": os.path.basename(dest), "url": url}

    hits = search(query=query, limit=limit)
    key = "geojson_urls" if prefer == "geojson" else "csv_urls"
    matches = [h for h in hits if h.get(key)]
    if not matches:
        raise SystemExit(
            f"data.europa: {prefer.upper()} 배포본 없음 (q={query!r}, {len(hits)}건 검색됨). "
            f"prefer 를 바꾸거나 다른 검색어를 써 보세요."
        )
    chosen = matches[0]
    dl = chosen[key][0]
    dest = os.path.join(CACHE, _cache_name(dl, ext))
    if not (use_cache and os.path.exists(dest)):
        _download_atomic(dl, dest)
    return dest, {
        "source": "portal", "portal": "data_europa",
        "title": chosen["title"], "url": dl, "dataset_id": chosen["id"],
        "format": prefer.upper(),
    }


if __name__ == "__main__":
    # 라이브 스모크 테스트: 실제 네트워크에서 받아 개수/필드 로그(환각 방지).
    q = "Bevölkerung Hessen"
    hits = search(query=q, limit=10)
    print(f"[data_europa] search({q!r}) → {len(hits)} Treffer")
    with_csv = [h for h in hits if h["csv_urls"]]
    with_geo = [h for h in hits if h["geojson_urls"]]
    print(f"  davon CSV: {len(with_csv)} · GeoJSON: {len(with_geo)}")
    for h in hits[:5]:
        tag = "CSV" if h["csv_urls"] else ("GEO" if h["geojson_urls"] else "   ")
        print(f"  {tag}  {str(h['title'])[:56]:56} fmt={','.join(h['formats'])}")
