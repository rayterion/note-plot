import { expect, test } from '@playwright/test'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { launch, pickFolder, tempDir } from './helpers'

test('primeira abertura pede a pasta e depois mostra o canvas', async () => {
  const userData = await tempDir('cfg')
  const notes = await tempDir('notes')
  const launched = await launch(userData)
  try {
    await expect(launched.win.getByText('Bem-vindo ao Note Plot')).toBeVisible()

    await pickFolder(launched, notes)

    await expect(launched.win.getByTestId('folder-path')).toHaveText(notes)
  } finally {
    await launched.app.close()
  }
})

test('nas aberturas seguintes abre direto a última pasta', async () => {
  const userData = await tempDir('cfg')
  const notes = await tempDir('notes')
  const first = await launch(userData)
  await pickFolder(first, notes)
  await first.app.close()

  const second = await launch(userData)
  try {
    await expect(second.win.getByTestId('canvas')).toBeVisible()
    await expect(second.win.getByTestId('folder-path')).toHaveText(notes)
  } finally {
    await second.app.close()
  }
})

test('a config fica na pasta local da máquina, não na pasta de notas', async () => {
  const userData = await tempDir('cfg')
  const notes = await tempDir('notes')
  const launched = await launch(userData)
  await pickFolder(launched, notes)
  await launched.app.close()

  const config = JSON.parse(await readFile(join(userData, 'config.json'), 'utf8'))
  expect(config.lastFolder).toBe(notes)
  expect(await readdir(notes)).not.toContain('config.json')
})

test('pasta sumida: avisa, não apaga nada e deixa escolher outra', async () => {
  const userData = await tempDir('cfg')
  const gone = join(await tempDir('gone'), 'drive-desmontado')
  await mkdir(userData, { recursive: true })
  await writeFile(
    join(userData, 'config.json'),
    JSON.stringify({ lastFolder: gone, recentFolders: [gone] })
  )
  const other = await tempDir('notes')
  const launched = await launch(userData)
  try {
    await expect(launched.win.getByText('Pasta não encontrada')).toBeVisible()
    await expect(launched.win.getByText(gone)).toBeVisible()
    await expect(launched.win.getByText(/nada foi apagado/i)).toBeVisible()

    await pickFolder(launched, other)

    await expect(launched.win.getByTestId('folder-path')).toHaveText(other)
  } finally {
    await launched.app.close()
  }
})
