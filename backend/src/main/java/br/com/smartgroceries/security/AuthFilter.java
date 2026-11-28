package br.com.smartgroceries.security;

import br.com.smartgroceries.web.ApiException;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.filter.OncePerRequestFilter;

/** Valida o Bearer token e publica o usuário no SecurityContext. */
@Component
public class AuthFilter extends OncePerRequestFilter {

  /** Produção exige e-mail verificado; o perfil dev pode relaxar para teste local. */
  private static volatile boolean requireVerified = true;

  private final TokenVerifier verifier;

  public AuthFilter(
      TokenVerifier verifier,
      @Value("${app.auth.require-email-verified:true}") boolean requireVerified) {
    this.verifier = verifier;
    AuthFilter.requireVerified = requireVerified;
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {
    String header = request.getHeader("Authorization");
    if (header != null && header.startsWith("Bearer ")) {
      AppUser user;
      try {
        user = verifier.verify(header.substring(7).trim());
      } catch (ApiException e) {
        // Exceção em filtro não passa pelo @RestControllerAdvice: responder aqui.
        writeProblem(response, e);
        return;
      }
      var authentication =
          new UsernamePasswordAuthenticationToken(
              user, null, List.of(new SimpleGrantedAuthority("ROLE_USER")));
      SecurityContextHolder.getContext().setAuthentication(authentication);
    }
    chain.doFilter(request, response);
  }

  private static void writeProblem(HttpServletResponse response, ApiException e) throws IOException {
    response.setStatus(e.status().value());
    response.setContentType("application/problem+json");
    response.setCharacterEncoding("UTF-8");
    if (e.retryAfter() != null) {
      response.setHeader("Retry-After", String.valueOf(e.retryAfter()));
    }
    response
        .getWriter()
        .write(
            "{\"title\":\""
                + e.code()
                + "\",\"status\":"
                + e.status().value()
                + ",\"detail\":\""
                + e.getMessage().replace("\"", "'")
                + "\"}");
  }

  public static AppUser current() {
    var authentication = SecurityContextHolder.getContext().getAuthentication();
    if (authentication == null || !(authentication.getPrincipal() instanceof AppUser user)) {
      throw ApiException.unauthorized();
    }
    return user;
  }

  /** Escrita exige e-mail verificado. Sessão anônima não tem e-mail a confirmar. */
  public static AppUser currentForWrite() {
    AppUser user = current();
    if (requireVerified && !user.anonymous() && !user.emailVerified()) {
      throw ApiException.forbidden("email_not_verified", "Confirme seu e-mail para alterar dados.");
    }
    return user;
  }
}
