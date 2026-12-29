// Caixa para preencher as variáveis {{nome}} de um template de prompt antes de copiar.
// O .txt não muda: o texto preenchido vai só para a área de transferência.

import { useEffect, useRef, useState } from 'react'
import { useDialogFocus } from './useDialogFocus'

interface TemplateDialogProps {
  title: string
  vars: string[]
  onCopy: (values: Record<string, string>, withTitle: boolean) => void
  onClose: () => void
}

export function TemplateDialog({
  title,
  vars,
  onCopy,
  onClose
}: TemplateDialogProps): React.JSX.Element {
  const dialog = useDialogFocus<HTMLFormElement>()
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(vars.map((v) => [v, '']))
  )
  const [withTitle, setWithTitle] = useState(false)
  const fields = useRef<(HTMLTextAreaElement | null)[]>([])

  useEffect(() => {
    fields.current[0]?.focus()
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const copy = () => onCopy(values, withTitle)

  function onFieldKey(e: React.KeyboardEvent<HTMLTextAreaElement>, index: number) {
    if (e.key !== 'Enter' || e.shiftKey || e.altKey) return
    e.preventDefault()
    // Ctrl+Enter copia de qualquer campo; Enter vai para o próximo e, no último, copia.
    const next = fields.current[index + 1]
    if (!e.ctrlKey && !e.metaKey && next) next.focus()
    else copy()
  }

  return (
    <div className="help-backdrop" onClick={onClose}>
      <form
        className="help template-dialog"
        ref={dialog}
        tabIndex={-1}
        role="dialog"
        aria-label="Preencher variáveis"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault()
          copy()
        }}
      >
        <h2>Preencher variáveis</h2>
        <p className="settings-note">
          {title ? `${title} · ` : ''}O arquivo não muda: o texto preenchido vai só para a área de
          transferência. Um campo vazio some do texto.
        </p>
        {vars.map((name, i) => (
          <label key={name} className="template-field">
            <span>{`{{${name}}}`}</span>
            <textarea
              ref={(el) => {
                fields.current[i] = el
              }}
              aria-label={name}
              rows={1}
              value={values[name] ?? ''}
              onChange={(e) => setValues((v) => ({ ...v, [name]: e.target.value }))}
              onKeyDown={(e) => onFieldKey(e, i)}
            />
          </label>
        ))}
        <label className="template-with-title">
          <input
            type="checkbox"
            checked={withTitle}
            onChange={(e) => setWithTitle(e.target.checked)}
          />
          Copiar com o título
        </label>
        <small className="settings-note">
          Enter: próximo campo · Shift+Enter: nova linha · Ctrl+Enter: copiar
        </small>
        <div className="trash-actions">
          <button type="button" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="primary">
            Copiar
          </button>
        </div>
      </form>
    </div>
  )
}
