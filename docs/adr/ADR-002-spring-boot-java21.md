# ADR-002 — Backend Spring Boot 3.5 com Java 21

**Contexto:** produto pequeno, requisitos de segurança e prazo curto. É preciso um framework
maduro, com configuração declarativa de segurança e testes de integração.

**Decisão:** Spring Boot 3.5.16, Java 21, Maven wrapper, pacote `br.com.smartgroceries`
organizado por domínio.

**Consequências:**

- Spring Security oferece filtro, cabeçalhos e Problem Details com pouco código.
- Testes de integração com `MockMvc` e emulador cobrem o fluxo real.
- Sem Maven global: o wrapper baixa a distribuição fixada.
