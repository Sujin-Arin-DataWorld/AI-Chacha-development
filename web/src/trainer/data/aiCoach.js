// Ported verbatim from public/app.js's AI-coach constant tables and pure helpers.
export const isSqlLike = (l) => l === 'sql' || l === 'postgres'

export const AI_DEFAULT_QUESTIONS = {
  hint: '다음 한 단계 힌트만 주세요.',
  debug: '내 코드에서 어디를 먼저 고쳐야 하는지 알려주세요.',
  concept: '이 문제의 핵심 개념을 쉬운 예시로 설명해 주세요.',
  syntax: '이 문제를 풀 때 알아야 하는 문법과 연산자를 설명해 주세요.',
  function: '이 문제에 필요한 함수나 메서드를 초보자에게 설명해 주세요.',
  dialect: '이 SQL을 MySQL과 비교해서 어떤 차이가 있는지 설명해 주세요.',
  opendata: '이 문제를 독일 공공데이터/Open Data 실무 관점에서 설명해 주세요.',
  pipeline: '이 문제를 데이터 파이프라인 단계로 나눠 설명해 주세요.',
  api: '이 문제를 데이터 API 수집/인제스트 실무 관점에서 설명해 주세요.',
  pdf: 'PDF에서 자료와 표를 추출한다면 어떤 절차와 함정을 봐야 하는지 설명해 주세요.',
  cleaning: '이 문제를 데이터 정제와 품질검증 관점에서 설명해 주세요.',
  wiesbaden: '이 문제를 Wiesbaden Amt/Open Data 업무 맥락과 연결해 설명해 주세요.',
  genesis: '이 문제를 GENESIS/Destatis/Regionalstatistik 데이터 구조와 연결해 설명해 주세요.',
  geo: '이 문제를 Geodaten 관점에서 설명해 주세요.',
  viz: '이 문제를 데이터 시각화 관점에서 설명해 주세요.',
  maplibre: '이 내용을 MapLibre 웹 지도 시각화와 연결해서 설명해 주세요.',
  interview: '이 접근을 데이터 직무 면접 답변처럼 정리해 주세요.',
  teach: '이 문제를 풀기 위한 개념을 제가 아무것도 모른다고 가정하고 기초부터 차근차근 가르쳐 주세요.',
  explain: '위 출력의 EXPLAIN 실행계획을 초보자에게 한국어로 해석해 주세요.',
}

const COMMON_MODES = [
  { mode: 'hint', label: '힌트' },
  { mode: 'teach', label: '기초 강의' },
]
const COMMON_TAIL = [
  { mode: 'opendata', label: 'DE Open Data' },
  { mode: 'pipeline', label: 'Pipeline' },
  { mode: 'api', label: 'API 수집' },
  { mode: 'pdf', label: 'PDF/표' },
  { mode: 'cleaning', label: '정제' },
  { mode: 'wiesbaden', label: 'Wiesbaden' },
  { mode: 'genesis', label: 'GENESIS' },
  { mode: 'geo', label: 'Geodaten' },
  { mode: 'viz', label: '시각화' },
  { mode: 'maplibre', label: 'MapLibre' },
  { mode: 'debug', label: '오류 분석' },
  { mode: 'concept', label: '개념' },
  { mode: 'interview', label: '면접 답변' },
]

export function aiModeDefs(lang) {
  if (lang === 'german') {
    // 어학 세트: 코드 실무 모드들은 무관 — 코칭(hint/teach/concept) + C1 튜터 2종만.
    return [
      ...COMMON_MODES,
      { mode: 'german', label: '독일어 튜터' },
      { mode: 'schreiben', label: '작문 첨삭' },
      { mode: 'concept', label: '개념' },
    ]
  }
  if (isSqlLike(lang)) {
    const defs = [...COMMON_MODES, { mode: 'syntax', label: 'SQL 문법' }, { mode: 'dialect', label: 'MySQL 차이' }, ...COMMON_TAIL]
    if (lang === 'postgres') defs.splice(2, 0, { mode: 'explain', label: '실행계획 해설' })
    return defs
  }
  return [...COMMON_MODES, { mode: 'function', label: '함수 설명' }, ...COMMON_TAIL]
}

const GERMAN_TERM_BANK = [
  { re: /window|윈도우|row_number|rank|ntile|lag|lead/i, term: 'Fensterfunktion — 윈도우 함수', phrase: 'Ich nutze Fensterfunktionen fuer Vergleiche innerhalb einer Gruppe.' },
  { re: /join|merge|foreign|primary|외래|기본키|참조|결합/i, term: 'Tabellenverknuepfung — 테이블 조인', phrase: 'Ich verknuepfe Tabellen ueber stabile Schluessel.' },
  { re: /group by|aggregate|aggregation|집계|groupby|aggregate\(/i, term: 'Aggregation — 집계', phrase: 'Ich aggregiere die Daten auf der passenden Ebene.' },
  { re: /qualit|품질|validate|validation|pruef|prüf|gate|검증|정합성/i, term: 'Datenqualitaetssicherung — 데이터 품질 보증', phrase: 'Ich pruefe die Daten vor der Veroeffentlichung.' },
  { re: /metadata|metadaten|dcat|publisher|distribution|메타/i, term: 'Metadaten — 메타데이터', phrase: 'Ich dokumentiere Quelle, Stand und Lizenz.' },
  { re: /lizenz|license|cc by|cc0|odbl|dl-de|라이선스/i, term: 'Lizenz — 이용 허가 조건', phrase: 'Ich veroeffentliche Daten nur mit klarer Lizenz.' },
  { re: /geheim|bstatg|fallzahl|zellsperr|suppression|비밀|억제|n<3/i, term: 'Zellsperrung — 셀 억제', phrase: 'Ich schuetze kleine Fallzahlen vor Rueckrechnung.' },
  { re: /privacy|datenschutz|dsgvo|gdpr|개인정보/i, term: 'Datenschutz — 개인정보보호', phrase: 'Ich pruefe Datenschutzrisiken vor der Freigabe.' },
  { re: /api|ingest|pagination|rate limit|retry|backoff|수집|증분/i, term: 'Datenschnittstelle — 데이터 API', phrase: 'Ich sammle Daten reproduzierbar ueber eine Schnittstelle.' },
  { re: /pipeline|raw|cache|lineage|provenance|재현|출처|계보/i, term: 'Datenherkunft — 데이터 출처 추적', phrase: 'Ich halte Herkunft und Verarbeitungsschritte nachvollziehbar.' },
  { re: /clean|cleaning|정제|decimal comma|semicolon|결측|중복|타입/i, term: 'Datenbereinigung — 데이터 정제', phrase: 'Ich bereinige Formate, Fehlwerte und Duplikate.' },
  { re: /pdf|ocr|table extraction|표 추출|스캔/i, term: 'Tabellenextraktion — 표 추출', phrase: 'Ich sichere Seitenbezug und manuelle Plausibilitaetspruefung.' },
  { re: /genesis|destatis|regionalstatistik|merkmal|auspraegung|ausprägung/i, term: 'Merkmal und Auspraegung — 통계 특성과 값', phrase: 'Ich modelliere Statistikdaten mit Zeit, Raum und Merkmalen.' },
  { re: /geo|geodaten|geojson|postgis|crs|srid|좌표|공간/i, term: 'Geodaten — 공간데이터', phrase: 'Ich beachte Koordinatenreferenzsysteme und Raumbezug.' },
  { re: /maplibre|choropleth|karte|지도|시각화|dashboard|대시보드/i, term: 'Datenvisualisierung — 데이터 시각화', phrase: 'Ich waehle die Darstellung passend zur Aussage.' },
  { re: /regression|correlation|median|confidence|통계|회귀|상관|신뢰구간/i, term: 'Statistische Auswertung — 통계 분석', phrase: 'Ich trenne Beschreibung, Schaetzung und Kausalitaet.' },
]

export function inferGermanAssist(p, s) {
  const haystack = [s.title, s.schema_note, p.prompt, p.explanation].filter(Boolean).join('\n').toLowerCase()
  const terms = []
  let phrase = ''
  for (const item of GERMAN_TERM_BANK) {
    if (!item.re.test(haystack)) continue
    if (!terms.includes(item.term)) terms.push(item.term)
    if (!phrase) phrase = item.phrase
    if (terms.length >= 3 && phrase) break
  }
  return { terms, phrase }
}

export function germanAssistFor(p, s) {
  const explicitTerms = Array.isArray(p.de_terms)
    ? p.de_terms.filter(Boolean).slice(0, 3)
    : typeof p.de_terms === 'string' && p.de_terms.trim()
      ? [p.de_terms.trim()]
      : []
  const inferred = inferGermanAssist(p, s)
  const terms = explicitTerms.slice()
  for (const term of inferred.terms) {
    if (terms.length >= 3) break
    if (!terms.includes(term)) terms.push(term)
  }
  const phrase = typeof p.de_phrase === 'string' && p.de_phrase.trim() ? p.de_phrase.trim() : inferred.phrase
  return { terms, phrase }
}

export function sqlErrorHelp(error, query) {
  const msg = String(error || '')
  const src = String(query || '')
  const tips = []
  if (src.includes('=>')) tips.push('`=>` 는 SQL 연산자가 아닙니다. "이상"은 `>=` 로 쓰세요.')
  if (src.includes('=<')) tips.push('`=<` 는 SQL 연산자가 아닙니다. "이하"는 `<=` 로 쓰세요.')
  if (/(?:near|at or near)\s+["']>["']/i.test(msg) && !src.includes('=>') && !src.includes('=<'))
    tips.push('`>` 주변 문법 오류입니다. 비교 연산자는 `>`, `>=`, `<`, `<=` 처럼 씁니다.')
  if (/(?:near|at or near)\s+["']>=["']/i.test(msg) || /\b(?:AND|OR)\s+>=/i.test(src))
    tips.push('`>=` 앞에 비교할 컬럼/식이 빠졌을 수 있습니다. 예: `AND anzahl >= 0`.')
  if (/(?:near|at or near)\s+["']<=["']/i.test(msg) || /\b(?:AND|OR)\s+<=/i.test(src))
    tips.push('`<=` 앞에 비교할 컬럼/식이 빠졌을 수 있습니다. 예: `AND anzahl <= 100`.')
  if (src.includes('...')) tips.push('스타터 코드의 `...` 자리는 실제 컬럼명, 조건식, 집계식으로 바꿔야 합니다.')
  if (/\/\*\s*\?\?\?\s*\*\//.test(src)) tips.push('`/* ??? */` placeholder가 남아 있으면 그 자리를 SQL 표현식으로 채워야 합니다.')
  if (src.includes('```')) tips.push('Markdown 코드블록 표시인 ``` 는 빼고 SQL만 실행하세요.')
  return tips
}

export function parseSeedTables(seedSql) {
  const tables = []
  const re = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?("?[\w]+"?)\s*\(([^;]*?)\)\s*;/gi
  let m
  while ((m = re.exec(String(seedSql || '')))) {
    const name = m[1].replaceAll('"', '')
    const cols = []
    let depth = 0
    let cur = ''
    for (const ch of m[2]) {
      if (ch === '(') depth += 1
      if (ch === ')') depth -= 1
      if (ch === ',' && depth === 0) {
        cols.push(cur)
        cur = ''
      } else {
        cur += ch
      }
    }
    if (cur.trim()) cols.push(cur)
    const parsed = cols
      .map((c) => c.trim())
      .filter((c) => c && !/^(PRIMARY|FOREIGN|UNIQUE|CHECK|CONSTRAINT)\b/i.test(c))
      .map((c) => {
        const mm = c.match(/^"?(\w+)"?\s*(.*)$/)
        if (!mm) return null
        const type = (mm[2] || '').trim().split(/\s+/).slice(0, 2).join(' ')
        return { name: mm[1], type }
      })
      .filter(Boolean)
    tables.push({ name, cols: parsed })
  }
  return tables
}

// 초보자용 Python 오류 풀이 — 영어 Traceback 마지막 줄을 한국어 "무슨 뜻 · 어떻게 고치나"로 바꾼다.
// (완전 초보가 가장 먼저 막히는 곳이 영어 오류 메시지라서, SQL의 sqlErrorHelp와 같은 자리에 붙인다.)
export function pythonErrorHelp(error, code) {
  const msg = String(error || '')
  const src = String(code || '')
  const tips = []
  const line = (/line (\d+)/.exec(msg.split('\n').filter((l) => /line \d+/.test(l)).pop() || '') || [])[1]
  const at = line ? ` (오류 위치: ${line}번째 줄 근처)` : ''
  const nameErr = /NameError: name '([^']+)' is not defined/.exec(msg)
  if (src.includes('___') || (nameErr && /^_+$/.test(nameErr[1])))
    tips.push('`___` 빈칸이 아직 남아 있어요. 그 자리를 알맞은 코드로 바꾼 뒤 다시 채점하세요.')
  else if (nameErr)
    tips.push(`이름 \`${nameErr[1]}\`을(를) 찾을 수 없어요${at}. 오타나 대소문자(Quantity ≠ quantity)를 확인하고, 쓰기 전에 \`${nameErr[1]} = ...\`로 값을 넣었는지 보세요. 글자라면 따옴표로 감싸야 합니다.`)
  if (/IndentationError|unexpected indent|expected an indented block/.test(msg))
    tips.push(`들여쓰기(줄 앞 공백)가 맞지 않아요${at}. \`if\`·\`for\`·\`def\` 다음 줄은 스페이스 4칸 안쪽으로, 같은 묶음은 같은 칸에서 시작해야 합니다.`)
  else if (/SyntaxError/.test(msg)) {
    if (/'\(' was never closed|was never closed|unexpected EOF/.test(msg)) tips.push(`여는 괄호나 따옴표를 닫지 않았어요${at}. ( ) [ ] { } " " 짝을 세어 보세요.`)
    else if (/expected ':'/.test(msg)) tips.push(`\`if\`·\`for\`·\`def\` 줄 끝에 콜론(:)이 빠졌어요${at}.`)
    else if (/Maybe you meant '=='/.test(msg)) tips.push(`비교는 \`==\`, 값 넣기는 \`=\` 입니다${at}. \`if x = 3:\` → \`if x == 3:\``)
    else tips.push(`파이썬 문법에 맞지 않는 줄이 있어요${at}. 콜론(:), 괄호 짝, 따옴표 짝을 먼저 확인하세요.`)
  }
  if (/TypeError: can only concatenate str|unsupported operand type\(s\) for \+: 'int' and 'str'/.test(msg))
    tips.push('숫자와 글자를 바로 더할 수 없어요. 숫자로 계산하려면 `int(...)`, 글자로 이어 붙이려면 `str(...)`로 맞추세요.')
  else if (/TypeError: .*NoneType/.test(msg))
    tips.push('어떤 값이 `None`(아무것도 없음)이에요. 함수 끝에 `return`을 빠뜨렸는지 확인하세요.')
  else if (/TypeError: .*missing \d+ required positional argument/.test(msg))
    tips.push('함수에 넣어야 할 값(인자)이 모자라요. `def solve(...)` 괄호 안의 이름 개수를 문제와 맞추세요.')
  else if (/TypeError/.test(msg)) tips.push(`값의 종류(숫자·글자·리스트)가 이 연산과 맞지 않아요${at}. \`type(값)\`을 print해 보세요.`)
  if (/IndexError/.test(msg)) tips.push('리스트 번호가 범위를 벗어났어요. 번호는 0부터 시작하고, 마지막은 `len(리스트) - 1` 입니다.')
  if (/KeyError: (.+)/.test(msg)) tips.push(`딕셔너리에 ${/KeyError: (.+)/.exec(msg)[1].trim()} 키가 없어요. 철자를 확인하거나 \`d.get(키, 기본값)\`을 쓰세요.`)
  if (/ZeroDivisionError/.test(msg)) tips.push('0으로 나누었어요. 나누기 전에 `if 분모 == 0:`으로 따로 처리하세요(문제에 정해진 규칙이 있는지 확인).')
  if (/AttributeError: '(\w+)' object has no attribute '(\w+)'/.test(msg)) {
    const m = /AttributeError: '(\w+)' object has no attribute '(\w+)'/.exec(msg)
    tips.push(`\`${m[1]}\` 값에는 \`.${m[2]}\` 기능이 없어요. 값의 종류가 생각한 것과 같은지 print로 확인하세요.`)
  }
  if (/ValueError: invalid literal for int/.test(msg)) tips.push('숫자가 아닌 글자를 `int()`로 바꾸려 했어요. 공백·쉼표(1.234,5 같은 독일식 숫자)를 먼저 정리하세요.')
  if (/name 'solve' is not defined|solve.*not defined/.test(msg)) tips.push('`def solve(...)` 함수가 없어요. 스타터의 함수 이름을 바꾸지 마세요.')
  if (!tips.length && msg) tips.push('오류 메시지는 **맨 아래 줄**부터 읽으세요: `오류종류: 설명` 형식입니다. 그 위의 `line N`이 문제 위치예요.')
  return tips
}

// 채점 결과가 Ellipsis/None 이면 초보자가 흔히 빠뜨린 것을 짚어 준다.
export function pythonResultHint(got) {
  const g = String(got ?? '')
  if (/^Ellipsis$|Ellipsis/.test(g)) return '결과에 `Ellipsis`가 보여요 — 스타터의 `...` 자리를 아직 바꾸지 않았어요.'
  if (g === 'None') return '결과가 `None`이에요 — 함수 끝에서 `return 값`을 했는지 확인하세요 (print는 돌려주는 게 아닙니다).'
  return ''
}
