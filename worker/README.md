# Proxy da Personal AI

Este Worker guarda a chave da API **no servidor** e expõe um único endpoint (`POST /api/chat`) para o front publicado no GitHub Pages. O navegador nunca recebe a chave, não abre abas externas e funciona em qualquer navegador.

## 1. Criar a chave (uma vez)

1. Entre em https://platform.openai.com/settings/organization/api-keys.
2. Em **Billing**, cadastre um método de pagamento e defina um limite baixo para teste.
3. Clique em **Create new secret key**, nomeie como `personal-os` e copie o valor. Ele aparece apenas uma vez.

A chave vai para o Worker, nunca para o repositório nem para o bundle do Pages.

## 2. Publicar o Worker (Cloudflare)

O Worker `personal-agent-dashboard-ai` está publicado na conta Cloudflare logada, em `https://personal-agent-dashboard-ai.kl-santdev.workers.dev`, usando o segredo `GROQ_API_KEY` já cadastrado. Para trocar a chave:

```powershell
cd worker
npx.cmd wrangler secret put GROQ_API_KEY   # cole a chave no prompt oculto
```

Se preferir voltar ao provedor OpenAI do estado inicial, cadastre `OPENAI_API_KEY` e ajuste `AI_MODEL` para `gpt-6-luna`.

Para publicar de novo ou trocar o modelo:

```powershell
npx.cmd wrangler deploy
```

O modelo vem de `AI_MODEL` em `wrangler.toml` (`openai/gpt-oss-20b` com `GROQ_API_KEY`; `gpt-6-luna` com `OPENAI_API_KEY`). `ALLOWED_ORIGIN` já está configurado com a origem do site para impedir que outros sites usem seu proxy.

## 3. Apontar o front para o proxy

No GitHub Actions, crie a variável de repositório `VITE_AI_PROXY_URL` com `https://personal-agent-dashboard-ai.kl-santdev.workers.dev/api/chat`. Para build local:

```powershell
$env:VITE_BASE_PATH='/<repositorio>/'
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

O Worker limita tamanho, quantidade de mensagens e tempo de resposta, e devolve apenas mensagens de erro genéricas. Para revogar a chave, apague-a no provedor (Groq ou OpenAI) e rode `npx.cmd wrangler secret put GROQ_API_KEY` (ou `OPENAI_API_KEY`) com a nova.
