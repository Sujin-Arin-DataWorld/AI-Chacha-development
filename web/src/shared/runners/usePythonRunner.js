import { useSuspenseQuery, useMutation } from '@tanstack/react-query'
import { PyRunner } from './pythonRunner.js'

export function usePyEngineReady() {
  return useSuspenseQuery({
    queryKey: ['engine', 'py'],
    queryFn: () => PyRunner.init(),
    staleTime: Infinity,
    gcTime: Infinity,
  })
}

export function usePyRun() {
  return useMutation({
    mutationFn: ({ userCode, setup }) => PyRunner.run(userCode, setup),
  })
}

export function usePyGrade() {
  return useMutation({
    mutationFn: ({ userCode, grader }) => PyRunner.grade(userCode, grader),
  })
}
