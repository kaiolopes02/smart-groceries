# LIA - Avaliação de legítimo interesse da auditoria

Base legal: art. 7º, IX, da LGPD. Operação: trilha de auditoria pseudonimizada.

## Finalidade

Registrar eventos de segurança e de exercício de direitos: criação de convite, gravação e
revogação de consentimento, exportação, exclusão de conta, alteração de perfil e operações sobre
compras. A finalidade é detectar abuso, investigar incidentes e demonstrar conformidade.

## Necessidade e minimização

- O registro guarda apenas evento, hash do uid, recurso, resultado e data.
- Não guarda e-mail, nome, texto de item, preço, IP ou user-agent.
- O hash usa SHA-256 com sal secreto por ambiente; sem o sal não se reverte ao uid.
- A retenção é de 12 meses, prazo suficiente para investigar incidentes e atender pedidos.

## Balanceamento

- **Interesse do controlador:** segurança da aplicação e prova de conformidade.
- **Expectativa do titular:** um app de lista de compras espera controles de segurança e não se
  surpreende com logs técnicos pseudonimizados.
- **Impacto:** baixo; não há perfilamento, publicidade, decisão automatizada ou exposição de
  conteúdo da lista.
- **Salvaguardas:** pseudonimização, acesso restrito ao operador, retenção curta e exclusão dos
  demais dados na eliminação da conta.

## Conclusão

O tratamento é proporcional e compatível com a expectativa do titular. O titular pode se opor pelo
canal de privacidade; nesse caso, o registro é avaliado e, se não houver fundamento de segurança
que prevaleça, é eliminado.

## Revisão

Revisar a cada 12 meses, após incidente relevante ou quando o conteúdo da trilha mudar.
