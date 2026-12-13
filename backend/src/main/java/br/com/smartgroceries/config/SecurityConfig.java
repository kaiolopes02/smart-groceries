package br.com.smartgroceries.config;

import br.com.smartgroceries.security.AuthFilter;
import br.com.smartgroceries.web.ConsentFilter;
import br.com.smartgroceries.web.RateLimitFilter;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Arrays;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

@Configuration
public class SecurityConfig {

  @Bean
  public SecurityFilterChain filterChain(
      HttpSecurity http,
      AuthFilter authFilter,
      RateLimitFilter rateLimitFilter,
      ConsentFilter consentFilter,
      @Value("${app.csp.connect-extra:}") String cspConnectExtra)
      throws Exception {
    http.csrf(csrf -> csrf.disable())
        .cors(Customizer.withDefaults())
        .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
        .authorizeHttpRequests(
            auth ->
                auth.dispatcherTypeMatchers(
                        jakarta.servlet.DispatcherType.ASYNC,
                        jakarta.servlet.DispatcherType.ERROR)
                    .permitAll()
                    .requestMatchers(HttpMethod.GET, "/api/health")
                    .permitAll()
                    // A chave do aparelho é a prova de posse; não há Bearer para validar.
                    .requestMatchers(HttpMethod.POST, "/api/devices/recover")
                    .permitAll()
                    .requestMatchers(HttpMethod.POST, "/api/devices/forget")
                    .permitAll()
                    .requestMatchers("/error")
                    .permitAll()
                    // Tudo que não é API é o app estático (mesma origem do backend).
                    .requestMatchers("/api/**")
                    .authenticated()
                    .anyRequest()
                    .permitAll())
        .exceptionHandling(
            e ->
                e.authenticationEntryPoint(
                        (req, res, ex) -> writeProblem(res, 401, "unauthorized"))
                    .accessDeniedHandler(
                        (req, res, ex) -> writeProblem(res, 403, "forbidden")))
        .headers(
            headers ->
                headers
                    .contentTypeOptions(Customizer.withDefaults())
                    .frameOptions(frame -> frame.deny())
                    .referrerPolicy(
                        r -> r.policy(
                            org.springframework.security.web.header.writers
                                .ReferrerPolicyHeaderWriter.ReferrerPolicy
                                .STRICT_ORIGIN_WHEN_CROSS_ORIGIN))
                    .permissionsPolicyHeader(
                        p ->
                            p.policy(
                                "accelerometer=(), camera=(), geolocation=(), gyroscope=(), "
                                    + "magnetometer=(), microphone=(), payment=(), usb=()"))
                    .addHeaderWriter(new ContentSecurityPolicy(cspConnectExtra))
                    // Respostas autenticadas não podem ficar em cache de navegador ou proxy.
                    .addHeaderWriter(
                        (request, response) -> {
                          if (request.getRequestURI().startsWith("/api/")) {
                            response.setHeader("Cache-Control", "no-store");
                            response.setHeader("Pragma", "no-cache");
                          }
                        })
                    .httpStrictTransportSecurity(
                        h -> h.includeSubDomains(true).maxAgeInSeconds(31_536_000)))
        .addFilterBefore(authFilter, UsernamePasswordAuthenticationFilter.class)
        .addFilterAfter(rateLimitFilter, AuthFilter.class)
        .addFilterAfter(consentFilter, RateLimitFilter.class);
    return http.build();
  }

  private static void writeProblem(
      jakarta.servlet.http.HttpServletResponse response, int status, String title)
      throws java.io.IOException {
    response.setStatus(status);
    response.setContentType("application/problem+json");
    response.getWriter().write("{\"title\":\"" + title + "\",\"status\":" + status + "}");
  }

  @Bean
  public CorsConfigurationSource corsConfigurationSource(
      @Value("${app.cors.allowed-origins}") String allowedOrigins) {
    CorsConfiguration config = new CorsConfiguration();
    // Padrões aceitam "*" com credenciais; o cookie de aparelho precisa de credentials.
    config.setAllowedOriginPatterns(
        Arrays.stream(allowedOrigins.split(",")).map(String::trim).filter(s -> !s.isBlank()).toList());
    config.setAllowCredentials(true);
    config.setAllowedMethods(List.of("GET", "POST", "PATCH", "DELETE", "OPTIONS"));
    config.setAllowedHeaders(
        List.of("Authorization", "Content-Type", "X-Firebase-AppCheck", "Idempotency-Key"));
    config.setExposedHeaders(List.of("Retry-After"));
    config.setMaxAge(3600L);
    UrlBasedCorsConfigurationSource source =
        new UrlBasedCorsConfigurationSource() {
          @Override
          public CorsConfiguration getCorsConfiguration(HttpServletRequest request) {
            CorsConfiguration config = super.getCorsConfiguration(request);
            String origin = request.getHeader("Origin");
            // Module scripts enviam Origin até na mesma origem. Sem esta liberação,
            // um env var de CORS incompleto derruba todos os chunks do app.
            if (config != null && origin != null && sameOrigin(request, origin)) {
              CorsConfiguration same = new CorsConfiguration(config);
              same.addAllowedOrigin(origin);
              return same;
            }
            return config;
          }
        };
    source.registerCorsConfiguration("/**", config);
    return source;
  }

  private static boolean sameOrigin(HttpServletRequest request, String origin) {
    String proto = request.getHeader("X-Forwarded-Proto");
    String scheme =
        proto != null && !proto.isBlank() ? proto.split(",")[0].trim() : request.getScheme();
    String host = request.getHeader("Host");
    if (host == null || host.isBlank()) {
      host = request.getServerName();
      int port = request.getServerPort();
      boolean standard =
          ("http".equals(scheme) && port == 80) || ("https".equals(scheme) && port == 443);
      if (!standard) {
        host += ":" + port;
      }
    }
    return (scheme + "://" + host).equalsIgnoreCase(origin);
  }
}
