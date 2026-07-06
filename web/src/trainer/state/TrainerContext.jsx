import { createContext, useContext, useReducer } from 'react'
import { initialState, reducer } from './reducer.js'

const StateCtx = createContext(null)
const DispatchCtx = createContext(null)

export function TrainerProvider({ children }) {
  const [state, dispatch] = useReducer(reducer, initialState)
  return (
    <StateCtx.Provider value={state}>
      <DispatchCtx.Provider value={dispatch}>{children}</DispatchCtx.Provider>
    </StateCtx.Provider>
  )
}

export function useTrainerState() {
  const ctx = useContext(StateCtx)
  if (!ctx) throw new Error('useTrainerState must be used within TrainerProvider')
  return ctx
}

export function useTrainerDispatch() {
  const ctx = useContext(DispatchCtx)
  if (!ctx) throw new Error('useTrainerDispatch must be used within TrainerProvider')
  return ctx
}
