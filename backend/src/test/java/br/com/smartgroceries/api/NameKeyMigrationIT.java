package br.com.smartgroceries.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import br.com.smartgroceries.domain.NameKeyMigration;
import br.com.smartgroceries.domain.Store;
import com.google.cloud.firestore.DocumentReference;
import com.google.cloud.firestore.DocumentSnapshot;
import java.time.Instant;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;

class NameKeyMigrationIT extends ApiIT {

  @Autowired private NameKeyMigration migration;

  @Test
  void migratesLegacyAccentedNameKeyAndIndex() throws Exception {
    String uid = newUid();
    String hid = createHousehold(uid, "Casa");

    // Apagar o marker torna o teste repetível; a migration grava a versão ao final.
    Store.awaitValue(firestore.collection("meta").document("nameKeyMigration").delete());

    Instant now = Instant.now();
    DocumentReference household = firestore.collection("households").document(hid);
    DocumentReference itemRef = household.collection("items").document("legacy1");
    Store.awaitValue(
        itemRef.set(
            Store.map(
                "name", "Açúcar",
                "nameKey", "açúcar",
                "category", "ALIMENTOS",
                "quantityMilli", 1000L,
                "unit", "UN",
                "priceCents", 500L,
                "bought", false,
                "includedInTotal", true,
                "recurring", false,
                "version", 0L,
                "createdAt", Store.ts(now),
                "updatedAt", Store.ts(now),
                "updatedBy", uid)));

    DocumentReference legacyIndex = household.collection("names").document("açúcar");
    Store.awaitValue(legacyIndex.set(Store.map("itemId", "legacy1", "name", "Açúcar")));

    migration.run(null);

    DocumentSnapshot newIndex = Store.await(household.collection("names").document("acucar").get());
    assertThat(newIndex.exists()).isTrue();
    assertThat(newIndex.getString("itemId")).isEqualTo("legacy1");
    assertThat(Store.await(legacyIndex.get()).exists()).isFalse();

    DocumentSnapshot migratedItem = Store.await(itemRef.get());
    assertThat(migratedItem.getString("nameKey")).isEqualTo("acucar");

    mvc.perform(
            post("/api/items")
                .header("Authorization", bearer(uid))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"name\":\"Acucar\",\"category\":\"ALIMENTOS\",\"quantity\":1,\"unit\":\"UN\"}"))
        .andExpect(status().isConflict());
  }
}
