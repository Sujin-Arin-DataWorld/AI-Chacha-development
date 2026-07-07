const ENGINE_LABEL = { sql: 'sql.js (SQLite)', postgres: 'PGlite (PostgreSQL)', python: 'Pyodide', r: 'WebR' }

// Suspense fallback for the lazy WASM engine boot (useXEngineReady), replacing app.js's
// ad hoc onStatus busy-text with a declarative loading boundary.
export function EngineLoadingSpinner({ lang }) {
  return (
    <div className="output">
      <div className="result-banner info">
        {ENGINE_LABEL[lang] || lang} 실행 엔진 다운로드 중… (최초 1회, 수 초 소요)
      </div>
    </div>
  )
}
