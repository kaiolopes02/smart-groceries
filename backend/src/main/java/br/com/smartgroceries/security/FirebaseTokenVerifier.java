package br.com.smartgroceries.security;

import br.com.smartgroceries.web.ApiException;
import com.google.firebase.ErrorCode;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseAuthException;
import com.google.firebase.auth.FirebaseToken;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(name = "app.auth.mode", havingValue = "firebase", matchIfMissing = true)
public class FirebaseTokenVerifier implements TokenVerifier {

  /** Erros que dizem "este token não vale"; qualquer outro é indisponibilidade. */
  private static final Set<String> INVALID_CODES =
      Set.of(
          "INVALID_ID_TOKEN",
          "EXPIRED_ID_TOKEN",
          "REVOKED_ID_TOKEN",
          "USER_DISABLED",
          "USER_NOT_FOUND",
          "TENANT_ID_MISMATCH",
          "TENANT_NOT_FOUND");

  private static final int MAX_CACHE_ENTRIES = 10_000;

  private final FirebaseAuth auth;
  private final long cacheTtlMs;
  private final Map<String, CacheEntry> cache = new ConcurrentHashMap<>();

  public FirebaseTokenVerifier(
      FirebaseAuth auth, @Value("${app.auth.token-cache-seconds:30}") long cacheSeconds) {
    this.auth = auth;
    this.cacheTtlMs = Math.max(0, cacheSeconds) * 1000;
  }

  @Override
  public void invalidateUid(String uid) {
    if (uid == null || uid.isBlank()) {
      return;
    }
    cache.entrySet().removeIf(entry -> uid.equals(entry.getValue().user().uid()));
  }

  @Override
  public AppUser verify(String token) {
    if (token == null || token.isBlank()) {
      throw ApiException.unauthorized();
    }
    String key = hash(token);
    CacheEntry cached = cache.get(key);
    long now = System.currentTimeMillis();
    if (cached != null && cached.expiresAt() > now) {
      return cached.user();
    }
    try {
      FirebaseToken decoded = auth.verifyIdToken(token, true);
      Object verified = decoded.getClaims().get("email_verified");
      Object provider = decoded.getClaims().get("firebase.sign_in_provider");
      // Recuperação por custom token continua sendo a mesma sessão anônima do produto.
      boolean anonymous =
          "anonymous".equals(provider)
              || ("custom".equals(provider) && decoded.getEmail() == null);
      AppUser user =
          new AppUser(
              decoded.getUid(),
              decoded.getEmail(),
              Boolean.TRUE.equals(verified),
              anonymous);
      if (cacheTtlMs > 0) {
        if (cache.size() >= MAX_CACHE_ENTRIES) {
          cache.clear();
        }
        Object exp = decoded.getClaims().get("exp");
        long cacheUntil =
            exp instanceof Number number
                ? Math.min(now + cacheTtlMs, number.longValue() * 1000)
                : now + cacheTtlMs;
        if (cacheUntil > now) {
          cache.put(key, new CacheEntry(user, cacheUntil));
        }
      }
      return user;
    } catch (FirebaseAuthException e) {
      if (isInvalid(e)) {
        throw ApiException.unauthorized();
      }
      throw authUnavailable();
    } catch (IllegalArgumentException e) {
      throw ApiException.unauthorized();
    }
  }

  private static boolean isInvalid(FirebaseAuthException e) {
    if (e.getAuthErrorCode() != null) {
      return INVALID_CODES.contains(e.getAuthErrorCode().name());
    }
    // Token malformado ou grande demais chega como INVALID_ARGUMENT sem AuthErrorCode.
    return e.getErrorCode() == ErrorCode.INVALID_ARGUMENT;
  }

  private static ApiException authUnavailable() {
    return new ApiException(
        org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE,
        "auth_unavailable",
        "Não foi possível validar a sessão agora. Tente de novo.");
  }

  private static String hash(String token) {
    try {
      byte[] digest =
          MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8));
      return HexFormat.of().formatHex(digest);
    } catch (Exception e) {
      throw new IllegalStateException("hash_failed", e);
    }
  }

  private record CacheEntry(AppUser user, long expiresAt) {}
}
