# Note Plot — Plano para o celular

Dois objetivos: **ter os arquivos também no celular** e **ter uma versão do app para o celular**.
Nada daqui está implementado. As escolhas de tecnologia abaixo são recomendações; as decisões em
aberto estão no fim, e nada é fixado antes de você responder.

## Ponto de partida

O que já existe ajuda bastante:

- **A pasta é a fonte da verdade** e o app só aponta para ela. Qualquer coisa que copie a pasta para o
  celular já entrega as notas, legíveis em qualquer editor.
- **O formato já tolera duas máquinas:** um arquivo por nota, por bloco e por fio; uma revisão por
  arquivo, nunca editada; escrita atômica; conflito detectado pelo hash do texto. Foi pensado para
  Windows e Ubuntu na mesma pasta e vale igual para um celular.
- **O núcleo não depende do Electron.** `src/core` é TypeScript puro atrás de interfaces
  (`NoteRepository`, `MetadataRepository`, `StudyRepository`, `FolderWatcher`, `TextIndex`,
  `Scheduler`), e `createSession` (`src/main/session.ts`) recebe tudo por parâmetro. Trocar os
  adaptadores de disco é o trabalho principal; as regras (fila de estudo, busca, lixeira, histórico)
  vêm de graça.

O que não serve no celular como está:

- **O canvas infinito.** Arrastar cartões e puxar fios numa tela de 6 polegadas é ruim. O celular
  precisa de telas próprias.
- **Os adaptadores de Node:** `fs`, chokidar, área de transferência do Electron e o atualizador.
- **A busca por significado:** o modelo tem ~118 MB e roda num worker do Node. Fica desligada no
  celular na primeira versão.

## Parte 1 — Os arquivos no celular

O app continua sem fazer sync (princípio do projeto). Quem leva a pasta até o celular é uma
ferramenta de sync, e o app do celular abre a pasta local, como o do computador.

| Opção                                               | Como funciona                                                                                                                 | A favor                                                                                                             | Contra                                                                                                                                       |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| **A. Syncthing** (recomendada no Android)           | Sincroniza a pasta direto entre os aparelhos, sem nuvem. No Android, pelo app Syncthing-Fork.                                 | Grátis, sem conta, sem limite; a pasta no celular é uma pasta de verdade; funciona na rede de casa e pela internet. | Precisa instalar e parear nos dois lados; só sincroniza com os dois aparelhos ligados; no iPhone depende de app de terceiros com restrições. |
| **B. Nuvem + app de espelho**                       | A pasta fica no Google Drive, OneDrive ou Dropbox (como o `G:/notas` de hoje) e um app no celular a espelha numa pasta local. | Aproveita a nuvem que você já usa; sincroniza com o computador desligado.                                           | Mais uma peça para configurar; conflitos viram cópias "(1)"; os apps de espelho têm versões pagas.                                           |
| **C. O app do celular fala com a nuvem**            | O app lê e grava direto na API do Google Drive (ou outra), com login.                                                         | Nada para instalar além do app.                                                                                     | O app passa a fazer sync, contra o princípio; login, cota e modo offline viram responsabilidade do app; prende a um provedor.                |
| **D. iCloud Drive** (só iPhone)                     | A pasta fica no iCloud e o app a abre pelo seletor de arquivos do sistema.                                                    | É o caminho natural no iPhone.                                                                                      | No Windows e no Ubuntu o iCloud é fraco ou não existe.                                                                                       |
| **E. Sync pela rede local, feito pelo próprio app** | O app do computador serve a pasta na rede de casa e o do celular troca arquivos com ele.                                      | Sem terceiros.                                                                                                      | Só funciona em casa; é escrever um sync do zero, com todos os riscos.                                                                        |

**Recomendação:** A (Syncthing) se o celular é Android; B se você prefere manter tudo no Google
Drive. C e E ficam de fora: reescrevem o que ferramentas maduras já fazem e criam risco de perda de
dados.

### O que o app precisa aguentar com um sync no meio

São mudanças pequenas no núcleo, úteis também no computador (o Drive já causa isso hoje):

- [ ] **.txt que chega antes do metadado.** Hoje um .txt sem metadado vira nota órfã na hora, com id
      novo. Se o sync entrega o .txt segundos antes do `.json`, a nota aparece duplicada. Regra nova:
      um .txt com nome do app (`<ULID>-slug.txt`) espera o metadado dele por um tempo (duas releituras)
      antes de ser adotado; só .txt com nome livre é adotado na hora.
- [ ] **Cópias de conflito do sync** (`nota.sync-conflict-….txt`, `nota (1).txt`): o .txt aparece
      como nota nova, o que é aceitável (nada se perde e fica à vista). Já um
      `.noteplot/notes/<id>.sync-conflict-….json` hoje seria lido como outra entidade com o mesmo id.
      Regra nova: metadado só vale se o nome do arquivo é `<id>.json` com o mesmo id de dentro; os
      outros são ignorados e mantidos.
- [ ] **Releitura ao voltar para o app.** No celular não há vigia de pasta confiável: reler ao abrir,
      ao voltar do segundo plano e por um botão "Atualizar".
- [ ] **Pastas que não precisam viajar:** `.noteplot/ai/` (modo IA) pode ficar fora do sync. Documentar
      o padrão de exclusão para cada ferramenta.
- [ ] **Teste de duas máquinas com atraso:** estender os testes que já simulam Windows + Ubuntu para
      entregar os arquivos fora de ordem e com cópias de conflito.

Revisões (um arquivo por revisão), histórico de versões e lixeira já são seguros: só criam arquivos
novos.

## Parte 2 — O app do celular

| Opção                               | O que é                                                                                                             | Reaproveita                                                                                                         | Custo                                                                                                                                           |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| **A. Capacitor** (recomendada)      | O mesmo código web (React + TypeScript) dentro de um app nativo, com plugins para arquivos e área de transferência. | Núcleo inteiro, store da janela, editor, revisão, busca e estilos. Só as telas novas e os adaptadores são escritos. | Sensação um pouco menos nativa; acesso a pastas fora do app exige permissão especial no Android.                                                |
| B. React Native / Expo              | App nativo em React.                                                                                                | Só o núcleo (`src/core`). Toda a interface é reescrita; o React Flow e o CodeMirror não rodam ali.                  | Bem mais trabalho; duas interfaces para manter.                                                                                                 |
| C. PWA (site instalável)            | O app roda no navegador do celular.                                                                                 | Quase tudo.                                                                                                         | O navegador do celular não dá acesso estável a uma pasta do aparelho (a confirmar por versão); sem isso não há como abrir a pasta sincronizada. |
| D. Nativo (Kotlin/Swift) ou Flutter | App escrito do zero.                                                                                                | Nada: núcleo e regras seriam reescritos e teriam de dar os mesmos resultados (FSRS, busca, histórico).              | O maior custo e o maior risco de as duas versões divergirem.                                                                                    |

**Recomendação:** A. A arquitetura do projeto (núcleo atrás de interfaces) foi feita para trocar
adaptadores, e é isso que o Capacitor pede.

### O que o celular faz na primeira versão

Pensado para os dois usos do app, sem o canvas:

1. **Buscar e copiar** (tela inicial): a busca de sempre, com os filtros; tocar copia o prompt,
   segurar abre. É o uso diário dos prompts.
2. **Revisar** (aba Estudos): a sessão de revisão inteira, com pergunta, lacunas e as quatro
   respostas. Revisar no tempo livre é o maior ganho de ter o app no bolso.
3. **Ler e editar** uma nota em tela cheia, com tags, tarefas (caixinhas) e destaque.
4. **Captura rápida:** nota nova em dois toques; ela cai na coluna de entrada do canvas e é
   arrumada depois no computador.
5. **Lista por categoria** no lugar do canvas: blocos como seções, notas dentro deles.

Fica para depois: canvas no celular (só leitura, com pinça para zoom), busca por significado, modo
IA, atualização automática.

### Fases

**Fase A — Preparar o núcleo (no computador, sem celular ainda)**

- [ ] Tirar `session.ts` e o contrato `NotePlotApi` de `src/main` para um lugar neutro; a janela
      passa a poder falar com a sessão direto (sem IPC), que é como o celular vai rodar.
- [ ] Testes de contrato para as interfaces (`NoteRepository`, `EntityRepository`, `TrashRepository`,
      `HistoryRepository`, `ReviewRepository`): a mesma bateria roda nos adaptadores de disco de hoje
      e vai rodar nos do celular.
- [ ] As regras de sync da Parte 1 (.txt antes do metadado, cópias de conflito).

**Fase B — Esqueleto do app**

- [ ] Projeto Capacitor dentro do repositório, com o build web próprio (sem Electron).
- [ ] Adaptadores de arquivo do celular atrás das mesmas interfaces, passando nos testes de contrato.
- [ ] Escolher a pasta e lembrar dela; permissão de acesso no Android.
- [ ] Sem vigia de pasta: releitura ao voltar para o app.

**Fase C — Telas**

- [ ] Buscar e copiar; ler e editar; captura rápida.
- [ ] Revisão (reaproveita `ReviewSession` com layout de toque).
- [ ] Lista por categoria; tags, tarefas e destaques.

**Fase D — Uso real**

- [ ] Instalar no seu celular (APK direto, sem loja) e usar por duas semanas com a pasta de verdade.
- [ ] Medir: abrir a pasta, buscar e reler com as suas notas; bateria com o sync ligado.
- [ ] Só então decidir sobre loja, iPhone e canvas no celular.

### Testes

- **Núcleo:** os testes de hoje continuam valendo sem mudança (é o mesmo código).
- **Adaptadores:** bateria de contrato, no computador e num emulador.
- **Telas:** testes de componente como os de hoje; ponta a ponta no build web com tela de celular.
- **Sync:** duas sessões na mesma pasta com entrega atrasada, fora de ordem e com cópias de conflito.
- **No aparelho:** roteiro manual curto a cada versão (abrir, editar nos dois lados, revisar offline,
  voltar a ter rede).

### Riscos

- **Acesso à pasta no Android.** Uma pasta sincronizada fora da área do app pede a permissão de
  "acesso a todos os arquivos" ou o seletor de pastas do sistema, que é mais lento. Com APK instalado
  direto isso é simples; na loja, a permissão pede justificativa. Validar logo na Fase B.
- **iPhone.** Compilar exige um Mac e conta de desenvolvedor paga, e o Syncthing lá é limitado. Se o
  seu celular é iPhone, a Parte 1 muda (iCloud) e o custo sobe.
- **Editar a mesma nota nos dois aparelhos sem sync no meio.** O sync cria uma cópia de conflito; o
  app mostra as duas e nada se perde, mas alguém tem de juntar à mão.
- **Pasta grande.** Milhares de arquivos pequenos em `.noteplot/reviews` deixam o sync mais lento; a
  compactação do histórico de revisões (ideia já anotada) passa a valer mais a pena.

## Decisões em aberto

Marquei a recomendada em cada uma. Responda com as letras (ex.: "1A 2A 3A 4A 5A").

1. **Qual é o seu celular?**
   - A. Android (recomendada, se for o seu caso: é o caminho mais simples)
   - B. iPhone
   - C. Os dois
   - D. Outra resposta
2. **Como os arquivos chegam ao celular?**
   - A. Syncthing, direto entre os aparelhos (recomendada)
   - B. Google Drive (ou outra nuvem) com um app de espelho no celular
   - C. O app do celular fala direto com a nuvem
   - D. iCloud Drive (só se a resposta 1 for iPhone)
   - E. Outra resposta
3. **Como o app do celular é feito?**
   - A. Capacitor, reaproveitando o código atual (recomendada)
   - B. React Native
   - C. PWA
   - D. Outra resposta
4. **O que entra na primeira versão?**
   - A. Buscar e copiar, revisar, ler e editar, captura rápida e lista por categoria, sem canvas
     (recomendada)
   - B. O mesmo, mais o canvas só para olhar
   - C. Só leitura e revisão, sem editar
   - D. Outra resposta
5. **Como você instala?**
   - A. APK direto no seu aparelho, sem loja (recomendada para começar)
   - B. Loja (Play Store / App Store) desde o início
   - C. Outra resposta
