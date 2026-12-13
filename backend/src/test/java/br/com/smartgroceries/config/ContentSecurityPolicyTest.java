package br.com.smartgroceries.config;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

class ContentSecurityPolicyTest {

  private final ContentSecurityPolicy policy = new ContentSecurityPolicy("");

  @Test
  void documentEnforcesTrustedTypesAndBlocksFormNavigation() {
    MockHttpServletResponse response = write("/lista", true);

    String csp = response.getHeader("Content-Security-Policy");
    assertThat(csp)
        .contains("script-src 'self'")
        .contains("require-trusted-types-for 'script'")
        .contains("trusted-types angular angular#bundler ngsw")
        .contains("form-action 'none'")
        .contains("worker-src 'self'")
        .contains("upgrade-insecure-requests");
  }

  @Test
  void plainHttpDoesNotUpgradeAndBreakLocalServing() {
    MockHttpServletResponse response = write("/lista", false);

    assertThat(response.getHeader("Content-Security-Policy"))
        .contains("require-trusted-types-for 'script'")
        .doesNotContain("upgrade-insecure-requests");
  }

  @Test
  void apiOnlyGetsTheLockedDownPolicy() {
    MockHttpServletResponse response = write("/api/items", true);

    assertThat(response.getHeader("Content-Security-Policy"))
        .isEqualTo("default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
  }

  private MockHttpServletResponse write(String uri, boolean secure) {
    MockHttpServletRequest request = new MockHttpServletRequest("GET", uri);
    request.setSecure(secure);
    MockHttpServletResponse response = new MockHttpServletResponse();
    policy.writeHeaders(request, response);
    return response;
  }
}
