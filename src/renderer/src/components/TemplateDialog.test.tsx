// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TemplateDialog } from './TemplateDialog'

afterEach(cleanup)

function setup(vars = ['arquivo', 'linguagem']) {
  const onCopy = vi.fn()
  const onClose = vi.fn()
  render(<TemplateDialog title="Revisão" vars={vars} onCopy={onCopy} onClose={onClose} />)
  return { onCopy, onClose, user: userEvent.setup() }
}

describe('TemplateDialog', () => {
  it('has one field per variable, in order, and focuses the first', () => {
    setup()
    const fields = screen.getAllByRole('textbox')
    expect(fields.map((f) => f.getAttribute('aria-label'))).toEqual(['arquivo', 'linguagem'])
    expect(document.activeElement).toBe(fields[0])
  })

  it('copies with the values typed', async () => {
    const { user, onCopy } = setup()

    await user.type(screen.getByRole('textbox', { name: 'arquivo' }), 'board.ts')
    await user.type(screen.getByRole('textbox', { name: 'linguagem' }), 'TypeScript')
    await user.click(screen.getByRole('button', { name: 'Copiar' }))

    expect(onCopy).toHaveBeenCalledWith({ arquivo: 'board.ts', linguagem: 'TypeScript' }, false)
  })

  it('can copy with the title on top', async () => {
    const { user, onCopy } = setup(['a'])
    await user.click(screen.getByRole('checkbox', { name: /com o título/i }))
    await user.click(screen.getByRole('button', { name: 'Copiar' }))
    expect(onCopy).toHaveBeenCalledWith({ a: '' }, true)
  })

  it('fields accept several lines (Shift+Enter); Ctrl+Enter copies', async () => {
    const { user, onCopy } = setup(['código'])
    const field = screen.getByRole('textbox', { name: 'código' })

    await user.type(field, 'linha 1{Shift>}{Enter}{/Shift}linha 2')
    await user.keyboard('{Control>}{Enter}{/Control}')

    expect(onCopy).toHaveBeenCalledWith({ código: 'linha 1\nlinha 2' }, false)
  })

  it('Enter alone in the last field copies; in another field it goes to the next', async () => {
    const { user, onCopy } = setup()
    await user.type(screen.getByRole('textbox', { name: 'arquivo' }), 'a{Enter}')
    expect(onCopy).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'linguagem' }))

    await user.type(screen.getByRole('textbox', { name: 'linguagem' }), 'b{Enter}')
    expect(onCopy).toHaveBeenCalledWith({ arquivo: 'a', linguagem: 'b' }, false)
  })

  it('an empty field is allowed (removes the placeholder) and says so', () => {
    setup(['a'])
    expect(screen.getByText(/vazio some do texto/i)).toBeTruthy()
  })

  it('Esc and Cancelar close without copying', async () => {
    const { user, onCopy, onClose } = setup()
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(onClose).toHaveBeenCalledTimes(2)
    expect(onCopy).not.toHaveBeenCalled()
  })
})
