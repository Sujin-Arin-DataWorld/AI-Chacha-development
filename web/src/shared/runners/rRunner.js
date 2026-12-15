// Ported from public/r-runner.js — same interface (run/grade), same lazy-init module-level
// promise caching. WebR dynamic-imported from the same CDN URL the legacy runner used.
let webrPromise = null

const SMART_EQ_DEF =
  '.smart_eq <- function(a, b) {' +
  '  norm <- function(x) {' +
  '    if (is.data.frame(x)) {' +
  '      x <- x[, order(names(x)), drop = FALSE];' +
  '      x <- x[do.call(order, lapply(x, as.character)), , drop = FALSE];' +
  '      rownames(x) <- NULL' +
  '    };' +
  '    x' +
  '  };' +
  '  tryCatch(isTRUE(all.equal(norm(a), norm(b))), error = function(e) FALSE)' +
  "}; 'ok'"

function init(onStatus) {
  if (!webrPromise) {
    webrPromise = (async () => {
      if (onStatus) onStatus('WebR(R 런타임) 다운로드 중… (최초 1회, 수 초 소요)')
      const mod = await import(/* @vite-ignore */ 'https://webr.r-wasm.org/v0.6.1/webr.mjs')
      const webR = new mod.WebR()
      await webR.init()
      await webR.evalRString(SMART_EQ_DEF)
      return webR
    })()
  }
  return webrPromise
}

async function defineUser(webR, userCode, setup) {
  await webR.objs.globalEnv.bind('SETUP_CODE', setup || '')
  await webR.objs.globalEnv.bind('USER_CODE', userCode || '')
  await webR.evalRString(
    '{ eval(parse(text = SETUP_CODE), envir = globalenv()); ' +
      "eval(parse(text = USER_CODE), envir = globalenv()); 'ok' }",
  )
}

export async function run(userCode, setup, onStatus) {
  const webR = await init(onStatus)
  if (onStatus) onStatus('실행 중…')
  try {
    await webR.objs.globalEnv.bind('SETUP_CODE', setup || '')
    await webR.objs.globalEnv.bind('USER_CODE', userCode || '')
    const out = await webR.evalRString(
      "paste(capture.output({ eval(parse(text = SETUP_CODE), envir = globalenv()); " +
        "eval(parse(text = USER_CODE), envir = globalenv()) }), collapse = '\\n')",
    )
    return { ok: true, stdout: out, error: null }
  } catch (e) {
    return { ok: false, stdout: '', error: String((e && e.message) || e) }
  }
}

export async function grade(userCode, grader, onStatus) {
  const webR = await init(onStatus)
  if (onStatus) onStatus('채점 중…')
  try {
    await defineUser(webR, userCode, (grader && grader.setup) || '')
  } catch (e) {
    return { ok: false, cases: [], error: String((e && e.message) || e) }
  }
  const cases = (grader && grader.cases) || []
  const results = []
  let allOk = cases.length > 0
  for (const c of cases) {
    const entry = { pass: false, call: c.call, got: null, want: null, error: null }
    try {
      entry.pass = !!(await webR.evalRBoolean(`.smart_eq(${c.call}, ${c.expected})`))
      entry.got = await webR.evalRString(`paste(capture.output(print(${c.call})), collapse = '\\n')`)
      entry.want = await webR.evalRString(`paste(capture.output(print(${c.expected})), collapse = '\\n')`)
      if (!entry.pass) allOk = false
    } catch (e) {
      entry.error = String((e && e.message) || e)
      allOk = false
    }
    results.push(entry)
  }
  return { ok: allOk, cases: results, error: null }
}

export const RRunner = { init, run, grade }
