package br.com.smartgroceries.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import br.com.smartgroceries.web.ApiException;
import com.google.firebase.ErrorCode;
import com.google.firebase.auth.AuthErrorCode;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseAuthException;
import com.google.firebase.auth.FirebaseToken;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

class FirebaseTokenVerifierTest {

  private final FirebaseAuth auth = mock(FirebaseAuth.class);

  @Test
  void validTokenIsVerifiedOnceWithinCacheWindow() throws Exception {
    FirebaseToken token = mock(FirebaseToken.class);
    when(token.getUid()).thenReturn("u1");
    when(token.getEmail()).thenReturn(null);
    when(token.getClaims()).thenReturn(Map.of("firebase.sign_in_provider", "anonymous"));
    when(auth.verifyIdToken("good", true)).thenReturn(token);
    FirebaseTokenVerifier verifier = new FirebaseTokenVerifier(auth, 30);

    AppUser first = verifier.verify("good");
    AppUser second = verifier.verify("good");

    assertThat(first.uid()).isEqualTo("u1");
    assertThat(first.anonymous()).isTrue();
    assertThat(second.uid()).isEqualTo("u1");
    verify(auth, times(1)).verifyIdToken("good", true);
  }

  @Test
  void customTokenWithoutEmailKeepsAnonymousSemantics() throws Exception {
    FirebaseToken token = mock(FirebaseToken.class);
    when(token.getUid()).thenReturn("u1");
    when(token.getEmail()).thenReturn(null);
    when(token.getClaims()).thenReturn(Map.of("firebase.sign_in_provider", "custom"));
    when(auth.verifyIdToken("recovered", true)).thenReturn(token);
    FirebaseTokenVerifier verifier = new FirebaseTokenVerifier(auth, 30);

    assertThat(verifier.verify("recovered").anonymous()).isTrue();
  }

  @Test
  void invalidatingAUidForcesTheNextVerification() throws Exception {
    FirebaseToken token = mock(FirebaseToken.class);
    when(token.getUid()).thenReturn("u1");
    when(token.getEmail()).thenReturn(null);
    when(token.getClaims()).thenReturn(Map.of("firebase.sign_in_provider", "anonymous"));
    when(auth.verifyIdToken("good", true)).thenReturn(token);
    FirebaseTokenVerifier verifier = new FirebaseTokenVerifier(auth, 30);

    verifier.verify("good");
    verifier.invalidateUid("u1");
    verifier.verify("good");

    verify(auth, times(2)).verifyIdToken("good", true);
  }

  @Test
  void invalidatingAnotherUidKeepsTheCache() throws Exception {
    FirebaseToken token = mock(FirebaseToken.class);
    when(token.getUid()).thenReturn("u1");
    when(token.getEmail()).thenReturn(null);
    when(token.getClaims()).thenReturn(Map.of("firebase.sign_in_provider", "anonymous"));
    when(auth.verifyIdToken("good", true)).thenReturn(token);
    FirebaseTokenVerifier verifier = new FirebaseTokenVerifier(auth, 30);

    verifier.verify("good");
    verifier.invalidateUid("u2");
    verifier.verify("good");

    verify(auth, times(1)).verifyIdToken("good", true);
  }

  @Test
  void invalidTokenIsUnauthorized() throws Exception {    when(auth.verifyIdToken(anyString(), anyBoolean()))
        .thenThrow(authException(ErrorCode.UNAUTHENTICATED, AuthErrorCode.INVALID_ID_TOKEN));
    FirebaseTokenVerifier verifier = new FirebaseTokenVerifier(auth, 30);

    assertThatThrownBy(() -> verifier.verify("bad"))
        .isInstanceOf(ApiException.class)
        .extracting(e -> ((ApiException) e).status())
        .isEqualTo(HttpStatus.UNAUTHORIZED);
  }

  @Test
  void transientGoogleFailureIsServiceUnavailable() throws Exception {
    when(auth.verifyIdToken(anyString(), anyBoolean()))
        .thenThrow(authException(ErrorCode.UNAVAILABLE, null));
    FirebaseTokenVerifier verifier = new FirebaseTokenVerifier(auth, 30);

    assertThatThrownBy(() -> verifier.verify("token"))
        .isInstanceOf(ApiException.class)
        .extracting(e -> ((ApiException) e).status())
        .isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
  }

  @Test
  void certificateFetchFailureIsNotAnUnauthorized() throws Exception {
    when(auth.verifyIdToken(anyString(), anyBoolean()))
        .thenThrow(authException(ErrorCode.INTERNAL, AuthErrorCode.CERTIFICATE_FETCH_FAILED));
    FirebaseTokenVerifier verifier = new FirebaseTokenVerifier(auth, 30);

    assertThatThrownBy(() -> verifier.verify("token"))
        .extracting(e -> ((ApiException) e).status())
        .isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
  }

  private static FirebaseAuthException authException(ErrorCode code, AuthErrorCode authCode) {
    return new FirebaseAuthException(code, "test", null, null, authCode);
  }
}
