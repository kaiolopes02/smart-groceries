package br.com.smartgroceries.domain;

import java.text.Normalizer;
import java.util.Locale;

public final class Text {

  private Text() {}

  /** Trim, colapsa espaços e normaliza para NFC. */
  public static String clean(String value) {
    if (value == null) {
      return "";
    }
    return Normalizer.normalize(value, Normalizer.Form.NFC)
        .replaceAll("[\\p{Cntrl}]", " ")
        .trim()
        .replaceAll("\\s{2,}", " ");
  }

  /** Chave de unicidade: sem acento e sem diferenciar maiúsculas. */
  public static String key(String value) {
    return Normalizer.normalize(clean(value), Normalizer.Form.NFD)
        .replaceAll("\\p{M}+", "")
        .toLowerCase(Locale.ROOT);
  }

  public static boolean blank(String value) {
    return value == null || value.isBlank();
  }
}
