"""오픈데이터 포털 어댑터 — 포털 불문(piveau · CKAN) 데이터셋 검색 + CSV URL 해석.

세션에서 실제로 검증한 포털만 넣는다(환각 금지):
  - piveau  : opendata.cloud.wiesbaden.de (hub-search + store, CORS-open·무키)  ✅ 검증됨
  - ckan    : opendata.hessen.de (1497 datasets) · www.govdata.de/ckan (10k+, 전국)  ✅ 검증됨
  - Frankfurt(offenedaten.frankfurt.de)는 CKAN action API가 404 → 미지원(구성이 다름).

새 포털은 아래 PORTALS 에 어댑터 인스턴스를 추가하면 fetch/run 이 그대로 쓴다.
"""
import json
import ssl
import urllib.parse
import urllib.request

_CTX = ssl.create_default_context()
_UA = "hackathon-kit/0.1 (civic-tech practice; +https://opendata.cloud.wiesbaden.de)"


def _get(url, timeout=25):
    req = urllib.request.Request(url, headers={"User-Agent": _UA})
    with urllib.request.urlopen(req, timeout=timeout, context=_CTX) as r:
        return r.read()


def _first_url(u):
    """access_url 이 리스트로 오는 포털(piveau) 대응 — 첫 URL 반환."""
    if isinstance(u, list):
        return u[0] if u else None
    return u


class PiveauPortal:
    """piveau hub (Wiesbaden). search/search 로 목록, distribution.access_url 로 CSV."""

    kind = "piveau"

    def __init__(self, key, base, label):
        self.key, self.base, self.label = key, base.rstrip("/"), label

    def search(self, query=None, limit=20):
        params = {"filters": "dataset", "limit": str(limit), "page": "0"}
        if query:
            params["q"] = query
        url = f"{self.base}/api/hub/search/search?" + urllib.parse.urlencode(params)
        data = json.loads(_get(url))
        results = data.get("result", {}).get("results", []) or []
        out = []
        for r in results:
            t = r.get("title") or {}
            title = (t.get("de") or t.get("en")) if isinstance(t, dict) else t
            dists = r.get("distributions", []) or []
            csv_urls = []
            for d in dists:
                if ((d.get("format") or {}).get("id") or "").upper() == "CSV":
                    u = _first_url(d.get("access_url") or d.get("download_url"))
                    if u:
                        csv_urls.append(u)
            out.append({
                "portal": self.key,
                "id": r.get("id"),
                "title": title or r.get("id"),
                "formats": sorted({((d.get("format") or {}).get("id") or "?").upper() for d in dists}),
                "csv_urls": csv_urls,
            })
        return out


class CkanPortal:
    """CKAN action API (Hessen · GovData). package_search + resource.url."""

    kind = "ckan"

    def __init__(self, key, base, label):
        self.key, self.base, self.label = key, base.rstrip("/"), label

    def search(self, query=None, limit=20):
        params = {"rows": str(limit), "fq": "res_format:CSV"}
        if query:
            params["q"] = query
        url = f"{self.base}/api/3/action/package_search?" + urllib.parse.urlencode(params)
        data = json.loads(_get(url))
        results = data.get("result", {}).get("results", []) or []
        out = []
        for r in results:
            csv_urls = [
                res.get("url") for res in r.get("resources", []) or []
                if (res.get("format") or "").upper() == "CSV" and res.get("url")
            ]
            out.append({
                "portal": self.key,
                "id": r.get("name") or r.get("id"),
                "title": r.get("title") or r.get("name"),
                "formats": sorted({(res.get("format") or "?").upper() for res in r.get("resources", []) or []}),
                "csv_urls": csv_urls,
            })
        return out


# 검증된 포털만 등록. 기본 = wiesbaden.
PORTALS = {
    "wiesbaden": PiveauPortal("wiesbaden", "https://opendata.cloud.wiesbaden.de", "Wiesbaden (piveau)"),
    "hessen":    CkanPortal("hessen", "https://opendata.hessen.de", "Hessen (CKAN)"),
    "govdata":   CkanPortal("govdata", "https://www.govdata.de/ckan", "GovData DE (CKAN)"),
}
DEFAULT_PORTAL = "wiesbaden"


def get_portal(key):
    if key not in PORTALS:
        raise SystemExit(
            f"Unbekanntes Portal '{key}'. Verfügbar: {', '.join(PORTALS)}."
        )
    return PORTALS[key]
