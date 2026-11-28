package br.com.smartgroceries.realtime;

import java.io.IOException;
import java.time.Instant;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@Component
public class EventBus {

  private final Map<String, Set<SseEmitter>> emitters = new ConcurrentHashMap<>();

  public SseEmitter subscribe(String householdId) {
    SseEmitter emitter = new SseEmitter(0L);
    emitters.computeIfAbsent(householdId, k -> ConcurrentHashMap.newKeySet()).add(emitter);
    emitter.onCompletion(() -> remove(householdId, emitter));
    emitter.onTimeout(() -> remove(householdId, emitter));
    emitter.onError(e -> remove(householdId, emitter));
    try {
      emitter.send(SseEmitter.event().name("ready").data(Map.of("at", Instant.now().toString())));
    } catch (IOException e) {
      remove(householdId, emitter);
    }
    return emitter;
  }

  public void publish(String householdId, String type) {
    Set<SseEmitter> targets = emitters.get(householdId);
    if (targets == null) {
      return;
    }
    for (SseEmitter emitter : targets) {
      try {
        emitter.send(
            SseEmitter.event()
                .name("change")
                .data(Map.of("type", type, "at", Instant.now().toString())));
      } catch (IOException | IllegalStateException e) {
        remove(householdId, emitter);
      }
    }
  }

  /** Mantém a conexão viva atrás de proxies com idle timeout. */
  @Scheduled(fixedRate = 20_000)
  public void heartbeat() {
    for (Map.Entry<String, Set<SseEmitter>> entry : emitters.entrySet()) {
      for (SseEmitter emitter : entry.getValue()) {
        try {
          emitter.send(SseEmitter.event().comment("ping"));
        } catch (IOException | IllegalStateException e) {
          remove(entry.getKey(), emitter);
        }
      }
    }
  }

  private void remove(String householdId, SseEmitter emitter) {
    Set<SseEmitter> set = emitters.get(householdId);
    if (set != null) {
      set.remove(emitter);
      if (set.isEmpty()) {
        emitters.remove(householdId);
      }
    }
  }
}
