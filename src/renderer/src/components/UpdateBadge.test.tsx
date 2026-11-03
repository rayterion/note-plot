// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { UpdateStatus } from '../../../core/update'
import { UpdateBadge } from './UpdateBadge'

afterEach(cleanup)

const show = (status: UpdateStatus, onInstall = vi.fn()) =>
  render(<UpdateBadge status={status} onInstall={onInstall} />)

describe('UpdateBadge', () => {
  it('shows nothing while there is nothing to tell', () => {
    for (const status of [
      { state: 'disabled' },
      { state: 'idle' },
      { state: 'checking' }
    ] as UpdateStatus[]) {
      const { container } = show(status)
      expect(container.textContent).toBe('')
      cleanup()
    }
  })

  it('available: names the new version', () => {
    show({ state: 'available', version: '0.2.0' })
    expect(screen.getByRole('status').textContent).toBe('Nova versão 0.2.0')
  })

  it('downloading: shows the progress', () => {
    show({ state: 'downloading', version: '0.2.0', percent: 42 })
    expect(screen.getByRole('status').textContent).toBe('Baixando atualização 42%')
  })

  it('ready: offers to restart now, and says it also installs on quit', async () => {
    const onInstall = vi.fn()
    show({ state: 'ready', version: '0.2.0' }, onInstall)

    const button = screen.getByRole('button', { name: 'Reiniciar e atualizar' })
    expect(button.getAttribute('title')).toMatch(/0\.2\.0.*ao fechar/)
    await userEvent.setup().click(button)

    expect(onInstall).toHaveBeenCalledOnce()
  })

  it('error: a discreet notice with the reason on hover, closed with a click', async () => {
    show({ state: 'error', message: 'net::ERR_INTERNET_DISCONNECTED' })

    const notice = screen.getByRole('button', { name: 'Falha ao atualizar' })
    expect(notice.getAttribute('title')).toContain('net::ERR_INTERNET_DISCONNECTED')
    await userEvent.setup().click(notice)

    expect(screen.queryByRole('button', { name: 'Falha ao atualizar' })).toBeNull()
  })

  it('a new error after closing the old one shows again', async () => {
    const { rerender } = show({ state: 'error', message: 'a' })
    await userEvent.setup().click(screen.getByRole('button', { name: 'Falha ao atualizar' }))

    rerender(<UpdateBadge status={{ state: 'error', message: 'b' }} onInstall={vi.fn()} />)

    expect(screen.getByRole('button', { name: 'Falha ao atualizar' })).toBeTruthy()
  })
})
