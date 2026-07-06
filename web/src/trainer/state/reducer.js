// Ported from public/app.js's single `state` object + its implicit transitions.
// Derived values (progress stats, due keys) are NOT stored here — they stay as selectors
// over useProgress(), matching the original's separation of solved-keys vs activity data.
export const initialState = {
  manifest: null,
  index: null, // /api/index result (level aggregates, no answer-bearing fields)
  set: null, // currently open problem set (JSON)
  setId: null,
  pIndex: -1, // current problem index within the open set
  code: {}, // key -> user's in-progress code cache
  view: 'home', // 'home' | 'set' | 'newSetForm' | 'reviewQueue' | 'todaySession'
  reviewOnly: false, // "review-only" filter within the current set's problem list
  hintsRevealed: {}, // "setId::problemId" -> number of hints revealed so far
  schemaSamples: {}, // "setId::table" -> cached sample-rows HTML/data
}

export function reducer(state, action) {
  switch (action.type) {
    case 'SET_MANIFEST':
      return { ...state, manifest: action.manifest }
    case 'SET_INDEX':
      return { ...state, index: action.index }
    case 'OPEN_SET':
      return {
        ...state,
        set: action.set,
        setId: action.setId,
        pIndex: -1,
        view: 'set',
        reviewOnly: false,
      }
    case 'SELECT_PROBLEM':
      return { ...state, pIndex: action.pIndex, view: 'set' }
    case 'SET_CODE':
      return { ...state, code: { ...state.code, [action.key]: action.code } }
    case 'SET_VIEW':
      return { ...state, view: action.view, pIndex: action.view === 'home' ? -1 : state.pIndex }
    case 'SET_REVIEW_ONLY':
      return { ...state, reviewOnly: action.value }
    case 'REVEAL_NEXT_HINT':
      return {
        ...state,
        hintsRevealed: { ...state.hintsRevealed, [action.key]: (state.hintsRevealed[action.key] || 0) + 1 },
      }
    case 'CACHE_SCHEMA_SAMPLE':
      return { ...state, schemaSamples: { ...state.schemaSamples, [action.key]: action.html } }
    default:
      return state
  }
}
