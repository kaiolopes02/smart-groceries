package br.com.smartgroceries.favorite;

import br.com.smartgroceries.domain.Category;
import br.com.smartgroceries.domain.Store;
import br.com.smartgroceries.domain.Text;
import br.com.smartgroceries.domain.Unit;
import br.com.smartgroceries.household.HouseholdService;
import br.com.smartgroceries.household.HouseholdService.Membership;
import br.com.smartgroceries.item.ItemDtos;
import br.com.smartgroceries.item.ItemService;
import br.com.smartgroceries.realtime.EventBus;
import br.com.smartgroceries.web.ApiException;
import com.google.cloud.firestore.DocumentReference;
import com.google.cloud.firestore.DocumentSnapshot;
import com.google.cloud.firestore.QueryDocumentSnapshot;
import com.google.cloud.firestore.WriteBatch;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

@Service
public class FavoriteService {

  public record Input(
      @NotBlank @Size(max = 120) String name,
      @NotNull Category category,
      @NotNull @DecimalMin("0.001") @DecimalMax("999999.999") @Digits(integer = 6, fraction = 3)
          BigDecimal quantity,
      @NotNull Unit unit,
      @Min(0) @Max(100000000) Long priceCents) {}

  private final Store store;
  private final HouseholdService household;
  private final ItemService items;
  private final EventBus events;
  private final int maxFavorites;

  public FavoriteService(
      Store store,
      HouseholdService household,
      ItemService items,
      EventBus events,
      @Value("${app.limits.max-favorites}") int maxFavorites) {
    this.store = store;
    this.household = household;
    this.items = items;
    this.events = events;
    this.maxFavorites = maxFavorites;
  }

  public List<Map<String, Object>> list(String uid) {
    Membership membership = household.requireMember(uid);
    List<Map<String, Object>> out = new ArrayList<>();
    for (QueryDocumentSnapshot doc :
        Store.awaitValue(store.favorites(membership.householdId()).get()).getDocuments()) {
      out.add(view(doc));
    }
    return out;
  }

  public Map<String, Object> create(String uid, Input input) {
    Membership membership = household.requireMember(uid);
    String hid = membership.householdId();
    String name = ItemService.validName(input.name());
    String nameKey = Text.key(name);
    if (!Store.awaitValue(store.favorites(hid).whereEqualTo("nameKey", nameKey).limit(1).get())
        .isEmpty()) {
      throw ApiException.conflict("duplicate_favorite", "Favorito já existe.");
    }
    if (Store.awaitValue(store.favorites(hid).limit(maxFavorites).get()).size() >= maxFavorites) {
      throw ApiException.conflict(
          "favorites_full", "Limite de " + maxFavorites + " favoritos atingido.");
    }
    DocumentReference ref = store.favorites(hid).document();
    Store.awaitValue(ref.set(data(name, nameKey, input, Instant.now())));
    events.publish(hid, "favorite_created");
    return view(Store.await(ref.get()));
  }

  public Map<String, Object> update(String uid, String id, Input input) {
    Membership membership = household.requireMember(uid);
    String hid = membership.householdId();
    DocumentReference ref = store.favorites(hid).document(id);
    if (!Store.await(ref.get()).exists()) {
      throw ApiException.notFound("Favorito não encontrado.");
    }
    String name = ItemService.validName(input.name());
    String nameKey = Text.key(name);
    Store.awaitValue(ref.set(data(name, nameKey, input, Instant.now()), com.google.cloud.firestore.SetOptions.merge()));

    // O favorito tem id estável: os itens ligados a ele acompanham a edição.
    List<QueryDocumentSnapshot> linked =
        Store.awaitValue(store.items(hid).whereEqualTo("favoriteId", id).get()).getDocuments();
    for (int i = 0; i < linked.size(); i += 400) {
      WriteBatch batch = store.db().batch();
      for (QueryDocumentSnapshot doc : linked.subList(i, Math.min(i + 400, linked.size()))) {
        batch.update(
            doc.getReference(),
            Store.map(
                "name", name,
                "nameKey", nameKey,
                "category", input.category().name(),
                "quantityMilli", ItemService.toMilli(input.quantity()),
                "unit", input.unit().name(),
                "priceCents", input.priceCents() == null ? 0L : input.priceCents(),
                "version", Store.lng(doc, "version", 0) + 1,
                "updatedAt", Store.ts(Instant.now()),
                "updatedBy", uid));
      }
      Store.awaitValue(batch.commit());
    }
    events.publish(hid, "favorite_updated");
    return view(Store.await(ref.get()));
  }

  public void delete(String uid, String id) {
    Membership membership = household.requireMember(uid);
    String hid = membership.householdId();
    DocumentReference ref = store.favorites(hid).document(id);
    if (!Store.await(ref.get()).exists()) {
      throw ApiException.notFound("Favorito não encontrado.");
    }
    Store.awaitValue(ref.delete());
    List<QueryDocumentSnapshot> linked =
        Store.awaitValue(store.items(hid).whereEqualTo("favoriteId", id).get()).getDocuments();
    for (QueryDocumentSnapshot doc : linked) {
      Store.awaitValue(doc.getReference().update("favoriteId", null));
    }
    events.publish(hid, "favorite_deleted");
  }

  public Object addToList(String uid, String id) {
    Membership membership = household.requireMember(uid);
    DocumentSnapshot fav = Store.await(store.favorites(membership.householdId()).document(id).get());
    if (!fav.exists()) {
      throw ApiException.notFound("Favorito não encontrado.");
    }
    ItemDtos.Input input =
        new ItemDtos.Input(
            Store.str(fav, "name"),
            Category.valueOf(Store.str(fav, "category")),
            BigDecimal.valueOf(Store.lng(fav, "quantityMilli", 1000), 3),
            Unit.valueOf(Store.str(fav, "unit")),
            Store.lng(fav, "priceCents", 0),
            false,
            true,
            true,
            null,
            null);
    return items.create(uid, input, id);
  }

  private Map<String, Object> data(String name, String nameKey, Input input, Instant now) {
    return Store.map(
        "name", name,
        "nameKey", nameKey,
        "category", input.category().name(),
        "quantityMilli", ItemService.toMilli(input.quantity()),
        "unit", input.unit().name(),
        "priceCents", input.priceCents() == null ? 0L : input.priceCents(),
        "createdAt", Store.ts(now),
        "updatedAt", Store.ts(now));
  }

  private Map<String, Object> view(DocumentSnapshot doc) {
    Map<String, Object> out = new LinkedHashMap<>();
    out.put("id", doc.getId());
    out.put("name", Store.str(doc, "name"));
    out.put("category", Store.str(doc, "category"));
    out.put("quantityMilli", Store.lng(doc, "quantityMilli", 0));
    out.put("unit", Store.str(doc, "unit"));
    out.put("priceCents", Store.lng(doc, "priceCents", 0));
    out.put("createdAt", Store.instant(doc, "createdAt"));
    return out;
  }
}
