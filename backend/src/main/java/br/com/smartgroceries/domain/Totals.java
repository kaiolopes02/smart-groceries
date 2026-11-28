package br.com.smartgroceries.domain;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public final class Totals {

  private Totals() {}

  public record Summary(
      long includedCents, int total, int bought, Map<String, Long> quantityMilliByUnit) {}

  public static Summary of(List<Item> items) {
    long cents = 0;
    int bought = 0;
    Map<String, Long> byUnit = new LinkedHashMap<>();
    for (Item item : items) {
      if (item.includedInTotal()) {
        cents += item.subtotalCents();
      }
      if (item.bought()) {
        bought++;
      }
      byUnit.merge(item.unit(), item.quantityMilli(), Long::sum);
    }
    return new Summary(cents, items.size(), bought, byUnit);
  }
}
