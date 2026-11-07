// A suíte roda sem janela na tela no Linux (scripts/e2eDisplayArgs.ts). Estes testes garantem que
// esse modo continua sendo um app de verdade, e não uma janela de 1×1 onde nada recebe clique.

import { expect, test } from '@playwright/test'
import { launch, pickFolder, tempDir, type Launched } from './helpers'

const hidden = process.platform === 'linux' && process.env['NOTE_PLOT_E2E_HEADED'] !== '1'

let launched: Launched

test.afterEach(async () => {
  await launched.app.close()
})

test('a janela abre no tamanho normal do app', async () => {
  launched = await launch(await tempDir('display-config'))

  const bounds = await launched.app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0]!.getBounds()
  )
  expect(bounds).toMatchObject({ width: 1280, height: 800 })
})

test('a página desenha quadros, recebe foco e fica visível', async () => {
  launched = await launch(await tempDir('display-config'))
  const { win } = launched

  await win.waitForLoadState()
  const frames = await win.evaluate<number>(`new Promise((resolve) => {
    let count = 0
    const tick = () => (++count < 10 ? requestAnimationFrame(tick) : resolve(count))
    requestAnimationFrame(tick)
  })`)
  expect(frames).toBe(10)
  expect(await win.evaluate('document.visibilityState')).toBe('visible')
  expect(await win.evaluate('document.hasFocus()')).toBe(true)
})

test('funciona sem acesso nenhum ao desktop, com clique de verdade', async () => {
  test.skip(!hidden, 'só faz sentido no modo sem janela')

  launched = await launch(await tempDir('display-config'), {
    NOTE_PLOT_SEMANTIC: 'off',
    DISPLAY: '',
    WAYLAND_DISPLAY: ''
  })
  await pickFolder(launched, await tempDir('display-notes'))

  await expect(launched.win.getByTestId('canvas')).toBeVisible()
})
