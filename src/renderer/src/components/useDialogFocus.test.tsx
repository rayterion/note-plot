// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { useDialogFocus } from './useDialogFocus'

afterEach(cleanup)

function Box({ onClose, field }: { onClose: () => void; field?: boolean }): React.JSX.Element {
  const ref = useDialogFocus<HTMLDivElement>()
  return (
    <div role="dialog" ref={ref} tabIndex={-1}>
      {field && <input aria-label="campo" autoFocus />}
      <button>primeiro</button>
      <button disabled>apagado</button>
      <button onClick={onClose}>fechar</button>
    </div>
  )
}

function Page({ field }: { field?: boolean }): React.JSX.Element {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button onClick={() => setOpen(true)}>abrir</button>
      {open && <Box onClose={() => setOpen(false)} field={field} />}
      <button>atrás</button>
    </>
  )
}

const button = (name: string) => screen.getByRole('button', { name })

describe('useDialogFocus', () => {
  it('moves the focus into the dialog, so the keyboard acts on it', async () => {
    const user = userEvent.setup()
    render(<Page />)
    await user.click(button('abrir'))
    expect(document.activeElement).toBe(screen.getByRole('dialog'))
  })

  it('leaves the focus on a field the dialog already chose', async () => {
    const user = userEvent.setup()
    render(<Page field />)
    await user.click(button('abrir'))
    expect(document.activeElement).toBe(screen.getByLabelText('campo'))
  })

  it('Tab goes around inside, in both directions, skipping disabled buttons', async () => {
    const user = userEvent.setup()
    render(<Page />)
    await user.click(button('abrir'))
    await user.tab()
    expect(document.activeElement).toBe(button('primeiro'))
    await user.tab()
    expect(document.activeElement).toBe(button('fechar'))
    await user.tab()
    expect(document.activeElement).toBe(button('primeiro'))
    await user.tab({ shift: true })
    expect(document.activeElement).toBe(button('fechar'))
  })

  it('Shift+Tab right after opening does not escape to the page behind', async () => {
    const user = userEvent.setup()
    render(<Page />)
    await user.click(button('abrir'))
    await user.tab({ shift: true })
    expect(document.activeElement).toBe(button('fechar'))
  })

  it('gives the focus back to the button that opened it', async () => {
    const user = userEvent.setup()
    render(<Page />)
    await user.click(button('abrir'))
    await user.click(button('fechar'))
    expect(document.activeElement).toBe(button('abrir'))
  })
})
