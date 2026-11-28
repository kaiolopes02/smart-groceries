# ADR-009 — Convites por token com hash e limite de uso

**Contexto:** convidar alguém não deve exigir e-mail nem revelar quem já está na família.

**Decisão:** o proprietário gera um token aleatório de 32 bytes (Base64 URL-safe). O banco guarda
apenas SHA-256 do token. O convite expira em 24 h e vale até 5 usos. Ao esgotar, o documento é
removido.

**Consequências:**

- Vazamento do banco não entrega convites utilizáveis.
- O link só existe no momento da criação.
- Sem envio de e-mail pelo produto; o proprietário compartilha o link.
- TTL remove convites expirados.

**Alternativas descartadas:** convite por e-mail (dependência de envio), código curto (força
bruta viável).
