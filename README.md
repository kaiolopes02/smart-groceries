# Smart Groceries

Lista de compras e despensa familiar compartilhada. Backend em Java 21 + Spring Boot, frontend
em Angular, banco Firestore via Admin SDK, autenticação Firebase. O cliente nunca fala com o
banco: o backend é o único ponto de autorização.

## O que o produto faz

- Entrada direta: sem cadastro, sem senha, sem e-mail. Sessão anônima por navegador.
- Lista de compras por família, com quantidade, unidade (un/kg), preço e categoria.
- Marcação de comprado independente da inclusão no total.
- Totais calculados em centavos, sem ponto flutuante.
- Favoritos que sincronizam com os itens ligados a eles.
- Histórico das 50 compras finalizadas mais recentes, retido por 12 meses.
- Convites por link, com validade de 24 horas e até 5 usos.
- Tempo real por SSE, com reconexão e sondagem de segurança.
- PWA instalável, com retrato da lista em IndexedDB para consulta offline.
- Nove temas, contraste WCAG 2.2 AA, navegação por teclado.
- Direitos LGPD: aceite de termos e política no primeiro uso, acesso, portabilidade,
  consentimento, revogação e eliminação.

## Arquitetura em uma tela

```
Angular (PWA)  --HTTPS + Bearer ID token-->  Spring Boot  --Admin SDK-->  Firestore
      |                                            |
      +-- Firebase Auth (login) -------------------+
```

- O Firestore tem regras `deny-all` para clientes. Só o Admin SDK acessa os dados.
- O vínculo do usuário com a família vem de `users/{uid}.householdId`, gravado pelo servidor.
- Nenhum identificador de família é aceito do cliente em parâmetro de autorização.

Detalhes em [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Decisões em `docs/adr/`.

## Requisitos

- Java 21
- Node.js 22 ou 24
- Firebase CLI
- Maven não é necessário: use o wrapper `backend/mvnw`

## Rodar localmente (emuladores)

Nada de nuvem. O ambiente de desenvolvimento usa apenas os emuladores do Firebase.

1. Suba os emuladores:

   ```bash
   cd firebase
   firebase emulators:start --only auth,firestore --project demo-smart-groceries
   ```

2. Suba o backend:

   ```bash
   cd backend
   # Windows (PowerShell)
   $env:FIRESTORE_EMULATOR_HOST='127.0.0.1:8081'
   $env:FIREBASE_AUTH_EMULATOR_HOST='127.0.0.1:9099'
   $env:APP_AUDIT_SALT='dev-salt-local'
   $env:SPRING_PROFILES_ACTIVE='dev'
   ./mvnw spring-boot:run
   ```

3. Suba o frontend:

   ```bash
   cd frontend
   npm install
   npm start
   ```

4. Abra `http://localhost:4200`. O app entra sozinho com sessão anônima e cria a família
   "Minha família" no primeiro acesso.

Nada de login. Para compartilhar, gere um convite em **Família** e abra o link em outro
navegador. Limpar os dados do navegador apaga a sessão e a lista.

O frontend de desenvolvimento aponta para `http://localhost:8080` e para os emuladores
(veja `frontend/src/environments/environment.ts`).

## Testes

```bash
# backend: unitários + integração (exige emulador do Firestore)
cd backend
./mvnw verify

# frontend: build de produção
cd frontend
npm run build
```

Os testes de integração rodam contra o emulador e usam um verificador de token exclusivo de
teste. Eles não tocam em nenhum projeto real.

## Configuração de produção

Variáveis de ambiente do backend:

| Variável | Uso |
| --- | --- |
| `FIREBASE_PROJECT_ID` | ID do projeto Firebase |
| `FIREBASE_CREDENTIALS_FILE` | Caminho da chave de conta de serviço, fora do repositório |
| `FIREBASE_CREDENTIALS_JSON` | Conteúdo da chave em variável de ambiente (usado no Render) |
| `APP_CORS_ALLOWED_ORIGINS` | Origens permitidas, separadas por vírgula |
| `APP_AUDIT_SALT` | Sal para pseudonimizar o uid na auditoria |
| `APP_LEGAL_ENFORCE_CONSENT` | `true` para exigir aceite de termos e política na API |
| `APP_LEGAL_TERMS_VERSION` | Versão vigente dos termos (padrão `2.0`) |
| `APP_LEGAL_PRIVACY_VERSION` | Versão vigente da política (padrão `2.0`) |
| `FIREBASE_DELETE_AUTH_USER` | `true` para apagar a sessão anônima na exclusão de conta |
| `APP_AUTH_MODE` | `firebase` em produção |
| `PORT` | Porta HTTP (o Render injeta) |

### Definir o `APP_AUDIT_SALT`

O sal nunca vai para o repositório. Gere um valor aleatório e guarde como segredo:

```powershell
$bytes = New-Object byte[] 32
[Security.Cryptography.RandomNumberGenerator]::Fill($bytes)
[Convert]::ToHexString($bytes)
```

Desenvolvimento local:

```powershell
$env:APP_AUDIT_SALT='dev-salt-local'
```

Produção no Render: abra **Environment**, edite `APP_AUDIT_SALT` (está com `sync: false`) e cole
o valor gerado. Não troque o sal sem necessidade: os hashes antigos deixam de ser correlacionáveis
com os novos.

Nunca versione a chave de conta de serviço. Use o gerenciador de segredos do provedor.

## Deploy

Um único serviço web no Render, região `oregon`, plano gratuito.

| Serviço | URL |
| --- | --- |
| App + API | https://smart-groceries-api.onrender.com |

O mesmo Spring Boot serve o Angular compilado em `classpath:/static`, então não há CORS:
frontend e API compartilham a origem. `backend/Dockerfile` faz build em três estágios (Node
compila o Angular, Maven empacota o jar com o bundle dentro), e `environment.prod.ts` já contém
a configuração pública do Firebase. A API lê a chave de serviço de `FIREBASE_CREDENTIALS_JSON`.

`API_BASE` é opcional: vazio significa "mesma origem". Rotas novas do Angular precisam ser
adicionadas em `backend/.../web/SpaController.java` para o deep link funcionar.

O `render.yaml` descreve o serviço. Segredos não ficam no repositório.

Passo único no console que não pode ser feito por API: abra **Firebase Console →
Authentication → Começar** e habilite o método **Anônimo**. Sem isso, o login anônimo retorna
`CONFIGURATION_NOT_FOUND`.

## Segurança e privacidade

- Autenticação stateless por Bearer ID token do Firebase, com verificação de revogação.
- Trava de e-mail verificado disponível por `APP_REQUIRE_EMAIL_VERIFIED` (desligada por padrão).
- Cabeçalhos CSP, HSTS, X-Content-Type-Options, Referrer-Policy e Permissions-Policy.
- Limite de requisições por minuto, por usuário e por tipo de rota.
- Erros no formato Problem Details (RFC 9457), sem vazamento de detalhe interno.
- Auditoria pseudonimizada, sem e-mail e sem nome.
- Retenção definida e TTL no Firestore para convites, histórico e auditoria.

Leia [docs/SECURITY.md](docs/SECURITY.md) e [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md).
Riscos residuais conhecidos estão em [docs/ISSUES_SEGURANCA.md](docs/ISSUES_SEGURANCA.md).

## LGPD

- [Retenção de dados](docs/lgpd/RETENCAO.md)
- [Transferência internacional](docs/lgpd/TRANSFERENCIA_INTERNACIONAL.md)
- [Plano de incidentes](docs/lgpd/PLANO_DE_INCIDENTES.md)
- [ROPA](docs/lgpd/ROPA.md)
- [RIPD](docs/lgpd/RIPD.md)

## Limites conhecidos

- Plano gratuito do provedor: o tempo real é melhor esforço; há fallback por sondagem.
- Limite de requisições é em memória, válido para uma instância.
- Sem envio de e-mail próprio: a confirmação de e-mail usa o Firebase Authentication.

## Licença

Uso pessoal e educacional. Ajuste antes de uso comercial.
