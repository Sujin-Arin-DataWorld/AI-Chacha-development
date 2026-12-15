import { useEffect, useRef, forwardRef, useImperativeHandle } from 'react'
import { EditorView, basicSetup } from 'codemirror'
import { EditorState, Compartment, Prec } from '@codemirror/state'
import { keymap } from '@codemirror/view'
import { indentWithTab } from '@codemirror/commands'
import {
  indentUnit,
  StreamLanguage,
  syntaxHighlighting,
  defaultHighlightStyle,
} from '@codemirror/language'
import { sql, StandardSQL, PostgreSQL } from '@codemirror/lang-sql'
import { python } from '@codemirror/lang-python'
import { r } from '@codemirror/legacy-modes/mode/r'
import { oneDarkHighlightStyle } from '@codemirror/theme-one-dark'

// CodeMirror 6 래퍼. 호출부(ProblemView) 계약은 CM5 시절과 같다:
//   props  problemKey(바뀌면 새로 마운트)·initialValue·lang·dayTheme·onChange·onRun·onGrade
//   ref    resetTo(value) · getValue()
// 단축키: Ctrl/⌘+Enter 채점, Shift+Enter 실행, Tab 들여쓰기(초보자가 Tab으로 들여쓰기를 기대).
function languageFor(lang) {
  if (lang === 'sql') return sql({ dialect: StandardSQL })
  if (lang === 'postgres') return sql({ dialect: PostgreSQL })
  if (lang === 'r') return StreamLanguage.define(r)
  return python()
}

function themeFor(dayTheme) {
  return [
    // fallback이 아니어야 basicSetup에 든 기본(주간용) fallback 하이라이트를 덮는다 — 야간에 보라 키워드가 어두운 배경에 묻히던 문제.
    syntaxHighlighting(dayTheme ? defaultHighlightStyle : oneDarkHighlightStyle),
    EditorView.theme({}, { dark: !dayTheme }),
  ]
}

const indentFor = (lang) => indentUnit.of(lang === 'python' ? '    ' : '  ')

export const CodeEditor = forwardRef(function CodeEditor(
  { problemKey, initialValue, lang, dayTheme, onChange, onRun, onGrade },
  ref,
) {
  const containerRef = useRef(null)
  const viewRef = useRef(null)
  const langComp = useRef(new Compartment())
  const themeComp = useRef(new Compartment())
  const indentComp = useRef(new Compartment())
  const onChangeRef = useRef(onChange)
  const onRunRef = useRef(onRun)
  const onGradeRef = useRef(onGrade)
  onChangeRef.current = onChange
  onRunRef.current = onRun
  onGradeRef.current = onGrade

  useImperativeHandle(ref, () => ({
    resetTo(value) {
      const view = viewRef.current
      if (!view) return
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value || '' } })
    },
    getValue() {
      return viewRef.current?.state.doc.toString() ?? ''
    },
  }))

  useEffect(() => {
    const runKeys = Prec.highest(
      keymap.of([
        { key: 'Mod-Enter', run: () => (onGradeRef.current?.(), true) },
        { key: 'Shift-Enter', run: () => (onRunRef.current?.(), true) },
      ]),
    )
    const view = new EditorView({
      parent: containerRef.current,
      state: EditorState.create({
        doc: initialValue || '',
        extensions: [
          runKeys,
          basicSetup,
          keymap.of([indentWithTab]),
          EditorState.tabSize.of(lang === 'python' ? 4 : 2),
          indentComp.current.of(indentFor(lang)),
          langComp.current.of(languageFor(lang)),
          themeComp.current.of(themeFor(dayTheme)),
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({ 'aria-label': '코드 편집기', spellcheck: 'false', autocapitalize: 'off', autocorrect: 'off' }),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) onChangeRef.current?.(u.state.doc.toString())
          }),
        ],
      }),
    })
    viewRef.current = view
    return () => {
      viewRef.current = null
      view.destroy()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [problemKey])

  useEffect(() => {
    viewRef.current?.dispatch({ effects: themeComp.current.reconfigure(themeFor(dayTheme)) })
  }, [dayTheme])

  useEffect(() => {
    viewRef.current?.dispatch({
      effects: [langComp.current.reconfigure(languageFor(lang)), indentComp.current.reconfigure(indentFor(lang))],
    })
  }, [lang])

  return <div className="editor-wrap" ref={containerRef} />
})
