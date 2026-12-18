// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PhoneSyncInfo } from '../../../core/phoneSync'
import { PHONE_SYNC_OFF } from '../../../core/phoneSync'
import { PhoneSyncSection, type PhoneSyncApi } from './PhoneSyncSection'

afterEach(cleanup)

const connected: PhoneSyncInfo = {
  state: 'idle',
  serverUrl: 'https://sync.example.test',
  tokenSet: true,
  passphraseSet: true,
  lastSyncAt: '2026-11-10T12:00:00.000Z',
  lastError: null,
  lastImported: 0
}

function fakeApi(initial: PhoneSyncInfo = PHONE_SYNC_OFF): PhoneSyncApi & {
  info: ReturnType<typeof vi.fn>
  save: ReturnType<typeof vi.fn>
  syncNow: ReturnType<typeof vi.fn>
} {
  return {
    info: vi.fn().mockResolvedValue(initial),
    save: vi.fn().mockResolvedValue(connected),
    syncNow: vi.fn().mockResolvedValue(connected)
  }
}

async function setup(api = fakeApi()) {
  const user = userEvent.setup()
  render(<PhoneSyncSection phone={api} />)
  // Espera a primeira leitura do estado.
  await screen.findByRole('heading', { name: /celular/i })
  return { api, user }
}

const url = () => screen.getByLabelText(/endereço do servidor/i) as HTMLInputElement
const token = () => screen.getByLabelText(/^token/i) as HTMLInputElement
const pass = () => screen.getByLabelText(/frase-senha/i) as HTMLInputElement

async function fill(user: ReturnType<typeof userEvent.setup>) {
  await user.type(url(), '  https://sync.example.test/  ')
  await user.type(token(), 's3gredo')
  await user.type(pass(), 'minha frase')
}

describe('PhoneSyncSection when off', () => {
  it('asks for the address, token and passphrase; the secrets are hidden as you type', async () => {
    await setup()

    expect(url()).toBeTruthy()
    expect(token().type).toBe('password')
    expect(pass().type).toBe('password')
    expect((screen.getByRole('button', { name: /ligar/i }) as HTMLButtonElement).disabled).toBe(
      true
    )
  })

  it('turns on only with the three fields filled', async () => {
    const { user } = await setup()
    const button = () => screen.getByRole('button', { name: /ligar/i }) as HTMLButtonElement

    await user.type(url(), 'https://sync.example.test')
    await user.type(token(), 'x')
    expect(button().disabled).toBe(true)
    await user.type(pass(), 'y')
    expect(button().disabled).toBe(false)
  })

  it('sends what was typed and then shows the connected state', async () => {
    const { api, user } = await setup()
    await fill(user)

    await user.click(screen.getByRole('button', { name: /ligar/i }))

    expect(api.save).toHaveBeenCalledWith({
      serverUrl: 'https://sync.example.test/',
      token: 's3gredo',
      passphrase: 'minha frase'
    })
    expect(await screen.findByText('https://sync.example.test')).toBeTruthy()
    expect(screen.queryByLabelText(/^token/i)).toBeNull()
  })

  it('Enter in a field turns it on, and never submits the study settings form around it', async () => {
    const api = fakeApi()
    const outer = vi.fn((e: React.FormEvent) => e.preventDefault())
    const user = userEvent.setup()
    render(
      <form onSubmit={outer}>
        <PhoneSyncSection phone={api} />
      </form>
    )
    await screen.findByRole('heading', { name: /celular/i })
    await fill(user)

    await user.type(pass(), '{Enter}')

    expect(outer).not.toHaveBeenCalled()
    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1))
  })

  it('shows the reason when saving is refused', async () => {
    const api = fakeApi()
    api.save.mockRejectedValue(new Error('Preencha o endereço, o token e a frase-senha'))
    const { user } = await setup(api)
    await fill(user)

    await user.click(screen.getByRole('button', { name: /ligar/i }))

    expect((await screen.findByRole('alert')).textContent).toMatch(/preencha/i)
  })

  it('warns that the passphrase cannot be recovered', async () => {
    await setup()

    expect(screen.getByText(/não há como recuperar/i)).toBeTruthy()
  })
})

describe('PhoneSyncSection keeps itself up to date', () => {
  afterEach(() => vi.useRealTimers())

  it('a background sync that finishes while the dialog is open updates the text', async () => {
    const api = fakeApi({ ...connected, lastSyncAt: null })
    render(<PhoneSyncSection phone={api} pollMs={50} />)
    expect(await screen.findByText(/ainda não sincronizou/i)).toBeTruthy()

    api.info.mockResolvedValue({ ...connected, lastImported: 2 })

    expect(await screen.findByText(/última sincronização/i)).toBeTruthy()
    expect(screen.getByText(/2 revisões novas do celular/i)).toBeTruthy()
  })

  it('an error that appears in the background is shown too', async () => {
    const api = fakeApi(connected)
    render(<PhoneSyncSection phone={api} pollMs={50} />)
    await screen.findByText(/última sincronização/i)

    api.info.mockResolvedValue({ ...connected, lastError: { kind: 'network', message: 'x' } })

    expect((await screen.findByRole('alert')).textContent).toMatch(/sem conexão/i)
  })

  it('stops asking once the dialog is closed', async () => {
    const api = fakeApi(connected)
    const { unmount } = render(<PhoneSyncSection phone={api} pollMs={20} />)
    await screen.findByText(/última sincronização/i)

    unmount()
    const calls = api.info.mock.calls.length
    await new Promise((resolve) => setTimeout(resolve, 100))

    expect(api.info.mock.calls.length).toBe(calls)
  })

  it('never lets a slow poll overwrite the answer of a button you just pressed', async () => {
    const api = fakeApi(connected)
    let slow: (info: PhoneSyncInfo) => void = () => {}
    render(<PhoneSyncSection phone={api} pollMs={30} />)
    await screen.findByText(/última sincronização/i)
    api.info
      .mockReturnValueOnce(new Promise<PhoneSyncInfo>((resolve) => (slow = resolve)))
      .mockResolvedValue(PHONE_SYNC_OFF)
    api.save.mockResolvedValue(PHONE_SYNC_OFF)
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: /desligar/i }))
    slow(connected)

    expect(await screen.findByLabelText(/endereço do servidor/i)).toBeTruthy()
    await new Promise((resolve) => setTimeout(resolve, 80))
    expect(screen.queryByText(/última sincronização/i)).toBeNull()
  })
})

describe('PhoneSyncSection when connected', () => {
  it('shows the server and the last sync, but never the token or the passphrase', async () => {
    await setup(fakeApi(connected))

    expect(screen.getByText('https://sync.example.test')).toBeTruthy()
    expect(screen.getByText(/última sincronização/i)).toBeTruthy()
    expect(screen.queryByLabelText(/^token/i)).toBeNull()
    expect(document.body.textContent).not.toContain('s3gredo')
  })

  it('says it has not synced yet when there is no last sync', async () => {
    await setup(fakeApi({ ...connected, lastSyncAt: null }))

    expect(screen.getByText(/ainda não sincronizou/i)).toBeTruthy()
  })

  it('syncs on demand, disabled while it runs, and shows how many reviews came from the phone', async () => {
    const api = fakeApi(connected)
    let finish: (info: PhoneSyncInfo) => void = () => {}
    api.syncNow.mockReturnValue(new Promise<PhoneSyncInfo>((resolve) => (finish = resolve)))
    const { user } = await setup(api)

    await user.click(screen.getByRole('button', { name: /sincronizar agora/i }))
    expect(
      (screen.getByRole('button', { name: /sincronizando/i }) as HTMLButtonElement).disabled
    ).toBe(true)
    finish({ ...connected, lastImported: 3 })

    expect(await screen.findByText(/3 revisões novas do celular/i)).toBeTruthy()
    expect(screen.getByRole('button', { name: /sincronizar agora/i })).toBeTruthy()
  })

  it.each([
    ['auth', /recusou o token/i],
    ['network', /sem conexão/i],
    ['server', /erro do servidor/i],
    ['passphrase', /frase-senha não abre/i],
    ['bad-response', /não parece ser o servidor/i]
  ] as const)('explains a "%s" failure in plain words', async (kind, text) => {
    await setup(fakeApi({ ...connected, lastError: { kind, message: 'detalhe técnico' } }))

    expect((await screen.findByRole('alert')).textContent).toMatch(text)
  })

  it('shows an unknown failure with its own message', async () => {
    await setup(
      fakeApi({
        ...connected,
        lastError: { kind: 'unknown', message: 'Falha inesperada ao sincronizar' }
      })
    )

    expect((await screen.findByRole('alert')).textContent).toContain('Falha inesperada')
  })

  it('turning it off clears the settings and shows the form again', async () => {
    const api = fakeApi(connected)
    api.save.mockResolvedValue(PHONE_SYNC_OFF)
    const { user } = await setup(api)

    await user.click(screen.getByRole('button', { name: /desligar/i }))

    expect(api.save).toHaveBeenCalledWith(null)
    expect(await screen.findByLabelText(/endereço do servidor/i)).toBeTruthy()
  })

  it('a sync that rejects (should not happen) is shown instead of crashing the dialog', async () => {
    const api = fakeApi(connected)
    api.syncNow.mockRejectedValue(new Error('canal fechado'))
    const { user } = await setup(api)

    await user.click(screen.getByRole('button', { name: /sincronizar agora/i }))

    expect((await screen.findByRole('alert')).textContent).toContain('canal fechado')
  })
})
