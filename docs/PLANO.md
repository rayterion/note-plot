# Note Plot — Plano de implementação

Cada fase termina com o app funcionando e testado. Desenvolvimento orientado a testes (TDD): testes unitários para o núcleo, testes de integração para arquivos/IPC e testes de ponta a ponta (Playwright + Electron) para fluxos de UI.

## Fase 0 — Base

- [x] Fechar as perguntas em aberto do `PROJETO.md`
- [x] Inicializar repositório git
- [x] Scaffold Electron + TypeScript + React (dependências locais via npm)
- [x] Configurar lint, formatação, Vitest e Playwright
- [x] Definir interfaces do núcleo: armazenamento de notas, metadados, config local, observador de pasta, índice de busca, canvas
- [x] Ponte IPC tipada via `preload`

## Fase 1 — MVP

- [x] Config local (AppData / `~/.config`) com a última pasta
- [x] Seletor de pasta na primeira abertura; reabrir a última automaticamente
- [x] Aviso se a pasta não existir + escolher outra (sem apagar nada)
- [x] Leitura/escrita de notas `.txt` (`<id>-<slug>.txt`, LF na escrita, CRLF/LF na leitura, UTF-8, escrita atômica)
- [x] Leitura/escrita de metadados em `.noteplot/`
- [x] Canvas com pan e zoom
- [x] Notas como cartões: criar, editar, arrastar (posição persistida)
- [x] Blocos de categoria: criar, renomear, arrastar
- [x] Fio nota → bloco

## Fase 2 — Organização física

- [x] Arrastar a ponta do fio para outro bloco muda a categoria
- [x] Nota se desloca para perto do novo bloco (animação)
- [x] Atração física: notas se agrupam em volta do bloco sem se sobrepor
- [x] Fio nota ↔ nota (estilo distinto): criar e remover
- [x] Vigiar a pasta (eventos nativos + polling de fallback) e recarregar mudanças externas
- [x] Tratar .txt órfão e metadado órfão (adiantado na Fase 1)

## Fase 3 — Busca ao vivo

- [x] Índice em memória no processo principal, atualizado a cada mudança
- [x] Barra fixa no topo, busca a cada tecla (sem debounce: respostas antigas são descartadas)
- [x] Fuzzy no texto completo, ranking por relevância
- [x] Parser de filtros: `cat:`, `tag:`, data, `ligada:`
- [x] Lista de resultados: título, trecho com destaque, categoria
- [x] Realce no canvas (combina acende, resto esmaece)
- [x] Clique no resultado centraliza o canvas na nota

## Fase 4 — Busca semântica local

- [x] Escolher modelo de embeddings pequeno (ONNX) e validar desempenho
- [x] Gerar embeddings no processo principal (em worker, sem travar a UI)
- [x] Cache de embeddings local à máquina (userData/embeddings, por pasta, com hash do conteúdo)
- [x] Combinar ranking semântico com o textual

## Fase 5 — Polimento e empacotamento

- [x] Atalhos de teclado (Ctrl+N, Ctrl+B, Ctrl+0, Ctrl+O, Ctrl+K, F1)
- [x] Lista de pastas recentes (menu da pasta e tela de pasta sumida)
- [x] Desempenho com milhares de notas (teste com 3 000 notas)
- [x] Empacotar para Ubuntu (AppImage e .deb) — gerados e testados com a suíte e2e
- [ ] Empacotar para Windows (NSIS) — configurado; gerar num Windows com `npm run dist:win`
- [x] Duas instâncias na mesma pasta se enxergando (e2e, simula Windows + Ubuntu)
- [ ] Teste manual com a mesma partição NTFS no Windows e no Ubuntu (dual boot)

## Fase 6 — Arquivos grandes, painel lateral, cor/ícone e copiar

Vem antes da Fase 7: a revisão usa o leitor do painel e os cartões compactos.

Modelo e desempenho:

- [x] Fechar as perguntas da Fase 6 (decisões 27–29)
- [x] Pasta de teste grande: 3 000 notas pequenas + 200 notas de 5 mil palavras; medir abrir, buscar e reler
- [ ] Medir a memória do processo principal com a pasta grande (a medição pelo heap no teste foi descartada: ruído do coletor de lixo)
- [x] Snapshot com `preview`, `words`, `hash` e `long` no lugar do texto completo; canal `readNote`
- [x] Releitura comparando data de modificação e tamanho; ler só arquivos alterados
- [x] `saveNote` com hash da versão-base e detecção de conflito

Painel lateral:

- [x] Layout dividido canvas | painel, divisória arrastável, larguras mínimas, maximizar/restaurar, largura na config local
- [x] Editor de texto puro (CodeMirror 6 atrás de interface): desfazer, localizar/substituir, quebra de linha, contagem de palavras
- [x] Gravação automática (~1 s), ao trocar de nota/fechar e Ctrl+S; indicador de estado
- [x] Barra de conflito quando o arquivo muda por fora com edição pendente (usar a do disco / manter a minha / salvar como cópia)
- [x] Abrir pelo duplo clique, Enter, Ctrl+N e resultado da busca; remover a edição dentro do cartão

Cartões, cor e ícone:

- [x] Cartão compacto: ícone, título, cor, tamanho; prévia só para notas curtas
- [x] Cor (8 + nenhuma) e ícone (~30) por nota, no metadado; menu de contexto e cabeçalho do painel
- [x] Filtros `cor:` e `icone:`

Copiar:

- [x] Botão no cartão e no painel, menu de contexto, Ctrl+Shift+C, Ctrl+Enter na busca
- [x] Cópia feita pelo processo principal (ou pelo editor, se houver edição pendente); aviso com contagem de palavras

Testes:

- [x] e2e: abrir, editar e salvar arquivo de 5 mil palavras; conflito com edição externa; redimensionar o painel; copiar e conferir a área de transferência

## Fase 7 — Revisão espaçada (aba Estudos)

Núcleo (TDD, relógio injetado):

- [x] Fechar as perguntas da Fase 7 (decisões 23–26, 28, 30)
- [x] Interface `Scheduler` + adaptador ts-fsrs; estado do card recalculado a partir do histórico
- [x] Histórico: uma revisão por arquivo (`reviews/<noteId>/<ULID>.json`), leitura tolerante, deduplicação por id
- [x] Fila: vencidos até o fim do dia de estudo (virada às 4h), sem limite diário; ordem atrasados → hoje → novos
- [x] Cenários: "15 dias sem abrir" mostra tudo o que acumulou e todos os novos; duas máquinas revisando o mesmo card
- [x] Desfazer, adiar, pausar; selo "mudou desde a última revisão" (hash do texto)
- [x] Configurações por pasta (`settings/study.json`): retenção, virada do dia, limites opcionais — núcleo e IPC
- [x] Tela para mudar as configurações de estudo: botão "Configurar" no painel de estudos

Espaços e abas:

- [x] Campo `space` em notas e blocos (ausente = Notas); abas Notas | Estudos, cada uma com seu canvas
- [x] Mover nota entre espaços (mantém o histórico); busca no espaço atual, com opção de incluir os dois
- [x] Filtros `estado:` e `vence:`

Interface de estudo:

- [x] Sessão: frente → mostrar resposta (Espaço) → notas 1–4 com intervalo previsto; leitor do painel; editar e copiar
- [x] Revisar tudo ou só um bloco/baralho
- [x] Painel de estudos: contadores, previsão da semana, constância
- [x] Ao abrir: com cards atrasados, abrir direto na aba Estudos com o resumo e "Revisar agora"; sem atraso, abrir em Notas com contador

Testes:

- [x] e2e: transformar nota em card, revisar, avançar o relógio, ver a fila acumulada, desfazer; duas instâncias revisando a mesma pasta

## Depois da Fase 7

- [x] Excluir notas e categorias, indo para a lixeira da pasta, com "Desfazer" (decisão 50)
- [x] Intervalos de revisão em dias, sem passos no mesmo dia; esquecer volta no dia seguinte; teto de 1 ano (decisão 49)
- [x] Tela da lixeira (listar, restaurar depois do aviso e esvaziar): menu da pasta → "Lixeira da pasta…"
- [x] Atualização automática no Windows (decisão 51): electron-updater atrás de interface, aviso na barra do topo, testes com servidor local (integração e e2e)
- [x] Atualização automática no AppImage (Linux); o `.deb` fica sem atualização e sem aviso. E2e com AppImages reais contra servidor local (`npm run test:e2e:appimage-update`)
- [x] CI: testes em push/PR; release por tag: rascunho → NSIS (Windows) e AppImage + `.deb` (Linux) em paralelo → publicação em `rayterion/note-plot-releases`
- [x] Primeiro commit (README) no repositório público `rayterion/note-plot-releases`
- [ ] Token e segredo `RELEASES_TOKEN` no GitHub — ver `docs/RELEASE.md`
- [ ] Teste manual com releases de verdade: instalar a primeira release à mão (Windows e AppImage) e ver a seguinte chegar sozinha

## Tinta da memória

- [x] Cartões da aba Estudos desbotam conforme a chance de lembrar cai, e dá para revisar os vencidos de uma região selecionada (decisão 54; plano em [PLANO-TINTA.md](PLANO-TINTA.md))
- [x] O selo de estudo diz quando é a próxima revisão: "Nova · revisar hoje", "Próxima · em 12 d" (decisão 55)
- [x] Selos recalculados com o app aberto e `estado:aprendendo` corrigido (decisão 56)
- [x] "Para hoje" no painel conta as novas que entram hoje, e o botão respeita os limites diários (decisão 57)

## Tags, duplicar, tarefas, histórico, seleção, card com pergunta e Organizar

- [x] Tags com tela: painel, menu da nota, cartão, sugestões e `setTags` da IA (decisão 58)
- [x] Duplicar nota: menu, painel e Ctrl+D (decisão 59)
- [x] Histórico de versões do texto em `.noteplot/history/`, com restaurar e desfazer (decisão 60)
- [x] Listas de tarefas `[ ]` / `[x]` clicáveis no cartão e filtro `tarefas:` (decisão 61)
- [x] Ações em lote na seleção: cor, categoria, tag, mover e excluir (decisão 62)
- [x] Card com pergunta (`---`) e lacunas na revisão (decisão 63)
- [x] "Organizar" passa por cinco jeitos a cada clique (decisão 64)
- [ ] Plano para o celular: arquivos sincronizados e versão do app ([PLANO-CELULAR.md](PLANO-CELULAR.md)); decisões em aberto

## Cards bonitos e com fórmulas (LaTeX)

Os cards serão escritos quase sempre por IA (modo IA por arquivos), às vezes à mão. Hoje a revisão mostra o título num `<h1>` e o verso no editor de código (com números de linha), e o `cardFaces` (`src/core/card.ts`: `---` e lacunas) já chega à tela de forma simples (decisão 63): a pergunta aparece num bloco de texto sob o título e o verso continua no editor de código. O .txt continua texto puro: fórmula e formatação são só a forma de mostrar.

Perguntas a fechar antes (proposta entre parênteses):

- [ ] Delimitadores: `$…$` e `$$…$$` (proposta: também `\(…\)` e `\[…\]`, que as IAs usam muito; `\$` é cifrão literal)
- [ ] Onde renderizar: (proposta: só no espaço Estudos — título, frente, verso e cartão no canvas; em Notas um `$` de preço não vira fórmula)
- [ ] Biblioteca: (proposta: KaTeX — síncrono, rápido, sem rede, CSS e fontes locais; MathJax é mais completo e bem mais pesado) atrás de uma interface `MathRenderer`, como o ts-fsrs e o CodeMirror
- [ ] Além de fórmulas, renderizar um mínimo de formatação no verso (listas, **negrito**, `código`)? (proposta: não nesta fase)

Núcleo (TDD, sem DOM):

- [ ] `mathSegments(text)`: parte o texto em pedaços `texto | inline | bloco`, respeitando `\$`, `$` sem par, `$$` em várias linhas e lacunas com fórmula dentro (`{{c1::$x^2$}}`)
- [ ] Lacunas: a frente esconde a fórmula inteira; `[dica]` também aceita fórmula
- [ ] Fórmula inválida não quebra nada: mostra o código-fonte marcado como erro, com a mensagem no `title`
- [ ] Busca e cópia seguem no texto cru (a busca acha `\frac`; copiar devolve o .txt como está)

Renderização (renderer):

- [ ] Adaptador KaTeX com `trust: false`, `maxSize`/`maxExpand` limitados e `throwOnError: false`; cache por string
- [ ] Componente `CardText` que monta os pedaços (texto com quebras de linha preservadas + fórmulas), usado na revisão, no cartão do canvas e no título
- [ ] Título com fórmula: `setTitle`/`createNote` aceitam `$…$` no título; o nome do arquivo usa o slug sem os comandos (`\frac{a}{b}` → `frac-a-b`, nunca `\` ou `$`)
- [ ] Desempenho: o cartão do canvas só renderiza fórmula com zoom de perto (de longe mostra o título cru encurtado); medir com 3 000 cards com fórmula no `perf.test.ts`

Visual da revisão:

- [ ] Usar o `cardFaces`: título no alto, frente (pergunta/lacunas) abaixo, linha divisória, verso só depois de revelar. _Em parte_ (decisão 63): a frente e as lacunas já aparecem na revisão; falta a linha divisória e o leitor de card
- [ ] Verso num leitor "de card" (tipografia de leitura, sem números de linha nem cursor), com fórmulas; botão "Editar" abre o editor do painel como hoje
- [ ] Lacunas como etiquetas `[…]` destacadas na frente e a resposta realçada depois de revelar
- [ ] Superfície de card: centralizada, largura de leitura (~70 caracteres), sombra leve, cor do card na borda; virada curta ao revelar (desligada com `prefers-reduced-motion`)
- [ ] Barra de progresso da sessão (feitos / restantes) e dicas de tecla discretas (`Espaço`, `1–4`, `Ctrl+Z`)
- [ ] Modo escuro e tamanho de fonte do editor (A−/A+) valendo também para o card e as fórmulas

Visual no canvas (aba Estudos):

- [ ] Cartão de estudo com cara de card: frente (título + início da pergunta, com fórmula) e o selo de estado; lacunas aparecem como `[…]`, sem revelar a resposta
- [ ] Prévia no painel: alternar "Texto | Card" para ver como o card vai ficar enquanto edita

IA (modo IA por arquivos):

- [ ] `aiGuide.ts`: documentar delimitadores, fórmula no título e um exemplo completo de card (pergunta `---` resposta, com lacuna e fórmula)
- [ ] Avisar sobre o escape no JSON: `\frac` tem de ir como `\\frac`; `\t`, `\b`, `\f`, `\n`, `\r` sozinhos viram caracteres de controle (`\theta` vira TAB + "heta")
- [ ] `aiBridge.ts`: se uma fórmula do texto ou do título tem caractere de controle (TAB, backspace, form feed), a resposta traz `warnings` com o trecho e a correção provável, sem recusar a gravação
- [ ] Ação `checkMath` (ou campo na resposta de `createNote`/`setText`) dizendo quais fórmulas não renderizam, para a IA corrigir sozinha

Testes:

- [ ] Unitários: segmentação, escapes, lacunas com fórmula, slug do título, avisos de caractere de controle
- [ ] Componente: `CardText` com fórmula válida, inválida e texto com `$` de preço em Notas
- [ ] e2e: a IA cria um card com fórmula no título e na resposta; revisar, revelar e ver a fórmula renderizada; editar o .txt por fora e ver a mudança

## Ideias futuras (fora do plano)

- **Tamanho de fonte regulável** no canvas e no editor (separadamente), com atalhos (Ctrl+= / Ctrl+-) e guardado por máquina. _Editor feito_ (Ctrl+= / Ctrl+- / Ctrl+0 no texto e botões A−/A+, 10–28 px, localStorage). Falta o canvas: o tamanho do cartão entra nas regras de não sobrepor (`NOTE_FOOTPRINT`), então precisa de decisão antes.
- **Cartões legíveis de longe:** com zoom afastado, o título e o ícone crescem para compensar o zoom (e a cor ocupa o cartão inteiro), para dar para reconhecer cada caixa sem aproximar. _Feito_: abaixo do zoom 0,4 o cartão vira 200×160 (dentro do `NOTE_FOOTPRINT`), título até 3 linhas de 16–40 px com o ícone na mesma linha, cor no cartão inteiro; o tamanho vem de uma variável CSS posta uma vez no canvas (`farScale.ts`), sem re-renderizar os cartões

- Variáveis em templates de prompt (`{{nome}}`): preencher numa caixa antes de copiar. _Feito_: botão direito → "Copiar preenchendo {{variáveis}}…" (o Copiar normal não mudou); o processo principal preenche e copia, o .txt fica como está
- Separador frente/verso dentro do .txt (`---`) e lacunas estilo cloze. _Feito_ (decisão 63): a revisão já mostra a pergunta e esconde as lacunas; o visual de card e as fórmulas entram em "Cards bonitos e com fórmulas"
- Vários arquivos abertos em abas no painel
- Busca por significado em notas longas dividindo o texto em pedaços
- Compactação do histórico de revisões
