package br.com.smartgroceries.web;

import br.com.smartgroceries.security.AppUser;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Rate limit em memória, janela deslizante de 60s.
 * shortcut: válido para uma instância; trocar por Redis quando houver mais de uma.
 */
@Component
public class RateLimitFilter extends OncePerRequestFilter {

  private static final long WINDOW_MS = 60_000;
  private final Map<String, Deque<Long>> hits = new ConcurrentHashMap<>();
  private final int general;
  private final int export;
  private final int invite;
  private final int recover;

  public RateLimitFilter(
      @Value("${app.limits.requests-per-minute}") int general,
      @Value("${app.limits.export-per-minute}") int export,
      @Value("${app.limits.invite-per-minute}") int invite,
      @Value("${app.limits.recover-per-minute:20}") int recover) {
    this.general = general;
    this.export = export;
    this.invite = invite;
    this.recover = recover;
  }

  @Override
  protected boolean shouldNotFilter(HttpServletRequest request) {
    String uri = request.getRequestURI();
    // Assets estáticos não levam token. Health fica fora para o provedor não reiniciar o app.
    return !uri.startsWith("/api/") || uri.equals("/api/health");
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {
    String path = request.getRequestURI();
    int limit = general;
    String bucket = "general";
    if (path.startsWith("/api/privacy/export")) {
      limit = export;
      bucket = "export";
    } else if (path.contains("/invites")) {
      limit = invite;
      bucket = "invite";
    } else if (path.equals("/api/devices/recover") || path.equals("/api/devices/forget")) {
      limit = recover;
      bucket = "recover";
    }

    String key =
        bucket + ":"
            + (path.equals("/api/devices/recover") || path.equals("/api/devices/forget")
                ? "ip:" + request.getRemoteAddr()
                : identity(request));
    long now = System.currentTimeMillis();
    int maxHits = limit;
    boolean[] limited = new boolean[1];
    long[] retryAfter = new long[1];
    hits.compute(
        key,
        (k, current) -> {
          Deque<Long> window = current == null ? new ArrayDeque<>() : current;
          while (!window.isEmpty() && now - window.peekFirst() > WINDOW_MS) {
            window.pollFirst();
          }
          if (window.size() >= maxHits) {
            limited[0] = true;
            retryAfter[0] = Math.max(1, (WINDOW_MS - (now - window.peekFirst())) / 1000);
            return window;
          }
          window.addLast(now);
          return window;
        });
    if (limited[0]) {
      response.setStatus(429);
      response.setHeader("Retry-After", String.valueOf(retryAfter[0]));
      response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
      response.getWriter().write("{\"title\":\"rate_limited\",\"status\":429}");
      return;
    }
    chain.doFilter(request, response);
  }

  /** Remove janelas vencidas: sessões anônimas criam chaves sem limite. */
  @Scheduled(fixedRate = 60_000)
  public void evictStale() {
    long now = System.currentTimeMillis();
    for (String key : hits.keySet()) {
      hits.computeIfPresent(
          key,
          (k, window) -> {
            while (!window.isEmpty() && now - window.peekFirst() > WINDOW_MS) {
              window.pollFirst();
            }
            return window.isEmpty() ? null : window;
          });
    }
  }

  private String identity(HttpServletRequest request) {
    var authentication = SecurityContextHolder.getContext().getAuthentication();
    if (authentication != null && authentication.getPrincipal() instanceof AppUser user) {
      return user.uid();
    }
    // Rota pública (recuperação de aparelho): sem uid, limita por origem.
    return "ip:" + request.getRemoteAddr();
  }
}
