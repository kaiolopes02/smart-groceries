package br.com.smartgroceries.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import br.com.smartgroceries.privacy.PrivacyService;
import com.fasterxml.jackson.databind.JsonNode;
import com.google.cloud.Timestamp;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;

class PrivacyIT extends ApiIT {

  @Autowired private PrivacyService privacy;

  @Test
  void exportContainsProfileHouseholdAndConsents() throws Exception {
    String uid = newUid();
    createHousehold(uid, "Casa");
    createItem(uid, "Arroz", 1000);

    mvc.perform(
            post("/api/privacy/consents")
                .header("Authorization", bearer(uid))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"type\":\"PRIVACY_POLICY\",\"version\":\"1.0\",\"accepted\":true}"))
        .andExpect(status().isOk());

    JsonNode export =
        body(
            mvc.perform(get("/api/privacy/export").header("Authorization", bearer(uid)))
                .andExpect(status().isOk())
                .andReturn());
    assertThat(export.get("profile").get("uid").asText()).isEqualTo(uid);
    assertThat(export.get("household").get("name").asText()).isEqualTo("Casa");
    assertThat(export.get("items")).hasSize(1);
    assertThat(export.get("items").get(0).has("updatedBy")).isFalse();
    assertThat(export.get("consents")).hasSize(1);
  }

  @Test
  void consentCanBeRevoked() throws Exception {
    String uid = newUid();
    createHousehold(uid, "Casa");
    JsonNode consent =
        body(
            mvc.perform(
                    post("/api/privacy/consents")
                        .header("Authorization", bearer(uid))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                            "{\"type\":\"OPTIONAL_COMMUNICATIONS\",\"version\":\"1.0\",\"accepted\":true}"))
                .andExpect(status().isOk())
                .andReturn());
    String id = consent.get("id").asText();

    JsonNode revoked =
        body(
            mvc.perform(
                    post("/api/privacy/consents/" + id + "/revoke")
                        .header("Authorization", bearer(uid)))
                .andExpect(status().isOk())
                .andReturn());
    assertThat(revoked.get("revokedAt").isNull()).isFalse();
  }

  @Test
  void currentAcceptanceRequiresBothDocumentsAtCurrentVersion() throws Exception {
    String uid = newUid();
    assertThat(privacy.hasCurrentAcceptance(uid)).isFalse();

    mvc.perform(
            post("/api/privacy/consents")
                .header("Authorization", bearer(uid))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"type\":\"TERMS_OF_USE\",\"version\":\"2.0\",\"accepted\":true}"))
        .andExpect(status().isOk());
    assertThat(privacy.hasCurrentAcceptance(uid)).isFalse();

    mvc.perform(
            post("/api/privacy/consents")
                .header("Authorization", bearer(uid))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"type\":\"PRIVACY_POLICY\",\"version\":\"2.0\",\"accepted\":true}"))
        .andExpect(status().isOk());
    assertThat(privacy.hasCurrentAcceptance(uid)).isTrue();
  }

  @Test
  void termsConsentCannotBeRevoked() throws Exception {
    String uid = newUid();
    createHousehold(uid, "Casa");
    JsonNode consent =
        body(
            mvc.perform(
                    post("/api/privacy/consents")
                        .header("Authorization", bearer(uid))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                            "{\"type\":\"TERMS_OF_USE\",\"version\":\"2.0\",\"accepted\":true}"))
                .andExpect(status().isOk())
                .andReturn());
    String id = consent.get("id").asText();

    mvc.perform(
            post("/api/privacy/consents/" + id + "/revoke")
                .header("Authorization", bearer(uid)))
        .andExpect(status().isBadRequest());
  }

  @Test
  void exportIncludesPurchaseLineItems() throws Exception {
    String uid = newUid();
    createHousehold(uid, "Casa");
    createItem(uid, "Café", 2500);
    mvc.perform(post("/api/purchases/finish").header("Authorization", bearer(uid)))
        .andExpect(status().isOk());

    JsonNode export =
        body(
            mvc.perform(get("/api/privacy/export").header("Authorization", bearer(uid)))
                .andExpect(status().isOk())
                .andReturn());
    assertThat(export.get("purchases")).hasSize(1);
    assertThat(export.get("purchases").get(0).get("items")).hasSize(1);
    assertThat(export.get("purchases").get(0).get("items").get(0).get("name").asText())
        .isEqualTo("Café");
  }

  @Test
  void invalidConsentTypeIsRejected() throws Exception {
    String uid = newUid();
    createHousehold(uid, "Casa");
    mvc.perform(
            post("/api/privacy/consents")
                .header("Authorization", bearer(uid))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"type\":\"MARKETING\",\"version\":\"1.0\",\"accepted\":true}"))
        .andExpect(status().isBadRequest());
  }

  @Test
  void deletedAccountCannotBeRecreatedByCachedToken() throws Exception {
    String uid = newUid();
    createHousehold(uid, "Casa");

    mvc.perform(delete("/api/privacy/account").header("Authorization", bearer(uid)))
        .andExpect(status().isOk());

    mvc.perform(get("/api/me").header("Authorization", bearer(uid)))
        .andExpect(status().isGone());
  }

  @Test
  void retryFinishesDeletionWithoutTheApp() throws Exception {
    String uid = newUid();
    createHousehold(uid, "Casa");
    createItem(uid, "Arroz", 1000);
    Timestamp now = Timestamp.now();
    firestore
        .collection("deletions")
        .document(uid)
        .set(
            Map.of(
                "at", now,
                "expiresAt", Timestamp.ofTimeSecondsAndNanos(now.getSeconds() + 2_592_000, 0),
                "status", "PENDING",
                "attempts", 1,
                "nextAttemptAt", now))
        .get();

    privacy.retryDeletions();

    assertThat(firestore.collection("users").document(uid).get().get().exists()).isFalse();
    assertThat(
            firestore.collection("deletions").document(uid).get().get().getString("status"))
        .isEqualTo("DONE");
    // O tombstone continua bloqueando a recriação pelo token antigo.
    mvc.perform(get("/api/me").header("Authorization", bearer(uid)))
        .andExpect(status().isGone());
  }

  @Test
  void retryNeverDeletesAHouseholdWhereTheUidIsNotAMember() throws Exception {
    String heir = newUid();
    String hid = createHousehold(heir, "Casa do herdeiro");
    createItem(heir, "Café", 2000);

    // Simula falha depois da transferência: o uid ainda aponta para a família, mas já não é membro.
    String deleted = newUid();
    firestore
        .collection("users")
        .document(deleted)
        .set(Map.of("householdId", hid, "createdAt", Timestamp.now()))
        .get();

    mvc.perform(delete("/api/privacy/account").header("Authorization", bearer(deleted)))
        .andExpect(status().isOk());

    assertThat(firestore.collection("households").document(hid).get().get().exists()).isTrue();
    assertThat(
            firestore
                .collection("households")
                .document(hid)
                .collection("items")
                .get()
                .get()
                .isEmpty())
        .isFalse();
  }

  @Test
  void deletingTwiceFinishesAnInterruptedDeletion() throws Exception {
    String uid = newUid();
    createHousehold(uid, "Casa");

    mvc.perform(delete("/api/privacy/account").header("Authorization", bearer(uid)))
        .andExpect(status().isOk());
    mvc.perform(delete("/api/privacy/account").header("Authorization", bearer(uid)))
        .andExpect(status().isOk());

    mvc.perform(get("/api/me").header("Authorization", bearer(uid))).andExpect(status().isGone());
  }

  @Test
  void deletingSoleOwnerRemovesHousehold() throws Exception {
    String uid = newUid();
    createHousehold(uid, "Casa");
    createItem(uid, "Arroz", 1000);

    mvc.perform(delete("/api/privacy/account").header("Authorization", bearer(uid)))
        .andExpect(status().isOk());

    mvc.perform(get("/api/households/current").header("Authorization", bearer(uid)))
        .andExpect(status().isConflict());
  }

  @Test
  void deletingOwnerTransfersHouseholdToRemainingMember() throws Exception {
    String owner = newUid();
    String member = newUid();
    createHousehold(owner, "Casa");
    String token =
        body(
                mvc.perform(
                        post("/api/households/current/invites").header("Authorization", bearer(owner)))
                    .andReturn())
            .get("token")
            .asText();
    mvc.perform(
            post("/api/invites/" + token + "/accept").header("Authorization", bearer(member)))
        .andExpect(status().isOk());

    mvc.perform(delete("/api/privacy/account").header("Authorization", bearer(owner)))
        .andExpect(status().isOk());

    JsonNode current =
        body(
            mvc.perform(get("/api/households/current").header("Authorization", bearer(member)))
                .andExpect(status().isOk())
                .andReturn());
    assertThat(current.get("ownerUid").asText()).isEqualTo(member);
    assertThat(current.get("role").asText()).isEqualTo("OWNER");
  }
}
