package br.com.smartgroceries.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;

class ItemFlowIT extends ApiIT {

  @Test
  void fullItemLifecycle() throws Exception {
    String uid = newUid();
    createHousehold(uid, "Casa");

    JsonNode created = createItem(uid, "Arroz", 2590);
    assertThat(created.get("version").asLong()).isZero();
    String id = created.get("id").asText();

    // Duplicado sem diferenciar maiúsculas.
    mvc.perform(
            post("/api/items")
                .header("Authorization", bearer(uid))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"name\":\"ARROZ\",\"category\":\"ALIMENTOS\",\"quantity\":1,\"unit\":\"UN\"}"))
        .andExpect(status().isConflict());

    // Conflito de versão (concorrência otimista).
    mvc.perform(
            patch("/api/items/" + id)
                .header("Authorization", bearer(uid))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"name\":\"Arroz\",\"category\":\"ALIMENTOS\",\"quantity\":2,\"unit\":\"UN\",\"version\":99}"))
        .andExpect(status().isConflict());

    JsonNode updated =
        body(
            mvc.perform(
                    patch("/api/items/" + id)
                        .header("Authorization", bearer(uid))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                            "{\"name\":\"Arroz\",\"category\":\"ALIMENTOS\",\"quantity\":2,\"unit\":\"UN\",\"priceCents\":2590,\"version\":0}"))
                .andExpect(status().isOk())
                .andReturn());
    assertThat(updated.get("version").asLong()).isEqualTo(1);
    assertThat(updated.get("quantityMilli").asLong()).isEqualTo(2000);

    mvc.perform(delete("/api/items/" + id).header("Authorization", bearer(uid)))
        .andExpect(status().isOk());
    mvc.perform(delete("/api/items/" + id).header("Authorization", bearer(uid)))
        .andExpect(status().isNotFound());
  }

  @Test
  void totalsUseCentsAndQuantitiesByUnit() throws Exception {
    String uid = newUid();
    createHousehold(uid, "Casa");

    mvc.perform(
            post("/api/items")
                .header("Authorization", bearer(uid))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"name\":\"Arroz\",\"category\":\"ALIMENTOS\",\"quantity\":1.5,\"unit\":\"KG\",\"priceCents\":2590}"))
        .andExpect(status().isOk());
    createItem(uid, "Sabao", 499);

    JsonNode list =
        body(mvc.perform(get("/api/items").header("Authorization", bearer(uid))).andReturn());
    assertThat(list.get("summary").get("includedCents").asLong()).isEqualTo(3885 + 499);
    assertThat(list.get("summary").get("quantityMilliByUnit").get("KG").asLong()).isEqualTo(1500);
    assertThat(list.get("summary").get("quantityMilliByUnit").get("UN").asLong()).isEqualTo(1000);
  }

  @Test
  void bulkActionsAndFinishPurchase() throws Exception {
    String uid = newUid();
    createHousehold(uid, "Casa");
    createItem(uid, "Arroz", 1000);
    createItem(uid, "Feijao", 800);

    JsonNode afterBulk =
        body(
            mvc.perform(
                    post("/api/items/bulk")
                        .header("Authorization", bearer(uid))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"action\":\"MARK_ALL_BOUGHT\"}"))
                .andExpect(status().isOk())
                .andReturn());
    assertThat(afterBulk.get("summary").get("bought").asInt()).isEqualTo(2);

    JsonNode purchase =
        body(
            mvc.perform(post("/api/purchases/finish").header("Authorization", bearer(uid)))
                .andExpect(status().isOk())
                .andReturn());
    assertThat(purchase.get("totalCents").asLong()).isEqualTo(1800);
    assertThat(purchase.get("itemCount").asInt()).isEqualTo(2);

    JsonNode list =
        body(mvc.perform(get("/api/items").header("Authorization", bearer(uid))).andReturn());
    assertThat(list.get("items")).isEmpty();

    JsonNode history =
        body(mvc.perform(get("/api/purchases").header("Authorization", bearer(uid))).andReturn());
    assertThat(history).hasSize(1);

    mvc.perform(
            delete("/api/purchases/" + purchase.get("id").asText())
                .header("Authorization", bearer(uid)))
        .andExpect(status().isOk());
  }

  @Test
  void finishingEmptyListIsConflict() throws Exception {
    String uid = newUid();
    createHousehold(uid, "Casa");
    mvc.perform(post("/api/purchases/finish").header("Authorization", bearer(uid)))
        .andExpect(status().isConflict());
  }

  @Test
  void favoritesKeepStableIdAndCascadeToItems() throws Exception {
    String uid = newUid();
    createHousehold(uid, "Casa");

    JsonNode favorite =
        body(
            mvc.perform(
                    post("/api/favorites")
                        .header("Authorization", bearer(uid))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                            "{\"name\":\"Leite\",\"category\":\"ALIMENTOS\",\"quantity\":2,\"unit\":\"UN\",\"priceCents\":599}"))
                .andExpect(status().isOk())
                .andReturn());
    String favoriteId = favorite.get("id").asText();

    JsonNode item =
        body(
            mvc.perform(
                    post("/api/favorites/" + favoriteId + "/add-to-list")
                        .header("Authorization", bearer(uid)))
                .andExpect(status().isOk())
                .andReturn());
    assertThat(item.get("favoriteId").asText()).isEqualTo(favoriteId);

    mvc.perform(
            patch("/api/favorites/" + favoriteId)
                .header("Authorization", bearer(uid))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"name\":\"Leite desnatado\",\"category\":\"ALIMENTOS\",\"quantity\":3,\"unit\":\"UN\",\"priceCents\":649}"))
        .andExpect(status().isOk());

    JsonNode list =
        body(mvc.perform(get("/api/items").header("Authorization", bearer(uid))).andReturn());
    assertThat(list.get("items").get(0).get("name").asText()).isEqualTo("Leite desnatado");
    assertThat(list.get("items").get(0).get("quantityMilli").asLong()).isEqualTo(3000);
  }

  @Test
  void renamingFavoriteMovesNameIndex() throws Exception {
    String uid = newUid();
    createHousehold(uid, "Casa");

    JsonNode favorite =
        body(
            mvc.perform(
                    post("/api/favorites")
                        .header("Authorization", bearer(uid))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                            "{\"name\":\"Leite\",\"category\":\"ALIMENTOS\",\"quantity\":2,\"unit\":\"UN\",\"priceCents\":599}"))
                .andExpect(status().isOk())
                .andReturn());
    String favoriteId = favorite.get("id").asText();
    mvc.perform(
            post("/api/favorites/" + favoriteId + "/add-to-list")
                .header("Authorization", bearer(uid)))
        .andExpect(status().isOk());

    mvc.perform(
            patch("/api/favorites/" + favoriteId)
                .header("Authorization", bearer(uid))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"name\":\"Leite desnatado\",\"category\":\"ALIMENTOS\",\"quantity\":3,\"unit\":\"UN\",\"priceCents\":649}"))
        .andExpect(status().isOk());

    // O nome novo agora pertence ao item ligado.
    mvc.perform(
            post("/api/items")
                .header("Authorization", bearer(uid))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"name\":\"Leite desnatado\",\"category\":\"ALIMENTOS\",\"quantity\":1,\"unit\":\"UN\"}"))
        .andExpect(status().isConflict());

    // O nome antigo foi liberado pelo índice.
    mvc.perform(
            post("/api/items")
                .header("Authorization", bearer(uid))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"name\":\"Leite\",\"category\":\"ALIMENTOS\",\"quantity\":1,\"unit\":\"UN\"}"))
        .andExpect(status().isOk());
  }

  @Test
  void editingFavoriteDetachesExtraLinkedItems() throws Exception {
    String uid = newUid();
    createHousehold(uid, "Casa");

    JsonNode favorite =
        body(
            mvc.perform(
                    post("/api/favorites")
                        .header("Authorization", bearer(uid))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                            "{\"name\":\"Leite\",\"category\":\"ALIMENTOS\",\"quantity\":2,\"unit\":\"UN\",\"priceCents\":599}"))
                .andExpect(status().isOk())
                .andReturn());
    String favoriteId = favorite.get("id").asText();

    JsonNode first =
        body(
            mvc.perform(
                    post("/api/favorites/" + favoriteId + "/add-to-list")
                        .header("Authorization", bearer(uid)))
                .andExpect(status().isOk())
                .andReturn());
    mvc.perform(
            patch("/api/items/" + first.get("id").asText())
                .header("Authorization", bearer(uid))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"name\":\"Leite A\",\"category\":\"ALIMENTOS\",\"quantity\":2,\"unit\":\"UN\",\"priceCents\":599,\"version\":0}"))
        .andExpect(status().isOk());

    // O nome antigo ficou livre: o mesmo favorito cria um segundo item ligado.
    mvc.perform(
            post("/api/favorites/" + favoriteId + "/add-to-list")
                .header("Authorization", bearer(uid)))
        .andExpect(status().isOk());

    mvc.perform(
            patch("/api/favorites/" + favoriteId)
                .header("Authorization", bearer(uid))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"name\":\"Leite A\",\"category\":\"ALIMENTOS\",\"quantity\":3,\"unit\":\"UN\",\"priceCents\":649}"))
        .andExpect(status().isOk());

    JsonNode items =
        body(mvc.perform(get("/api/items").header("Authorization", bearer(uid))).andReturn())
            .get("items");
    assertThat(items).hasSize(2);
    JsonNode detached = null;
    JsonNode linked = null;
    for (JsonNode item : items) {
      if ("Leite A".equals(item.get("name").asText())) {
        linked = item;
      } else if ("Leite".equals(item.get("name").asText())) {
        detached = item;
      }
    }
    assertThat(detached).isNotNull();
    assertThat(detached.get("favoriteId").isNull()).isTrue();
    assertThat(linked).isNotNull();
    assertThat(linked.get("favoriteId").asText()).isEqualTo(favoriteId);
    assertThat(linked.get("quantityMilli").asLong()).isEqualTo(3000);
  }

  @Test
  void clientRequestIdMakesCreateIdempotent() throws Exception {
    String uid = newUid();
    createHousehold(uid, "Casa");
    String payload =
        "{\"name\":\"Cafe\",\"category\":\"ALIMENTOS\",\"quantity\":1,\"unit\":\"UN\",\"clientRequestId\":\"req-1\"}";

    JsonNode first =
        body(
            mvc.perform(
                    post("/api/items")
                        .header("Authorization", bearer(uid))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payload))
                .andExpect(status().isOk())
                .andReturn());
    JsonNode second =
        body(
            mvc.perform(
                    post("/api/items")
                        .header("Authorization", bearer(uid))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payload))
                .andExpect(status().isOk())
                .andReturn());
    assertThat(second.get("id").asText()).isEqualTo(first.get("id").asText());
  }

  @Test
  void rejectsAccentVariantDuplicates() throws Exception {
    String uid = newUid();
    createHousehold(uid, "Casa");

    JsonNode sugar = createItem(uid, "Açúcar", 500);
    String sugarId = sugar.get("id").asText();

    for (String variant : new String[] {"Acucar", "AÇÚCAR"}) {
      mvc.perform(
              post("/api/items")
                  .header("Authorization", bearer(uid))
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(
                      "{\"name\":\""
                          + variant
                          + "\",\"category\":\"ALIMENTOS\",\"quantity\":1,\"unit\":\"UN\"}"))
          .andExpect(status().isConflict());
    }

    JsonNode rice = createItem(uid, "Arroz", 2590);
    String riceId = rice.get("id").asText();
    long version = rice.get("version").asLong();

    mvc.perform(
            patch("/api/items/" + riceId)
                .header("Authorization", bearer(uid))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"name\":\"Açúcar\",\"category\":\"ALIMENTOS\",\"quantity\":1,\"unit\":\"UN\",\"priceCents\":2590,\"version\":"
                        + version
                        + "}"))
        .andExpect(status().isConflict());

    mvc.perform(
            patch("/api/items/" + riceId)
                .header("Authorization", bearer(uid))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"name\":\"ARROZ\",\"category\":\"ALIMENTOS\",\"quantity\":1,\"unit\":\"UN\",\"priceCents\":2590,\"version\":"
                        + version
                        + "}"))
        .andExpect(status().isOk());

    mvc.perform(delete("/api/items/" + sugarId).header("Authorization", bearer(uid)))
        .andExpect(status().isOk());
    mvc.perform(
            post("/api/items")
                .header("Authorization", bearer(uid))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"name\":\"Acucar\",\"category\":\"ALIMENTOS\",\"quantity\":1,\"unit\":\"UN\"}"))
        .andExpect(status().isOk());
  }

  @Test
  void acceptsNamesWithSlashInTheIndex() throws Exception {
    String uid = newUid();
    createHousehold(uid, "Casa");

    JsonNode created = createItem(uid, "Leite/creme", 500);
    assertThat(created.get("name").asText()).isEqualTo("Leite/creme");

    mvc.perform(
            post("/api/items")
                .header("Authorization", bearer(uid))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"name\":\"leite/creme\",\"category\":\"ALIMENTOS\",\"quantity\":1,\"unit\":\"UN\"}"))
        .andExpect(status().isConflict());
  }
}
