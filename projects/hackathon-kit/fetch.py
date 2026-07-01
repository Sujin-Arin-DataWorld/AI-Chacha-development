#!/usr/bin/env python3
"""fetch — 오픈데이터 포털에서 데이터셋 목록/CSV 를 가져와 디스크 캐시.

의존성 0(표준 라이브러리만). 방어적: 타임아웃·재시도·캐시·오프라인 폴백.

CLI:
  python fetch.py list  [--portal wiesbaden] [--q Bevölkerung] [--limit 20]
  python fetch.py get   [--portal wiesbaden] [--q Bevölkerung]      # 첫 CSV 매치를 캐시로
  python fetch.py get   --url <csv_url>                             # 직접 URL
  python fetch.py get   --offline                                    # 번들 샘플 사용

import 용:
  from fetch import fetch_csv
  path, meta = fetch_csv(portal="wiesbaden", query="Bevölkerung")
"""
import argparse
import hashlib
import json
import os
import ssl
import sys
import time
import urllib.request

from portals import DEFAULT_PORTAL, PORTALS, get_portal

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, "data", "cache")
SAMPLE = os.path.join(HERE, "data", "sample")
_CTX = ssl.create_default_context()
_UA = "hackathon-kit/0.1 (civic-tech practice)"


def _download(url, dest, retries=3, timeout=30):
    """URL → dest. 지수 백오프 재시도. 마지막 예외는 올린다."""
    last = None
    for i in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": _UA})
            with urllib.request.urlopen(req, timeout=timeout, context=_CTX) as r:
                data = r.read()
            if not data:
                raise IOError("leere Antwort")
            with open(dest, "wb") as f:
                f.write(data)
            return dest
        except Exception as e:  # noqa: BLE001 — 네트워크 견고성용 광범위 캐치
            last = e
            wait = 2 ** i
            print(f"  ↻ Versuch {i+1}/{retries} fehlgeschlagen ({type(e).__name__}); warte {wait}s …",
                  file=sys.stderr)
            if i < retries - 1:
                time.sleep(wait)
    raise last


def _cache_name(url):
    h = hashlib.sha1(url.encode("utf-8")).hexdigest()[:10]
    base = url.rstrip("/").split("/")[-1] or "dataset"
    base = "".join(c if (c.isalnum() or c in "-_.") else "_" for c in base)[:40]
    return f"{base}__{h}.csv"


def offline_sample():
    """번들 샘플 CSV 경로 + 메타. 네트워크 없을 때(해커톤장 와이파이 대비)."""
    csvs = [f for f in sorted(os.listdir(SAMPLE)) if f.endswith(".csv")] if os.path.isdir(SAMPLE) else []
    if not csvs:
        raise SystemExit("Kein Offline-Sample in data/sample/ vorhanden.")
    path = os.path.join(SAMPLE, csvs[0])
    meta = {"source": "offline-sample", "title": csvs[0], "url": None, "portal": None}
    mpath = os.path.join(SAMPLE, csvs[0].replace(".csv", ".meta.json"))
    if os.path.exists(mpath):
        meta.update(json.load(open(mpath, encoding="utf-8")))
    return path, meta


def fetch_csv(portal=DEFAULT_PORTAL, query=None, url=None, offline=False, use_cache=True):
    """CSV 하나를 확보해 (로컬경로, meta) 반환.

    우선순위: offline → 직접 url → 포털 검색 첫 CSV.
    실패(네트워크 등) 시 번들 샘플로 폴백하고 meta['fallback']=True 표시.
    """
    os.makedirs(CACHE, exist_ok=True)
    if offline:
        return offline_sample()

    try:
        if url:
            dest = os.path.join(CACHE, _cache_name(url))
            if not (use_cache and os.path.exists(dest)):
                print(f"↓ Lade {url}")
                _download(url, dest)
            return dest, {"source": "url", "title": os.path.basename(dest), "url": url, "portal": None}

        p = get_portal(portal)
        hits = p.search(query=query, limit=20)
        with_csv = [h for h in hits if h.get("csv_urls")]
        if not with_csv:
            raise SystemExit(
                f"Keine CSV-Distribution gefunden (Portal {portal}, q={query!r}). "
                f"{len(hits)} Treffer, aber ohne CSV. Anderen Suchbegriff versuchen."
            )
        chosen = with_csv[0]
        csv_url = chosen["csv_urls"][0]
        dest = os.path.join(CACHE, _cache_name(csv_url))
        if not (use_cache and os.path.exists(dest)):
            print(f"↓ [{p.label}] {chosen['title']}\n  {csv_url}")
            _download(csv_url, dest)
        else:
            print(f"✓ Cache-Treffer: {os.path.basename(dest)}")
        return dest, {"source": "portal", "title": chosen["title"], "url": csv_url,
                      "portal": portal, "dataset_id": chosen["id"]}

    except SystemExit:
        raise
    except Exception as e:  # noqa: BLE001
        print(f"⚠ Netzwerkfehler ({type(e).__name__}: {e}). Falle auf Offline-Sample zurück.",
              file=sys.stderr)
        path, meta = offline_sample()
        meta["fallback"] = True
        return path, meta


def _cmd_list(a):
    p = get_portal(a.portal)
    hits = p.search(query=a.q, limit=a.limit)
    print(f"[{p.label}] {len(hits)} Treffer" + (f" für {a.q!r}" if a.q else "") + ":")
    for h in hits:
        mark = "CSV" if h.get("csv_urls") else "   "
        print(f"  {mark}  {str(h['title'])[:60]:60}  fmt={','.join(h['formats'])}")


def _cmd_get(a):
    path, meta = fetch_csv(portal=a.portal, query=a.q, url=a.url, offline=a.offline)
    size = os.path.getsize(path)
    print(f"✓ {meta.get('title')}  →  {os.path.relpath(path, HERE)}  ({size:,} B)")
    print(f"  meta: {json.dumps(meta, ensure_ascii=False)}")


def main(argv=None):
    ap = argparse.ArgumentParser(description="오픈데이터 fetch (포털 불문)")
    sub = ap.add_subparsers(dest="cmd", required=True)
    common = dict()
    for name in ("list", "get"):
        s = sub.add_parser(name)
        s.add_argument("--portal", default=DEFAULT_PORTAL, choices=list(PORTALS))
        s.add_argument("--q", default=None, help="검색어")
        if name == "list":
            s.add_argument("--limit", type=int, default=20)
        else:
            s.add_argument("--url", default=None, help="직접 CSV URL")
            s.add_argument("--offline", action="store_true", help="번들 샘플 사용")
    a = ap.parse_args(argv)
    (_cmd_list if a.cmd == "list" else _cmd_get)(a)


if __name__ == "__main__":
    main()
