package br.com.smartgroceries.security;

public interface TokenVerifier {
  AppUser verify(String token);

  /** Derruba do cache os tokens já verificados deste uid (revogação e exclusão). */
  default void invalidateUid(String uid) {}
}
