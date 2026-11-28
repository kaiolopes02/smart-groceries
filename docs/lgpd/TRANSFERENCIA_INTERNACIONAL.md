# Transferência internacional de dados

## Situação

- O Firestore é provisionado em `southamerica-east1` (São Paulo).
- O Firebase Authentication é um serviço global do provedor.
- O provedor de hospedagem do backend pode executar em região fora do Brasil.

## Base e salvaguardas

- Transferência amparada na execução de contrato (art. 33, II, LGPD) e em cláusulas contratuais
  do provedor.
- Documentos e dados de aplicação ficam na região brasileira; metadados de autenticação podem
  transitar por infraestrutura global.
- Não há envio de dados para terceiros além dos provedores de infraestrutura necessários.

## Transparência

A política de privacidade informa:

- quais categorias de dados existem;
- onde ficam;
- que provedores de infraestrutura podem processar dados fora do Brasil para operar o serviço;
- como exercer direitos.

## Revisão

Revisar esta avaliação quando:

- a região do Firestore mudar;
- um novo subprocessador for adicionado;
- o provedor de hospedagem mudar de região.
