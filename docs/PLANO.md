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
