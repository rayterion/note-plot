import { useId, useState } from 'react'
import type { MobileConfig } from '../engine/store'

interface SetupScreenProps {
  defaultServerUrl: string
  /** Rejeita com a mensagem a mostrar; resolve quando a conexão deu certo. */
  onConnect: (config: MobileConfig) => Promise<void>
  /** Presente ao editar uma conexão que já existe. */
  onCancel?: () => void
}

export function SetupScreen({
  defaultServerUrl,
  onConnect,
  onCancel
}: SetupScreenProps): React.JSX.Element {
  const id = useId()
  const [form, setForm] = useState({ serverUrl: defaultServerUrl, token: '', passphrase: '' })
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const ready = form.serverUrl.trim() !== '' && form.token.trim() !== '' && form.passphrase !== ''

  async function submit() {
    if (!ready || busy) return
    setBusy(true)
    setProblem(null)
    try {
      await onConnect(form)
    } catch (error) {
      setProblem((error as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="screen setup">
      <h1>Note Plot</h1>
      <p className="lead">
        Conecte ao seu servidor de sincronização para estudar os cards do computador. Use os mesmos
        dados que estão em <em>Configurações de estudo → Sincronizar com o celular</em>.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <label htmlFor={`${id}-url`}>Endereço do servidor</label>
        <input
          id={`${id}-url`}
          type="url"
          inputMode="url"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          value={form.serverUrl}
          onChange={(e) => setForm({ ...form, serverUrl: e.target.value })}
        />
        <label htmlFor={`${id}-token`}>Token</label>
        <input
          id={`${id}-token`}
          type="password"
          autoComplete="off"
          autoCapitalize="off"
          value={form.token}
          onChange={(e) => setForm({ ...form, token: e.target.value })}
        />
        <label htmlFor={`${id}-pass`}>Frase-senha</label>
        <input
          id={`${id}-pass`}
          type="password"
          autoComplete="off"
          autoCapitalize="off"
          value={form.passphrase}
          onChange={(e) => setForm({ ...form, passphrase: e.target.value })}
        />
        <small>A frase-senha cifra as notas: o servidor só guarda texto ilegível.</small>
        {problem && (
          <p className="problem" role="alert">
            {problem}
          </p>
        )}
        <button type="submit" className="primary" disabled={!ready || busy}>
          {busy ? 'Conectando…' : 'Conectar'}
        </button>
        {onCancel && (
          <button type="button" className="plain" onClick={onCancel}>
            Cancelar
          </button>
        )}
      </form>
    </main>
  )
}
