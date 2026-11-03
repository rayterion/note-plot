# Note Plot — Projeto

## Visão

App desktop multiplataforma (Windows + Ubuntu) de notas em texto puro, organizadas num canvas infinito, como papéis espalhados numa mesa.

## Princípios

- **O .txt é a fonte da verdade do conteúdo.** Se o app morrer, as notas continuam legíveis em qualquer editor.
- **Metadados ficam fora do .txt.** Layout, categorias, tags e fios ficam em arquivos separados.
- **O app não faz sync.** Ele só aponta para uma pasta escolhida pelo usuário.
- **Nunca apagar dados por engano.** Pasta ausente, arquivo corrompido ou conflito → avisar, não destruir.
- **Dependências externas isoladas.** Canvas, índice de busca, sistema de arquivos e embeddings ficam atrás de interfaces próprias, para poderem ser trocados sem mexer no núcleo.

## Requisitos funcionais

### Canvas

- Ao abrir, o app cai direto no canvas com as notas.
- Navegação: arrastar (pan) e zoom.
- Notas aparecem como cartões; dá para criar, editar e arrastar.

### Categorias e fios

- **Bloco de categoria:** as notas da categoria ficam fisicamente próximas do bloco.
- **Fio nota → bloco:** fio simples ligando cada nota ao seu bloco.
- **Mover entre blocos:** arrastar a ponta do fio para outro bloco; a nota muda de categoria e se desloca fisicamente para perto do novo bloco.
- **Fio nota ↔ nota:** estilo visual diferente, independente de bloco.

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
- Vigiar a pasta e recarregar quando algo mudar por fora (usar polling quando eventos nativos não forem confiáveis, como em NTFS montado no Linux).

### Estrutura proposta da pasta

```
notas/
├── 01JX3K…-lista-de-compras.txt
├── 01JX3M…-ideias-projeto.txt
└── .noteplot/
    ├── notes/<id>.json     # título, posição, categoria, tags, datas
    ├── blocks/<id>.json    # bloco de categoria: nome, posição, cor
    └── links/<id>.json     # fio nota↔nota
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

6. **Título = primeira linha não vazia do .txt.** O metadado guarda o nome do arquivo (`fileName`); quando o título muda, o app renomeia o .txt para o novo slug (grava o novo, atualiza o metadado, remove o antigo). Um .txt criado por fora mantém o nome original. A nota continua autoexplicativa fora do app.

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

22. **Empacotamento:** electron-builder. Ubuntu: AppImage (~155 MB) e .deb (~124 MB). Windows: instalador NSIS (por usuário, pasta escolhível). Ficam de fora: provedores de GPU do onnxruntime, binários de outras plataformas, onnxruntime-web (já embutido no transformers.js) e as bibliotecas da janela (já compiladas). Binários nativos ficam fora do asar. O modelo de embeddings não vai no instalador (baixado no primeiro uso). Metadados provisórios a trocar: `author`, `homepage` e `linux.maintainer`.
