// Python 실행·채점 — Pyodide(CPython WASM, pandas 포함)를 브라우저에서 구동.
// 유저 코드는 브라우저 샌드박스 안에서만 실행되므로 호스트에 위험이 없음.
const PyRunner = (() => {
  let pyPromise = null;

  function init(onStatus) {
    if (!pyPromise) {
      pyPromise = (async () => {
        if (onStatus) onStatus('Pyodide 런타임 다운로드 중… (최초 1회, 수 초 소요)');
        const pyodide = await loadPyodide({
          indexURL: 'https://cdn.jsdelivr.net/pyodide/v314.0.8/full/',
        });
        if (onStatus) onStatus('pandas 로딩 중…');
        await pyodide.loadPackage('pandas');
        return pyodide;
      })();
    }
    return pyPromise;
  }

  // 무거운 과학 패키지(scipy 등)는 필요한 문제에서만 지연 로드한다 — pandas는 위에서 항상,
  // scipy는 setup/유저코드가 실제로 import할 때만 (최초 1회 ~15MB, 이후 pyodide 내부 캐시).
  const loaded = new Set(['pandas']);
  const LAZY_PACKAGES = ['scipy', 'sqlite3']; // numpy는 pandas/scipy 의존으로 자동 로드됨 · sqlite3는 구버전 Pyodide에선 별도 패키지, 314+는 표준 라이브러리(py-07 SQL 문제)
  async function ensurePackages(pyodide, code, onStatus) {
    const src = String(code || '');
    // import 문 기반 자동 로딩(matplotlib·scikit-learn(sklearn)·statsmodels 등, 개편 계획서 ML·시각화 단계).
    // 문법 오류 코드면 파싱이 실패할 수 있으니 무시하고, 실제 오류는 실행이 알려준다.
    try {
      if (/^\s*(import|from)\s+(matplotlib|sklearn|statsmodels)\b/m.test(src)) {
        if (onStatus) onStatus('패키지 로딩 중… (최초 1회, 수십 초 걸릴 수 있음)');
        await pyodide.loadPackagesFromImports(src);
      }
    } catch (e) { /* 무시 */ }
    for (const pkg of LAZY_PACKAGES) {
      // 단어 경계로 import 여부 판단 (문자열·주석의 우연한 언급까지 잡되, 실패는 실행이 알려줌)
      if (loaded.has(pkg)) continue;
      const re = new RegExp('\\b' + pkg + '\\b');
      if (re.test(src)) {
        if (onStatus) onStatus(pkg + ' 로딩 중… (최초 1회, 수 초~십수 초)');
        // Pyodide 314+는 sqlite3를 표준 라이브러리에 포함 — 별도 패키지가 없으면 무시하고 import가 판정한다.
      try { await pyodide.loadPackage(pkg); } catch (e) { /* no separate package in this Pyodide */ }
        loaded.add(pkg);
      }
    }
  }

  // Run 버튼: 유저 코드를 실행하고 stdout을 캡처(자유 디버깅용).
  const RUN_HARNESS = `
import json, io, contextlib, traceback
def __run():
    res = {"ok": True, "stdout": "", "error": None}
    ns = {}
    buf = io.StringIO()
    try:
        with contextlib.redirect_stdout(buf):
            exec(SETUP_CODE, ns)
            exec(USER_CODE, ns)
    except Exception:
        res["ok"] = False
        res["error"] = traceback.format_exc()
    res["stdout"] = buf.getvalue()
    return json.dumps(res)
__run()
`;

  // 채점 하니스: setup+유저코드를 namespace에 exec → 각 케이스의 call/expected를 eval 후 비교.
  const GRADE_HARNESS = `
import json, traceback

def __safe_repr(x):
    try:
        return repr(x)
    except Exception:
        return "<repr 불가>"

def __smart_eq(a, b):
    # pandas 결과는 인덱스/dtype 차이에 덜 민감하게 비교
    try:
        import pandas as _pd
        if isinstance(a, _pd.Series) and isinstance(b, _pd.Series):
            return a.sort_index().to_dict() == b.sort_index().to_dict()
        if isinstance(a, _pd.DataFrame) and isinstance(b, _pd.DataFrame):
            try:
                return a.reset_index(drop=True).equals(b.reset_index(drop=True))
            except Exception:
                return False
    except Exception:
        pass
    try:
        import numpy as _np
        if isinstance(a, _np.ndarray) or isinstance(b, _np.ndarray):
            return bool(_np.array_equal(a, b))
    except Exception:
        pass
    try:
        return bool(a == b)
    except Exception:
        return __safe_repr(a) == __safe_repr(b)

def __grade():
    result = {"ok": False, "cases": [], "error": None}
    ns = {}
    try:
        exec(SETUP_CODE, ns)
        exec(USER_CODE, ns)
    except Exception:
        result["error"] = traceback.format_exc()
        return json.dumps(result)
    try:
        cases = json.loads(CASES_JSON)
    except Exception:
        result["error"] = "채점 케이스 파싱 실패"
        return json.dumps(result)
    all_ok = len(cases) > 0
    for c in cases:
        entry = {"pass": False, "call": c.get("call", ""), "got": None, "want": None, "error": None}
        try:
            got = eval(c["call"], ns)
            want = eval(c["expected"], ns)
            entry["got"] = __safe_repr(got)
            entry["want"] = __safe_repr(want)
            ok = __smart_eq(got, want)
            entry["pass"] = bool(ok)
            if not ok:
                all_ok = False
        except Exception:
            entry["error"] = traceback.format_exc()
            all_ok = False
        result["cases"].append(entry)
    result["ok"] = all_ok
    return json.dumps(result)
__grade()
`;

  async function run(userCode, setup, onStatus) {
    const py = await init(onStatus);
    await ensurePackages(py, `${setup || ''}\n${userCode}`, onStatus);
    py.globals.set('USER_CODE', userCode);
    py.globals.set('SETUP_CODE', setup || '');
    if (onStatus) onStatus('실행 중…');
    const out = await py.runPythonAsync(RUN_HARNESS);
    return JSON.parse(out);
  }

  async function grade(userCode, grader, onStatus) {
    const py = await init(onStatus);
    await ensurePackages(py, `${(grader && grader.setup) || ''}\n${userCode}`, onStatus);
    py.globals.set('USER_CODE', userCode);
    py.globals.set('SETUP_CODE', (grader && grader.setup) || '');
    py.globals.set('CASES_JSON', JSON.stringify((grader && grader.cases) || []));
    if (onStatus) onStatus('채점 중…');
    const out = await py.runPythonAsync(GRADE_HARNESS);
    return JSON.parse(out);
  }

  return { run, grade };
})();
