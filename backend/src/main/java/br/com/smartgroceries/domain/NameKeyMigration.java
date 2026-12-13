package br.com.smartgroceries.domain;

import com.google.cloud.firestore.DocumentReference;
import com.google.cloud.firestore.DocumentSnapshot;
import com.google.cloud.firestore.QueryDocumentSnapshot;
import java.time.Instant;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

/**
 * Normaliza chaves de nome gravadas antes de a unicidade ignorar acentos.
 * Idempotente: a versão concluída fica em meta/nameKeyMigration.
 */
@Component
public class NameKeyMigration implements ApplicationRunner {

  private static final Logger log = LoggerFactory.getLogger(NameKeyMigration.class);
  private static final String VERSION = "1";

  private final Store store;

  public NameKeyMigration(Store store) {
    this.store = store;
  }

  @Override
  public void run(ApplicationArguments args) {
    DocumentReference marker = store.db().collection("meta").document("nameKeyMigration");
    try {
      if (VERSION.equals(Store.str(Store.await(marker.get()), "version"))) {
        return;
      }
      for (QueryDocumentSnapshot household :
          Store.awaitValue(store.db().collection("households").get()).getDocuments()) {
        migrateItems(household.getId());
        migrateFavorites(household.getId());
      }
      Store.awaitValue(marker.set(Store.map("version", VERSION, "at", Store.ts(Instant.now()))));
      log.info("name_key_migration_done");
    } catch (RuntimeException e) {
      // Firestore fora do ar no boot não pode derrubar a API; a próxima subida tenta de novo.
      log.warn("name_key_migration_failed", e);
    }
  }

  private void migrateItems(String hid) {
    for (QueryDocumentSnapshot doc : Store.awaitValue(store.items(hid).get()).getDocuments()) {
      Store.awaitValue(
          store
              .db()
              .runTransaction(
                  tx -> {
                    // Relê dentro da transação: renomear/excluir durante o boot não pode
                    // gravar uma chave de uma versão antiga do item.
                    DocumentSnapshot fresh = Store.txGet(tx, doc.getReference());
                    if (!fresh.exists()) {
                      return null;
                    }
                    String name = Store.str(fresh, "name");
                    String oldKey = Store.str(fresh, "nameKey");
                    String newKey = Text.key(name);
                    if (newKey.isEmpty() || newKey.equals(oldKey)) {
                      return null;
                    }
                    DocumentReference target = store.nameIndex(hid, newKey);
                    DocumentSnapshot targetDoc = Store.txGet(tx, target);
                    DocumentReference previous =
                        oldKey != null && !oldKey.isEmpty() && !oldKey.equals(newKey)
                            ? store.nameIndex(hid, oldKey)
                            : null;
                    DocumentSnapshot previousDoc =
                        previous == null ? null : Store.txGet(tx, previous);
                    // Colisão entre variantes legadas: o índice fica com o primeiro item.
                    if (!targetDoc.exists()) {
                      tx.set(target, Store.map("itemId", doc.getId(), "name", name));
                      tx.update(doc.getReference(), "nameKey", newKey);
                    }
                    if (previousDoc != null
                        && previousDoc.exists()
                        && doc.getId().equals(Store.str(previousDoc, "itemId"))) {
                      tx.delete(previous);
                    }
                    return null;
                  }));
    }
  }

  private void migrateFavorites(String hid) {
    for (QueryDocumentSnapshot doc : Store.awaitValue(store.favorites(hid).get()).getDocuments()) {
      Store.awaitValue(
          store
              .db()
              .runTransaction(
                  tx -> {
                    DocumentSnapshot fresh = Store.txGet(tx, doc.getReference());
                    if (!fresh.exists()) {
                      return null;
                    }
                    String newKey = Text.key(Store.str(fresh, "name"));
                    if (!newKey.isEmpty() && !newKey.equals(Store.str(fresh, "nameKey"))) {
                      tx.update(doc.getReference(), "nameKey", newKey);
                    }
                    return null;
                  }));
    }
  }
}
