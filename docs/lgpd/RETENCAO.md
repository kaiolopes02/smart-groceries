# Retenção de dados

Prazos definidos por tipo de dado, com mecanismo de remoção automática quando disponível.

| Dado | Local | Prazo | Mecanismo |
| --- | --- | --- | --- |
| Perfil (`users/{uid}`) | Firestore | Enquanto a conta existir | Exclusão de conta |
| Família e membros | Firestore | Enquanto a família existir | Exclusão de conta ou saída |
| Lista e favoritos | Firestore | Enquanto a família existir | Exclusão de conta ou saída |
| Compra finalizada | Firestore | 12 meses | TTL em `expiresAt` |
| Convite | Firestore | 24 horas ou 5 usos | TTL e remoção ao esgotar |
| Consentimento | Firestore | Enquanto a conta existir, com histórico | Exclusão de conta |
| Auditoria pseudonimizada | Firestore | 12 meses | TTL em `expiresAt` |
| Sessão anônima (uid) | Firebase Auth | Enquanto a conta existir | Exclusão do usuário |
| Cache offline | IndexedDB do navegador | Até a próxima sincronização | Substituído a cada carga; removido ao limpar os dados do navegador |

## Regras

1. Nenhum dado é guardado sem prazo ou sem motivo operacional.
2. A exclusão de conta remove perfil, consentimentos e vínculo; a família é preservada para os
   demais membros, com transferência de propriedade quando necessário.
3. Se o usuário era o único membro, a família e todo o conteúdo dela são apagados.
4. A trilha de auditoria não guarda e-mail, nome ou texto de item.
5. O prazo de 12 meses para compras vira o padrão do produto; ajuste por configuração se a
   finalidade mudar.

## Verificação

- `docs/ARCHITECTURE.md` e `firebase/firestore.indexes.json` descrevem os TTL.
- O export de dados declara os prazos ao titular.
