# Segurança

Referência: OWASP ASVS 2.0, nível 2, aplicado ao que o produto oferece. Este documento
descreve controles implementados, verificações e limites. Não existe afirmação de segurança
absoluta.

## Autenticação

- Bearer ID token do Firebase em toda rota, exceto `GET /api/health`.
- Verificação de assinatura e de revogação (`verifyIdToken(token, true)`).
- Sessão stateless; nenhum cookie de autenticação.
- O cliente usa `signInAnonymously`; não há cadastro, senha ou e-mail.
- Trava de escrita sem `email_verified` existe, mas é opcional e desligada por padrão
  (`APP_REQUIRE_EMAIL_VERIFIED=true` liga). Não há fluxo no cliente para verificar e-mail.
- Mensagens de erro de login no cliente são genéricas e não revelam existência de conta.

## Autorização

- O vínculo com a família vem de `users/{uid}.householdId`, gravado pelo servidor.
- O papel vem de `households/{hid}/members/{uid}.role`.
- Nenhum identificador de família ou papel é aceito do cliente para autorização.
- Ações de administração passam por `requireOwner`.
- Recurso de outra família responde 404, não 403, para não revelar existência.
- Testes automatizados cobrem: sem token, token inválido, e-mail não verificado (com a trava
  ligada), outra família, membro tentando ação de dono.

## Entrada e saída

- DTOs fechados com Bean Validation.
- `fail-on-unknown-properties: true` rejeita campos extras, incluindo tentativas de mass
  assignment (`householdId`, `role`).
- Normalização de texto NFC, remoção de caracteres de controle e colapso de espaços.
- Unicidade de nome por família, sem diferenciar maiúsculas.
- Erros no formato Problem Details (RFC 9457) sem stack trace.
- `include-message: never` e `include-stacktrace: never`.

## Cabeçalhos

| Cabeçalho | Valor |
| --- | --- |
| `Content-Security-Policy` (API) | `default-src 'none'; frame-ancestors 'none'; base-uri 'none'` |
| `Content-Security-Policy` (documento) | `default-src 'self'`, fonte e imagem locais, `connect-src` só Firebase e a própria origem |
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains` |
| `X-Content-Type-Options` | `nosniff` |
| `X-Frame-Options` | `DENY` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | desativa câmera, microfone, geolocalização, pagamento, USB |

## CORS

- Origens explícitas por variável de ambiente. Sem `*`.
- Cabeçalhos permitidos limitados a `Authorization`, `Content-Type`, `X-Firebase-AppCheck`.
- `Retry-After` exposto para o cliente reagir ao limite.
- No deploy atual frontend e API compartilham a origem, então o CORS não é exercitado; a lista
  continua valendo para desenvolvimento (`localhost:4200`).

## Abuso

- Limite por minuto por usuário: geral, exportação e convites.
- Limite em memória com janela deslizante de 60 s.
- `Retry-After` em 429.
- Limites de quantidade: itens, favoritos, tamanho de texto.

## Dados

- Firestore com regras `deny-all` para clientes; verificado com requisição direta que retorna
  403.
- Cliente não inclui SDK de banco.
- Chave de conta de serviço fora do repositório, em produção.
- Auditoria pseudonimizada com sal; sem e-mail, sem nome.
- Convites guardados como SHA-256; o token em claro só existe no link entregue.
- Exportação de dados restrita ao titular e ao agregado, sem uid de terceiros.

## Privacidade

- Minimização: sem nome completo e sem e-mail no banco da aplicação.
- Retenção com TTL: convites 24 h, compras 12 meses, auditoria 12 meses.
- Aceite de termos e política no primeiro uso, registrado com tipo, versão e data.
- O backend exige o aceite vigente em `/api/**`, exceto nas rotas de privacidade e saúde.
- Revogação permitida apenas para comunicações opcionais; nova versão legal exige novo aceite.
- Eliminação em cascata com transferência de propriedade quando necessário.

## Cadeia de suprimentos

- Dependências fixadas no `pom.xml` e no `package.json`.
- Versões verificadas: Spring Boot 3.5.16, Firebase Admin 9.12.0, Angular 21.2, firebase 13.4.
- CI executa testes e build; falha bloqueia integração.

## Testes executados

- 13 testes unitários de domínio e matemática.
- 19 testes de integração contra o emulador: autorização, ciclo de vida, privacidade.
- Build de produção do Angular.
- Requisição direta ao Firestore do emulador resulta em 403 (regras ativas).
- Fluxo E2E REST: cadastro, criação de família, item, conflito de versão, compra, histórico,
  exportação, 401 sem token, CORS, CSP.

## Limites conhecidos

- Limite de requisições em memória: escalar exige armazenamento compartilhado.
- Sem App Check obrigatório nesta versão.
- Sem prova de posse de dispositivo (WebAuthn).
- Plano gratuito: tempo real e disponibilidade são melhor esforço.
