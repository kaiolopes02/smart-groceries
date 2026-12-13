package br.com.smartgroceries.domain;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class TextTest {

  @Test
  void trimsAndCollapsesSpaces() {
    assertThat(Text.clean("  Arroz   integral ")).isEqualTo("Arroz integral");
  }

  @Test
  void removesControlCharacters() {
    assertThat(Text.clean("Arroz\u0000\u0007")).isEqualTo("Arroz");
  }

  @Test
  void keyIgnoresCase() {
    assertThat(Text.key("Arroz  INTEGRAL")).isEqualTo(Text.key("arroz integral"));
  }

  @Test
  void keyIgnoresAccents() {
    assertThat(Text.key("Açúcar")).isEqualTo(Text.key("Acucar"));
    assertThat(Text.key("AÇÚCAR")).isEqualTo(Text.key("acucar"));
  }
}
