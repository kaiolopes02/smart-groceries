package br.com.smartgroceries.web;

import br.com.smartgroceries.household.HouseholdService;
import br.com.smartgroceries.security.AuthFilter;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.Map;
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
public class HouseholdController {

  public record NameRequest(@NotBlank @Size(max = 60) String name) {}

  public record TransferRequest(@NotBlank String uid) {}

  private final HouseholdService service;

  public HouseholdController(HouseholdService service) {
    this.service = service;
  }

  @PostMapping("/households")
  public Map<String, Object> create(@Valid @RequestBody NameRequest body) {
    return service.create(AuthFilter.currentForWrite().uid(), body.name());
  }

  @GetMapping("/households/current")
  public Map<String, Object> current() {
    return service.current(AuthFilter.current().uid());
  }

  @PatchMapping("/households/current")
  public void rename(@Valid @RequestBody NameRequest body) {
    service.rename(AuthFilter.currentForWrite().uid(), body.name());
  }

  @PostMapping("/households/current/invites")
  public Map<String, Object> invite() {
    return service.createInvite(AuthFilter.currentForWrite().uid());
  }

  @PostMapping("/invites/{token}/accept")
  public Map<String, Object> accept(@PathVariable String token) {
    return service.acceptInvite(AuthFilter.currentForWrite().uid(), token);
  }

  @GetMapping("/invites/{token}")
  public Map<String, Object> inviteInfo(@PathVariable String token) {
    return service.inviteInfo(token);
  }

  @PostMapping("/invites/{token}/switch")
  public Map<String, Object> switchInvite(@PathVariable String token) {
    return service.switchInvite(AuthFilter.currentForWrite().uid(), token);
  }

  @DeleteMapping("/households/current/members/{uid}")
  public void removeMember(@PathVariable String uid) {
    service.removeMember(AuthFilter.currentForWrite().uid(), uid);
  }

  @PostMapping("/households/current/transfer")
  public void transfer(@Valid @RequestBody TransferRequest body) {
    service.transferOwnership(AuthFilter.currentForWrite().uid(), body.uid());
  }

  @PostMapping("/households/current/leave")
  public void leave() {
    service.leave(AuthFilter.currentForWrite().uid());
  }
}
