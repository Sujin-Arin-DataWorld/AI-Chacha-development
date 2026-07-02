#!/usr/bin/env python3
"""gdi_csw — GDI-DE CSW (OGC Catalogue Service) 어댑터.

독일 국가 지오포털 카탈로그(GDI-DE, geodatenkatalog.de) 를 CSW 2.0.2
GetRecords 로 검색해 메타데이터 레코드를 title·bbox·format 로 정규화한다.

의존성 0(표준 라이브러리만: urllib + xml.etree). fetch.py 의 방어적 스타일과
동일하게 타임아웃·지수백오프 재시도. 서버측 CQL 키워드 검색 + startPosition
페이지네이션으로 여러 페이지를 이어 받는다.

라이브 검증(2026-07-02, 실제 네트워크):
  base = https://gdk.gdi-de.org/geonetwork/srv/ger/csw
  - GetCapabilities        → 200, csw:Capabilities, GetRecords 지원
  - GetRecords(full)       → csw:Record 에 dc:title / dc:format / dc:type /
                             dc:identifier / dc:URI, 그리고
                             ows:BoundingBox crs="urn:ogc:def:crs:EPSG:6.6:4326"
                             (ows:LowerCorner / ows:UpperCorner, "lat lon" 순서)
  - CQL 검색: constraint="csw:AnyText like '%Hochwasser%'" → 1774 matched
  - 전체 카탈로그 numberOfRecordsMatched ≈ 800k

표준 인터페이스:
  search(query=None, limit=20) -> list[dict]
      dict = {source, id, title, type, formats, bbox_4326, bbox_wsen, uris}
  fetch_capabilities() -> dict  (서버 확인용)

CLI:
  python gdi_csw.py                       # 최근 레코드 20건
  python gdi_csw.py Hochwasser            # 키워드 검색
  python gdi_csw.py Hochwasser --limit 50 # 페이지네이션(10건/페이지 자동)
  python gdi_csw.py --caps                # GetCapabilities 확인

출처: GDI-DE Geodatenkatalog. Stand = SearchResults @timestamp.
독일 공공통계 정직성: 이 어댑터는 '메타데이터'만 다룬다(값 아님).
bbox 는 서비스가 신고한 커버리지이며 실제 데이터 존재를 보장하지 않는다.
"""
import argparse
import ssl
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

# 세션에서 라이브 검증된 엔드포인트(환각 금지 — 지어내지 말 것).
DEFAULT_BASE = "https://gdk.gdi-de.org/geonetwork/srv/ger/csw"

_CTX = ssl.create_default_context()
_UA = "hackathon-kit/0.1 (civic-tech practice)"

# CSW 2.0.2 응답에서 실제로 관측된 네임스페이스(위 라이브 검증 참조).
_NS = {
    "csw": "http://www.opengis.net/cat/csw/2.0.2",
    "dc": "http://purl.org/dc/elements/1.1/",
    "dct": "http://purl.org/dc/terms/",
    "ows": "http://www.opengis.net/ows",
    "ogc": "http://www.opengis.net/ogc",
}

# GetRecords 한 페이지 최대(서버가 큰 페이지엔 느리거나 잘라줄 수 있어 보수적으로).
_PAGE = 10
_OUTPUT_SCHEMA = "http://www.opengis.net/cat/csw/2.0.2"


class CswError(RuntimeError):
    """CSW 서버가 ows:ExceptionReport 를 돌려주거나 XML 파싱이 깨졌을 때."""


def _get(url, retries=3, timeout=40):
    """GET → bytes. 지수 백오프 재시도(504 간헐 대비). 마지막 예외를 올린다."""
    last = None
    for i in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": _UA})
            with urllib.request.urlopen(req, timeout=timeout, context=_CTX) as r:
                data = r.read()
            if not data:
                raise IOError("leere Antwort")
            return data
        except Exception as e:  # noqa: BLE001 — 네트워크 견고성용 광범위 캐치
            last = e
            wait = 2 ** i
            print(f"  ↻ CSW Versuch {i+1}/{retries} fehlgeschlagen "
                  f"({type(e).__name__}); warte {wait}s …", file=sys.stderr)
            if i < retries - 1:
                time.sleep(wait)
    raise last


def _build_url(base, request, extra=None):
    params = {"service": "CSW", "version": "2.0.2", "request": request}
    if extra:
        params.update(extra)
    return f"{base}?" + urllib.parse.urlencode(params)


def _parse_xml(data):
    """bytes → ElementTree root. ows:ExceptionReport 는 CswError 로 승격."""
    try:
        root = ET.fromstring(data)
    except ET.ParseError as e:
        raise CswError(f"CSW-Antwort ist kein gültiges XML: {e}") from e
    tag = root.tag.split("}")[-1]
    if tag == "ExceptionReport":
        texts = [e.text for e in root.iter() if e.text and e.text.strip()]
        raise CswError("CSW ExceptionReport: " + " | ".join(t.strip() for t in texts))
    return root


def _bbox_from_record(rec):
    """ows:BoundingBox → (west, south, east, north) in EPSG:4326, 없으면 None.

    관측된 형식: crs="urn:ogc:def:crs:EPSG:6.6:4326" 이며 코너 값은 "lat lon" 순서
    (예: LowerCorner=48.887 8.999). 4326 위/경도 축순서라 lat=위도, lon=경도.
    반환은 지도 API 통용 순서(west, south, east, north)로 변환해 준다.
    """
    bb = rec.find("ows:BoundingBox", _NS)
    if bb is None:
        return None
    lc = bb.find("ows:LowerCorner", _NS)
    uc = bb.find("ows:UpperCorner", _NS)
    if lc is None or uc is None or not (lc.text and uc.text):
        return None
    try:
        low = [float(x) for x in lc.text.split()]
        upp = [float(x) for x in uc.text.split()]
    except ValueError:
        return None
    if len(low) < 2 or len(upp) < 2:
        return None
    crs = (bb.get("crs") or "")
    # EPSG:4326 은 (lat, lon) 축순서 → LowerCorner=(south, west), UpperCorner=(north, east).
    if "4326" in crs:
        south, west = low[0], low[1]
        north, east = upp[0], upp[1]
    else:
        # 그 외(예: CRS84 나 투영좌표)는 (x=lon/east, y=lat/north) 로 간주.
        west, south = low[0], low[1]
        east, north = upp[0], upp[1]
    return (west, south, east, north)


def _record_to_dict(rec, source):
    title_el = rec.find("dc:title", _NS)
    id_el = rec.find("dc:identifier", _NS)
    type_el = rec.find("dc:type", _NS)
    formats = sorted({
        f.text.strip().upper()
        for f in rec.findall("dc:format", _NS)
        if f.text and f.text.strip()
    })
    uris = [
        u.text.strip()
        for u in rec.findall("dc:URI", _NS)
        if u.text and u.text.strip()
    ]
    bbox = _bbox_from_record(rec)
    return {
        "source": source,
        "id": (id_el.text or "").strip() if id_el is not None else None,
        "title": (title_el.text or "").strip() if title_el is not None else None,
        "type": (type_el.text or "").strip() if type_el is not None else None,
        "formats": formats,
        # (west, south, east, north) — 지도/leaflet 통용 순서.
        "bbox_wsen": list(bbox) if bbox else None,
        # 원 CSW 순서(south, west, north, east) 가 필요하면 여기서.
        "bbox_4326": [bbox[1], bbox[0], bbox[3], bbox[2]] if bbox else None,
        "uris": uris,
    }


def _cql(query):
    """사용자 키워드 → CSW CQL_TEXT constraint. 따옴표 escape."""
    safe = query.replace("'", "''")
    return f"csw:AnyText like '%{safe}%'"


def search(query=None, limit=20, base=DEFAULT_BASE, timeout=40):
    """GDI-DE CSW 검색 → 정규화 레코드 list.

    query 가 있으면 서버측 CQL(csw:AnyText) 로 필터. startPosition 으로 limit 만큼
    페이지네이션(_PAGE 건씩). 서버가 더 못 주면 조기 종료.
    """
    out = []
    start = 1  # CSW startPosition 은 1-기반.
    matched = None
    while len(out) < limit:
        page = min(_PAGE, limit - len(out))
        extra = {
            "typeNames": "csw:Record",
            "resultType": "results",
            "elementSetName": "full",
            "outputSchema": _OUTPUT_SCHEMA,
            "maxRecords": str(page),
            "startPosition": str(start),
        }
        if query:
            extra["constraintLanguage"] = "CQL_TEXT"
            extra["constraint_language_version"] = "1.1.0"
            extra["constraint"] = _cql(query)
        url = _build_url(base, "GetRecords", extra)
        root = _parse_xml(_get(url, timeout=timeout))

        results = root.find("csw:SearchResults", _NS)
        if results is None:
            break
        if matched is None:
            matched = results.get("numberOfRecordsMatched")
        recs = results.findall("csw:Record", _NS)
        if not recs:
            break
        for rec in recs:
            out.append(_record_to_dict(rec, source="gdi_csw"))

        # nextRecord=0 이면 서버가 더 없음을 뜻함(CSW 규약).
        nxt = results.get("nextRecord")
        try:
            nxt_i = int(nxt) if nxt is not None else 0
        except ValueError:
            nxt_i = 0
        if nxt_i <= 0 or len(recs) < page:
            break
        start = nxt_i
    # 상한 초과분 잘라서 반환(마지막 페이지가 넘칠 수 있음).
    result = out[:limit]
    if result:
        result[0]["_matched_total"] = matched
    return result


def fetch_capabilities(base=DEFAULT_BASE, timeout=40):
    """GetCapabilities → {ok, title, operations}. 서버 헬스체크용."""
    root = _parse_xml(_get(_build_url(base, "GetCapabilities"), timeout=timeout))
    ops = sorted({
        op.get("name")
        for op in root.iter("{http://www.opengis.net/ows}Operation")
        if op.get("name")
    })
    title_el = root.find(".//ows:ServiceIdentification/ows:Title", _NS)
    return {
        "ok": True,
        "base": base,
        "title": (title_el.text or "").strip() if title_el is not None else None,
        "operations": ops,
        "has_get_records": "GetRecords" in ops,
    }


def _cmd(argv=None):
    ap = argparse.ArgumentParser(description="GDI-DE CSW (Geodatenkatalog) 검색")
    ap.add_argument("query", nargs="?", default=None, help="키워드(csw:AnyText)")
    ap.add_argument("--limit", type=int, default=20)
    ap.add_argument("--base", default=DEFAULT_BASE)
    ap.add_argument("--caps", action="store_true", help="GetCapabilities 만 확인")
    a = ap.parse_args(argv)

    if a.caps:
        import json
        print(json.dumps(fetch_capabilities(base=a.base), ensure_ascii=False, indent=2))
        return

    hits = search(query=a.query, limit=a.limit, base=a.base)
    total = hits[0].get("_matched_total") if hits else None
    q = f" für {a.query!r}" if a.query else ""
    print(f"[GDI-DE CSW] {len(hits)} zurückgegeben{q}"
          + (f" (Katalog matched≈{total})" if total else "") + ":")
    for h in hits:
        bb = h["bbox_wsen"]
        bbs = (f"bbox=[{bb[0]:.3f},{bb[1]:.3f},{bb[2]:.3f},{bb[3]:.3f}]"
               if bb else "bbox=–")
        fmt = ",".join(h["formats"]) if h["formats"] else "–"
        print(f"  · {str(h['title'])[:58]:58}  {h['type'] or '?':8}  "
              f"fmt={fmt[:20]:20}  {bbs}")


if __name__ == "__main__":
    _cmd()
