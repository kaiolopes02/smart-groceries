# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Duas pessoas, um só app:

- **Quem compra:** está no mercado, celular em uma mão, carrinho na outra, luz forte, sinal instável. Quer achar o item, marcar como comprado, ajustar quantidade e finalizar sem parar.
- **Quem planeja:** está em casa, no celular ou no desktop, mantendo a lista da família, favoritos e histórico.

O momento do mercado é a decisão de design. A pessoa em casa é o mesmo usuário, em outro contexto.

## Product Purpose

Lista de compras e despensa familiar compartilhada, privada desde a concepção. Substitui caderno, print e mensagem solta por uma lista única que a família inteira vê e atualiza.

Sucesso: a compra termina sem item esquecido, sem retrabalho e sem depender de conexão perfeita.

## Positioning

Sessão anônima e dado familiar compartilhado no mesmo produto: não há cadastro, senha nem e-mail, e mesmo assim a lista é multiusuário e sincroniza. A privacidade é o mecanismo, não uma página de marketing.

## Operating Context

- Celular no mercado: uma mão, toque rápido, tela sob reflexo, conexão que cai no subsolo.
- Casa: planejamento da semana, revisão de favoritos e histórico, convite de outro membro da família.
- Família pequena (até 5 pessoas por convite), uso recorrente, vocabulário de mercado brasileiro.
- App instalável (PWA) e offline-first: a lista precisa continuar útil sem rede.
- Português do Brasil.

## Capabilities and Constraints

- Angular 21 + backend Spring Boot atuais; contratos de API e modelo de dados preservados.
- Fluxos existentes: lista, favoritos, histórico de compras, família e convites, configurações, privacidade/LGPD (exportar e excluir conta).
- Sessão anônima do Firebase; sem e-mail, senha ou nome completo no banco.
- Dados da família no Firestore em southamerica-east1; retenção de histórico e auditoria por cerca de 12 meses.
- Fila de escrita offline em IndexedDB e snapshot da última lista.
- Três temas visíveis hoje: verde, azul e escuro.

## Brand Commitments

- Nome: Smart Groceries.
- Idioma: português do Brasil, tom direto e sem jargão.
- Sem e-mail, senha, rastreamento, anúncios ou cookies de terceiros.
- Sem depoimentos, clientes, números ou provas que não existam.

## Evidence on Hand

- Código do produto em `frontend/` e `backend/`; regras de privacidade e termos publicados nas rotas `/privacidade` e `/termos`.
- Não há logotipo definitivo, fotografia, ilustração, depoimento ou estudo de caso. Nada disso pode ser inventado.

## Product Principles

1. O mercado manda: qualquer decisão visual que atrapalhe marcar um item com uma mão está errada.
2. A lista é da família, não do indivíduo: o estado compartilhado precisa ser óbvio.
3. Privacidade sem atrito: nada de cadastro para começar.
4. Offline é normal, não erro: a interface diz o que está pendente e resolve sozinha.
5. Poucos elementos, grandes o suficiente para o polegar e para a luz do mercado.

## Accessibility & Inclusion

WCAG 2.2 AA: contraste, alvos de toque, foco visível, leitor de tela, respeito a movimento reduzido. Uso sob luz forte e com uma mão é requisito de projeto.
