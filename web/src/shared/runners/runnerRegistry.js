import { useSqlEngineReady, useSqlRun, useSqlGrade } from './useSqlRunner.js'
import { usePgEngineReady, usePgRun, usePgGrade } from './usePgRunner.js'
import { usePyEngineReady, usePyRun, usePyGrade } from './usePythonRunner.js'
import { useREngineReady, useRRun, useRGrade } from './useRRunner.js'
import { useGermanEngineReady, useGermanRun, useGermanGrade } from './germanRunner.js'

// Replaces the `lang === 'postgres' ? PgRunner : SqlRunner` / `lang === 'r' ? RRunner :
// PyRunner` ternaries repeated at every app.js call site with one hook returning a uniform
// {ready, run, grade} shape. `run`/`grade` are React Query mutations — call `.mutateAsync(args)`
// with the args shape appropriate to the problem's language (SQL/Postgres: {seed, query} /
// {seed, userQuery, solutionQuery, orderMatters}; Python/R: {userCode, setup} / {userCode, grader}).
export function useProblemRunner(lang) {
  if (lang === 'postgres') return usePgBundle()
  if (lang === 'r') return useRBundle()
  if (lang === 'german') return useGermanBundle()
  return useSqlOrPyBundle(lang)
}

// React's rules-of-hooks require every hook to be called unconditionally on every render of
// a given component, but which ENGINE a problem needs is only known at render time. Each
// bundle function below is a small component-less hook that itself calls hooks
// unconditionally — callers must mount a *different* subtree (keyed by lang, e.g. via
// <Suspense key={lang}>) rather than expecting this single function to conditionally skip
// hook calls across renders of the same component instance.
function useSqlOrPyBundle(lang) {
  if (lang === 'python') {
    const ready = usePyEngineReady()
    const run = usePyRun()
    const grade = usePyGrade()
    return { ready, run, grade }
  }
  const ready = useSqlEngineReady()
  const run = useSqlRun()
  const grade = useSqlGrade()
  return { ready, run, grade }
}

function usePgBundle() {
  const ready = usePgEngineReady()
  const run = usePgRun()
  const grade = usePgGrade()
  return { ready, run, grade }
}

function useRBundle() {
  const ready = useREngineReady()
  const run = useRRun()
  const grade = useRGrade()
  return { ready, run, grade }
}

function useGermanBundle() {
  const ready = useGermanEngineReady()
  const run = useGermanRun()
  const grade = useGermanGrade()
  return { ready, run, grade }
}
