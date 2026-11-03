// Decide o que fazer ao abrir o app: abrir a última pasta ou pedir uma.

import type { LocalConfig } from './model'

const MAX_RECENTS = 10

export type StartupState =
  | { kind: 'open'; folder: string }
  | { kind: 'choose'; reason: 'first-run' }
  | { kind: 'choose'; reason: 'missing'; missingFolder: string }

export async function decideStartup(
  config: LocalConfig,
  folderExists: (folder: string) => Promise<boolean>
): Promise<StartupState> {
  if (!config.lastFolder) return { kind: 'choose', reason: 'first-run' }
  if (!(await folderExists(config.lastFolder))) {
    return { kind: 'choose', reason: 'missing', missingFolder: config.lastFolder }
  }
  return { kind: 'open', folder: config.lastFolder }
}

export function rememberFolder(config: LocalConfig, folder: string): LocalConfig {
  const recentFolders = [folder, ...config.recentFolders.filter((f) => f !== folder)].slice(
    0,
    MAX_RECENTS
  )
  return { ...config, lastFolder: folder, recentFolders }
}
