import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import type { LocalConfig, PhoneSyncConfig } from '../../core/model'
import type { LocalConfigStore } from '../../core/ports'
import { isTheme } from '../../core/theme'
import { writeFileAtomic } from './atomicWrite'

function readPhoneSync(value: unknown): PhoneSyncConfig | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const { serverUrl, token, passphrase } = value as Record<string, unknown>
  return typeof serverUrl === 'string' &&
    typeof token === 'string' &&
    typeof passphrase === 'string'
    ? { serverUrl, token, passphrase }
    : undefined
}

/** Config local da máquina. O caminho vem de fora (userData do Electron). */
export class JsonLocalConfigStore implements LocalConfigStore {
  constructor(private readonly file: string) {}

  async load(): Promise<LocalConfig> {
    let raw: Record<string, unknown> = {}
    try {
      const parsed: unknown = JSON.parse(await readFile(this.file, 'utf8'))
      if (typeof parsed === 'object' && parsed !== null) raw = parsed as Record<string, unknown>
    } catch {
      // Sem config ou config corrompida: começa do zero.
    }
    return {
      lastFolder: typeof raw.lastFolder === 'string' ? raw.lastFolder : null,
      recentFolders: Array.isArray(raw.recentFolders)
        ? raw.recentFolders.filter((f): f is string => typeof f === 'string')
        : [],
      ...(typeof raw.installId === 'string' ? { installId: raw.installId } : {}),
      ...(readPhoneSync(raw.phoneSync) ? { phoneSync: readPhoneSync(raw.phoneSync) } : {}),
      ...(isTheme(raw.theme) ? { theme: raw.theme } : {})
    }
  }

  async save(config: LocalConfig): Promise<void> {
    await writeFileAtomic(this.file, JSON.stringify(config, null, 2) + '\n')
  }
}

/** Id desta instalação, criado na primeira vez e guardado na config local. */
export async function ensureInstallId(store: LocalConfigStore): Promise<string> {
  const config = await store.load()
  if (config.installId) return config.installId
  const installId = randomUUID()
  await store.save({ ...config, installId })
  return installId
}
