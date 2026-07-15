import { useMutation } from '@tanstack/react-query'
import { gradeTextCases } from '../textCases.mjs'

// german(어학) 러너 — 엔진 로딩이 없다: text_cases 매처는 순수 JS라 항상 즉시 준비 상태.
// 다른 러너들과 같은 {ready, run, grade} 번들 계약을 유지해 runnerRegistry가 균일하게 다룬다.
// run은 실행 개념이 없으므로 no-op 결과를 돌려준다 (UI는 german lang에서 실행 버튼을 숨긴다).
export function useGermanEngineReady() {
  return { data: true, isSuccess: true }
}

export function useGermanRun() {
  return useMutation({
    mutationFn: async () => ({ ok: true, noop: true }),
  })
}

// args: { userCode, grader } — python/r 러너의 grade 인자 모양과 동일하게 맞춘다.
export function useGermanGrade() {
  return useMutation({
    mutationFn: async ({ userCode, grader }) => {
      const result = gradeTextCases(userCode, grader)
      return {
        ok: result.ok,
        reason: result.ok ? 'pass' : 'mismatch',
        matched: result.matched,
        expectedAlts: result.expectedAlts,
        error: result.error || null,
      }
    },
  })
}
