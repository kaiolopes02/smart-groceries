package br.com.smartgroceries.web;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

class RateLimitFilterTest {

  private final RateLimitFilter filter = new RateLimitFilter(2, 1, 1, 1);

  @Test
  void staticAssetsAreNotCounted() throws Exception {
    for (int i = 0; i < 5; i++) {
      AtomicInteger calls = new AtomicInteger();
      MockHttpServletResponse response = request("/main.js", "10.0.0.1", calls);
      assertThat(calls.get()).isOne();
      assertThat(response.getStatus()).isEqualTo(200);
    }
  }

  @Test
  void apiIsLimitedPerIp() throws Exception {
    AtomicInteger calls = new AtomicInteger();
    request("/api/items", "10.0.0.1", calls);
    request("/api/items", "10.0.0.1", calls);
    MockHttpServletResponse blocked = request("/api/items", "10.0.0.1", calls);

    assertThat(calls.get()).isEqualTo(2);
    assertThat(blocked.getStatus()).isEqualTo(429);
    assertThat(blocked.getHeader("Retry-After")).isNotBlank();
  }

  @Test
  void healthCheckIsNeverLimited() throws Exception {
    AtomicInteger calls = new AtomicInteger();
    for (int i = 0; i < 5; i++) {
      MockHttpServletResponse response = request("/api/health", "10.0.0.1", calls);
      assertThat(response.getStatus()).isEqualTo(200);
    }
    assertThat(calls.get()).isEqualTo(5);
  }

  @Test
  void recoverUsesTheAppendedProxyHopAsTheBucket() throws Exception {
    AtomicInteger calls = new AtomicInteger();
    request("/api/devices/recover", "10.0.0.1", calls, "1.1.1.1, 9.9.9.9");
    MockHttpServletResponse blocked =
        request("/api/devices/recover", "10.0.0.1", calls, "2.2.2.2, 9.9.9.9");

    assertThat(calls.get()).isOne();
    assertThat(blocked.getStatus()).isEqualTo(429);
  }

  private MockHttpServletResponse request(String uri, String ip, AtomicInteger calls)
      throws Exception {
    return request(uri, ip, calls, null);
  }

  private MockHttpServletResponse request(
      String uri, String ip, AtomicInteger calls, String forwardedFor) throws Exception {
    MockHttpServletRequest request = new MockHttpServletRequest("GET", uri);
    request.setRemoteAddr(ip);
    if (forwardedFor != null) {
      request.addHeader("X-Forwarded-For", forwardedFor);
    }
    MockHttpServletResponse response = new MockHttpServletResponse();
    filter.doFilter(request, response, (req, res) -> calls.incrementAndGet());
    return response;
  }
}
