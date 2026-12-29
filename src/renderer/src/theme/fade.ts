// Troca de tema sem susto: a janela inteira passa de um tema ao outro (400 ms, ver motion.css).

export const reducedMotion = (): boolean =>
  typeof window === 'undefined' ||
  (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? true)

const frames = (n: number): Promise<void> =>
  new Promise((done) => {
    const step = (left: number) =>
      left === 0 ? done() : requestAnimationFrame(() => step(left - 1))
    step(n)
  })

/** Roda `change` (que muda as cores) dentro de uma transição; sem suporte, muda direto. */
export async function fadeTheme(change: () => Promise<void>): Promise<void> {
  if (typeof document === 'undefined' || !document.startViewTransition || reducedMotion()) {
    return change()
  }
  let failure: unknown
  const transition = document.startViewTransition(async () => {
    try {
      await change()
      // O novo prefers-color-scheme chega à página um instante depois da resposta do Electron.
      await Promise.race([frames(3), new Promise<void>((done) => setTimeout(done, 120))])
    } catch (error) {
      failure = error
    }
  })
  // Janela escondida: o navegador pula a animação, e as promessas dela rejeitam.
  transition.ready.catch(() => {})
  transition.finished.catch(() => {})
  await transition.updateCallbackDone
  if (failure !== undefined) throw failure
}
