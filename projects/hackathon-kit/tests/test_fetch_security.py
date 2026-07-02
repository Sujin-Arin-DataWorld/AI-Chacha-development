"""fetch.py SSRF/로컬파일 방어 테스트.

진단에서 확인된 취약(file://·사설IP 통과)이 막혔는지 검증한다.
표준 라이브러리만 사용(requests 불요). 실제 네트워크는 로컬 스텁 HTTP 서버로 대체.

실행:
  python3.12 -m pytest tests/test_fetch_security.py -v
"""
import http.server
import importlib.util
import os
import threading

import pytest

HERE = os.path.dirname(os.path.abspath(__file__))
KIT = os.path.dirname(HERE)


def _load_fetch():
    """fetch.py 를 파일 경로로 로드(패키지 설치 불요, portals.py 는 KIT 에 있음)."""
    import sys
    if KIT not in sys.path:
        sys.path.insert(0, KIT)  # portals import 용
    spec = importlib.util.spec_from_file_location("fetch_under_test", os.path.join(KIT, "fetch.py"))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


fetch = _load_fetch()


# ---------------------------------------------------------------------------
# 1) 비허용 scheme / 로컬파일
# ---------------------------------------------------------------------------
@pytest.mark.parametrize("url", [
    "file:///etc/passwd",
    "file://localhost/etc/passwd",
    "ftp://ftp.example.com/x.csv",
    "data:text/plain,hello",
    "gopher://example.com/",
    "//example.com/x.csv",          # scheme 없음
    "/etc/passwd",                  # 순수 로컬 경로
])
def test_disallowed_schemes_rejected(url):
    with pytest.raises(fetch.UrlNotAllowed):
        fetch._validate_url(url)


def test_file_scheme_rejected_at_download_entry(tmp_path):
    """_download 진입부에서도 file:// 이 막히는지(단순 _validate_url 직호출 외 통합 경로)."""
    dest = tmp_path / "out.csv"
    with pytest.raises(fetch.UrlNotAllowed):
        fetch._download("file:///etc/passwd", str(dest))
    assert not dest.exists(), "차단됐는데 파일이 생성됨(정보 유출)"


# ---------------------------------------------------------------------------
# 2) 사설 / 루프백 / 링크로컬 / localhost
# ---------------------------------------------------------------------------
@pytest.mark.parametrize("url", [
    "http://127.0.0.1/x.csv",
    "http://127.0.0.1:8080/admin",
    "https://localhost/secret",
    "http://10.0.0.5/x.csv",
    "http://10.255.255.255/x.csv",
    "http://172.16.0.1/x.csv",
    "http://172.31.255.255/x.csv",
    "http://192.168.1.1/x.csv",
    "http://169.254.169.254/latest/meta-data/",   # 클라우드 메타데이터 서비스
    "http://[::1]/x.csv",                          # IPv6 루프백
    "http://0.0.0.0/x.csv",                        # unspecified
])
def test_private_and_loopback_rejected(url):
    with pytest.raises(fetch.UrlNotAllowed):
        fetch._validate_url(url)


def test_127_0_0_1_rejected_at_download_entry(tmp_path):
    dest = tmp_path / "out.csv"
    with pytest.raises(fetch.UrlNotAllowed):
        fetch._download("http://127.0.0.1:9/x.csv", str(dest))
    assert not dest.exists()


@pytest.mark.parametrize("ip", [
    "127.0.0.1", "10.0.0.1", "172.16.5.5", "192.168.0.1",
    "169.254.1.1", "::1", "0.0.0.0", "224.0.0.1",  # 멀티캐스트
    "::ffff:127.0.0.1",                            # IPv4-mapped 루프백
])
def test_ip_is_blocked_true(ip):
    assert fetch._ip_is_blocked(ip) is True


@pytest.mark.parametrize("ip", ["8.8.8.8", "1.1.1.1", "93.184.216.34", "2606:2800:220:1:248:1893:25c8:1946"])
def test_ip_is_blocked_false_for_public(ip):
    assert fetch._ip_is_blocked(ip) is False


# ---------------------------------------------------------------------------
# 3) 정상 https 통과 (로컬 스텁 서버 + DNS/스킴 검증을 모킹으로 우회)
#    실제 공인 CSV 를 매번 받지 않도록: 검증은 통과시키고, 다운로드는 로컬 스텁에서.
# ---------------------------------------------------------------------------
class _StubHandler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        body = b"amt;jahr;wert\nWiesbaden;2024;42\n"
        self.send_response(200)
        self.send_header("Content-Type", "text/csv")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *a):
        pass


@pytest.fixture
def stub_server():
    srv = http.server.HTTPServer(("127.0.0.1", 0), _StubHandler)
    port = srv.server_address[1]
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    try:
        yield port
    finally:
        srv.shutdown()


def test_valid_https_passes(tmp_path, stub_server, monkeypatch):
    """공인 https 는 통과해 실제 바이트를 디스크에 쓴다.

    _validate_url 은 로컬 스텁을 향하지만(127.0.0.1) '공인 호스트로 보이도록'
    검증만 무해화한다(다운로드 자체는 로컬 스텁에서 실제 수행 → 기능 보존 확인).
    """
    port = stub_server
    url = f"http://127.0.0.1:{port}/data.csv"
    # _validate_url 을 통과시켜(정상 공인 URL 인 것처럼) 다운로드 경로가 살아있는지 본다.
    monkeypatch.setattr(fetch, "_validate_url", lambda u: ("http", "example.test"))
    # 리다이렉트 핸들러의 재검증도 무해화(스텁은 리다이렉트 안 하므로 실제론 미호출).
    dest = tmp_path / "data.csv"
    out = fetch._download(url, str(dest))
    assert out == str(dest)
    assert dest.exists()
    data = dest.read_bytes()
    assert data.startswith(b"amt;jahr;wert"), f"본문이 예상과 다름: {data!r}"


def test_public_hostname_resolves_and_passes(monkeypatch):
    """공인 IP 로 해석되는 호스트는 _validate_url 을 통과."""
    import socket

    def fake_getaddrinfo(host, port, *a, **k):
        # 공인 IP(93.184.216.34) 로 해석되는 척.
        return [(socket.AF_INET, socket.SOCK_STREAM, socket.IPPROTO_TCP, "", ("93.184.216.34", port or 443))]

    monkeypatch.setattr(fetch.socket, "getaddrinfo", fake_getaddrinfo)
    scheme, host = fetch._validate_url("https://opendata.example.de/x.csv")
    assert scheme == "https"
    assert host == "opendata.example.de"


def test_public_host_resolving_to_private_ip_rejected(monkeypatch):
    """DNS rebinding 방어: 공인처럼 보이는 호스트가 사설 IP 로 해석되면 거부."""
    import socket

    def fake_getaddrinfo(host, port, *a, **k):
        return [(socket.AF_INET, socket.SOCK_STREAM, socket.IPPROTO_TCP, "", ("10.0.0.5", port or 443))]

    monkeypatch.setattr(fetch.socket, "getaddrinfo", fake_getaddrinfo)
    with pytest.raises(fetch.UrlNotAllowed):
        fetch._validate_url("https://evil.example.de/x.csv")


# ---------------------------------------------------------------------------
# 4) 리다이렉트 방어: HTTPS→HTTP 다운그레이드 / 사설 IP 로의 우회
# ---------------------------------------------------------------------------
def test_redirect_downgrade_https_to_http_blocked():
    import urllib.request
    handler = fetch._SafeRedirectHandler()
    req = urllib.request.Request("https://good.example.de/x.csv")
    with pytest.raises(fetch.UrlNotAllowed):
        handler.redirect_request(req, None, 302, "Found", {}, "http://good.example.de/x.csv")


def test_redirect_to_private_ip_blocked(monkeypatch):
    import socket
    import urllib.request

    def fake_getaddrinfo(host, port, *a, **k):
        return [(socket.AF_INET, socket.SOCK_STREAM, socket.IPPROTO_TCP, "", ("127.0.0.1", port or 80))]

    monkeypatch.setattr(fetch.socket, "getaddrinfo", fake_getaddrinfo)
    handler = fetch._SafeRedirectHandler()
    req = urllib.request.Request("http://good.example.de/x.csv")
    with pytest.raises(fetch.UrlNotAllowed):
        handler.redirect_request(req, None, 302, "Found", {}, "http://internal.example.de/admin")


if __name__ == "__main__":
    import sys
    sys.exit(pytest.main([__file__, "-v"]))
