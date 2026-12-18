// Sincronização do computador com o celular: um ciclo envia o baralho (se mudou), envia as revisões
// que o servidor ainda não tem e traz as que o celular fez.
//
// O estado do ciclo (o que o servidor já tem, até onde se leu) fica só em memória: ao abrir o app o
// primeiro ciclo relê tudo, e o servidor ignora o que já recebeu. Em disco ficam apenas o endereço, o
// token e a frase-senha, na config local desta máquina (nunca na pasta de notas).
//
// Nada aqui lança: o ciclo sempre termina com um "como está" (`PhoneSyncInfo`) que a tela mostra.

import type { NoteView } from './board'
import type { Block, PhoneSyncConfig, Review } from './model'
import { buildSnapshot } from './phoneSnapshot'
import type { LocalConfigStore, SyncRemote } from './ports'
import type { StudyData } from './studyService'
import { SyncError, syncReviews, uploadDeck, type SyncErrorKind } from './sync'

/** O que o ciclo lê da pasta aberta. */
export interface PhoneSyncSource {
  notes: NoteView[]
  blocks: Block[]
  data: StudyData
}

export interface PhoneSyncDeps {
  config: LocalConfigStore
  createRemote: (config: PhoneSyncConfig) => SyncRemote
  /** null = nenhuma pasta aberta (nada a enviar, e não é erro). */
  read: () => Promise<PhoneSyncSource | null>
  /** Grava as revisões vindas do celular; devolve quantas eram novas. */
  importReviews: (reviews: Review[]) => Promise<number>
  now: () => Date
  /** Chamado quando chegaram revisões novas: a janela precisa se atualizar. */
  onImported?: (count: number) => void
  /** Falha que não é do servidor (bug, disco): vai para o log. */
  onError?: (error: unknown) => void
  /** Espera depois da última mudança antes de sincronizar. */
  debounceMs?: number
  /** De quanto em quanto tempo olha se o celular mandou revisões. */
  pollMs?: number
}

export interface PhoneSyncError {
  kind: SyncErrorKind | 'unknown'
  message: string
}

export interface PhoneSyncInfo {
  /** off = sem configuração; syncing = ciclo em andamento. */
  state: 'off' | 'idle' | 'syncing'
  serverUrl: string
  /** Os segredos nunca saem do núcleo: a tela só sabe se estão preenchidos. */
  tokenSet: boolean
  passphraseSet: boolean
  /** Fim do último ciclo que terminou bem. */
  lastSyncAt: string | null
  lastError: PhoneSyncError | null
  /** Revisões novas trazidas do celular no último ciclo. */
  lastImported: number
}

/** Como a tela mostra a sincronização quando não há com quem sincronizar. */
export const PHONE_SYNC_OFF: PhoneSyncInfo = {
  state: 'off',
  serverUrl: '',
  tokenSet: false,
  passphraseSet: false,
  lastSyncAt: null,
  lastError: null,
  lastImported: 0
}

export interface PhoneSync {
  info(): Promise<PhoneSyncInfo>
  /** Guarda (ou, com null, apaga) a configuração e recomeça do zero. */
  configure(config: PhoneSyncConfig | null): Promise<PhoneSyncInfo>
  sync(): Promise<PhoneSyncInfo>
  /** O servidor já tem esta revisão? Se tem, desfazê-la aqui não adianta: ela voltaria. */
  isSent(reviewId: string): boolean
  /** Algo mudou (nota, card, revisão): sincroniza daqui a pouco, uma vez só. */
  changed(): void
  /** Sincroniza agora e depois de tempos em tempos. */
  start(): void
  stop(): void
}

const DEFAULT_DEBOUNCE_MS = 5_000
const DEFAULT_POLL_MS = 3 * 60_000

function describe(error: unknown): PhoneSyncError {
  if (error instanceof SyncError) return { kind: error.kind, message: error.message }
  return { kind: 'unknown', message: 'Falha inesperada ao sincronizar' }
}

export function createPhoneSync(deps: PhoneSyncDeps): PhoneSync {
  const debounceMs = deps.debounceMs ?? DEFAULT_DEBOUNCE_MS
  const pollMs = deps.pollMs ?? DEFAULT_POLL_MS

  // Memória do ciclo (ver o cabeçalho do arquivo).
  let known = new Set<string>()
  let cursor = 0
  let deckFingerprint: string | null = null
  let lastSyncAt: string | null = null
  let lastError: PhoneSyncError | null = null
  let lastImported = 0

  // Sobe a cada `configure`: um ciclo que começou com a configuração antiga para antes de falar com a rede.
  let generation = 0
  let inFlight: Promise<PhoneSyncInfo> | null = null
  let debounceTimer: ReturnType<typeof setTimeout> | null = null
  let pollTimer: ReturnType<typeof setInterval> | null = null

  function forget(): void {
    generation++
    known = new Set()
    cursor = 0
    deckFingerprint = null
    lastSyncAt = null
    lastError = null
    lastImported = 0
  }

  async function info(): Promise<PhoneSyncInfo> {
    const cfg = (await deps.config.load()).phoneSync
    return {
      state: !cfg ? 'off' : inFlight ? 'syncing' : 'idle',
      serverUrl: cfg?.serverUrl ?? '',
      tokenSet: !!cfg?.token,
      passphraseSet: !!cfg?.passphrase,
      lastSyncAt,
      lastError,
      lastImported
    }
  }

  async function cycle(): Promise<void> {
    const cfg = (await deps.config.load()).phoneSync
    if (!cfg) return
    const mine = generation
    try {
      const source = await deps.read()
      if (!source || mine !== generation) return
      const remote = deps.createRemote(cfg)

      const snapshot = buildSnapshot({
        notes: source.notes,
        blocks: source.blocks,
        cards: source.data.cards,
        settings: source.data.settings,
        now: deps.now()
      })
      const sent = await uploadDeck(remote, snapshot, cfg.passphrase, deckFingerprint)
      if (mine !== generation) return
      deckFingerprint = sent.fingerprint

      const pending = source.data.reviews.filter((r) => !known.has(r.id))
      const done = await syncReviews(remote, { cursor, pending })
      if (mine !== generation) return
      for (const r of pending) known.add(r.id)
      for (const r of done.incoming) known.add(r.id)
      cursor = done.cursor

      const local = new Set(source.data.reviews.map((r) => r.id))
      const fresh = done.incoming.filter((r) => !local.has(r.id))
      lastImported = fresh.length > 0 ? await deps.importReviews(fresh) : 0
      if (lastImported > 0) deps.onImported?.(lastImported)

      lastSyncAt = deps.now().toISOString()
      lastError = null
    } catch (error) {
      lastError = describe(error)
      if (!(error instanceof SyncError)) deps.onError?.(error)
    }
  }

  function sync(): Promise<PhoneSyncInfo> {
    if (inFlight) return inFlight
    const run = cycle().then(
      () => {
        inFlight = null
        return info()
      },
      (error: unknown) => {
        inFlight = null
        deps.onError?.(error)
        return info()
      }
    )
    inFlight = run
    return run
  }

  function clearDebounce(): void {
    if (debounceTimer) clearTimeout(debounceTimer)
    debounceTimer = null
  }

  return {
    info,

    async configure(next) {
      if (next === null) {
        const { phoneSync: _removed, ...rest } = await deps.config.load()
        void _removed
        await deps.config.save(rest)
      } else {
        const clean: PhoneSyncConfig = {
          serverUrl: next.serverUrl.trim().replace(/\/+$/, ''),
          token: next.token.trim(),
          passphrase: next.passphrase
        }
        if (!clean.serverUrl || !clean.token || !clean.passphrase) {
          throw new Error('Preencha o endereço, o token e a frase-senha')
        }
        await deps.config.save({ ...(await deps.config.load()), phoneSync: clean })
      }
      forget()
      return info()
    },

    sync,

    isSent: (reviewId) => known.has(reviewId),

    changed() {
      clearDebounce()
      debounceTimer = setTimeout(() => {
        debounceTimer = null
        void sync()
      }, debounceMs)
    },

    start() {
      void sync()
      if (pollTimer) clearInterval(pollTimer)
      pollTimer = setInterval(() => void sync(), pollMs)
    },

    stop() {
      clearDebounce()
      if (pollTimer) clearInterval(pollTimer)
      pollTimer = null
    }
  }
}
