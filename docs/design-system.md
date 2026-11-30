# Personal OS — Design System (v1)

Este documento define a base visual/técnica do Personal OS. O objetivo é manter consistência Dark Luxury/editorial com implementação pragmática em CSS tokens.

## 1. Princípios
- **Dark Luxury / editorial**: superfícies profundas, contraste controlado, acentos contidos.
- **Clareza funcional**: hierarquia forte, ruído visual baixo, foco no conteúdo.
- **Consistência por tokens**: cores, espaçamento, raio, sombra e motion vêm de `src/styles/tokens.css`.
- **Respeito ao contexto**: tema, fonte e acento podem ser personalizados; `prefers-reduced-motion` reduz animações.

## 2. Tokens

### Cor (tema)
Definidos por `[data-theme='...']` em `src/styles/tokens.css`.
- Base: `--bg`, `--bg-soft`, `--surface`, `--surface-raised`, `--surface-hover`
- Vidro/borda: `--glass`, `--glass-strong`, `--border`, `--border-strong`
- Texto: `--text`, `--text-secondary`, `--text-tertiary`
- Acento: `--accent`, `--accent-hover`, `--accent-contrast`, `--accent-tint`
- Feedback: `--success`, `--warning`, `--danger`
- Profundidade: `--shadow-1/2/3`, `--overlay-base`

### Acento global e por área
- Global: `:root[data-accent='...']` (atributo no `<html>`).
- Por área: `data-accent` em contêineres (`main.content-scroll`, wrapper do AI panel). Seletores `[data-accent='...']` em `tokens.css` permitem override local.
- Áreas suportadas: dashboard, pages, routines, agenda, goals, habits, projects, databases, finance, media, settings, ai.

### Tipografia
- Família via `:root[data-font='...']`: system, inter, manrope, dm-sans, serif (Lora).
- Mono: `--font-mono`.
- Escala prática: títulos 28–38px, seção 15px, corpo 13–14px, meta 11–12px.

### Espaçamento
`--space-1..9` (4px base até 56px). Usar tokens, evitar valores mágicos.

### Raio
`--radius-xs/sm/md/lg/xl/pill`.

### Motion
- Durações: `--dur-fast`, `--dur`, `--dur-slow`, `--dur-slower`.
- Easing: `--ease-out`, `--ease-in-out`, `--ease-soft`, `--ease-spring`.
- Keyframes compartilhadas em `global.css`: `view-fade-in`, `fade-up`, `pop-in`, `sheen`, `float-soft`.
- Entradas de views, sidebar, widgets, cards e painel da IA usam transições curtas com leve deslocamento/blur; hover usa elevação sutil e molas controladas.
- Animações devem degradar com `@media (prefers-reduced-motion: reduce)` (override global em `global.css`).

## 3. Componentes base
- **Botões**: `.button` variantes primary/secondary/ghost/danger em `ui.css`.
- **Campos**: `.field`, `.field-input`, segmented controls.
- **Cards/Widgets**: `.widget`, `.module-card`, fundo glass, borda sutil, raio md/lg.
- **Listas**: `.module-list`, `.module-row`, `.item-list`.
- **Status**: `.status-pill` com variantes active/done/paused.
- **Empty states**: componente `EmptyState`.

## 4. Layout
- Shell: sidebar + topbar + content scroll + mobile nav (`layout.css`).
- Dashboard: grid de widgets com tamanhos `sm/md/wide`, presets e layouts salvos.
- Módulos: padrão `module-view` com header, summary, form card e list/card section.

## 5. Diretrizes de uso
1. Não hardcode cor fora de casos especiais; prefira tokens.
2. Novos módulos devem reutilizar `.module-*` antes de criar CSS novo.
3. Estados vazios devem ser reais e úteis, nunca "falso positivo".
4. Acento por área é opcional; fallback sempre para acento global.
5. Persistência local/backup deve incluir qualquer novo dado do módulo.

## 6. Limitações conhecidas
- Grid do dashboard suporta reorder/tamanho/visibilidade/presets/layouts salvos, mas **não** é um grid 2D livre com drag/resize arbitrário por célula.
- "Bases de dados" é um módulo leve (tabela com colunas/linhas tipadas), não um banco relacional completo.
- Mídia suporta links e embeds públicos (YouTube/Spotify) sem segredos; integrações OAuth completas de streaming exigem backend/proxy e decisões de ToS.
