# ROPA — Registro das operações de tratamento

| # | Operação | Dados | Titulares | Finalidade | Base legal | Retenção | Destinatários |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Cadastro e login | uid, e-mail, senha (hash no provedor) | Usuário | Autenticar | Execução de contrato | Enquanto a conta existir | Provedor de identidade |
| 2 | Perfil | uid, apelido, tema | Usuário | Personalizar | Execução de contrato | Enquanto a conta existir | Nenhum |
| 3 | Família | nome da família, papéis, datas | Usuário | Compartilhar a lista | Execução de contrato | Enquanto a família existir | Membros da família |
| 4 | Lista e favoritos | nome do item, categoria, quantidade, preço | Usuário e família | Operar a lista | Execução de contrato | Enquanto a família existir | Membros da família |
| 5 | Histórico | itens, totais, datas | Usuário e família | Consulta e controle | Execução de contrato | 12 meses | Membros da família |
| 6 | Convites | hash do token, validade, usos | Usuário | Entrada na família | Execução de contrato | 24 h | Proprietário |
| 7 | Consentimentos | tipo, versão, data, revogação | Usuário | Prova de consentimento | Obrigação legal | Enquanto a conta existir | Nenhum |
| 8 | Auditoria | hash do uid, evento, recurso | Usuário | Segurança | Legítimo interesse | 12 meses | Operador |
| 9 | Exportação | agregado do titular | Usuário | Portabilidade | Obrigação legal | Não armazenada | Titular |
| 10 | Exclusão | registros afetados | Usuário | Eliminação | Obrigação legal | Imediata | Nenhum |

## Observações

- Não há perfilamento, decisão automatizada, publicidade ou venda de dados.
- Não há dados sensíveis (art. 5º, II) tratados.
- Não há dados de crianças e adolescentes coletados de forma dirigida.
- Comunicações opcionais dependem de consentimento e podem ser revogadas.
