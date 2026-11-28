# RIPD — Relatório de impacto à proteção de dados

## 1. Descrição do tratamento

Aplicativo de lista de compras e despensa familiar. Duas ou mais pessoas compartilham uma lista
por família. Não há dados sensíveis, perfilamento, decisão automatizada ou publicidade.

## 2. Necessidade e proporcionalidade

- **Necessidade:** identificar a conta, vincular à família, guardar itens e histórico.
- **Minimização:** não guarda nome completo nem e-mail no banco da aplicação; o e-mail fica só no
  provedor de identidade.
- **Proporcionalidade:** o histórico existe para consulta e conferência; retido por 12 meses.
- **Transparência:** política de privacidade e exportação de dados acessíveis na própria
  interface.

## 3. Riscos identificados

| Risco | Probabilidade | Impacto | Medidas |
| --- | --- | --- | --- |
| Acesso indevido à lista de outra família | baixa | alto | vínculo do servidor, testes de IDOR, 404 |
| Chave de serviço comprometida | média | alto | segredo fora do repositório, rotação recomendada (S-001) |
| Vazamento de convite | média | médio | hash, expiração, limite de usos |
| Conta comprometida | média | alto | verificação de revogação, HTTPS, MFA pendente (S-005) |
| Perda de dados | baixa | médio | exportação, retenção definida, backup do provedor |
| Indisponibilidade | média | baixo | reconexão e sondagem no cliente |

## 4. Medidas

- Autorização no servidor, sem identificador de família vindo do cliente.
- Regras de banco negando acesso de cliente.
- Limite de requisições, cabeçalhos de segurança e erros sem detalhe interno.
- Auditoria pseudonimizada.
- Direitos do titular implementados na interface: acesso, portabilidade, consentimento,
  revogação e eliminação.

## 5. Conclusão

O tratamento é necessário e proporcional. Os riscos residuais são conhecidos e estão registrados
em `docs/ISSUES_SEGURANCA.md`. Não há tratamento que exija consulta prévia à ANPD.

## 6. Revisão

Revisar quando houver novo subprocessador, nova finalidade, incidente de nível médio ou superior,
ou mudança de região de dados.
