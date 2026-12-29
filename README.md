# Note Plot

Notas em texto puro (`.txt`) organizadas num canvas infinito. Windows e Ubuntu.
Visão, requisitos e decisões: [docs/PROJETO.md](docs/PROJETO.md). Plano por fases: [docs/PLANO.md](docs/PLANO.md). Releases e atualização automática: [docs/RELEASE.md](docs/RELEASE.md).

## Baixar

Na página de [Releases](https://github.com/rayterion/note-plot/releases/latest):

| Sistema | Arquivo                        | Atualiza sozinho? |
| ------- | ------------------------------ | ----------------- |
| Windows | `note-plot-setup-<versão>.exe` | sim               |
| Linux   | `note-plot-<versão>.AppImage`  | sim               |
| Linux   | `note-plot_<versão>_amd64.deb` | não               |

- **Windows:** sem assinatura de código, o SmartScreen avisa na primeira instalação: **Mais informações → Executar assim mesmo**.
- **AppImage:** salve numa pasta sua (ex.: `~/Apps`), rode `chmod +x` no arquivo e abra. No Ubuntu 22.04+, instale a libfuse2 (`sudo apt install libfuse2t64` no 24.04).
- **.deb:** `sudo apt install ./note-plot_<versão>_amd64.deb`. Para atualizar, baixe e instale o `.deb` da versão nova.

## No dia a dia

- **Tema claro e da noite:** o botão ao lado de `?` troca entre Sistema, Claro e Noite. O da noite é feito para horas de trabalho: sem preto nem branco puros e sem nada pulsando; **Conforto** (Suave, Médio, Forte) ajusta o brilho e a força das cores.
- **Ctrl+K busca e também faz:** abaixo das notas achadas aparecem ações (nova nota, organizar, trocar o tema, lixeira…).
- **Visual e Texto:** notas e cards aparecem formatados (títulos, listas, tabelas, quadros `> [!TIP]`, fórmulas `$x^2$`). No painel, **Texto** (ou Ctrl+E) mostra o arquivo cru para editar; na revisão, o botão **Texto** faz o mesmo.
- **Tags:** botão de etiqueta no painel (ou botão direito na nota). Clicar numa `#tag` do cartão busca as notas com ela.
- **Listas de tarefas:** linhas que começam com `[ ]` ou `[x]` viram caixinhas no cartão; `tarefas:abertas` na busca acha o que falta fazer.
- **Histórico de versões:** botão do relógio no painel. O texto de antes de cada sessão de edição fica em `.noteplot/history/`, e dá para restaurar.
- **Duplicar:** Ctrl+D na nota selecionada, ou botão direito → Duplicar.
- **Várias notas de uma vez:** Shift+arrastar seleciona; a barra embaixo muda cor, categoria e tag, move de aba ou exclui.
- **Organizar:** cada clique organiza de um jeito (grade, coluna, duas colunas, por título, mais recentes).
- **Cards de estudo:** uma linha `---` separa a pergunta da resposta; `{{c1::palavra}}` esconde a palavra até revelar.
- **Áreas:** **Área** na doca (a barra embaixo), ou selecione cartões e "Agrupar em área" (Ctrl+G). A área tem a cor que você escolher; arraste a aba para levar tudo o que está dentro, e as alças da borda mudam o tamanho. De longe, o nome dela aparece grande. `área:nome` na busca acha o que está dentro.
- **De longe:** no zoom mais afastado cada cartão vira cor com ícone ou inicial, e os nomes de blocos e áreas continuam legíveis. Passe o mouse num cartão para espiar. O menu **Visão** liga a cor do bloco nas notas sem cor e o minimapa.

- **No iPhone:** os cards de Estudos viram um app de revisão (PWA, sem custo): revele, responda Errei/Difícil/Bom/Fácil, estude sem internet, e as respostas voltam para o computador. As notas vão cifradas por uma frase-senha. Em **Configurações de estudo → Sincronizar com o celular**; como montar o servidor e instalar no iPhone está em [docs/PLANO-CELULAR.md](docs/PLANO-CELULAR.md).

Detalhes nas decisões 58 a 65 e 69 a 72 de [docs/PROJETO.md](docs/PROJETO.md).

## Usar com uma IA

O botão **Prompt para IA**, na doca (a barra embaixo), copia um prompt com o caminho da pasta aberta e o protocolo completo. Cole numa IA que tenha acesso aos arquivos do computador (Claude Desktop com conector de arquivos, Claude Code, Cursor…) e diga o que você quer. Enquanto ela trabalha, a janela entra em modo IA e acompanha o que ela faz, inclusive de uma aba para a outra; quando termina, volta ao normal. O botão de mira no aviso para de acompanhar, e **Encerrar** interrompe a IA a qualquer momento. Detalhes na decisão 53 de [docs/PROJETO.md](docs/PROJETO.md).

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
npm run test:e2e       # ponta a ponta no Electron e no app do celular (Playwright; o do celular usa o Chrome do sistema); sem janela na tela no Linux
npm run verify:worker  # roda o servidor de sincronização no runtime da Cloudflare (workerd + D1 local), sem conta
npm run build:mobile   # gera o app do celular em dist-mobile/ (npm run dev:mobile para mexer na tela)
npm run setup:server   # monta o servidor do celular na Cloudflare num comando (veja docs/PLANO-CELULAR.md)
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

## Licença

[GNU AGPL 3.0](LICENSE) (`AGPL-3.0-only`). Você pode usar, estudar, mudar e distribuir o Note Plot. Quem distribui uma versão modificada, ou a oferece como serviço pela rede, precisa abrir o código dela sob a mesma licença.
