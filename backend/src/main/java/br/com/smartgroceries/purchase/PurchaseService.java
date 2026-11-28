package br.com.smartgroceries.purchase;

import br.com.smartgroceries.audit.AuditService;
import br.com.smartgroceries.domain.Item;
import br.com.smartgroceries.domain.Store;
import br.com.smartgroceries.household.HouseholdService;
import br.com.smartgroceries.household.HouseholdService.Membership;
import br.com.smartgroceries.item.ItemService;
import br.com.smartgroceries.realtime.EventBus;
import br.com.smartgroceries.web.ApiException;
import com.google.cloud.firestore.DocumentReference;
import com.google.cloud.firestore.DocumentSnapshot;
import com.google.cloud.firestore.Query;
import com.google.cloud.firestore.QueryDocumentSnapshot;
import com.google.cloud.firestore.WriteBatch;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

@Service
public class PurchaseService {

  private final Store store;
  private final HouseholdService household;
  private final ItemService items;
  private final EventBus events;
  private final AuditService audit;
  private final int retentionMonths;

  public PurchaseService(
      Store store,
      HouseholdService household,
      ItemService items,
      EventBus events,
      AuditService audit,
      @Value("${app.limits.retention-months}") int retentionMonths) {
    this.store = store;
    this.household = household;
    this.items = items;
    this.events = events;
    this.audit = audit;
    this.retentionMonths = retentionMonths;
  }

  public List<Map<String, Object>> list(String uid) {
    Membership membership = household.requireMember(uid);
    List<Map<String, Object>> out = new ArrayList<>();
    for (QueryDocumentSnapshot doc :
        Store.awaitValue(
                store
                    .purchases(membership.householdId())
                    .orderBy("createdAt", Query.Direction.DESCENDING)
                    .limit(50)
                    .get())
            .getDocuments()) {
      out.add(view(doc));
    }
    return out;
  }

  public Map<String, Object> finish(String uid) {
    Membership membership = household.requireMember(uid);
    String hid = membership.householdId();
    List<Item> current = items.loadItems(hid);
    if (current.isEmpty()) {
      throw ApiException.conflict("empty_list", "A lista está vazia.");
    }
    long totalCents = current.stream().filter(Item::includedInTotal).mapToLong(Item::subtotalCents).sum();
    Instant now = Instant.now();
    DocumentReference purchase = store.purchases(hid).document();
    List<Map<String, Object>> snapshot = new ArrayList<>();
    for (Item item : current) {
      snapshot.add(
          Store.map(
              "name", item.name(),
              "category", item.category(),
              "quantityMilli", item.quantityMilli(),
              "unit", item.unit(),
              "priceCents", item.priceCents(),
              "subtotalCents", item.subtotalCents(),
              "bought", item.bought(),
              "includedInTotal", item.includedInTotal()));
    }

    List<QueryDocumentSnapshot> itemDocs =
        Store.awaitValue(store.items(hid).get()).getDocuments();
    List<QueryDocumentSnapshot> nameDocs =
        Store.awaitValue(store.household(hid).collection("names").get()).getDocuments();

    WriteBatch batch = store.db().batch();
    batch.set(
        purchase,
        Store.map(
            "createdAt", Store.ts(now),
            "totalCents", totalCents,
            "itemCount", current.size(),
            "boughtCount", current.stream().filter(Item::bought).count(),
            "items", snapshot,
            "finishedBy", uid,
            "expiresAt", Store.ts(now.plus(retentionMonths * 30L, ChronoUnit.DAYS))));
    itemDocs.forEach(doc -> batch.delete(doc.getReference()));
    nameDocs.forEach(doc -> batch.delete(doc.getReference()));
    Store.awaitValue(batch.commit());

    audit.log("purchase_finished", uid, "purchase:" + purchase.getId(), "ok");
    events.publish(hid, "purchase_finished");
    return view(Store.await(purchase.get()));
  }

  public void delete(String uid, String id) {
    Membership membership = household.requireMember(uid);
    DocumentReference ref = store.purchases(membership.householdId()).document(id);
    if (!Store.await(ref.get()).exists()) {
      throw ApiException.notFound("Compra não encontrada.");
    }
    Store.awaitValue(ref.delete());
    audit.log("purchase_deleted", uid, "purchase:" + id, "ok");
    events.publish(membership.householdId(), "purchase_deleted");
  }

  private Map<String, Object> view(DocumentSnapshot doc) {
    Map<String, Object> out = new LinkedHashMap<>();
    out.put("id", doc.getId());
    out.put("createdAt", Store.instant(doc, "createdAt"));
    out.put("totalCents", Store.lng(doc, "totalCents", 0));
    out.put("itemCount", Store.lng(doc, "itemCount", 0));
    out.put("boughtCount", Store.lng(doc, "boughtCount", 0));
    out.put("items", doc.get("items"));
    return out;
  }
}
