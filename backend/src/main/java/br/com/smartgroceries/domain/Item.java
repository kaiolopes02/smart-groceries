package br.com.smartgroceries.domain;

import java.time.Instant;

public record Item(
    String id,
    String name,
    String category,
    long quantityMilli,
    String unit,
    long priceCents,
    boolean bought,
    boolean includedInTotal,
    boolean recurring,
    String favoriteId,
    long version,
    Instant createdAt,
    Instant updatedAt,
    String updatedBy) {

  public long subtotalCents() {
    // Arredonda meio para cima no centavo, sem float.
    return Math.floorDiv(priceCents * quantityMilli + 500, 1000);
  }
}
