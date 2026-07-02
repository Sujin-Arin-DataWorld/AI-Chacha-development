#!/usr/bin/env python3
"""govdata — GovData.de CKAN 검색 어댑터 (전국 오픈데이터, 무키·표준 라이브러리만).

기존 portals.py 의 CkanPortal 과 별개의 독립 커넥터. 이유:
  GovData CKAN 의 resource.format 은 bare "CSV" 가 아니라 EU 파일타입 URI 로 온다
  (예: http://publications.europa.eu/resource/authority/file-type/CSV).
  → 마지막 path segment 로 정규화해야 포맷 필터가 동작한다. 또 이 킷은 벡터
  중심(GeoJSON)이라 CSV 뿐 아니라 GeoJSON·SHP·GML·KML 등 벡터 포맷도 잡는다.

표준 인터페이스:
  search(query, limit=20)               -> list[dict]  (portal/id/title/formats/resources/csv_urls/geojson_urls)
  fetch(query=None, url=None, ...)       -> (path, meta)  디스크로 내려받기

라이브 검증(2026-07, www.govdata.de/ckan):
  'Klimafolgenanpassungskonzept Zone'  count=5
  'Entsiegelung'                        count=5  (CSV·GeoJSON·SHP … 포함 데이터셋 존재)
  'Verwaltungsgrenzen Hessen'           count=3

CLI:
  python govdata.py search --q Entsiegelung [--limit 10] [--format GEOJSON]
  python govdata.py fetch  --q Entsiegelung --format GEOJSON
  python govdata.py fetch  --url <resource_url>
"""
import argparse
import hashlib
import json
import os
import ssl
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

BASE = "https://www.govdata.de/ckan"
HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, os.pardir, "data", "cache")
_CTX = ssl.create_default_context()
_UA = "hackathon-kit/0.1 (civic-tech practice; govdata connector)"

# 벡터 GeoJSON 중심 킷 — 사용자가 실제로 내려받아 쓸 만한 포맷만 "쓸모있다"로 본다.
# (WFS_SRVC·WMS_SRVC·REST·ATOM·HTML 등 서비스/카탈로그 엔드포인트는 파일이 아님)
FILE_FORMATS = {"CSV", "GEOJSON", "JSON", "JSON_LD", "SHP", "GML", "KML", "GPX",
                "XLS", "XLSX", "PARQUET", "GEOPACKAGE", "GPKG", "ZIP"}


def _normalize_format(fmt):
    """EU 파일타입 URI 또는 bare 문자열 → 대문자 짧은 코드.

    'http://publications.europa.eu/resource/authority/file-type/GEOJSON' -> 'GEOJSON'
    'CSV' -> 'CSV' ,  '' / None -> '?'
    """
    if not fmt:
        return "?"
    tail = str(fmt).rstrip("/").split("/")[-1]
    return tail.upper() or "?"


def _get(url, timeout=30):
    req = urllib.request.Request(url, headers={"User-Agent": _UA})
    with urllib.request.urlopen(req, timeout=timeout, context=_CTX) as r:
        return r.read()


def search(query=None, limit=20):
    """GovData CKAN package_search. 매치되는 데이터셋 목록을 표준 dict 로 반환.

    반환 dict 키:
      portal        : 'govdata'
      id            : 데이터셋 name(slug) 또는 id
      title         : 표시 제목
      formats       : 정규화된 포맷 코드 정렬 리스트 (['CSV','GEOJSON', ...])
      resources     : [{'format': 'GEOJSON', 'url': ...}, ...]  (파일성 리소스만)
      csv_urls      : CSV 리소스 URL 리스트
      geojson_urls  : GeoJSON 리소스 URL 리스트
    """
    params = {"rows": str(limit)}
    if query:
        params["q"] = query
    url = f"{BASE}/api/3/action/package_search?" + urllib.parse.urlencode(params)
    data = json.loads(_get(url))
    if not data.get("success"):
        raise RuntimeError(f"CKAN success=False für {url!r}")
    results = data.get("result", {}).get("results", []) or []
    out = []
    for r in results:
        resources = []
        formats = set()
        for rs in r.get("resources", []) or []:
            code = _normalize_format(rs.get("format"))
            formats.add(code)
            u = rs.get("url")
            if u and code in FILE_FORMATS:
                resources.append({"format": code, "url": u})
        out.append({
            "portal": "govdata",
            "id": r.get("name") or r.get("id"),
            "title": r.get("title") or r.get("name") or r.get("id"),
            "formats": sorted(formats),
            "resources": resources,
            "csv_urls": [x["url"] for x in resources if x["format"] == "CSV"],
            "geojson_urls": [x["url"] for x in resources if x["format"] == "GEOJSON"],
        })
    return out


def _cache_name(url):
    h = hashlib.sha1(url.encode("utf-8")).hexdigest()[:10]
    base = url.rstrip("/").split("/")[-1].split("?")[0] or "resource"
    base = "".join(c if (c.isalnum() or c in "-_.") else "_" for c in base)[:40]
    return f"govdata_{base}__{h}"


def _download(url, dest, retries=3, timeout=45):
    last = None
    for i in range(retries):
        try:
            data = _get(url, timeout=timeout)
            if not data:
                raise IOError("leere Antwort")
            with open(dest, "wb") as f:
                f.write(data)
            return dest
        except Exception as e:  # noqa: BLE001 — 네트워크 견고성 (간헐 5xx/타임아웃 재시도)
            last = e
            wait = 2 ** i
            print(f"  ↻ Versuch {i+1}/{retries} ({type(e).__name__}); warte {wait}s …",
                  file=sys.stderr)
            if i < retries - 1:
                time.sleep(wait)
    raise last


def fetch(query=None, url=None, fmt=None, limit=20, use_cache=True):
    """리소스 하나를 디스크로 내려받아 (path, meta) 반환.

    우선순위: 직접 url → 검색 첫 매치. fmt 지정 시 해당 포맷(예 'GEOJSON') 우선.
    파일이 아닌 서비스 엔드포인트(WFS 등)는 FILE_FORMATS 필터로 이미 제외됨.
    """
    os.makedirs(CACHE, exist_ok=True)
    if url:
        dest = os.path.join(CACHE, _cache_name(url))
        if not (use_cache and os.path.exists(dest)):
            print(f"↓ Lade {url}")
            _download(url, dest)
        return dest, {"source": "url", "url": url, "portal": "govdata"}

    hits = search(query=query, limit=limit)
    want = (fmt or "").upper() or None
    chosen = chosen_url = chosen_fmt = None
    for h in hits:
        for res in h["resources"]:
            if want is None or res["format"] == want:
                chosen, chosen_url, chosen_fmt = h, res["url"], res["format"]
                break
        if chosen:
            break
    if not chosen:
        raise SystemExit(
            f"Keine {'passende ' + want if want else 'herunterladbare'} Ressource "
            f"(q={query!r}, {len(hits)} Treffer). Anderen Begriff/Format versuchen."
        )
    dest = os.path.join(CACHE, _cache_name(chosen_url))
    if not (use_cache and os.path.exists(dest)):
        print(f"↓ [{chosen_fmt}] {chosen['title']}\n  {chosen_url}")
        _download(chosen_url, dest)
    else:
        print(f"✓ Cache-Treffer: {os.path.basename(dest)}")
    return dest, {"source": "govdata", "title": chosen["title"], "url": chosen_url,
                  "portal": "govdata", "dataset_id": chosen["id"], "format": chosen_fmt}


def _cmd_search(a):
    hits = search(query=a.q, limit=a.limit)
    want = (a.format or "").upper() or None
    print(f"[GovData DE] {len(hits)} Treffer" + (f" für {a.q!r}" if a.q else "") + ":")
    for h in hits:
        marks = h["formats"]
        if want:
            has = "✓" if want in marks else " "
        else:
            has = "F" if h["resources"] else " "
        print(f"  {has}  {str(h['title'])[:60]:60}  fmt={','.join(marks)}")


def _cmd_fetch(a):
    path, meta = fetch(query=a.q, url=a.url, fmt=a.format, limit=a.limit)
    size = os.path.getsize(path)
    print(f"✓ {meta.get('title', meta.get('url'))}  →  {os.path.relpath(path, HERE)}  ({size:,} B)")
    print(f"  meta: {json.dumps(meta, ensure_ascii=False)}")


def main(argv=None):
    ap = argparse.ArgumentParser(description="GovData.de CKAN 커넥터")
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("search")
    s.add_argument("--q", default=None, help="검색어")
    s.add_argument("--limit", type=int, default=20)
    s.add_argument("--format", default=None, help="정규화 포맷 필터 표시 (예 GEOJSON, CSV)")
    g = sub.add_parser("fetch")
    g.add_argument("--q", default=None, help="검색어")
    g.add_argument("--url", default=None, help="직접 리소스 URL")
    g.add_argument("--format", default=None, help="원하는 포맷 (예 GEOJSON, CSV)")
    g.add_argument("--limit", type=int, default=20)
    a = ap.parse_args(argv)
    (_cmd_search if a.cmd == "search" else _cmd_fetch)(a)


if __name__ == "__main__":
    main()
