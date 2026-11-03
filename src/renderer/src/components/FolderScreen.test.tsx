// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FolderScreen } from './FolderScreen'

afterEach(cleanup)

describe('FolderScreen', () => {
  it('invites to pick a folder on first run', async () => {
    const onChoose = vi.fn()
    render(<FolderScreen reason="first-run" onChoose={onChoose} onRetry={vi.fn()} />)

    await userEvent.setup().click(screen.getByRole('button', { name: /escolher pasta/i }))

    expect(onChoose).toHaveBeenCalledOnce()
    expect(screen.queryByRole('button', { name: /tentar/i })).toBeNull()
  })

  it('explains a missing folder, reassures nothing was deleted and offers a retry', async () => {
    const onRetry = vi.fn()
    render(
      <FolderScreen
        reason="missing"
        missingFolder="G:/notas"
        onChoose={vi.fn()}
        onRetry={onRetry}
      />
    )

    expect(screen.getByText('G:/notas')).toBeTruthy()
    expect(screen.getByText(/nada foi apagado/i)).toBeTruthy()

    await userEvent.setup().click(screen.getByRole('button', { name: /tentar/i }))
    expect(onRetry).toHaveBeenCalledOnce()
  })
})
