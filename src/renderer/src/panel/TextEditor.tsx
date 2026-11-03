// Editor de texto puro com CodeMirror 6: aguenta arquivos enormes (só desenha o que está visível).
// É a única parte do app que conhece o CodeMirror; o resto usa EditorProps.

import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { highlightSelectionMatches, search, searchKeymap } from '@codemirror/search'
import { Compartment, EditorState } from '@codemirror/state'
import { EditorView, drawSelection, keymap, placeholder } from '@codemirror/view'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { EditorProps } from './SidePanel'

const PREFS_KEY = 'note-plot:editor'

interface Prefs {
  wrap: boolean
  mono: boolean
}

function loadPrefs(): Prefs {
  try {
    return { wrap: true, mono: false, ...JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') }
  } catch {
    return { wrap: true, mono: false }
  }
}

export function TextEditor({ value, revision, onChange, onSave }: EditorProps): React.JSX.Element {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const wrapping = useRef(new Compartment())
  const [prefs, setPrefs] = useState(loadPrefs)

  // Últimas versões das props, lidas pelos handlers do CodeMirror (criado uma vez só).
  const latest = useRef({ value, onChange, onSave })
  useLayoutEffect(() => {
    latest.current = { value, onChange, onSave }
  })

  useEffect(() => {
    const editor = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: latest.current.value,
        extensions: [
          history(),
          drawSelection(),
          search({ top: true }),
          highlightSelectionMatches(),
          placeholder('Primeira linha = título. Escreva aqui…'),
          wrapping.current.of(loadPrefs().wrap ? EditorView.lineWrapping : []),
          keymap.of([
            {
              key: 'Mod-s',
              preventDefault: true,
              run: () => {
                latest.current.onSave()
                return true
              }
            },
            ...defaultKeymap,
            ...historyKeymap,
            ...searchKeymap,
            indentWithTab
          ]),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) latest.current.onChange(update.state.doc.toString())
          })
        ]
      })
    })
    view.current = editor
    editor.focus()
    return () => {
      editor.destroy()
      view.current = null
    }
  }, [])

  // Texto vindo de fora (disco, conflito resolvido): troca o conteúdo inteiro.
  useEffect(() => {
    const editor = view.current
    const next = latest.current.value
    if (!editor || editor.state.doc.toString() === next) return
    editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: next } })
  }, [revision])

  function toggle(key: keyof Prefs) {
    const next = { ...prefs, [key]: !prefs[key] }
    setPrefs(next)
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(next))
    } catch {
      // Preferência é só conveniência; sem armazenamento, vale para esta sessão.
    }
    if (key === 'wrap') {
      view.current?.dispatch({
        effects: wrapping.current.reconfigure(next.wrap ? EditorView.lineWrapping : [])
      })
    }
  }

  return (
    <div className={prefs.mono ? 'text-editor mono' : 'text-editor'}>
      <div className="text-editor-host" ref={host} data-testid="text-editor" />
      <div className="text-editor-bar">
        <label>
          <input type="checkbox" checked={prefs.wrap} onChange={() => toggle('wrap')} /> Quebrar
          linhas
        </label>
        <label>
          <input type="checkbox" checked={prefs.mono} onChange={() => toggle('mono')} /> Fonte
          monoespaçada
        </label>
        <span className="text-editor-hint">Ctrl+F localizar · Ctrl+S salvar</span>
      </div>
    </div>
  )
}
