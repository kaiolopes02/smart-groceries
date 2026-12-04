package br.com.smartgroceries.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import br.com.smartgroceries.privacy.PrivacyService;
import br.com.smartgroceries.security.AppUser;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

class ConsentFilterTest {

  private final PrivacyService privacy = mock(PrivacyService.class);
  private final ConsentFilter filter = new ConsentFilter(privacy, true);

  @BeforeEach
  void reset() {
    filter.clearCache();
  }

  @AfterEach
  void clear() {
    SecurityContextHolder.clearContext();
  }

  @Test
  void blocksDataWhenCurrentAcceptanceIsMissing() throws Exception {
    when(privacy.hasCurrentAcceptance("u1")).thenReturn(false);
    AtomicInteger calls = new AtomicInteger();
    MockHttpServletResponse response = request("/api/items", calls);

    assertThat(calls.get()).isZero();
    assertThat(response.getStatus()).isEqualTo(403);
    assertThat(response.getContentAsString()).contains("consent_required");
  }

  @Test
  void allowsDataAfterAcceptance() throws Exception {
    when(privacy.hasCurrentAcceptance("u1")).thenReturn(true);
    AtomicInteger calls = new AtomicInteger();
    MockHttpServletResponse response = request("/api/items", calls);

    assertThat(calls.get()).isOne();
    assertThat(response.getStatus()).isEqualTo(200);
  }

  @Test
  void privacyRoutesStayOpenForDataSubjectRights() throws Exception {
    when(privacy.hasCurrentAcceptance("u1")).thenReturn(false);
    AtomicInteger calls = new AtomicInteger();
    MockHttpServletResponse response = request("/api/privacy/export", calls);

    assertThat(calls.get()).isOne();
    assertThat(response.getStatus()).isEqualTo(200);
  }

  @Test
  void unauthenticatedRequestIsLeftToSpringSecurity() throws Exception {
    AtomicInteger calls = new AtomicInteger();
    MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/items");
    MockHttpServletResponse response = new MockHttpServletResponse();
    filter.doFilter(request, response, (req, res) -> calls.incrementAndGet());

    assertThat(calls.get()).isOne();
  }

  private MockHttpServletResponse request(String uri, AtomicInteger calls) throws Exception {
    SecurityContextHolder.getContext()
        .setAuthentication(
            new UsernamePasswordAuthenticationToken(
                new AppUser("u1", null, true, true), null, List.of()));
    MockHttpServletRequest request = new MockHttpServletRequest("GET", uri);
    MockHttpServletResponse response = new MockHttpServletResponse();
    filter.doFilter(request, response, (req, res) -> calls.incrementAndGet());
    return response;
  }
}
