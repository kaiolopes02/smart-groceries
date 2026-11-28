# ADR-006 — Problem Details (RFC 9457) para erros

**Contexto:** o cliente precisa reagir a erros de forma previsível, e erros não podem vazar
detalhe interno.

**Decisão:** todas as respostas de erro usam `application/problem+json` com `title` como código
estável, `status` e `detail` em português. Campos inválidos vão em `errors`.

**Consequências:**

- Cliente distingue conflito de versão, nome duplicado, limite e validação.
- `Exception` inesperada vira 500 genérico, com log no servidor.
- Sem stack trace e sem mensagem de exceção para o cliente.
