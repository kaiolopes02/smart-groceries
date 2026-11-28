package br.com.smartgroceries.item;

import br.com.smartgroceries.domain.Category;
import br.com.smartgroceries.domain.Unit;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;

public final class ItemDtos {

  private ItemDtos() {}

  /** version é obrigatória em PATCH: concorrência otimista. */
  public record Input(
      @NotBlank @Size(max = 120) String name,
      @NotNull Category category,
      @NotNull @DecimalMin("0.001") @DecimalMax("999999.999") @Digits(integer = 6, fraction = 3)
          BigDecimal quantity,
      @NotNull Unit unit,
      @Min(0) @Max(100000000) Long priceCents,
      Boolean bought,
      Boolean includedInTotal,
      Boolean recurring,
      Long version,
      @Size(max = 64) String clientRequestId) {}

  public record Bulk(@NotBlank String action) {}
}
