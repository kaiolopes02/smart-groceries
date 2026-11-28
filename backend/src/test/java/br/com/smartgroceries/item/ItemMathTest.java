package br.com.smartgroceries.item;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.smartgroceries.web.ApiException;
import java.math.BigDecimal;
import org.junit.jupiter.api.Test;

class ItemMathTest {

  @Test
  void convertsThreeDecimalsToMilli() {
    assertThat(ItemService.toMilli(new BigDecimal("1.5"))).isEqualTo(1500);
    assertThat(ItemService.toMilli(new BigDecimal("0.001"))).isEqualTo(1);
    assertThat(ItemService.toMilli(new BigDecimal("12"))).isEqualTo(12000);
  }

  @Test
  void rejectsMoreThanThreeDecimals() {
    assertThatThrownBy(() -> ItemService.toMilli(new BigDecimal("1.2345")))
        .isInstanceOf(ApiException.class);
  }

  @Test
  void rejectsZeroAndNegative() {
    assertThatThrownBy(() -> ItemService.toMilli(BigDecimal.ZERO))
        .isInstanceOf(ApiException.class);
    assertThatThrownBy(() -> ItemService.toMilli(new BigDecimal("-1")))
        .isInstanceOf(ApiException.class);
  }

  @Test
  void nameIsNormalized() {
    assertThat(ItemService.validName("  Leite   integral ")).isEqualTo("Leite integral");
  }
}
