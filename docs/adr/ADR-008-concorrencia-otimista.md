# ADR-008 — Concorrência otimista com `version`

**Contexto:** duas pessoas podem editar o mesmo item. Sobrescrever em silêncio perde dados.

**Decisão:** cada item tem `version`, incrementada em toda alteração. `PATCH` exige a versão
conhecida. Divergência retorna 409 `version_conflict`.

**Consequências:**

- Cliente recarrega e reaplica.
- `PATCH` sem `version` retorna 400 `version_required`.
- Ações em lote incrementam a versão de cada item.
- O cliente não precisa de bloqueio.

**Alternativas descartadas:** last-write-wins (perda silenciosa), CRDT (complexidade
desnecessária para listas pequenas).
