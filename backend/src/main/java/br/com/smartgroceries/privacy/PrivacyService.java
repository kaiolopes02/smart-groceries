package br.com.smartgroceries.privacy;

import br.com.smartgroceries.audit.AuditService;
import br.com.smartgroceries.domain.Store;
import br.com.smartgroceries.domain.Text;
import br.com.smartgroceries.household.HouseholdService;
import br.com.smartgroceries.item.ItemService;
import br.com.smartgroceries.security.TokenVerifier;
import br.com.smartgroceries.web.ApiException;
import com.google.cloud.firestore.DocumentReference;
import com.google.cloud.firestore.DocumentSnapshot;
import com.google.cloud.firestore.QueryDocumentSnapshot;
import com.google.cloud.firestore.WriteBatch;
import com.google.firebase.auth.AuthErrorCode;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseAuthException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

@Service
public class PrivacyService {

  private static final Logger log = LoggerFactory.getLogger(PrivacyService.class);
  private static final List<String> CONSENT_TYPES =
      List.of("TERMS_OF_USE", "PRIVACY_POLICY", "OPTIONAL_COMMUNICATIONS");

  private final Store store;
  private final HouseholdService household;
  private final ItemService items;
  private final AuditService audit;
  private final FirebaseAuth firebaseAuth;
  private final TokenVerifier tokenVerifier;
  private final boolean deleteAuthUser;
  private final String termsVersion;
  private final String privacyVersion;

  private static final String STATUS_PENDING = "PENDING";
  private static final String STATUS_RUNNING = "RUNNING";
  private static final String STATUS_DONE = "DONE";
  private static final long LEASE_SECONDS = 1_800;

  public PrivacyService(
      Store store,
      HouseholdService household,
      ItemService items,
      AuditService audit,
      FirebaseAuth firebaseAuth,
      TokenVerifier tokenVerifier,
      @Value("${app.firebase.delete-auth-user}") boolean deleteAuthUser,
      @Value("${app.legal.terms-version:2.0}") String termsVersion,
      @Value("${app.legal.privacy-version:2.0}") String privacyVersion) {
    this.store = store;
    this.household = household;
    this.items = items;
    this.audit = audit;
    this.firebaseAuth = firebaseAuth;
    this.tokenVerifier = tokenVerifier;
    this.deleteAuthUser = deleteAuthUser;
    this.termsVersion = termsVersion;
    this.privacyVersion = privacyVersion;
  }

  /** Aceite vigente dos dois documentos, sem registro revogado. */
  public boolean hasCurrentAcceptance(String uid) {
    boolean terms = false;
    boolean privacy = false;
    for (QueryDocumentSnapshot doc : Store.awaitValue(store.consents(uid).get()).getDocuments()) {
      if (!Store.bool(doc, "accepted", false) || Store.instant(doc, "revokedAt") != null) {
        continue;
      }
      String type = Store.str(doc, "type");
      String version = Store.str(doc, "version");
      terms |= "TERMS_OF_USE".equals(type) && termsVersion.equals(version);
      privacy |= "PRIVACY_POLICY".equals(type) && privacyVersion.equals(version);
    }
    return terms && privacy;
  }

  public List<Map<String, Object>> consents(String uid) {
    List<Map<String, Object>> out = new ArrayList<>();
    for (QueryDocumentSnapshot doc : Store.awaitValue(store.consents(uid).get()).getDocuments()) {
      out.add(consentView(doc));
    }
    return out;
  }

  public Map<String, Object> recordConsent(String uid, String type, String version, boolean accepted) {
    if (!CONSENT_TYPES.contains(type)) {
      throw ApiException.badRequest("invalid_consent", "Tipo de consentimento inválido.");
    }
    String cleanVersion = Text.clean(version);
    if (cleanVersion.isEmpty() || cleanVersion.length() > 20) {
      throw ApiException.badRequest("invalid_version", "Versão do texto inválida.");
    }
    var ref = store.consents(uid).document();
    Store.awaitValue(
        ref.set(
            Store.map(
                "type", type,
                "version", cleanVersion,
                "accepted", accepted,
                "at", Store.ts(Instant.now()))));
    audit.log("consent_recorded", uid, "consent:" + type, accepted ? "accepted" : "rejected");
    return consentView(Store.await(ref.get()));
  }

  public Map<String, Object> revokeConsent(String uid, String id) {
    var ref = store.consents(uid).document(id);
    DocumentSnapshot doc = Store.await(ref.get());
    if (!doc.exists()) {
      throw ApiException.notFound("Consentimento não encontrado.");
    }
    // Termos e política não são revogáveis: uma nova versão exige novo aceite.
    if (!"OPTIONAL_COMMUNICATIONS".equals(Store.str(doc, "type"))) {
      throw ApiException.badRequest(
          "consent_not_revocable", "Este consentimento não pode ser revogado.");
    }
    Store.awaitValue(ref.update("revokedAt", Store.ts(Instant.now())));
    audit.log("consent_revoked", uid, "consent:" + id, "ok");
    return consentView(Store.await(ref.get()));
  }

  /** Portabilidade: JSON legível por máquina, só com dados do titular e do agregado familiar. */
  public Map<String, Object> export(String uid) {
    Map<String, Object> out = new LinkedHashMap<>();
    out.put("generatedAt", Instant.now());
    DocumentSnapshot user = Store.await(store.user(uid).get());
    out.put(
        "profile",
        Store.map(
            "uid", uid,
            "displayName", Store.str(user, "displayName"),
            "theme", Store.str(user, "theme"),
            "createdAt", Store.instant(user, "createdAt")));
    String hid = Store.str(user, "householdId");
    if (hid != null) {
      DocumentSnapshot hh = Store.await(store.household(hid).get());
      List<Map<String, Object>> members = new ArrayList<>();
      for (Map<String, Object> member : household.members(hid)) {
        // Não exporta o uid de terceiros.
        members.add(
            Store.map("role", member.get("role"), "joinedAt", member.get("joinedAt")));
      }
      out.put(
          "household",
          Store.map(
              "id", hid,
              "name", Store.str(hh, "name"),
              "role", household.requireMember(uid).role(),
              "members", members));
      out.put(
          "items",
          items.loadItems(hid).stream()
              .map(
                  i ->
                      Store.map(
                          "id", i.id(),
                          "name", i.name(),
                          "category", i.category(),
                          "quantityMilli", i.quantityMilli(),
                          "unit", i.unit(),
                          "priceCents", i.priceCents(),
                          "bought", i.bought(),
                          "includedInTotal", i.includedInTotal(),
                          "recurring", i.recurring(),
                          "favoriteId", i.favoriteId(),
                          "version", i.version(),
                          "createdAt", i.createdAt(),
                          "updatedAt", i.updatedAt()))
              .toList());
      out.put(
          "favorites",
          Store.awaitValue(store.favorites(hid).get()).getDocuments().stream()
              .map(
                  d ->
                      Store.map(
                          "name", Store.str(d, "name"),
                          "category", Store.str(d, "category"),
                          "quantityMilli", Store.lng(d, "quantityMilli", 0),
                          "unit", Store.str(d, "unit"),
                          "priceCents", Store.lng(d, "priceCents", 0)))
              .toList());
      out.put(
          "purchases",
          Store.awaitValue(store.purchases(hid).get()).getDocuments().stream()
              .map(
                  d ->
                      Store.map(
                          "createdAt", Store.instant(d, "createdAt"),
                          "totalCents", Store.lng(d, "totalCents", 0),
                          "itemCount", Store.lng(d, "itemCount", 0),
                          "boughtCount", Store.lng(d, "boughtCount", 0),
                          "items", d.get("items")))
              .toList());
    }
    out.put("consents", consents(uid));
    out.put(
        "retention",
        Store.map(
            "purchasesMonths", 12,
            "auditLogsDays", 365,
            "expiredInvites", "removidos automaticamente pelo TTL do Firestore"));
    audit.log("data_exported", uid, "user", "ok");
    return out;
  }

  /** Eliminação com cascata. Família compartilhada é preservada para os demais membros. */
  public void deleteAccount(String uid) {
    Instant now = Instant.now();
    tokenVerifier.invalidateUid(uid);
    if (!claim(uid, now, true)) {
      // Já concluída ou em execução por outro worker: o resultado é o mesmo.
      return;
    }
    try {
      deleteAccountData(uid);
      markDone(uid);
    } catch (RuntimeException e) {
      try {
        scheduleRetry(uid, e);
      } catch (RuntimeException retryError) {
        log.error("deletion_retry_schedule_failed", retryError);
      }
      // Depois de qualquer escrita destrutiva o tombstone fica: o token em cache não pode
      // ressuscitar a conta. O job continua sozinho se o app não voltar.
      log.warn("account_delete_failed", e);
      throw e;
    }
  }

  /**
   * Reserva a exclusão para um worker. O write inicial acontece na mesma transação:
   * job e requisição nunca rodam a cascata ao mesmo tempo. Lease cobre queda do worker.
   */
  private boolean claim(String uid, Instant now, boolean createIfMissing) {
    return Store.awaitValue(
        store
            .db()
            .runTransaction(
                tx -> {
                  DocumentReference ref = store.deletion(uid);
                  DocumentSnapshot doc = Store.txGet(tx, ref);
                  if (!doc.exists()) {
                    if (!createIfMissing) {
                      return false;
                    }
                    tx.set(
                        ref,
                        Store.map(
                            "at", Store.ts(now),
                            "expiresAt", Store.ts(now.plusSeconds(30L * 24 * 3600)),
                            "status", STATUS_RUNNING,
                            "attempts", 1,
                            "lastAttemptAt", Store.ts(now),
                            "leaseUntil", Store.ts(now.plusSeconds(LEASE_SECONDS))));
                    return true;
                  }
                  if (STATUS_DONE.equals(Store.str(doc, "status"))) {
                    return false;
                  }
                  Instant lease = Store.instant(doc, "leaseUntil");
                  if (STATUS_RUNNING.equals(Store.str(doc, "status"))
                      && lease != null
                      && lease.isAfter(now)) {
                    return false;
                  }
                  long attempts = Store.lng(doc, "attempts", 0) + 1;
                  tx.update(
                      ref,
                      Store.map(
                          "status", STATUS_RUNNING,
                          "leaseUntil", Store.ts(now.plusSeconds(LEASE_SECONDS)),
                          "attempts", attempts,
                          "lastAttemptAt", Store.ts(now)));
                  return true;
                }));
  }

  private void markDone(String uid) {
    Instant now = Instant.now();
    Store.awaitValue(
        store
            .deletion(uid)
            .update(
                Store.map(
                    "status", STATUS_DONE,
                    "completedAt", Store.ts(now),
                    "leaseUntil", null,
                    "nextAttemptAt", null)));
  }

  private void scheduleRetry(String uid, RuntimeException error) {
    Instant now = Instant.now();
    Store.awaitValue(
        store
            .db()
            .runTransaction(
                tx -> {
                  DocumentReference ref = store.deletion(uid);
                  DocumentSnapshot doc = Store.txGet(tx, ref);
                  // Só o worker que ainda está RUNNING pode reagendar; DONE nunca volta.
                  if (!doc.exists() || !STATUS_RUNNING.equals(Store.str(doc, "status"))) {
                    return false;
                  }
                  long attempts = Store.lng(doc, "attempts", 1);
                  tx.update(
                      ref,
                      Store.map(
                          "status", STATUS_PENDING,
                          "nextAttemptAt", Store.ts(now.plusSeconds(backoffSeconds(attempts))),
                          "leaseUntil", null,
                          "lastError",
                              error instanceof ApiException api
                                  ? api.code()
                                  : error.getClass().getSimpleName()));
                  return true;
                }));
  }

  private static long backoffSeconds(long attempts) {
    return switch ((int) Math.min(attempts, 5)) {
      case 1 -> 60;
      case 2 -> 300;
      case 3 -> 1_800;
      case 4 -> 7_200;
      default -> 43_200;
    };
  }

  /** Retoma exclusões que falharam sem depender de o app abrir de novo. */
  @Scheduled(fixedRate = 60_000)
  public void retryDeletions() {
    Instant now = Instant.now();
    try {
      // Índice automático de campo único: due independe de status e não é entupido por backoff.
      var due =
          Store.awaitValue(
                  store
                      .db()
                      .collection("deletions")
                      .whereLessThanOrEqualTo("nextAttemptAt", Store.ts(now))
                      .limit(50)
                      .get())
              .getDocuments();
      for (QueryDocumentSnapshot doc : due) {
        if (STATUS_PENDING.equals(Store.str(doc, "status"))) {
          runDeletion(doc.getId(), now);
        }
      }
    } catch (RuntimeException e) {
      log.warn("deletion_retry_scan_failed", e);
    }
    try {
      // Worker que caiu no meio deixa RUNNING com lease vencido.
      var running =
          Store.awaitValue(
                  store
                      .db()
                      .collection("deletions")
                      .whereEqualTo("status", STATUS_RUNNING)
                      .limit(20)
                      .get())
              .getDocuments();
      for (QueryDocumentSnapshot doc : running) {
        Instant lease = Store.instant(doc, "leaseUntil");
        if (lease == null || !lease.isAfter(now)) {
          runDeletion(doc.getId(), now);
        }
      }
    } catch (RuntimeException e) {
      log.warn("deletion_retry_scan_failed", e);
    }
  }

  private void runDeletion(String uid, Instant now) {
    if (!claim(uid, now, false)) {
      return;
    }
    try {
      deleteAccountData(uid);
      markDone(uid);
    } catch (RuntimeException e) {
      try {
        scheduleRetry(uid, e);
      } catch (RuntimeException retryError) {
        log.error("deletion_retry_schedule_failed", retryError);
      }
      log.warn("deletion_retry_failed", e);
    }
  }

  private void deleteAccountData(String uid) {
    DocumentSnapshot user = Store.await(store.user(uid).get());
    String hid = Store.str(user, "householdId");
    if (hid != null && !hid.isBlank()) {
      DocumentSnapshot hh = Store.await(store.household(hid).get());
      List<Map<String, Object>> members = household.members(hid);
      String ownerUid = Store.str(hh, "ownerUid");
      // Retry após transferência: o uid já não é membro; nunca apagar a família do herdeiro.
      boolean member = members.stream().anyMatch(m -> uid.equals(String.valueOf(m.get("uid"))));
      if (member) {
        if (uid.equals(ownerUid) && members.size() > 1) {
          String heir =
              members.stream()
                  .map(m -> String.valueOf(m.get("uid")))
                  .filter(memberUid -> !uid.equals(memberUid))
                  .findFirst()
                  .orElseThrow();
          household.transferOwnership(uid, heir);
          removeMembership(uid, hid);
        } else if (members.size() <= 1) {
          household.deleteHouseholdTree(hid);
        } else {
          removeMembership(uid, hid);
        }
      } else if (uid.equals(ownerUid)) {
        // Dono sem documento de membro (dado antigo/inconsistente): a família é só dele.
        household.deleteHouseholdTree(hid);
      }
    }

    for (QueryDocumentSnapshot doc : Store.awaitValue(store.consents(uid).get()).getDocuments()) {
      Store.awaitValue(doc.getReference().delete());
    }
    // Sem o aparelho vinculado, um uid anônimo excluído não pode ser restaurado.
    for (QueryDocumentSnapshot doc :
        Store.awaitValue(
                store.db().collection("devices").whereEqualTo("uid", uid).get())
            .getDocuments()) {
      Store.awaitValue(doc.getReference().delete());
    }
    Store.awaitValue(store.user(uid).delete());

    if (deleteAuthUser) {
      try {
        firebaseAuth.deleteUser(uid);
      } catch (FirebaseAuthException e) {
        if (e.getAuthErrorCode() != AuthErrorCode.USER_NOT_FOUND) {
          throw new ApiException(
              org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE,
              "delete_incomplete",
              "A exclusão não terminou. Tente de novo.");
        }
      } catch (Exception e) {
        log.warn("auth_user_delete_failed");
        throw new ApiException(
            org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE,
            "delete_incomplete",
            "A exclusão não terminou. Tente de novo.");
      }
    }
    audit.log("account_deleted", uid, "user", "ok");
  }

  private void removeMembership(String uid, String hid) {
    WriteBatch batch = store.db().batch();
    batch.delete(store.member(hid, uid));
    Store.awaitValue(batch.commit());
  }

  /** Tombstones antigos não precisam mais bloquear o uid. */
  @Scheduled(fixedRate = 21_600_000)
  public void cleanupDeletions() {
    try {
      var expired =
          Store.awaitValue(
                  store
                      .db()
                      .collection("deletions")
                      .whereLessThan("expiresAt", Store.ts(Instant.now()))
                      .get())
              .getDocuments();
      for (QueryDocumentSnapshot doc : expired) {
        String status = Store.str(doc, "status");
        if (status == null) {
          // Tombstone da versão antiga: conclui a exclusão antes de liberar o uid.
          try {
            deleteAccount(doc.getId());
          } catch (RuntimeException e) {
            log.warn("deletion_legacy_retry_failed", e);
          }
        } else if (STATUS_DONE.equals(status)) {
          Store.awaitValue(doc.getReference().delete());
        } else {
          // Exclusão incompleta não pode sumir: o uid precisa continuar bloqueado.
          log.warn("deletion_expired_pending");
        }
      }
    } catch (RuntimeException e) {
      log.warn("deletion_cleanup_failed", e);
    }
  }

  private Map<String, Object> consentView(DocumentSnapshot doc) {
    Map<String, Object> out = new LinkedHashMap<>();
    out.put("id", doc.getId());
    out.put("type", Store.str(doc, "type"));
    out.put("version", Store.str(doc, "version"));
    out.put("accepted", Store.bool(doc, "accepted", false));
    out.put("at", Store.instant(doc, "at"));
    out.put("revokedAt", Store.instant(doc, "revokedAt"));
    return out;
  }
}
