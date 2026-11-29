# Modelo de ameaças

Método: STRIDE sobre os fluxos de autenticação, autorização, dados e tempo real. Cada ameaça
tem mitigação e risco residual.

## Ativos

1. Conteúdo da lista e do histórico de uma família.
2. Identidade da conta e vínculo com a família.
3. Convites (capacidade de entrar em uma família).
4. Trilha de auditoria.
5. Disponibilidade do serviço.

## Fronteiras de confiança

- Navegador do usuário → API (Bearer token).
- API → Firestore (Admin SDK, credencial de serviço).
- Navegador → Firebase Auth (SDK público).
- Operador → conta de serviço.

## STRIDE

### Spoofing

| Ameaça | Mitigação | Residual |
| --- | --- | --- |
| Token forjado | Verificação de assinatura e revogação pelo Admin SDK | Depende da chave do Firebase |
| Token roubado | HTTPS obrigatório, sem token em URL, expiração curta | XSS no cliente ou dispositivo comprometido |
| Conta anônima descartável | Uma sessão por navegador; limites por uid | Criação ilimitada de contas (S-008) |
| Replay de convite | Convite guardado como hash, expira em 24 h, limite de usos | Link vazado por quem foi convidado |

### Tampering

| Ameaça | Mitigação | Residual |
| --- | --- | --- |
| Alterar item de outra família | Vínculo lido do servidor; item resolvido dentro da família | Nenhum caminho conhecido |
| Alterar papel no cliente | Papel lido do documento de membro | Nenhum caminho conhecido |
| Corrida em edição | `version` obrigatória, transação e 409 | Cliente precisa recarregar |
| Mass assignment | `fail-on-unknown-properties` e DTOs fechados | Nenhum caminho conhecido |
| Dinheiro com float | Inteiros em centavos e milésimos | Arredondamento documentado |

### Repudiation

| Ameaça | Mitigação | Residual |
| --- | --- | --- |
| Negar ação | Auditoria pseudonimizada com evento, recurso e resultado | Sem assinatura por usuário |
| Apagar rastro | Auditoria separada dos dados da família | Operador com acesso ao projeto |

### Information disclosure

| Ameaça | Mitigação | Residual |
| --- | --- | --- |
| Cliente ler Firestore direto | Regras `deny-all`; sem SDK de banco no cliente | Chave de serviço comprometida |
| IDOR | Resolução pelo token; 404 para recurso alheio | Nenhum caminho conhecido |
| Vazamento em erro | Problem Details sem stack trace nem detalhe interno | Logs do servidor |
| Dados de terceiros na exportação | Exportação exclui uid e dados de outros membros | Nenhum caminho conhecido |
| E-mail exposto | E-mail só no Firebase Auth; auditoria usa hash com sal | Firebase Auth é terceiro |

### Denial of service

| Ameaça | Mitigação | Residual |
| --- | --- | --- |
| Rajada de requisições | Limite por minuto, por usuário e por rota | Limite em memória, uma instância |
| Lista gigante | Limite de itens e de favoritos | Ajustável por configuração |
| SSE segurando conexões | Heartbeat e limite de conexões do provedor | Plano gratuito tem limite baixo |
| Exportação custosa | Limite específico mais baixo | Exportação grande consome CPU |

### Elevation of privilege

| Ameaça | Mitigação | Residual |
| --- | --- | --- |
| Membro executar ação de dono | `requireOwner` em todas as rotas de administração | Nenhum caminho conhecido |
| Entrar em duas famílias | `householdId` único; conflito 409 | Nenhum caminho conhecido |
| Escrita sem e-mail verificado | `currentForWrite`, ligado por `APP_REQUIRE_EMAIL_VERIFIED=true` (desligado por padrão) | Sem a trava, conta é identificada pelo uid |

## Ameaças específicas do cliente

| Ameaça | Mitigação | Residual |
| --- | --- | --- |
| XSS | Angular escapa por padrão; CSP `default-src 'none'` na API; sem `innerHTML` | Dependência de terceiro comprometida |
| CSRF | Sem cookie de sessão; Bearer explícito | Nenhum caminho conhecido |
| Clickjacking | `frame-ancestors 'none'`, `X-Frame-Options: DENY` | Nenhum caminho conhecido |
| Token em URL de SSE | SSE via `fetch` com header | Logs de proxy não veem o token |
| Cache de dados privados | Service worker não cacheia `/api/**` | Cache do navegador do usuário |

## Riscos aceitos

- S-001: chave de conta de serviço em pasta sincronizada. Ver `docs/ISSUES_SEGURANCA.md`.
- S-008: criação ilimitada de sessões anônimas.
- S-009: perda de dados ao limpar o navegador.
- Tempo real é melhor esforço no plano gratuito (ADR-011).
- Limite de requisições em memória (uma instância).
