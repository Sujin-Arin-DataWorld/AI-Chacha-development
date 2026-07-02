"""connectors — hackathon-kit 오픈데이터 커넥터 레지스트리.

각 커넥터는 모듈 하나이며, hackathon-kit 규약의 모듈 레벨 함수를 노출한다:

    search(query=..., ...) -> list[dict]      # 데이터셋/컬렉션/파일 목록
    fetch(...) -> (path, meta) | dict | path  # 1건 확보(디스크 저장 또는 파싱본)

클래스 기반 커넥터는 없다 — 전부 모듈 레벨 함수라, 레지스트리는
name -> 모듈 을 매핑하고 get_connector(name) 이 그 모듈을 돌려준다.
모듈의 .search / .fetch 를 그대로 호출하면 된다.

레지스트리 구성은 import 시 각 후보 모듈을 실제로 import 해 보고(환각 금지),
성공한 것만 등록한다. 실패한 모듈은 REGISTRY 에서 제외되고 이름·사유가
IMPORT_ERRORS 에 남는다.

사용:
    from connectors import get_connector, list_connectors, REGISTRY
    gd = get_connector("govdata")
    hits = gd.search(query="Entsiegelung", limit=5)
    path, meta = gd.fetch(query="Entsiegelung", fmt="GEOJSON")

주의(정직성): 모든 커넥터가 fetch() 를 갖는 것은 아니다. gdi_csw 는 메타데이터
카탈로그(CSW)라 search() + fetch_capabilities() 만 제공하고 파일 다운로드
fetch() 는 없다. CAPABILITIES 에서 각 커넥터의 실제 함수를 확인할 것.
"""
import importlib

# 이 디렉토리에서 커넥터로 취급할 모듈 후보(파일명 = 등록 이름).
_CANDIDATES = (
    "data_europa",
    "dwd",
    "eurostat",
    "gdi_csw",
    "govdata",
    "ogc_features",
    "overpass",
    "usgs",
)

# 성공적으로 import 된 커넥터: name -> 모듈 객체.
REGISTRY = {}
# import 에 실패한 커넥터: name -> 오류 메시지(문자열). 레지스트리에서 제외됨.
IMPORT_ERRORS = {}
# 각 커넥터가 실제로 노출하는 관심 함수 유무(정직성 — 있다고 가정하지 말 것).
CAPABILITIES = {}

_INTERFACE = ("search", "fetch", "fetch_capabilities", "get_items")

for _name in _CANDIDATES:
    try:
        _mod = importlib.import_module(f".{_name}", __name__)
    except Exception as _e:  # noqa: BLE001 — import 실패는 이유와 함께 기록 후 계속
        IMPORT_ERRORS[_name] = f"{type(_e).__name__}: {_e}"
        continue
    REGISTRY[_name] = _mod
    CAPABILITIES[_name] = {
        fn: callable(getattr(_mod, fn, None)) for fn in _INTERFACE
    }


def get_connector(name):
    """이름으로 커넥터 모듈을 반환. 미등록이면 KeyError(사용 가능 목록 포함).

    반환된 모듈의 .search(...) / .fetch(...) 를 직접 호출한다.
    """
    try:
        return REGISTRY[name]
    except KeyError:
        avail = ", ".join(sorted(REGISTRY)) or "(none)"
        extra = ""
        if name in IMPORT_ERRORS:
            extra = f" — Import fehlgeschlagen: {IMPORT_ERRORS[name]}"
        raise KeyError(
            f"Unbekannter Connector {name!r}. Verfügbar: {avail}.{extra}"
        ) from None


def list_connectors():
    """등록된 커넥터 이름 정렬 리스트."""
    return sorted(REGISTRY)


def has_connector(name):
    return name in REGISTRY


__all__ = [
    "REGISTRY",
    "IMPORT_ERRORS",
    "CAPABILITIES",
    "get_connector",
    "list_connectors",
    "has_connector",
]
