// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SyncError } from '../../core/sync'
import { App } from './App'
import { CONFIG, card, lab, sampleCards, type Lab } from './testing'

afterEach(cleanup)

async function open(l: Lab, { connected = true, notes = sampleCards } = {}) {
  await l.publish(notes)
  if (connected) {
    await l.engine.start()
    await l.engine.configure(CONFIG)
    await l.engine.sync()
  }
  const user = userEvent.setup()
  render(<App engine={l.engine} defaultServerUrl={CONFIG.serverUrl} autoSync={false} />)
  // O app lê o aparelho ao abrir; só depois há tela para mexer.
  await waitFor(() => expect(screen.queryByText(/carregando/i)).toBeNull())
  return user
}

const button = (name: RegExp | string) => screen.getByRole('button', { name })

describe('first run (Setup)', () => {
  it('asks for the server, token and passphrase, with this address already filled in', async () => {
    const l = lab()
    await open(l, { connected: false })

    expect(await screen.findByLabelText(/endereço do servidor/i)).toHaveProperty(
      'value',
      CONFIG.serverUrl
    )
    expect((screen.getByLabelText(/^token/i) as HTMLInputElement).type).toBe('password')
    expect((screen.getByLabelText(/frase-senha/i) as HTMLInputElement).type).toBe('password')
    expect(button(/conectar/i)).toHaveProperty('disabled', true)
  })

  it('connects, downloads the deck and lands on the decks', async () => {
    const l = lab()
    const user = await open(l, { connected: false })
    await user.type(await screen.findByLabelText(/^token/i), CONFIG.token)
    await user.type(screen.getByLabelText(/frase-senha/i), CONFIG.passphrase)

    await user.click(button(/conectar/i))

    expect(await screen.findByRole('button', { name: /estudar tudo/i })).toBeTruthy()
    expect(screen.getByText('Biologia')).toBeTruthy()
    expect(screen.getByText('História')).toBeTruthy()
  })

  it('a wrong passphrase stays on Setup, says why, and leaves the app unconfigured', async () => {
    const l = lab()
    const user = await open(l, { connected: false })
    await user.type(await screen.findByLabelText(/^token/i), CONFIG.token)
    await user.type(screen.getByLabelText(/frase-senha/i), 'errada')

    await user.click(button(/conectar/i))

    expect((await screen.findByRole('alert')).textContent).toMatch(/frase-senha não abre/i)
    expect(screen.getByLabelText(/^token/i)).toBeTruthy()
    expect(l.engine.status().configured).toBe(false)
  })

  it('a wrong token says so', async () => {
    const l = lab()
    const user = await open(l, { connected: false })
    l.remote.failNext = new SyncError('auth', 'Token recusado pelo servidor')
    await user.type(await screen.findByLabelText(/^token/i), 'x')
    await user.type(screen.getByLabelText(/frase-senha/i), 'y')

    await user.click(button(/conectar/i))

    expect((await screen.findByRole('alert')).textContent).toMatch(/recusou o token/i)
  })

  it('Enter in the last field connects', async () => {
    const l = lab()
    const user = await open(l, { connected: false })
    await user.type(await screen.findByLabelText(/^token/i), CONFIG.token)

    await user.type(screen.getByLabelText(/frase-senha/i), `${CONFIG.passphrase}{Enter}`)

    expect(await screen.findByRole('button', { name: /estudar tudo/i })).toBeTruthy()
  })
})

describe('decks', () => {
  it('lists the decks with how many cards are due and the total', async () => {
    const l = lab()
    await open(l)

    expect(screen.getByRole('button', { name: /estudar tudo \(3\)/i })).toBeTruthy()
    const biologia = screen.getByRole('button', { name: /biologia/i })
    expect(within(biologia).getByText('2')).toBeTruthy()
    const historia = screen.getByRole('button', { name: /história/i })
    expect(within(historia).getByText('1')).toBeTruthy()
  })

  it('says the computer has not sent the cards yet instead of showing an empty list', async () => {
    const l = lab()
    await l.engine.start()
    await l.engine.configure(CONFIG)
    await l.engine.sync()
    render(<App engine={l.engine} defaultServerUrl={CONFIG.serverUrl} autoSync={false} />)

    expect(await screen.findByText(/ainda não enviou/i)).toBeTruthy()
  })

  it('celebrates when nothing is due', async () => {
    const l = lab()
    await open(l, { notes: [card('A', 'P?\n---\nR')] })
    await act(async () => {
      await l.engine.answer('A', 3, 1000)
    })

    expect(await screen.findByText(/tudo em dia/i)).toBeTruthy()
  })

  it('shows how many answers are waiting to be sent, and sends them with the sync button', async () => {
    const l = lab()
    const user = await open(l)
    await act(async () => {
      await l.engine.answer('A', 3, 1000)
    })
    expect(await screen.findByText(/1 resposta para enviar/i)).toBeTruthy()

    await user.click(button(/sincronizar/i))

    await waitFor(() => expect(screen.queryByText(/para enviar/i)).toBeNull())
    expect(l.remote.reviews).toHaveLength(1)
  })

  it('a failed sync shows the reason and keeps what was studied', async () => {
    const l = lab()
    const user = await open(l)
    await act(async () => {
      await l.engine.answer('A', 3, 1000)
    })
    l.remote.failNext = new SyncError('network', 'Sem conexão com o servidor')

    await user.click(button(/sincronizar/i))

    expect((await screen.findByRole('alert')).textContent).toMatch(/sem conexão/i)
    expect(l.engine.status().pending).toBe(1)
  })
})

describe('reviewing', () => {
  it('shows the title and the question first, with the answer hidden', async () => {
    const l = lab()
    const user = await open(l)

    await user.click(button(/biologia/i))

    expect(await screen.findByRole('heading', { name: /card a/i })).toBeTruthy()
    expect(screen.getByText(/qual é a organela da respiração/i)).toBeTruthy()
    expect(screen.queryByText(/mitocôndria/i)).toBeNull()
    expect(button(/mostrar resposta/i)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^bom/i })).toBeNull()
  })

  it('reveals the answer with formatting and offers the four buttons with their intervals', async () => {
    const l = lab()
    const user = await open(l)
    await user.click(button(/biologia/i))

    await user.click(await screen.findByRole('button', { name: /mostrar resposta/i }))

    const bold = screen.getByText('mitocôndria')
    expect(bold.tagName).toBe('STRONG')
    for (const name of [/^errei/i, /^difícil/i, /^bom/i, /^fácil/i]) {
      expect(button(name).textContent).toMatch(/\d+ ?(min|d|h|m)/)
    }
  })

  it('answering records it, moves to the next card, and ends with a summary', async () => {
    const l = lab()
    const user = await open(l)
    await user.click(button(/estudar tudo/i))

    await user.click(await screen.findByRole('button', { name: /mostrar resposta/i }))
    await user.click(button(/^bom/i))

    expect(await screen.findByRole('heading', { name: /card b/i })).toBeTruthy()
    expect(l.engine.status().pending).toBe(1)

    await user.click(button(/mostrar resposta/i))
    await user.click(button(/^bom/i))
    await user.click(await screen.findByRole('button', { name: /mostrar resposta/i }))
    await user.click(button(/^fácil/i))

    expect(await screen.findByText(/tudo revisado/i)).toBeTruthy()
    expect(screen.getByText(/3 cards/i)).toBeTruthy()
    expect(l.engine.queue()).toEqual([])
  })

  it('a fill-in-the-blank card hides the answer, then shows it highlighted', async () => {
    const l = lab()
    const user = await open(l, { notes: [sampleCards[1]!] })
    await user.click(button(/estudar tudo/i))

    expect(await screen.findByTestId('blank')).toBeTruthy()
    expect(screen.queryByText('Paris')).toBeNull()

    await user.click(button(/mostrar resposta/i))

    expect(screen.getByTestId('answer').textContent).toBe('Paris')
    expect(screen.queryByTestId('blank')).toBeNull()
  })

  it('a card that is only a title has just the answer side', async () => {
    const l = lab()
    const user = await open(l, { notes: [card('A', 'Só o conteúdo, sem pergunta')] })
    await user.click(button(/estudar tudo/i))

    expect(screen.queryByText(/só o conteúdo/i)).toBeNull()
    await user.click(await screen.findByRole('button', { name: /mostrar resposta/i }))

    expect(screen.getByText(/só o conteúdo/i)).toBeTruthy()
  })

  it('tapping the card reveals it too (the whole card is the target on a phone)', async () => {
    const l = lab()
    const user = await open(l)
    await user.click(button(/biologia/i))

    await user.click(await screen.findByTestId('review-card'))

    expect(screen.getByText('mitocôndria')).toBeTruthy()
  })

  it('keyboard: space reveals and 1 to 4 answer', async () => {
    const l = lab()
    const user = await open(l)
    await user.click(button(/estudar tudo/i))
    await screen.findByRole('heading', { name: /card a/i })

    await user.keyboard(' ')
    await user.keyboard('3')

    expect(await screen.findByRole('heading', { name: /card b/i })).toBeTruthy()
    expect(l.engine.status().pending).toBe(1)
  })

  it('shows progress while studying', async () => {
    const l = lab()
    const user = await open(l)
    await user.click(button(/estudar tudo/i))

    expect((await screen.findByTestId('review-progress')).textContent).toMatch(/1.*3/)
    await user.click(button(/mostrar resposta/i))
    await user.click(button(/^bom/i))

    expect((await screen.findByTestId('review-progress')).textContent).toMatch(/2.*3/)
  })

  it('undo brings the previous card back, and is disabled once it has been sent', async () => {
    const l = lab()
    const user = await open(l)
    await user.click(button(/estudar tudo/i))
    expect(button(/desfazer/i)).toHaveProperty('disabled', true)

    await user.click(await screen.findByRole('button', { name: /mostrar resposta/i }))
    await user.click(button(/^bom/i))
    await screen.findByRole('heading', { name: /card b/i })
    expect(button(/desfazer/i)).toHaveProperty('disabled', false)

    await user.click(button(/desfazer/i))

    expect(await screen.findByRole('heading', { name: /card a/i })).toBeTruthy()
    expect(l.engine.status().pending).toBe(0)

    await user.click(button(/mostrar resposta/i))
    await user.click(button(/^bom/i))
    await act(async () => void (await l.engine.sync()))
    await waitFor(() => expect(button(/desfazer/i)).toHaveProperty('disabled', true))
  })

  it('closing goes back to the decks with the counts updated', async () => {
    const l = lab()
    const user = await open(l)
    await user.click(button(/biologia/i))
    await user.click(await screen.findByRole('button', { name: /mostrar resposta/i }))
    await user.click(button(/^bom/i))

    await user.click(button(/fechar|encerrar|voltar/i))

    expect(await screen.findByRole('button', { name: /estudar tudo \(2\)/i })).toBeTruthy()
  })

  it('studying a single deck only shows its cards', async () => {
    const l = lab()
    const user = await open(l)

    await user.click(button(/história/i))

    expect(await screen.findByRole('heading', { name: /card c/i })).toBeTruthy()
    await user.click(button(/mostrar resposta/i))
    await user.click(button(/^bom/i))
    expect(await screen.findByText(/tudo revisado/i)).toBeTruthy()
  })
})

describe('settings and automatic sync', () => {
  it('syncs by itself when the app opens, if it is connected', async () => {
    const l = lab()
    await l.publish(sampleCards)
    await l.engine.start()
    await l.engine.configure(CONFIG)

    render(<App engine={l.engine} defaultServerUrl={CONFIG.serverUrl} />)

    expect(await screen.findByRole('button', { name: /estudar tudo \(3\)/i })).toBeTruthy()
  })

  it('syncs again when the app comes back to the foreground', async () => {
    const l = lab()
    await open(l)
    const sync = vi.spyOn(l.engine, 'sync')
    cleanup()
    render(<App engine={l.engine} defaultServerUrl={CONFIG.serverUrl} />)
    await waitFor(() => expect(sync).toHaveBeenCalledTimes(1))
    // A tela já está montada: os ouvintes do app (voltar ao primeiro plano) estão ligados.
    await screen.findByRole('button', { name: /estudar tudo/i })

    act(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
    })

    await waitFor(() => expect(sync.mock.calls.length).toBeGreaterThanOrEqual(2))
  })

  it('the settings show the server and let you disconnect, warning about unsent answers', async () => {
    const l = lab()
    const user = await open(l)
    await act(async () => {
      await l.engine.answer('A', 3, 1000)
    })

    await user.click(await screen.findByRole('button', { name: /ajustes/i }))
    expect(screen.getByText(CONFIG.serverUrl)).toBeTruthy()
    expect(screen.getByText(/1 resposta ainda não enviada/i)).toBeTruthy()

    vi.spyOn(window, 'confirm').mockReturnValue(true)
    await user.click(button(/desconectar/i))

    expect(await screen.findByLabelText(/^token/i)).toBeTruthy()
    expect(l.engine.status().configured).toBe(false)
  })

  it('declining the confirmation keeps everything', async () => {
    const l = lab()
    const user = await open(l)
    await user.click(await screen.findByRole('button', { name: /ajustes/i }))
    vi.spyOn(window, 'confirm').mockReturnValue(false)

    await user.click(button(/desconectar/i))

    expect(l.engine.status().configured).toBe(true)
  })
})
