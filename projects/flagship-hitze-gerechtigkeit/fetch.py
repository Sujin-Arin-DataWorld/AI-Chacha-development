#!/usr/bin/env python3
"""fetch — HitzeGerechtigkeit 원천 3종을 실 네트워크에서 확보(환각 금지).

이 플래그십은 **한 도시(Herne, NRW)** 를 end-to-end 로 다룬다. 세 소스 모두
2026-07-02 에 실제 호출로 검증했다(응답 구조·행수를 아래 주석에 고정).

  A) 행정경계 — OSM Overpass: Herne Stadtbezirke(admin_level=9, 4건).
     relation 의 outer way 지오메트리를 받아 폴리곤으로 조립. Stand=OSM(라이브).
  B) 열노출  — Herne GeoServer WFS(Klimafolgenanpassungskonzept 2019):
       zone1 = "sehr hohe Hitzebelastung und -betroffenheit"  (매우 높은 열부담)
       zone2 = "Hitzebelastung, durchschnittliche Betroffenheit"
       zone4 = "stadtklimarelevante Grün- und Freiräume"      (냉각 완화지)
     WFS 1.1.0 GetFeature outputFormat=application/json, 좌표는 이미 EPSG:4326.
       실측 feature 수: zone1=4357 · zone2=6229 · zone4=3982.
  C) 취약성 — Eurostat demo_r_pjangrp3, geo=DEA56(Herne NUTS3), sex=T.
     연령밴드 합으로 65+ 비율 산출. 실측(2025): TOTAL=314,167 · 65+=78,569 ≈ 25.0 %.
     Source=ESTAT, Stand(updated)=2026-06-11.

정직성(독일 공공통계):
  - Eurostat 는 **도시 전체 1개 값**만 준다(하위 지역 고령자 지오메트리 없음).
    따라서 대시보드의 Bezirk 별 '취약성'은 도시 전체 65+ 비율을 상수로 쓰되,
    공간 신호는 열부담 주거지 커버리지에서 온다. 이 점을 out/*.json·대시보드에 표기.
  - 모든 산출물에 출처·Stand 를 담는다. 인과 주장 금지.

의존성: requests(있으면) 또는 표준 urllib 폴백. 무거운 GDAL/래스터 미사용.

CLI:
  python fetch.py                 # 세 소스 모두 캐시로 확보 + 요약
  python fetch.py --refresh       # 캐시 무시하고 재다운로드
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

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, "data", "cache")
_CTX = ssl.create_default_context()
_UA = "flagship-hitze-gerechtigkeit/0.1 (civic-tech practice; NUTS3 Herne)"

# ── 검증된 엔드포인트(라이브 확인 2026-07-02) ────────────────────────────────
HERNE_WFS = "https://geodaten.herne.de/geoserver/klima/klimaanpassung"
HITZE_LAYERS = {
    # typeName : (역할, 사람이 읽는 라벨)
    "zone1": ("heat_very_high", "Sehr hohe Hitzebelastung und -betroffenheit"),
    "zone2": ("heat", "Hitzebelastung, durchschnittliche Betroffenheit"),
    "zone4": ("cooling", "Stadtklimarelevante Grün- und Freiräume"),
}
EUROSTAT_BASE = "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data"
EUROSTAT_CODE = "demo_r_pjangrp3"
HERNE_NUTS3 = "DEA56"
# Overpass 는 간헐 504/429 → 미러 폴백. kumi 미러가 세션에서 안정적이었다.
OVERPASS_ENDPOINTS = (
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass-api.de/api/interpreter",
)
# 65+ = 다음 밴드 합(demo_r_pjangrp3 는 5세 밴드; Y_GE65 코드는 없음).
AGE_BANDS_65PLUS = ("Y65-69", "Y70-74", "Y75-79", "Y80-84", "Y_GE85")


# ── HTTP 헬퍼(방어적: 타임아웃·지수백오프) ──────────────────────────────────
def _http(url, data=None, timeout=90, retries=3):
    last = None
    for i in range(retries):
        try:
            req = urllib.request.Request(url, data=data, headers={"User-Agent": _UA})
            with urllib.request.urlopen(req, timeout=timeout, context=_CTX) as r:
                return r.read()
        except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError, OSError) as e:
            last = e
            code = getattr(e, "code", type(e).__name__)
            wait = 2 ** i + 1
            print(f"  ↻ Versuch {i+1}/{retries} (HTTP/Fehler {code}); warte {wait}s …",
                  file=sys.stderr)
            if i < retries - 1:
                time.sleep(wait)
    raise last


def _cache_path(name):
    os.makedirs(CACHE, exist_ok=True)
    return os.path.join(CACHE, name)


def _load_cached(name):
    p = _cache_path(name)
    if os.path.exists(p):
        with open(p, "r", encoding="utf-8") as f:
            return json.load(f)
    return None


def _save(name, obj):
    p = _cache_path(name)
    with open(p, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False)
    return p


# ── A) 행정경계: OSM Overpass ────────────────────────────────────────────────
def fetch_bezirke(refresh=False):
    """Herne Stadtbezirke(admin_level=9) → GeoJSON FeatureCollection(EPSG:4326).

    relation 의 outer way 지오메트리를 이어 폴리곤(가능하면 닫힌 링)으로 조립.
    반환: (geojson_dict, meta). meta['source']='OSM Overpass'.
    """
    cache = "bezirke_herne.geojson"
    if not refresh:
        c = _load_cached(cache)
        if c:
            print(f"✓ Cache: {cache} ({len(c['features'])} Bezirke)")
            return c, {"source": "OSM Overpass (cache)", "stand": "OSM live",
                       "n": len(c["features"])}

    query = (
        '[out:json][timeout:120];'
        'area["name"="Herne"]["admin_level"="6"]->.h;'
        'relation["admin_level"="9"](area.h);'
        'out geom;'
    )
    data = urllib.parse.urlencode({"data": query}).encode()
    doc = None
    for ep in OVERPASS_ENDPOINTS:
        try:
            print(f"↓ Overpass Stadtbezirke … ({ep.split('//')[1].split('/')[0]})")
            doc = json.loads(_http(ep, data=data, timeout=125, retries=2))
            if doc.get("elements"):
                break
        except Exception as e:  # noqa: BLE001 — 미러 폴백
            print(f"  ⚠ {ep} fehlgeschlagen: {type(e).__name__}", file=sys.stderr)
    if not doc or not doc.get("elements"):
        raise SystemExit("Overpass lieferte keine Stadtbezirke — später erneut versuchen "
                         "(Server 429/504). Diese Quelle ist Pflicht für den Join.")

    feats = []
    for el in doc["elements"]:
        if el.get("type") != "relation":
            continue
        name = (el.get("tags") or {}).get("name")
        rings = _assemble_rings(el.get("members") or [])
        if not rings:
            continue
        # GeoJSON Polygon coordinates = [outer_ring, hole?, …]; hier ein Ring pro Polygon.
        # Mehrere getrennte Ringe → MultiPolygon (jeder Ring ein eigenes Polygon).
        geom = ({"type": "Polygon", "coordinates": [rings[0]]} if len(rings) == 1
                else {"type": "MultiPolygon", "coordinates": [[r] for r in rings]})
        feats.append({"type": "Feature",
                      "properties": {"name": name, "admin_level": 9},
                      "geometry": geom})
    gj = {"type": "FeatureCollection", "features": feats}
    _save(cache, gj)
    print(f"   → {len(feats)} Stadtbezirke: {', '.join(f['properties']['name'] for f in feats)}")
    return gj, {"source": "OpenStreetMap via Overpass", "stand": "OSM live (Abruf heute)",
                "n": len(feats)}


def _assemble_rings(members):
    """outer way 세그먼트들을 끝점 매칭으로 이어 닫힌 링 리스트로.

    Overpass 'out geom' 은 way 마다 geometry=[{lat,lon},…] 를 준다. 방향이
    제각각이라 끝점을 맞춰 체이닝한다. 완벽한 위상보정은 아니지만(§0 정직) 시각화·
    면적비 계산엔 충분. shapely 가 이후 buffer(0)/make_valid 로 보정.
    """
    segs = []
    for m in members:
        if m.get("type") != "way" or m.get("role") not in (None, "", "outer"):
            continue
        g = m.get("geometry")
        if not g:
            continue
        segs.append([(pt["lon"], pt["lat"]) for pt in g])
    rings = []
    while segs:
        chain = segs.pop(0)
        changed = True
        while changed and segs:
            changed = False
            for i, s in enumerate(segs):
                if _close(chain[-1], s[0]):
                    chain += s[1:]; segs.pop(i); changed = True; break
                if _close(chain[-1], s[-1]):
                    chain += list(reversed(s))[1:]; segs.pop(i); changed = True; break
                if _close(chain[0], s[-1]):
                    chain = s[:-1] + chain; segs.pop(i); changed = True; break
                if _close(chain[0], s[0]):
                    chain = list(reversed(s))[:-1] + chain; segs.pop(i); changed = True; break
        if len(chain) >= 4:
            if not _close(chain[0], chain[-1]):
                chain.append(chain[0])  # 링 강제 닫기
            rings.append([list(p) for p in chain])
    return rings


def _close(a, b, tol=1e-7):
    return abs(a[0] - b[0]) <= tol and abs(a[1] - b[1]) <= tol


# ── B) 열노출: Herne WFS ─────────────────────────────────────────────────────
def fetch_hitze(refresh=False):
    """Klimafolgenanpassungskonzept zone1/zone2/zone4 → dict[role] = GeoJSON.

    반환: (layers, meta). layers[role] = FeatureCollection(EPSG:4326).
    """
    layers, counts = {}, {}
    for typ, (role, label) in HITZE_LAYERS.items():
        cache = f"hitze_{typ}.geojson"
        gj = None if refresh else _load_cached(cache)
        if gj is None:
            params = {"SERVICE": "WFS", "VERSION": "1.1.0", "REQUEST": "GetFeature",
                      "typeName": typ, "outputFormat": "application/json"}
            url = HERNE_WFS + "?" + urllib.parse.urlencode(params)
            print(f"↓ WFS {typ} ({label[:40]}) …")
            gj = json.loads(_http(url, timeout=120, retries=3))
            _save(cache, gj)
        else:
            print(f"✓ Cache: {cache}")
        for f in gj.get("features", []):
            f.setdefault("properties", {})["_role"] = role
            f["properties"]["_zone_label"] = label
        layers[role] = gj
        counts[role] = len(gj.get("features", []))
        print(f"   → {role}: {counts[role]} Features")
    meta = {"source": "Stadt Herne — Klimafolgenanpassungskonzept (2019), GeoServer WFS",
            "stand": "2019 (Konzept); Abruf heute", "counts": counts,
            "url": HERNE_WFS}
    return layers, meta


# ── C) 취약성: Eurostat ──────────────────────────────────────────────────────
def fetch_population(refresh=False):
    """Eurostat demo_r_pjangrp3(DEA56) → 도시 전체 인구·65+·고령비율.

    반환: dict {geo, year, total, pop65plus, elderly_share_pct, source, stand, url}.
    """
    cache = "eurostat_dea56.json"
    if not refresh:
        c = _load_cached(cache)
        if c:
            print(f"✓ Cache: {cache} (65+={c['elderly_share_pct']:.1f} %)")
            return c

    url = (f"{EUROSTAT_BASE}/{EUROSTAT_CODE}"
           f"?geo={HERNE_NUTS3}&sex=T&format=JSON&lang=EN")
    print("↓ Eurostat demo_r_pjangrp3 (DEA56 Herne) …")
    doc = json.loads(_http(url, timeout=60, retries=3))
    ids, size = doc["id"], doc["size"]
    dim, values = doc["dimension"], doc["value"]
    age_idx = dim["age"]["category"]["index"]
    time_idx = dim["time"]["category"]["index"]

    strides = [1] * len(size)
    for i in range(len(size) - 2, -1, -1):
        strides[i] = strides[i + 1] * size[i + 1]
    latest = max(time_idx, key=lambda y: int(y))

    def val(age_code):
        if age_code not in age_idx:
            return None
        coord = {"age": age_idx[age_code], "time": time_idx[latest]}
        for name in ids:
            if name in ("age", "time"):
                continue
            coord[name] = min(dim[name]["category"]["index"].values())
        flat = sum(coord[ids[i]] * strides[i] for i in range(len(ids)))
        return values.get(str(flat))

    total = val("TOTAL")
    pop65 = sum(val(b) or 0 for b in AGE_BANDS_65PLUS)
    if not total:
        raise SystemExit("Eurostat: kein TOTAL-Wert — Code/Parameter prüfen.")
    out = {
        "geo": HERNE_NUTS3, "geo_label": "Herne (NUTS3)",
        "year": latest, "total": int(total), "pop65plus": int(pop65),
        "elderly_share_pct": round(pop65 / total * 100, 2),
        "source": doc.get("source") or "ESTAT",
        "source_label": doc.get("label"),
        "stand": doc.get("updated"),
        "url": url,
        "note": ("Stadtweiter Einzelwert (NUTS3). Keine sub-städtische Geometrie — "
                 "Bezirksverteilung im Dashboard ist illustrativ, s. analyze.py."),
    }
    _save(cache, out)
    print(f"   → {latest}: TOTAL={total:,} · 65+={pop65:,} · Anteil={out['elderly_share_pct']} %")
    return out


def fetch_all(refresh=False):
    print("① Stadtbezirke (OSM)")
    bez, bez_meta = fetch_bezirke(refresh)
    print("② Hitzezonen (Herne WFS)")
    hitze, hitze_meta = fetch_hitze(refresh)
    print("③ Bevölkerung 65+ (Eurostat)")
    pop = fetch_population(refresh)
    return {"bezirke": bez, "bezirke_meta": bez_meta,
            "hitze": hitze, "hitze_meta": hitze_meta, "pop": pop}


def main(argv=None):
    ap = argparse.ArgumentParser(description="HitzeGerechtigkeit — Quellen holen")
    ap.add_argument("--refresh", action="store_true", help="Cache ignorieren, neu laden")
    a = ap.parse_args(argv)
    b = fetch_all(refresh=a.refresh)
    print("\n✓ FETCH fertig:")
    print(f"  Bezirke   : {len(b['bezirke']['features'])}")
    print(f"  Hitzezonen: {b['hitze_meta']['counts']}")
    print(f"  65+ Anteil: {b['pop']['elderly_share_pct']} % (Stand {b['pop']['stand']})")


if __name__ == "__main__":
    main()
