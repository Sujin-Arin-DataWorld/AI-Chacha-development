// R 실행·채점 — WebR(R을 WebAssembly로 컴파일한 런타임)을 브라우저에서 구동.
// base R만 사용(패키지 설치 불필요). dplyr/tidyverse 동등 표현은 문제의 FAQ/해설에서 다룬다.
const RRunner = (() => {
  let webrPromise = null;

  // data.frame 비교를 행/열 순서·rownames 에 둔감하게 만드는 헬퍼(파이썬 smart_eq 와 같은 취지)
  const SMART_EQ_DEF =
    ".smart_eq <- function(a, b) {" +
    "  norm <- function(x) {" +
    "    if (is.data.frame(x)) {" +
    "      x <- x[, order(names(x)), drop = FALSE];" +
    "      x <- x[do.call(order, lapply(x, as.character)), , drop = FALSE];" +
    "      rownames(x) <- NULL" +
    "    };" +
    "    x" +
    "  };" +
    "  tryCatch(isTRUE(all.equal(norm(a), norm(b))), error = function(e) FALSE)" +
    "}; 'ok'";

  function init(onStatus) {
    if (!webrPromise) {
      webrPromise = (async () => {
        if (onStatus) onStatus('WebR(R 런타임) 다운로드 중… (최초 1회, 수 초 소요)');
        const mod = await import('https://webr.r-wasm.org/latest/webr.mjs');
        const webR = new mod.WebR();
        await webR.init();
        await webR.evalRString(SMART_EQ_DEF);
        return webR;
      })();
    }
    return webrPromise;
  }

  // setup + 유저 코드를 globalenv 에 정의. 유저 코드는 bind 로 안전하게 주입(문자열 인젝션 방지).
  async function defineUser(webR, userCode, setup) {
    await webR.objs.globalEnv.bind('SETUP_CODE', setup || '');
    await webR.objs.globalEnv.bind('USER_CODE', userCode || '');
    await webR.evalRString(
      "{ eval(parse(text = SETUP_CODE), envir = globalenv()); " +
        "eval(parse(text = USER_CODE), envir = globalenv()); 'ok' }"
    );
  }

  // Run 버튼: 코드 실행 + 출력(print/cat) 캡처.
  async function run(userCode, setup, onStatus) {
    const webR = await init(onStatus);
    if (onStatus) onStatus('실행 중…');
    try {
      await webR.objs.globalEnv.bind('SETUP_CODE', setup || '');
      await webR.objs.globalEnv.bind('USER_CODE', userCode || '');
      const out = await webR.evalRString(
        "paste(capture.output({ eval(parse(text = SETUP_CODE), envir = globalenv()); " +
          "eval(parse(text = USER_CODE), envir = globalenv()) }), collapse = '\\n')"
      );
      return { ok: true, stdout: out, error: null };
    } catch (e) {
      return { ok: false, stdout: '', error: String((e && e.message) || e) };
    }
  }

  // 채점: 각 케이스의 call/expected 를 평가해 .smart_eq 로 비교(파이썬 io_cases 와 동일한 결과 형태).
  async function grade(userCode, grader, onStatus) {
    const webR = await init(onStatus);
    if (onStatus) onStatus('채점 중…');
    try {
      await defineUser(webR, userCode, (grader && grader.setup) || '');
    } catch (e) {
      return { ok: false, cases: [], error: String((e && e.message) || e) };
    }
    const cases = (grader && grader.cases) || [];
    const results = [];
    let allOk = cases.length > 0;
    for (const c of cases) {
      const entry = { pass: false, call: c.call, got: null, want: null, error: null };
      try {
        entry.pass = !!(await webR.evalRBoolean(`.smart_eq(${c.call}, ${c.expected})`));
        entry.got = await webR.evalRString(
          `paste(capture.output(print(${c.call})), collapse = '\\n')`
        );
        entry.want = await webR.evalRString(
          `paste(capture.output(print(${c.expected})), collapse = '\\n')`
        );
        if (!entry.pass) allOk = false;
      } catch (e) {
        entry.error = String((e && e.message) || e);
        allOk = false;
      }
      results.push(entry);
    }
    return { ok: allOk, cases: results, error: null };
  }

  return { run, grade };
})();
