// 컴포저 순수 로직 — 선택(소스→문서→옵션)을 단계 배열로 계획한다 (JSX 없음).
// 오케스트레이션은 클라이언트: 각 단계 = 기존 엔드포인트 1콜, 단계별 진행·미리보기·재시도가
// 자연히 나온다 (서버 체인 DSL·SSE 신설 없음 — 2026-07-14 설계 결정).

import { postJson } from './shared.jsx'

export const SOURCES = [
  { value: 'prompt', label: '✏️ 직접 요청', hint: '자연어 요청 → 모델이 스펙 생성 (로컬 모델/원격 키 필요)' },
  { value: 'pdf', label: '📎 PDF 추출', hint: 'PDF의 표·텍스트 추출 (모델 불필요)' },
  { value: 'research', label: '🔎 리서치', hint: '질문 → 출처 인용 보고서 (원격 키 필요)' },
  { value: 'data', label: '🗄 실데이터 SQL', hint: 'read-only 조회 결과 (AI_DATA_DB 필요)' },
  { value: 'spec', label: '⚙️ 스펙 붙여넣기', hint: '기존 스펙 JSON 재사용 (모델 불필요)' },
  { value: 'example', label: '▦ 예시', hint: '번들 예시 스펙 (모델 불필요)' },
]

export const TARGETS = [
  { value: 'docx', label: 'Word 보고서' },
  { value: 'xlsx', label: 'Excel 표' },
  { value: 'pptx', label: '발표 슬라이드' },
  { value: 'pdf', label: 'PDF 문서' },
  { value: 'design', label: '디자인 One-Pager' },
]

// 소스별 허용 산출 문서 — 어긋난 조합은 UI에서 아예 제시하지 않는다.
export function allowedTargets(source) {
  if (source === 'pdf' || source === 'data') return TARGETS.filter((t) => t.value === 'xlsx')
  if (source === 'research') return TARGETS.filter((t) => t.value === 'docx' || t.value === 'pptx')
  return TARGETS
}

export const RECIPES = [
  { label: '📎 PDF → Excel', config: { source: 'pdf', target: 'xlsx', translateTo: '' } },
  { label: '🔎 리서치 → Word 보고서', config: { source: 'research', target: 'docx', translateTo: '' } },
  { label: '🔎 리서치 → 발표 PPT', config: { source: 'research', target: 'pptx', translateTo: '' } },
  { label: '✏️ 요청 → 문서 → 독일어판', config: { source: 'prompt', target: 'docx', translateTo: 'de' } },
  { label: '🗄 SQL → Excel', config: { source: 'data', target: 'xlsx', translateTo: '' } },
]

export const COMPOSER_LAST_KEY = 'chacha-office-composer-v1'

// 선택 → 단계 배열. 각 단계: { key, label, run(state) -> patch }.
// state는 단계 간 아티팩트 컨테이너: { qa, report, rows, spec, docType, built, previews{} }.
export function planChain(cfg, inputs) {
  const steps = []
  if (cfg.source === 'prompt') {
    steps.push({
      key: 'prompt-doc',
      label: `✏️ 요청 → ${cfg.target || '자동'} 스펙 생성 (모델)`,
      run: async (state) => {
        const data = await postJson('/api/ai/office', { request: inputs.request, type: cfg.target || null })
        return { spec: data.spec, docType: data.docType, preview: data.previewHtml, built: data.downloadUrl ? data : null }
      },
    })
  } else if (cfg.source === 'pdf') {
    steps.push({
      key: 'extract',
      label: '📎 PDF 추출 (표·텍스트)',
      run: async () => {
        const data = await postJson('/api/ai/office/extract', { filename: inputs.filename, dataBase64: inputs.dataBase64 })
        return { qa: data, preview: data.preview && data.preview.tablesPreviewHtml, note: `${data.pages_extracted}쪽 · 표 ${data.tables?.count ?? 0}개` }
      },
    })
    steps.push({
      key: 'convert-xlsx',
      label: '▦ 추출 표 → Excel 스펙 (결정적)',
      run: async (state) => {
        const data = await postJson('/api/ai/office/compose/convert', {
          from: 'extract',
          to: 'xlsx',
          qaPath: state.qa.qaPath,
          qa: state.qa.qaPath ? undefined : state.qa,
        })
        return { spec: data.spec, docType: 'xlsx', preview: data.previewHtml, warnings: data.warnings }
      },
    })
  } else if (cfg.source === 'research') {
    steps.push({
      key: 'research',
      label: '🔎 리서치 (수집·합성)',
      run: async () => {
        const urls = String(inputs.urls || '').split(/\s+/).map((u) => u.trim()).filter(Boolean)
        const data = await postJson('/api/ai/research', { question: inputs.question, urls })
        let preview = null
        try {
          const pv = await postJson('/api/ai/office/compose/convert', { from: 'research', to: 'preview', report: data })
          preview = pv.previewHtml
        } catch { /* 미리보기는 부가 */ }
        return { report: data, preview, note: `소스 ${Array.isArray(data.sources) ? data.sources.length : 0}개` }
      },
    })
    steps.push({
      key: `convert-${cfg.target}`,
      label: `📄 보고서 → ${cfg.target === 'pptx' ? '발표 슬라이드' : 'Word'} 스펙 (결정적)`,
      run: async (state) => {
        const data = await postJson('/api/ai/office/compose/convert', { from: 'research', to: cfg.target, report: state.report })
        return { spec: data.spec, docType: data.docType, preview: data.previewHtml, warnings: data.warnings }
      },
    })
  } else if (cfg.source === 'data') {
    steps.push({
      key: 'data-query',
      label: '🗄 read-only SQL 실행',
      run: async () => {
        const data = await postJson('/api/ai/data', { sql: inputs.sql })
        return { rows: data, note: `${data.rowCount ?? (data.rows || []).length}행` }
      },
    })
    steps.push({
      key: 'convert-xlsx',
      label: '▦ 조회 결과 → Excel 스펙 (결정적)',
      run: async (state) => {
        const data = await postJson('/api/ai/office/compose/convert', {
          from: 'data',
          to: 'xlsx',
          result: { columns: state.rows.columns, rows: state.rows.rows, sql: state.rows.sql },
        })
        return { spec: data.spec, docType: 'xlsx', preview: data.previewHtml, warnings: data.warnings }
      },
    })
  } else if (cfg.source === 'spec') {
    steps.push({
      key: 'spec-parse',
      label: '⚙️ 스펙 검증·미리보기',
      run: async () => {
        const spec = JSON.parse(inputs.specText)
        const docType = spec.type || cfg.target || 'docx'
        const pv = await postJson('/api/ai/office/preview', { type: docType, spec })
        return { spec, docType, preview: pv.previewHtml }
      },
    })
  } else if (cfg.source === 'example') {
    steps.push({
      key: 'example',
      label: `▦ 예시 스펙 로드 (${cfg.target})`,
      run: async () => {
        const r = await fetch(`/api/ai/office/example?type=${cfg.target || 'docx'}`)
        const data = await r.json()
        if (!r.ok) throw new Error(data.error || '예시 로드 실패')
        return { spec: data.spec, docType: data.type, preview: data.previewHtml }
      },
    })
  }

  if (cfg.translateTo) {
    steps.push({
      key: 'translate',
      label: `🌐 문서 번역 → ${cfg.translateTo} (모델)`,
      run: async (state) => {
        const data = await postJson('/api/ai/office/translate-spec', { type: state.docType, spec: state.spec, to: cfg.translateTo })
        return { spec: data.spec, preview: data.previewHtml, warnings: data.warnings, note: `문자열 ${data.stats?.strings ?? '?'}개${data.stats?.fallbacks ? ` · 원문 유지 ${data.stats.fallbacks}` : ''}` }
      },
    })
  }

  // prompt 소스는 /api/ai/office가 이미 파일까지 만들었지만, 번역이 끼면 번역본을 다시 빌드해야
  // 한다 — 그래서 build 단계는 "spec이 있고 (아직 안 만들었거나 번역됐으면)" 항상 마지막에 둔다.
  const promptAlreadyBuilt = cfg.source === 'prompt' && !cfg.translateTo
  if (!promptAlreadyBuilt) {
    steps.push({
      key: 'build',
      label: '🏗 파일 빌드 (결정적 빌더)',
      run: async (state) => {
        const data = await postJson('/api/ai/office/build', { type: state.docType, spec: state.spec })
        return { built: data, preview: data.previewHtml }
      },
    })
  }
  return steps
}
