package br.com.smartgroceries.realtime;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.smartgroceries.web.ApiException;
import org.junit.jupiter.api.Test;

class EventBusTest {

  @Test
  void capsConcurrentStreamsPerHousehold() {
    EventBus bus = new EventBus();
    for (int i = 0; i < 200; i++) {
      bus.subscribe("hid");
    }
    assertThatThrownBy(() -> bus.subscribe("hid"))
        .isInstanceOf(ApiException.class)
        .extracting(e -> ((ApiException) e).status().value())
        .isEqualTo(429);
  }
}
