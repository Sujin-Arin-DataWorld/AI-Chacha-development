import { useEffect, useRef, forwardRef, useImperativeHandle } from 'react'
import CodeMirror from 'codemirror'
import 'codemirror/lib/codemirror.css'
import 'codemirror/theme/material-darker.css'
import 'codemirror/mode/sql/sql.js'
import 'codemirror/mode/python/python.js'
import 'codemirror/mode/r/r.js'

// Ported from app.js's CodeMirror.fromTextArea(...) mount + change listener. CM5 has no
// official React bindings, so this wraps it imperatively: mount once per `problemKey`,
// .setValue() on key change (not every keystroke, to avoid clobbering cursor position),
// and forward `.on('change')` to the caller instead of app.js's direct state.code write.
export const CodeEditor = forwardRef(function CodeEditor(
  { problemKey, initialValue, lang, dayTheme, onChange, onRun, onGrade },
  ref,
) {
  const containerRef = useRef(null)
  const cmRef = useRef(null)
  const onChangeRef = useRef(onChange)
  const onRunRef = useRef(onRun)
  const onGradeRef = useRef(onGrade)
  onChangeRef.current = onChange
  onRunRef.current = onRun
  onGradeRef.current = onGrade

  const mode = lang === 'sql' ? 'text/x-sql' : lang === 'postgres' ? 'text/x-pgsql' : lang === 'r' ? 'r' : 'python'

  useImperativeHandle(ref, () => ({
    resetTo(value) {
      cmRef.current?.setValue(value || '')
    },
    getValue() {
      return cmRef.current?.getValue() ?? ''
    },
  }))

  useEffect(() => {
    const cm = CodeMirror(containerRef.current, {
      mode,
      theme: dayTheme ? 'default' : 'material-darker',
      lineNumbers: true,
      indentUnit: lang === 'python' ? 4 : 2,
      tabSize: lang === 'python' ? 4 : 2,
      viewportMargin: Infinity,
      extraKeys: {
        'Cmd-Enter': () => onGradeRef.current?.(),
        'Ctrl-Enter': () => onGradeRef.current?.(),
        'Shift-Enter': () => onRunRef.current?.(),
      },
      value: initialValue,
    })
    cm.on('change', () => onChangeRef.current?.(cm.getValue()))
    cmRef.current = cm
    const container = containerRef.current
    return () => {
      cmRef.current = null
      container.innerHTML = ''
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [problemKey])

  useEffect(() => {
    cmRef.current?.setOption('theme', dayTheme ? 'default' : 'material-darker')
  }, [dayTheme])

  useEffect(() => {
    cmRef.current?.setOption('mode', mode)
  }, [mode])

  return <div className="editor-wrap" ref={containerRef} />
})
