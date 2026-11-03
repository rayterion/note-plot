import { expect, test } from '@playwright/test'
import { launch, tempDir } from './helpers'

test('abre a janela com o título do app e sem acesso direto ao Node', async () => {
  const { app, win } = await launch(await tempDir('cfg'))
  try {
    await expect(win).toHaveTitle('Note Plot')
    const hasRequire = await win.evaluate(
      () => typeof (globalThis as { require?: unknown }).require
    )
    expect(hasRequire).toBe('undefined')
  } finally {
    await app.close()
  }
})
