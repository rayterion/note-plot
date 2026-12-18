# Note Plot no celular (iPhone)

O celular só **estuda**: mostra os cards da aba Estudos como o Anki, você revela, responde Errei / Difícil / Bom / Fácil, e as respostas voltam para o computador. Sem canvas, sem editar. As decisões e o porquê estão na decisão 71 de [PROJETO.md](PROJETO.md).

**Custo: zero.** Nada de conta da Apple nem de Mac. O servidor roda no plano gratuito da Cloudflare (confira os limites em [developers.cloudflare.com/workers/platform/pricing](https://developers.cloudflare.com/workers/platform/pricing/): um estudante sozinho fica muito abaixo, mas os números são deles e mudam).

## Como funciona

```
 Computador (Note Plot)                 Servidor (Worker + D1)                iPhone (PWA)
 ┌──────────────────────┐   baralho     ┌───────────────────┐   baralho    ┌───────────────────┐
 │ pasta de notas       │ ── cifrado ─▶ │ só texto ilegível │ ── cifrado ─▶│ IndexedDB         │
 │ aba Estudos          │               │                   │              │ mesmo motor FSRS  │
 │                      │ ◀─ revisões ─▶│ revisões (ids,    │◀─ revisões ─▶│ responde offline  │
 └──────────────────────┘               │ hora, nota)       │              └───────────────────┘
                                        └───────────────────┘
```

- O **baralho** (cards, blocos, configurações de estudo) é cifrado no computador com a sua **frase-senha** e só o celular consegue abrir. O servidor nunca vê as notas.
- As **revisões** andam nos dois sentidos e só se acrescentam. Estudar no celular e no computador no mesmo dia dá o mesmo resultado nos dois, sem conflito.
- O celular **funciona sem internet**: responde e guarda; envia quando a rede volta.

## Montar o servidor (uma vez, ~10 minutos)

Tudo roda de dentro desta pasta (nada é instalado fora dela). O `wrangler` já vem nas dependências do projeto.

1. **Conta grátis na Cloudflare:** [dash.cloudflare.com/sign-up](https://dash.cloudflare.com/sign-up). Se pedirem cartão no cadastro, confira na página de preços acima antes de continuar.
2. **Entrar pelo terminal:** `npx wrangler login` (abre o navegador).
3. **Criar o banco:** `npx wrangler d1 create note-plot-sync`. Copie o `database_id` que ele imprime e cole em [server/wrangler.toml](../server/wrangler.toml), no lugar de `COLE-O-ID-AQUI`.
4. **Criar as tabelas:** `npx wrangler d1 execute note-plot-sync --remote --file server/schema.sql --config server/wrangler.toml`
5. **Publicar:** `npm run deploy:server`. No fim ele imprime o endereço, algo como `https://note-plot-sync.SEU-USUARIO.workers.dev`. Esse endereço serve a página do celular **e** a API. Enquanto não houver token (próximo passo), o servidor recusa tudo: é seguro.
6. **Criar o token** (a senha de acesso ao servidor). Gere um aleatório e guarde num gerenciador de senhas:
   ```bash
   node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))"
   npx wrangler secret put TOKEN --config server/wrangler.toml   # cole o token quando pedir
   ```

Para a Cloudflare não receber estatísticas de uso do `wrangler`: `export WRANGLER_SEND_METRICS=false`.

## Ligar o computador

No Note Plot: aba Estudos → **Configurações de estudo** → seção **Sincronizar com o celular**. Cole o endereço, o token e invente uma **frase-senha** (anote junto do token; se perder, não há como recuperar, só configurar de novo). **Ligar**. Daí em diante ele sincroniza sozinho: ao abrir a pasta, a cada 3 minutos e 5 segundos depois de qualquer mudança. **Sincronizar agora** força.

## Ligar o iPhone

1. No **Safari** do iPhone, abra o endereço do servidor.
2. Toque em **Compartilhar** → **Adicionar à Tela de Início** → **Adicionar**. (Precisa ser pelo Safari; o ícone abre o app em tela cheia.)
3. Abra o ícone. O endereço já vem preenchido; digite o **token** e a **frase-senha** e toque em **Conectar**.
4. Pronto: os baralhos (um por bloco de Estudos) aparecem com quantos cards vencem hoje. Toque em um baralho, ou em **Estudar tudo**.

Dica: cole o token e a frase do gerenciador de senhas do iPhone para não digitar.

## Usar

- **Revisar:** toque no card (ou em _Mostrar resposta_) e escolha como foi. O botão mostra quando o card volta ("1 d", "8 d"). **↶** desfaz a última resposta enquanto ela ainda não foi enviada.
- **Atualizar:** o app sincroniza ao abrir, ao voltar para ele, ao terminar uma revisão e a cada 5 minutos. O botão ⟳ força.
- **Ajustes (⚙):** mostra o servidor, o que está esperando para enviar, permite trocar o token/frase e desconectar.

## Limites conhecidos

- **Só estudar:** editar, suspender, adiar e buscar são do computador. Mudou um card lá? Chega ao celular na próxima sincronização, e o histórico de respostas fica.
- **Desfazer** não vale para uma resposta que já foi enviada ao servidor (ela voltaria): no computador o app avisa; no celular o botão fica desativado.
- **As revisões não são cifradas** no servidor (só têm ids, hora e nota). O texto das notas é.
- **Uma pasta por servidor.** Duas pastas diferentes sincronizando no mesmo servidor misturam os baralhos.
- **Tema claro apenas.**
- **iOS e dados do site:** o app instalado na Tela de Início é isento da limpeza de 7 dias do Safari para sites comuns, e o app pede armazenamento persistente. Se o iOS ainda assim limpar os dados, é só conectar de novo: o baralho e o histórico estão no computador e no servidor. Respostas ainda não enviadas nessa hora seriam perdidas; por isso o app envia a cada volta ao primeiro plano.

## Ideias para depois

App de loja (Capacitor, US$ 99/ano da Apple, precisa de Mac ou macOS na nuvem; o código web já serve), tema escuro, link/QR que configura o celular sem digitar o token, importar `.apkg` do Anki, suspender/adiar no celular.

## Para quem mexe no código

| Parte                                       | Onde                                                                                              |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Baralho, cifra, ciclo de sync, cliente HTTP | `src/core/phoneSnapshot.ts`, `seal.ts`, `sync.ts`, `phoneSync.ts`; `src/shared/httpSyncRemote.ts` |
| Servidor                                    | `server/` (`handler.ts`, `d1Store.ts`, `worker.ts`, `wrangler.toml`, `schema.sql`)                |
| App do celular                              | `src/mobile/` (`engine/` sem tela, `ui/` telas, `public/` manifest e service worker)              |
| Seção no computador                         | `src/renderer/src/study/PhoneSyncSection.tsx`, `src/main/session.ts`                              |

```bash
npm run build:mobile      # gera dist-mobile/ (o que o servidor entrega)
npm run dev:mobile        # app do celular com recarga, para mexer na tela
npm test                  # inclui servidor, motor, telas e duas pontas conversando
npm run verify:worker     # roda o Worker no runtime da Cloudflare (workerd + D1 local), sem conta
npm run test:e2e          # inclui e2e/mobile.spec.ts: o PWA no Chrome com tela de iPhone, offline e KaTeX
NOTE_PLOT_MOBILE_SHOTS=/pasta npx playwright test e2e/mobile.spec.ts   # salva prints de cada tela
```

O `e2e/mobile.spec.ts` usa o Google Chrome instalado no sistema (não baixa navegador). Ele **não** substitui testar no iPhone de verdade (Safari tem particularidades): depois de publicar, confira o roteiro curto abaixo.

### Roteiro no iPhone, a cada versão

1. Abrir o ícone: carrega e mostra os baralhos.
2. Modo avião → fechar e abrir o app → ainda abre; responder um card.
3. Desligar o modo avião → ⟳: "para enviar" some.
4. No computador, _Sincronizar agora_: a resposta aparece como revisada.
5. Estudar no computador, voltar ao iPhone: o card sai da fila.
