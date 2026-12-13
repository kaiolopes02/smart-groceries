# ADR-014 — Recuperação de sessão anônima por aparelho

**Contexto:** a sessão anônima vive no IndexedDB do Firebase. Falha de rede no refresh do token,
limpeza do storage pelo SDK ou eviction do navegador cria um uid novo. O backend então cria outra
família e a lista antiga fica inacessível. O produto não aceita cadastro, e-mail ou senha.

**Decisão:** cada navegador gera uma chave aleatória de 32 bytes e a guarda em `localStorage` e no
IndexedDB. O servidor grava somente `SHA-256(chave)` em `devices/{hash}` com o uid vinculado.
`POST /api/devices/recover` (público, com rate limit) troca a chave por um token customizado do
Firebase para o uid original. O cliente tenta a recuperação no boot, antes de qualquer `/api/me`.

**Consequências:**

- Queda de rede, 401 e limpeza do IndexedDB do Firebase não trocam mais o uid.
- Limpar todos os dados do site apaga a chave e continua perdendo a sessão; volta por convite.
- A chave é uma credencial bearer: XSS tem o mesmo poder do token atual. O servidor guarda só o
  hash, nunca loga a chave e limita tentativas por IP.
- Conta do Firebase apagada não pode ser restaurada; a resposta é `410` e a tela orienta o convite.
- Exclusão de conta apaga também os documentos `devices` do uid e grava um tombstone que impede
  `/api/me` de recriar o perfil enquanto o token antigo ainda está em cache.
- `POST /api/devices/forget` e `DELETE /api/devices` revogam os refresh tokens do uid; a tela de
  falha de recuperação exige essa revogação antes de começar uma família nova.
- Cada uid tem no máximo 10 aparelhos vinculados.
- Sem mudança de fluxo visível e sem novo cadastro.
