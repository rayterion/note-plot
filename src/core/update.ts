// Atualização automática: quando ligar, e o estado que a janela mostra (disponível, baixando, pronta, erro).

import type { UpdateEvent, Updater } from './ports'

export type UpdateStatus =
  /** Dev, .deb, macOS: nada a mostrar. */
  | { state: 'disabled' }
  | { state: 'idle' }
  | { state: 'checking' }
  | { state: 'available'; version: string }
  | { state: 'downloading'; version: string | null; percent: number }
  /** Baixada: instala ao reiniciar pelo aviso ou ao fechar o app. */
  | { state: 'ready'; version: string }
  | { state: 'error'; message: string }

export type UpdateMode =
  | { kind: 'off' }
  /** App instalado: lê as versões publicadas (app-update.yml gerado pelo electron-builder). */
  | { kind: 'release'; target: 'nsis' | 'appimage' }
  /** Fora do app instalado, contra um servidor local (testes). */
  | { kind: 'test'; url: string }

export interface UpdateModeInput {
  isPackaged: boolean
  platform: NodeJS.Platform
  env: Record<string, string | undefined>
}

/**
 * Só se atualizam o app instalado pelo NSIS (Windows) e o AppImage (Linux). O AppImage se reconhece
 * pela variável APPIMAGE, que o próprio AppImage define; o .deb não tem como se trocar sozinho e fica
 * de fora sem procurar nada (logo, sem aviso de erro).
 * NOTE_PLOT_UPDATES=off desliga; NOTE_PLOT_UPDATE_URL aponta para um servidor de teste, mas só fora do
 * app instalado, para ninguém redirecionar as atualizações de quem usa o app.
 */
export function updateMode({ isPackaged, platform, env }: UpdateModeInput): UpdateMode {
  if (env['NOTE_PLOT_UPDATES'] === 'off') return { kind: 'off' }
  if (isPackaged) {
    if (platform === 'win32') return { kind: 'release', target: 'nsis' }
    if (platform === 'linux' && env['APPIMAGE']) return { kind: 'release', target: 'appimage' }
    return { kind: 'off' }
  }
  const url = env['NOTE_PLOT_UPDATE_URL']
  return url ? { kind: 'test', url } : { kind: 'off' }
}

export function nextUpdateStatus(status: UpdateStatus, event: UpdateEvent): UpdateStatus {
  // Uma versão já baixada só dá lugar a uma versão ainda mais nova.
  if (status.state === 'ready' && event.kind !== 'available' && event.kind !== 'downloaded') {
    return status
  }
  switch (event.kind) {
    case 'checking':
      return { state: 'checking' }
    case 'available':
      return { state: 'available', version: event.version }
    case 'not-available':
      return { state: 'idle' }
    case 'progress': {
      const version =
        status.state === 'available' || status.state === 'downloading' ? status.version : null
      return { state: 'downloading', version, percent: Math.round(event.percent) }
    }
    case 'downloaded':
      return { state: 'ready', version: event.version }
    case 'error':
      return { state: 'error', message: event.message }
  }
}

export interface UpdateService {
  status(): UpdateStatus
  /** Procura e baixa. Nunca rejeita: falhas viram status. */
  check(): Promise<void>
  /** Reinicia instalando a versão baixada; sem versão pronta, não faz nada. */
  install(): void
  dispose(): void
}

export interface UpdateOptions {
  updater: Updater
  onStatus: (status: UpdateStatus) => void
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

const same = (a: UpdateStatus, b: UpdateStatus) => JSON.stringify(a) === JSON.stringify(b)

export function createUpdates({ updater, onStatus }: UpdateOptions): UpdateService {
  let status: UpdateStatus = { state: 'idle' }
  let running: Promise<void> | null = null

  function apply(event: UpdateEvent): void {
    const next = nextUpdateStatus(status, event)
    if (same(next, status)) return
    status = next
    onStatus(status)
  }

  const stop = updater.onEvent(apply)

  return {
    status: () => status,

    check() {
      running ??= (async () => {
        try {
          await updater.check()
        } catch (e) {
          apply({ kind: 'error', message: message(e) })
        } finally {
          running = null
        }
      })()
      return running
    },

    install() {
      if (status.state !== 'ready') return
      try {
        updater.quitAndInstall()
      } catch (e) {
        status = { state: 'error', message: message(e) }
        onStatus(status)
      }
    },

    dispose: stop
  }
}
