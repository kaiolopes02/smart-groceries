package br.com.smartgroceries.domain;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Test;

class TotalsTest {

  private static Item item(String name, long quantityMilli, long priceCents, boolean included) {
    return new Item(
        name,
        name,
        "ALIMENTOS",
        quantityMilli,
        "UN",
        priceCents,
        false,
        included,
        false,
        null,
        0,
        Instant.now(),
        Instant.now(),
        "u");
  }

  @Test
  void sumsOnlyIncludedItems() {
    Totals.Summary summary =
        Totals.of(List.of(item("a", 1000, 1000, true), item("b", 1000, 500, false)));

    assertThat(summary.includedCents()).isEqualTo(1000);
    assertThat(summary.total()).isEqualTo(2);
  }

  @Test
  void multipliesQuantityInThousandths() {
    // 1,5 kg a R$ 25,90 = R$ 38,85
    Totals.Summary summary = Totals.of(List.of(item("arroz", 1500, 2590, true)));

    assertThat(summary.includedCents()).isEqualTo(3885);
  }

  @Test
  void roundsHalfUpWithoutFloatDrift() {
    // 0,333 kg a R$ 1,00 = R$ 0,333 -> 33 centavos
    Totals.Summary summary = Totals.of(List.of(item("x", 333, 100, true)));

    assertThat(summary.includedCents()).isEqualTo(33);
  }

  @Test
  void accumulatesTenItemsWithoutDrift() {
    List<Item> items =
        java.util.stream.IntStream.range(0, 10).mapToObj(i -> item("i" + i, 100, 10, true)).toList();

    assertThat(Totals.of(items).includedCents()).isEqualTo(10);
  }

  @Test
  void groupsQuantitiesByUnit() {
    Item kg =
        new Item("a", "a", "ALIMENTOS", 1500, "KG", 0, false, true, false, null, 0, null, null, "u");
    Totals.Summary summary = Totals.of(List.of(item("b", 3000, 0, true), kg));

    assertThat(summary.quantityMilliByUnit()).containsEntry("UN", 3000L).containsEntry("KG", 1500L);
  }
}
