package br.com.smartgroceries.security;

import br.com.smartgroceries.web.ApiException;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/**
 * Verificador exclusivo de testes: aceita "uid", "anon:uid" ou "uid|unverified".
 * Ativo apenas com app.auth.mode=test; nunca é carregado em produção.
 */
@Component
@ConditionalOnProperty(name = "app.auth.mode", havingValue = "test")
public class TestTokenVerifier implements TokenVerifier {

  public TestTokenVerifier() {
    // Trava de produção: ativar o modo de teste fora do emulador desligaria a autenticação.
    if (System.getenv("FIRESTORE_EMULATOR_HOST") == null
        && System.getenv("FIREBASE_AUTH_EMULATOR_HOST") == null) {
      throw new IllegalStateException(
          "app.auth.mode=test exige um emulador local; recusando iniciar em produção.");
    }
  }

  @Override
  public AppUser verify(String token) {
    if (token == null || token.isBlank() || token.length() > 128) {
      throw ApiException.unauthorized();
    }
    boolean anonymous = token.startsWith("anon:");
    String value = anonymous ? token.substring("anon:".length()) : token;
    String[] parts = value.split("\\|", 2);
    boolean verified = parts.length == 1 || !"unverified".equals(parts[1]);
    return new AppUser(parts[0], parts[0] + "@example.test", verified, anonymous);
  }
}
