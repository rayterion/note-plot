// Atualização automática via electron-updater (lê as releases publicadas e baixa o instalador NSIS).

import type { AppUpdater, ProgressInfo, UpdateInfo } from 'electron-updater'
import type { Unsubscribe, UpdateEvent, Updater } from '../../core/ports'

/** app-update.yml apontando para um servidor próprio (testes; o app instalado usa o gerado no build). */
export const updateConfigYml = (url: string): string =>
  `provider: generic\nurl: ${url}\nupdaterCacheDirName: note-plot-updater\n`

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

export class ElectronUpdater implements Updater {
  constructor(
    private readonly updater: AppUpdater,
    log: (...args: unknown[]) => void = console.warn
  ) {
    updater.autoDownload = true
    // Sem "Reiniciar agora", a versão baixada é instalada quando o app fecha.
    updater.autoInstallOnAppQuit = true
    updater.logger = { info: () => {}, warn: log, error: log }
  }

  async check(): Promise<void> {
    const result = await this.updater.checkForUpdates()
    // Espera o download: falhas dele rejeitam aqui (e também chegam pelo evento 'error').
    await result?.downloadPromise
  }

  quitAndInstall(): void {
    // Silencioso (mesma pasta da instalação atual) e reabre o app depois.
    this.updater.quitAndInstall(true, true)
  }

  onEvent(listener: (event: UpdateEvent) => void): Unsubscribe {
    const handlers = {
      'checking-for-update': () => listener({ kind: 'checking' }),
      'update-available': (info: UpdateInfo) =>
        listener({ kind: 'available', version: info.version }),
      'update-not-available': () => listener({ kind: 'not-available' }),
      'download-progress': (p: ProgressInfo) => listener({ kind: 'progress', percent: p.percent }),
      'update-downloaded': (info: UpdateInfo) =>
        listener({ kind: 'downloaded', version: info.version }),
      error: (e: unknown) => listener({ kind: 'error', message: message(e) })
    }
    const emitter = this.updater as unknown as NodeJS.EventEmitter
    for (const [name, handler] of Object.entries(handlers)) emitter.on(name, handler)
    return () => {
      for (const [name, handler] of Object.entries(handlers)) emitter.off(name, handler)
    }
  }
}
