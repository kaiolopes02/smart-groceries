# ADR-010 — Verificador de token de teste

**Contexto:** testes de integração precisam de identidades distintas sem criar usuários reais no
Firebase.

**Decisão:** a interface `TokenVerifier` tem duas implementações, escolhidas por
`app.auth.mode`:

- `firebase` (padrão): valida o ID token com o Admin SDK.
- `test`: aceita `Bearer <uid>`; o sufixo `|unverified` simula e-mail não verificado.

A implementação de teste é carregada só com `app.auth.mode=test` e o perfil de teste define esse
modo.

**Consequências:**

- Testes exercitam o filtro, a autorização e o Firestore reais.
- Produção nunca carrega o verificador de teste.
- O perfil de teste não pode vazar para produção: `application.yml` usa `firebase` por padrão.
