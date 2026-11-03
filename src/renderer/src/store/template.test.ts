import { describe, expect, it, vi } from 'vitest'
import type { NotePlotApi, SaveNoteResult } from '../../../shared/ipc'
import { createBoardStore } from './boardStore'
import { fakeApi, summary } from './testing'

async function openStore(over: Partial<NotePlotApi> = {}) {
  const fake = fakeApi(over, [summary({ id: 'N1' })])
  const store = createBoardStore(fake.api)
  await store.getState().init()
  return { store, ...fake }
}

describe('copying a prompt template with {{variables}} (store)', () => {
  it('asks for the variables found in the note', async () => {
    const getTemplateVars = vi.fn(async () => ['arquivo', 'linguagem'])
    const { store } = await openStore({ getTemplateVars })

    await store.getState().startTemplateCopy('N1')

    expect(getTemplateVars).toHaveBeenCalledWith('N1', undefined)
    expect(store.getState().template).toEqual({ noteId: 'N1', vars: ['arquivo', 'linguagem'] })
  })

  it('copies with the values filled in, closes the box and reports the words', async () => {
    const copyNote = vi.fn(async () => ({ words: 7 }))
    const { store } = await openStore({ getTemplateVars: async () => ['a'], copyNote })
    await store.getState().startTemplateCopy('N1')

    await store.getState().copyNote('N1', { vars: { a: 'valor' } })

    expect(copyNote).toHaveBeenCalledWith('N1', {
      withTitle: false,
      text: undefined,
      vars: { a: 'valor' }
    })
    expect(store.getState().template).toBeNull()
    expect(store.getState().toast?.message).toBe('Copiado · 7 palavras')
  })

  it('a note without variables is just copied as it is, saying so', async () => {
    const copyNote = vi.fn(async () => ({ words: 3 }))
    const { store } = await openStore({ getTemplateVars: async () => [], copyNote })

    await store.getState().startTemplateCopy('N1')

    expect(store.getState().template).toBeNull()
    expect(copyNote).toHaveBeenCalledWith(
      'N1',
      expect.not.objectContaining({ vars: expect.anything() })
    )
    expect(store.getState().toast?.message).toMatch(/sem variáveis/i)
  })

  it('with unsaved edits in the panel, looks for variables in the editor text', async () => {
    const getTemplateVars = vi.fn(async () => ['novo'])
    const { store } = await openStore({
      getTemplateVars,
      readNote: async () => ({ text: 'antes', hash: 'h1' }),
      saveNote: async (): Promise<SaveNoteResult> => ({ ok: true, note: summary({ id: 'N1' }) })
    })
    await store.getState().openNote('N1')
    store.getState().editPanel('agora com {{novo}}')

    await store.getState().startTemplateCopy('N1')

    expect(getTemplateVars).toHaveBeenCalledWith('N1', 'agora com {{novo}}')
  })

  it('cancel closes the box without copying', async () => {
    const copyNote = vi.fn(async () => ({ words: 1 }))
    const { store } = await openStore({ getTemplateVars: async () => ['a'], copyNote })
    await store.getState().startTemplateCopy('N1')

    store.getState().closeTemplate()

    expect(store.getState().template).toBeNull()
    expect(copyNote).not.toHaveBeenCalled()
  })
})
