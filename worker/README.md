# Proxy da Personal AI

Este Worker guarda a chave da API **no servidor** e expõe um único endpoint (`POST /api/chat`) para o front publicado no GitHub Pages. O navegador nunca recebe a chave, não abre abas externas e funciona em qualquer navegador.

O provedor atual é a **Groq** (compatível com Chat Completions). A identidade exibida no app continua sendo apenas “Personal AI”.

## 1. Criar a chave (uma vez)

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

## 3. Apontar o front para o proxy

No GitHub Actions, crie a variável de repositório `VITE_AI_PROXY_URL` com `https://personal-agent-dashboard-ai.kl-santdev.workers.dev/api/chat`. Para build local:

```powershell
$env:VITE_BASE_PATH='/Personal-Agent-Dashboard/'
$env:VITE_AI_PROXY_URL='https://personal-agent-dashboard-ai.kl-santdev.workers.dev/api/chat'
npm run build
```

Sem essa variável, o front usa `/api/chat` (útil em desenvolvimento local com um proxy na mesma origem).

## Contrato

Request:

```json
{ "messages": [{ "role": "system", "content": "..." }, { "role": "user", "content": "..." }] }
```

Response:

```json
{ "content": "resposta em texto" }
```

O Worker limita tamanho, quantidade de mensagens e tempo de resposta, e devolve apenas mensagens de erro genéricas. Para revogar a chave, apague-a no painel da Groq e rode `npx.cmd wrangler secret put GROQ_API_KEY` com a nova.
