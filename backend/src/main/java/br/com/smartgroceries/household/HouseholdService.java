package br.com.smartgroceries.household;

import br.com.smartgroceries.audit.AuditService;
import br.com.smartgroceries.domain.Store;
import br.com.smartgroceries.domain.Text;
import br.com.smartgroceries.security.AuthFilter;
import br.com.smartgroceries.web.ApiException;
import com.google.cloud.firestore.DocumentReference;
import com.google.cloud.firestore.DocumentSnapshot;
import com.google.cloud.firestore.QueryDocumentSnapshot;
import com.google.cloud.firestore.WriteBatch;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

@Service
public class HouseholdService {

  private static final Logger log = LoggerFactory.getLogger(HouseholdService.class);

  public static final String OWNER = "OWNER";
  public static final String MEMBER = "MEMBER";

  private final Store store;
  private final AuditService audit;
  private final SecureRandom random = new SecureRandom();
  private final long inviteTtlHours;
  private final int inviteMaxUses;

  public HouseholdService(
      Store store,
      AuditService audit,
      @Value("${app.invite.ttl-hours}") long inviteTtlHours,
      @Value("${app.invite.max-uses}") int inviteMaxUses) {
    this.store = store;
    this.audit = audit;
    this.inviteTtlHours = inviteTtlHours;
    this.inviteMaxUses = inviteMaxUses;
  }

  public record Membership(String householdId, String role) {
    public boolean isOwner() {
      return OWNER.equals(role);
    }
  }

  /** O vínculo vem do servidor (users/{uid}.householdId), nunca do cliente. */
  public Membership requireMember(String uid) {
    DocumentSnapshot user = Store.await(store.user(uid).get());
    String hid = Store.str(user, "householdId");
    if (hid == null || hid.isBlank()) {
      throw ApiException.conflict("no_household", "Você ainda não participa de uma família.");
    }
    DocumentSnapshot member = Store.await(store.member(hid, uid).get());
    if (!member.exists()) {
      throw ApiException.forbidden("not_a_member", "Sem acesso a esta família.");
    }
    return new Membership(hid, Store.str(member, "role"));
  }

  public Membership requireOwner(String uid) {
    Membership membership = requireMember(uid);
    if (!membership.isOwner()) {
      throw ApiException.forbidden("owner_required", "Apenas o proprietário pode fazer isso.");
    }
    return membership;
  }

  public Map<String, Object> create(String uid, String rawName) {
    String name = Text.clean(rawName);
    if (name.isBlank() || name.length() > 60) {
      throw ApiException.badRequest("invalid_name", "Nome da família deve ter 1 a 60 caracteres.");
    }
    DocumentReference household = store.db().collection("households").document();
    Instant now = Instant.now();
    Store.awaitValue(
        store
            .db()
            .runTransaction(
                tx -> {
                  DocumentSnapshot user = Store.txGet(tx, store.user(uid));
                  if (Store.str(user, "householdId") != null) {
                    throw ApiException.conflict(
                        "already_has_household", "Você já participa de uma família.");
                  }
                  tx.set(
                      household,
                      Store.map(
                          "name", name,
                          "ownerUid", uid,
                          "createdAt", Store.ts(now)));
                  tx.set(
                      store.member(household.getId(), uid),
                      Store.map("role", OWNER, "joinedAt", Store.ts(now)));
                  tx.set(store.user(uid), Store.map("householdId", household.getId()), com.google.cloud.firestore.SetOptions.merge());
                  return null;
                }));
    audit.log("household_created", uid, "household:" + household.getId(), "ok");
    return current(uid);
  }

  public Map<String, Object> current(String uid) {
    Membership membership = requireMember(uid);
    DocumentSnapshot household = Store.await(store.household(membership.householdId()).get());
    Map<String, Object> out = new LinkedHashMap<>();
    out.put("id", membership.householdId());
    out.put("name", Store.str(household, "name"));
    out.put("ownerUid", Store.str(household, "ownerUid"));
    out.put("role", membership.role());
    out.put("members", members(membership.householdId()));
    return out;
  }

  public void rename(String uid, String rawName) {
    Membership membership = requireOwner(uid);
    String name = Text.clean(rawName);
    if (name.isBlank() || name.length() > 60) {
      throw ApiException.badRequest("invalid_name", "Nome da família deve ter 1 a 60 caracteres.");
    }
    Store.awaitValue(store.household(membership.householdId()).update("name", name));
    audit.log("household_renamed", uid, "household:" + membership.householdId(), "ok");
  }

  public List<Map<String, Object>> members(String hid) {
    List<QueryDocumentSnapshot> docs =
        Store.awaitValue(store.household(hid).collection("members").get()).getDocuments();
    Map<String, String> names = new HashMap<>();
    if (!docs.isEmpty()) {
      try {
        DocumentReference[] refs =
            docs.stream().map(doc -> store.user(doc.getId())).toArray(DocumentReference[]::new);
        for (DocumentSnapshot user : Store.awaitValue(store.db().getAll(refs))) {
          names.put(user.getId(), Store.str(user, "displayName"));
        }
      } catch (RuntimeException e) {
        // Nome é enfeite: falha na leitura não pode derrubar a tela de família.
        log.warn("member_names_failed hid={}", hid, e);
      }
    }
    List<Map<String, Object>> out = new ArrayList<>();
    for (QueryDocumentSnapshot doc : docs) {
      Map<String, Object> m = new LinkedHashMap<>();
      m.put("uid", doc.getId());
      m.put("role", Store.str(doc, "role"));
      m.put("joinedAt", Store.instant(doc, "joinedAt"));
      m.put("displayName", names.get(doc.getId()));
      out.add(m);
    }
    return out;
  }

  public Map<String, Object> createInvite(String uid) {
    Membership membership = requireOwner(uid);
    byte[] raw = new byte[32];
    random.nextBytes(raw);
    String token = Base64.getUrlEncoder().withoutPadding().encodeToString(raw);
    Instant expiresAt = Instant.now().plusSeconds(inviteTtlHours * 3600);
    Store.awaitValue(
        store
            .invite(hash(token))
            .set(
                Store.map(
                    "householdId", membership.householdId(),
                    "expiresAt", Store.ts(expiresAt),
                    "maxUses", inviteMaxUses,
                    "uses", 0,
                    "createdBy", uid,
                    "createdAt", Store.ts(Instant.now()))));
    audit.log("invite_created", uid, "household:" + membership.householdId(), "ok");
    Map<String, Object> out = new LinkedHashMap<>();
    out.put("token", token);
    out.put("expiresAt", expiresAt);
    out.put("maxUses", inviteMaxUses);
    return out;
  }

  public Map<String, Object> acceptInvite(String uid, String token) {
    return acceptInvite(uid, token, false);
  }

  /** Valida o convite e troca de família na mesma transação. */
  public Map<String, Object> switchInvite(String uid, String token) {
    return acceptInvite(uid, token, true);
  }

  private Map<String, Object> acceptInvite(String uid, String token, boolean switchFamily) {
    String hash = hash(validToken(token));
    Instant now = Instant.now();
    String[] joinedHid = new String[1];
    String[] leftHid = new String[1];
    boolean[] leftSoloOwner = new boolean[1];
    Store.awaitValue(
        store
            .db()
            .runTransaction(
                tx -> {
                  DocumentSnapshot invite = Store.txGet(tx, store.invite(hash));
                  if (!invite.exists()) {
                    throw ApiException.notFound("Convite inválido ou expirado.");
                  }
                  Instant expiresAt = Store.instant(invite, "expiresAt");
                  long uses = Store.lng(invite, "uses", 0);
                  long maxUses = Store.lng(invite, "maxUses", 0);
                  if (expiresAt == null || expiresAt.isBefore(now) || uses >= maxUses) {
                    throw ApiException.notFound("Convite inválido ou expirado.");
                  }
                  DocumentSnapshot user = Store.txGet(tx, store.user(uid));
                  String currentHid = Store.str(user, "householdId");
                  String targetHid = Store.str(invite, "householdId");
                  if (targetHid == null
                      || !Store.txGet(tx, store.household(targetHid)).exists()) {
                    throw ApiException.notFound("Convite inválido ou expirado.");
                  }
                  if (targetHid.equals(currentHid)) {
                    throw ApiException.conflict(
                        "already_member", "Você já está nesta família.");
                  }
                  if (currentHid != null && !currentHid.isBlank()) {
                    if (!switchFamily) {
                      throw ApiException.conflict(
                          "already_has_household",
                          "Saia da família atual antes de entrar em outra.");
                    }
                    DocumentSnapshot member = Store.txGet(tx, store.member(currentHid, uid));
                    if (member.exists()) {
                      if (OWNER.equals(Store.str(member, "role"))) {
                        int members =
                            Store.txQuery(
                                    tx, store.household(currentHid).collection("members"))
                                .getDocuments()
                                .size();
                        if (members > 1) {
                          throw ApiException.conflict(
                              "transfer_required",
                              "Transfira a propriedade antes de sair da família.");
                        }
                        leftSoloOwner[0] = true;
                      }
                      tx.delete(store.member(currentHid, uid));
                    }
                    leftHid[0] = currentHid;
                  }
                  joinedHid[0] = targetHid;
                  tx.set(
                      store.member(targetHid, uid),
                      Store.map("role", MEMBER, "joinedAt", Store.ts(now)));
                  tx.set(
                      store.user(uid),
                      Store.map("householdId", targetHid),
                      com.google.cloud.firestore.SetOptions.merge());
                  long nextUses = uses + 1;
                  if (nextUses >= maxUses) {
                    tx.delete(store.invite(hash));
                  } else {
                    tx.update(store.invite(hash), "uses", nextUses);
                  }
                  return null;
                }));

    if (leftSoloOwner[0]) {
      // A troca já foi confirmada. Apaga a família antiga depois, sem desfazer a entrada.
      try {
        if (members(leftHid[0]).isEmpty()) {
          deleteHouseholdTree(leftHid[0]);
          audit.log("household_deleted", uid, "household:" + leftHid[0], "ok");
        } else {
          log.warn("household_delete_skipped hid={}", leftHid[0]);
          audit.log("household_delete_skipped", uid, "household:" + leftHid[0], "skipped");
        }
      } catch (RuntimeException e) {
        log.warn("household_delete_failed hid={}", leftHid[0], e);
        audit.log("household_delete_failed", uid, "household:" + leftHid[0], "failed");
      }
    }
    audit.log(
        "invite_accepted",
        uid,
        "household:" + joinedHid[0],
        leftHid[0] == null ? "ok" : "switched");
    return current(uid);
  }

  public void removeMember(String ownerUid, String targetUid) {
    Membership membership = requireOwner(ownerUid);
    if (ownerUid.equals(targetUid)) {
      throw ApiException.badRequest("cannot_remove_self", "Transfira a propriedade ou saia da família.");
    }
    if (!Store.await(store.member(membership.householdId(), targetUid).get()).exists()) {
      throw ApiException.notFound("Membro não encontrado.");
    }
    WriteBatch batch = store.db().batch();
    batch.delete(store.member(membership.householdId(), targetUid));
    batch.set(
        store.user(targetUid),
        Store.map("householdId", null),
        com.google.cloud.firestore.SetOptions.merge());
    Store.awaitValue(batch.commit());
    audit.log("member_removed", ownerUid, "household:" + membership.householdId(), "ok");
  }

  public void transferOwnership(String ownerUid, String targetUid) {
    Membership membership = requireOwner(ownerUid);
    String hid = membership.householdId();
    if (ownerUid.equals(targetUid)) {
      throw ApiException.badRequest("already_owner", "Você já é o proprietário.");
    }
    if (!Store.await(store.member(hid, targetUid).get()).exists()) {
      throw ApiException.notFound("Membro não encontrado.");
    }
    WriteBatch batch = store.db().batch();
    batch.update(store.member(hid, targetUid), "role", OWNER);
    batch.update(store.member(hid, ownerUid), "role", MEMBER);
    batch.update(store.household(hid), "ownerUid", targetUid);
    Store.awaitValue(batch.commit());
    audit.log("ownership_transferred", ownerUid, "household:" + hid, "ok");
  }

  public void leave(String uid) {
    Membership membership = requireMember(uid);
    String hid = membership.householdId();
    if (membership.isOwner() && members(hid).size() > 1) {
      throw ApiException.conflict(
          "transfer_required", "Transfira a propriedade antes de sair da família.");
    }
    if (membership.isOwner()) {
      deleteHouseholdTree(hid);
      audit.log("household_deleted", uid, "household:" + hid, "ok");
    } else {
      WriteBatch batch = store.db().batch();
      batch.delete(store.member(hid, uid));
      batch.set(
          store.user(uid),
          Store.map("householdId", null),
          com.google.cloud.firestore.SetOptions.merge());
      Store.awaitValue(batch.commit());
      audit.log("household_left", uid, "household:" + hid, "ok");
    }
  }

  public void deleteHouseholdTree(String hid) {
    // Primeiro solta os vínculos dos membros, antes de apagar os documentos de membro.
    List<QueryDocumentSnapshot> members =
        Store.awaitValue(store.household(hid).collection("members").get()).getDocuments();
    for (QueryDocumentSnapshot member : members) {
      Store.awaitValue(
          store
              .user(member.getId())
              .set(
                  Store.map("householdId", null),
                  com.google.cloud.firestore.SetOptions.merge()));
    }
    List<String> subcollections = List.of("items", "favorites", "purchases", "names", "members");
    for (String sub : subcollections) {
      List<QueryDocumentSnapshot> docs =
          Store.awaitValue(store.household(hid).collection(sub).get()).getDocuments();
      for (int i = 0; i < docs.size(); i += 400) {
        WriteBatch batch = store.db().batch();
        docs.subList(i, Math.min(i + 400, docs.size())).forEach(doc -> batch.delete(doc.getReference()));
        Store.awaitValue(batch.commit());
      }
    }
    // Convite de família apagada não pode recriar a família.
    List<QueryDocumentSnapshot> invites =
        Store.awaitValue(store.db().collection("invites").whereEqualTo("householdId", hid).get())
            .getDocuments();
    for (int i = 0; i < invites.size(); i += 400) {
      WriteBatch batch = store.db().batch();
      invites.subList(i, Math.min(i + 400, invites.size())).forEach(doc -> batch.delete(doc.getReference()));
      Store.awaitValue(batch.commit());
    }
    Store.awaitValue(store.household(hid).delete());
  }

  /** Informações mínimas para a tela de convite, sem revelar mais nada da família. */
  public Map<String, Object> inviteInfo(String token) {
    DocumentSnapshot invite = Store.await(store.invite(hash(validToken(token))).get());
    if (!invite.exists()) {
      throw ApiException.notFound("Convite inválido ou expirado.");
    }
    Instant expiresAt = Store.instant(invite, "expiresAt");
    long uses = Store.lng(invite, "uses", 0);
    long maxUses = Store.lng(invite, "maxUses", 0);
    if (expiresAt == null || expiresAt.isBefore(Instant.now()) || uses >= maxUses) {
      throw ApiException.notFound("Convite inválido ou expirado.");
    }
    DocumentSnapshot hh = Store.await(store.household(Store.str(invite, "householdId")).get());
    if (!hh.exists()) {
      throw ApiException.notFound("Convite inválido ou expirado.");
    }
    return Store.map(
        "householdId", Store.str(invite, "householdId"),
        "householdName", Store.str(hh, "name"),
        "expiresAt", expiresAt,
        "usesLeft", maxUses - uses);
  }

  private static String validToken(String token) {
    if (token == null || token.length() < 20 || token.length() > 200) {
      throw ApiException.notFound("Convite inválido.");
    }
    return token;
  }

  static String hash(String token) {    try {
      byte[] digest =
          MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8));
      return HexFormat.of().formatHex(digest);
    } catch (Exception e) {
      throw new IllegalStateException("hash_failed", e);
    }
  }

  public static String currentUid() {
    return AuthFilter.current().uid();
  }
}
