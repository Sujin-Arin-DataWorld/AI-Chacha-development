// Ported verbatim from public/hub.html's inline <script> — translations, category
// definitions, and the set-id -> category mapping. Change classification here, same as before.
export const T = {
  ko: {
    title: '학습 허브', sub: '카테고리별로 공부하기', toTrainer: '🧪 트레이너',
    heroT: 'Wiesbaden 통계청 데이터 분석가 트레이너',
    heroP: '40개 세트 · 260문제 · 브라우저에서 바로 실행·채점 · 한국어/독일어',
    saved: '진도는 이 브라우저에 자동 저장됩니다', start: '공부 시작',
    sets: '세트', problems: '문제', done: '완료',
    foot: '카테고리 분류는 이 파일(hub.html) 상단 CATS·CATEGORY_OF 에서 쉽게 바꿀 수 있습니다. Power BI·DAX는 제외했습니다.',
    lv: { basic: '기초', inter: '중급', adv: '고급' },
  },
  de: {
    title: 'Lern-Hub', sub: 'Nach Kategorie lernen', toTrainer: '🧪 Trainer',
    heroT: 'Trainer: Datenanalyst · Statistikamt Wiesbaden',
    heroP: '40 Sets · 260 Aufgaben · direkt im Browser ausführen/prüfen · KO/DE',
    saved: 'Fortschritt wird in diesem Browser gespeichert', start: 'Lernen starten',
    sets: 'Sets', problems: 'Aufgaben', done: 'erledigt',
    foot: 'Die Kategorisierung lässt sich oben in dieser Datei (CATS·CATEGORY_OF) leicht ändern. Power BI·DAX ausgeschlossen.',
    lv: { basic: 'Grundlagen', inter: 'Mittel', adv: 'Fortgeschritten' },
  },
}

export const CATS = [
  { key: 'sql', var: '--sql', icon: '🗃️', name: { ko: 'SQL · PostgreSQL', de: 'SQL · PostgreSQL' },
    sub: { ko: 'SELECT·JOIN·GROUP BY부터 윈도우함수·CTE·재귀·JSONB·OLAP·성능까지', de: 'Von SELECT/JOIN/GROUP BY bis Window Functions, CTE, Rekursion, JSONB, OLAP, Performance' },
    chips: ['JOIN·집계', '윈도우함수', 'CTE·재귀', '집합연산', '차원모델/OLAP', 'JSONB', 'EXPLAIN·인덱스'] },
  { key: 'python', var: '--python', icon: '🐍', name: { ko: 'Python · 데이터/엔지니어링', de: 'Python · Daten/Engineering' },
    sub: { ko: 'pandas 분석·정제, 독일 로캘, 품질탐지, API 인제스트, 검증 게이트, 대용량', de: 'pandas, DE-Locale, Qualität, API-Ingest, Validierungs-Gate, Big Data' },
    chips: ['pandas', '독일 로캘 정제', '품질·이상치', 'API 인제스트', '검증 게이트', '대용량·청크', '시각화 데이터'] },
  { key: 'stats', var: '--stats', icon: '📊', name: { ko: '통계 · R', de: 'Statistik · R' },
    sub: { ko: '회귀·상관·추계, 표준오차·신뢰구간·가중, base R 통계', de: 'Regression, Korrelation, SE/CI, gewichtet, base R' },
    chips: ['CAGR·YoY', '선형회귀', '신뢰구간·SE', '가중평균', '상관', 'base R'] },
  { key: 'geo', var: '--geo', icon: '🗺️', name: { ko: 'Geodaten · 공간', de: 'Geodaten · Räumlich' },
    sub: { ko: '공간 SQL(Haversine), GeoJSON·Point-in-Polygon, hack4GDI_DE 실전', de: 'Räumliches SQL, GeoJSON, Point-in-Polygon, hack4GDI_DE' },
    chips: ['Haversine 거리', 'Bounding Box', '공간조인', 'Point-in-Polygon', '면적(Shoelace)', '최근접 POI'] },
  { key: 'amt', var: '--amt', icon: '🏛️', name: { ko: 'Amt · 거버넌스 · 시나리오', de: 'Amt · Governance · Szenarien' },
    sub: { ko: '통계 비밀보호·Lineage·DCAT 발행, 실제 업무 다단계 시나리오(①~⑥)', de: 'Geheimhaltung, Lineage, DCAT, mehrstufige Praxis-Szenarien' },
    chips: ['Geheimhaltung §16', 'Lineage·재현성', 'DCAT-AP 메타데이터', '인구추계 2040', 'Hitzeinseln', 'Sozialindex', 'WAP 발행게이트'] },
  { key: 'deutsch', var: '--deutsch', icon: '🇩🇪', name: { ko: '독일어 C1', de: 'Deutsch C1' },
    sub: { ko: 'Umformung(명사화·동사화), Konjunktiv II·Passiv, Nomen-Verb-Verbindungen·Konnektoren — 결정적 채점', de: 'Umformung, Konjunktiv II & Passiv, NVV & Konnektoren — deterministisch bewertet' },
    chips: ['Nominalstil↔Verbalstil', 'Konjunktiv II', 'Passiv(-ersatz)', 'NVV', 'Konnektoren', '고정 전치사'] },
]

export const CATEGORY_OF = {
  'wiesbaden-statistik-sql': 'sql', 'ecommerce-analyst': 'sql', 'sql-foundations-advanced': 'sql', 'wiesbaden-sql-practice-001': 'sql',
  'wiesbaden-pg-analytics': 'sql', 'wiesbaden-pg-stats': 'sql', 'wiesbaden-pg-window-functions': 'sql', 'wiesbaden-pg-setops-audit': 'sql',
  'wiesbaden-lagebild-kpi': 'sql', 'wiesbaden-pg-star-schema': 'sql', 'wiesbaden-pg-recursive': 'sql', 'wiesbaden-pg-jsonb': 'sql',
  'wiesbaden-pg-window-advanced': 'sql', 'wiesbaden-pg-joins-subqueries': 'sql', 'wiesbaden-pg-advanced-ops': 'sql',
  'python-data-basics': 'python', 'wiesbaden-statistik-python': 'python', 'python-data-cleaning': 'python', 'python-data-quality-detection': 'python',
  'python-de-standards': 'python', 'wiesbaden-ortsbezirke-referenz': 'python', 'python-api-ingest': 'python', 'python-validation-gate': 'python',
  'python-grossdaten': 'python', 'wiesbaden-viz': 'python',
  'python-statistik': 'stats', 'python-statistik-advanced': 'stats', 'wiesbaden-r': 'stats', 'wiesbaden-r-statistik': 'stats',
  'wiesbaden-geo': 'geo', 'python-geodaten-integration': 'geo',
  'python-geheimhaltung': 'amt', 'python-lineage': 'amt', 'python-dcat-metadata': 'amt',
  'wiesbaden-szenario-validierung': 'amt', 'wiesbaden-szenario-bevoelkerung': 'amt', 'wiesbaden-szenario-hitze': 'amt',
  'wiesbaden-szenario-sozialindex': 'amt', 'wiesbaden-szenario-waerme': 'amt', 'wiesbaden-szenario-opendata': 'amt',
}
export const CATEGORY_FALLBACK = { sql: 'sql', postgres: 'sql', python: 'python', r: 'stats', german: 'deutsch' }
export function categoryOf(s) {
  return CATEGORY_OF[s.id] || CATEGORY_FALLBACK[s.lang] || 'python'
}
export const STAGE_ICONS = ['⓪', '①', '②', '③', '④', '⑤', '⑥']

export const LANG_LABEL = { sql: 'SQL', postgres: 'PostgreSQL', python: 'Python', r: 'R', german: 'Deutsch' }
export const LANG_COLOR = { sql: 'var(--sql)', postgres: 'var(--amt)', python: 'var(--python)', r: 'var(--stats)', german: 'var(--deutsch)' }

export function levelOf(s) {
  const x = (s.id + ' ' + s.title).toLowerCase()
  if (/basic|basics|foundation|기초|practice-001|data-basics/.test(x)) return 'basic'
  if (/advanced|advance|고급|tier\s*2|심화|window-advanced|szenario|recursive|jsonb|grossdaten/.test(x)) return 'adv'
  return 'inter'
}
