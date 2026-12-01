# Proxy da Personal AI

O Worker mantém a chave da IA no servidor e expõe apenas o endpoint `POST /api/chat`. O navegador nunca recebe a chave.

## Provedor principal: Groq

A Personal AI usa Groq por padrão quando `GROQ_API_KEY` está configurada. O plano gratuito da Groq tem limites variáveis por modelo e conta; não é ilimitado e pode sofrer alterações.

1. Crie uma chave em https://console.groq.com/keys.
2. No terminal, entre na pasta `worker`.
3. Cadastre a chave como segredo, sem colocá-la em arquivos do projeto:

```powershell
npx.cmd wrangler secret put GROQ_API_KEY
```

O segredo é solicitado de forma oculta e fica somente na Cloudflare.

## Modelos

Os modelos são separados por provedor:

- Groq: `GROQ_MODEL` (padrão: `openai/gpt-oss-20b`)
- OpenAI opcional: `OPENAI_MODEL` (padrão: `gpt-4.1-mini`)

Se as duas chaves estiverem configuradas, o Worker prioriza Groq. OpenAI é apenas uma alternativa opcional; não é necessária para usar a Personal AI.

## Publicar o Worker

O nome esperado é `personal-agent-dashboard-ai`. Confira as variáveis em `wrangler.toml` e publique com:

```powershell
npx.cmd wrangler deploy
```

Nunca versionar `wrangler.toml` local, chaves, tokens ou arquivos `.env`.

## Apontar o frontend

No repositório GitHub, configure a variável de Actions `VITE_AI_PROXY_URL` com a URL pública terminada em `/api/chat`, por exemplo:

```text
https://SEU-WORKER.workers.dev/api/chat
```

## Contrato

Request:

```json
{ "messages": [{ "role": "system", "content": "..." }, { "role": "user", "content": "..." }] }
```

Response:

```json
{ "content": "resposta em texto" }
```

O Worker limita o tamanho e a quantidade de mensagens, define timeout e devolve erros genéricos. Para trocar a chave, cadastre uma nova com `wrangler secret put GROQ_API_KEY` e revogue a antiga no painel da Groq.
