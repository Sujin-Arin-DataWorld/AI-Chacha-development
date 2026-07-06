import { useSuspenseQuery, useMutation } from '@tanstack/react-query'
import { PgRunner } from './pgRunner.js'

export function usePgEngineReady() {
  return useSuspenseQuery({
    queryKey: ['engine', 'pg'],
    queryFn: () => PgRunner.init(),
    staleTime: Infinity,
    gcTime: Infinity,
  })
}

export function usePgRun() {
  return useMutation({
    mutationFn: ({ seed, query }) => PgRunner.runQuery(seed, query),
  })
}

export function usePgGrade() {
  return useMutation({
    mutationFn: ({ seed, userQuery, solutionQuery, orderMatters }) =>
      PgRunner.grade(seed, userQuery, solutionQuery, orderMatters),
  })
}
