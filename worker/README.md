# Proxy da Personal AI + Spotify

Este Worker guarda as credenciais **no servidor** e expõe o endpoint de IA (`POST /api/chat`) e os endpoints do Spotify (`/api/spotify/*`) para o front publicado no GitHub Pages. O navegador nunca recebe chaves, Client ID/Secret nem tokens do Spotify; recebe apenas o estado da reprodução e respostas de comando.

O provedor da IA é a **Groq** (compatível com Chat Completions). A identidade exibida no app continua sendo apenas “Personal AI”.

> **Nunca cole segredos no chat, no repositório, em `.env` com prefixo `VITE_` nem em `public/`.** Qualquer valor com `VITE_` é incluído no bundle público. Secrets só entram no Worker via `wrangler secret put`. O Client ID é público por definição do OAuth e aparece apenas na URL de autorização do Spotify; o Client secret e os tokens nunca saem do Worker.

## 1. Criar a chave da IA (uma vez)

1. Acesse https://console.groq.com/keys e entre com sua conta Google/GitHub.
2. Clique em **Create API Key**, dê um nome (por exemplo, `personal-os`) e copie o valor. Ele aparece apenas uma vez.
3. Não coloque a chave no chat, no repositório, em `.env` com `VITE_` nem em `public/`.

A chave vai para o Worker como secret, nunca para o bundle do Pages.

## 2. Configurar o Worker

O Worker `personal-agent-dashboard-ai` já está publicado na conta Cloudflare logada, em `https://personal-agent-dashboard-ai.kl-santdev.workers.dev`. Falta somente a chave:

```powershell
cd "C:\Users\Noir\Desktop\Personal Dashbord\worker"
npx.cmd wrangler secret put GROQ_API_KEY   # cole a chave no prompt oculto
```

Para publicar de novo ou trocar o modelo:

```powershell
npx.cmd wrangler deploy
```

O modelo vem de `AI_MODEL` em `wrangler.toml` (padrão `openai/gpt-oss-20b`). Para mais qualidade, troque para `openai/gpt-oss-120b` e rode `npx.cmd wrangler deploy`. O endereço do provedor pode ser sobreposto por `AI_BASE_URL`, mas o padrão já é `https://api.groq.com/openai/v1/chat/completions`.

Recomendado: descomente `ALLOWED_ORIGIN` em `wrangler.toml` com `https://hattznsfw.github.io` e rode `npx.cmd wrangler deploy` para impedir que outros sites usem seu proxy.

## 3. Configurar o Spotify (segredos apenas no servidor)

1. Abra https://developer.spotify.com/dashboard, crie/selecione um app e clique em **Edit Settings**.
2. Em **Redirect URIs**, cadastre exatamente a URL de callback (sem-barra extra, mesma caixa):
   `https://personal-agent-dashboard-ai.kl-santdev.workers.dev/api/spotify/callback`
   Para outro deploy, use `https://SEU-WORKER.workers.dev/api/spotify/callback` e ajuste `SPOTIFY_REDIRECT_URI` em `wrangler.toml`.
3. Copie **Client ID** e **Client secret** do Dashboard.
4. Cadastre todos os valores como secrets do Worker (o prompt é oculto e o valor nunca aparece no repositório):

```powershell
cd "C:\Users\Noir\Desktop\Personal Dashbord\worker"
npx.cmd wrangler secret put SPOTIFY_CLIENT_ID
npx.cmd wrangler secret put SPOTIFY_CLIENT_SECRET
npx.cmd wrangler secret put SPOTIFY_COOKIE_SECRET   # valor aleatório longo, 32+ caracteres
```

`SPOTIFY_COOKIE_SECRET` é a chave local usada para derivar a chave AES-GCM dos cookies. Gere algo como `openssl rand -base64 32`; **não** reutilize a chave da Groq. Se ela mudar, as sessões existentes são invalidadas (o usuário só precisa reconectar).

`SPOTIFY_REDIRECT_URI` **não** é segredo e fica em `[vars]` no `wrangler.toml` (veja `wrangler.toml.example`). Depois de alterar vars ou secrets, rode `npx.cmd wrangler deploy`.

Não é necessário criar KV: state e sessão vivem em cookies HttpOnly criptografados.

## Vários usuários

A configuração do serviço é compartilhada, mas as contas não: cada pessoa clica em conectar e autoriza a própria conta do Spotify. A sessão de cada um fica apenas em um cookie HttpOnly criptografado no navegador dessa pessoa; o Worker não guarda tokens nem cria perfis centrais. Duas pessoas usando navegadores diferentes não compartilham conta nem reprodução.

No mesmo navegador, a conexão mais recente é a ativa. Use **Trocar conta** no widget Música para encerrar a sessão atual e autorizar outra conta. Limpar os cookies do site ou usar outro navegador também desconecta.

## 4. Apontar o front para o proxy

No GitHub Actions, crie a variável de repositório `VITE_AI_PROXY_URL` com `https://personal-agent-dashboard-ai.kl-santdev.workers.dev/api/chat`. Para build local:

```powershell
$env:VITE_BASE_PATH='/Personal-Agent-Dashboard/'
$env:VITE_AI_PROXY_URL='https://personal-agent-dashboard-ai.kl-santdev.workers.dev/api/chat'
npm run build
```

Sem essa variável, o front usa `/api/chat` (útil em desenvolvimento local com um proxy na mesma origem).

Para as chamadas autenticadas do Spotify, o front deve usar `credentials: 'include'` no `fetch` e chamar a base do Worker (por exemplo, `https://personal-agent-dashboard-ai.kl-santdev.workers.dev`). O Worker responde CORS com `Access-Control-Allow-Credentials: true` e uma origem explícita de `ALLOWED_ORIGIN` (nunca `*`); origens não liberadas recebem `Access-Control-Allow-Origin: null` e nenhum header de credenciais. A mesma regra vale para `/api/chat`, que mantém os demais comportamentos (inclusive o limite de mensagens e o tempo de resposta). Além das origens configuradas, `http://127.0.0.1:5173` é aceita para dev local.

## Contrato da IA

Request para `POST /api/chat`:

```json
{ "messages": [{ "role": "system", "content": "..." }, { "role": "user", "content": "..." }] }
```

Response:

```json
{ "content": "resposta em texto" }
```

O Worker limita tamanho, quantidade de mensagens e tempo de resposta, e devolve apenas mensagens de erro genéricas. Para revogar a chave, apague-a no painel da Groq e rode `npx.cmd wrangler secret put GROQ_API_KEY` com a nova.

## Contrato do Spotify

Todos os endpoints aceitam CORS com credenciais; todas as respostas são `Cache-Control: no-store`. Nenhum token, Client ID ou Client secret aparece em JSON, redirect ou log.

| Método | Endpoint | Resposta |
| --- | --- | --- |
| `GET` | `/api/spotify/status` | `{ configured: boolean, connected: boolean, premiumHint?: boolean }`. `premiumHint` é apenas uma dica para a UI: controlar a reprodução exige Premium e dispositivo ativo. |
| `GET` | `/api/spotify/login?origin=<origem permitida>` | `302` para o Spotify (`user-read-currently-playing user-read-playback-state user-modify-playback-state`). O `state` anti-CSRF e a origem ficam em cookie `HttpOnly; Secure; SameSite=Lax` por 10 min. Origem fora da lista → `400 { error: 'invalid_origin' }`. |
| `GET` | `/api/spotify/callback` | Troca o `code` por tokens, grava cookie de sessão criptografado e redireciona para a origem autorizada com `?spotify=connected`. Falha redireciona com `?spotify=error`, sem detalhes sensíveis. |
| `GET` | `/api/spotify/me/player` | `{ playing, track: { name, artists, album, imageUrl, durationMs, progressMs, uri, id } | null, device, volume }`. Nada tocando → `{ playing: false, track: null, device: null, volume: null }`. Sem sessão → `401 { error: 'not_connected' }`. |
| `POST` | `/api/spotify/player` | Body `{ action: 'play'|'pause'|'next'|'previous'|'playUri'|'volume', uri?, volume? }`. `uri` obrigatório em `playUri` e limitado a `spotify:track:`/`spotify:album:`/`spotify:playlist:` com ID de 22 caracteres; `volume` é inteiro de 0 a 100 em `volume`. Sucesso → `{ ok: true }`; falhas → `{ error: 'no_active_device'|'unauthorized'|'failed' }`. |
| `POST` | `/api/spotify/logout` | Limpa os cookies e devolve `{ ok: true }`. |
| `GET` | `/api/spotify/search?q=...&limit=...` | `{ items: [{ name, artists, album, uri, imageUrl }] }`. Busca apenas faixas; `q` até 100 caracteres e `limit` de 1 a 10 (padrão 5). |

A API oficial não informa quando um anúncio começa, então não há como silenciá-lo automaticamente pelo Worker. O widget oferece um botão de silêncio manual por 30 segundos que zera o volume do dispositivo ativo e restaura o valor anterior; como qualquer controle de reprodução, exige Premium e dispositivo ativo.

Exemplo de uso no front:

```ts
const base = 'https://personal-agent-dashboard-ai.kl-santdev.workers.dev'
await fetch(`${base}/api/spotify/login?origin=${encodeURIComponent(location.origin)}`, {
  credentials: 'include',
})
const response = await fetch(`${base}/api/spotify/me/player`, { credentials: 'include' })
```

Para testar localmente, use HTTPS (por exemplo, um túnel do `wrangler dev`) ou um navegador que trate `localhost` como origem segura; cookies `Secure` podem não ser gravados em HTTP puro.

O cookie de sessão é `HttpOnly; Secure; SameSite=None` (necessário porque o front está em outra origem) com validade de 30 dias e renovação proativa via `refresh_token` quando faltam menos de 2 minutos para expirar. Não há retry de comandos: uma falha nunca repete `play`, `pause`, `next` etc. Quando o Spotify não está configurado, `/api/chat` continua funcionando e os endpoints do Spotify respondem `{ error: 'not_configured' }` com status `503`.

## Validação local (sem deploy)

```powershell
npx.cmd tsc -p tsconfig.worker.json --noEmit
npm.cmd run lint
```
