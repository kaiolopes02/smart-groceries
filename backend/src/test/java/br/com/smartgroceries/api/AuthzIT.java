package br.com.smartgroceries.api;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;

/** Matriz de autorização: sem token, token inválido, outra família, papel insuficiente. */
class AuthzIT extends ApiIT {

  @Test
  void healthIsPublic() throws Exception {
    mvc.perform(get("/api/health")).andExpect(status().isOk());
  }

  @Test
  void sameOriginWithOriginHeaderIsNotRejectedByCors() throws Exception {
    // Simula o proxy: a requisição chega em HTTP, mas o navegador enxerga HTTPS.
    mvc.perform(
            get("/api/health")
                .header("Host", "smart-groceries-api.onrender.com")
                .header("X-Forwarded-Proto", "https")
                .header("Origin", "https://smart-groceries-api.onrender.com"))
        .andExpect(status().isOk())
        .andExpect(
            org.springframework.test.web.servlet.result.MockMvcResultMatchers.header()
                .string(
                    "Access-Control-Allow-Origin",
                    "https://smart-groceries-api.onrender.com"));
  }

  @Test
  void foreignOriginIsStillRejected() throws Exception {
    mvc.perform(get("/api/health").header("Origin", "https://evil.example"))
        .andExpect(status().isForbidden());
  }

  @Test
  void everyApiEndpointRequiresToken() throws Exception {
    mvc.perform(get("/api/items")).andExpect(status().isUnauthorized());
    mvc.perform(get("/api/me")).andExpect(status().isUnauthorized());
    mvc.perform(get("/api/households/current")).andExpect(status().isUnauthorized());
    mvc.perform(get("/api/purchases")).andExpect(status().isUnauthorized());
    mvc.perform(get("/api/privacy/export")).andExpect(status().isUnauthorized());
    mvc.perform(post("/api/items").contentType(MediaType.APPLICATION_JSON).content("{}"))
        .andExpect(status().isUnauthorized());
    mvc.perform(
            post("/api/devices")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"deviceKey\":\"" + "a".repeat(43) + "\"}"))
        .andExpect(status().isUnauthorized());
  }

  @Test
  void deviceRecoveryIsPublicAndLeaksNothingForUnknownKey() throws Exception {
    mvc.perform(
            post("/api/devices/recover")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"deviceKey\":\"" + "a".repeat(43) + "\"}"))
        .andExpect(status().isNotFound());
  }

  @Test
  void invalidTokenIsRejectedAsUnauthorized() throws Exception {
    // Token acima do limite do verificador: precisa sair 401 do filtro, nunca 500.
    mvc.perform(get("/api/items").header("Authorization", "Bearer " + "x".repeat(200)))
        .andExpect(status().isUnauthorized());
  }

  @Test
  void unverifiedEmailCannotWriteButCanRead() throws Exception {
    String uid = newUid();
    createHousehold(uid, "Casa");

    mvc.perform(
            post("/api/items")
                .header("Authorization", bearer(uid + "|unverified"))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"name\":\"Arroz\",\"category\":\"ALIMENTOS\",\"quantity\":1,\"unit\":\"UN\"}"))
        .andExpect(status().isForbidden());

    mvc.perform(get("/api/items").header("Authorization", bearer(uid + "|unverified")))
        .andExpect(status().isOk());
  }

  @Test
  void userCannotReadOrTouchAnotherHouseholdData() throws Exception {
    String alice = newUid();
    String bob = newUid();
    createHousehold(alice, "Casa da Alice");
    createHousehold(bob, "Casa do Bob");
    JsonNode aliceItem = createItem(alice, "Cafe", 1899);
    createItem(bob, "Leite", 599);

    JsonNode bobList =
        body(
            mvc.perform(get("/api/items").header("Authorization", bearer(bob)))
                .andExpect(status().isOk())
                .andReturn());
    for (JsonNode item : bobList.get("items")) {
      org.assertj.core.api.Assertions.assertThat(item.get("name").asText()).isNotEqualTo("Cafe");
    }

    // Bob não conhece o id, mas tenta mesmo assim: o backend resolve o vínculo pelo token.
    String aliceItemId = aliceItem.get("id").asText();
    mvc.perform(
            patch("/api/items/" + aliceItemId)
                .header("Authorization", bearer(bob))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"name\":\"Roubado\",\"category\":\"OUTROS\",\"quantity\":1,\"unit\":\"UN\",\"version\":0}"))
        .andExpect(status().isNotFound());

    mvc.perform(delete("/api/items/" + aliceItemId).header("Authorization", bearer(bob)))
        .andExpect(status().isNotFound());
  }

  @Test
  void memberCannotPerformOwnerActions() throws Exception {
    String owner = newUid();
    String member = newUid();
    createHousehold(owner, "Casa");
    String token = inviteToken(owner);

    mvc.perform(
            post("/api/invites/" + token + "/accept").header("Authorization", bearer(member)))
        .andExpect(status().isOk());

    mvc.perform(post("/api/households/current/invites").header("Authorization", bearer(member)))
        .andExpect(status().isForbidden());
    mvc.perform(
            post("/api/households/current/transfer")
                .header("Authorization", bearer(member))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"uid\":\"" + member + "\"}"))
        .andExpect(status().isForbidden());
    mvc.perform(
            delete("/api/households/current/members/" + owner)
                .header("Authorization", bearer(member)))
        .andExpect(status().isForbidden());
  }

  @Test
  void inviteCannotBeReusedBeyondMaxUsesAndExpires() throws Exception {
    String owner = newUid();
    createHousehold(owner, "Casa");
    String token = inviteToken(owner);

    // O convite vale 5 usos (padrão). O sexto usuário é recusado.
    for (int i = 0; i < 5; i++) {
      String member = newUid();
      mvc.perform(
              post("/api/invites/" + token + "/accept").header("Authorization", bearer(member)))
          .andExpect(status().isOk());
    }
    String late = newUid();
    mvc.perform(post("/api/invites/" + token + "/accept").header("Authorization", bearer(late)))
        .andExpect(status().isNotFound());
  }

  @Test
  void alreadyInHouseholdCannotAcceptAnotherInvite() throws Exception {
    String a = newUid();
    String b = newUid();
    createHousehold(a, "Casa A");
    createHousehold(b, "Casa B");
    String token = inviteToken(a);

    mvc.perform(post("/api/invites/" + token + "/accept").header("Authorization", bearer(b)))
        .andExpect(status().isConflict());
  }

  @Test
  void ownerCannotAcceptOwnInvite() throws Exception {
    String owner = newUid();
    createHousehold(owner, "Casa");
    String token = inviteToken(owner);

    mvc.perform(post("/api/invites/" + token + "/accept").header("Authorization", bearer(owner)))
        .andExpect(status().isConflict());

    JsonNode current =
        body(
            mvc.perform(
                    get("/api/households/current").header("Authorization", bearer(owner)))
                .andExpect(status().isOk())
                .andReturn());
    org.assertj.core.api.Assertions.assertThat(current.get("name").asText()).isEqualTo("Casa");
  }

  @Test
  void anonymousSessionGetsHouseholdAutomaticallyAndCanWrite() throws Exception {
    String uid = "anon:" + newUid();

    JsonNode me =
        body(
            mvc.perform(get("/api/me").header("Authorization", bearer(uid)))
                .andExpect(status().isOk())
                .andReturn());
    org.assertj.core.api.Assertions.assertThat(me.get("household").get("name").asText())
        .isEqualTo("Minha família");
    org.assertj.core.api.Assertions.assertThat(me.get("household").get("role").asText())
        .isEqualTo("OWNER");

    JsonNode item = createItem(uid, "Pao", 500);
    org.assertj.core.api.Assertions.assertThat(item.get("name").asText()).isEqualTo("Pao");
  }

  @Test
  void inviteInfoNeedsAValidToken() throws Exception {
    String owner = newUid();
    createHousehold(owner, "Casa");
    String token = inviteToken(owner);

    JsonNode info =
        body(
            mvc.perform(get("/api/invites/" + token).header("Authorization", bearer(newUid())))
                .andExpect(status().isOk())
                .andReturn());
    org.assertj.core.api.Assertions.assertThat(info.get("householdName").asText())
        .isEqualTo("Casa");
    org.assertj.core.api.Assertions.assertThat(info.get("usesLeft").asInt()).isEqualTo(5);

    mvc.perform(
            get("/api/invites/token-invalido-com-tamanho-suficiente")
                .header("Authorization", bearer(newUid())))
        .andExpect(status().isNotFound());
  }

  @Test
  void unknownFieldsAreRejected() throws Exception {
    String uid = newUid();
    createHousehold(uid, "Casa");
    mvc.perform(
            post("/api/items")
                .header("Authorization", bearer(uid))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"name\":\"Arroz\",\"category\":\"ALIMENTOS\",\"quantity\":1,\"unit\":\"UN\",\"householdId\":\"outra\",\"role\":\"OWNER\"}"))
        .andExpect(status().isBadRequest());
  }

  @Test
  void switchingFamilyMovesUserAndDeletesTheOldOne() throws Exception {
    String alice = newUid();
    String oldHid = createHousehold(alice, "Casa A");
    createItem(alice, "Arroz", 100);

    String bob = newUid();
    String newHid = createHousehold(bob, "Casa B");
    String token = inviteToken(bob);

    JsonNode joined =
        body(
            mvc.perform(
                    post("/api/invites/" + token + "/switch")
                        .header("Authorization", bearer(alice)))
                .andExpect(status().isOk())
                .andReturn());
    org.assertj.core.api.Assertions.assertThat(joined.get("id").asText()).isEqualTo(newHid);
    org.assertj.core.api.Assertions.assertThat(joined.get("name").asText())
        .isEqualTo("Casa B");
    org.assertj.core.api.Assertions.assertThat(joined.get("role").asText()).isEqualTo("MEMBER");
    org.assertj.core.api.Assertions.assertThat(
            firestore.collection("households").document(oldHid).get().get().exists())
        .isFalse();
  }

  @Test
  void deletingHouseholdInvalidatesItsInvites() throws Exception {
    String owner = newUid();
    createHousehold(owner, "Casa");
    String token = inviteToken(owner);

    mvc.perform(post("/api/households/current/leave").header("Authorization", bearer(owner)))
        .andExpect(status().isOk());

    mvc.perform(
            get("/api/invites/" + token).header("Authorization", bearer(newUid())))
        .andExpect(status().isNotFound());
  }

  @Test
  void malformedJsonIsABadRequestNotServerError() throws Exception {
    String uid = newUid();
    createHousehold(uid, "Casa");
    JsonNode problem =
        body(
            mvc.perform(
                    post("/api/items")
                        .header("Authorization", bearer(uid))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{not-json"))
                .andExpect(status().isBadRequest())
                .andReturn());
    org.assertj.core.api.Assertions.assertThat(problem.get("title").asText())
        .isEqualTo("invalid_body");
  }

  @Test
  void unsupportedMethodIsMethodNotAllowed() throws Exception {
    String uid = newUid();
    createHousehold(uid, "Casa");
    mvc.perform(
            org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put("/api/items")
                .header("Authorization", bearer(uid))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{}"))
        .andExpect(status().isMethodNotAllowed());
  }

  @Test
  void apiResponsesAreNotCacheable() throws Exception {
    String uid = newUid();
    createHousehold(uid, "Casa");
    mvc.perform(get("/api/items").header("Authorization", bearer(uid)))
        .andExpect(status().isOk())
        .andExpect(
            org.springframework.test.web.servlet.result.MockMvcResultMatchers.header()
                .string("Cache-Control", "no-store"));
  }

  private String inviteToken(String owner) throws Exception {
    return body(
            mvc.perform(
                    post("/api/households/current/invites").header("Authorization", bearer(owner)))
                .andExpect(status().isOk())
                .andReturn())
        .get("token")
        .asText();
  }
}
