package br.com.smartgroceries.audit;

import br.com.smartgroceries.domain.Store;
import br.com.smartgroceries.domain.Text;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/** Trilha de auditoria pseudonimizada. Nunca grava e-mail nem nome. */
@Service
public class AuditService {

  private static final Logger log = LoggerFactory.getLogger(AuditService.class);
  private final Store store;
  private final String salt;

  public AuditService(Store store, @Value("${app.audit.salt}") String salt) {
    this.store = store;
    this.salt = salt;
  }

  public void log(String event, String uid, String resource, String result) {
    try {
      store
          .audits()
          .document()
          .set(
              Map.of(
                  "event", event,
                  "uidHash", hash(uid),
                  "resource", Text.clean(resource),
                  "result", result,
                  "at", Store.ts(Instant.now()),
                  // TTL do Firestore remove a trilha após 12 meses.
                  "expiresAt", Store.ts(Instant.now().plusSeconds(365L * 24 * 3600))));
    } catch (RuntimeException e) {
      // Auditoria não pode derrubar a operação principal; o erro fica no log estruturado.
      log.error("audit_write_failed event={}", event, e);
    }
  }

  private String hash(String uid) {
    try {
      byte[] digest =
          MessageDigest.getInstance("SHA-256")
              .digest((salt + "|" + uid).getBytes(StandardCharsets.UTF_8));
      return HexFormat.of().formatHex(digest).substring(0, 32);
    } catch (Exception e) {
      return "unknown";
    }
  }
}
