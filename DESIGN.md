---
name: Smart Groceries
description: Lista e despensa familiar em forma de livro-caixa.
colors:
  ledger-paper: "#eef0e7"
  ledger-surface: "#f8f9f2"
  ledger-surface-alt: "#e0e4d5"
  ink: "#151814"
  ink-soft: "#4a5147"
  rule: "#ccd1bf"
  rule-strong: "#7b836e"
  red-rule: "#a01f17"
  red-tint: "#f2ddd8"
  blue-rule: "#22486f"
  blue-tint: "#dde6ee"
  green-paid: "#2b5f45"
  night-paper: "#10130f"
  night-surface: "#171b15"
  night-ink: "#f0f2e6"
  night-ink-soft: "#b2b9a8"
typography:
  display:
    fontFamily: "Schibsted Grotesk, system-ui, sans-serif"
    fontSize: "clamp(1.75rem, 1.4rem + 1.4vw, 2.5rem)"
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: "-0.02em"
  body:
    fontFamily: "Schibsted Grotesk, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Sometype Mono, ui-monospace, monospace"
    fontSize: "0.6875rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "0.12em"
  figure:
    fontFamily: "Sometype Mono, ui-monospace, monospace"
    fontSize: "clamp(1.75rem, 1.3rem + 2.2vw, 2.5rem)"
    fontWeight: 500
    lineHeight: 1
    letterSpacing: "-0.03em"
rounded:
  sm: "2px"
  md: "3px"
spacing:
  xs: "0.35rem"
  sm: "0.5rem"
  md: "0.75rem"
  lg: "1.25rem"
  xl: "1.75rem"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.ledger-surface}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "0.5rem 0.85rem"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.red-rule}"
    textColor: "{colors.ledger-surface}"
  button-outline:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "0.5rem 0.85rem"
    height: "44px"
  chip-selected:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.ledger-surface}"
    rounded: "{rounded.sm}"
    padding: "0.4rem 0.65rem"
    height: "44px"
  input:
    backgroundColor: "{colors.ledger-surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "0.5rem 0.65rem"
    height: "44px"
  balance-panel:
    backgroundColor: "{colors.ledger-surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "1.1rem 1.25rem 1rem"
---

# Design System: Smart Groceries

## Overview

**Creative North Star: "O Livro da Casa"**

O sistema trata a lista de compras como o livro onde a casa registra o que entra e o que falta. Não é um caderno nostálgico nem um aplicativo de produtividade: é papelaria de precisão com memória de família. A tinta carrega a informação; o vermelho marca decisão, não decoração.

A densidade é de livro-caixa: linhas contínuas, colunas alinhadas, números em mono tabular e regras finas no lugar de cartões. Cada tela se lê de cima para baixo como uma página: cabeçalho com o nome da família, balanço, entrada de item, busca e lançamentos. O celular no mercado é a cena que manda; o desktop é a mesma página com mais ar.

**Key Characteristics:**

- Papel verde-acinzentado de livro-caixa, tinta verde-preta, filete vermelho e azul.
- Schibsted Grotesk para leitura, Sometype Mono para número, rótulo e ação.
- Regras dividem; cartões só existem para blocos autocontidos (privacidade, convite, 404).
- O gesto-assinatura é o risco de lápis vermelho no item comprado e a dupla regra sob o saldo.

## Colors

Paleta de papelaria contábil: papel frio, tinta densa, vermelho de caneta e azul de coluna.

### Primary

- **Tinta de Livro** (#151814): texto, bordas fortes, botão primário. Substitui o preto puro para acompanhar o papel.
- **Vermelho de Decisão** (#a01f17): risco do item comprado, total em progresso, ação primária em hover, erro e destrutivo. Nunca é fundo decorativo.

### Secondary

- **Azul de Coluna** (#22486f): foco, links e informações neutras. É a segunda cor de caneta do livro, não um acento de marketing.

### Neutral

- **Papel de Livro** (#eef0e7): fundo da página.
- **Papel de Página** (#f8f9f2): superfícies de campo, balanço e diálogo.
- **Papel de Entrelinha** (#e0e4d5): hover, skeleton e faixas.
- **Tinta Suave** (#4a5147): texto secundário, rótulos e metadados. Contraste 6,9:1 no papel.
- **Filete** (#ccd1bf) e **Filete Forte** (#7b836e): divisórias e contorno de controle (3,4:1).

### Named Rules

**The Red Means Decision Rule.** O vermelho só aparece onde há consequência: item comprado, saldo, erro, destrutivo ou hover da ação primária. Se o vermelho está decorando, está errado.

**The Paper Is Not Beige Rule.** O fundo é papel de livro-caixa, frio e levemente esverdeado. Nunca creme quente genérico.

## Typography

**Display Font:** Schibsted Grotesk (com system-ui)
**Body Font:** Schibsted Grotesk (com system-ui)
**Label/Mono Font:** Sometype Mono (com ui-monospace)

**Character:** Uma grotesca jornalística para ler a lista e uma mono de máquina de escrever para medir dinheiro. A combinação parece um livro impresso, não uma planilha.

### Hierarchy

- **Display** (700, clamp 1.75–2.5rem, 1.15): nome da família e título da tela; máximo 2.5rem.
- **Headline** (700, 1.0625rem, 1.2): seções de família, configurações e privacidade.
- **Body** (400, 1rem, 1.5): texto corrente; medida máxima 68ch em documentos legais.
- **Label** (600, 0.6875rem, tracking 0.12em, caixa alta): rótulos de campo, navegação, chips, metadados e botões.
- **Figure** (500, clamp 1.75–2.5rem, tabular): saldo, preço e quantidades. Nunca em sans.

### Named Rules

**The Tabular Number Rule.** Todo valor monetário e toda quantidade usam Sometype Mono com `font-variant-numeric: tabular-nums`. Número em fonte de texto é erro.

## Layout

Página única de 720px, centralizada, com 1.25rem de margem lateral no celular. O ritmo vertical é de seções separadas por filete, 1.25rem de padding; no celular cai para 1rem. Cabeçalho fixo no topo, barra de abas fixa no rodapé abaixo de 760px e barra de finalizar aderente acima dela. O conteúdo nunca ultrapassa 68ch em leitura longa.

## Elevation & Depth

O sistema é plano por padrão. Profundidade vem de papel, filete e tinta, não de sombra. Sombra existe apenas em duas superfícies temporárias: o aviso flutuante e o diálogo de confirmação, com deslocamento e desfoque (`0 12px 32px rgb(21 24 26 / 14%)`). Cartões não têm sombra.

### Named Rules

**The Flat-By-Default Rule.** Se uma superfície está em repouso, ela é plana. Sombra só aparece para algo que flutua sobre a página.

## Shapes

Cantos quase retos: 2px em controles, 3px em superfícies. Bordas de 1px em campos e filetes, 2px em ação primária e barra de finalizar, 3px em dupla regra sob o saldo. Caixas de seleção são quadradas de 24px com traço de 2px; o risco vermelho é desenhado, não um ícone.

## Components

### Buttons

- **Shape:** retângulo de 2px de raio, altura mínima 44px.
- **Primary:** tinta de livro com texto de papel; hover vira vermelho de decisão.
- **Secondary / Ghost:** transparente com filete forte; hover escurece a borda.
- **Focus:** contorno de 2px em azul de coluna, deslocamento 3px.

### Chips

- **Style:** mono em caixa alta, filete forte, 44px de altura.
- **State:** selecionado inverte para tinta com texto de papel.

### Cards / Containers

- **Corner Style:** 3px.
- **Background:** papel de página.
- **Shadow Strategy:** nenhuma; ver Elevation.
- **Border:** 1px de filete.
- **Internal Padding:** 1.25rem.
- **Uso:** só blocos autocontidos. Listas usam filetes, nunca cartões.

### Inputs / Fields

- **Style:** papel de página, filete forte de 1px, 2px de raio, 44px.
- **Focus:** contorno de 2px em azul, sem mudança de fundo.
- **Error:** texto de erro em vermelho, 0.75rem mono, ligado por `aria-describedby`.

### Navigation

- **Desktop:** nome da marca em grotesca, links em mono caixa alta com sublinhado vermelho no ativo, status de conexão à direita em mono.
- **Mobile:** cabeçalho reduzido a marca e status; cinco abas fixas com ícone, rótulo mono de 10px e filete vermelho no topo do ativo.

### Balance Panel (signature)

O bloco de saldo é a assinatura: rótulo mono, total grande em mono tabular, contagem `2/8` à direita, linha de quantidades e barra de progresso de 2px. Fecha com dupla regra de 3px. É o único lugar onde o número é herói.

### Ledger Row (signature)

Cada item é uma linha de livro: caixa quadrada, nome em 1.0625rem, metadados em mono de 11px, preço unitário só quando a quantidade difere de 1, total da linha à direita em mono e ações discretas. Comprado recebe risco vermelho no nome e tick desenhado na caixa.

## Do's and Don'ts

### Do:

- **Do** alinhar todo número à direita em Sometype Mono tabular.
- **Do** usar filetes de 1px para separar linhas e seções.
- **Do** manter 44px de alvo mínimo e foco visível em azul.
- **Do** fechar o saldo com dupla regra de 3px.
- **Do** escrever ação em verbo direto e caixa alta mono nos botões.

### Don't:

- **Don't** usar cartão para cada item da lista.
- **Don't** usar vermelho como decoração ou fundo de seção.
- **Don't** colocar kicker ou rótulo acima de título.
- **Don't** usar sombra em superfície em repouso.
- **Don't** trocar número tabular por fonte de texto.
- **Don't** usar creme quente; o papel é frio e esverdeado.
