// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TagEditor } from './TagEditor'

afterEach(cleanup)

/** Como no app: quem usa guarda as tags e devolve a lista nova. */
function Harness({
  initial = [],
  known = [],
  onChange = () => {}
}: {
  initial?: string[]
  known?: string[]
  onChange?: (tags: string[]) => void
}) {
  const [tags, setTags] = useState(initial)
  return (
    <TagEditor
      tags={tags}
      known={known}
      onChange={(next) => {
        setTags(next)
        onChange(next)
      }}
    />
  )
}

const input = () => screen.getByLabelText<HTMLInputElement>('Nova tag')
const chips = () => screen.queryAllByTestId('tag-chip').map((c) => c.textContent)

describe('TagEditor', () => {
  it('shows the tags of the note', () => {
    render(<Harness initial={['casa', 'urgente']} />)
    expect(chips()).toEqual(['#casa', '#urgente'])
  })

  it('Enter adds what was typed and clears the field', async () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)

    await userEvent.setup().type(input(), 'ideia{Enter}')

    expect(onChange).toHaveBeenCalledExactlyOnceWith(['ideia'])
    expect(chips()).toEqual(['#ideia'])
    expect(input().value).toBe('')
  })

  it('a comma or a space closes the tag being typed', async () => {
    render(<Harness />)

    await userEvent.setup().type(input(), 'um,dois tres;')

    expect(chips()).toEqual(['#um', '#dois', '#tres'])
  })

  it('drops the # the user typed and refuses a repeated tag, whatever the case or accent', async () => {
    const onChange = vi.fn()
    render(<Harness initial={['Revisão']} onChange={onChange} />)

    await userEvent.setup().type(input(), '#revisao{Enter}')

    expect(onChange).not.toHaveBeenCalled()
    expect(chips()).toEqual(['#Revisão'])
    expect(input().value).toBe('')
  })

  it('Enter on an empty field adds nothing', async () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)

    await userEvent.setup().type(input(), '   {Enter}')

    expect(onChange).not.toHaveBeenCalled()
  })

  it('the × removes that tag', async () => {
    const onChange = vi.fn()
    render(<Harness initial={['casa', 'urgente']} onChange={onChange} />)

    await userEvent.setup().click(screen.getByRole('button', { name: 'Remover a tag casa' }))

    expect(onChange).toHaveBeenCalledExactlyOnceWith(['urgente'])
  })

  it('Backspace on the empty field removes the last tag, but not while typing', async () => {
    const user = userEvent.setup()
    render(<Harness initial={['casa', 'urgente']} />)

    await user.type(input(), 'x{Backspace}')
    expect(chips()).toEqual(['#casa', '#urgente'])

    await user.type(input(), '{Backspace}')
    expect(chips()).toEqual(['#casa'])
  })

  it('leaving the field keeps what was typed as a tag', async () => {
    const user = userEvent.setup()
    render(<Harness />)

    await user.type(input(), 'quase')
    await user.tab()

    expect(chips()).toEqual(['#quase'])
  })

  it('Escape clears the draft without bubbling (the panel must not close)', async () => {
    const onKey = vi.fn()
    render(
      <div onKeyDown={onKey}>
        <Harness />
      </div>
    )

    await userEvent.setup().type(input(), 'ab{Escape}')

    expect(input().value).toBe('')
    expect(onKey.mock.calls.some(([e]) => (e as KeyboardEvent).key === 'Escape')).toBe(false)
  })

  it('suggests tags already used in the folder, by prefix, and adds one with a click', async () => {
    const user = userEvent.setup()
    render(<Harness initial={['casa']} known={['casa', 'carro', 'urgente', 'café']} />)

    await user.type(input(), 'ca')

    const list = within(screen.getByTestId('tag-suggestions'))
    expect(list.getAllByRole('button').map((b) => b.textContent)).toEqual(['#carro', '#café'])

    await user.click(list.getByRole('button', { name: '#café' }))

    expect(chips()).toEqual(['#casa', '#café'])
    expect(input().value).toBe('')
  })

  it('shows the most used tags as soon as the field has the focus, and none without it', async () => {
    const user = userEvent.setup()
    render(<Harness known={['a', 'b']} />)
    expect(screen.queryByTestId('tag-suggestions')).toBeNull()

    await user.click(input())

    expect(screen.getByTestId('tag-suggestions')).toBeTruthy()
  })

  it('pasting several tags at once adds them all', async () => {
    const user = userEvent.setup()
    render(<Harness />)

    await user.click(input())
    await user.paste('um, dois tres ')

    expect(chips()).toEqual(['#um', '#dois', '#tres'])
  })
})
