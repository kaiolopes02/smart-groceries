# ADR-005 — Dinheiro em centavos e quantidade em milésimos

**Contexto:** cálculos monetários com `float` produzem erro acumulado e divergência entre
cliente e servidor.

**Decisão:** preço sempre em `priceCents` (inteiro). Quantidade em `quantityMilli`, milésimos da
unidade, aceitando até 3 casas decimais. Subtotal
`(priceCents * quantityMilli + 500) / 1000` com divisão inteira.

**Consequências:**

- Nenhum `float` no caminho do dinheiro.
- `1,5 kg` é `1500`; `R$ 25,90` é `2590`.
- Arredondamento meio para cima documentado e testado.
- O cliente formata para exibição e converte para o envio.

**Testes:** soma apenas de itens incluídos no total, multiplicação por quantidade, arredondamento
e ausência de deriva em dez itens.
