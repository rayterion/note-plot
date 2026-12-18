// Sincronização com o celular, dentro das configurações de estudo: liga, mostra como está e desliga.
// Os segredos (token e frase-senha) só são digitados aqui; depois disso a tela só sabe que existem.

import { useEffect, useId, useRef, useState } from 'react'
import type { PhoneSyncConfig } from '../../../core/model'
import type { PhoneSyncInfo } from '../../../core/phoneSync'

export interface PhoneSyncApi {
  info: () => Promise<PhoneSyncInfo>
  /** null desliga e apaga os segredos desta máquina. */
  save: (config: PhoneSyncConfig | null) => Promise<PhoneSyncInfo>
  syncNow: () => Promise<PhoneSyncInfo>
}

type Failure = NonNullable<PhoneSyncInfo['lastError']>

/** O que fazer em cada falha, em palavras de quem não vê o servidor. */
function explain({ kind, message }: Failure): string {
  switch (kind) {
    case 'auth':
      return 'O servidor recusou o token. Confira se é o mesmo que você configurou no servidor.'
    case 'network':
      return 'Sem conexão com o servidor. O app tenta de novo sozinho.'
    case 'server':
      return 'Erro do servidor. Tente de novo em alguns minutos.'
    case 'passphrase':
      return 'A frase-senha não abre o baralho do servidor. Use a mesma do celular.'
    case 'bad-response':
      return 'Esse endereço não parece ser o servidor de sincronização.'
    default:
      return message
  }
}

/** De quanto em quanto tempo a seção pergunta como está a sincronização, que roda em segundo plano. */
const REFRESH_MS = 2000

export function PhoneSyncSection({
  phone,
  pollMs = REFRESH_MS
}: {
  phone: PhoneSyncApi
  pollMs?: number
}): React.JSX.Element {
  const id = useId()
  const [info, setInfo] = useState<PhoneSyncInfo | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [form, setForm] = useState({ serverUrl: '', token: '', passphrase: '' })

  useEffect(() => {
    let alive = true
    phone.info().then(
      (next) => alive && setInfo(next),
      (error: unknown) => alive && setProblem(String((error as Error).message ?? error))
    )
    return () => {
      alive = false
    }
  }, [phone])

  // Cada ação do usuário invalida as leituras em andamento: uma resposta lenta nunca desfaz o que ele acabou de fazer.
  const epoch = useRef(0)

  useEffect(() => {
    let alive = true
    const timer = setInterval(() => {
      const started = epoch.current
      phone.info().then(
        (next) => {
          if (alive && started === epoch.current) setInfo(next)
        },
        () => {} // a próxima rodada tenta de novo
      )
    }, pollMs)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [phone, pollMs])

  const ready = form.serverUrl.trim() !== '' && form.token.trim() !== '' && form.passphrase !== ''

  async function run(action: () => Promise<PhoneSyncInfo>, onDone?: () => void) {
    setBusy(true)
    setProblem(null)
    epoch.current += 1
    try {
      const next = await action()
      epoch.current += 1
      setInfo(next)
      onDone?.()
    } catch (error) {
      setProblem((error as Error).message ?? String(error))
    } finally {
      setBusy(false)
    }
  }

  const connect = () => {
    if (!ready || busy) return
    void run(
      () =>
        phone.save({
          serverUrl: form.serverUrl.trim(),
          token: form.token.trim(),
          passphrase: form.passphrase
        }),
      () => setForm({ serverUrl: '', token: '', passphrase: '' })
    )
  }

  /** Enter aqui liga a sincronização; nunca envia o formulário de configurações em volta. */
  const onEnter = (e: React.KeyboardEvent) => {
    if (e.key !== 'Enter') return
    e.preventDefault()
    connect()
  }

  const failure = info?.lastError ? explain(info.lastError) : null
  const connected = info !== null && info.state !== 'off'

  return (
    <fieldset className="phone-sync">
      <legend>
        <h3>Sincronizar com o celular</h3>
      </legend>

      {!connected && (
        <>
          <small>
            Os cards de Estudos vão cifrados para o seu servidor e o celular estuda por lá. As
            revisões feitas no celular voltam sozinhas. Veja como montar o servidor em
            docs/PLANO-CELULAR.md.
          </small>
          <div className="settings-row">
            <label htmlFor={`${id}-url`}>Endereço do servidor</label>
            <input
              id={`${id}-url`}
              type="text"
              inputMode="url"
              placeholder="https://note-plot-sync.seu-usuario.workers.dev"
              autoComplete="off"
              value={form.serverUrl}
              onChange={(e) => setForm({ ...form, serverUrl: e.target.value })}
              onKeyDown={onEnter}
            />
          </div>
          <div className="settings-row">
            <label htmlFor={`${id}-token`}>Token</label>
            <input
              id={`${id}-token`}
              type="password"
              autoComplete="off"
              value={form.token}
              onChange={(e) => setForm({ ...form, token: e.target.value })}
              onKeyDown={onEnter}
            />
          </div>
          <div className="settings-row">
            <label htmlFor={`${id}-pass`}>Frase-senha</label>
            <input
              id={`${id}-pass`}
              type="password"
              autoComplete="off"
              value={form.passphrase}
              onChange={(e) => setForm({ ...form, passphrase: e.target.value })}
              onKeyDown={onEnter}
            />
            <small>
              Cifra as notas antes de saírem do computador. Digite a mesma no celular. Se perder,
              não há como recuperar: é só configurar de novo.
            </small>
          </div>
          <div className="trash-actions">
            <button type="button" disabled={!ready || busy} onClick={connect}>
              {busy ? 'Ligando…' : 'Ligar'}
            </button>
          </div>
        </>
      )}

      {connected && (
        <>
          <p className="phone-sync-server">{info.serverUrl}</p>
          <p className="settings-note">
            {info.lastSyncAt
              ? `Última sincronização: ${new Date(info.lastSyncAt).toLocaleString()}`
              : 'Ainda não sincronizou.'}
            {info.lastImported > 0 && ` · ${info.lastImported} revisões novas do celular`}
          </p>
          <div className="trash-actions">
            <button type="button" disabled={busy} onClick={() => void run(phone.syncNow)}>
              {busy ? 'Sincronizando…' : 'Sincronizar agora'}
            </button>
            <button type="button" disabled={busy} onClick={() => void run(() => phone.save(null))}>
              Desligar
            </button>
          </div>
        </>
      )}

      {(failure ?? problem) && (
        <p className="settings-error" role="alert">
          {problem ?? failure}
        </p>
      )}
    </fieldset>
  )
}
