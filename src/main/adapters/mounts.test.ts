import { describe, expect, it } from 'vitest'
import { fsTypeFor, needsPolling, parseMounts } from './mounts'

const PROC_MOUNTS = `sysfs /sys sysfs rw 0 0
/dev/nvme0n1p2 / ext4 rw,relatime 0 0
/dev/sda1 /media/user/G fuseblk rw,nosuid 0 0
/dev/sda2 /mnt/Meus\\040Docs ntfs3 rw 0 0
//server/share /mnt/rede cifs rw 0 0
`

describe('parseMounts', () => {
  it('reads mount points and types, decoding escaped spaces', () => {
    expect(parseMounts(PROC_MOUNTS)).toContainEqual({
      mountPoint: '/mnt/Meus Docs',
      fsType: 'ntfs3'
    })
    expect(parseMounts(PROC_MOUNTS)).toContainEqual({ mountPoint: '/', fsType: 'ext4' })
  })

  it('ignores blank or malformed lines', () => {
    expect(parseMounts('\n  \nlixo\n')).toEqual([])
  })
})

describe('fsTypeFor', () => {
  const mounts = parseMounts(PROC_MOUNTS)

  it('uses the longest matching mount point', () => {
    expect(fsTypeFor('/media/user/G/notas', mounts)).toBe('fuseblk')
    expect(fsTypeFor('/home/user/notas', mounts)).toBe('ext4')
  })

  it('does not match a mount point that is only a name prefix', () => {
    expect(fsTypeFor('/media/user/Gx/notas', mounts)).toBe('ext4')
  })

  it('handles paths with spaces and the mount point itself', () => {
    expect(fsTypeFor('/mnt/Meus Docs', mounts)).toBe('ntfs3')
  })

  it('returns null when nothing matches', () => {
    expect(fsTypeFor('relativo', [])).toBeNull()
  })
})

describe('needsPolling', () => {
  it.each([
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
  ])('polls on %s', (type) => expect(needsPolling(type)).toBe(true))

  it.each(['ext4', 'btrfs', 'xfs', null])('uses native events on %s', (type) => {
    expect(needsPolling(type)).toBe(false)
  })
})
