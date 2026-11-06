import { watch } from 'chokidar'
import { basename, relative, sep } from 'node:path'
import type { FolderChange, FolderWatcher, Unsubscribe } from '../../core/ports'
import { shouldPoll } from './mounts'

export interface WatcherOptions {
  /** Junta rajadas de eventos (ex.: um sync gravando vários arquivos) num só aviso. */
  debounceMs?: number
  /** Releitura periódica de segurança; 0 desliga. */
  rescanMs?: number
  usePolling?: (folder: string) => boolean
  pollIntervalMs?: number
}

const META_DIR = '.noteplot'

function classify(folder: string, path: string): FolderChange | null {
  const parts = relative(folder, path).split(sep)
  const name = basename(path)
  if (parts[0] === META_DIR) {
    // O resto de .noteplot/ai/ é gravado pelo próprio app: avisar criaria um laço de respostas.
    if (parts[1] === 'ai') return name === 'commands.json' ? { kind: 'ai' } : null
    return name.endsWith('.json') ? { kind: 'meta', fileName: name } : null
  }
  if (parts.length === 1 && /\.txt$/i.test(name)) return { kind: 'note', fileName: name }
  return null
}

/** Arquivos ocultos (inclusive os temporários da escrita atômica) são ignorados, exceto a pasta de metadados. */
const ignored = (path: string): boolean => {
  const name = basename(path)
  return name !== META_DIR && name.startsWith('.')
}

export class ChokidarFolderWatcher implements FolderWatcher {
  constructor(private readonly options: WatcherOptions = {}) {}

  watch(folder: string, onChange: (change: FolderChange) => void): Unsubscribe {
    const {
      debounceMs = 300,
      rescanMs = 10_000,
      usePolling = shouldPoll,
      pollIntervalMs = 2000
    } = this.options
    let stopped = false
    let pending: FolderChange | null = null
    let timer: NodeJS.Timeout | null = null

    const emit = (change: FolderChange) => {
      if (stopped) return
      pending = change
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        timer = null
        const c = pending
        pending = null
        if (c && !stopped) onChange(c)
      }, debounceMs)
    }

    const polling = usePolling(folder)
    const watcher = watch(folder, {
      ignoreInitial: true,
      // .noteplot/reviews/<noteId>/<revisão>.json fica três níveis abaixo da pasta.
      depth: 3,
      ignored,
      usePolling: polling,
      interval: pollIntervalMs,
      binaryInterval: pollIntervalMs,
      awaitWriteFinish: { stabilityThreshold: Math.min(200, debounceMs), pollInterval: 50 }
    })
    const onEvent = (path: string) => {
      const change = classify(folder, path)
      if (change) emit(change)
    }
    watcher.on('add', onEvent).on('change', onEvent).on('unlink', onEvent)
    watcher.on('error', (error) => console.warn('Erro ao vigiar a pasta:', error))

    const rescan =
      rescanMs > 0 ? setInterval(() => !stopped && onChange({ kind: 'rescan' }), rescanMs) : null

    return () => {
      stopped = true
      if (timer) clearTimeout(timer)
      if (rescan) clearInterval(rescan)
      void watcher.close()
    }
  }
}
