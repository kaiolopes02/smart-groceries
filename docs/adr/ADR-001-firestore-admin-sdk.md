# ADR-001 — Firestore via Admin SDK, cliente sem acesso

**Contexto:** a lista é compartilhada por família e precisa de tempo real. Firestore é a
escolha de banco, mas expor o SDK de banco ao cliente transfere autorização para regras.

**Decisão:** todo acesso ao Firestore passa pelo backend Java com o Admin SDK. O cliente Angular
não inclui SDK de banco. As regras do Firestore negam todo acesso de cliente.

**Consequências:**

- Um único ponto de autorização e auditoria.
- Regras `deny-all` simples de verificar.
- O tempo real é implementado por SSE no backend, não por listeners do cliente.
- O backend é o gargalo de leitura; cache no cliente alivia.

**Alternativas descartadas:** regras de segurança por família com SDK web (mais superfície de
erro e difícil de auditar); banco relacional (exigiria outro provedor).
