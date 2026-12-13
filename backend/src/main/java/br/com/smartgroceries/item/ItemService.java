package br.com.smartgroceries.item;

import br.com.smartgroceries.audit.AuditService;
import br.com.smartgroceries.domain.Item;
import br.com.smartgroceries.domain.Store;
import br.com.smartgroceries.domain.Text;
import br.com.smartgroceries.domain.Totals;
import br.com.smartgroceries.household.HouseholdService;
import br.com.smartgroceries.household.HouseholdService.Membership;
import br.com.smartgroceries.realtime.EventBus;
import br.com.smartgroceries.web.ApiException;
import com.google.cloud.firestore.DocumentReference;
import com.google.cloud.firestore.DocumentSnapshot;
import com.google.cloud.firestore.QueryDocumentSnapshot;
import com.google.cloud.firestore.WriteBatch;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

@Service
public class ItemService {

  private static final Logger log = LoggerFactory.getLogger(ItemService.class);

  private final Store store;
  private final HouseholdService household;
  private final EventBus events;
  private final AuditService audit;
  private final int maxItems;
  private final int maxFavorites;

  public ItemService(
      Store store,
      HouseholdService household,
      EventBus events,
      AuditService audit,
      @Value("${app.limits.max-items}") int maxItems,
      @Value("${app.limits.max-favorites}") int maxFavorites) {
    this.store = store;
    this.household = household;
    this.events = events;
    this.audit = audit;
    this.maxItems = maxItems;
    this.maxFavorites = maxFavorites;
  }

  public Map<String, Object> list(String uid) {
    Membership membership = household.requireMember(uid);
    List<Item> items = loadItems(membership.householdId());
    Map<String, Object> out = new LinkedHashMap<>();
    out.put("items", items);
    out.put("summary", Totals.of(items));
    return out;
  }

  public Item create(String uid, ItemDtos.Input input) {
    return create(uid, input, null);
  }

  public Item create(String uid, ItemDtos.Input input, String favoriteId) {
    Membership membership = household.requireMember(uid);
    String hid = membership.householdId();
    String name = validName(input.name());
    String nameKey = Text.key(name);
    long quantityMilli = toMilli(input.quantity());

    if (input.clientRequestId() != null) {
      List<QueryDocumentSnapshot> existing =
          Store.awaitValue(
                  store
                      .items(hid)
                      .whereEqualTo("clientRequestId", input.clientRequestId())
                      .limit(1)
                      .get())
              .getDocuments();
      if (!existing.isEmpty()) {
        return toItem(existing.get(0));
      }
    }

    List<QueryDocumentSnapshot> current =
        Store.awaitValue(store.items(hid).limit(maxItems).get()).getDocuments();
    if (current.size() >= maxItems) {
      throw ApiException.conflict("list_full", "A lista atingiu o limite de " + maxItems + " itens.");
    }
    // O índice cobre caixa e espaços; esta varredura cobre itens legados gravados com acento.
    for (QueryDocumentSnapshot doc : current) {
      if (nameKey.equals(Text.key(Store.str(doc, "name")))) {
        throw ApiException.conflict(
            "duplicate_name", "Já existe um item com esse nome na lista.");
      }
    }

    DocumentReference ref = store.items(hid).document();
    Instant now = Instant.now();
    Map<String, Object> data =
        Store.map(
            "name", name,
            "nameKey", nameKey,
            "category", input.category().name(),
            "quantityMilli", quantityMilli,
            "unit", input.unit().name(),
            "priceCents", input.priceCents() == null ? 0L : input.priceCents(),
            "bought", Boolean.TRUE.equals(input.bought()),
            "includedInTotal", input.includedInTotal() == null || input.includedInTotal(),
            "recurring", Boolean.TRUE.equals(input.recurring()),
            "favoriteId", favoriteId,
            "clientRequestId", input.clientRequestId(),
            "version", 0L,
            "createdAt", Store.ts(now),
            "updatedAt", Store.ts(now),
            "updatedBy", uid);

    String[] existing = new String[1];
    Store.awaitValue(
        store
            .db()
            .runTransaction(
                tx -> {
                  // A checagem de idempotência precisa estar na mesma transação da escrita:
                  // duas abas com o mesmo clientRequestId não podem criar itens diferentes.
                  if (input.clientRequestId() != null) {
                    var found =
                        Store.txQuery(
                            tx,
                            store
                                .items(hid)
                                .whereEqualTo("clientRequestId", input.clientRequestId())
                                .limit(1));
                    if (!found.isEmpty()) {
                      existing[0] = found.getDocuments().get(0).getId();
                      return null;
                    }
                  }
                  DocumentSnapshot index = Store.txGet(tx, store.nameIndex(hid, nameKey));
                  if (index.exists()) {
                    throw ApiException.conflict(
                        "duplicate_name", "Já existe um item com esse nome na lista.");
                  }
                  tx.set(ref, data);
                  tx.set(
                      store.nameIndex(hid, nameKey),
                      Store.map("itemId", ref.getId(), "name", name));
                  return null;
                }));

    if (existing[0] != null) {
      return get(hid, existing[0]);
    }
    if (Boolean.TRUE.equals(input.recurring())) {
      syncFavorite(uid, hid, ref.getId(), name, nameKey, quantityMilli, input, favoriteId);
    }
    audit.log("item_created", uid, "item:" + ref.getId(), "ok");
    events.publish(hid, "item_created");
    return get(hid, ref.getId());
  }

  public Item update(String uid, String id, ItemDtos.Input input) {
    Membership membership = household.requireMember(uid);
    String hid = membership.householdId();
    if (input.version() == null) {
      throw ApiException.badRequest("version_required", "Informe a versão do item.");
    }
    String name = validName(input.name());
    String nameKey = Text.key(name);
    long quantityMilli = toMilli(input.quantity());
    DocumentReference ref = store.item(hid, id);

    Store.awaitValue(
        store
            .db()
            .runTransaction(
                tx -> {
                  DocumentSnapshot doc = Store.txGet(tx, ref);
                  if (!doc.exists()) {
                    throw ApiException.notFound("Item não encontrado.");
                  }
                  long currentVersion = Store.lng(doc, "version", 0);
                  if (currentVersion != input.version()) {
                    throw ApiException.conflict(
                        "version_conflict",
                        "O item foi alterado por outra pessoa. Recarregue e tente de novo.");
                  }
                  String oldKey = Store.str(doc, "nameKey");
                  String currentKey = Text.key(Store.str(doc, "name"));
                  boolean renamed = !nameKey.equals(currentKey);
                  if (renamed) {
                    // Varredura normalizada: cobre item legado sem índice ou com chave antiga.
                    for (QueryDocumentSnapshot other :
                        Store.txQuery(tx, store.items(hid)).getDocuments()) {
                      if (!other.getId().equals(id)
                          && nameKey.equals(Text.key(Store.str(other, "name")))) {
                        throw ApiException.conflict(
                            "duplicate_name", "Já existe um item com esse nome na lista.");
                      }
                    }
                  }
                  boolean indexDirty = renamed || !nameKey.equals(oldKey);
                  boolean ownsIndex = true;
                  List<DocumentReference> ownedIndex = new ArrayList<>();
                  if (indexDirty) {
                    DocumentSnapshot targetDoc = Store.txGet(tx, store.nameIndex(hid, nameKey));
                    ownsIndex = !targetDoc.exists() || id.equals(Store.str(targetDoc, "itemId"));
                    if (renamed && !ownsIndex) {
                      throw ApiException.conflict(
                          "duplicate_name", "Já existe um item com esse nome na lista.");
                    }
                    // Chave antiga pode estar sem acento (legado): apaga só o índice deste item.
                    Set<String> previousKeys = new LinkedHashSet<>();
                    previousKeys.add(oldKey);
                    previousKeys.add(currentKey);
                    previousKeys.remove(nameKey);
                    previousKeys.remove(null);
                    previousKeys.remove("");
                    for (String key : previousKeys) {
                      DocumentReference previous = store.nameIndex(hid, key);
                      DocumentSnapshot previousDoc = Store.txGet(tx, previous);
                      if (previousDoc.exists() && id.equals(Store.str(previousDoc, "itemId"))) {
                        ownedIndex.add(previous);
                      }
                    }
                  }
                  Map<String, Object> changes = new LinkedHashMap<>();
                  changes.put("name", name);
                  if (ownsIndex) {
                    changes.put("nameKey", nameKey);
                  }
                  changes.put("category", input.category().name());
                  changes.put("quantityMilli", quantityMilli);
                  changes.put("unit", input.unit().name());
                  changes.put("priceCents", input.priceCents() == null ? 0L : input.priceCents());
                  changes.put(
                      "bought",
                      input.bought() != null
                          ? input.bought()
                          : Store.bool(doc, "bought", false));
                  changes.put(
                      "includedInTotal",
                      input.includedInTotal() != null
                          ? input.includedInTotal()
                          : Store.bool(doc, "includedInTotal", true));
                  changes.put(
                      "recurring",
                      input.recurring() != null
                          ? input.recurring()
                          : Store.bool(doc, "recurring", false));
                  changes.put("version", currentVersion + 1);
                  changes.put("updatedAt", Store.ts(Instant.now()));
                  changes.put("updatedBy", uid);
                  if (indexDirty && ownsIndex) {
                    for (DocumentReference previous : ownedIndex) {
                      tx.delete(previous);
                    }
                    tx.set(
                        store.nameIndex(hid, nameKey),
                        Store.map("itemId", id, "name", name));
                  }
                  tx.update(ref, changes);
                  return null;
                }));

    if (input.recurring() != null && input.recurring()) {
      String favoriteId = Store.str(Store.await(ref.get()), "favoriteId");
      syncFavorite(uid, hid, id, name, nameKey, quantityMilli, input, favoriteId);
    }
    audit.log("item_updated", uid, "item:" + id, "ok");
    events.publish(hid, "item_updated");
    return get(hid, id);
  }

  public void delete(String uid, String id) {
    Membership membership = household.requireMember(uid);
    String hid = membership.householdId();
    DocumentReference ref = store.item(hid, id);
    Store.awaitValue(
        store
            .db()
            .runTransaction(
                tx -> {
                  DocumentSnapshot doc = Store.txGet(tx, ref);
                  if (!doc.exists()) {
                    throw ApiException.notFound("Item não encontrado.");
                  }
                  // A chave gravada pode ser legada (com acento); remove as duas com segurança.
                  Set<String> keys = new LinkedHashSet<>();
                  keys.add(Store.str(doc, "nameKey"));
                  keys.add(Text.key(Store.str(doc, "name")));
                  keys.remove(null);
                  keys.remove("");
                  List<DocumentReference> ownedIndex = new ArrayList<>();
                  for (String key : keys) {
                    DocumentReference index = store.nameIndex(hid, key);
                    DocumentSnapshot indexDoc = Store.txGet(tx, index);
                    if (indexDoc.exists() && id.equals(Store.str(indexDoc, "itemId"))) {
                      ownedIndex.add(index);
                    }
                  }
                  tx.delete(ref);
                  for (DocumentReference index : ownedIndex) {
                    tx.delete(index);
                  }
                  return null;
                }));
    audit.log("item_deleted", uid, "item:" + id, "ok");
    events.publish(hid, "item_deleted");
  }

  public Map<String, Object> bulk(String uid, String action) {
    Membership membership = household.requireMember(uid);
    String hid = membership.householdId();
    String field;
    boolean value;
    switch (action) {
      case "MARK_ALL_BOUGHT" -> {
        field = "bought";
        value = true;
      }
      case "CLEAR_ALL_BOUGHT" -> {
        field = "bought";
        value = false;
      }
      case "INCLUDE_ALL" -> {
        field = "includedInTotal";
        value = true;
      }
      case "EXCLUDE_ALL" -> {
        field = "includedInTotal";
        value = false;
      }
      default -> throw ApiException.badRequest("invalid_action", "Ação em lote inválida.");
    }

    List<QueryDocumentSnapshot> docs = Store.awaitValue(store.items(hid).get()).getDocuments();
    Instant now = Instant.now();
    for (int i = 0; i < docs.size(); i += 400) {
      WriteBatch batch = store.db().batch();
      for (QueryDocumentSnapshot doc : docs.subList(i, Math.min(i + 400, docs.size()))) {
        batch.update(
            doc.getReference(),
            Map.of(
                field, value,
                "version", Store.lng(doc, "version", 0) + 1,
                "updatedAt", Store.ts(now),
                "updatedBy", uid));
      }
      Store.awaitValue(batch.commit());
    }
    events.publish(hid, "items_bulk");
    return list(uid);
  }

  public List<Item> loadItems(String hid) {
    List<Item> items = new ArrayList<>();
    for (QueryDocumentSnapshot doc : Store.awaitValue(store.items(hid).get()).getDocuments()) {
      items.add(toItem(doc));
    }
    return items;
  }

  public Item get(String hid, String id) {
    DocumentSnapshot doc = Store.await(store.item(hid, id).get());
    if (!doc.exists()) {
      throw ApiException.notFound("Item não encontrado.");
    }
    return toItem(doc);
  }

  public Item toItem(DocumentSnapshot doc) {
    return new Item(
        doc.getId(),
        Store.str(doc, "name"),
        Store.str(doc, "category"),
        Store.lng(doc, "quantityMilli", 0),
        Store.str(doc, "unit"),
        Store.lng(doc, "priceCents", 0),
        Store.bool(doc, "bought", false),
        Store.bool(doc, "includedInTotal", true),
        Store.bool(doc, "recurring", false),
        Store.str(doc, "favoriteId"),
        Store.lng(doc, "version", 0),
        Store.instant(doc, "createdAt"),
        Store.instant(doc, "updatedAt"),
        Store.str(doc, "updatedBy"));
  }

  public static String validName(String raw) {
    String name = Text.clean(raw);
    if (name.isEmpty() || name.length() > 120) {
      throw ApiException.badRequest("invalid_name", "Nome deve ter 1 a 120 caracteres.");
    }
    return name;
  }

  public static long toMilli(BigDecimal quantity) {
    if (quantity == null || quantity.signum() <= 0) {
      throw ApiException.badRequest("invalid_quantity", "Quantidade deve ser maior que zero.");
    }
    try {
      return quantity.setScale(3, RoundingMode.UNNECESSARY).movePointRight(3).longValueExact();
    } catch (ArithmeticException e) {
      throw ApiException.badRequest("invalid_quantity", "Use no máximo 3 casas decimais.");
    }
  }

  private void syncFavorite(
      String uid,
      String hid,
      String itemId,
      String name,
      String nameKey,
      long quantityMilli,
      ItemDtos.Input input,
      String favoriteId) {
    try {
      Map<String, Object> data =
          Store.map(
              "name", name,
              "nameKey", nameKey,
              "category", input.category().name(),
              "quantityMilli", quantityMilli,
              "unit", input.unit().name(),
              "priceCents", input.priceCents() == null ? 0L : input.priceCents(),
              "updatedAt", Store.ts(Instant.now()));
      if (favoriteId != null) {
        Store.awaitValue(store.favorites(hid).document(favoriteId).set(data, com.google.cloud.firestore.SetOptions.merge()));
        return;
      }
      QueryDocumentSnapshot found = null;
      for (QueryDocumentSnapshot doc :
          Store.awaitValue(store.favorites(hid).get()).getDocuments()) {
        if (nameKey.equals(Text.key(Store.str(doc, "name")))) {
          found = doc;
          break;
        }
      }
      if (found != null) {
        Store.awaitValue(
            found.getReference().set(data, com.google.cloud.firestore.SetOptions.merge()));
        Store.awaitValue(store.item(hid, itemId).update("favoriteId", found.getId()));
        return;
      }
      if (Store.awaitValue(store.favorites(hid).limit(maxFavorites).get()).size()
          < maxFavorites) {
        DocumentReference fav = store.favorites(hid).document();
        data.put("createdAt", Store.ts(Instant.now()));
        Store.awaitValue(fav.set(data));
        Store.awaitValue(store.item(hid, itemId).update("favoriteId", fav.getId()));
      }
    } catch (RuntimeException e) {
      // O item continua válido mesmo se o favorito falhar.
      log.warn("favorite_sync_failed item={}", itemId, e);
    }
  }
}
