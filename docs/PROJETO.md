# Note Plot — Projeto

## Visão

App desktop multiplataforma (Windows + Ubuntu) de notas em texto puro, organizadas num canvas infinito, como papéis espalhados numa mesa.

Dois usos, em duas abas (Fase 7):

- **Notas:** lembretes e arquivos de referência, inclusive grandes (prompts e templates de prompt com mais de 5 mil palavras), que precisam ser lidos, editados e copiados com rapidez.
- **Estudos:** assuntos para revisar com repetição espaçada, no estilo do Anki, sem sair do mesmo sistema de notas.

## Princípios

- **O .txt é a fonte da verdade do conteúdo.** Se o app morrer, as notas continuam legíveis em qualquer editor.
- **Metadados ficam fora do .txt.** Layout, categorias, tags e fios ficam em arquivos separados.
- **O app não faz sync.** Ele só aponta para uma pasta escolhida pelo usuário.
- **Nunca apagar dados por engano.** Pasta ausente, arquivo corrompido ou conflito → avisar, não destruir.
- **Dependências externas isoladas.** Canvas, índice de busca, sistema de arquivos e embeddings ficam atrás de interfaces próprias, para poderem ser trocados sem mexer no núcleo.
- **Arquivo grande é caso normal, não exceção** (Fase 6). Nada no app pode depender de carregar ou mostrar o texto inteiro de todas as notas ao mesmo tempo.
- **Revisar nunca perde histórico** (Fase 7). Cada revisão é registrada à parte e nunca é sobrescrita; o estado de estudo é sempre recalculável a partir desse histórico.

## Requisitos funcionais

### Canvas

- Ao abrir, o app cai direto no canvas com as notas.
- Navegação: arrastar (pan) e zoom.
- Notas aparecem como cartões; dá para criar, editar e arrastar.
- **De longe dá para se achar:** três níveis de zoom (de perto, de longe, mapa); no mapa, cada cartão vira cor com ícone ou inicial, e os nomes de blocos e áreas ficam legíveis (decisão 70).
- **Áreas:** regiões coloridas que agrupam notas e blocos; tudo o que está dentro vai junto quando a área se move, e de longe o nome dela aparece grande (decisão 69).

### Categorias e fios

- **Bloco de categoria:** as notas da categoria ficam fisicamente próximas do bloco.
- **Fio nota → bloco:** fio simples ligando cada nota ao seu bloco.
- **Mover entre blocos:** arrastar a ponta do fio para outro bloco; a nota muda de categoria e se desloca fisicamente para perto do novo bloco.
- **Fio nota ↔ nota:** estilo visual diferente, independente de bloco.

### Destaque por data

- Cada nota pode ter uma data de destaque (opcional), definida no menu da nota ou no painel lateral.
- A partir desse dia a nota fica em destaque, e continua assim até o usuário dispensar: pelo botão da própria nota ou por "Dispensar todas".
- O destaque aparece no cartão (também visto de longe), no painel e na bandeja "N em destaque", que lista as notas e leva até cada uma, porque no canvas infinito ela pode estar fora da tela.

### Tinta da memória

- Na aba Estudos, o cartão desbota conforme cai a chance estimada de lembrar a nota. Dá para ver no canvas quais assuntos estão se apagando.
- O selo diz quando é a próxima revisão: "Nova · revisar hoje" para card novo e "Próxima · em 12 d" para card agendado.
- "N apagando", no painel de estudos, acende esses cards pela busca. Shift+arrastar seleciona uma região, e "Revisar seleção" revisa só os vencidos dela.

### Tags, tarefas e versões

- **Tags:** cada nota tem tags livres, editadas no painel ou no menu da nota. Aparecem no cartão (clicar numa busca por ela) e valem para o filtro `tag:`.
- **Listas de tarefas:** linhas do .txt que começam com `[ ]` ou `[x]` viram caixinhas no cartão. Clicar marca a tarefa no arquivo.
- **Histórico de versões:** o texto de antes de cada sessão de edição fica guardado, e dá para ver e restaurar qualquer versão.
- **Duplicar:** uma cópia da nota ao lado dela, para partir de um prompt ou template pronto.
- **Seleção:** com várias notas selecionadas, uma barra muda a cor, a categoria ou a tag, move de aba ou exclui todas de uma vez.
- **Organizar:** cada clique no botão organiza de um jeito (grade, coluna, duas colunas, por título, mais recentes).
- **Card com pergunta:** na aba Estudos, uma linha `---` separa a pergunta da resposta, e `{{c1::palavra}}` esconde a palavra até revelar.

### Visão formatada

- Notas e cards aparecem formatados: títulos, listas, tarefas, tabelas, quadros de destaque, código e fórmulas LaTeX.
- **Visual | Texto:** no painel (Ctrl+E) e na revisão, um botão mostra o texto cru do arquivo, para editar ou quando algo não desenha direito.
- Nota em texto puro continua igual e abre direto no editor.

### Modo IA

- O botão "Prompt para IA", no topo, copia um prompt com o caminho da pasta aberta e tudo o que uma IA precisa saber. O usuário cola na IA dele e diz o que quer.
- Na aba Estudos, o mesmo botão vira "Prompt de flashcards": copia o mesmo protocolo mais um guia para a IA criar e revisar baralhos no padrão do app (ver decisão 67).
- Enquanto uma IA mexe na pasta, a janela fica em modo IA: luz nos cantos com as cores daquela IA, aviso com o nome e a tarefa, e notas que acendem ao serem mudadas. Quando ela termina, a janela volta ao normal sozinha.
- A câmera acompanha a IA: o canvas desliza até o que ela está fazendo, e a aba muda junto se ela for para a outra.

### Busca

- Barra fixa no topo, atualiza a cada tecla.
- Resultados ordenados por relevância: título, trecho com termo destacado, categoria.
- No canvas: notas que combinam acendem, as outras esmaecem.
- Clicar num resultado leva o canvas até a nota.
- Critérios:
  - Texto completo com fuzzy.
  - Filtros: `cat:`, `tag:`, data, `ligada:`.
  - Busca semântica (embeddings locais) — fase posterior.

## Pasta de dados

- O usuário escolhe uma pasta (ex.: `G:/notas`, compartilhada entre Windows e Ubuntu).
- **Primeira abertura:** pede a pasta. **Seguintes:** abre automaticamente a última usada.
- O caminho da última pasta fica numa config local da máquina, **nunca** dentro da pasta de notas:
  - Windows: `%APPDATA%/note-plot/config.json`
  - Ubuntu: `~/.config/note-plot/config.json`
- Pasta inexistente (drive desmontado): avisar e permitir escolher outra, sem apagar nada.
- Lista de pastas recentes: opcional.

### Cuidados com NTFS compartilhado

- Nomes de arquivo seguros no Windows: `<id>-<slug>.txt` (slug só com `[a-z0-9-]`, tamanho limitado). O título real fica nos metadados.
- Ler CRLF e LF; escrever sempre LF.
- Escrever em UTF-8 sem BOM (aceitar BOM na leitura).
- Escrita atômica: grava em arquivo temporário e renomeia.
- Pasta somente leitura (o Linux monta o NTFS assim quando o Windows não foi desligado por completo, como na Inicialização Rápida): o app avisa em português, desfaz a mudança na tela e mantém o texto digitado no painel. Ele não força a gravação: isso arriscaria corromper o disco.
- Vigiar a pasta e recarregar quando algo mudar por fora (usar polling quando eventos nativos não forem confiáveis, como em NTFS montado no Linux).

### Estrutura proposta da pasta

```
notas/
├── 01JX3K…-lista-de-compras.txt
├── 01JX3M…-ideias-projeto.txt
└── .noteplot/
    ├── notes/<id>.json              # posição, categoria, tags, datas; + espaço, cor, ícone (Fases 6–7); + data de destaque (opcional)
    ├── blocks/<id>.json             # bloco de categoria: nome, posição, cor; + espaço (Fase 7)
    ├── links/<id>.json              # fio nota↔nota
    ├── areas/<id>.json              # área: nome, retângulo, cor, espaço, recolhida (decisão 69)
    ├── study/<noteId>.json          # (Fase 7) card de estudo: adicionado em, pausado, adiado até
    ├── reviews/<noteId>/<id>.json   # (Fase 7) uma revisão por arquivo, nunca editada
    ├── settings/study.json          # (Fase 7) retenção desejada, virada do dia, limites opcionais
    ├── history/<noteId>/<data>_<hash>.txt  # versões antigas do texto (decisão 60)
    ├── trash/<id>/                  # lixeira da pasta (decisão 50)
    └── ai/                          # modo IA (decisão 53)
        ├── README.md                # manual para a IA, gravado pelo app
        ├── commands.json            # a IA grava: lote de comandos
        ├── result.json              # o app grava: resposta ao lote
        └── board.json               # o app grava: mapa da pasta, só durante uma sessão
```

IDs: ULID (ordenável por data, seguro em nome de arquivo).

## Decisões técnicas

| Camada     | Escolha                  | Motivo                                               |
| ---------- | ------------------------ | ---------------------------------------------------- |
| Shell      | Electron + TypeScript    | Stack só em TS/Node; canvas idêntico nos dois SOs    |
| UI         | React                    | Ecossistema e integração com libs de canvas          |
| Canvas     | React Flow               | Canvas infinito pronto, pan/zoom, nós e arestas; MIT |
| Busca      | MiniSearch ou FlexSearch | Índice em memória, fuzzy, rápido                     |
| Embeddings | onnxruntime-node         | Modelos locais, sem servidor                         |

**Descartado na v1:** Tauri — exige Rust e o WebView varia entre distros Linux.

### Divisão de processos

- **Processo principal (Node):** ler/escrever arquivos, vigiar a pasta, índice de busca, config local.
- **Janela (React):** canvas, blocos, fios, barra de busca.
- Comunicação via IPC com API mínima e tipada exposta por `preload` (sem `nodeIntegration` na janela).

## Decisões fechadas (2026-11-03)

1. **Categoria fica nos metadados** (`.noteplot/notes/<id>.json`), nunca no .txt. Mantém o .txt puro e evita que edições externas quebrem a categoria.

2. **Uma categoria principal por nota + várias tags livres.** A categoria define o bloco e a posição física (uma nota não fica perto de dois blocos ao mesmo tempo); tags cobrem a classificação múltipla e são filtráveis por `tag:`.

3. **Um arquivo de metadados por entidade** (nota, bloco, fio) em `.noteplot/`. Menos conflito quando duas máquinas editam a mesma pasta; um arquivo corrompido afeta só uma entidade.

4. **Canvas: React Flow.** Licença MIT e modelo nós+arestas encaixa direto em notas+blocos+fios. Fica isolado atrás de uma interface própria.

5. **Arquivos órfãos:** .txt sem metadados vira nota nova "sem categoria" numa área de entrada; metadado sem .txt é ignorado e mantido (não apagado) até limpeza manual.

6. **(Substituída pela decisão 37: o título agora fica no metadado.)** ~~Título = primeira linha não vazia do .txt.~~ O metadado guarda o nome do arquivo (`fileName`); quando o título muda, o app renomeia o .txt para o novo slug (grava o novo, atualiza o metadado, remove o antigo). Um .txt criado por fora mantém o nome original. A nota continua autoexplicativa fora do app.

## Decisões da Fase 2

7. **Atração física** (regras em `src/core/layout.ts`):
   - Nenhuma nota ou bloco novo, nem nota solta após arrastar, fica sobreposta: é empurrada para a vaga livre mais próxima.
   - Nota de categoria solta a mais de 800 unidades do bloco volta (animada) para a primeira vaga livre abaixo dele.
   - Arrastar um bloco leva junto as notas da categoria, mantendo o arranjo.
   - Trocar de categoria (arrastando a ponta do fio até outro bloco) põe a nota numa vaga livre do novo bloco. Soltar o fio no vazio não muda nada.

8. **Fio nota↔nota:** arrastar do ponto à direita de uma nota até outra nota. Não duplica (A→B e B→A são o mesmo fio). Selecionar o fio e apertar Delete remove; Delete nunca apaga notas nem blocos.

9. **Vigiar a pasta:** chokidar com eventos nativos; no Linux, se a pasta estiver em NTFS/FAT/rede (via `/proc/mounts`), usa polling. Além disso, releitura completa a cada 10 s em qualquer sistema (cobre drives virtuais como o G: do Google Drive). A janela só é avisada se o conteúdo realmente mudou, então as gravações do próprio app não causam recarga.

## Decisões da Fase 3

10. **Busca de texto:** sem acento e sem caixa, por prefixo (resultados já na primeira letra), fuzzy (tolera ~1 erro a cada 5 letras), todas as palavras precisam casar, título pesa o dobro do corpo. Índice MiniSearch em memória no processo principal, um por pasta, sincronizado com o estado atual a cada busca (só reindexa notas cujo texto mudou).

11. **Sintaxe dos filtros** (combináveis entre si e com texto):
    - `cat:casa` — categoria cujo nome contém o valor; `cat:"minha casa"` com espaço; `cat:nenhuma` = sem categoria. Vários `cat:` = qualquer um deles.
    - `tag:urgente` — tags do metadado **ou** `#hashtags` no texto da nota (não há tela de tags ainda). Vários `tag:` = todos.
    - `data:` — pela data de modificação: `2026-11-03`, `2026-11`, `2026`, `>X`, `>=X`, `<X`, `<=X`, `X..Y`, `hoje`, `ontem`, `7d` (últimos 7 dias). Data inválida gera aviso e é ignorada.
    - `ligada:conta` — notas ligadas (fio nota↔nota) a uma nota cujo título contém "conta"; `ligada:sim` / `ligada:não`.
    - Só filtros, sem texto: resultados do mais recente para o mais antigo.

12. **Interface:** Ctrl+K (ou Ctrl+F) foca a busca; ↑/↓ navegam, Enter vai até o resultado, Esc limpa. No canvas, notas que casam ganham contorno; as outras, blocos sem nenhuma nota encontrada e os fios esmaecem. Com busca ativa, qualquer mudança (local ou vinda de fora) refaz a busca.

## Decisões da Fase 4

13. **Modelo:** `Xenova/multilingual-e5-small` quantizado (q8, ~118 MB, vetores de 384 dimensões, bom em português), via transformers.js (que usa o onnxruntime-node e já traz o tokenizador). Perfil em `src/main/adapters/models.ts`; trocar de modelo invalida o cache sozinho.

14. **Distribuição:** o modelo é baixado na primeira vez para a pasta local do app (`userData/models`), com progresso na barra de busca. Sem rede ou sem modelo, a busca por significado fica "indisponível" e a busca por texto continua normal. `NOTE_PLOT_MODELS_DIR` aponta para modelos já baixados (instalação offline); `NOTE_PLOT_SEMANTIC=off` desliga o recurso.

15. **Onde roda:** num worker thread do processo principal (no processo principal, cada lote de 16 notas travava o IPC por ~190 ms). Um único modelo carregado serve todas as pastas.

16. **Cache de vetores:** `userData/embeddings/<hash da pasta>.json`, por máquina, nunca na pasta de notas. Cada vetor guarda o hash do texto: só notas alteradas são recalculadas.

17. **Corte de relevância** (o e5 dá notas parecidas a tudo, ~0,81–0,89): entra quem tem similaridade ≥ 0,84 **e** está a no máximo 0,02 do melhor resultado, até 5 notas. Calibrado com notas reais; prioriza precisão (com uma nota muito parecida, as menos parecidas ficam de fora).

18. **Combinação com o texto:** só o texto livre (sem os filtros) vai para o modelo, a partir de 3 letras. Resultados do texto vêm primeiro; depois as notas achadas só pelo significado, marcadas "por significado" na lista e com contorno tracejado no canvas. Filtros valem para as duas. Quando o índice fica pronto, a busca aberta é refeita.

**Testes com o modelo real:** `npm run models:download` baixa o modelo para `.models/` (fora do git). Sem ele, os testes que precisam do modelo são pulados.

## Decisões da Fase 5

19. **Atalhos:** Ctrl+N (nota), Ctrl+B (bloco), Ctrl+0 (enquadrar), Ctrl+O (trocar pasta), Ctrl+K (buscar), F1 ou ? (ajuda). Tabela única em `src/renderer/src/shortcuts.ts`, usada também na ajuda. Nota criada abre direto no editor.

20. **Pastas recentes:** até 10, na config local. Menu ao clicar no caminho da pasta (as não encontradas aparecem desabilitadas) e lista na tela de pasta sumida.

21. **Desempenho (3 000 notas):** abrir ~0,4 s no disco e ~1,7 s até o canvas; busca no processo principal ≤ 25 ms; de tecla a realce ~100–200 ms. Técnicas: trecho/destaque só dos 50 primeiros resultados; realce por nó (`data-match`) com assinatura individual; nós reaproveitados; de longe (zoom < 40 %) o cartão mostra só o título; só o que está na tela é desenhado. Duplo clique numa nota vista de longe aproxima e abre o editor.

22. **Empacotamento:** electron-builder. Ubuntu: AppImage (~155 MB) e .deb (~124 MB). Windows: instalador NSIS (por usuário, pasta escolhível). Ficam de fora: provedores de GPU do onnxruntime, binários de outras plataformas, onnxruntime-web (já embutido no transformers.js) e as bibliotecas da janela (já compiladas). Binários nativos ficam fora do asar. O modelo de embeddings não vai no instalador (baixado no primeiro uso). Metadados provisórios a trocar: `author` e `linux.maintainer` (o `homepage` aponta para as releases).

---

# Planejado — Fases 6 e 7

As Fases 6 e 7 estão implementadas (decisões 31–36 e 41–48). Cada decisão abaixo tem um padrão proposto; as perguntas em aberto estão no fim.

## Fase 6 — Arquivos grandes, painel lateral, cor/ícone e copiar

### Painel lateral de edição

Substitui a edição dentro do cartão.

- **Abrir:** duplo clique na nota, Enter na nota selecionada, Ctrl+N (nota nova) e Enter num resultado da busca abrem a nota num painel à direita, com a altura da janela. O canvas encolhe para dar lugar ao painel.
- **Tamanho:** uma divisória arrastável divide canvas e painel. Larguras mínimas: 320 px para cada lado. Duplo clique na divisória alterna entre 50/50 e a última largura usada. Um botão maximiza o painel (o canvas some até restaurar). A largura fica na config local de cada máquina.
- **Fechar:** botão ✕ ou Esc quando o foco não está no texto. Abrir outra nota salva a atual e a substitui. Na v1, uma nota por vez.
- **Editor de texto puro:** CodeMirror 6, atrás de uma interface própria. Ele rola sem travar com dezenas de milhares de linhas e tem:
  - desfazer e refazer;
  - localizar e substituir (Ctrl+F dentro do painel);
  - quebra de linha liga/desliga e fonte monoespaçada opcional;
  - contagem de palavras e caracteres.

  Não há formatação: o que aparece é exatamente o .txt.

- **Gravação:** automática cerca de 1 s depois de parar de digitar, ao trocar de nota, ao fechar o painel e com Ctrl+S. Um indicador mostra "Salvo", "Salvando…" ou "Erro ao salvar". Continua com escrita atômica e LF. A regra de renomear o arquivo quando o título muda (decisão 6) vale ao salvar.
- **Mudança vinda de fora com a nota aberta:**
  - Sem edição pendente: recarrega e mantém a posição de leitura.
  - Com edição pendente: mostra uma barra de conflito com [Usar a versão do disco] [Manter a minha] [Salvar a minha como cópia]. Nada é descartado sem o usuário escolher. O salvamento envia o hash da versão que o editor carregou; se o disco não bate mais com esse hash, é conflito.

### Cartões compactos, cor e ícone

Com arquivos grandes, o canvas não pode mais mostrar o conteúdo inteiro das notas.

- **O cartão mostra:** ícone, título, cor e um rodapé com o tamanho (ex.: "5,2 mil palavras"). No espaço Estudos, o rodapé mostra também o selo de vencimento.
- **Prévia do corpo só para notas curtas** (até 280 caracteres). Lembretes continuam legíveis direto no canvas; arquivos longos aparecem só com título e tamanho.
- **Cor por nota, independente da categoria:** paleta fixa de 8 cores, mais "nenhuma", aplicada como faixa lateral e fundo suave no cartão. A categoria continua sendo o bloco e o fio.
- **Ícone por nota:** conjunto fixo de cerca de 30 ícones (lucide), como prompt, template, livro, lista, ideia, código, alerta e link.
- **Onde escolher:** menu de contexto (botão direito no cartão) e cabeçalho do painel.
- **Novos filtros de busca:** `cor:azul` e `icone:prompt`.

### Copiar o conteúdo inteiro

Feito para prompts que se copiam várias vezes por dia.

- **Botão de copiar:** aparece no cartão ao passar o mouse e fica sempre visível no cabeçalho do painel.
- **Atalhos:** Ctrl+Shift+C copia a nota selecionada ou aberta. Na busca, Ctrl+Enter num resultado copia sem abrir a nota (buscar "prompt revisão", depois Ctrl+Enter).
- **Templates de prompt:** `{{nome}}` no texto vira variável. Botão direito → "Copiar preenchendo {{variáveis}}…" abre uma caixa com um campo por variável (na ordem em que aparecem; Enter vai para o próximo, Shift+Enter quebra a linha, Ctrl+Enter copia). Quem preenche e copia é o processo principal; o .txt nunca muda. Nomes aceitam letras, números, espaço, `.`, `-` e `_`; `{{}}` e chaves de JSON não contam. Sem variáveis, copia como está e avisa. O Copiar normal continua copiando o texto cru.
- **O que é copiado:** o arquivo inteiro. Se a nota está aberta com edição pendente, copia o que está no editor. A cópia é feita pelo processo principal, que lê do disco, e a janela não precisa ter o texto.
- **Aviso:** "Copiado · 5.231 palavras".

### Mudanças de arquitetura (exigidas por arquivos grandes)

- **A janela deixa de receber o texto completo.** O snapshot passa a levar `preview` (até ~300 caracteres), `words` e `bytes`. O texto inteiro só vem via `readNote(id)`, ao abrir o painel ou um card de estudo. Hoje 3 000 notas de 40 KB significariam cerca de 120 MB atravessando o IPC e o estado do React.
- **Releitura por data e tamanho:** a releitura periódica compara data de modificação e tamanho de cada arquivo e só lê os que mudaram. Hoje ela relê e compara tudo, o que não escala com arquivos grandes.
- **Memória do processo principal:** continua com o texto completo para o índice de busca; o orçamento vai ser medido com a pasta de teste grande. Se não couber, o índice passa a ler sob demanda.
- **Busca por significado em notas longas:** continua usando os primeiros 2 000 caracteres. Dividir notas longas em pedaços e combinar os vetores fica como melhoria futura.
- **Novos canais IPC:** `readNote`, `saveNote(id, texto, hashBase)` (detecta conflito), `copyNote` e `setNoteStyle(id, {cor, ícone})`.

### Impacto nas decisões existentes

- **19 (atalhos):** Ctrl+N cria a nota e abre no painel; o duplo clique abre o painel, em vez da edição dentro do cartão.
- **21 (desempenho):** o modo "de longe" (só o título) passa a ser o modo normal para notas longas em qualquer zoom.
- **Testes de desempenho:** a pasta de teste ganha arquivos grandes (por exemplo, 200 notas de 5 mil palavras).

## Fase 7 — Revisão espaçada (aba Estudos)

### Conceito

- **Duas abas no topo: Notas e Estudos.** Cada nota e cada bloco pertencem a um _espaço_, guardado no metadado (`space`). A aba Notas é o canvas de hoje e mostra só as notas do espaço Notas. A aba Estudos tem o mesmo canvas (blocos, fios, busca), em que os blocos funcionam como baralhos ou assuntos, e acrescenta a revisão.
- **Mesma pasta, mesmos .txt:** o espaço é só metadado. Metadado antigo sem o campo conta como Notas, então não há migração.
- **Mover entre espaços:** pelo menu de contexto ("Mover para Estudos" / "Mover para Notas"). Ao entrar em Estudos, a nota vira card novo. Ao sair, o histórico de revisões fica guardado, e se a nota voltar, continua de onde parou. Uma nota movida sem categoria cai na coluna de entrada do outro espaço.
- **Card = nota.** A frente é o título (primeira linha); o verso é o resto do arquivo. Isso vale para um assunto inteiro ("Teorema de Bayes" e a explicação embaixo) e também para pergunta e resposta.

### Sessão de revisão

- **Onde começa:** botão "Revisar" na aba Estudos (as seções escolhidas; ver decisão 66) ou no bloco (só aquele baralho).
- **Fluxo:**
  1. Mostra a frente.
  2. "Mostrar resposta" (Espaço) abre o verso no mesmo leitor do painel lateral, só leitura até clicar em Editar.
  3. O usuário dá uma nota de 1 a 4: **Errei / Difícil / Bom / Fácil**. Cada botão mostra o próximo intervalo previsto ("Bom · 4 d"). Atalhos: teclas 1–4.
- **Outras ações:**
  - desfazer a última nota (Ctrl+Z);
  - adiar para amanhã;
  - pausar o card (sai da fila até ser reativado);
  - editar (abre o painel);
  - copiar.
- **Nota editada depois da última revisão** ganha o selo "mudou desde a última revisão". A revisão guarda o hash do texto, então isso é detectável.

### Agendamento

- **Algoritmo:** FSRS, o padrão atual do Anki, via ts-fsrs, atrás de uma interface `Scheduler` no núcleo. A retenção desejada é configurável (padrão 90%). Os passos de aprendizado e reaprendizado são os do FSRS.
- **Dia de estudo:** vira às 4h, no horário local, como no Anki. Um card está "vencido" se a data dele é até o fim do dia de estudo atual.
- **Fila, sem limite diário por padrão:** entram tudo o que venceu e todas as notas novas. **Depois de muitos dias sem abrir o app, a fila mostra tudo o que acumulou e todas as notas nunca revisadas. Nada é escondido nem descartado.**
- **Ordem da fila:**
  1. atrasados, os de menor retenção estimada primeiro;
  2. os que vencem hoje;
  3. os novos, os mais antigos primeiro.
- **Opções, desligadas por padrão:** limite de novos por dia, limite de revisões por dia e "espalhar o atraso" em N dias. Mesmo com limite, sempre existe o botão "mostrar todas".
- **Ao abrir o app** (decisão 26): se houver cards **atrasados** (vencidos em dias anteriores), o app abre direto na aba Estudos com o resumo do atraso ("Você ficou 12 dias sem revisar: 87 pendentes (40 atrasadas, 47 novas). [Revisar agora]"). A sessão não começa sozinha. Sem atraso, abre na aba Notas, e a aba Estudos mostra o contador do dia.

### Painel de estudos

- **Contadores:** para hoje, atrasadas, novas, pausadas e total.
- **Próximos dias:** previsão de vencimentos da semana.
- **Constância:** dias seguidos revisando e revisões por dia nas últimas semanas.
- **Busca no espaço atual:** filtros novos `estado:novo|aprendendo|revisao|pausado` e `vence:hoje|atrasada|7d`. Os filtros existentes continuam valendo.

### Dados e duas máquinas

- **Uma revisão por arquivo:** `.noteplot/reviews/<noteId>/<ULID>.json` guarda data, nota de 1 a 4, duração, hash do texto e o id da instalação. O arquivo é criado uma vez e nunca é editado.
- **Estado recalculado:** o estado de cada card é obtido reproduzindo o histórico em ordem cronológica, o que é determinístico e rápido. Se o Windows e o Ubuntu revisarem o mesmo card sem se verem, as duas revisões entram no histórico e não há conflito de escrita.
- **Configurações do card:** `.noteplot/study/<noteId>.json` guarda adicionado em, pausado e adiado até. É editado raramente e vale "o último a gravar".
- **Desfazer** apaga só a revisão que acabou de ser criada nesta sessão, nesta máquina. É a única exceção a "não apagar", e ela é controlada.
- **Muitos arquivos com o tempo:** cerca de 90 mil em 5 anos com 50 revisões por dia. Fica planejada uma compactação opcional: revisões com mais de 1 ano viram um arquivo anual por card, com duplicatas removidas pelo id. Assim é seguro mesmo se as duas máquinas compactarem ao mesmo tempo.
- **Relógio injetável:** já existe no núcleo (`now`). Os testes simulam "15 dias sem abrir o app" sem esperar.

### Novos canais IPC

`setNoteSpace`, `getStudyQueue`, `reviewCard(noteId, nota, duração)`, `undoReview`, `suspendCard`, `buryCard`, `getStudyStats` e `getStudySettings` / `setStudySettings`.

## Decisões fechadas das Fases 6 e 7

23. **Espaços separados:** notas de estudo não aparecem na aba Notas, e vice-versa. A busca fica no espaço atual, com opção de incluir os dois.
24. **Card:** a frente é o título (do metadado, decisão 37) e o verso é o conteúdo inteiro do .txt. O separador `---` dentro do .txt fica como ideia futura.
25. **Sem limite diário:** a fila mostra tudo o que venceu e todas as notas novas. Limites são opcionais e vêm desligados.
26. **Ao abrir com atraso:** com cards atrasados, abre direto na aba Estudos com o resumo, sem começar a sessão sozinha. Sem atraso, abre em Notas.
27. **Copiar:** copia o conteúdo do .txt (que não tem mais o título, decisão 37). "Copiar com título" fica no menu de contexto.
28. **FSRS** (via ts-fsrs) e **CodeMirror 6**, cada um atrás de uma interface própria.
29. **Ícones:** conjunto fixo (lucide), sem emoji livre.
30. **Fios entre espaços:** não na v1.

Também ficam valendo os padrões propostos para as perguntas que não foram feitas diretamente: histórico com uma revisão por arquivo e prévia no cartão só para notas de até 280 caracteres.

## Decisões da implementação da Fase 6

31. **Edição só no painel.** O cartão não tem mais editor. Duplo clique, Enter num resultado da busca, Ctrl+N e "Abrir" no menu de contexto abrem o painel. Duplo clique num cartão visto de longe aproxima o canvas e abre o painel.
32. **Painel:**
    - A largura fica no `localStorage` da janela, que mora na pasta local do app (`userData`); cada máquina guarda a sua.
    - Esc fecha o painel quando o foco está fora do texto. Dentro do editor, o Esc fica com o CodeMirror (por exemplo, para fechar a busca do Ctrl+F).
    - Não dá para fechar nem trocar de nota com um conflito sem resolver, porque o texto digitado se perderia.
    - Se o arquivo for apagado por fora durante a edição, a barra oferece "Recriar com o meu texto" ou "Descartar".
    - As preferências do editor (quebra de linha, fonte monoespaçada) também ficam no `localStorage`.
33. **Conflito, como é detectado:** o painel guarda o hash da versão do disco que abriu. Uma mudança vinda de fora, sem edição pendente, recarrega o texto. Com edição pendente, a barra de conflito aparece na hora, sem esperar a próxima gravação. Ao salvar, o processo principal relê o arquivo e compara o hash antes de gravar.
34. **Copiar, qual nota:** com o foco no painel, Ctrl+Shift+C copia a nota aberta. Fora do painel, copia a última nota clicada no canvas ou, se não houver, a aberta. A cópia vai pela área de transferência do processo principal. Se a nota aberta tem edição não salva, copia o texto do editor.
35. **Trecho da busca em arquivos grandes:** o termo é procurado só nos primeiros 20 000 caracteres do corpo. Uma ocorrência mais funda ainda conta como resultado; o trecho mostra o começo da nota. Cada texto é normalizado (sem acento) uma vez por busca, não uma vez por termo.
36. **Desempenho medido** (3 000 notas pequenas e 200 de ~5 mil palavras; `src/main/perf.test.ts`):
    - abrir: ~0,6 s;
    - reler sem mudanças: ~0,27 s, sem ler nenhum .txt (antes eram ~0,4 s lendo tudo);
    - buscar: ~65 ms (antes 442 ms);
    - cada nota grande chega à janela como um resumo de ~0,5 KB, em vez de ~32 KB.

## Ajustes depois da Fase 6

37. **O título fica no metadado, nunca no conteúdo.**
    - O .txt guarda só o conteúdo. O título é editado num campo próprio no cabeçalho do painel, e numa nota nova o cursor começa nele.
    - O nome do arquivo segue o título (`<id>-<slug do título>.txt`). Renomear muda o metadado e o nome do arquivo, nunca o texto.
    - **Notas antigas** (metadado sem título): ao abrir a pasta, a primeira linha vira o título no metadado. **O .txt não é alterado:** a primeira linha continua no conteúdo até o usuário apagá-la.
    - **.txt criado por fora:** o título vem do nome do arquivo (`compras-do_mes.txt` vira "compras do mes").
    - A busca indexa título e conteúdo e reindexa quando só o título muda. A busca por significado usa título e conteúdo, e o cache é invalidado se o título mudar. A prévia e o trecho da busca vêm do começo do conteúdo.
38. **Copiar:** por padrão, só o conteúdo, sem título (o caso dos prompts). O menu de contexto tem "Copiar com título", que põe título + linha em branco + conteúdo.
39. **Editor com números de linha**, como no VS Code, com a linha atual destacada na margem.
40. **Sem destaque das ocorrências iguais à seleção.** O editor deixou de marcar automaticamente os outros trechos iguais ao selecionado; em textos repetitivos isso parecia uma seleção múltipla. Para achar ocorrências, use o Ctrl+F.

## Decisões da implementação da Fase 7

41. **Espaços:** cada nota e cada bloco têm `space` ('notes' | 'study'); metadado antigo sem o campo conta como Notas. Cada aba tem o seu canvas. As regras de não sobrepor, as categorias e os fios valem dentro de um espaço: não dá para pôr uma nota num bloco de outro espaço nem ligar notas de espaços diferentes. Mover uma nota de aba tira a categoria, remove os fios dela e a põe na coluna de entrada do outro espaço.
42. **Card = nota do espaço Estudos.** A frente é o título (metadado) e o verso é o conteúdo, mostrado no mesmo editor do painel em modo só leitura. O card é criado quando a nota entra em Estudos (`.noteplot/study/<id>.json`). Ao voltar para Notas, o card e o histórico ficam guardados; se a nota voltar para Estudos, continua de onde parou.
43. **FSRS** via ts-fsrs, com retenção desejada de 90% e **fuzz desligado**: o mesmo histórico dá exatamente o mesmo estado nas duas máquinas. **(Os passos curtos foram removidos; ver decisão 49.)**
44. **Histórico:** uma revisão por arquivo em `.noteplot/reviews/<noteId>/<id>.json` (data, nota de 1 a 4, duração, hash do conteúdo, id da instalação). O estado de cada card é recalculado reproduzindo o histórico em ordem, sem duplicatas. Desfazer (Ctrl+Z) apaga só a revisão feita nesta sessão, nesta máquina. O id da instalação fica na config local. O observador da pasta desce até as revisões, então a revisão feita na outra máquina aparece sozinha.
45. **Fila e dia de estudo:** o dia vira às 4h, no horário local. A ordem é: atrasados (os de menor chance estimada de lembrar primeiro), os de hoje e os novos (os mais antigos primeiro). Sem limite diário por padrão; limites opcionais descontam o que já foi feito no dia. Cards pausados saem da fila; cards adiados voltam no próximo dia de estudo; revisar um card adiado tira o adiamento.
46. **Ao abrir:** se há cards atrasados, o app abre na aba Estudos com o aviso ("Você ficou 15 dias sem revisar: 5 pendentes (3 atrasadas, 2 novas)"), sem começar a sessão sozinho. Sem atraso, abre em Notas, e a aba Estudos mostra o número de pendentes.
47. **Interface de estudo:**
    - O painel sobre o canvas de Estudos mostra atrasadas, de hoje e novas, um botão "Revisar agora (N)", a previsão dos próximos 7 dias e os dias seguidos.
    - Cada bloco de Estudos tem "Revisar", que revisa só aquele baralho.
    - A sessão tem: Espaço mostra a resposta, as teclas 1–4 respondem (cada botão mostra o próximo intervalo), Ctrl+Z desfaz, e há Adiar para amanhã, Pausar, Editar (abre o painel lateral ao lado) e Copiar. Avisa quando a nota mudou desde a última revisão.
    - O cartão mostra um selo: Nova, Para hoje, Atrasada · N d, Próxima · dd/mm, Pausada, Adiada, e "· mudou".
48. **Busca:** fica no espaço da aba aberta. `espaço:todos` busca nos dois, e `espaço:notas` / `espaço:estudos` escolhem um. Filtros `estado:` (novo, aprendendo, revisao, pausado, adiado) e `vence:` (hoje, atrasada, Nd).

**Testes com o tempo:** `NOTE_PLOT_CLOCK_OFFSET_DAYS` adianta o relógio do app. Os testes e2e reabrem o app "15 dias depois" para ver a fila acumulada.

**Tela de configurações:** "Configurar", no rodapé do painel de estudos, muda a retenção (70–99%), a hora de virada do dia e os limites opcionais de novos e de revisões por dia. Valores fora das regras desativam o "Salvar" e dizem por quê; o núcleo confere de novo. Só o que mudou é gravado em `.noteplot/settings/study.json`, e os selos dos cartões são recalculados na hora.

## Ajuste da revisão espaçada

49. **Intervalos em dias, nunca no mesmo dia.**

    **Antes:** com os passos padrão do FSRS, um card novo voltava em 1 min ("Errei") ou 10 min ("Bom"), e só depois ganhava 2 dias. Esquecer um card já aprendido o reagendava para 3 dias depois.

    **Por que mudar:**
    - Repetir no mesmo dia melhora o desempenho na hora, mas pouco a lembrança semanas depois. O efeito de espaçamento favorece intervalos maiores: meta-análise de Cepeda et al. (2006, _Psychological Bulletin_) e Kornell (2009, _Applied Cognitive Psychology_), que mostrou que espaçar rende mais que estudar tudo de uma vez.
    - O intervalo ideal cresce com o tempo que se quer lembrar, em torno de 10% a 20% desse prazo (Cepeda et al., 2008, _Psychological Science_). Para lembrar por meses, são dias e semanas, não minutos.
    - Revisar depois de dormir aproveita a consolidação da memória durante o sono (Diekelmann & Born, 2010, _Nature Reviews Neuroscience_). Por isso o mínimo é o dia seguinte.
    - O que mais pesa é o tamanho do intervalo, mais do que crescer aos poucos ou ficar constante (Karpicke & Bauernschmidt, 2011, _JEP: Learning, Memory, and Cognition_). O FSRS (Ye et al., 2022, KDD) já calcula esse tamanho a partir de um modelo da memória, então agenda desde a primeira resposta.

    **Agora** (`src/shared/FsrsScheduler.ts`):
    - **Sem passos de aprendizado nem de reaprendizado.** Primeira resposta: Errei 1 d, Difícil 2 d, Bom 3 d, Fácil 8 d.
    - **Esqueceu, volta amanhã.** "Errei" num card já aprendido marca a revisão para o dia seguinte. A estabilidade calculada pelo FSRS não muda; só a data é antecipada.
    - **Teto de 1 ano por intervalo.** As notas mudam com o tempo, e todo card volta pelo menos uma vez por ano.

    **Progressão** (respondendo sempre em dia):
    - Bom em toda revisão: 3 d, 14 d, 57 d, 196 d, depois 1 ano.
    - Fácil: 8 d, 66 d, depois 1 ano.
    - Esqueceu na 4ª revisão: 1 d, depois 5, 13 e 29 d.

    **Histórico existente:** como o estado é recalculado a partir do histórico, os cards antigos passam a seguir a regra nova automaticamente. As duas máquinas precisam rodar a mesma versão do app para concordar.

## Excluir notas e categorias

50. **Excluir vai para a lixeira da pasta, com "Desfazer".** Segue o princípio de nunca apagar dados por engano.
    - **Nota:** botão direito → "Excluir nota", ou a lixeira no cabeçalho do painel. O .txt (com o nome original), o metadado e os fios dela vão para `.noteplot/trash/<id>/`, e só então os originais são removidos. Se a nota estava aberta com edição pendente, ela é salva antes, para a lixeira guardar a versão mais recente. Com um conflito sem resolver, a exclusão não acontece.
    - **Categoria:** a lixeira no cabeçalho do bloco remove só o bloco. As notas dele **ficam** no mesmo lugar, sem categoria.
    - **Desfazer:** o aviso mostra "Desfazer" por 7 s. Restaurar uma nota devolve arquivo, conteúdo, posição e os fios cujas outras pontas ainda existem. Se o nome do arquivo foi ocupado nesse meio-tempo, ela volta como `…-restaurada.txt`, e nada é sobrescrito: o disco é conferido, não só a memória do app. Restaurar uma categoria devolve o bloco e põe de volta nele as notas que continuam sem categoria. As que foram para outro bloco nesse meio-tempo ficam onde estão.
    - **Depois do aviso:** menu da pasta → "Lixeira da pasta…" lista o que foi excluído (do mais recente para o mais antigo, com o tipo, a aba e a data) e restaura qualquer item, mesmo dias depois e com o app reaberto. Também dá para recuperar à mão, abrindo `.noteplot/trash/`. Entradas quebradas são ignoradas na lista, nunca apagadas.
    - **Esvaziar:** só pela tela da lixeira, com confirmação ("Apagar de vez"). A lixeira nunca é esvaziada automaticamente.
    - **Estudos:** o histórico de revisões de uma nota excluída fica guardado. Se ela for restaurada, continua de onde parou.

## Atualização automática (Windows e Linux)

51. **O app se atualiza sozinho no instalador NSIS (Windows) e no AppImage (Linux)** (`electron-updater`, atrás da interface `Updater`). Passo a passo de publicação em [RELEASE.md](RELEASE.md).
    - **Onde ficam as versões:** releases de `rayterion/note-plot`, o mesmo repositório público do código. O app lê sem token. Até a 0.9.0 eram dois repositórios (código privado, instaladores em `note-plot-releases`); as versões antigas chegam ao novo pelo redirecionamento do GitHub.
    - **Quando publica:** só com uma tag de versão (`npm version patch` + `git push --follow-tags`). O CI cria a release como rascunho, gera o NSIS num runner Windows e o AppImage e o `.deb` num runner Ubuntu (em paralelo, enviando para o mesmo rascunho) e só publica quando os dois terminam. Usa o token automático do Actions. Push comum só roda os testes.
    - **Quando procura:** 10 s depois de abrir e a cada 6 h. Baixa sozinho; na barra do topo, "Reiniciar e atualizar" instala na hora (salvando a nota aberta antes). Sem clique, instala ao fechar o app. Falhas viram o aviso "Falha ao atualizar" e nunca travam nem derrubam o app.
    - **Onde roda:** no app instalado pelo NSIS e no AppImage, reconhecido pela variável `APPIMAGE`. O `.deb` não se atualiza sozinho (instalar pacote pede senha de administrador), então nem procura e não mostra aviso; atualiza-se baixando o `.deb` novo. Em dev e no macOS fica desligada. `NOTE_PLOT_UPDATES=off` desliga também no app instalado; `NOTE_PLOT_UPDATE_URL` aponta para um servidor de teste, mas só fora do app instalado.
    - **AppImage:** o arquivo é trocado na mesma pasta. Com a versão no nome (o padrão), o novo ganha o nome da versão nova; sem versão no nome, é substituído no mesmo nome.
    - **Por que electron-updater:** o `update-electron-app` (update.electronjs.org) só funciona com Squirrel.Windows, não com o instalador NSIS.

52. **Destaque por data.** O metadado ganha `highlightDate` (`AAAA-MM-DD`), opcional. A nota está em destaque quando a data é hoje ou já passou.
    - **Dia sem hora nem fuso:** o mesmo em todas as máquinas que abrem a pasta. Vale o calendário local, e não a virada do dia de estudo: destaque não é revisão.
    - **Dispensar tira a data do metadado.** Não há estado "dispensado": sem data, o campo nem aparece no arquivo. O "Desfazer" do aviso devolve a data.
    - **Antes do dia, a nota fica normal;** a data aparece só no menu e no painel. Definir uma data passada destaca na hora.
    - **"Dispensar todas" vale só para a aba aberta,** como "Organizar tudo": as notas da outra aba podem nem ter sido vistas. A aba com notas em destaque ganha um ponto âmbar.
    - **Data ilegível conta como sem data.** Rejeitar o metadado por causa dela faria o .txt virar órfão, e a nota perderia lugar e categorias.
    - **Não conta como edição:** `updatedAt` não muda, como a cor e o ícone.
    - **O dia vem do processo principal.** A janela o consulta ao abrir a pasta, a cada minuto e ao receber o foco, para o destaque aparecer na virada do dia com o app aberto.

53. **Modo IA por arquivos.** O protocolo vive em `src/core/aiBridge.ts` e o texto do prompt em `src/core/aiGuide.ts`, que é a mesma base do `.noteplot/ai/README.md`.
    - **Só arquivos.** A IA só precisa ler e gravar: nada de porta local nem de servidor MCP para configurar, então funciona com qualquer assistente com acesso à pasta. Há ferramentas sem "apagar" (o conector de arquivos do Claude Desktop, por exemplo), por isso `commands.json` é sobrescrito e `begin` e `end` são comandos, não arquivos criados e removidos.
    - **Comandos, e não metadados à mão.** A IA não grava em `.noteplot/notes/`: uma ordem errada (`.txt` antes do metadado) viraria nota órfã duplicada, e ela erraria ULID, `categoryIds` e sobreposição. Os comandos usam os mesmos métodos da janela, então valem lixeira, validação, vagas livres e cards de estudo. A única exceção é editar o texto de uma nota no próprio `.txt`, que é barato em notas grandes e já era coberto pela regra de mudança externa (decisão 33).
    - **Um lote por vez.** A IA escreve um lote com `id` novo e espera `result.json` trazer esse `id`. O lote para na primeira falha; `ref` dá um apelido ao que acabou de ser criado.
    - **Comandos só depois do `begin`.** É isso que garante o aviso na tela: sem modo IA, nada roda. Quem edita um `.txt` por fora sem passar pelo `begin` não dá para detectar; isso fica como regra no prompt.
    - **Nada fica preso.** O estado do modo IA fica só na memória: reabrir o app volta ao normal. Sem atividade por 5 min, ele desliga e avisa ("parou de responder"); uma IA atrasada recebe a recusa e pode mandar `begin` de novo. O botão "Encerrar" desliga na hora, e aí a IA é orientada a parar e não voltar sozinha.
    - **Comandos antigos não rodam.** Um `commands.json` com mais de 2 min ao abrir a pasta foi deixado com o app fechado: recebe uma recusa pedindo para reenviar. O `id` de `result.json` impede repetir um lote depois de reabrir o app.
    - **Sem laço e sem sync à toa.** O vigia só avisa de `commands.json`, nunca dos arquivos que o próprio app grava. Fora de uma sessão, o app só grava o manual, e só se ele mudou. Em pasta somente leitura, o manual falha em silêncio e o resto do app segue normal.
    - **Fora do alcance da IA, de propósito:** esvaziar a lixeira e responder revisões. A primeira é irreversível, e a segunda é o registro do que o usuário lembra.
    - **Visual:** brilho nos cantos, linha que corre pela borda e aviso de vidro escuro abaixo da barra do topo. Só `transform` e `opacity` são animados, e `prefers-reduced-motion` desliga o movimento. As cores vêm do nome que a IA informa (`aiTheme.ts`); uma IA desconhecida fica com o tema padrão. A camada não recebe cliques: o app segue usável, e o que o usuário editar ao mesmo tempo cai na barra de conflito de sempre.
    - **A câmera segue a IA.** A cada operação, a janela recebe o board e depois o evento `aiFocus` (nota, bloco ou aba inteira), e o canvas desliza até lá em 600 ms, sem mudar o zoom à toa (mínimo de 60%, para os cartões continuarem legíveis). Se o alvo está na outra aba, ela muda junto. Edições diretas no `.txt` também são seguidas.
    - **O lote roda no ritmo da câmera.** Sem isso, ele acabaria em milissegundos e só daria para ver o resultado. Cada operação espera 650 ms, com um teto de 6 s por lote, porque a IA está esperando a resposta. Em lotes enormes, a pausa encolhe, e a janela recebe o board no máximo a cada 250 ms, porque cada aviso leva o board inteiro; a última operação sempre aparece.
    - **Excluir mostra antes.** Depois de excluir não sobra o que mostrar: a câmera vai até o item primeiro e fica 1,5 passo, para dar tempo de chegar e de ver.
    - **O usuário vem primeiro.** Enquanto ele arrasta o canvas ou uma nota, a câmera não se mexe, e espera mais 4 s depois de ele soltar. Revisão em andamento e caixas abertas nunca são tiradas da frente. O botão de mira no aviso liga e desliga o acompanhamento; desligado, as notas continuam acendendo.

## Tinta da memória

54. **O cartão da aba Estudos desbota com a memória.** Plano, medições e testes em [PLANO-TINTA.md](PLANO-TINTA.md).
    - **Só exibição, nada em disco.** O nível é calculado do histórico a cada pedido (`src/core/ink.ts`), então o mesmo histórico dá a mesma tinta nas duas máquinas. Não muda o agendamento nem a fila geral.
    - **Cinco níveis, relativos à retenção ρ:** firme (r ≥ (1 + ρ)/2), boa (≥ ρ), desbotando (≥ ρ − 0,05), fraca (≥ ρ − 0,15) e apagada. As faixas são estreitas porque a curva do FSRS tem cauda longa: com faixas largas, um card "Bom ×3" levaria anos para chegar ao fim.
    - **Errar não parece recente.** Logo depois de qualquer revisão, r volta a 1. Por isso, depois de "Errei", o card fica em no máximo "fraca" até a próxima resposta que não seja Errei. A regra olha a nota da revisão, e não a fase: sem passos de aprendizado (decisão 49), errar não muda a fase.
    - **Sem tinta:** cards novos (ainda sem memória) e pausados. Card adiado segue a curva normal.
    - **Canal próprio.** A tinta muda com o tempo sem nada mudar na pasta. Por isso não vai no board: a janela pede `getMemoryMap()`, um mapa esparso só com os níveis abaixo de "firme". Ela pede ao entrar na aba Estudos, depois de cada resposta, quando a pasta muda por fora, ao mudar as configurações, a cada 60 s e no foco. Falha não vira aviso, porque o relógio a repetiria. Medido com 3 000 cards: ~60 ms no primeiro cálculo e ~7 ms depois.
    - **Como aparece:** `data-ink` no nó, com um store por id como o realce da busca, para não re-renderizar o canvas. Texto, ícone, faixa de cor e sombra desbotam com `color-mix` em `--fade` (título) e `--fade-soft` (texto secundário). Não há `opacity` nem `filter`: o papel continua opaco e os fios não aparecem através dele. O piso é 3:1 sobre o papel, conferido por teste que lê o CSS. Passar o mouse, abrir, selecionar ou casar com a busca devolve a tinta inteira. O selo não desbota. A dica diz o nível em palavras.
    - **Liga e desliga** no painel de estudos, por máquina (`localStorage`). Vem ligada.
    - **Busca:** `memoria:apagada|fraca|desbotando|boa|firme`, com ou sem acento. Vários valores valem qualquer um deles. "N apagando" preenche `memoria:apagada memoria:fraca`.
    - **Revisar a seleção.** Shift+arrastar já selecionava (padrão do React Flow). Na aba Estudos, com 2 ou mais cards selecionados, a barra oferece "Revisar seleção (N de M)". Entram só os vencidos (atrasados e de hoje), na ordem da fila e com os limites diários. Novos e agendados ficam de fora: não houve revisão adiantada. Como só entram vencidos, responder tira o card da fila, igual às outras sessões. Delete continua sem apagar notas.

55. **O selo diz quando é a próxima revisão.** O `StudyBadge` ganhou `nextIn`.
    - **Card novo:** "Nova · revisar hoje", porque ele já está na fila. Com limite diário de novos, o dia não é garantido, então o selo fica só "Nova".
    - **Card agendado:** o tempo até vencer, no formato dos botões da revisão ("Próxima · em 4 d", "em 2,1 m"). A data exata fica na dica.
    - **Vencidos, atrasados, pausados e adiados** continuam como antes.

56. **Selos que acompanham o tempo e estado:aprendendo que funciona.**
    - **Selos com o app aberto.** Antes, o selo só era recalculado quando o board chegava à janela, ou seja, quando a pasta mudava. Com o app aberto, "Para hoje" não virava "Atrasada" e "em 3 d" não diminuía. Agora a janela pede `getStudyBadges()` junto da tinta: no relógio de 60 s, no foco e ao entrar na aba Estudos. Só as notas cujo selo mudou são trocadas no estado, então os outros cartões não são redesenhados. Fora da aba Estudos não pede nada, e falha não vira aviso.
    - **estado:aprendendo.** Sem passos de aprendizado (decisão 49), o FSRS põe todo card em `review` desde a primeira resposta, até depois de "Errei", então o filtro nunca casava. A fase do selo agora olha a nota da última revisão: depois de "Errei", o card fica aprendendo (ou reaprendendo, se já tinha sido aprendido) até a próxima resposta que não seja Errei. É a mesma regra do teto da tinta (decisão 54). O agendamento não muda.

57. **"Para hoje" é a fila de hoje.** O selo do card novo diz "Nova · revisar hoje" (decisão 55), mas o painel mostrava "0 para hoje" e a barra de hoje vazia, porque só contavam revisões vencidas.
    - **Total de hoje:** `StudyStats.today` é o tamanho da fila de hoje, com atrasadas, as que vencem hoje e as novas, já com os limites diários.
    - **Quem usa:** o número "para hoje" do painel, a barra "hoje" da previsão, o botão "Revisar agora (N)" e a contagem na aba Estudos. "Atrasadas" e "novas" continuam mostrando quantas dessas há.
    - **Limites diários:** antes, o botão somava tudo e ignorava os limites. Com limite de novas, ele prometia mais cards do que a sessão mostrava. Agora mostra só o que a sessão vai trazer.
    - **O aviso de atraso ao abrir** (decisão 46) continua contando tudo o que acumulou: o objetivo dele é não esconder nada.

## Tags, duplicar, tarefas, histórico, seleção, card com pergunta e Organizar

58. **Tags com tela.** O campo `tags` do metadado já existia e a busca já o lia; faltava onde editar.
    - **Onde:** linha de tags no painel (botão de etiqueta no cabeçalho; aparece sozinha se a nota tem tags) e seção "Tags" no menu da nota. Enter, vírgula, ponto e vírgula ou espaço fecham a tag; Backspace no campo vazio tira a última.
    - **Regras** (`src/core/tags.ts`): sem `#`, sem espaços (viram hífen), até 40 caracteres e 30 tags por nota. Duas tags que só diferem por acento ou caixa são a mesma, e fica a primeira como foi escrita. É a mesma comparação que a busca faz.
    - **Sugestões:** as tags em uso na pasta (das duas abas), da mais usada para a menos usada, filtradas pelo que foi digitado.
    - **No cartão:** até 3 tags e "+N", antes do texto (uma prévia comprida não as empurra para fora). Clicar numa tag preenche a busca com `tag:nome`.
    - **Não conta como edição:** `updatedAt` não muda, como a cor e o destaque. As `#hashtags` no texto continuam valendo para a busca.
    - **IA:** operação `setTags` e campo `tags` no `createNote`.

59. **Duplicar nota.** Menu da nota, botão no painel e Ctrl+D (fora do texto, na nota selecionada ou aberta; dentro do editor o atalho é do CodeMirror).
    - **O que copia:** texto, blocos que ainda existem, cor, ícone, tags e aba. **Não copia:** fios, data de destaque, histórico de revisões e de versões.
    - **Onde nasce:** ao lado da original, na vaga livre mais próxima. O título ganha " (cópia)" e a cópia abre no painel com o cursor no título.
    - **Com edição pendente,** a nota é salva antes: a cópia tem o que está no editor. Com um conflito sem resolver, não duplica.
    - **Na aba Estudos,** a cópia é um card novo, sem revisões.

60. **Histórico de versões.** Segue o princípio de nunca perder dados: uma edição ruim (do usuário, de uma IA, de um "manter a minha" num conflito) tem volta.
    - **Onde fica:** `.noteplot/history/<noteId>/<data UTC>_<hash do texto>.txt`, em texto puro, legível fora do app. O nome não tem `:` (vale no Windows), ordena por data e é o mesmo nas duas máquinas para o mesmo texto no mesmo instante.
    - **Quando guarda:** ao gravar um texto diferente, o texto que estava no disco vira versão se a última versão guardada tem 5 minutos ou mais (ou não existe). O painel grava a cada segundo; sem esse intervalo, cada tecla viraria um arquivo. Na prática, fica o texto de antes de cada sessão de edição.
    - **Nunca guarda:** texto vazio, texto igual ao novo, nem o mesmo texto da última versão.
    - **Limite:** 30 versões por nota; as mais antigas saem.
    - **Restaurar** grava o texto antigo e, antes, guarda o atual (aqui o intervalo de 5 minutos não vale). O aviso oferece "Desfazer", que traz o texto de antes de volta.
    - **O que entra:** salvar pelo painel, "manter a minha", marcar uma tarefa no cartão e o `setText` da IA. **O que não entra:** edição feita direto no .txt por fora (o app só vê o resultado) e mudanças de metadado.
    - **Lixeira:** o histórico acompanha a nota excluída e volta com ela. "Apagar de vez" apaga também o histórico dessas notas.
    - **Vigia da pasta:** os arquivos do histórico não geram releitura (só `.json` de `.noteplot` avisam).

61. **Listas de tarefas no cartão.** O .txt continua texto puro; o cartão só desenha.
    - **O que é tarefa** (`src/core/checklist.ts`): linha que começa com `[ ]` ou `[x]`, com ou sem `- `, `* ` ou `+ ` antes, seguida de espaço ou fim da linha. Colchetes no meio da linha, `[]` e `[link]` não contam.
    - **Clicar na caixinha** troca só aquele caractere no arquivo. O pedido leva o hash que o cartão mostrava: se o arquivo mudou por fora nesse meio-tempo, nada é gravado e o app avisa. Com a nota aberta e texto ainda não salvo, o app salva antes e marca por cima.
    - **Só a caixinha é botão.** O texto da tarefa continua parte do cartão: dá para arrastar e o duplo clique abre a nota.
    - **Nota longa** (sem prévia) mostra o progresso no rodapé: "900 palavras · 2/7 tarefas".
    - **Busca:** `tarefas:abertas` (ao menos uma por fazer), `tarefas:feitas` (todas feitas), `tarefas:sim` e `tarefas:não`.
    - **O progresso não é gravado:** é calculado do texto a cada leitura.

62. **Ações em lote na seleção.** Shift+arrastar e Ctrl+clique já selecionavam; a seleção só servia para "Revisar seleção".
    - **A barra** aparece com 2 ou mais notas selecionadas, nas duas abas: Cor, Categoria (põe todas num bloco), Tag (acrescenta, sem tirar as que a nota tinha), Mover para a outra aba e Excluir. Na aba Estudos, o "Revisar seleção" fica na mesma barra.
    - **Excluir** manda todas para a lixeira com um aviso só, e o "Desfazer" traz todas de volta. Se a nota aberta está na seleção, ela é salva e o painel fecha antes; com conflito sem resolver, nada é excluído.
    - **Falha no meio:** o que já foi feito fica (e dá para desfazer), o resto não é tocado e o erro aparece.
    - **Delete continua sem apagar notas** (decisão 8).

63. **Card com pergunta e lacunas** (fecha a ideia futura da decisão 24). Regras em `src/core/card.ts`; o arquivo não muda.
    - **`---`:** a primeira linha só com três ou mais hifens separa a pergunta (antes) da resposta (depois). Um `---` sem nada antes é enfeite, não separador.
    - **Lacunas:** `{{c1::resposta}}` vira `[...]` na frente, e `{{c1::resposta::dica}}` vira `[dica]`. Não se confundem com as variáveis de template (`{{nome}}`), que não aceitam `::`.
    - **Na revisão:** o título continua no alto. Com pergunta, ela aparece abaixo dele, e ao revelar o leitor mostra só a resposta. Card só de lacunas não tem verso: ao revelar, a própria pergunta aparece preenchida.
    - **Nota sem `---` nem lacunas** segue como antes: título na frente, conteúdo inteiro atrás.
    - O visual de card e as fórmulas ficam para "Cards bonitos e com fórmulas" ([PLANO.md](PLANO.md)).

64. **"Organizar" em vários jeitos.** Antes, o botão só fazia a grade de 3 colunas.
    - **Jeitos** (`src/core/arrange.ts`), nesta ordem: em grade, em coluna, em duas colunas, por título (A–Z) e pelas mais recentes (data de edição). Os três primeiros mantêm a ordem de leitura que as notas tinham.
    - **Cada clique no mesmo botão** usa o jeito seguinte e o aviso diz qual ("5 notas organizadas em coluna"). Outro bloco, ou o "Organizar tudo", começa de novo pela grade.
    - **Jeito que não mexeria em nada é pulado:** se as notas já estão em grade, o primeiro clique já organiza em coluna. Se nenhum jeito muda nada (uma nota só), o aviso diz que já estão organizadas.
    - **Nenhum jeito é mais largo que a grade,** para as notas de um bloco não invadirem o bloco vizinho no "Organizar tudo".
    - **"Desfazer"** devolve as posições de antes daquele clique.
    - **IA:** `arrangeBlock` e `arrangeAll` aceitam `mode` (`grid`, `column`, `pairs`, `title`, `recent`).

## Visão formatada e fórmulas

65. **Notas e cards formatados, com fórmulas LaTeX, e o texto cru a um clique.**
    - **Só exibição.** O .txt continua texto puro e é a fonte da verdade. Busca, cópia, histórico e sync não mudam.
    - **O que é desenhado** (`src/core/rich.ts`): títulos `#` a `######`, **negrito**, _itálico_, ~~riscado~~, `==marca-texto==`, código, listas (com níveis), tarefas, citações, quadros (`> [!NOTE]`, `TIP`, `IMPORTANT`, `WARNING`, `CAUTION`, `EXAMPLE`, também em português), blocos de código, tabelas, linha horizontal, links e fórmulas (`$…$`, `$$…$$`, `\(…\)`, `\[…\]`).
    - **Texto puro continua igual.** As quebras de linha valem como estão. `#tag` não é título (título pede espaço depois do `#`), `snake_case` não vira itálico, e `R$ 50`, `US$5` e `$5 e $10` não abrem fórmula: o `$` que abre não vem colado em letra ou número, e o que fecha não é seguido de dígito.
    - **Por que um interpretador próprio, e não uma biblioteca de Markdown:** o app já tem sintaxe própria que precisa conviver com a formatação (o `---` do card, as lacunas, as tarefas numeradas pelo arquivo, `#tag`, `R$`). O que sai é uma árvore de dados, sem DOM, conferida por testes.
    - **Fórmulas:** KaTeX, com mhchem (`\ce{H2O}`), atrás da interface `MathRenderer` (`src/shared/math.ts`). Fontes e CSS vão dentro do app: funciona sem rede. `trust` desligado, tamanho e expansão de macros limitados. Fórmula inválida aparece como o próprio código, marcado, com o motivo na dica; o resto da nota aparece normal.
    - **Nunca HTML da nota.** O texto vira elementos pela árvore; uma tag escrita na nota aparece como texto. O único HTML inserido é o que o KaTeX gera.
    - **Painel: Visual | Texto** (Ctrl+E). A visão é escolhida uma vez, quando o texto chega: nota com formatação abre em Visual; nota em texto puro e nota nova abrem em Texto, como sempre. Depois só o usuário troca: digitar um `#` no editor não vira a tela. Visual é só leitura, mas as caixinhas de tarefa funcionam.
    - **Revisão:** pergunta e resposta aparecem como card, sem números de linha. O botão "Texto" mostra o arquivo cru (com as lacunas ainda escondidas antes de revelar) e "Visual" volta.
    - **Cartão do canvas:** o corpo da nota curta aparece formatado. Na aba Estudos, um card com pergunta mostra só a frente, com as lacunas escondidas: o canvas não entrega a resposta. De longe, o cartão continua só com o título.
    - **Lacunas com fórmula:** `{{c1::$\frac{a}{b}$}}` funciona. O fim da lacuna é achado contando chaves, e a fórmula escondida nem chega à página.
    - **Links** abrem no navegador do sistema, pelo canal `openExternal`, que só aceita `http`, `https` e `mailto`. A janela do app nunca navega (`will-navigate` e `window.open` bloqueados).
    - **IA:** o prompt ganhou a seção "Formatting", com a tabela do que é desenhado, o aviso das barras no JSON e um card de exemplo. As respostas de `createNote`, `setText` e `setTitle` trazem `warnings` quando uma fórmula não renderiza ou quando o texto tem um caractere de controle no lugar de um comando (`"\theta"` no JSON vira TAB + `heta`). A nota é gravada mesmo assim, e a IA corrige em seguida.
    - **Fica para depois:** modo escuro, tamanho de fonte da visão formatada, virada do card e medição de desempenho com milhares de fórmulas ([PLANO.md](PLANO.md)).

## Escolher as seções da revisão

66. **A revisão é das seções (blocos) que você escolher, e a escolha muda a qualquer momento.**
    - **Onde:** chips com o nome e a contagem de cada bloco de Estudos, no painel de estudos (acima de "Revisar agora") e numa faixa logo abaixo do cabeçalho da sessão. "Todas" é o padrão. A partir de "Todas", um clique escolhe só aquele bloco; os seguintes somam ou tiram. Tirar o último volta a "Todas", então nunca fica uma escolha vazia.
    - **Várias seções numa fila só,** na ordem de sempre (atrasadas, de hoje, novas). Um card em dois blocos escolhidos aparece uma vez. Os limites diários valem para a fila misturada.
    - **"Sem bloco"** é uma seção também (id `NO_BLOCK` = `-`, que nunca colide com um ULID). Só aparece se há cards soltos ou se já estava escolhida.
    - **Contagem:** cada chip mostra o que aquela seção revisaria agora, com os limites diários. Um card em dois blocos conta nos dois, então a soma pode passar do total. O botão "Revisar agora (N)" pede a fila das escolhidas, não a soma dos chips. Seção sem nada fica clicável, só mais apagada.
    - **No meio da sessão:** a fila muda na hora. O card da tela fica, até revelado, se ainda estiver no recorte; senão vem o primeiro da nova fila. As respostas já dadas continuam contando. Na tela de fim, escolher outra seção continua a revisão. Uma resposta atrasada do processo principal não passa por cima de uma escolha mais nova.
    - **Uma escolha só:** o painel e a sessão mostram a mesma. O "Revisar" do bloco é um atalho que escolhe só aquele bloco, e isso aparece nos chips. A revisão da seleção do canvas ignora as seções e não mostra os chips.
    - **Guardada nesta máquina, por pasta** (localStorage, como a tinta). Ao reabrir, blocos apagados saem da escolha; se não sobra nenhum, volta a "Todas".
    - **Teclado:** o chip solta o foco depois do clique, para Espaço e 1–4 continuarem valendo na sessão.
    - **IPC:** `getStudyQueue(blockIds?)` recebe uma lista (conferida no processo principal) e `getStudySections()` devolve a contagem por seção.

## Prompt de flashcards da aba Estudos

67. **Na aba Estudos, o botão do topo copia um prompt para a IA montar e revisar baralhos.**
    - **Montagem:** cabeçalho (variante Notas ou Estudos) + o protocolo de `aiGuide()` + o guia de flashcards (`src/core/aiStudyGuide.ts`), só no de estudos. O protocolo existe num lugar só; os dois cabeçalhos compartilham as linhas dos caminhos e o parágrafo da checagem de acesso. O prompt de Notas saiu idêntico, byte a byte, e um snapshot (`src/core/__snapshots__/aiPrompt.notes.txt`) guarda isso.
    - **O guia fica só no prompt, sem `STUDY.md`.** O README.md da pasta continua sendo só o protocolo. Assim a regra 4 não muda: a IA não escreve em `.noteplot` fora do `commands.json`, e o app não ganha mais um arquivo para manter em pastas sincronizadas.
    - **Padrão dos cards:** cerca de 6 por capítulo, em quatro tipos com ícone, cor e tag fixos: mapa (`mapa`, `azul`, `#mapa`), diagnóstico (`pergunta`, `laranja`, `#diagnostico`), por quê (`ideia`, `roxo`, `#porque`) e gerativo (`raio`, `verde`, `#gerativo`). As tags ficam na última linha do verso, como hashtags, e não mudam com o idioma.
    - **Fórmulas em LaTeX (`$...$`), nunca Unicode:** cards renderizam KaTeX, no título (só fórmula na linha) e no verso.
    - **Título = frente, numa linha:** sem limite rígido no app, mas o campo de título é de uma linha; o guia pede até ~120 caracteres e manda o resto da frente para antes de um `---` no texto.
    - **Rubrica do mapa com os botões de verdade** (Errei / Difícil / Bom / Fácil). Os nomes passaram a viver em `RATING_LABELS` (`src/core/model.ts`), usados pela tela de revisão e pelo guia.
    - **A IA propõe antes de criar** e espera o usuário cortar ou editar a lista. No modo auditoria, propõe reescritas (`setText` com `baseHash`), fusões e pausas; nunca apaga sem aprovação e nunca responde cards.
    - **Fica para depois:** o card gerativo de verdade (a IA do app escrevendo um enunciado novo na revisão). Hoje é um card comum; a tag `#gerativo` é o que a função futura vai procurar.
    - **IPC:** `copyAiPrompt(space?)`; só `'study'` troca o prompt, qualquer outro valor copia o de Notas.

## Cronômetro da revisão

68. **Cada frente tem um cronômetro configurável; no fim, o app sugere ver a resposta, sem revelar sozinho.**
    - **Configuração no painel de Estudos**, ao lado da Tinta da memória: "Cronômetro por card" (liga/desliga) e os segundos (inteiro, de 1 a 3600). Vem ligado com 30 s. Campo inválido fica marcado e não é salvo; ao sair dele, volta o último valor bom.
    - **Preferência desta máquina** (`localStorage`, `note-plot:review-timer`, `src/renderer/src/study/timerPrefs.ts`), como a tinta: é ritmo pessoal, não regra da pasta, então não vai para `.noteplot/settings/study.json`.
    - **Conta a partir de `shownAt`**, o mesmo instante que mede a duração da resposta: card novo, contagem nova, sem estado extra. A lógica é pura (`src/renderer/src/study/timer.ts`): segundos arredondados para cima, vermelho com 10 s ou menos, "esgotado" em 0.
    - **No zero:** aviso (`role="alert"`) "Tempo esgotado! Recomendamos ver a resposta…", com um botão "Ver a resposta", e o "Mostrar resposta" ganha destaque. Não revela nem responde sozinho: a decisão continua do usuário, e o tempo não entra na nota do FSRS.
    - **Some ao revelar** a resposta e quando não há card.

## Áreas e legibilidade de longe

69. **Áreas: regiões coloridas do canvas que agrupam notas e blocos.**
    - **Quem está dentro é decidido pela posição, nunca gravado.** Um cartão (nota, bloco ou área menor) pertence à área que contém o centro dele (`src/core/areas.ts`). Nada fica dessincronizado se a pasta mudar por fora, e as notas e blocos não ganharam campo novo: versões antigas do app ignoram `.noteplot/areas/` e continuam funcionando. Uma área só entra em outra maior que ela, então duas nunca se contêm.
    - **Mover leva tudo junto**, descendo pelas áreas de dentro (inclusive a parte delas que passa da borda). As posições continuam absolutas no disco: não usamos o `parentId` do React Flow, que tornaria as posições relativas e mudaria o significado de todo `position` gravado. Na tela, o que está dentro acompanha o arrasto; ao soltar, a pasta faz o mesmo, e se recusar tudo volta.
    - **A área cresce para caber**: ao soltar ou criar um cartão com o centro dentro dela, ao organizá-la, e quando ela é movida para cima de cartões (que passam a ser dela). Nunca encolhe sozinha; redimensionar pelas alças para no último cartão de dentro (a mesma regra na tela e na pasta). Área dentro de área que cresce faz a de fora crescer também.
    - **Interação:** o corpo colorido fica sob tudo (fios e blocos), e o miolo deixa o mouse passar: arrastar o fundo mexe o canvas, Shift+arrastar seleciona e duplo clique cria nota ali dentro. A aba (nome, quantas notas, cor, Organizar, Recolher/Expandir, Revisar só em Estudos, Excluir) fica numa camada por cima das notas e dos fios, sob a barra e os controles, sempre do mesmo tamanho na tela. Dentro do nó da área ela ficaria embaixo: fios e notas pegavam o clique antes, e arrastar a área era difícil. Arrastar a aba move a área (o arrasto é feito pelo canvas, não pelo React Flow). No zoom de mapa a aba some e o nome grande vira a alça: arrastar move, um toque enquadra a área. Duplo clique no nome renomeia; uma área nova já abre o nome para digitar.
    - **Criar sem colar nada:** "Nova área" vai para a vaga vazia mais perto do centro da tela, onde não cobre nenhuma nota, bloco ou outra área, e nasce vazia. "Agrupar em área" (barra da seleção ou Ctrl+G) envolve as notas e blocos selecionados, e só eles: o que mais cairia dentro do retângulo é levado para a vaga livre mais perto, fora dela, e o aviso diz quantos foram afastados. Nos dois casos a câmera vai até a área nova (que pode ter nascido longe do centro). Para aninhar, arraste uma área para dentro de outra.
    - **Cor:** dez tons suaves e qualquer outra pelo seletor do sistema. Só `#rrggbb` é aceito (a cor vai para uma variável CSS). O fundo é uma mistura fraca da cor; a aba e o nome grande passam no contraste (texto 4,5:1, nome grande 3:1) com todos os tons, conferido por teste que lê o CSS.
    - **De longe:** no zoom de mapa o nome aparece grande no meio, numa camada por cima das notas (dentro do nó ele ficaria embaixo delas), em tamanho fixo na tela; clicar enquadra a área. "Ir para área" no menu Visão faz o mesmo.
    - **Recolher** esconde as notas e blocos de dentro (ficam no lugar) e mostra o nome grande com a contagem. Duplo clique expande. Fica gravado na área.
    - **Organizar** põe em grade, dentro da área, as notas que são dela (as de uma área menor ficam para essa), sem cobrir blocos; cada clique passa para o jeito seguinte, como o do bloco, com desfazer.
    - **Busca:** `área:nome` acha as notas dentro da área (e das áreas dentro dela), por parte do nome, sem acento; `área:nenhuma` acha as que estão fora de todas.
    - **Estudos:** "Revisar" na área revisa os cards vencidos de dentro, como a revisão da seleção (decisão 54), e a aba mostra quantos são.
    - **Excluir** manda a área para a lixeira (as notas ficam onde estão), com desfazer; a lixeira mostra "Área · Notas/Estudos".
    - **Fora por enquanto:** o modo IA não cria nem move áreas (o mapa que a IA lê ainda não as inclui); a IA pode usar `área:` na busca.

70. **Notas distinguíveis de longe: três níveis de zoom e rótulos de tamanho fixo.**
    - **Por quê:** abaixo de zoom 0,4 todo cartão era a mesma caixa de 200×160, e o título para de crescer em 40 px no canvas: abaixo de ~0,22 ele fica com menos de 9 px na tela. Notas sem cor ficavam iguais, e o nome dos blocos sumia junto.
    - **Níveis:** de perto (≥ 0,4), de longe (0,2–0,4, como antes) e mapa (< 0,2). O canvas põe só `data-tier`, `--np-label` e `--np-scale` no elemento de fora (`src/renderer/src/canvas/farScale.ts`); o CSS decide o que cada nível mostra, e milhares de cartões não re-renderizam.
    - **Mapa: só o principal.** As notas que estão num bloco ou dentro de uma área somem, com os fios até elas: ficam os nomes dos blocos e das áreas e as notas soltas, sem nada cobrindo os títulos. A nota aberta, as achadas na busca e as em destaque continuam à vista. Ao aproximar um pouco (zoom de longe), todas voltam. A nota solta vira cor com um sinal grande, o ícone ou a inicial do título; a cor escolhida fica mais forte. Fios entre notas somem (o selecionado fica). Escondidas com `visibility` (o nó mantém o tamanho medido e não pega o mouse), com `!important` para vencer o `visibility: visible` que o React Flow põe inline.
    - **Nomes dos blocos** flutuam acima deles em tamanho fixo na tela, de longe e no mapa. Quando se cobririam, sobem em degraus e ficam empilhados acima do bloco, todos à vista: fica no lugar o do bloco com mais notas, e os nomes das áreas nunca saem do lugar (`labels.ts`, desempate pelo id). A largura vem do texto medido de verdade (canvas 2D, na fonte em negrito do rótulo); uma estimativa curta deixava rótulos vizinhos se cobrindo. Depois de 8 degraus, o rótulo some até aproximar.
    - **Marcos:** no mapa, a nota aberta, as achadas na busca e as em destaque ganham o título num rótulo.
    - **Espiada:** de longe, passar o mouse num cartão mostra título, tags, selo e o começo do texto em letra normal, num só elemento por canvas.
    - **Menu Visão** (preferência desta máquina, `localStorage`, `note-plot:view`): "Notas sem cor usam a cor do bloco" (desligado; de longe, a nota sem cor fica com um tom mais fraco que uma cor escolhida) e o minimapa (desligado), colorido pela área, pela nota e pelo bloco.

## Celular: estudar no iPhone

71. **App de estudo no celular (PWA) e servidor de sincronização privado.** Guia de uso e de publicação em [PLANO-CELULAR.md](PLANO-CELULAR.md).
    - **Escopo:** só estudar. O celular mostra os cards da aba Estudos (blocos viram baralhos), revela, responde com os quatro botões e as revisões voltam para o computador. Sem canvas, sem editar, sem busca, sem suspender/adiar: o computador manda no conteúdo.
    - **PWA em vez de app nativo.** O usuário tem iPhone e usa Linux: compilar para iOS exige um Mac, e instalar de graça com Apple ID expira a cada 7 dias. Um site instalável ("Adicionar à Tela de Início") custa zero, não expira e usa o mesmo React. Um app de loja (Capacitor, US$ 99/ano) fica para quando virar produto; a tela e o motor já são código web.
    - **O motor é o mesmo do computador.** O celular recria as notas do baralho na memória e roda `createStudy` (fila, FSRS, limites diários, intervalos dos botões) com um repositório que grava no IndexedDB. Não há regra de estudo duplicada: os testes de duas pontas conferem que computador e celular chegam à mesma fila em 0, 1, 2, 4, 9, 30 e 120 dias.
    - **Dois canais, porque são coisas diferentes.** (1) O **baralho** (`src/core/phoneSnapshot.ts`: cards, blocos, configurações) só sobe do computador, cifrado, e só é reenviado quando muda (impressão do conteúdo, sem a hora). (2) As **revisões** andam nos dois sentidos e só se acrescentam: uma por id, nunca editadas, então juntar é uma união (`mergeReviews`) e repetir um envio não muda nada. Revisões fora do baralho evitam reenviar todas as notas a cada card estudado e o limite de ~2 MB por linha do D1.
    - **Cifra de ponta a ponta** (`src/core/seal.ts`): AES-256-GCM, chave por PBKDF2-SHA256 (600 mil iterações) a partir de uma frase-senha, com WebCrypto (igual no Node e no Safari). O servidor só guarda texto ilegível e recusa o que não começa com `np1$`. As revisões vão sem cifra: só têm ids, hora e nota. A frase perdida não se recupera: reconfigura-se nos dois lados.
    - **Servidor** (`server/`): um Worker da Cloudflare com D1, token único (comparação em tempo constante), quatro rotas (`/api/snapshot` GET/PUT, `/api/reviews` POST/GET com cursor, `/api/ping`) e a página do celular como arquivos estáticos no mesmo endereço (sem CORS). O `handler` só conhece `Request`/`Response` e a interface `SyncStore`; memória e D1 passam na mesma bateria de contrato. O baralho é guardado em pedaços de 900 mil caracteres e as revisões em lotes pequenos por `INSERT`, dentro dos limites do D1 gratuito (2 MB por linha, 100 parâmetros por consulta, 50 consultas por chamada). `npm run verify:worker` confere isso no runtime de verdade (workerd, D1 local).
    - **No computador** (`src/core/phoneSync.ts`): um ciclo envia o baralho (se mudou), envia as revisões que o servidor ainda não tem e traz as do celular. Roda ao abrir a pasta, a cada 3 min e 5 s depois de uma mudança. O estado do ciclo (o que o servidor já tem, até onde se leu) fica só em memória: o primeiro ciclo de cada abertura relê tudo e o servidor ignora o que já recebeu. Em disco ficam só o endereço, o token e a frase, na config local da máquina (nunca na pasta de notas, que o Drive sincroniza). Falha de rede nunca derruba o app: o ciclo termina com um estado que a tela mostra. Desligar no meio de um ciclo o interrompe antes da próxima chamada.
    - **No celular** (`src/mobile/`): o motor guarda baralho, revisões e a fila de envio no IndexedDB; responder grava no aparelho primeiro e envia depois (funciona sem internet, e o app abre sem internet pelo service worker). O que o celular conhece é a **união** das suas revisões com as do servidor, nunca uma troca: um baralho novo não apaga resposta ainda não enviada. Conectar passa por `verify()` (endereço, token e frase), que não grava nada: uma conexão que não funciona nunca substitui a que funciona.
    - **Desfazer** só vale para a resposta que o servidor ainda não tem, nos dois lados: uma revisão já enviada voltaria na próxima sincronização. No computador o app avisa; no celular o botão desativa.
    - **Fora por enquanto:** editar, suspender/adiar e buscar no celular; tema escuro; importar `.apkg` do Anki; app de loja; link ou QR para configurar sem digitar o token. Mais de uma pasta no mesmo servidor mistura os baralhos (o último a enviar vence).

## Visual: Aurora

72. **Visual novo ("Aurora"), com tema claro e tema da noite.** Só o computador; o app do celular ficou igual.
    - **Ideia: quieto até você pensar.** Em repouso, o canvas fica parado e as notas são o que há de mais claro na tela. A aurora (violeta → azul → ciano → coral) só aparece na ação principal, no modo IA, no progresso e nas boas-vindas. Nada de recurso, atalho, formato de arquivo ou cor gravada mudou.
    - **Uma folha de cores.** Todas as cores do app saem de `src/renderer/src/styles/tokens.css`; um teste recusa cor escrita em outra folha. As folhas são divididas por área (casca, canvas, painel, estudo, caixas, movimento). O `rich.css`, dividido com o celular, usa `var(--token, <valor de antes>)`, e por isso o celular não mudou.
    - **Tema:** Sistema, Claro ou Noite, na config local da máquina. O processo principal manda (`nativeTheme.themeSource` e a cor de fundo da janela, antes de criá-la), então a janela não abre com um clarão branco. O CSS só lê `prefers-color-scheme`.
    - **Noite, para horas de trabalho com olhos cansados.** Sem preto nem branco puros; texto quente entre 7:1 e 10:1 sobre o cartão (o teste confere o mínimo e o **máximo**); cor viva só em faixas, pontos, ícones e fios, e misturas fracas nas áreas grandes; nada pulsa, gira nem anda no fundo. **Conforto** (Suave, Médio, Forte; `localStorage`, `note-plot:comfort`) ajusta o brilho do texto e a força das cores. São regras cautelosas, tiradas de recomendações gerais: não achamos estudo que teste telas contra imagem residual, e a evidência de que tema escuro cansa menos é mista. Quem decide é o uso: os valores são fáceis de ajustar.
    - **Casca:** topo fino com a busca no centro; a barra de ferramentas virou a **doca**, embaixo no centro, que dá lugar à barra da seleção com 2 ou mais notas. **Ctrl+K** também faz: abaixo das notas achadas há o grupo "Ações" (as notas vêm sempre antes, então Enter faz o de sempre). O painel é uma folha solta ao lado do canvas, que continua encolhendo: nada fica escondido atrás dela.
    - **Movimento só diz o que mudou.** Nota e bloco novos florescem (320 ms), fio novo se desenha (350 ms), a resposta se abre sob a pergunta (260 ms) e o anel do fim da revisão se fecha uma vez (900 ms). Só CSS, e `usePresence` para a saída de menus. No canvas, apenas `transform` e `opacity`, no cartão de dentro: o `transform` do nó é do React Flow.
    - **O que é "novo" no canvas** (`src/renderer/src/canvas/arrivals.ts`): os ids que não estavam na versão anterior, por 400 ms. Animar ao montar não serve, porque o React Flow desmonta o que sai da tela e remontaria animando. Uma pasta que abre, ou mais de 12 itens de uma vez (sincronização), não anima.
    - **`prefers-reduced-motion`** desliga todo o movimento.
    - **Teclado nas caixas** (`useDialogFocus.ts`): o foco entra na caixa, o Tab dá a volta por dentro e, ao fechar, volta para onde estava.
    - **Anel do dia** no painel de Estudos: revisões feitas hoje sobre feitas + pendentes, com os números que `studyStats` já calculava.
    - **Fonte:** Geist e Geist Mono, empacotadas (OFL), sem rede.
