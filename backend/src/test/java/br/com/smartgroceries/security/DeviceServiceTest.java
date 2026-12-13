package br.com.smartgroceries.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import br.com.smartgroceries.audit.AuditService;
import br.com.smartgroceries.domain.Store;
import br.com.smartgroceries.web.ApiException;
import com.google.api.core.ApiFuture;
import com.google.cloud.firestore.DocumentReference;
import com.google.cloud.firestore.DocumentSnapshot;
import com.google.firebase.ErrorCode;
import com.google.firebase.auth.AuthErrorCode;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseAuthException;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

class DeviceServiceTest {

  private final Store store = mock(Store.class);
  private final FirebaseAuth auth = mock(FirebaseAuth.class);
  private final AuditService audit = mock(AuditService.class);
  private final TokenVerifier verifier = mock(TokenVerifier.class);
  private final DeviceService service = new DeviceService(store, auth, audit, verifier, 10);

  @Test
  void keyMustLookLikeARealSecret() {
    assertThatThrownBy(() -> DeviceService.validKey("curta"))
        .isInstanceOf(ApiException.class)
        .extracting(e -> ((ApiException) e).code())
        .isEqualTo("invalid_device_key");
    assertThat(DeviceService.validKey("a".repeat(43))).hasSize(43);
  }

  @Test
  void unknownDeviceIsNotFound() throws Exception {
    whenDeviceExists(false, null);

    assertThatThrownBy(() -> service.recover("a".repeat(43)))
        .extracting(e -> ((ApiException) e).code())
        .isEqualTo("not_found");
  }

  @Test
  void knownDeviceReceivesCustomToken() throws Exception {
    whenDeviceExists(true, "u1");
    when(auth.getUser("u1")).thenReturn(mock(com.google.firebase.auth.UserRecord.class));
    when(auth.createCustomToken("u1")).thenReturn("custom-token");

    assertThat(service.recover("a".repeat(43))).isEqualTo("custom-token");
  }
  @Test
  void forgetDeletesTheBindingAndRevokesOldTokens() throws Exception {
    whenDeviceExists(true, "u1");

    service.forget("a".repeat(43));

    verify(auth).revokeRefreshTokens("u1");
    verify(verifier).invalidateUid("u1");
  }

  @Test
  void deletedFirebaseUserIsGoneNotUnavailable() throws Exception {
    whenDeviceExists(true, "u1");
    when(auth.getUser(anyString()))
        .thenThrow(
            new FirebaseAuthException(
                ErrorCode.NOT_FOUND, "missing", null, null, AuthErrorCode.USER_NOT_FOUND));

    assertThatThrownBy(() -> service.recover("a".repeat(43)))
        .extracting(e -> ((ApiException) e).status())
        .isEqualTo(HttpStatus.GONE);
  }

  private void whenDeviceExists(boolean exists, String uid) throws Exception {
    String hash = DeviceService.hash("a".repeat(43));
    DocumentReference ref = mock(DocumentReference.class);
    DocumentSnapshot doc = mock(DocumentSnapshot.class);
    @SuppressWarnings("unchecked")
    ApiFuture<DocumentSnapshot> read = mock(ApiFuture.class);
    @SuppressWarnings("unchecked")
    ApiFuture<com.google.cloud.firestore.WriteResult> write = mock(ApiFuture.class);
    when(store.device(hash)).thenReturn(ref);
    when(ref.get()).thenReturn(read);
    when(read.get(15, TimeUnit.SECONDS)).thenReturn(doc);
    when(doc.exists()).thenReturn(exists);
    when(doc.get("uid")).thenReturn(uid);
    when(ref.update(eq("lastSeenAt"), any())).thenReturn(write);
    when(ref.delete()).thenReturn(write);
    when(write.get(15, TimeUnit.SECONDS))
        .thenReturn(mock(com.google.cloud.firestore.WriteResult.class));
    if (uid != null) {
      DocumentReference deletionRef = mock(DocumentReference.class);
      DocumentSnapshot deletionDoc = mock(DocumentSnapshot.class);
      @SuppressWarnings("unchecked")
      ApiFuture<DocumentSnapshot> deletionRead = mock(ApiFuture.class);
      when(store.deletion(uid)).thenReturn(deletionRef);
      when(deletionRef.get()).thenReturn(deletionRead);
      when(deletionRead.get(15, TimeUnit.SECONDS)).thenReturn(deletionDoc);
      when(deletionDoc.exists()).thenReturn(false);
    }
  }
}
