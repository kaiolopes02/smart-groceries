package br.com.smartgroceries.web;

import br.com.smartgroceries.privacy.PrivacyService;
import br.com.smartgroceries.security.AuthFilter;
import br.com.smartgroceries.user.UserService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
public class MeAndPrivacyController {

  public record ProfileRequest(@Size(max = 80) String displayName, String theme) {}

  public record ConsentRequest(
      @NotBlank String type, @NotBlank @Size(max = 20) String version, boolean accepted) {}

  private final UserService users;
  private final PrivacyService privacy;

  public MeAndPrivacyController(UserService users, PrivacyService privacy) {
    this.users = users;
    this.privacy = privacy;
  }

  @GetMapping("/me")
  public Map<String, Object> me() {
    return users.me(AuthFilter.current().uid());
  }

  @PatchMapping("/me")
  public Map<String, Object> updateMe(@Valid @RequestBody ProfileRequest body) {
    return users.update(AuthFilter.currentForWrite().uid(), body.displayName(), body.theme());
  }

  @GetMapping("/privacy/export")
  public ResponseEntity<Map<String, Object>> export() {
    Map<String, Object> data = privacy.export(AuthFilter.current().uid());
    return ResponseEntity.ok()
        .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"meus-dados.json\"")
        .contentType(MediaType.APPLICATION_JSON)
        .body(data);
  }

  @GetMapping("/privacy/consents")
  public List<Map<String, Object>> consents() {
    return privacy.consents(AuthFilter.current().uid());
  }

  @PostMapping("/privacy/consents")
  public Map<String, Object> consent(@Valid @RequestBody ConsentRequest body) {
    return privacy.recordConsent(
        AuthFilter.currentForWrite().uid(), body.type(), body.version(), body.accepted());
  }

  @PostMapping("/privacy/consents/{id}/revoke")
  public Map<String, Object> revoke(@PathVariable String id) {
    return privacy.revokeConsent(AuthFilter.currentForWrite().uid(), id);
  }

  @DeleteMapping("/privacy/account")
  public void deleteAccount() {
    privacy.deleteAccount(AuthFilter.currentForWrite().uid());
  }
}
