package br.com.smartgroceries.security;

import br.com.smartgroceries.audit.AuditService;
import br.com.smartgroceries.domain.Store;
import br.com.smartgroceries.web.ApiException;
import com.google.cloud.firestore.DocumentReference;
import com.google.cloud.firestore.DocumentSnapshot;
import com.google.firebase.auth.AuthErrorCode;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseAuthException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.HexFormat;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/**
 * Vínculo entre um navegador e a sessão anônima. Guarda só o hash da chave:
 * a chave local é a única prova de posse do dispositivo.
 */
@Service
public class DeviceService {

  private final Store store;
  private final FirebaseAuth auth;
  private final AuditService audit;
  private final TokenVerifier verifier;
  private final int maxDevices;

  public DeviceService(
      Store store,
      FirebaseAuth auth,
      AuditService audit,
      TokenVerifier verifier,
      @Value("${app.limits.max-devices:10}") int maxDevices) {
    this.store = store;
    this.auth = auth;
    this.audit = audit;
    this.verifier = verifier;
    this.maxDevices = maxDevices;
  }

  /** Idempotente: o mesmo aparelho pode registrar de novo na mesma sessão. */
  public void register(String uid, String rawKey) {
    if (Store.await(store.deletion(uid).get()).exists()) {
      throw ApiException.forbidden("account_deleted", "Esta conta foi excluída.");
    }
    String hash = hash(validKey(rawKey));
    var existing =
        Store.awaitValue(store.devices().whereEqualTo("uid", uid).limit(maxDevices + 1).get())
            .getDocuments();
    boolean alreadyLinked = existing.stream().anyMatch(doc -> doc.getId().equals(hash));
    if (!alreadyLinked && existing.size() >= maxDevices) {
      throw ApiException.conflict(
          "too_many_devices", "Este usuário já tem o número máximo de aparelhos vinculados.");
    }
    DocumentReference ref = store.device(hash);
    Instant now = Instant.now();
    Store.awaitValue(
        store
            .db()
            .runTransaction(
                tx -> {
                  DocumentSnapshot doc = Store.txGet(tx, ref);
                  if (doc.exists()) {
                    String owner = Store.str(doc, "uid");
                    if (!uid.equals(owner)) {
                      throw ApiException.conflict(
                          "device_owned", "Este aparelho já está vinculado a outra sessão.");
                    }
                    tx.update(ref, "lastSeenAt", Store.ts(now));
                  } else {
                    tx.set(
                        ref,
                        Store.map(
                            "uid", uid,
                            "createdAt", Store.ts(now),
                            "lastSeenAt", Store.ts(now)));
                  }
                  return null;
                }));
    audit.log("device_registered", uid, "device", "ok");
  }

  /** Remove o vínculo a partir da própria chave. Serve para "começar uma família nova". */
  public void forget(String rawKey) {
    String hash = hash(validKey(rawKey));
    DocumentSnapshot doc = Store.await(store.device(hash).get());
    if (!doc.exists()) {
      throw ApiException.notFound("Aparelho não reconhecido.");
    }
    String uid = Store.str(doc, "uid");
    Store.awaitValue(store.device(hash).delete());
    if (uid != null && !uid.isBlank()) {
      verifier.invalidateUid(uid);
      try {
        auth.revokeRefreshTokens(uid);
      } catch (FirebaseAuthException e) {
        throw new ApiException(
            HttpStatus.SERVICE_UNAVAILABLE,
            "auth_unavailable",
            "Não foi possível revogar a sessão agora. Tente de novo.");
      }
      audit.log("device_forgotten", uid, "device", "ok");
    }
  }

  /** Remove todos os vínculos deste uid e invalida refresh tokens de aparelhos perdidos. */
  public void revoke(String uid) {
    var docs =
        Store.awaitValue(store.devices().whereEqualTo("uid", uid).limit(maxDevices + 50).get())
            .getDocuments();
    for (var doc : docs) {
      Store.awaitValue(doc.getReference().delete());
    }
    verifier.invalidateUid(uid);
    try {
      auth.revokeRefreshTokens(uid);
    } catch (FirebaseAuthException e) {
      throw new ApiException(
          HttpStatus.SERVICE_UNAVAILABLE,
          "auth_unavailable",
          "Não foi possível revogar a sessão agora. Tente de novo.");
    }
    audit.log("device_revoked", uid, "device", "ok");
  }

  /** Devolve um token do Firebase para o uid vinculado; a chave nunca vai ao banco. */
  public String recover(String rawKey) {
    String hash = hash(validKey(rawKey));
    DocumentSnapshot doc = Store.await(store.device(hash).get());
    if (!doc.exists()) {
      throw ApiException.notFound("Aparelho não reconhecido.");
    }
    String uid = Store.str(doc, "uid");
    if (uid == null || uid.isBlank()) {
      throw ApiException.notFound("Aparelho não reconhecido.");
    }
    if (Store.await(store.deletion(uid).get()).exists()) {
      throw new ApiException(
          HttpStatus.GONE,
          "device_user_missing",
          "A sessão deste aparelho não existe mais. Entre por um convite da família.");
    }
    try {
      // createCustomToken assina localmente; só getUser confirma que a conta ainda existe.
      auth.getUser(uid);
    } catch (FirebaseAuthException e) {
      if (e.getAuthErrorCode() == AuthErrorCode.USER_NOT_FOUND) {
        throw new ApiException(
            HttpStatus.GONE,
            "device_user_missing",
            "A sessão deste aparelho não existe mais. Entre por um convite da família.");
      }
      throw new ApiException(
          HttpStatus.SERVICE_UNAVAILABLE,
          "auth_unavailable",
          "Não foi possível restaurar a sessão agora. Tente de novo.");
    }
    try {
      String token = auth.createCustomToken(uid);
      Store.awaitValue(store.device(hash).update("lastSeenAt", Store.ts(Instant.now())));
      audit.log("device_recovered", uid, "device", "ok");
      return token;
    } catch (FirebaseAuthException e) {
      throw new ApiException(
          HttpStatus.SERVICE_UNAVAILABLE,
          "auth_unavailable",
          "Não foi possível restaurar a sessão agora. Tente de novo.");
    }
  }

  static String validKey(String raw) {
    String key = raw == null ? "" : raw.trim();
    if (key.length() < 32 || key.length() > 128 || !key.matches("[A-Za-z0-9_-]+")) {
      throw ApiException.badRequest("invalid_device_key", "Chave de aparelho inválida.");
    }
    return key;
  }

  static String hash(String key) {
    try {
      byte[] digest =
          MessageDigest.getInstance("SHA-256").digest(key.getBytes(StandardCharsets.UTF_8));
      return HexFormat.of().formatHex(digest);
    } catch (Exception e) {
      throw new IllegalStateException("hash_failed", e);
    }
  }
}
