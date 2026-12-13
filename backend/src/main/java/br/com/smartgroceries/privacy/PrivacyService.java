package br.com.smartgroceries.privacy;

import br.com.smartgroceries.audit.AuditService;
import br.com.smartgroceries.domain.Store;
import br.com.smartgroceries.domain.Text;
import br.com.smartgroceries.household.HouseholdService;
import br.com.smartgroceries.item.ItemService;
import br.com.smartgroceries.security.TokenVerifier;
import br.com.smartgroceries.web.ApiException;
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
    // Tombstone bloqueia /api/me durante a janela de cache do token. Some se a exclusão falhar.
    Instant now = Instant.now();
    tokenVerifier.invalidateUid(uid);
    Store.awaitValue(
        store
            .deletion(uid)
            .set(
                Store.map(
                    "at", Store.ts(now),
                    "expiresAt", Store.ts(now.plusSeconds(30L * 24 * 3600)))));
    try {
      deleteAccountData(uid);
    } catch (RuntimeException e) {
      // Depois de qualquer escrita destrutiva o tombstone fica: o token em cache não pode
      // ressuscitar a conta. O retry do DELETE não depende dele.
      log.warn("account_delete_failed");
      throw e;
    }
  }

  private void deleteAccountData(String uid) {
    DocumentSnapshot user = Store.await(store.user(uid).get());
    String hid = Store.str(user, "householdId");
    if (hid != null && !hid.isBlank()) {
      DocumentSnapshot hh = Store.await(store.household(hid).get());
      List<Map<String, Object>> members = household.members(hid);
      String ownerUid = Store.str(hh, "ownerUid");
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
        Store.awaitValue(doc.getReference().delete());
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
