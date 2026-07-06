import { useSuspenseQuery, useMutation } from '@tanstack/react-query'
import { SqlRunner } from './sqlRunner.js'

// staleTime/gcTime: Infinity makes this behave like the runner's own cached-promise
// singleton — fetches once per QueryClient lifetime, never refetches/garbage-collects.
export function useSqlEngineReady() {
  return useSuspenseQuery({
    queryKey: ['engine', 'sql'],
    queryFn: () => SqlRunner.init(),
    staleTime: Infinity,
    gcTime: Infinity,
  })
}

export function useSqlRun() {
  return useMutation({
    mutationFn: ({ seed, query }) => SqlRunner.runQuery(seed, query),
  })
}

export function useSqlGrade() {
  return useMutation({
    mutationFn: ({ seed, userQuery, solutionQuery, orderMatters }) =>
      SqlRunner.grade(seed, userQuery, solutionQuery, orderMatters),
  })
}
