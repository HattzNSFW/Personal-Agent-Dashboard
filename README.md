# Personal OS

Plataforma pessoal local-first: páginas, rotinas, agenda, memória e uma **Personal AI** conversacional. Os dados do workspace ficam no IndexedDB deste navegador; as respostas da IA vêm de um serviço externo acessado por um proxy seguro.

## Executar

```bash
npm install
npm run dev
```

| Comando | Finalidade |
| --- | --- |
| `npm run dev` | Servidor de desenvolvimento |
| `npm run build` | Verificação de tipos + build de produção |
| `npm run preview` | Prévia do build |
| `npm run test` | Testes unitários (Vitest) |
| `npm run typecheck` | Verificação de tipos (app, config e proxy) |
| `npm run lint` | ESLint |

## Arquitetura da IA

A IA é **sempre externa**: não existe agente local, não há fallback e não há controles de chave/modelo/endereço na interface. O navegador conversa apenas com o proxy do próprio app:

```
navegador (GitHub Pages)  →  POST /api/chat  →  proxy (chave no servidor)  →  modelo
```

- A chave principal fica em `GROQ_API_KEY` no servidor (Cloudflare Worker). Ela nunca entra no bundle, no IndexedDB, no backup nem na conversa. A Groq oferece uma cota gratuita com limites variáveis; não é ilimitada.
- O navegador envia só `{ messages }`; o proxy devolve `{ content }`. Nenhuma aba externa é aberta.
- O modelo é definido no servidor (`AI_MODEL`, padrão `gpt-6-luna`). Para trocar, basta alterar a variável no Worker — o front não muda.
- O proxy valida e limita as mensagens, define timeout e devolve erros genéricos.
- O estado da conversa, a memória e o estilo de fala continuam locais e entram no backup. A chave não entra.

O proxy já está publicado em `https://personal-os-ai.kl-santdev.workers.dev`. Falta apenas cadastrar a chave nele:

```powershell
cd worker
npx.cmd wrangler secret put GROQ_API_KEY
```

O prompt pede a chave de forma oculta; ela fica só na Cloudflare e nunca aparece no repositório. Passo a passo completo em [`worker/README.md`](worker/README.md).

A URL pública do proxy vai no build do front:

```powershell
$env:VITE_AI_PROXY_URL='https://personal-os-ai.kl-santdev.workers.dev/api/chat'
npm run build
```

Sem `VITE_AI_PROXY_URL`, o front usa `/api/chat` na mesma origem (útil em desenvolvimento local). **Nunca** coloque a chave em `src/`, `.env` com `VITE_`, `public/` ou qualquer arquivo versionado: no GitHub Pages tudo isso é público.

### Como conseguir a chave Groq

1. Acesse https://console.groq.com/keys.
2. Crie uma chave de API.
3. Cadastre-a no Worker com `npx.cmd wrangler secret put GROQ_API_KEY`.
4. A chave fica apenas na Cloudflare. Não a coloque em `src/`, em variáveis `VITE_*` ou em arquivos versionados.

OpenAI é opcional e pode gerar cobrança. O Personal OS não precisa de uma chave OpenAI para usar a Groq.

## Integração com Spotify

O dashboard inclui o Music Center “Ouvindo agora”. A conexão usa OAuth Authorization Code com PKCE, sem client secret no navegador. O Client ID e o token de renovação ficam salvos localmente neste dispositivo; o token de acesso fica na sessão do navegador. O botão de desconexão apaga as credenciais locais.

1. Crie um app em https://developer.spotify.com/dashboard.
2. Informe o Client ID no Music Center.
3. Copie a Redirect URI exibida no widget e cadastre-a no app Spotify.
4. Clique em **Conectar conta** e autorize as permissões.

O widget mostra faixa, artista, álbum, capa, progresso e dispositivo ativo. Os controles dependem de um dispositivo Spotify ativo e das permissões e condições de plano impostas pelo Spotify. O Personal OS não reproduz áudio diretamente; controla a reprodução no Spotify.

## GitHub Pages

O workflow [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml) publica `dist/` automaticamente a cada push em `main`. Ele calcula sozinho o `VITE_BASE_PATH`: `/` para um site de usuário (`<usuario>.github.io`) e `/<repositorio>/` para um site de projeto.

Para publicar:

1. Crie um repositório vazio no GitHub (sem README/licença) e faça o push da branch `main`.
2. Em **Settings → Pages → Build and deployment**, marque **Source: GitHub Actions**.
3. Em **Settings → Secrets and variables → Actions → Variables**, crie a variável de repositório `VITE_AI_PROXY_URL` com o valor `https://personal-os-ai.kl-santdev.workers.dev/api/chat`.
4. O push seguinte (ou `Run workflow`) dispara o deploy.

A URL do proxy pode ser pública; a chave, não. O `.nojekyll` em `public/` garante que o Pages sirva os arquivos do Vite sem processamento Jekyll.

Para build local de teste em projeto:

```powershell
$env:VITE_BASE_PATH='/<repositorio>/'
$env:VITE_AI_PROXY_URL='https://personal-os-ai.kl-santdev.workers.dev/api/chat'
npm run build
```

## Dados e privacidade

- Páginas, blocos, rotinas, agenda, memória, histórico do chat, preferências e arquivos são gravados no **IndexedDB** deste navegador (Dexie).
- O texto da conversa é enviado ao proxy para gerar a resposta. Se **Permitir leitura de dados** estiver ativo, vai junto um resumo de páginas, tarefas, rotinas, agenda e memória; se estiver desligado, vai só o que você digitou.
- Backups são JSON exportados/restaurados pelo usuário, com validação. Campos de configuração de IA de versões antigas são descartados na restauração, e a chave antiga do IndexedDB é removida na migração.
- Nenhuma alteração no workspace acontece sem você clicar em **Aplicar** na proposta correspondente.

## Agenda, memória e horários livres

- **Agenda**: compromissos com data, início, fim e espaço opcional, edição, cancelamento confirmado e aviso de sobreposição; widget “Agenda de hoje” no dashboard.
- **Horários livres**: janela padrão das 08:00 às 18:00, alterável na Agenda ou pelo chat (“meu expediente é das 9 às 18”). Cálculo em intervalos de 30 minutos descontando compromissos; clicar em um intervalo preenche o formulário.
- **Memória**: lembretes, regras “onde vai cada coisa”, janela de trabalho e estilo de conversa, persistidos no IndexedDB e exibidos no painel da Personal AI.
- **Modo de fala**: em **Personal AI → Ferramentas → Como ela fala**, escolha entre **Amigável** (padrão), **Direto** e **Detalhista**. O estilo entra no prompt da IA; também dá para mudar pedindo no chat (“fale de forma direta”). A troca vira proposta e só vale após confirmação.
- **Chat lateral**: ocupa a lateral inteira. Na primeira abertura, “Apresentar-se” mostra a identidade da Personal AI e os três modos de fala. **Limpar conversa** apaga só as mensagens, com confirmação; memória, estilo e permissões ficam intactos. Há indicador de “pensando” e bloqueio de envio duplo enquanto a resposta vem.

## Arquitetura

```
src/
  components/   UI base, layout (sidebar, topbar, command palette), gráficos e calendário
  data/         Dexie + repositório de persistência e migrações
  features/     onboarding, dashboard, agenda, rotinas, páginas, configurações, IA
  hooks/        hooks de domínio (URLs de assets locais)
  lib/          analytics, templates, presets, setup, backup, agenda, memória, validação de propostas
  services/     contrato do chat, cliente do proxy (sem credenciais)
  state/        contexto do workspace e ações
  styles/       tokens de tema + estilos por área
  types/        modelo de domínio
worker/
  index.ts      proxy da IA (chave apenas no servidor)
```

Temas: `dark`, `light`, `midnight`, `pearl`, `lavender`, `sage`. Todos usam os mesmos tokens CSS e respeitam `prefers-reduced-motion`.

## Implementado nesta etapa

- Personal Setup adaptativo, com pulo de etapas, respostas editáveis e prévia da estrutura gerada por templates.
- Cada espaço gerado recebe um preset editável. Nível de detalhe de 1 a 5 (padrão 3); blocos de exemplo têm selo “Exemplo” e não entram nas estatísticas até serem editados.
- Workspace navegável: sidebar com árvore, favoritos, recentes, subpáginas, drag-and-drop, busca/command palette (`Ctrl/⌘ + K`).
- Dashboard com métricas e gráficos calculados de dados reais em SVG/CSS puros: rosca de tarefas, barras por espaço, atividade em 7 dias e calendário de datas das páginas.
- Blocos de gráfico e calendário editáveis, sempre limitados ao próprio espaço; valores manuais e snapshots de rotina começam zerados.
- Páginas com ícone, título, descrição, propriedades, capas configuráveis, 16 tipos de bloco, prioridades e reordenação.
- Conclusão de checklist copia a tarefa para “Concluídas” e sugere remover o original somente após confirmação.
- Rotinas recorrentes (diárias, semanais ou a cada N dias) com histórico e sequência.
- **Personal AI externa**: chat lateral com histórico persistido, propostas validadas e aplicadas só após aprovação, modos de fala no prompt, indicador de espera, limpeza de conversa e mensagens de erro amigáveis (sem fallback local).
- Persistência local, seis temas, backup/restore e reinício com confirmação.

## Não implementado nesta etapa

- Agente local, fallback offline e troca de chave/modelo/endereço pela interface (decisão de produto: IA externa por padrão).
- Bancos relacionais, fórmulas, múltiplas views e automações.
- Calendário mensal completo com compromissos em blocos.
- Backend de dados, contas e sincronização entre dispositivos (fora do escopo local-first desta etapa).
