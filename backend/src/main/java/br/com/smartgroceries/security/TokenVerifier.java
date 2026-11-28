package br.com.smartgroceries.security;

public interface TokenVerifier {
  AppUser verify(String token);
}
