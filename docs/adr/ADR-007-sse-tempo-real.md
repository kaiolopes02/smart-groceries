# ADR-007 — Tempo real por SSE, não WebSocket

**Contexto:** duas pessoas na mesma família precisam ver a lista atualizada. O tráfego é
unidirecional (servidor → cliente) e de baixa frequência.

**Decisão:** Server-Sent Events em `GET /api/events`, uma conexão por família. O cliente consome
com `fetch` e streaming, porque `EventSource` não permite cabeçalho `Authorization`.

**Consequências:**

- Token nunca vai na URL; fica no header, fora de logs de proxy.
- SSE atravessa proxy HTTP comum com heartbeat.
- Reconexão manual com `Last-Event-ID` e backoff.
- Sem canal bidirecional; mutações continuam por HTTP normal.

**Alternativas descartadas:** WebSocket (complexidade e estado de conexão sem ganho),
listeners do Firestore no cliente (contradiz ADR-001).
