// Detecta o sistema de arquivos de uma pasta no Linux para decidir entre eventos nativos e polling.

import { readFileSync } from 'node:fs'

export interface Mount {
  mountPoint: string
  fsType: string
}

/** Sistemas de arquivos em que eventos do inotify não são confiáveis (NTFS/FAT via FUSE, rede, WSL). */
const POLLING_TYPES = new Set([
  'ntfs',
  'ntfs3',
  'fuseblk',
  'vfat',
  'exfat',
  'cifs',
  'smb3',
  'nfs',
  'nfs4',
  '9p',
  'drvfs'
])

const unescape = (field: string): string =>
  field.replace(/\\([0-7]{3})/g, (_m, oct: string) => String.fromCharCode(parseInt(oct, 8)))

export function parseMounts(text: string): Mount[] {
  return text
    .split('\n')
    .map((line) => line.trim().split(/\s+/))
    .filter((fields) => fields.length >= 3)
    .map(([, mountPoint, fsType]) => ({ mountPoint: unescape(mountPoint!), fsType: fsType! }))
}

export function fsTypeFor(path: string, mounts: Mount[]): string | null {
  const best = mounts
    .filter(
      ({ mountPoint }) =>
        path === mountPoint ||
        path.startsWith(mountPoint.endsWith('/') ? mountPoint : `${mountPoint}/`)
    )
    .sort((a, b) => b.mountPoint.length - a.mountPoint.length)[0]
  return best?.fsType ?? null
}

export const needsPolling = (fsType: string | null): boolean =>
  fsType !== null && POLLING_TYPES.has(fsType)

/** No Linux, consulta /proc/mounts. Em outros sistemas usa eventos nativos (a releitura periódica cobre o resto). */
export function shouldPoll(folder: string): boolean {
  if (process.platform !== 'linux') return false
  try {
    return needsPolling(fsTypeFor(folder, parseMounts(readFileSync('/proc/mounts', 'utf8'))))
  } catch {
    return false
  }
}
