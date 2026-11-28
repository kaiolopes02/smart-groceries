# ADR-012 — Uma família por usuário

**Contexto:** permitir várias famílias por conta exige seletor de contexto e aumenta o risco de
autorização errada.

**Decisão:** cada usuário pertence a no máximo uma família, registrada em
`users/{uid}.householdId`. Aceitar convite com vínculo existente retorna 409. Para trocar, é
preciso sair antes.

**Consequências:**

- Autorização simples: um vínculo, um escopo.
- Sem parâmetro de família na API; nada a validar contra o cliente.
- Mudança de família é explícita e auditada.
- Famílias compartilhadas continuam suportadas para vários usuários.

**Alternativas descartadas:** múltiplas famílias com cabeçalho de contexto (mais superfície de
IDOR).
