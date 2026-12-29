import { useId } from 'react'

interface ProgressRingProps {
  done: number
  total: number
  /** O mesmo em palavras, para leitores de tela. */
  label: string
  size?: number
  /** Fecha o anel do zero, uma vez, com a aurora: o fim de uma revisão. */
  sweep?: boolean
  /** O que vai no meio. */
  children?: React.ReactNode
}

/** Anel de progresso: a aurora só aparece no que já foi feito. */
export function ProgressRing({
  done,
  total,
  label,
  size = 64,
  sweep = false,
  children
}: ProgressRingProps): React.JSX.Element {
  const id = useId()
  const share = total > 0 ? Math.min(1, done / total) : 0
  return (
    <div
      className={sweep ? 'ring ring-sweep' : 'ring'}
      role="img"
      aria-label={label}
      style={{ width: size, height: size }}
    >
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            {/* Coral ao lado do roxo: entre ele e o ciano o degradê passaria por cinza. */}
            <stop offset="0.05" stopColor="var(--c-coral)" />
            <stop offset="0.35" stopColor="var(--c-roxo)" />
            <stop offset="0.65" stopColor="var(--c-azul)" />
            <stop offset="0.95" stopColor="var(--c-ciano)" />
          </linearGradient>
        </defs>
        <circle className="ring-track" cx="32" cy="32" r="28" />
        <circle
          className="ring-value"
          cx="32"
          cy="32"
          r="28"
          pathLength={1}
          stroke={`url(#${id})`}
          strokeDasharray={1}
          strokeDashoffset={1 - share}
          // Vazio, a ponta redonda ainda desenharia um ponto.
          visibility={share === 0 ? 'hidden' : undefined}
        />
      </svg>
      <div className="ring-middle">{children}</div>
    </div>
  )
}
