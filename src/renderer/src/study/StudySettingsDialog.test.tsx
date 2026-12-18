// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { StudySettings } from '../../../core/model'
import { PHONE_SYNC_OFF } from '../../../core/phoneSync'
import { StudySettingsDialog, readSettingsForm } from './StudySettingsDialog'

afterEach(cleanup)

const defaults: StudySettings = {
  retention: 0.9,
  dayStartHour: 4,
  newPerDay: null,
  reviewsPerDay: null
}

function setup(settings: StudySettings = defaults) {
  const onSave = vi.fn()
  const onClose = vi.fn()
  render(<StudySettingsDialog settings={settings} onSave={onSave} onClose={onClose} />)
  return { onSave, onClose, user: userEvent.setup() }
}

const field = (name: RegExp) => screen.getByLabelText(name) as HTMLInputElement

describe('readSettingsForm', () => {
  const form = {
    retention: '90',
    dayStartHour: '4',
    limitNew: false,
    newPerDay: '',
    limitReviews: false,
    reviewsPerDay: ''
  }

  it('turns the form into settings (percent → fraction, unchecked limit → no limit)', () => {
    expect(readSettingsForm(form)).toEqual({ ok: true, settings: defaults })
    expect(readSettingsForm({ ...form, retention: '85', limitNew: true, newPerDay: '20' })).toEqual(
      { ok: true, settings: { ...defaults, retention: 0.85, newPerDay: 20 } }
    )
  })

  it('accepts a comma as decimal separator in the retention', () => {
    expect(readSettingsForm({ ...form, retention: '92,5' })).toMatchObject({
      ok: true,
      settings: { retention: 0.925 }
    })
  })

  it('refuses a retention outside 70–99%', () => {
    expect(readSettingsForm({ ...form, retention: '50' })).toMatchObject({ ok: false })
    expect(readSettingsForm({ ...form, retention: '100' })).toMatchObject({ ok: false })
    expect(readSettingsForm({ ...form, retention: 'abc' })).toMatchObject({ ok: false })
  })

  it('refuses a checked limit that is empty, negative or fractional', () => {
    for (const value of ['', '-1', '2.5', 'x']) {
      expect(readSettingsForm({ ...form, limitReviews: true, reviewsPerDay: value })).toMatchObject(
        {
          ok: false
        }
      )
    }
  })

  it('zero is a valid limit (e.g. no new cards today)', () => {
    expect(readSettingsForm({ ...form, limitNew: true, newPerDay: '0' })).toMatchObject({
      ok: true,
      settings: { newPerDay: 0 }
    })
  })
})

describe('StudySettingsDialog', () => {
  it('shows the current settings', () => {
    setup({ retention: 0.85, dayStartHour: 6, newPerDay: 10, reviewsPerDay: null })

    expect(field(/retenção/i).value).toBe('85')
    expect((screen.getByLabelText(/virada do dia/i) as HTMLSelectElement).value).toBe('6')
    expect(field(/limitar cards novos/i).checked).toBe(true)
    expect(field(/novos por dia/i).value).toBe('10')
    expect(field(/limitar revisões/i).checked).toBe(false)
    expect(field(/revisões por dia/i).disabled).toBe(true)
  })

  it('saves only what changed', async () => {
    const { user, onSave } = setup()

    await user.clear(field(/retenção/i))
    await user.type(field(/retenção/i), '85')
    await user.selectOptions(screen.getByLabelText(/virada do dia/i), '6')
    await user.click(field(/limitar cards novos/i))
    await user.type(field(/novos por dia/i), '20')
    await user.click(screen.getByRole('button', { name: 'Salvar' }))

    expect(onSave).toHaveBeenCalledWith({ retention: 0.85, dayStartHour: 6, newPerDay: 20 })
  })

  it('unchecking a limit goes back to no limit', async () => {
    const { user, onSave } = setup({ ...defaults, reviewsPerDay: 100 })

    await user.click(field(/limitar revisões/i))
    await user.click(screen.getByRole('button', { name: 'Salvar' }))

    expect(onSave).toHaveBeenCalledWith({ reviewsPerDay: null })
  })

  it('an invalid value disables saving and says why', async () => {
    const { user, onSave } = setup()

    await user.clear(field(/retenção/i))
    await user.type(field(/retenção/i), '50')

    expect(screen.getByRole('alert').textContent).toMatch(/70% e 99%/)
    expect(screen.getByRole('button', { name: 'Salvar' })).toHaveProperty('disabled', true)
    await user.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(onSave).not.toHaveBeenCalled()
  })

  it('nothing changed: Salvar just closes', async () => {
    const { user, onSave, onClose } = setup()
    await user.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(onSave).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('Cancelar and Esc close without saving', async () => {
    const { user, onSave, onClose } = setup()
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(2)
    expect(onSave).not.toHaveBeenCalled()
  })

  it('Enter in a field saves', async () => {
    const { user, onSave } = setup()
    await user.clear(field(/retenção/i))
    await user.type(field(/retenção/i), '95{Enter}')
    expect(onSave).toHaveBeenCalledWith({ retention: 0.95 })
  })
})

describe('StudySettingsDialog with phone sync', () => {
  const phone = {
    info: vi.fn().mockResolvedValue(PHONE_SYNC_OFF),
    save: vi.fn(),
    syncNow: vi.fn()
  }

  it('shows the phone section only when the app offers it', async () => {
    cleanup()
    render(<StudySettingsDialog settings={defaults} onSave={vi.fn()} onClose={vi.fn()} />)
    expect(screen.queryByRole('heading', { name: /celular/i })).toBeNull()

    cleanup()
    render(
      <StudySettingsDialog settings={defaults} onSave={vi.fn()} onClose={vi.fn()} phone={phone} />
    )
    expect(await screen.findByRole('heading', { name: /celular/i })).toBeTruthy()
  })

  it('study settings still save normally with the section there', async () => {
    const onSave = vi.fn()
    const user = userEvent.setup()
    render(
      <StudySettingsDialog settings={defaults} onSave={onSave} onClose={vi.fn()} phone={phone} />
    )
    await screen.findByRole('heading', { name: /celular/i })

    await user.clear(field(/retenção/i))
    await user.type(field(/retenção/i), '95')
    await user.click(screen.getByRole('button', { name: 'Salvar' }))

    expect(onSave).toHaveBeenCalledWith({ retention: 0.95 })
  })
})
