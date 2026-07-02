#!/usr/bin/env python3
"""DWD OpenData 커넥터 — 파일서버(디렉토리 인덱스) 브라우저 + 다운로드.

DWD (Deutscher Wetterdienst) 의 오픈데이터는 REST/CKAN API 가 아니라
**정적 파일서버**다: https://opendata.dwd.de/ 아래로 nginx autoindex HTML 이
디렉토리마다 `<pre>` 블록 안에 `<a href="…">…</a>  DATE  SIZE` 줄로 나열된다.
디렉토리는 href 가 '/' 로 끝나고 크기가 '-', 파일은 크기가 정수 바이트다.

이 커넥터는 그 인덱스 HTML 을 표준 라이브러리만으로 파싱해 목록을 만들고,
개별 파일을 로컬로 내려받는다. (무거운 GDAL/래스터 회피 — 기후 텍스트/ZIP 중심.)

세션에서 실검증한 엔드포인트(환각 금지):
  climate_environment/CDC/observations_germany/climate/monthly/kl/{recent,historical}/
  → nginx autoindex, `<a href>` + DATE + SIZE. 디렉토리는 SIZE='-'.  ✅ 검증됨

표준 인터페이스(portals.py 어댑터와 정합):
  search(query=None, limit=…) -> list[dict]
      각 dict: {portal, id, title, kind('file'|'dir'), url, size, mtime, csv_urls}
  fetch(path_or_url, dest=None) -> (local_path, meta)   # 단일 파일 다운로드
  listdir(rel="") -> list[dict]                         # 한 디렉토리 원시 나열

CLI:
  python connectors/dwd.py list  [--path <rel_or_url>] [--q kl] [--limit 40]
  python connectors/dwd.py get   --url <file_url> [--dest <path>]

의존성 0(표준 라이브러리만). requests 도 허용되나 리포 하우스스타일(stdlib)을 따른다.
"""
import argparse
import html as _htmlmod
import json
import os
import re
import ssl
import sys
import urllib.parse
import urllib.request

BASE = "https://opendata.dwd.de/"
_CTX = ssl.create_default_context()
_UA = "hackathon-kit/0.1 (civic-tech practice; DWD opendata)"

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(os.path.dirname(HERE), "data", "cache")

# nginx autoindex 한 줄:  <a href="NAME">TEXT</a>  DD-Mon-YYYY HH:MM:SS   SIZE(또는 '-')
# 디렉토리는 href 가 '/' 로 끝나고 SIZE 가 '-'; 파일은 SIZE 가 정수 바이트.
_ROW = re.compile(
    r'<a href="(?P<href>[^"?][^"]*)">[^<]*</a>\s*'
    r'(?P<mtime>\d{2}-[A-Za-z]{3}-\d{4}\s+\d{2}:\d{2}:\d{2})?\s*'
    r'(?P<size>-|\d+)?'
)

# 표(табличную) 형태 autoindex 폴백: 순수 <a href> 만 있는 경우(날짜/크기 열 없음).
_ANY_HREF = re.compile(r'<a href="(?P<href>[^"?][^"]*)">')


def _get(url, timeout=30):
    req = urllib.request.Request(url, headers={"User-Agent": _UA})
    with urllib.request.urlopen(req, timeout=timeout, context=_CTX) as r:
        return r.read()


def _abs_url(path_or_url):
    """상대 경로('climate_environment/…')든 절대 URL 이든 opendata.dwd.de 기준 절대 URL 로.

    보안: 최종 호스트가 opendata.dwd.de 가 아니면 거부(외부 URL 로의 오·남용 방지).
    """
    if path_or_url.startswith(("http://", "https://")):
        url = path_or_url
    else:
        url = urllib.parse.urljoin(BASE, path_or_url.lstrip("/"))
    host = (urllib.parse.urlparse(url).hostname or "").lower()
    if host != "opendata.dwd.de":
        raise ValueError(
            f"DWD-Konnektor akzeptiert nur opendata.dwd.de, nicht {host!r}. URL={url!r}"
        )
    return url


def _is_dir_url(url):
    return urllib.parse.urlparse(url).path.endswith("/")


def listdir(rel=""):
    """한 디렉토리 인덱스를 나열해 엔트리 리스트 반환(정렬: 디렉토리 먼저, 이름순).

    각 엔트리: {name, kind('file'|'dir'), url, size(int|None), mtime(str|None)}
    '../' 상위 링크와 쿼리형 정렬 링크(?C=…)는 제외.
    """
    url = _abs_url(rel or "")
    if not _is_dir_url(url):
        url += "/"
    raw = _get(url).decode("utf-8", "replace")

    seen, entries = set(), []
    for m in _ROW.finditer(raw):
        href = _htmlmod.unescape(m.group("href"))
        if href in ("../", "./") or href.startswith(("/", "?", "#")):
            continue
        if href in seen:
            continue
        seen.add(href)
        child = urllib.parse.urljoin(url, href)
        is_dir = href.endswith("/")
        size_s = m.group("size")
        size = int(size_s) if (size_s and size_s.isdigit()) else None
        entries.append({
            "name": href.rstrip("/"),
            "kind": "dir" if is_dir else "file",
            "url": child,
            "size": size,
            "mtime": (m.group("mtime") or None),
        })

    # 폴백: _ROW 가 하나도 못 잡았지만 순수 href 는 있는 표형 인덱스 대응.
    if not entries:
        for m in _ANY_HREF.finditer(raw):
            href = _htmlmod.unescape(m.group("href"))
            if href in ("../", "./") or href.startswith(("/", "?", "#")) or href in seen:
                continue
            seen.add(href)
            entries.append({
                "name": href.rstrip("/"),
                "kind": "dir" if href.endswith("/") else "file",
                "url": urllib.parse.urljoin(url, href),
                "size": None,
                "mtime": None,
            })

    entries.sort(key=lambda e: (e["kind"] != "dir", e["name"].lower()))
    return entries


def search(query=None, limit=40, path=""):
    """디렉토리 인덱스를 portals.py 어댑터와 같은 형태의 목록으로 반환.

    query 는 파일/디렉토리 이름에 대한 대소문자 무시 부분일치 필터.
    CSV(또는 CSV 를 담은 ZIP)로 보이는 항목은 csv_urls 에 담아 fetch 파이프라인 호환.
    """
    entries = listdir(path)
    if query:
        q = query.lower()
        entries = [e for e in entries if q in e["name"].lower()]
    entries = entries[:limit]

    out = []
    for e in entries:
        name = e["name"]
        low = name.lower()
        csv_urls = [e["url"]] if (e["kind"] == "file" and low.endswith((".csv", ".txt", ".zip"))) else []
        ext = name.rsplit(".", 1)[-1].upper() if ("." in name and e["kind"] == "file") else ("DIR" if e["kind"] == "dir" else "?")
        out.append({
            "portal": "dwd",
            "id": e["url"],
            "title": name,
            "kind": e["kind"],
            "url": e["url"],
            "size": e["size"],
            "mtime": e["mtime"],
            "formats": [ext],
            "csv_urls": csv_urls,
        })
    return out


def fetch(path_or_url, dest=None, timeout=60):
    """단일 DWD 파일을 로컬로 내려받아 (local_path, meta) 반환.

    디렉토리 URL 이면 거부(파일만). dest 미지정 시 data/cache 로.
    """
    url = _abs_url(path_or_url)
    if _is_dir_url(url):
        raise ValueError(f"'{url}' ist ein Verzeichnis, keine Datei. Erst search()/listdir().")
    if dest is None:
        os.makedirs(CACHE, exist_ok=True)
        base = os.path.basename(urllib.parse.urlparse(url).path) or "dwd_download"
        base = "".join(c if (c.isalnum() or c in "-_.") else "_" for c in base)[:80]
        dest = os.path.join(CACHE, base)
    data = _get(url, timeout=timeout)
    if not data:
        raise IOError(f"leere Antwort von {url!r}")
    with open(dest, "wb") as f:
        f.write(data)
    meta = {"source": "dwd", "url": url, "title": os.path.basename(dest),
            "bytes": len(data), "portal": "dwd"}
    return dest, meta


def _cmd_list(a):
    hits = search(query=a.q, limit=a.limit, path=a.path or "")
    where = a.path or "(root)"
    print(f"[DWD] {where} — {len(hits)} Einträge" + (f" für {a.q!r}" if a.q else "") + ":")
    for h in hits:
        mark = "DIR " if h["kind"] == "dir" else "FILE"
        size = f"{h['size']:>12,} B" if h["size"] is not None else " " * 14
        print(f"  {mark} {size}  {h['title']}")


def _cmd_get(a):
    path, meta = fetch(a.url, dest=a.dest)
    print(f"✓ {meta['title']}  →  {path}  ({meta['bytes']:,} B)")
    print(f"  meta: {json.dumps(meta, ensure_ascii=False)}")


def main(argv=None):
    ap = argparse.ArgumentParser(description="DWD OpenData Konnektor (Dateiserver)")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sl = sub.add_parser("list", help="Verzeichnis-Index auflisten")
    sl.add_argument("--path", default="", help="Rel-Pfad oder URL (leer=Wurzel)")
    sl.add_argument("--q", default=None, help="Namensfilter (Teilstring)")
    sl.add_argument("--limit", type=int, default=40)
    sg = sub.add_parser("get", help="Eine Datei herunterladen")
    sg.add_argument("--url", required=True, help="Datei-URL oder Rel-Pfad")
    sg.add_argument("--dest", default=None, help="Zielpfad (Default: data/cache/)")
    a = ap.parse_args(argv)
    (_cmd_list if a.cmd == "list" else _cmd_get)(a)


if __name__ == "__main__":
    main()
