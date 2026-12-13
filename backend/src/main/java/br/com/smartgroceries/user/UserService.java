package br.com.smartgroceries.user;

import br.com.smartgroceries.audit.AuditService;
import br.com.smartgroceries.domain.Store;
import br.com.smartgroceries.domain.Text;
import br.com.smartgroceries.household.HouseholdService;
import br.com.smartgroceries.household.HouseholdService.Membership;
import br.com.smartgroceries.web.ApiException;
import com.google.cloud.firestore.DocumentSnapshot;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;

@Service
public class UserService {

  public static final List<String> THEMES =
      List.of(
          "CLARO", "ESCURO", "AZUL", "VERDE", "VIOLETA", "VERMELHO", "LARANJA", "AMARELO", "ANIL", "ROSA");

  private final Store store;
  private final HouseholdService household;
  private final AuditService audit;

  public UserService(Store store, HouseholdService household, AuditService audit) {
    this.store = store;
    this.household = household;
    this.audit = audit;
  }

  /** Perfil mínimo: sem e-mail e sem nome completo no banco. */
  public Map<String, Object> me(String uid) {
    requireNotDeleted(uid);
    DocumentSnapshot doc = Store.await(store.user(uid).get());
    if (!doc.exists()) {
      Store.awaitValue(
          store.user(uid).set(Store.map("theme", "CLARO", "createdAt", Store.ts(Instant.now()))));
      doc = Store.await(store.user(uid).get());
    }
    // Sem login não há onboarding: o primeiro acesso cria a família automaticamente.
    if (Text.blank(Store.str(doc, "householdId"))) {
      try {
        household.create(uid, "Minha família");
      } catch (ApiException e) {
        // Duas abas ao mesmo tempo: a outra já criou a família. Outra falha não pode ser mascarada.
        if (!"already_has_household".equals(e.code())) {
          throw e;
        }
      }
      doc = Store.await(store.user(uid).get());
    }
    Map<String, Object> out = new LinkedHashMap<>();
    out.put("uid", uid);
    out.put("displayName", Store.str(doc, "displayName"));
    out.put("theme", Store.str(doc, "theme") == null ? "CLARO" : Store.str(doc, "theme"));
    out.put("householdId", Store.str(doc, "householdId"));
    String hid = Store.str(doc, "householdId");
    if (hid != null && !hid.isBlank()) {
      try {
        Membership membership = household.requireMember(uid);
        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("id", hid);
        summary.put("name", Store.str(Store.await(store.household(hid).get()), "name"));
        summary.put("role", membership.role());
        out.put("household", summary);
      } catch (ApiException e) {
        out.put("household", null);
      }
    } else {
      out.put("household", null);
    }
    return out;
  }

  public Map<String, Object> update(String uid, String displayName, String theme) {
    requireNotDeleted(uid);
    Map<String, Object> changes = new LinkedHashMap<>();
    if (displayName != null) {
      String clean = Text.clean(displayName);
      if (clean.length() > 80) {
        throw ApiException.badRequest("invalid_name", "Nome deve ter no máximo 80 caracteres.");
      }
      changes.put("displayName", clean.isEmpty() ? null : clean);
    }
    if (theme != null) {
      if (!THEMES.contains(theme)) {
        throw ApiException.badRequest("invalid_theme", "Tema desconhecido.");
      }
      changes.put("theme", theme);
    }
    if (changes.isEmpty()) {
      throw ApiException.badRequest("empty_update", "Nada para atualizar.");
    }
    Store.awaitValue(store.user(uid).set(changes, com.google.cloud.firestore.SetOptions.merge()));
    audit.log("profile_updated", uid, "user", "ok");
    return me(uid);
  }

  /** Conta excluída não pode ser recriada por um token ainda em cache. */
  private void requireNotDeleted(String uid) {
    if (Store.await(store.deletion(uid).get()).exists()) {
      throw new ApiException(
          org.springframework.http.HttpStatus.GONE,
          "account_deleted",
          "Esta conta foi excluída.");
    }
  }
}
