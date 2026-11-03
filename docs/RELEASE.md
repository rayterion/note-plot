# Note Plot — Releases e atualização automática (Windows)

O app instalado no Windows se atualiza sozinho. Este guia explica como publicar uma versão nova e a configuração que precisa ser feita uma única vez.

## Como funciona

```
rayterion/note-plot (privado)            rayterion/note-plot-releases (público)
  código + CI                              só releases: instalador, .blockmap, latest.yml
      │                                              ▲                    │
      │ git push da tag v0.1.2                       │ publica            │ lê (sem token)
      ▼                                              │                    ▼
  GitHub Actions ── testes (Ubuntu) ── build NSIS (windows-latest) ─┘   app instalado
```

- **Dois repositórios.** O código fica no repositório privado. O público só guarda as releases, e é dele que o app lê. Assim, nenhum token vai embutido no app.
- **Só a tag publica.** Um push comum na `main` (ou um pull request) só roda os testes ([ci.yml](../.github/workflows/ci.yml)). Uma tag `v*` roda os testes e depois gera e publica o instalador ([release.yml](../.github/workflows/release.yml)).
- **No Windows.** O instalador é gerado num runner `windows-latest`, porque o onnxruntime-node e o sharp têm binários por sistema. A máquina de desenvolvimento (Linux) não gera esse instalador.
- **No app** (`electron-updater`, atrás da interface `Updater` em `src/core/ports.ts`):
  - Procura uma versão nova 10 s depois de abrir a janela e depois a cada 6 h. Nunca atrasa a abertura.
  - Achou uma versão mais nova? Baixa sozinho. O progresso aparece na barra do topo ("Baixando atualização 42%").
  - Quando termina, aparece **"Reiniciar e atualizar"**. O botão salva a nota aberta, instala sem perguntar nada e reabre o app. Se ninguém clicar, a versão é instalada quando o app fecha.
  - Sem rede, ou com o GitHub fora do ar, aparece um aviso discreto, "Falha ao atualizar" (o motivo aparece ao passar o mouse). O app continua normal e tenta de novo na próxima busca.
  - Nada disso roda em `npm run dev`, no Linux ou no macOS.

## Configuração única

Só o dono das contas no GitHub consegue fazer estes passos.

### 1. Primeiro commit no repositório público

O `rayterion/note-plot-releases` está **vazio**. Uma release precisa de uma tag, e uma tag precisa de um commit. Por isso, crie um README:

- No GitHub, abra o repositório e clique em **"creating a new file"** (ou **Add file → Create new file**).
- Nome: `README.md`. Conteúdo, por exemplo: `Instaladores do Note Plot. O código não fica aqui.`
- Clique em **Commit changes** (na branch `main`).

### 2. Token com escrita só no repositório público

O `GITHUB_TOKEN` automático do Actions não escreve em outro repositório. Por isso o CI precisa de um token próprio.

1. GitHub → foto do perfil → **Settings** → **Developer settings** → **Personal access tokens** → **Fine-grained tokens** → **Generate new token**.
2. **Token name:** `note-plot-releases`. **Expiration:** escolha um prazo e anote a data, porque o token precisa ser renovado.
3. **Resource owner:** `rayterion`.
4. **Repository access:** **Only select repositories** → `rayterion/note-plot-releases`. Só esse.
5. **Permissions → Repository permissions → Contents:** **Read and write**. A permissão _Metadata: Read-only_ entra sozinha. Não marque mais nada.
6. **Generate token** e copie o valor (ele só aparece uma vez).

### 3. Segredo no repositório privado

Em `rayterion/note-plot` → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**:

- **Name:** `RELEASES_TOKEN`
- **Secret:** o token do passo 2

Sem ele, o job de release para logo no começo, com a mensagem "Falta o segredo RELEASES_TOKEN".

### 4. Primeira instalação à mão

Versões anteriores à atualização automática não se atualizam sozinhas. Instale a primeira release com o atualizador à mão (veja "Testar a atualização no Windows").

## Publicar uma versão

Na `main`, com tudo commitado:

```bash
git switch main && git pull
npm version patch        # 0.1.0 → 0.1.1: muda o package.json, faz o commit "0.1.1" e cria a tag v0.1.1
git push --follow-tags   # envia o commit e a tag; a tag dispara a release
```

- `npm version minor` (0.1.1 → 0.2.0) e `npm version major` (0.2.0 → 1.0.0) seguem o mesmo caminho.
- Acompanhe em `rayterion/note-plot` → **Actions** → **Release**. Leva alguns minutos: testes, depois o build no Windows.
- No fim, `https://github.com/rayterion/note-plot-releases/releases` mostra a versão nova com três arquivos: `note-plot-setup-<versão>.exe`, `note-plot-setup-<versão>.exe.blockmap` e `latest.yml`. O instalador também fica nos artefatos do job por 14 dias.
- Os apps instalados percebem a versão nova na próxima abertura (ou em até 6 h, se já estiverem abertos).

**Regras:**

- A tag precisa bater com o `package.json`. O `npm version` garante isso; uma tag criada à mão e diferente faz o job falhar.
- O app só aceita versões **maiores** que a instalada (semver: 0.10.0 > 0.9.0). Republicar o mesmo número não chega a ninguém. Para corrigir uma release ruim, publique a próxima versão.
- A release é publicada direto, sem rascunho: o app não enxerga rascunhos.

## Testar a atualização no Windows

Isto ainda não foi feito: precisa de um Windows de verdade e das releases de verdade no GitHub.

1. Publique a primeira versão com o atualizador (ex.: `npm version patch` → v0.1.1).
2. No Windows, baixe `note-plot-setup-0.1.1.exe` da página de releases e instale. Sem assinatura, o SmartScreen avisa: **Mais informações → Executar assim mesmo**.
3. Abra o app uma vez e feche.
4. Publique a versão seguinte (v0.1.2).
5. Abra o app instalado e espere uns 10 s. Deve aparecer "Baixando atualização…" e depois "Reiniciar e atualizar".
6. Clique. O app fecha, instala e reabre. Confira a versão em **Configurações → Aplicativos** do Windows, ou pelo nome do instalador baixado.
7. Opcional: publique a v0.1.3, deixe baixar e **feche** o app sem clicar. Ao abrir de novo, ele deve estar na 0.1.3.

Se algo falhar, o log do atualizador fica no console do processo principal. O instalador baixado fica em `%LOCALAPPDATA%\note-plot-updater`.

## Cuidados

- **Tudo no repositório público é público.** Qualquer um baixa o instalador. Ele leva só o código compilado (`out/`), o `package.json` e as dependências de produção. Não leva o código-fonte, `.models/`, tokens nem mapas de código. O modelo de embeddings é baixado no primeiro uso. Não coloque segredos em variáveis `VITE_*`/`MAIN_VITE_*`, que vão compiladas para dentro do app.
- **Limite do GitHub.** O app consulta as páginas públicas de releases (`github.com/.../releases/latest` e o feed `.atom`), não a API. Mesmo assim, as buscas são poucas: uma ao abrir e uma a cada 6 h.
- **Assinatura de código (opcional).** Sem certificado, as atualizações funcionam normalmente, mas o SmartScreen avisa na primeira instalação. Se um dia comprar um certificado:
  - Adicione os segredos `CSC_LINK` e `CSC_KEY_PASSWORD` e passe-os ao passo de build.
  - O electron-builder passa a gravar o nome do editor no `app-update.yml`, e o app então recusa atualizações sem a mesma assinatura. A partir daí, toda release precisa ser assinada.
- **Token vencido.** O job de release falha com 401/403 ao publicar. Gere um novo token (passo 2) e troque o segredo.

## Variáveis de ambiente

| Variável                     | Efeito                                                                                                                      |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `NOTE_PLOT_UPDATES=off`      | desliga a atualização automática (também no app instalado)                                                                  |
| `NOTE_PLOT_UPDATE_URL=<url>` | só fora do app instalado: procura versões num servidor próprio (`latest.yml` + instalador). Usada pelo e2e `update.spec.ts` |
