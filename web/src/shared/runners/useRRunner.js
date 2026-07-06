import { useSuspenseQuery, useMutation } from '@tanstack/react-query'
import { RRunner } from './rRunner.js'

export function useREngineReady() {
  return useSuspenseQuery({
    queryKey: ['engine', 'r'],
    queryFn: () => RRunner.init(),
    staleTime: Infinity,
    gcTime: Infinity,
  })
}

export function useRRun() {
  return useMutation({
    mutationFn: ({ userCode, setup }) => RRunner.run(userCode, setup),
  })
}

export function useRGrade() {
  return useMutation({
    mutationFn: ({ userCode, grader }) => RRunner.grade(userCode, grader),
  })
}
