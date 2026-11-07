/**
 * Flags do Chromium que rodam o Electron dos testes e2e sem janela na tela, no backend "headless"
 * do Ozone. O app continua sendo o de verdade (processo principal, preload, sandbox e renderização);
 * só não há janela no desktop. As flags não são API documentada do Electron: uma atualização dele
 * pode quebrá-las, e e2e/display.spec.ts existe para acusar isso.
 *
 * Sem uma tela definida o backend informa tamanho zero e a janela nasce com 1×1, onde nada recebe
 * clique. NOTE_PLOT_E2E_HEADED=1 volta às janelas de verdade, que pegam o que este modo não vê:
 * gerenciador de janelas, área de transferência do sistema, GPU, X11 e Wayland.
 */
export function e2eDisplayArgs(
  platform: NodeJS.Platform,
  env: Record<string, string | undefined>
): string[] {
  if (platform !== 'linux' || env['NOTE_PLOT_E2E_HEADED'] === '1') return []
  return ['--ozone-platform=headless', '--ozone-override-screen-size=1920,1080']
}
