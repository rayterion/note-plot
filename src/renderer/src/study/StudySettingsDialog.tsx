// Configurações de estudo da pasta (.noteplot/settings/study.json), iguais nas duas máquinas.

import { useEffect, useId, useState } from 'react'
import type { StudySettings } from '../../../core/model'
import { PhoneSyncSection, type PhoneSyncApi } from './PhoneSyncSection'
import { useDialogFocus } from '../components/useDialogFocus'

export interface SettingsForm {
  /** Em porcentagem, como o usuário digita. */
  retention: string
  dayStartHour: string
  limitNew: boolean
  newPerDay: string
  limitReviews: boolean
  reviewsPerDay: string
}

export type ReadResult = { ok: true; settings: StudySettings } | { ok: false; error: string }

const percent = (fraction: number) => String(Math.round(fraction * 1000) / 10)

function toForm(s: StudySettings): SettingsForm {
  return {
    retention: percent(s.retention),
    dayStartHour: String(s.dayStartHour),
    limitNew: s.newPerDay !== null,
    newPerDay: s.newPerDay === null ? '' : String(s.newPerDay),
    limitReviews: s.reviewsPerDay !== null,
    reviewsPerDay: s.reviewsPerDay === null ? '' : String(s.reviewsPerDay)
  }
}

function readLimit(enabled: boolean, raw: string): number | null | undefined {
  if (!enabled) return null
  const text = raw.trim()
  if (!/^\d+$/.test(text)) return undefined
  return Number(text)
}

/** Lê o formulário com as mesmas regras do núcleo (studyService.validate). */
export function readSettingsForm(form: SettingsForm): ReadResult {
  const retentionText = form.retention.trim().replace(',', '.')
  const retention = Number(retentionText)
  if (!retentionText || !Number.isFinite(retention) || retention < 70 || retention > 99) {
    return { ok: false, error: 'A retenção deve ficar entre 70% e 99%.' }
  }
  const dayStartHour = Number(form.dayStartHour)
  if (!Number.isInteger(dayStartHour) || dayStartHour < 0 || dayStartHour > 23) {
    return { ok: false, error: 'Hora de virada do dia inválida.' }
  }
  const newPerDay = readLimit(form.limitNew, form.newPerDay)
  if (newPerDay === undefined) {
    return { ok: false, error: 'Cards novos por dia: use um número inteiro, 0 ou mais.' }
  }
  const reviewsPerDay = readLimit(form.limitReviews, form.reviewsPerDay)
  if (reviewsPerDay === undefined) {
    return { ok: false, error: 'Revisões por dia: use um número inteiro, 0 ou mais.' }
  }
  return {
    ok: true,
    settings: { retention: retention / 100, dayStartHour, newPerDay, reviewsPerDay }
  }
}

function changes(before: StudySettings, after: StudySettings): Partial<StudySettings> {
  const patch: Partial<StudySettings> = {}
  if (Math.abs(before.retention - after.retention) > 1e-9) patch.retention = after.retention
  if (before.dayStartHour !== after.dayStartHour) patch.dayStartHour = after.dayStartHour
  if (before.newPerDay !== after.newPerDay) patch.newPerDay = after.newPerDay
  if (before.reviewsPerDay !== after.reviewsPerDay) patch.reviewsPerDay = after.reviewsPerDay
  return patch
}

const HOURS = Array.from({ length: 24 }, (_, h) => h)

interface StudySettingsDialogProps {
  settings: StudySettings
  /** Só o que mudou. */
  onSave: (patch: Partial<StudySettings>) => void
  onClose: () => void
  /** Sincronização com o celular; ausente = a seção não aparece. */
  phone?: PhoneSyncApi
}

export function StudySettingsDialog({
  settings,
  onSave,
  onClose,
  phone
}: StudySettingsDialogProps): React.JSX.Element {
  const dialog = useDialogFocus<HTMLFormElement>()
  const [form, setForm] = useState(() => toForm(settings))
  const id = useId()
  const read = readSettingsForm(form)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const update = (patch: Partial<SettingsForm>) => setForm((f) => ({ ...f, ...patch }))

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!read.ok) return
    const patch = changes(settings, read.settings)
    if (Object.keys(patch).length === 0) onClose()
    else onSave(patch)
  }

  return (
    <div className="help-backdrop" onClick={onClose}>
      <form
        className="help study-settings"
        ref={dialog}
        tabIndex={-1}
        role="dialog"
        aria-label="Configurações de estudo"
        onClick={(e) => e.stopPropagation()}
        onSubmit={submit}
      >
        <h2>Configurações de estudo</h2>
        <p className="settings-note">Valem para esta pasta, nas duas máquinas.</p>

        <div className="settings-row">
          <label htmlFor={`${id}-retention`}>Retenção desejada (%)</label>
          <input
            id={`${id}-retention`}
            type="text"
            inputMode="decimal"
            value={form.retention}
            onChange={(e) => update({ retention: e.target.value })}
          />
          <small>Maior: lembra mais, mas revisa com mais frequência. Padrão: 90%.</small>
        </div>

        <div className="settings-row">
          <label htmlFor={`${id}-hour`}>Virada do dia</label>
          <select
            id={`${id}-hour`}
            value={form.dayStartHour}
            onChange={(e) => update({ dayStartHour: e.target.value })}
          >
            {HOURS.map((h) => (
              <option key={h} value={String(h)}>
                {String(h).padStart(2, '0')}:00
              </option>
            ))}
          </select>
          <small>Antes dessa hora ainda conta como o dia anterior. Padrão: 04:00.</small>
        </div>

        <fieldset className="settings-limits">
          <legend>Limites diários (opcionais)</legend>
          <small>
            Sem limite (padrão), a fila mostra tudo o que venceu e todos os cards novos.
          </small>
          <div className="settings-limit">
            <input
              id={`${id}-limit-new`}
              type="checkbox"
              checked={form.limitNew}
              onChange={(e) => update({ limitNew: e.target.checked })}
            />
            <label htmlFor={`${id}-limit-new`}>Limitar cards novos</label>
            <input
              id={`${id}-new`}
              type="text"
              inputMode="numeric"
              aria-label="Novos por dia"
              disabled={!form.limitNew}
              value={form.newPerDay}
              onChange={(e) => update({ newPerDay: e.target.value })}
            />
          </div>
          <div className="settings-limit">
            <input
              id={`${id}-limit-reviews`}
              type="checkbox"
              checked={form.limitReviews}
              onChange={(e) => update({ limitReviews: e.target.checked })}
            />
            <label htmlFor={`${id}-limit-reviews`}>Limitar revisões</label>
            <input
              id={`${id}-reviews`}
              type="text"
              inputMode="numeric"
              aria-label="Revisões por dia"
              disabled={!form.limitReviews}
              value={form.reviewsPerDay}
              onChange={(e) => update({ reviewsPerDay: e.target.value })}
            />
          </div>
        </fieldset>

        {phone && <PhoneSyncSection phone={phone} />}

        {!read.ok && (
          <p className="settings-error" role="alert">
            {read.error}
          </p>
        )}

        <div className="trash-actions">
          <button type="button" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="primary" disabled={!read.ok}>
            Salvar
          </button>
        </div>
      </form>
    </div>
  )
}
