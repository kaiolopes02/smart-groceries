# ADR-004 — Firebase Authentication como provedor de identidade

**Contexto:** é preciso login por e-mail/senha e Google sem construir fluxo de senha, verificação
de e-mail, redefinição e revogação.

**Decisão:** Firebase Authentication no cliente; o backend valida o ID token com o Admin SDK,
incluindo verificação de revogação.

**Consequências:**

- Sem senha no banco da aplicação.
- Confirmação e redefinição de e-mail por conta do provedor.
- E-mail não é armazenado no banco da aplicação.
- Dependência de terceiro para autenticação.

**Alternativas descartadas:** autenticação própria (superfície de ataque grande), Keycloak
(operação extra sem ganho para o tamanho do produto).
