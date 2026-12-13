# ADR-017 — Exclusão de conta com retry no servidor

**Contexto:** a exclusão era síncrona. Se qualquer etapa falhasse (Firestore ou Firebase Auth), o
tombstone ficava e o uid continuava bloqueado. A conclusão dependia de o usuário abrir o app e
repetir o `DELETE`. Isso deixava dados pessoais pendentes por tempo indeterminado.

**Decisão:** `deletions/{uid}` passa a ser um job persistente com `status`
(`PENDING|RUNNING|DONE`), `attempts`, `leaseUntil`, `nextAttemptAt` e `completedAt`.
A requisição tenta uma vez dentro de uma transação que reserva o job; falha agenda retry. Um
`@Scheduled` de 60 s retoma jobs vencidos com lease transacional e backoff de 1 min, 5 min, 30 min,
2 h e 12 h. Não há desistência: uma falha persistente continua sendo tentada a cada 12 h e logada,
para não deixar dados pessoais parados sem sinal. O scheduler usa pool próprio (4 threads) para a
cascata não atrasar o SSE nem a limpeza do rate limit.

**Consequências:**

- A exclusão termina sem o app aberto e sem ação do usuário.
- O tombstone só é removido após `DONE` e o vencimento de 30 dias; exclusão incompleta não some.
- Tombstone legado sem `status` é executado de novo antes de ser liberado.
- O retry verifica se o uid ainda é membro antes de mexer na família. Sem isso, uma falha após a
  transferência de propriedade poderia apagar a família do herdeiro.
- Se o uid é o dono mas o documento de membro sumiu, a árvore é apagada como antes.
- Continua havendo janela em que o uid está bloqueado, mas agora ela é finita e observável.
- Sem mudança de tela, contrato HTTP ou login.
