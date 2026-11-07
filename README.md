# Note Plot

Notas em texto puro (`.txt`) organizadas num canvas infinito. Windows e Ubuntu.
Visão, requisitos e decisões: [docs/PROJETO.md](docs/PROJETO.md). Plano por fases: [docs/PLANO.md](docs/PLANO.md). Releases e atualização automática: [docs/RELEASE.md](docs/RELEASE.md).

## Usar com uma IA

O botão **Prompt para IA**, no topo, copia um prompt com o caminho da pasta aberta e o protocolo completo. Cole numa IA que tenha acesso aos arquivos do computador (Claude Desktop com conector de arquivos, Claude Code, Cursor…) e diga o que você quer. Enquanto ela trabalha, a janela entra em modo IA e acompanha o que ela faz, inclusive de uma aba para a outra; quando termina, volta ao normal. O botão de mira no aviso para de acompanhar, e **Encerrar** interrompe a IA a qualquer momento. Detalhes na decisão 53 de [docs/PROJETO.md](docs/PROJETO.md).

## Desenvolvimento

```bash
npm install
npm run dev            # app com recarga automática
```

Se o terminal tiver `ELECTRON_RUN_AS_NODE=1` (alguns hosts, como o VS Code, definem), rode `unset ELECTRON_RUN_AS_NODE` antes.

## Testes

```bash
npm test               # unidade + integração (Vitest)
npm run test:fast      # o mesmo, sem os testes lentos (desempenho, modelo, atualizador, observador): ~4 s
npm run test:e2e       # ponta a ponta no Electron (Playwright); sem janela na tela no Linux
npm run models:download  # baixa o modelo de embeddings para .models/ (habilita os testes de busca semântica)
npm run check          # typecheck + lint + testes, como no CI
```

No Linux, os testes e2e rodam sem janela no desktop. Antes de publicar uma versão, rode também com
janelas de verdade (`NOTE_PLOT_E2E_HEADED=1 npm run test:e2e`), que pegam o que esse modo não vê:
gerenciador de janelas, área de transferência do sistema, GPU, X11 e Wayland. O e2e de atualização
do AppImage sempre abre janelas.

O `typecheck` é incremental (`tsc -b`, com `*.tsbuildinfo` fora do git) e o `lint` usa cache em
`node_modules/.cache/eslint`: sem mudanças, cada um roda em menos de 1 s.

## Instaladores

Gere cada um no próprio sistema (o `sharp` instala binários só da plataforma atual):

```bash
npm run dist:linux     # Ubuntu: dist/*.AppImage e dist/*.deb
npm run dist:win       # Windows: dist/note-plot-setup-<versão>.exe
npm run test:e2e:packaged  # roda a suíte e2e contra dist/linux-unpacked
npm run test:e2e:appimage-update  # gera dois AppImages e testa a atualização entre eles (servidor local)
```

Para publicar uma versão (com atualização automática no Windows e no AppImage), use uma tag (`npm version patch && git push --follow-tags`): o CI gera e publica os instaladores dos dois sistemas. Veja [docs/RELEASE.md](docs/RELEASE.md).

No Ubuntu 22.04+ o AppImage precisa da libfuse2 (`sudo apt install libfuse2t64` no 24.04) ou de `APPIMAGE_EXTRACT_AND_RUN=1`.

## Variáveis de ambiente

| Variável                       | Efeito                                       |
| ------------------------------ | -------------------------------------------- |
| `NOTE_PLOT_SEMANTIC=off`       | desliga a busca por significado              |
| `NOTE_PLOT_MODELS_DIR=<pasta>` | usa modelos já baixados (instalação offline) |
| `NOTE_PLOT_UPDATES=off`        | desliga a atualização automática             |
