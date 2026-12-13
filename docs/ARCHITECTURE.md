# Arquitetura

## Visão geral

```
┌─────────────────────┐         Bearer ID token         ┌──────────────────────┐
│  Angular PWA        │ ──────────────────────────────► │  Spring Boot 3.5     │
│  standalone, signals│ ◄────────── JSON / SSE ──────── │  Java 21             │
└─────────┬───────────┘                                 └───────────┬──────────┘
          │                                                         │ Admin SDK
          │ login / refresh                                         ▼
          ▼                                              ┌──────────────────────┐
┌─────────────────────┐                                  │  Firestore           │
│  Firebase Auth      │                                  │  southamerica-east1  │
└─────────────────────┘                                  └──────────────────────┘
```

## Componentes

### Backend (`backend/`)

Organizado por domínio, sem camadas cerimoniais:

| Pacote | Responsabilidade |
| --- | --- |
| `security` | Verificação do token, filtro Bearer, usuário atual |
| `config` | Firebase, Spring Security, CORS |
| `web` | Controllers, Problem Details, rate limit |
| `household` | Família, membros, convites, papéis |
| `item` | Lista de compras, concorrência otimista, bulk |
| `favorite` | Favoritos e sincronização com itens |
| `purchase` | Fechamento da compra e histórico |
| `privacy` | Consentimentos, exportação, exclusão |
| `audit` | Trilha pseudonimizada |
| `realtime` | SSE e heartbeat |
| `domain` | Modelos e acesso único ao Firestore |

### Frontend (`frontend/`)

- Angular standalone, `OnPush`, signals.
- Rotas com carregamento tardio por página.
- Guardas: autenticação, presença de família, onboarding.
- Serviços: `AuthService`, `ApiService`, `SessionService`, `RealtimeService`,
  `OfflineService`, `ThemeService`.
- Tema por `data-theme` no `<html>`, com 9 variantes em CSS puro.

### Dados

```
users/{uid}                         perfil mínimo + householdId
households/{hid}                     nome, ownerUid, createdAt
households/{hid}/members/{uid}       papel, joinedAt
households/{hid}/items/{itemId}      item da lista
households/{hid}/names/{nameKey}     índice de unicidade de nome
households/{hid}/favorites/{id}      favorito
households/{hid}/purchases/{id}      compra finalizada (TTL 12 meses)
invites/{sha256(token)}              convite; guarda só o hash (TTL 24h)
devices/{sha256(chave)}              vínculo aparelho → uid (recuperação de sessão)
deletions/{uid}                      tombstone de conta excluída (bloqueia /api/me)
consents/{uid}/records/{id}          consentimento
auditLogs/{id}                       auditoria pseudonimizada (TTL 12 meses)
```

## Fluxos principais

### Autenticação

1. O cliente entra com `signInAnonymously` e obtém um ID token.
2. Cada requisição envia `Authorization: Bearer <token>`.
3. `AuthFilter` valida com `FirebaseTokenVerifier`, que verifica a revogação (cache de 30 s,
   invalidado na hora por `invalidateUid` em revogação e exclusão).
4. O usuário fica no `SecurityContext`. Nenhuma sessão no servidor.
5. Antes de liberar o app, o cliente confere o aceite de `TERMS_OF_USE` e `PRIVACY_POLICY` na
   versão vigente. Sem aceite, o gate bloqueia as rotas do app e só as páginas legais abrem.
6. O backend repete a checagem no `ConsentFilter` para toda rota `/api/`, exceto `/api/privacy/**`
   e `/api/health`; sem aceite, responde `403 consent_required`.
7. No primeiro `GET /api/me`, o backend cria a família "Minha família" e o vínculo `OWNER`.
8. No primeiro boot, o cliente tenta recuperar o uid antigo pelo cookie HttpOnly `sg_device`
   (ADR-016) ou, em clientes antigos, pela chave local. A chave local é apagada depois que o
   cookie devolve um token. Sem vínculo, o cliente segue anônimo e registra a chave.
9. `POST /api/devices/recover` e `/forget` aceitam corpo ou cookie; o cookie é `HttpOnly`,
   `SameSite=Lax` e restrito a `/api/devices`.

### Autorização

- Requisições sem token: 401.
- Escrita com e-mail não verificado: 403 `email_not_verified`, apenas se
  `APP_REQUIRE_EMAIL_VERIFIED=true` (desligado por padrão).
- Vínculo com família lido de `users/{uid}.householdId`; nunca do cliente.
- Ações de proprietário exigem `role == OWNER` no documento de membro.
- Item de outra família: 404, para não revelar existência.

### Lista e totais

- Quantidade em milésimos (`quantityMilli`): `1,5 kg` vira `1500`.
- Preço em centavos (`priceCents`).
- Subtotal = `(priceCents * quantityMilli + 500) / 1000` com divisão inteira.
- `comprado` e `incluidoNoTotal` são campos independentes.
- Toda alteração usa `version` para concorrência otimista.

### Tempo real

- `GET /api/events` mantém uma conexão SSE por família.
- Heartbeat de 20 s para atravessar proxies com idle timeout.
- O cliente usa `fetch` com streaming, então o token vai no header, nunca na URL.
- Reconexão com backoff exponencial e sondagem de 15 s como fallback.

### Exclusão de conta

1. Se o usuário é proprietário com outros membros, a propriedade é transferida.
2. Se for o único membro, a árvore da família é apagada.
3. Consentimentos e perfil são apagados.
4. O usuário do Firebase Auth é removido quando `delete-auth-user` está ativo.
5. O tombstone `deletions/{uid}` guarda `status`, tentativas e próxima execução. Um job por minuto
   retoma exclusões `PENDING`/`RUNNING` vencidas, então a exclusão termina sem o app abrir (ADR-017).
6. Retry nunca apaga a família quando o uid já não é membro dela.

## Decisões

As decisões estão em `docs/adr/`. As mais relevantes:

- ADR-001: Firestore via Admin SDK, cliente sem acesso.
- ADR-005: dinheiro em centavos.
- ADR-007: SSE com fallback.
- ADR-010: verificador de token de teste.
- ADR-011: tempo real melhor esforço no plano gratuito.
- ADR-012: uma família por usuário.
