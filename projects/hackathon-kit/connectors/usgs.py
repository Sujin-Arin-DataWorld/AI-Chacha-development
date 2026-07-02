#!/usr/bin/env python3
"""USGS 지진 커넥터 — GeoJSON 실시간 피드 + fdsnws 쿼리 어댑터.

USGS Earthquake Hazards Program 은 두 종류의 GeoJSON 을 제공한다(둘 다 라이브 검증, 2026-07):

  1) 요약 피드(정적 URL, 시간창 고정):
     https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/<feed>.geojson
     예 all_hour / all_day / all_week / significant_month / 4.5_day …
     응답 top keys: ['type','metadata','features','bbox']
     metadata: {generated(ms), url, title, status, api, count}

  2) fdsnws 쿼리(파라미터 필터 — minmagnitude/starttime/endtime/bbox/limit/orderby):
     https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&minmagnitude=4.5&limit=20

두 경로 모두 표준 GeoJSON FeatureCollection 을 반환한다(라이브 확인):
  feature keys: ['type','properties','geometry','id']
  geometry:     Point, coordinates = [lon, lat, depth_km]   (EPSG:4326, 경도·위도 순)
  properties:   mag, place, time(ms), updated(ms), url, felt, cdi, mmi, alert,
                status, tsunami, sig, magType, type, title, net, code …

표준 인터페이스(리포의 eurostat.py·dwd.py 어댑터와 정합):
  search(query=None, limit=…, min_magnitude=…, feed=…) -> list[dict]
      각 dict: {portal, id, title, mag, place, time_iso, lon, lat, depth_km,
                tsunami, alert, url, formats}
  fetch(feed_or_query=..., out_path=None, **filters) -> (path | dict)
      out_path 미지정 → dict {'geojson','records','meta','url'} 반환.
      out_path 지정   → 원본 GeoJSON 을 그대로 파일로 저장 후 경로 반환
                        (벡터 중심 — CRS EPSG:4326, 무거운 래스터 회피).

CLI:
  python connectors/usgs.py search [--q chile] [--min-mag 4.5] [--feed all_day] [--limit 20]
  python connectors/usgs.py fetch  --feed all_hour [--geojson out.geojson]
  python connectors/usgs.py fetch  --min-mag 6 --limit 10 [--geojson out.geojson]

의존성 0(표준 라이브러리만; requests 도 하우스스타일상 stdlib 우선).

정직성 주의(공공/과학 데이터):
  - status='automatic' 은 자동검출 잠정치, 'reviewed' 는 검수완료. 그대로 보존한다.
  - mag 는 magType(ml, mb, mww …) 마다 척도가 달라 단순 비교 주의.
  - time 은 UTC epoch milliseconds. 여기서 ISO-8601(UTC) 로 함께 노출하되 원본 ms 도 보존.
  - 값은 USGS 원자료. 출처·생성시각(metadata.generated, Stand)을 meta 에 담아 노출.
"""
import argparse
import datetime as _dt
import json
import os
import ssl
import sys
import urllib.error
import urllib.parse
import urllib.request

FEED_BASE = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary"
QUERY_URL = "https://earthquake.usgs.gov/fdsnws/event/1/query"
_CTX = ssl.create_default_context()
_UA = "hackathon-kit/0.1 (civic-tech practice; USGS earthquake connector)"

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(os.path.dirname(HERE), "data", "cache")

# 라이브 검증했거나 문서상 안정적인 요약 피드만. 지어내지 말 것.
# (feed name → 사람이 읽는 설명). all_hour 는 세션에서 실호출 검증.
KNOWN_FEEDS = [
    {"feed": "all_hour", "title": "USGS All Earthquakes, Past Hour"},
    {"feed": "all_day", "title": "USGS All Earthquakes, Past Day"},
    {"feed": "all_week", "title": "USGS All Earthquakes, Past 7 Days"},
    {"feed": "all_month", "title": "USGS All Earthquakes, Past 30 Days"},
    {"feed": "significant_week", "title": "Significant Earthquakes, Past 7 Days"},
    {"feed": "significant_month", "title": "Significant Earthquakes, Past 30 Days"},
    {"feed": "4.5_day", "title": "M4.5+ Earthquakes, Past Day"},
    {"feed": "4.5_week", "title": "M4.5+ Earthquakes, Past 7 Days"},
    {"feed": "2.5_day", "title": "M2.5+ Earthquakes, Past Day"},
    {"feed": "1.0_day", "title": "M1.0+ Earthquakes, Past Day"},
]
DEFAULT_FEED = "all_hour"


def _get(url, timeout=40):
    req = urllib.request.Request(url, headers={"User-Agent": _UA})
    with urllib.request.urlopen(req, timeout=timeout, context=_CTX) as r:
        return r.read()


def _ms_to_iso(ms):
    """UTC epoch milliseconds → ISO-8601(UTC, 'Z'). None-safe."""
    if ms is None:
        return None
    try:
        dt = _dt.datetime.fromtimestamp(int(ms) / 1000.0, tz=_dt.timezone.utc)
        return dt.strftime("%Y-%m-%dT%H:%M:%SZ")
    except (ValueError, OverflowError, OSError):
        return None


def _feed_url(feed):
    """요약 피드 이름 → 절대 URL. 알려진 목록에 없어도 형식만 맞으면 허용(문서화된 패턴)."""
    feed = str(feed).strip()
    if not feed or "/" in feed or feed.startswith("."):
        raise ValueError(f"ungültiger Feed-Name: {feed!r}")
    return f"{FEED_BASE}/{urllib.parse.quote(feed)}.geojson"


def _query_url(min_magnitude=None, limit=None, starttime=None, endtime=None,
               orderby="time", bbox=None, **extra):
    """fdsnws event query URL 조립(format=geojson 고정).

    bbox 는 (minlon, minlat, maxlon, maxlat) — GeoJSON/EPSG:4326 경도·위도 순.
    """
    p = {"format": "geojson", "orderby": orderby}
    if min_magnitude is not None:
        p["minmagnitude"] = str(min_magnitude)
    if limit is not None:
        p["limit"] = str(int(limit))
    if starttime:
        p["starttime"] = str(starttime)
    if endtime:
        p["endtime"] = str(endtime)
    if bbox:
        minlon, minlat, maxlon, maxlat = bbox
        p["minlongitude"] = str(minlon)
        p["minlatitude"] = str(minlat)
        p["maxlongitude"] = str(maxlon)
        p["maxlatitude"] = str(maxlat)
    p.update({k: str(v) for k, v in extra.items() if v is not None})
    return f"{QUERY_URL}?" + urllib.parse.urlencode(p)


def _parse_geojson(doc):
    """GeoJSON FeatureCollection → (records, meta). USGS 스키마(라이브 검증)에 맞춤.

    records: feature 당 dict. geometry.coordinates=[lon,lat,depth] 를 평탄화하고
             주요 properties 를 뽑되, 원본 time(ms)·time_iso 둘 다 보존.
    meta:    metadata.{title,generated,generated_iso,count,api,url} + bbox.
    """
    features = doc.get("features") or []
    records = []
    for f in features:
        props = f.get("properties") or {}
        geom = f.get("geometry") or {}
        coords = geom.get("coordinates") or [None, None, None]
        lon = coords[0] if len(coords) > 0 else None
        lat = coords[1] if len(coords) > 1 else None
        depth = coords[2] if len(coords) > 2 else None
        t = props.get("time")
        records.append({
            "id": f.get("id"),
            "mag": props.get("mag"),
            "magType": props.get("magType"),
            "place": props.get("place"),
            "time": t,                       # 원본 UTC epoch ms 보존
            "time_iso": _ms_to_iso(t),       # 사람이 읽는 UTC ISO
            "updated": props.get("updated"),
            "lon": lon, "lat": lat, "depth_km": depth,
            "tsunami": props.get("tsunami"),
            "alert": props.get("alert"),
            "sig": props.get("sig"),
            "status": props.get("status"),   # automatic|reviewed (잠정 여부)
            "type": props.get("type"),
            "url": props.get("url"),
            "title": props.get("title"),
        })
    md = doc.get("metadata") or {}
    gen = md.get("generated")
    meta = {
        "source": "USGS Earthquake Hazards Program",
        "title": md.get("title"),
        "generated": gen,                    # Stand (UTC epoch ms)
        "generated_iso": _ms_to_iso(gen),
        "count": md.get("count"),
        "api": md.get("api"),
        "url": md.get("url"),
        "n_records": len(records),
        "crs": "EPSG:4326 (lon, lat)",
        "bbox": doc.get("bbox"),             # [minlon,minlat,minz, maxlon,maxlat,maxz]
    }
    return records, meta


def _load(feed=None, min_magnitude=None, limit=None, **filters):
    """피드 또는 쿼리를 실제로 호출해 (doc, url) 반환.

    - min_magnitude/limit/bbox/starttime/endtime 중 하나라도 있으면 fdsnws 쿼리.
    - 그 외에는 요약 피드(feed, 기본 all_hour).
    """
    use_query = (min_magnitude is not None or limit is not None
                 or filters.get("bbox") or filters.get("starttime")
                 or filters.get("endtime"))
    if use_query:
        url = _query_url(min_magnitude=min_magnitude, limit=limit, **filters)
    else:
        url = _feed_url(feed or DEFAULT_FEED)
    try:
        raw = _get(url)
    except urllib.error.HTTPError as e:
        raise SystemExit(f"USGS HTTP {e.code} ({url}) — Feed/Parameter prüfen.")
    return json.loads(raw), url


def search(query=None, limit=20, min_magnitude=None, feed=None, **filters):
    """지진 이벤트를 portals.py 어댑터와 같은 형태의 목록으로 반환.

    query: place 문자열에 대한 대소문자 무시 부분일치 필터(클라이언트측).
    min_magnitude/limit/bbox/starttime/endtime 이 있으면 fdsnws 쿼리, 아니면 요약 피드.
    """
    # 쿼리 API 는 limit 을 서버에서 처리. 피드는 클라이언트 자름.
    doc, url = _load(feed=feed, min_magnitude=min_magnitude,
                     limit=(limit if (min_magnitude is not None or filters) else None),
                     **filters)
    records, _meta = _parse_geojson(doc)

    if query:
        q = query.lower()
        records = [r for r in records if q in (r.get("place") or "").lower()
                   or q in (r.get("title") or "").lower()]

    out = []
    for r in records[:limit]:
        out.append({
            "portal": "usgs",
            "id": r["id"],
            "title": r.get("title") or r.get("place"),
            "mag": r.get("mag"),
            "magType": r.get("magType"),
            "place": r.get("place"),
            "time_iso": r.get("time_iso"),
            "lon": r.get("lon"), "lat": r.get("lat"), "depth_km": r.get("depth_km"),
            "tsunami": r.get("tsunami"),
            "alert": r.get("alert"),
            "status": r.get("status"),
            "url": r.get("url"),
            "formats": ["GeoJSON"],
        })
    return out


def fetch(feed=None, out_path=None, min_magnitude=None, limit=None, **filters):
    """USGS 지진 데이터를 GeoJSON(벡터) 로 가져온다.

    표준 인터페이스:
      out_path 미지정 → dict {'geojson','records','meta','url'} 반환.
      out_path 지정   → 원본 GeoJSON FeatureCollection 을 그대로 파일로 저장 후 경로 반환.

    필터: min_magnitude, limit, bbox=(minlon,minlat,maxlon,maxlat),
          starttime, endtime (ISO 또는 epoch). 하나라도 있으면 fdsnws 쿼리 사용.
    """
    doc, url = _load(feed=feed, min_magnitude=min_magnitude, limit=limit, **filters)
    records, meta = _parse_geojson(doc)
    meta["url"] = url

    if out_path:
        os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
        with open(out_path, "w", encoding="utf-8") as f:
            json.dump(doc, f, ensure_ascii=False)
        return out_path
    return {"geojson": doc, "records": records, "meta": meta, "url": url}


def _cmd_search(a):
    hits = search(query=a.q, limit=a.limit, min_magnitude=a.min_mag, feed=a.feed)
    tag = a.feed or ("query" if a.min_mag is not None else DEFAULT_FEED)
    print(f"[usgs:{tag}] {len(hits)} Ereignis(se)"
          + (f" für {a.q!r}" if a.q else "")
          + (f" (M≥{a.min_mag})" if a.min_mag is not None else "") + ":")
    for h in hits:
        mag = f"M{h['mag']:>4}" if h.get("mag") is not None else "M   ?"
        depth = f"{h['depth_km']:>6.1f}km" if isinstance(h.get("depth_km"), (int, float)) else "     ?"
        tsu = " TSUNAMI" if h.get("tsunami") else ""
        print(f"  {mag} {depth}  {h.get('time_iso')}  {h.get('place')}{tsu}  [{h.get('status')}]")


def _cmd_fetch(a):
    if a.geojson:
        path = fetch(feed=a.feed, out_path=a.geojson, min_magnitude=a.min_mag, limit=a.limit)
        size = os.path.getsize(path)
        print(f"✓ USGS → {path}  ({size:,} B GeoJSON, EPSG:4326)")
    else:
        res = fetch(feed=a.feed, min_magnitude=a.min_mag, limit=a.limit)
        m = res["meta"]
        print(f"✓ {m.get('title') or 'USGS query'}")
        print(f"  Quelle: {m['source']}   Stand(generated): {m.get('generated_iso')}")
        print(f"  Records: {m['n_records']}  (metadata.count={m.get('count')})  CRS: {m['crs']}")
        for r in res["records"][:5]:
            mag = r.get("mag")
            print(f"    M{mag} {r.get('time_iso')}  {r.get('place')}  "
                  f"lon/lat/depth=({r.get('lon')},{r.get('lat')},{r.get('depth_km')})  [{r.get('status')}]")


def main(argv=None):
    ap = argparse.ArgumentParser(description="USGS Erdbeben-Konnektor (GeoJSON, Echtzeit)")
    sub = ap.add_subparsers(dest="cmd", required=True)

    s = sub.add_parser("search", help="Ereignisse auflisten (Feed oder Query)")
    s.add_argument("--q", default=None, help="Ortsfilter (Teilstring in place/title)")
    s.add_argument("--min-mag", dest="min_mag", type=float, default=None,
                   help="Mindestmagnitude → fdsnws Query statt Feed")
    s.add_argument("--feed", default=None, help=f"Summary-Feed (Default: {DEFAULT_FEED})")
    s.add_argument("--limit", type=int, default=20)

    f = sub.add_parser("fetch", help="GeoJSON laden (Vorschau oder Datei speichern)")
    f.add_argument("--feed", default=None, help=f"Summary-Feed (Default: {DEFAULT_FEED})")
    f.add_argument("--min-mag", dest="min_mag", type=float, default=None,
                   help="Mindestmagnitude → fdsnws Query")
    f.add_argument("--limit", type=int, default=None, help="max. Ereignisse (Query)")
    f.add_argument("--geojson", default=None, help="Ausgabepfad .geojson; sonst Vorschau")

    a = ap.parse_args(argv)
    {"search": _cmd_search, "fetch": _cmd_fetch}[a.cmd](a)


if __name__ == "__main__":
    main()
