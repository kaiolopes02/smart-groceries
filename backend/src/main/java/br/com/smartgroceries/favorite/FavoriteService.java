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
    DocumentReference ref = store.favorites(hid).document();
    Instant now = Instant.now();
    Map<String, Object> data = data(name, nameKey, input, ItemService.toMilli(input.quantity()), now);
    data.put("createdAt", Store.ts(now));
    // Scan, limite e escrita na mesma transação: duas abas não criam o mesmo favorito.
    Store.awaitValue(
        store
            .db()
            .runTransaction(
                tx -> {
                  List<QueryDocumentSnapshot> current =
                      Store.txQuery(tx, store.favorites(hid)).getDocuments();
                  // Compara o nome limpo, não a chave gravada: legado pode ter acento.
                  for (QueryDocumentSnapshot doc : current) {
                    if (nameKey.equals(Text.key(Store.str(doc, "name")))) {
                      throw ApiException.conflict("duplicate_favorite", "Favorito já existe.");
                    }
                  }
                  if (current.size() >= maxFavorites) {
                    throw ApiException.conflict(
                        "favorites_full", "Limite de " + maxFavorites + " favoritos atingido.");
                  }
                  tx.set(ref, data);
                  return null;
                }));
    events.publish(hid, "favorite_created");
    return view(Store.await(ref.get()));
  }

  public Map<String, Object> update(String uid, String id, Input input) {
    Membership membership = household.requireMember(uid);
    String hid = membership.householdId();
    DocumentReference ref = store.favorites(hid).document(id);
    String name = ItemService.validName(input.name());
    String nameKey = Text.key(name);
    long quantityMilli = ItemService.toMilli(input.quantity());
    Instant now = Instant.now();

    Store.awaitValue(
        store
            .db()
            .runTransaction(
                tx -> {
                  DocumentSnapshot favorite = Store.txGet(tx, ref);
                  if (!favorite.exists()) {
                    throw ApiException.notFound("Favorito não encontrado.");
                  }
                  if (!nameKey.equals(Text.key(Store.str(favorite, "name")))) {
                    for (QueryDocumentSnapshot other :
                        Store.txQuery(tx, store.favorites(hid)).getDocuments()) {
                      if (!other.getId().equals(id)
                          && nameKey.equals(Text.key(Store.str(other, "name")))) {
                        throw ApiException.conflict("duplicate_favorite", "Favorito já existe.");
                      }
                    }
                  }

                  // O favorito tem id estável: o item ligado acompanha a edição.
                  List<QueryDocumentSnapshot> linked =
                      Store.txQuery(tx, store.items(hid).whereEqualTo("favoriteId", id))
                          .getDocuments();
                  String favoriteKey = Store.str(favorite, "nameKey");
                  QueryDocumentSnapshot target =
                      linked.stream()
                          .filter(doc -> nameKey.equals(Store.str(doc, "nameKey")))
                          .findFirst()
                          .or(
                              () ->
                                  linked.stream()
                                      .filter(
                                          doc ->
                                              favoriteKey != null
                                                  && favoriteKey.equals(
                                                      Store.str(doc, "nameKey")))
                                      .findFirst())
                          .orElse(linked.isEmpty() ? null : linked.get(0));

                  DocumentReference index = store.nameIndex(hid, nameKey);
                  DocumentSnapshot indexDoc = Store.txGet(tx, index);
                  if (indexDoc.exists()
                      && (target == null
                          || !target.getId().equals(Store.str(indexDoc, "itemId")))) {
                    throw ApiException.conflict(
                        "duplicate_name", "Já existe um item com esse nome na lista.");
                  }
                  // Leituras antes de qualquer escrita, inclusive o índice antigo do item ligado.
                  String targetOldKey = target == null ? null : Store.str(target, "nameKey");
                  DocumentReference previousIndex =
                      targetOldKey != null
                              && !targetOldKey.isEmpty()
                              && !targetOldKey.equals(nameKey)
                          ? store.nameIndex(hid, targetOldKey)
                          : null;
                  DocumentSnapshot previousIndexDoc =
                      previousIndex == null ? null : Store.txGet(tx, previousIndex);

                  // Vários itens ligados não podem receber o mesmo nome: mantém o principal.
                  for (QueryDocumentSnapshot doc : linked) {
                    if (target == null || !doc.getId().equals(target.getId())) {
                      tx.update(doc.getReference(), "favoriteId", null);
                    }
                  }
                  tx.set(
                      ref,
                      data(name, nameKey, input, quantityMilli, now),
                      com.google.cloud.firestore.SetOptions.merge());
                  if (target != null) {
                    if (previousIndexDoc != null
                        && previousIndexDoc.exists()
                        && target.getId().equals(Store.str(previousIndexDoc, "itemId"))) {
                      tx.delete(previousIndex);
                    }
                    tx.update(
                        target.getReference(),
                        Store.map(
                            "name", name,
                            "nameKey", nameKey,
                            "category", input.category().name(),
                            "quantityMilli", quantityMilli,
                            "unit", input.unit().name(),
                            "priceCents", input.priceCents() == null ? 0L : input.priceCents(),
                            "version", Store.lng(target, "version", 0) + 1,
                            "updatedAt", Store.ts(now),
                            "updatedBy", uid));
                    tx.set(index, Store.map("itemId", target.getId(), "name", name));
                  }
                  return null;
                }));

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

  private Map<String, Object> data(
      String name, String nameKey, Input input, long quantityMilli, Instant now) {
    return Store.map(
        "name", name,
        "nameKey", nameKey,
        "category", input.category().name(),
        "quantityMilli", quantityMilli,
        "unit", input.unit().name(),
        "priceCents", input.priceCents() == null ? 0L : input.priceCents(),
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
