# Tinta da memória — Plano de implementação

Na aba Estudos, o cartão desbota conforme a chance estimada de lembrar a nota cai. Dá para ver no canvas, de uma vez, quais assuntos estão se apagando, e revisar os cards vencidos daquela região.

Estado: **implementado** na branch `feat/tinta-da-memoria`; resumo na decisão 54 do [PROJETO.md](PROJETO.md).

### O que mudou durante a implementação

- **Duas variáveis em vez de uma.** O corpo do cartão (`#555`) é mais claro que o título, e um `--fade` único o deixaria abaixo de 3:1. Por isso existe `--fade-soft` para texto secundário e ícone. O teste também confere que o texto secundário nunca fica mais escuro que o título no mesmo nível.
- **Desempenho medido:** ~60 ms no primeiro cálculo e ~7 ms depois, com orçamento de 25 ms (não 10 ms) para não falhar em máquinas mais lentas.
- **Pedido do usuário no meio do trabalho (decisão 55):** o selo do card novo diz "Nova · revisar hoje", e o do agendado diz "Próxima · em N d".
- **Observado, fora do escopo:** pela leitura do código, os selos ("Para hoje" → "Atrasada", "em 3 d") só são recalculados quando o board é reenviado à janela, então ficam parados com o app aberto até alguma mudança. O filtro `estado:aprendendo` provavelmente nunca casa: sem passos de aprendizado, todo card fica em `review` depois da primeira resposta.

## Por que cabe bem no app

- **Nada novo em disco.** A tinta é calculada do histórico de revisões, então vale "o estado é sempre recalculável" (Fase 7). Não há formato novo, migração nem conflito entre máquinas: o mesmo histórico dá a mesma tinta no Windows e no Ubuntu, sem contar a diferença de relógio.
- **O cálculo já existe.** `Scheduler.retrievability()` ordena os atrasados da fila (`src/core/study.ts`).
- **O caminho de desempenho já existe.** O realce da busca passa por um store com assinatura por id (`createKeyedStore`, em `flow.ts`), sem re-renderizar milhares de nós.

## O que aparece para o usuário

- Cada card da aba Estudos tem um de 5 níveis de tinta: firme, boa, desbotando, fraca e apagada.
- O papel continua opaco: só texto, ícone, faixa de cor e sombra desbotam. Os fios não aparecem através do cartão.
- Ao passar o mouse, selecionar, abrir a nota ou ela casar com a busca, a tinta volta inteira.
- A dica do cartão diz o nível em palavras ("Memória: fraca"), sem porcentagem: a estimativa não merece essa precisão, e assim a informação não depende só da cor.
- O selo de estudo não desbota.
- Cards novos e pausados ficam com tinta inteira: novo ainda não tem memória, e pausado saiu do sistema.
- Um botão no painel de estudos liga e desliga a tinta. A preferência é por máquina, como as do editor, e vem ligada.

## Dados medidos

Medido com `ts-fsrs` 6.0.0 e os parâmetros do `FsrsScheduler` (retenção de 90%), em dias depois da última revisão:

| Histórico      | Estabilidade | Vence em         | r < 0,95 | r < 0,90 | r < 0,85 | r < 0,75 |
| -------------- | ------------ | ---------------- | -------- | -------- | -------- | -------- |
| Bom            | 2,3          | 3 d              | 1 d      | 3 d      | 5 d      | 13 d     |
| Fácil          | 8,3          | 8 d              | 4 d      | 9 d      | 16 d     | 47 d     |
| Bom ×2         | 13,8         | 14 d             | 6 d      | 14 d     | 27 d     | 78 d     |
| Bom ×3         | 57,0         | 57 d             | 23 d     | 57 d     | 109 d    | 318 d    |
| Bom ×4         | 196,2        | 196 d            | 79 d     | 197 d    | 375 d    | 1093 d   |
| Errei          | 0,2          | 1 d              | 1 d      | 1 d      | 1 d      | 2 d      |
| Bom ×3 + Errei | 3,2          | 1 d (decisão 49) | 2 d      | 4 d      | 7 d      | 18 d     |

O que isso muda no projeto:

1. **A curva tem cauda longa.** Com faixas largas (0,80 e 0,65), um card "Bom ×3" levaria 2 anos e meio para chegar ao fim. Por isso as faixas abaixo são estreitas.
2. **`r` volta a 1,0 logo depois de qualquer revisão, inclusive "Errei".** Sem tratamento, o card que você acabou de errar ficaria com a tinta mais forte do canvas.
3. **`phase` não detecta o erro.** Com os passos desligados (decisão 49), todos os históricos medidos acabam em `Review`, até depois de "Errei". A regra tem de olhar a nota da última revisão.
4. **Custo desprezível:** `retrievability` em 3 000 cards leva ~0,8 ms. O replay do histórico não entra na conta, mas já tem cache por card.

## Regras

Sendo `ρ` a retenção configurada (`settings.retention`, 70–99%) e `r` a chance de lembrar agora:

| Nível | Nome       | Condição          | Em ρ = 90% | `--fade` |
| ----- | ---------- | ----------------- | ---------- | -------- |
| 4     | firme      | `r ≥ (1 + ρ) / 2` | ≥ 0,95     | 100%     |
| 3     | boa        | `r ≥ ρ`           | ≥ 0,90     | 88%      |
| 2     | desbotando | `r ≥ ρ − 0,05`    | ≥ 0,85     | 76%      |
| 1     | fraca      | `r ≥ ρ − 0,15`    | ≥ 0,75     | 65%      |
| 0     | apagada    | abaixo disso      | < 0,75     | 55%      |

- **Teto depois de errar:** se a última revisão foi nota 1 (Errei), o nível fica em no máximo 1 até a próxima resposta que não seja Errei. É uma regra de exibição: não mexe no agendamento.
- **Sem tinta (`null`):** cards `new` e `suspended`. Card adiado segue a curva normal, porque adiar não impede de esquecer.
- **Contraste:** `--fade` mistura `--ink` com `--paper`. Em 55%, o resultado é próximo de `--muted`, cor que o app já usa para texto (~3,4:1). Esse é o piso: não desce mais.
- **Limites ficam numa tabela única** em `src/core/ink.ts`, para calibrar na Etapa 3 sem mexer em mais nada.

## Decisões de arquitetura

- **Canal próprio, fora do `StudyBadge`.** O selo só é recalculado quando o board é enviado à janela, e a tinta muda com o tempo mesmo sem nenhuma mudança na pasta. Pôr a tinta no snapshot obrigaria a reenviar o board inteiro a cada atualização. Em vez disso, a janela pede `getMemoryMap()`.
- **Mapa esparso.** `getMemoryMap` devolve `Record<Id, InkLevel>` só com níveis abaixo de 4. Id ausente = tinta inteira. Mantém a resposta pequena, e num baralho em dia ela fica quase vazia.
- **Atributo no nó, não no cartão.** `data-ink` entra em `.np-node`, ao lado de `data-match`, e vale para `NoteCard` e `FarNoteCard` sem tocar neles. A tinta fica fora de `NoteCardData`, senão `sameData` recriaria o nó.
- **Sem `opacity` nem `filter`.** `opacity` mostraria os fios por baixo e somaria com o esmaecer da busca, e `filter` em milhares de nós pesa. `color-mix` em variáveis CSS não tem esses problemas.
- **Nome da variável:** `--ink` já é a cor do texto em `styles.css`. A nova se chama `--fade`.
- **O mapa fica no store da janela, não no `Canvas`.** O `Canvas` é recriado a cada troca de aba (`key` com `state.tab`).

## Etapas

Usar TDD em todas: cada item de teste vem antes do código.

### Etapa 1 — Núcleo e IPC

Criar `src/core/ink.ts` (puro, sem Electron nem ts-fsrs):

```ts
export type InkLevel = 0 | 1 | 2 | 3 | 4
export function inkLevel(r: number, retention: number): InkLevel
export function cardInk(
  card: StudyCard,
  now: Date,
  settings: StudySettings,
  scheduler: Scheduler
): InkLevel | null
```

Mudanças:

- `StudyService`: novos `memory(notes): Record<Id, InkLevel>` e `inkOf(note): InkLevel | null`.
- `session.ts`: `getMemoryMap` dentro de `exclusive`, como `getStudyStats`; sem pasta aberta ou sem estudo, devolve `{}`.
- `shared/ipc.ts`: tipo e lista de canais.

Testes:

- Unidade: cada faixa nas bordas exatas, com ρ = 70%, 90% e 99%; níveis sempre em ordem (`r` menor nunca dá nível maior); novo e pausado dão `null`; adiado tem nível.
- Unidade: teto depois de Errei, a saída dele com a próxima resposta boa, e o mesmo card sem o teto se a última nota foi outra.
- Unidade: relógio injetado, 30 dias depois o nível cai; mudar a retenção muda o nível.
- Integração (`session`): com o `FsrsScheduler` real, revisar e avançar o relógio; o mapa não contém nível 4, nem notas do espaço Notas.
- Integração: histórico gravado por outra instalação entra no mapa depois do `reload`; duas sessões com o mesmo histórico dão o mesmo mapa.

### Etapa 2 — Cartão desbotado

- `canvas/types.ts`: `CanvasProps.ink: ReadonlyMap<Id, InkLevel> | null`.
- `Canvas.tsx`: `inkStore` igual ao `matchStore`, preenchido no mesmo `useLayoutEffect`; `useInk(id)` em `NoteNodeView`, que põe `data-ink` e o `title`.
- `styles.css`: um bloco `--fade` por nível; `color`, `box-shadow` e `--note-color` usam `color-mix`. O fundo colorido do cartão de longe (55%) desbota junto.
- Restaurar em `:hover`, `.open`, `.selected` e `[data-match]`, com transição de 150 ms, desligada por `prefers-reduced-motion`.

Testes:

- Unidade: `set` com os mesmos níveis não avisa ninguém; mudar um nível avisa só aquele nó.
- Componente: `data-ink` no cartão normal e no de longe; id ausente não põe o atributo; a dica tem o nome do nível.
- Unidade: a tabela de `--fade` respeita o contraste mínimo de 3:1 sobre `--paper`, calculado.
- e2e (`e2e/ink.spec.ts`): com `NOTE_PLOT_CLOCK_OFFSET_DAYS`, revisar, reabrir 30 dias depois e ver o cartão desbotado, de perto e de longe; o selo continua com a cor certa; busca com a nota desbotada acende normalmente.

### Etapa 3 — Tinta sempre atual

- `store/study.ts`: `memory`, `refreshMemory()` e `inkEnabled`. Resposta antiga é descartada por número de sequência, como na busca.
- Pedir o mapa: ao abrir a pasta, ao entrar na aba Estudos, depois de `answer`, `undoAnswer`, `moveToSpace` e `saveStudySettings`, em `boardChanged`, e no relógio de 60 s e no foco que já existem em `App.tsx` (só com a aba Estudos aberta).
- Falha no relógio não vira aviso na tela: repetiria a cada minuto.
- Trocar de pasta limpa o mapa.
- `StudyDashboard`: botão liga/desliga, salvo como as preferências do editor.
- `App.tsx`: passa `ink` só com a aba Estudos aberta e a tinta ligada.
- **Calibrar:** olhar as faixas com o histórico real de estudos e ajustar a tabela.

Testes:

- Store: cada gatilho pede o mapa; resposta atrasada não sobrescreve a nova; a pasta trocada não recebe o mapa da anterior.
- Store: na aba Notas o relógio não chama o IPC.
- Desempenho (`src/main/perf.test.ts`): `getMemoryMap` com 3 000 cards e histórico. Medido: ~60 ms no primeiro cálculo (replay) e ~7 ms depois, com orçamento folgado de 25 ms, como os outros do arquivo.
- e2e: responder um card atualiza a tinta sem reabrir; o botão desliga e o estado sobrevive a reabrir o app; duas instâncias na mesma pasta se enxergam.

### Etapa 4 — Encontrar o que está apagando

- Filtro de busca `memoria:firme|boa|desbotando|fraca|apagada`, em `query.ts` e `search.ts`, combinável com os demais. Vários valores = qualquer um deles. O contexto da busca ganha `inkOf`, igual ao `studyOf`.
- Painel de estudos: linha "N apagando" (níveis 0 e 1). O clique preenche a busca com o filtro: as notas acendem e dá para ir de uma a outra.

Testes:

- Unidade: parser com os cinco valores, valor inválido gera aviso, acentos e caixa ignorados.
- Integração: filtro combinado com `cat:` e `vence:`; notas sem card não entram.
- Componente e e2e: clicar em "N apagando" preenche a busca e acende os cartões certos.

### Etapa 5 — Revisar a seleção

Corrige a avaliação inicial: **o canvas já tem seleção múltipla.** O React Flow usa Shift+arrastar por padrão, e `onNodeDragStop` já trata várias notas. Notas têm `deletable: false`, então Delete segue sem apagá-las. Falta aproveitar a seleção e documentar o atalho.

**Só cards vencidos entram.** A seleção é um recorte da fila normal, como a revisão por bloco, mais uma regra: cards novos ficam de fora, porque ainda não venceram e não têm tinta. Sobram os atrasados e os de hoje, na ordem de sempre. Pausados e adiados já não entram na fila, e os limites diários valem como na revisão por bloco.

- `Canvas.tsx`: `onSelectionChange` avisa as notas selecionadas.
- `buildQueue`: nova opção `noteIds`, que recorta a fila e tira os novos.
- Novo canal `getStudySelection(noteIds)`, que devolve a fila recortada.
- `ReviewState` ganha `noteIds`, ao lado de `blockId`. As três chamadas de fila do store (`startReview`, `showNext`, `undoAnswer`) passam por um único `queueOf(review)`.
- Barra flutuante na aba Estudos: "Revisar seleção (5 de 12)". Aparece com 2 ou mais cards selecionados; sem nenhum vencido, fica desativada e diz "Nada vencido na seleção". A contagem vem do processo principal, porque o selo da janela pode estar desatualizado. Resposta antiga é descartada por número de sequência.
- `ShortcutHelp`: documentar Shift+arrastar.

Como só entram cards vencidos, responder tira o card da fila, igual às outras sessões. Por isso `showNext` não precisa de lista própria e não há risco de o mesmo card voltar sem parar.

Efeito esperado: um card em "fraca" pelo teto depois de errar só vence no dia seguinte, então pode estar desbotado e ainda não entrar na seleção.

Testes:

- Unidade: o recorte mantém a ordem da fila; agendados, novos, pausados e adiados ficam de fora; limites diários valem; id desconhecido é ignorado.
- Store: cada card aparece uma vez; desfazer devolve o card à sessão; nota apagada por fora some da fila; a seleção some ao trocar de aba.
- Componente: contagem "N de M", barra desativada sem vencidos, resposta atrasada descartada.
- e2e: Shift+arrastar sobre cartões apagados, revisar, ver a tinta voltar; agendados selecionados não aparecem na sessão; Delete com seleção não apaga nada; a sessão por bloco e a geral continuam iguais.

### Etapa 6 — Fechamento

- `PROJETO.md`: requisito na seção de estudos e decisão 54.
- `PLANO.md`: marcar como feito. `README.md`: uma linha, se couber.
- `npm run check` e `npm run test:e2e`.
- Versão e release ficam para quando o usuário pedir.

## Riscos

| Risco                                                   | Efeito                                | Resposta                                                                                   |
| ------------------------------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------ |
| Canvas de estudos todo desbotado depois de uma ausência | Parece dano, desanima                 | O botão desliga; o aviso de atraso continua sendo o caminho principal; calibrar na Etapa 3 |
| Cards muito estáveis quase não mudam                    | A tinta parece parada                 | É o correto, e fica registrado: `r` real, não animação                                     |
| Teto de 1 ano (decisão 49)                              | Card vence com `r` alto e tinta firme | Aceito: o selo "Para hoje" continua avisando                                               |
| Duas máquinas com relógios diferentes                   | Níveis diferentes por minutos         | Sem efeito: nada é gravado                                                                 |
| Seleção com muitos cards ainda não vencidos             | Sessão menor do que o esperado        | A barra mostra "N de M" antes de começar                                                   |

## Fora do escopo

- Tinta na aba Notas: lá não existe medida de memória.
- Gravar a tinta em disco ou expor em `board.json` para a IA.
- Mudar agendamento, fila geral ou FSRS.
- Animação de "desbotar ao vivo" e linha do tempo da memória.

## Decisões fechadas

1. **A Etapa 5 entra agora,** junto com as demais.
2. **A tinta vem ligada.** O botão no painel de estudos desliga.
3. **Depois de errar, o card fica em no máximo "fraca"** até uma resposta que não seja Errei.
4. **A seleção revisa só cards vencidos.** Nada de revisão adiantada, o que é mais fiel ao FSRS.
