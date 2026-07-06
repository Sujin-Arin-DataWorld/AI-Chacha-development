// chacha's own problem-set library (public/chacha/problems/*.json) uses a different schema
// than the top-level ~40-set library: { engine, title_ko/de, setup, tasks:[{id, q_ko/de,
// hint_ko/de, starter, solution, ordered}] } instead of { lang, title, seed_sql,
// problems:[{id, prompt, starter, solution_sql, level, hints, grader}] }. This adapts the
// former into the latter shape so the shared ProblemView component (built for the main
// trainer) can render chacha's sets unchanged.
export function adaptChachaSet(raw, lang = 'ko') {
  const useKo = lang !== 'de'
  return {
    lang: raw.engine === 'sql' ? 'sql' : raw.engine,
    title: useKo ? raw.title_ko : raw.title_de,
    seed_sql: raw.setup,
    schema_note: useKo ? raw.beschreibung_ko : raw.beschreibung_de,
    problems: (raw.tasks || []).map((t) => ({
      id: t.id,
      level: '기초',
      prompt: useKo ? t.q_ko : t.q_de,
      starter: t.starter || '',
      solution_sql: raw.engine === 'sql' ? t.solution : undefined,
      solution_code: raw.engine !== 'sql' ? t.solution : undefined,
      hints: [useKo ? t.hint_ko : t.hint_de].filter(Boolean),
      grader: raw.engine === 'sql' ? { order_matters: !!t.ordered } : { setup: raw.setup, cases: [] },
      explanation: useKo ? raw.theory_ko : raw.theory_de,
    })),
  }
}
