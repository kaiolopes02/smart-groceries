package br.com.smartgroceries.web;

import br.com.smartgroceries.privacy.PrivacyService;
import br.com.smartgroceries.security.AppUser;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Exige aceite vigente de termos e política antes de qualquer tratamento.
 * Rotas de privacidade continuam abertas para o titular exercer direitos.
 */
@Component
public class ConsentFilter extends OncePerRequestFilter {

  private final PrivacyService privacy;
  private final boolean enforce;
  private final Set<String> accepted = ConcurrentHashMap.newKeySet();

  public ConsentFilter(
      PrivacyService privacy, @Value("${app.legal.enforce:true}") boolean enforce) {
    this.privacy = privacy;
    this.enforce = enforce;
  }

  @Override
  protected boolean shouldNotFilter(HttpServletRequest request) {
    if (!enforce || "OPTIONS".equals(request.getMethod())) {
      return true;
    }
    String uri = request.getRequestURI();
    return !uri.startsWith("/api/")
        || uri.equals("/api/health")
        || uri.startsWith("/api/privacy/");
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {
    var authentication = SecurityContextHolder.getContext().getAuthentication();
    if (authentication == null || !(authentication.getPrincipal() instanceof AppUser user)) {
      // Sem autenticação o Spring Security responde 401 antes de qualquer dado.
      chain.doFilter(request, response);
      return;
    }
    String uid = user.uid();
    if (!accepted.contains(uid)) {
      if (!privacy.hasCurrentAcceptance(uid)) {
        response.setStatus(403);
        response.setContentType("application/problem+json");
        response.setCharacterEncoding("UTF-8");
        response
            .getWriter()
            .write(
                "{\"title\":\"consent_required\",\"status\":403,"
                    + "\"detail\":\"Aceite os termos de uso e a política de privacidade vigentes.\"}");
        return;
      }
      accepted.add(uid);
    }
    chain.doFilter(request, response);
  }

  /** Evita cache permanente de sessões anônimas que deixam de existir. */
  @Scheduled(fixedRate = 3_600_000)
  public void clearCache() {
    accepted.clear();
  }
}
