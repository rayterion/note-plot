# Note Plot — Releases e atualização automática (Windows e Linux)

O app se atualiza sozinho em dois formatos: o **instalador NSIS no Windows** e o **AppImage no Linux**. O `.deb` continua sendo gerado, mas não se atualiza sozinho (veja "O .deb"). Este guia explica como publicar uma versão nova, a configuração que precisa ser feita uma única vez e o que já foi testado.

## Como funciona

```
rayterion/note-plot (privado)                 rayterion/note-plot-releases (público)
  código + CI                                   só releases: instaladores e latest*.yml
      │                                                    ▲                        │
      │ git push da tag v0.1.2                             │                        │ lê (sem token)
      ▼                                                    │                        ▼
  testes ── rascunho ──┬── Windows: NSIS ────────┬── publica          app instalado (NSIS ou AppImage)
                       └── Linux: AppImage + .deb ┘
```

- **Dois repositórios.** O código fica no repositório privado. O público só guarda as releases, e é dele que o app lê. Assim, nenhum token vai embutido no app.
- **Só a tag publica.** Um push comum na `main` (ou um pull request) só roda os testes ([ci.yml](../.github/workflows/ci.yml)). Uma tag `v*` dispara a [release](../.github/workflows/release.yml).
- **Cada instalador no próprio sistema.** O onnxruntime-node e o sharp têm binários por sistema. Por isso o NSIS é gerado num runner `windows-latest` e o AppImage e o `.deb` num `ubuntu-latest`.
- **Um rascunho, dois builds, uma publicação.** A release passa por estas etapas:
  1. O job `draft` cria a release como **rascunho**.
  2. Os jobs `windows` e `linux` rodam em paralelo e enviam seus arquivos para esse mesmo rascunho.
  3. O job `publish` confere se os seis arquivos estão lá e só então publica.

  Até a publicação, nenhum app instalado vê a versão nova. Assim, ninguém acha um `latest.yml` sem o instalador do seu sistema.

- **No app** (`electron-updater`, atrás da interface `Updater` em `src/core/ports.ts`):
  - Procura uma versão nova 10 s depois de abrir a janela e depois a cada 6 h. Nunca atrasa a abertura.
  - Achou uma versão mais nova? Baixa sozinho. O progresso aparece na barra do topo ("Baixando atualização 42%"). No AppImage, só os blocos que mudaram são baixados (download diferencial).
  - Quando termina, aparece **"Reiniciar e atualizar"**. O botão salva a nota aberta, instala sem perguntar nada e reabre o app. Se ninguém clicar, a versão é instalada quando o app fecha (sem reabrir).
  - Sem rede, ou com o GitHub fora do ar, aparece um aviso discreto, "Falha ao atualizar" (o motivo aparece ao passar o mouse). O app continua normal e tenta de novo na próxima busca.
  - Fica desligado em `npm run dev`, no `.deb` e no macOS.

### O que é publicado em cada release

| Sistema | Arquivo                                 | Para quê                                                  |
| ------- | --------------------------------------- | --------------------------------------------------------- |
| Windows | `note-plot-setup-<versão>.exe`          | instalador; também o arquivo que a atualização baixa      |
| Windows | `note-plot-setup-<versão>.exe.blockmap` | download diferencial no Windows                           |
| Windows | `latest.yml`                            | o que o app no Windows lê para saber a versão nova        |
| Linux   | `note-plot-<versão>.AppImage`           | app portátil; também o arquivo que a atualização baixa    |
| Linux   | `note-plot_<versão>_amd64.deb`          | instalação pelo `apt`/`dpkg` (sem atualização automática) |
| Linux   | `latest-linux.yml`                      | o que o AppImage lê para saber a versão nova              |

Os nomes das duas plataformas nunca se repetem. Por isso, um job não substitui nem apaga os arquivos do outro (veja "Como isso foi verificado").

### O AppImage

- O app só se atualiza quando roda **de dentro do AppImage**. Ele reconhece isso pela variável `APPIMAGE`, que o próprio AppImage define.
- Na atualização, o arquivo `.AppImage` é trocado pelo novo **na mesma pasta**:
  - Se o nome tem a versão (`note-plot-0.1.1.AppImage`, o padrão), o arquivo novo ganha o nome da versão nova e o antigo some. Atalhos que apontem para o nome antigo param de funcionar.
  - Para ter um caminho fixo, renomeie o arquivo para algo **sem versão** (ex.: `NotePlot.AppImage`). Aí ele é substituído no mesmo nome.
- A pasta do AppImage precisa permitir escrita pelo usuário (ex.: `~/Apps`). Numa pasta só de leitura, a atualização falha e aparece o aviso.
- O Ubuntu 22.04+ precisa da libfuse2 para abrir AppImages (`sudo apt install libfuse2t64` no 24.04). Sem ela, `APPIMAGE_EXTRACT_AND_RUN=1` faz o AppImage se extrair e rodar, e a atualização funciona do mesmo jeito (é assim que o teste local roda).

### O .deb

O `.deb` não tem como se trocar sozinho: instalar um pacote pede senha de administrador. Por isso o app instalado pelo `.deb` **não procura atualizações** e não mostra aviso nenhum, nem de erro. Para atualizar, baixe o `.deb` novo da página de releases e instale (`sudo apt install ./note-plot_<versão>_amd64.deb`).

## Configuração única

Só o dono das contas no GitHub consegue fazer estes passos.

### 1. Primeiro commit no repositório público (feito)

Ao ser publicada, a release cria a tag no último commit da branch padrão do repositório público. Por isso, ele precisa de pelo menos um commit. O `README.md` de `rayterion/note-plot-releases` já está na `main` (2026-11-03) e explica o que o repositório guarda e como baixar. Não apague a branch `main` de lá.

### 2. Token com escrita só no repositório público

O `GITHUB_TOKEN` automático do Actions não escreve em outro repositório. Por isso o CI precisa de um token próprio.

1. Abra <https://github.com/settings/personal-access-tokens/new> (ou: foto do perfil → **Settings** → **Developer settings** → **Personal access tokens** → **Fine-grained tokens** → **Generate new token**).
2. **Token name:** `note-plot-releases`. **Expiration:** escolha um prazo e anote a data, porque o token precisa ser renovado.
3. **Resource owner:** `rayterion`.
4. **Repository access:** **Only select repositories** → `rayterion/note-plot-releases`. Só esse.
5. **Permissions → Repository permissions → Contents:** **Read and write**. A permissão _Metadata: Read-only_ entra sozinha. Não marque mais nada.
6. **Generate token** e copie o valor (ele só aparece uma vez).

### 3. Segredo no repositório privado

Abra <https://github.com/rayterion/note-plot/settings/secrets/actions/new> (ou: `rayterion/note-plot` → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**):

- **Name:** `RELEASES_TOKEN`
- **Secret:** o token do passo 2

Sem ele, o job `draft` para logo no começo, com a mensagem "Falta o segredo RELEASES_TOKEN".

### 4. Primeira instalação à mão

Versões anteriores à atualização automática não se atualizam sozinhas. Instale à mão a primeira release que já tem o atualizador: o `.exe` no Windows e o `.AppImage` no Linux.

## Publicar uma versão

Na `main`, com tudo commitado:

```bash
git switch main && git pull
npm version patch        # 0.1.0 → 0.1.1: muda o package.json, faz o commit "0.1.1" e cria a tag v0.1.1
git push --follow-tags   # envia o commit e a tag; a tag dispara a release
```

- `npm version minor` (0.1.1 → 0.2.0) e `npm version major` (0.2.0 → 1.0.0) seguem o mesmo caminho.
- Acompanhe em `rayterion/note-plot` → **Actions** → **Release**. Os jobs rodam nesta ordem: `test` → `draft` → `windows` e `linux` (em paralelo) → `publish`.
- No fim, `https://github.com/rayterion/note-plot-releases/releases` mostra a versão nova com os seis arquivos da tabela acima. Os arquivos também ficam nos artefatos de cada job por 14 dias.
- Os apps instalados percebem a versão nova na próxima abertura (ou em até 6 h, se já estiverem abertos).

**Regras:**

- A tag precisa bater com o `package.json`. O `npm version` garante isso; uma tag criada à mão e diferente faz o job `test` falhar.
- O app só aceita versões **maiores** que a instalada (semver: 0.10.0 > 0.9.0). Republicar o mesmo número não chega a ninguém. Para corrigir uma release ruim, publique a próxima versão. O job `draft` recusa uma versão que já foi publicada.
- **Se um build falhar** (ex.: o de Linux), a versão fica como rascunho e ninguém a vê. Em **Actions**, use **Re-run failed jobs**: o rascunho é reaproveitado, e o job repetido só substitui os próprios arquivos.

## Como isso foi verificado

### Verificado na máquina Linux, sem GitHub

- **Núcleo e adaptador** (`npm test`):
  - Estados do aviso e as regras de quando a atualização liga. NSIS no Windows; AppImage só com `APPIMAGE`; `.deb`, dev e macOS desligados.
  - O `NsisUpdater` e o `AppImageUpdater` de verdade contra um servidor local: versão nova, igual e mais antiga; semver; 404; servidor fora do ar; arquivo corrompido; nova tentativa.
  - A troca do AppImage ao fechar, com e sem versão no nome do arquivo.
- **AppImage de ponta a ponta** (`npm run test:e2e:appimage-update`). O script gera dois AppImages reais com a config deste repositório: um "antigo" (versão do `package.json`, apontando para um servidor local) e um "novo" (patch + 1). O teste confere:
  - **"Reiniciar e atualizar":** o antigo baixa a atualização pelo download diferencial (pedidos por intervalo, como no GitHub). Depois ele fecha por inteiro, o arquivo é trocado pelo novo (mesmo hash) e o app reabre a partir do arquivo novo, que se identifica como a versão nova.
  - **Sem clicar:** fechar o app instala a atualização e não reabre nada.
  - **Como o `.deb` instala:** o mesmo app, fora do AppImage, não faz nenhum pedido ao servidor e não mostra aviso.
- **Os dois jobs publicando juntos** (`scripts/release/publish.test.ts`, também no `npm test`):
  - O publicador do electron-builder roda de verdade contra uma API do GitHub de mentira (HTTPS local).
  - Windows e Linux enviam **ao mesmo tempo** para o mesmo rascunho, e nada é substituído nem apagado.
  - Repetir um job troca só os arquivos dele.
  - **Sem** o rascunho criado antes, os dois jobs disputam a criação da release e um falha (422). É por isso que o job `draft` existe.
- **Nomes dos arquivos:** um build real de Linux (AppImage + `.deb`) gerou exatamente os nomes da tabela. O build do Windows no Linux gerou `note-plot-setup-<versão>.exe` e parou no passo que precisa do Wine. Os nomes `.exe.blockmap` e `latest.yml` são os fixos do electron-builder.
- **Os passos em shell do workflow** (criar ou reaproveitar o rascunho, recusar versão já publicada, conferir os seis arquivos) foram rodados com um `gh` de mentira.

### Ainda não testado (precisa do Windows de verdade e do GitHub de verdade)

- O workflow nunca rodou no GitHub Actions: os builds nos runners, o `gh` de verdade e a publicação com o token.
- O build completo do instalador NSIS e a instalação silenciosa da atualização no Windows (reabrindo ou ao fechar).
- O app lendo do GitHub de verdade (e não do servidor local), nos dois sistemas.
- A suíte de testes no Windows (no CI ela só informa, sem reprovar, até ficar verde lá).
- O AppImage com FUSE: aqui ele rodou com `APPIMAGE_EXTRACT_AND_RUN=1`, porque esta máquina não tem a libfuse2. O atualizador recebe o mesmo `APPIMAGE` nos dois modos.

## Testar a atualização de verdade

Depois de fazer a configuração única:

1. Publique a primeira versão com o atualizador (ex.: `npm version patch` → v0.1.1) e confira os seis arquivos na página de releases.
2. Instale à mão:
   - **Windows:** baixe e rode `note-plot-setup-0.1.1.exe`. Sem assinatura, o SmartScreen avisa: **Mais informações → Executar assim mesmo**.
   - **Linux:** baixe `note-plot-0.1.1.AppImage` para uma pasta sua (ex.: `~/Apps`), rode `chmod +x` nele e abra.
3. Abra o app uma vez e feche.
4. Publique a versão seguinte (v0.1.2).
5. Abra o app instalado e espere uns 10 s. Deve aparecer "Baixando atualização…" e depois "Reiniciar e atualizar".
6. Clique. O app fecha, instala e reabre.
   - **Windows:** confira a versão em **Configurações → Aplicativos**.
   - **Linux:** a pasta deve ter só `note-plot-0.1.2.AppImage`.
7. Opcional: publique a v0.1.3, deixe baixar e **feche** o app sem clicar. Ao abrir de novo, ele deve estar na 0.1.3.

Se algo falhar, o log do atualizador fica no console do processo principal (no Linux, rode o AppImage pelo terminal para ver). O download fica em `%LOCALAPPDATA%\note-plot-updater` no Windows e em `~/.cache/note-plot-updater` no Linux.

## Cuidados

- **Tudo no repositório público é público.** Qualquer um baixa os instaladores. Eles levam só o código compilado (`out/`), o `package.json` e as dependências de produção. Não levam o código-fonte, `.models/`, tokens nem mapas de código. O modelo de embeddings é baixado no primeiro uso. Não coloque segredos em variáveis `VITE_*`/`MAIN_VITE_*`, que vão compiladas para dentro do app.
- **Limite do GitHub.** O app consulta as páginas públicas de releases (`github.com/.../releases/latest` e o feed `.atom`), não a API. Mesmo assim, as buscas são poucas: uma ao abrir e uma a cada 6 h.
- **Rascunho com mais de 2 h.** O electron-builder não envia arquivos para uma release **publicada** há mais de 2 h, e só avisa no log. Com o fluxo de rascunho isso não acontece, porque a publicação é o último passo. Mas não publique o rascunho à mão antes de os dois builds terminarem.
- **Assinatura de código (opcional, Windows).** Sem certificado, as atualizações funcionam normalmente, mas o SmartScreen avisa na primeira instalação. Se um dia comprar um certificado:
  - Adicione os segredos `CSC_LINK` e `CSC_KEY_PASSWORD` e passe-os ao job `windows`.
  - O electron-builder passa a gravar o nome do editor no `app-update.yml`, e o app então recusa atualizações sem a mesma assinatura. A partir daí, toda release precisa ser assinada.
- **Token vencido.** Os jobs falham com 401/403. Gere um novo token (passo 2) e troque o segredo.
- **`HTTP 403: Resource not accessible by personal access token`** no job `draft`: o token não pode criar releases em `rayterion/note-plot-releases`. Abra o token em <https://github.com/settings/personal-access-tokens> e confira:
  - **Repository access:** _Only select repositories_ com `note-plot-releases`.
  - **Contents:** _Read and write_. Ao adicionar a permissão, ela vem como _Read-only_.
  - Se `rayterion` for uma organização que aprova tokens, o token não pode estar pendente de aprovação.

  Mudar as permissões não troca o valor do token, então o segredo continua valendo. Depois, em **Actions**, use **Re-run failed jobs**.

## Variáveis de ambiente

| Variável                     | Efeito                                                                                                                      |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `NOTE_PLOT_UPDATES=off`      | desliga a atualização automática (também no app instalado)                                                                  |
| `NOTE_PLOT_UPDATE_URL=<url>` | só fora do app instalado: procura versões num servidor próprio (`latest.yml` + instalador). Usada pelo e2e `update.spec.ts` |
| `APPIMAGE`                   | definida pelo próprio AppImage; é o que liga a atualização no Linux                                                         |
