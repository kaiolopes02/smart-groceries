# Issues de segurança

Registro vivo de riscos residuais, aceitos ou pendentes. Cada item tem severidade, estado,
impacto e próxima ação. Nenhum item aqui é segredo.

## S-001 — Chave de conta de serviço em pasta sincronizada

- **Severidade:** alta
- **Estado:** risco aceito pelo responsável do projeto
- **Descrição:** a chave JSON da conta de serviço está em uma pasta sincronizada por serviço de
  armazenamento em nuvem, fora do repositório.
- **Impacto:** quem obtiver a chave tem acesso total ao projeto Firebase e ao Firestore.
- **Mitigação atual:** `secrets/` está no `.gitignore`; a chave nunca é versionada; o backend lê
  o caminho por variável de ambiente.
- **Decisão:** não rotacionar e não mover neste momento, por decisão do responsável.
- **Próxima ação recomendada:** migrar para o gerenciador de segredos do provedor, restringir o
  escopo da conta de serviço e rotacionar a chave. Revisar a cada 90 dias.

## S-002 — Limite de requisições em memória

- **Severidade:** média
- **Estado:** aberto
- **Descrição:** o limite usa `ConcurrentHashMap` no processo.
- **Impacto:** com mais de uma instância, o limite efetivo é multiplicado pelo número de
  instâncias.
- **Próxima ação:** usar armazenamento compartilhado quando houver escala horizontal.

## S-003 — Tempo real melhor esforço no plano gratuito

- **Severidade:** baixa
- **Estado:** aceito (ADR-011)
- **Descrição:** o provedor gratuito pode encerrar conexões SSE.
- **Impacto:** a lista pode demorar até 15 s para atualizar.
- **Mitigação:** heartbeat, reconexão com backoff, sondagem de 15 s, indicador de estado na UI.

## S-004 — App Check não obrigatório

- **Severidade:** média
- **Estado:** aberto
- **Descrição:** a API aceita qualquer cliente com token válido; não exige atestação de app.
- **Impacto:** automação com conta legítima não é bloqueada.
- **Próxima ação:** habilitar App Check com reCAPTCHA Enterprise e validar no backend.

## S-005 — Sem MFA

- **Severidade:** média
- **Estado:** aberto
- **Descrição:** login por e-mail/senha ou Google, sem segundo fator.
- **Impacto:** conta comprometida dá acesso à lista da família.
- **Próxima ação:** habilitar MFA no Firebase Auth e exigir para ações destrutivas.

## S-006 — Dependências de terceiros no cliente

- **Severidade:** baixa
- **Estado:** monitorado
- **Descrição:** o frontend carrega o SDK do Firebase e o runtime do Angular.
- **Impacto:** vulnerabilidade em dependência afeta o cliente.
- **Mitigação:** versões fixadas, CI roda build, revisão de avisos do npm.

## S-007 — Exportação de dados consome CPU

- **Severidade:** baixa
- **Estado:** mitigado
- **Descrição:** a exportação monta todo o agregado em memória.
- **Mitigação:** limite específico de exportação por minuto; volume por família limitado.

## S-008 — Criação ilimitada de sessões anônimas

- **Severidade:** média
- **Estado:** aceito (ADR-013)
- **Descrição:** o app cria conta anônima sem e-mail, sem atrito.
- **Impacto:** um atacante pode gerar muitas contas e consumir recursos do Firestore.
- **Mitigação atual:** limite por uid e por minuto; família automática cria só um documento.
- **Próxima ação:** App Check obrigatório ou limite por IP no proxy.

## S-009 — Perda de dados ao limpar o navegador

- **Severidade:** média
- **Estado:** aceito (ADR-013)
- **Descrição:** a sessão anônima vive no armazenamento do navegador.
- **Impacto:** limpar os dados cria uma conta nova; a lista antiga fica inacessível.
- **Mitigação:** aviso em Configurações e exportação JSON na página de privacidade.
- **Próxima ação:** opção de vincular e-mail ou conta Google para recuperar acesso.

## Boas práticas já aplicadas

- Regras do Firestore negam todo acesso de cliente (verificado: 403).
- Token nunca em URL.
- Trava de e-mail verificado existe como opção (`APP_REQUIRE_EMAIL_VERIFIED`), desligada por padrão.
- Testes de autorização negativa automatizados.
- Erros sem detalhe interno.
