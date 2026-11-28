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

  public RateLimitFilter(
      @Value("${app.limits.requests-per-minute}") int general,
      @Value("${app.limits.export-per-minute}") int export,
      @Value("${app.limits.invite-per-minute}") int invite) {
    this.general = general;
    this.export = export;
    this.invite = invite;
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
    }

    String identity = identity();
    String key = bucket + ":" + identity;
    Deque<Long> window = hits.computeIfAbsent(key, k -> new ArrayDeque<>());
    long now = System.currentTimeMillis();
    synchronized (window) {
      while (!window.isEmpty() && now - window.peekFirst() > WINDOW_MS) {
        window.pollFirst();
      }
      if (window.size() >= limit) {
        long retry = Math.max(1, (WINDOW_MS - (now - window.peekFirst())) / 1000);
        response.setStatus(429);
        response.setHeader("Retry-After", String.valueOf(retry));
        response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
        response.getWriter().write("{\"title\":\"rate_limited\",\"status\":429}");
        return;
      }
      window.addLast(now);
    }
    chain.doFilter(request, response);
  }

  private String identity() {
    var authentication = SecurityContextHolder.getContext().getAuthentication();
    if (authentication != null && authentication.getPrincipal() instanceof AppUser user) {
      return user.uid();
    }
    return "anonymous";
  }
}
