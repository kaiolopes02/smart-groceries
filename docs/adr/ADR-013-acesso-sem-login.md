# ADR-013 — Acesso sem login por sessão anônima

**Contexto:** exigir cadastro antes de usar aumenta o atrito. O produto é de uso familiar e
pessoal, e a maior parte dos acessos vem do mesmo navegador.

**Decisão:** o frontend autentica com `signInAnonymously` do Firebase Authentication. O backend
continua validando Bearer token. No primeiro `GET /api/me`, o backend cria a família "Minha
família" e o usuário vira `OWNER`.

**Consequências:**

- Sem tela de login, sem onboarding, sem e-mail.
- Isolamento por navegador preservado: cada sessão anônima tem uid próprio.
- Escrita permitida sem e-mail verificado; não existe e-mail a confirmar (token anônimo).
- Limpar o armazenamento do navegador perde a sessão e a lista.
- Sem recuperação de conta nem uso em outro dispositivo sem convite.
- Criação ilimitada de contas anônimas: exige App Check ou limite por IP no futuro.

**Convites:** o link abre `/convite/:token`. Se o usuário já tem família, a interface pede
confirmação e só então chama `leave` e `accept`. Proprietário com outros membros precisa
transferir antes, como já ocorria.

**Alternativas descartadas:** remover autenticação e compartilhar uma lista única (sem
isolamento, sem LGPD plausível); cadastro obrigatório (era o atrito original).
