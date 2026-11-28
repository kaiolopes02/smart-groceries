# ADR-003 — Angular standalone com signals e OnPush

**Contexto:** o frontend precisa ser leve, instalável e acessível, sem estado global pesado.

**Decisão:** Angular 21 standalone, roteamento com carregamento tardio por página, `signals`
para estado, componentes `OnPush` (padrão do standalone no Angular moderno), CSS puro com
variáveis.

**Consequências:**

- Sem NgRx e sem biblioteca de UI: menos dependências.
- Estado derivado por `computed`, sem sincronização manual.
- Temas por `data-theme`, cobrindo os 9 temas.
- Testes de unidade opcionais por página; o build é a verificação principal.

**Alternativas descartadas:** Tailwind (mais build e mais markup), biblioteca de componentes
(peso e estilos difíceis de tematizar em 9 variantes).
