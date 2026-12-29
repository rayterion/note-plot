/** O símbolo do app: notas ligadas num canvas. */
export function BrandMark({ size = 20 }: { size?: number }): React.JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M6 17 9.5 7.5M9.5 7.5 18 12M6 17l12-5" stroke="var(--wire)" strokeWidth="1.6" />
      <circle cx="9.5" cy="6.5" r="3.5" fill="var(--c-roxo)" />
      <circle cx="18.5" cy="12.5" r="3" fill="var(--c-ciano)" />
      <circle cx="5.5" cy="17.5" r="2.8" fill="var(--c-coral)" />
    </svg>
  )
}
