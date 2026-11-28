package br.com.smartgroceries.security;

import br.com.smartgroceries.web.ApiException;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseAuthException;
import com.google.firebase.auth.FirebaseToken;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(name = "app.auth.mode", havingValue = "firebase", matchIfMissing = true)
public class FirebaseTokenVerifier implements TokenVerifier {

  private final FirebaseAuth auth;

  public FirebaseTokenVerifier(FirebaseAuth auth) {
    this.auth = auth;
  }

  @Override
  public AppUser verify(String token) {
    try {
      FirebaseToken decoded = auth.verifyIdToken(token, true);
      Object verified = decoded.getClaims().get("email_verified");
      Object provider = decoded.getClaims().get("firebase.sign_in_provider");
      boolean anonymous = "anonymous".equals(provider);
      return new AppUser(
          decoded.getUid(), decoded.getEmail(), Boolean.TRUE.equals(verified), anonymous);
    } catch (FirebaseAuthException | IllegalArgumentException e) {
      throw ApiException.unauthorized();
    }
  }
}
