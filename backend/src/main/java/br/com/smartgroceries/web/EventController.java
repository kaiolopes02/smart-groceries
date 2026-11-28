package br.com.smartgroceries.web;

import br.com.smartgroceries.household.HouseholdService;
import br.com.smartgroceries.realtime.EventBus;
import br.com.smartgroceries.security.AuthFilter;
import java.util.Map;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@RestController
public class EventController {

  private final EventBus bus;
  private final HouseholdService household;

  public EventController(EventBus bus, HouseholdService household) {
    this.bus = bus;
    this.household = household;
  }

  /** SSE via fetch no cliente: o token vai no header, nunca na URL. */
  @GetMapping(path = "/api/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
  public SseEmitter events() {
    String uid = AuthFilter.current().uid();
    String hid = household.requireMember(uid).householdId();
    return bus.subscribe(hid);
  }

  @GetMapping("/api/health")
  public Map<String, Object> health() {
    return Map.of("status", "ok", "service", "smart-groceries");
  }
}
