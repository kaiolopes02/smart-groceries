# Plano de resposta a incidentes

## Classificação

| Nível | Exemplo | Prazo de comunicação |
| --- | --- | --- |
| Baixo | erro que não expõe dados | registro interno |
| Médio | indisponibilidade prolongada | registro e informe aos usuários |
| Alto | acesso não autorizado a dados de família | ANPD e titulares, conforme art. 48 da LGPD |
| Crítico | comprometimento da conta de serviço | ANPD e titulares, com contenção imediata |

## Fases

1. **Detecção** — alerta de erro, relato de usuário, anomalia de acesso.
2. **Contenção** — revogar credenciais, bloquear origem, desligar funcionalidade afetada.
3. **Erradicação** — corrigir causa, rotacionar segredos, aplicar correção.
4. **Recuperação** — restaurar serviço, verificar integridade dos dados.
5. **Comunicação** — avaliar dever de comunicar ANPD e titulares em prazo razoável.
6. **Post-mortem** — causa raiz, ação corretiva, atualização do modelo de ameaças.

## Contenção imediata

- Rotacionar a chave de conta de serviço no provedor.
- Revogar sessões no Firebase Authentication.
- Aplicar bloqueio de origem no proxy ou no provedor.
- Preservar logs para análise, sem copiar dados pessoais para canais informais.

## Registro

Cada incidente gera um registro com:

- data e hora de detecção e de contenção;
- dados e titulares afetados;
- causa provável;
- medidas tomadas;
- comunicação realizada.

## Contatos

- Responsável técnico: indicado no repositório.
- Encarregado de dados: indicado na política de privacidade.
- ANPD: canal oficial de comunicação de incidentes.

## Teste

Revisar este plano a cada 6 meses e após qualquer incidente de nível médio ou superior.
