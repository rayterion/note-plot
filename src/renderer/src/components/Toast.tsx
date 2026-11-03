import { useEffect, useState } from 'react'

const VISIBLE_MS = 2200

export function Toast({
  toast
}: {
  toast: { message: string; seq: number } | null
}): React.JSX.Element | null {
  const [hiddenSeq, setHiddenSeq] = useState(0)

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setHiddenSeq(toast.seq), VISIBLE_MS)
    return () => clearTimeout(timer)
  }, [toast])

  if (!toast || toast.seq === hiddenSeq) return null
  return (
    <div className="toast" role="status" key={toast.seq}>
      {toast.message}
    </div>
  )
}
