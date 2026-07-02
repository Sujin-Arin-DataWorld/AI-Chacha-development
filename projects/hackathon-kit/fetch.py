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
import ipaddress
import json
import os
import socket
import ssl
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

from portals import DEFAULT_PORTAL, PORTALS, get_portal

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, "data", "cache")
SAMPLE = os.path.join(HERE, "data", "sample")
_CTX = ssl.create_default_context()
_UA = "hackathon-kit/0.1 (civic-tech practice)"

# 외부 오픈데이터만 허용. file:/ftp:/data: 등은 로컬파일 유출·SSRF 벡터라 거부.
_ALLOWED_SCHEMES = {"http", "https"}
_BLOCKED_HOSTNAMES = {"localhost", "localhost.localdomain", "ip6-localhost", "ip6-loopback"}


class UrlNotAllowed(ValueError):
    """SSRF/로컬파일 방어에 걸린 URL. (사설/루프백/링크로컬 IP·비허용 scheme 등)"""


def _ip_is_blocked(ip_str):
    """사설·루프백·링크로컬·예약·멀티캐스트·미지정 주소면 True(=차단)."""
    try:
        ip = ipaddress.ip_address(ip_str)
    except ValueError:
        return True  # 파싱 불가 → 안전측(차단)
    # IPv4-mapped IPv6 (::ffff:127.0.0.1 등)는 내부 IPv4로 환원해 재판정.
    if getattr(ip, "ipv4_mapped", None) is not None:
        ip = ip.ipv4_mapped
    return (
        ip.is_private or ip.is_loopback or ip.is_link_local
        or ip.is_reserved or ip.is_multicast or ip.is_unspecified
    )


def _validate_url(url):
    """SSRF/로컬파일 방어. 통과하면 (scheme, host) 반환, 아니면 UrlNotAllowed.

    검사:
      1) scheme ∈ {http, https}  (file:/ftp:/data: 등 거부)
      2) 호스트명이 localhost 계열이면 거부
      3) getaddrinfo 로 실제 해석된 모든 IP 가 공인(公認)인지 확인.
         하나라도 사설/루프백/링크로컬/예약이면 거부 (DNS rebinding·직접 IP 모두 차단)
    """
    parsed = urllib.parse.urlparse(url)
    scheme = (parsed.scheme or "").lower()
    if scheme not in _ALLOWED_SCHEMES:
        raise UrlNotAllowed(
            f"Schema '{scheme or '(leer)'}' nicht erlaubt (nur http/https). URL={url!r}"
        )
    host = parsed.hostname
    if not host:
        raise UrlNotAllowed(f"Kein Hostname in URL={url!r}")
    if host.lower() in _BLOCKED_HOSTNAMES:
        raise UrlNotAllowed(f"Loopback-Hostname '{host}' blockiert. URL={url!r}")

    # 호스트가 이미 IP 리터럴이면 직접, 아니면 DNS 해석해 모든 A/AAAA 를 검사.
    try:
        infos = socket.getaddrinfo(host, parsed.port or (443 if scheme == "https" else 80),
                                   proto=socket.IPPROTO_TCP)
    except socket.gaierror as e:
        raise UrlNotAllowed(f"Hostname '{host}' nicht auflösbar ({e}). URL={url!r}")
    resolved = {sa[0] for (*_, sa) in infos}
    if not resolved:
        raise UrlNotAllowed(f"Keine IP für '{host}'. URL={url!r}")
    for ip_str in resolved:
        if _ip_is_blocked(ip_str):
            raise UrlNotAllowed(
                f"Host '{host}' löst auf gesperrte Adresse {ip_str} auf "
                f"(privat/loopback/link-local). URL={url!r}"
            )
    return scheme, host


class _SafeRedirectHandler(urllib.request.HTTPRedirectHandler):
    """리다이렉트 목적지도 재검증. HTTPS→HTTP 다운그레이드 및 사설 IP 로의 우회 차단."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        # 원 요청이 https 였는데 새 URL 이 http 면 다운그레이드 → 거부.
        old_scheme = (urllib.parse.urlparse(req.full_url).scheme or "").lower()
        new_scheme = (urllib.parse.urlparse(newurl).scheme or "").lower()
        if old_scheme == "https" and new_scheme != "https":
            raise UrlNotAllowed(
                f"Redirect-Downgrade HTTPS→{new_scheme or '(leer)'} blockiert: {newurl!r}"
            )
        # 새 목적지 자체를 scheme·IP 재검증.
        _validate_url(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


# 방어 리다이렉트 핸들러 + 기존 TLS 컨텍스트를 붙인 전용 opener (전역 상태 오염 없음).
_OPENER = urllib.request.build_opener(
    _SafeRedirectHandler,
    urllib.request.HTTPSHandler(context=_CTX),
)


def _download(url, dest, retries=3, timeout=30):
    """URL → dest. 지수 백오프 재시도. 마지막 예외는 올린다.

    진입부에서 SSRF/로컬파일 방어(_validate_url). 리다이렉트는 _SafeRedirectHandler
    가 매 홉 재검증. UrlNotAllowed 는 재시도 없이 즉시 올린다(설정 오류/공격이지 네트워크 문제 아님).
    """
    _validate_url(url)
    last = None
    for i in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": _UA})
            with _OPENER.open(req, timeout=timeout) as r:
                data = r.read()
            if not data:
                raise IOError("leere Antwort")
            with open(dest, "wb") as f:
                f.write(data)
            return dest
        except UrlNotAllowed:
            raise  # 보안 거부는 재시도 안 함(공격/설정오류이지 일시적 네트워크 오류 아님).
        except urllib.error.HTTPError as e:
            # HTTPRedirectHandler 가 UrlNotAllowed 를 HTTPError 로 감싸 올릴 수 있음 → 원인 복원.
            if isinstance(e.__cause__, UrlNotAllowed) or isinstance(getattr(e, "reason", None), UrlNotAllowed):
                raise (e.__cause__ if isinstance(e.__cause__, UrlNotAllowed) else e.reason)
            last = e
            wait = 2 ** i
            print(f"  ↻ Versuch {i+1}/{retries} fehlgeschlagen ({type(e).__name__}); warte {wait}s …",
                  file=sys.stderr)
            if i < retries - 1:
                time.sleep(wait)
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
