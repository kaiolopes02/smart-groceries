# ADR-016 — Cookie HttpOnly como prova de posse do aparelho

**Contexto:** a ADR-014 guarda a chave do aparelho em `localStorage` e no IndexedDB. Duas
consequências ruins: apagar só o storage local perde a família, e qualquer XSS consegue ler a chave
e assumir a sessão mesmo depois de fechada. O produto não tem login.

**Decisão:** o backend grava a chave em um cookie `sg_device` com `HttpOnly`, `SameSite=Lax`,
`Path=/api/devices`, `Max-Age` de 400 dias e `Secure` quando a requisição é HTTPS. `POST
/api/devices`, `/recover` e `/forget` passam a aceitar o cookie; o corpo continua aceito para
clientes antigos. O cliente tenta recuperar pelo cookie no boot, antes de `/api/me`.

A migração é conservadora: a chave local só é apagada depois que um `recover` sem corpo devolve um
token, provando que o navegador aceitou o cookie. Se o cookie for bloqueado, a chave local fica como
fallback e nada muda.

**Consequências:**

- Limpar apenas `localStorage`/IndexedDB não perde mais a família; o cookie continua válido.
- XSS deixa de ler a credencial persistente. A sessão aberta ainda pode ser usada por XSS, como
  qualquer token no navegador.
- CSRF é limitado: `SameSite=Lax`, CORS com origens explícitas e corpo JSON obrigatório nas rotas
  públicas. Um POST de formulário cross-site não vira JSON válido.
- Limpar cookies **e** dados do site ainda perde a sessão. Sem login, a saída continua sendo um
  convite de outro membro.
- Revogação e exclusão invalidam o cache de token do uid (`invalidateUid`) para o efeito ser imediato.
