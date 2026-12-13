# ADR-015 — Cache curto da verificação de token

**Contexto:** `verifyIdToken(token, true)` consulta o Google em toda requisição para conferir
revogação. Isso adiciona latência a cada leitura e transforma qualquer indisponibilidade do
provedor em `401`, que antes recriava a sessão do usuário.

**Decisão:** o backend guarda por 30 segundos o resultado da verificação, indexado pelo hash do
token, mas nunca além da expiração (`exp`) do próprio token. `checkRevoked` continua ligado.
Erros transitórios do provedor viram `503`, nunca `401`; somente token inválido, expirado, revogado,
usuário desabilitado ou inexistente vira `401`.

**Consequências:**

- Revogação e exclusão de conta levam até 30 segundos para valer nas requisições em voo.
- O cliente deixa de confundir indisponibilidade do Google com sessão inválida.
- O cache é em memória, por instância, e é limpo ao encher (10 mil entradas).
- Configurável por `APP_TOKEN_CACHE_SECONDS`; `0` desliga.
