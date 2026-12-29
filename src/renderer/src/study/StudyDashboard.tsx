// Painel da aba Estudos: o que está pendente, a semana que vem e a constância.

import { useState } from 'react'
import type { StudyStats } from '../../../core/study'
import type { AwayBanner } from '../store/study'
import { ProgressRing } from './ProgressRing'
import {
  MAX_TIMER_SECONDS,
  MIN_TIMER_SECONDS,
  isValidTimerSeconds,
  type TimerPrefs
} from './timerPrefs'

interface StudyDashboardProps {
  stats: StudyStats
  banner: AwayBanner | null
  onReview: () => void
  onDismissBanner: () => void
  onSettings: () => void
  /** Tinta da memória nos cartões (preferência desta máquina). */
  inkEnabled: boolean
  onToggleInk: (enabled: boolean) => void
  /** Cronômetro da frente na revisão (preferência desta máquina). */
  timer: TimerPrefs
  onTimerChange: (timer: TimerPrefs) => void
  /** Cards em "fraca" ou "apagada". */
  fading: number
  /** Acende esses cards no canvas (pela busca). */
  onShowFading: () => void
  /** Seletor das seções a revisar (fica acima do botão). */
  sections?: React.ReactNode
  /** Fila das seções escolhidas; null/ausente = todas (vale stats.today). */
  sectionPending?: number | null
}

const WEEKDAY = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']

export function StudyDashboard({
  stats,
  banner,
  onReview,
  onDismissBanner,
  onSettings,
  inkEnabled,
  onToggleInk,
  timer,
  onTimerChange,
  fading,
  onShowFading,
  sections,
  sectionPending = null
}: StudyDashboardProps): React.JSX.Element {
  // A fila de hoje, com os limites diários: o botão só promete o que a sessão vai mostrar.
  // Com seções escolhidas, a fila delas; sem escolha, a de tudo.
  const pending = sectionPending ?? stats.today
  // O último dia da lista é hoje (core/study.ts).
  const doneToday = stats.reviewsByDay.at(-1)?.count ?? 0
  const wholeDay = doneToday + stats.today
  const peak = Math.max(1, ...stats.forecast.map((f) => f.count))
  return (
    <section className="study-dashboard" aria-label="Painel de estudos">
      {banner && (
        <div className="study-banner">
          <span role="status">
            {banner.daysAway !== null
              ? `Você ficou ${banner.daysAway} ${banner.daysAway === 1 ? 'dia' : 'dias'} sem revisar: `
              : 'Revisões atrasadas: '}
            {`${banner.pending} pendentes (${banner.overdue} atrasadas, ${banner.new} novas).`}
          </span>
          <button
            type="button"
            className="dismiss"
            aria-label="Dispensar aviso"
            onClick={onDismissBanner}
          >
            ✕
          </button>
        </div>
      )}
      <div className="study-top">
        <ProgressRing
          done={doneToday}
          total={wholeDay}
          label={`${doneToday} de ${wholeDay} revisões de hoje`}
        >
          <strong>{doneToday}</strong>
          <small>{doneToday === 1 ? 'feita' : 'feitas'}</small>
        </ProgressRing>
        <div className="study-counts">
          <div data-testid="study-overdue" className="count overdue">
            <strong>{stats.overdue}</strong> atrasadas
          </div>
          <div
            data-testid="study-today"
            className="count today"
            title="Tudo o que entra na revisão de hoje: atrasadas, as que vencem hoje e as novas"
          >
            <strong>{stats.today}</strong> para hoje
          </div>
          <div data-testid="study-new" className="count new">
            <strong>{stats.new}</strong> novas
          </div>
        </div>
      </div>
      {sections}
      <button type="button" className="study-review" disabled={pending === 0} onClick={onReview}>
        Revisar agora ({pending})
      </button>
      {stats.forecast.length > 0 && (
        <div className="study-forecast" aria-label="Próximos 7 dias">
          {stats.forecast.map((f, i) => (
            <div
              key={f.day}
              className="forecast-day"
              data-testid="forecast-day"
              title={`${f.day}: ${f.count} ${f.count === 1 ? 'card' : 'cards'}`}
            >
              <div
                className="forecast-bar"
                style={{ height: `${Math.round((f.count / peak) * 100)}%` }}
              />
              <span>{i === 0 ? 'hoje' : WEEKDAY[new Date(`${f.day}T12:00:00`).getDay()]}</span>
            </div>
          ))}
        </div>
      )}
      <label
        className="study-ink-toggle"
        title="Os cartões desbotam conforme a chance de lembrar cai"
      >
        <input
          type="checkbox"
          checked={inkEnabled}
          onChange={(e) => onToggleInk(e.target.checked)}
        />
        Tinta da memória
      </label>
      <TimerControls timer={timer} onChange={onTimerChange} />
      {inkEnabled && fading > 0 && (
        <button
          type="button"
          className="study-fading"
          title="Acende no canvas os cards com a memória fraca ou apagada"
          onClick={onShowFading}
        >
          {fading} apagando
        </button>
      )}
      <div className="study-footer">
        <span>
          {stats.streak > 0 ? `${stats.streak} dias seguidos` : 'Comece hoje uma sequência'}
        </span>
        <span>
          {stats.total} cards{stats.suspended > 0 ? ` · ${stats.suspended} pausados` : ''}
        </span>
        <button
          type="button"
          className="study-settings-button"
          title="Configurações de estudo"
          aria-label="Configurações de estudo"
          onClick={onSettings}
        >
          Configurar
        </button>
      </div>
    </section>
  )
}

/** Só número inteiro dentro do intervalo; o resto fica marcado e não é salvo. */
function parseSeconds(text: string): number | null {
  const t = text.trim()
  if (!/^\d+$/.test(t)) return null
  const n = Number(t)
  return isValidTimerSeconds(n) ? n : null
}

function TimerControls({
  timer,
  onChange
}: {
  timer: TimerPrefs
  onChange: (timer: TimerPrefs) => void
}): React.JSX.Element {
  // Texto próprio: dá para apagar o campo e digitar de novo sem salvar um valor no meio do caminho.
  const [text, setText] = useState(String(timer.seconds))
  const valid = parseSeconds(text) !== null
  return (
    <div
      className="study-timer"
      title={`Na revisão, conta o tempo para pensar; fica vermelho nos últimos 10 s e, no fim, sugere ver a resposta. De ${MIN_TIMER_SECONDS} a ${MAX_TIMER_SECONDS} s.`}
    >
      <label className="study-ink-toggle">
        <input
          type="checkbox"
          checked={timer.enabled}
          onChange={(e) => onChange({ ...timer, enabled: e.target.checked })}
        />
        Cronômetro por card
      </label>
      <input
        type="text"
        inputMode="numeric"
        aria-label="Segundos por card"
        aria-invalid={!valid}
        disabled={!timer.enabled}
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          const seconds = parseSeconds(e.target.value)
          if (seconds !== null && seconds !== timer.seconds) onChange({ ...timer, seconds })
        }}
        onBlur={() => {
          if (!valid) setText(String(timer.seconds))
        }}
      />
      <span>s</span>
    </div>
  )
}
