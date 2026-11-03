// Editor de texto puro com CodeMirror 6: aguenta arquivos enormes (só desenha o que está visível).
// É a única parte do app que conhece o CodeMirror; o resto usa EditorProps.

import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { search, searchKeymap } from '@codemirror/search'
import { Compartment, EditorState } from '@codemirror/state'
import {
  EditorView,
  drawSelection,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  placeholder
} from '@codemirror/view'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { EditorProps } from './SidePanel'
import {
  FONT_MAX,
  FONT_MIN,
  loadPrefs,
  savePrefs,
  stepFontSize,
  type EditorPrefs
} from './editorPrefs'

export function TextEditor({
  value,
  revision,
  onChange,
  onSave,
  autoFocus,
  readOnly = false
}: EditorProps): React.JSX.Element {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const wrapping = useRef(new Compartment())
  const [prefs, setPrefs] = useState(loadPrefs)

  function changeFont(delta: -1 | 0 | 1) {
    setPrefs((p) => {
      const next = { ...p, fontSize: stepFontSize(p.fontSize, delta) }
      savePrefs(next)
      return next
    })
  }

  // Últimas versões das props, lidas pelos handlers do CodeMirror (criado uma vez só).
  const latest = useRef({ value, onChange, onSave, autoFocus, readOnly, changeFont })
  useLayoutEffect(() => {
    latest.current = { value, onChange, onSave, autoFocus, readOnly, changeFont }
  })

  // As linhas mudam de altura com a fonte: o CodeMirror mede de novo.
  useEffect(() => {
    view.current?.requestMeasure()
  }, [prefs.fontSize])

  useEffect(() => {
    const editor = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: latest.current.value,
        extensions: [
          history(),
          drawSelection(),
          // Números de linha, como no VS Code. Sem destacar outras ocorrências do trecho
          // selecionado: em textos repetitivos isso parecia uma seleção múltipla.
          lineNumbers(),
          highlightActiveLineGutter(),
          search({ top: true }),
          placeholder('Escreva aqui… (o título fica no campo acima)'),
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
            // Tamanho da fonte (só do editor; guardado nesta máquina). Ctrl+0 volta ao padrão.
            ...(['Mod-=', 'Mod-+', 'Mod--', 'Mod-0'] as const).map((key) => ({
              key,
              preventDefault: true,
              run: () => {
                latest.current.changeFont(key === 'Mod--' ? -1 : key === 'Mod-0' ? 0 : 1)
                return true
              }
            })),
            ...defaultKeymap,
            ...historyKeymap,
            ...searchKeymap,
            indentWithTab
          ]),
          EditorState.readOnly.of(latest.current.readOnly),
          EditorView.editable.of(!latest.current.readOnly),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) latest.current.onChange(update.state.doc.toString())
          })
        ]
      })
    })
    view.current = editor
    // Numa nota nova o foco é do título; não tomar dele.
    if (latest.current.autoFocus) editor.focus()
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

  function toggle(key: 'wrap' | 'mono') {
    const next: EditorPrefs = { ...prefs, [key]: !prefs[key] }
    setPrefs(next)
    savePrefs(next)
    if (key === 'wrap') {
      view.current?.dispatch({
        effects: wrapping.current.reconfigure(next.wrap ? EditorView.lineWrapping : [])
      })
    }
  }

  return (
    <div
      className={prefs.mono ? 'text-editor mono' : 'text-editor'}
      style={{ '--editor-font-size': `${prefs.fontSize}px` } as React.CSSProperties}
    >
      <div className="text-editor-host" ref={host} data-testid="text-editor" />
      {!readOnly && (
        <div className="text-editor-bar">
          <label>
            <input type="checkbox" checked={prefs.wrap} onChange={() => toggle('wrap')} /> Quebrar
            linhas
          </label>
          <label>
            <input type="checkbox" checked={prefs.mono} onChange={() => toggle('mono')} /> Fonte
            monoespaçada
          </label>
          <span className="text-editor-font">
            <button
              type="button"
              aria-label="Diminuir a fonte"
              title="Diminuir a fonte (Ctrl+-)"
              disabled={prefs.fontSize <= FONT_MIN}
              onClick={() => changeFont(-1)}
            >
              A−
            </button>
            <button
              type="button"
              className="text-editor-font-size"
              data-testid="editor-font-size"
              title="Voltar ao tamanho padrão (Ctrl+0)"
              onClick={() => changeFont(0)}
            >
              {prefs.fontSize} px
            </button>
            <button
              type="button"
              aria-label="Aumentar a fonte"
              title="Aumentar a fonte (Ctrl+=)"
              disabled={prefs.fontSize >= FONT_MAX}
              onClick={() => changeFont(1)}
            >
              A+
            </button>
          </span>
          <span className="text-editor-hint">Ctrl+F localizar · Ctrl+S salvar</span>
        </div>
      )}
    </div>
  )
}

/** O mesmo editor, só leitura (verso do card na revisão). */
export function TextReader(props: EditorProps): React.JSX.Element {
  return <TextEditor {...props} readOnly />
}
