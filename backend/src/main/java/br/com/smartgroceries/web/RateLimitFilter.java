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
  /** Teto defensivo: IPs forjados não podem crescer o mapa sem limite. */
  private static final int MAX_KEYS = 50_000;
  private static final String GLOBAL_RECOVER = "recover:global";
  private final Map<String, Deque<Long>> hits = new ConcurrentHashMap<>();
  private final int general;
  private final int export;
  private final int invite;
  private final int recover;
  private final int recoverGlobal;

  public RateLimitFilter(
      @Value("${app.limits.requests-per-minute}") int general,
      @Value("${app.limits.export-per-minute}") int export,
      @Value("${app.limits.invite-per-minute}") int invite,
      @Value("${app.limits.recover-per-minute:20}") int recover,
      @Value("${app.limits.recover-global-per-minute:300}") int recoverGlobal) {
    this.general = general;
    this.export = export;
    this.invite = invite;
    this.recover = recover;
    this.recoverGlobal = recoverGlobal;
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
    boolean deviceRoute =
        path.equals("/api/devices/recover") || path.equals("/api/devices/forget");
    int limit = general;
    String bucket = "general";
    if (path.startsWith("/api/privacy/export")) {
      limit = export;
      bucket = "export";
    } else if (path.contains("/invites")) {
      limit = invite;
      bucket = "invite";
    } else if (deviceRoute) {
      limit = recover;
      bucket = "recover";
    }

    if (hits.size() >= MAX_KEYS) {
      // O teto global não pode ser zerado por chaves forjadas.
      hits.entrySet().removeIf(entry -> !GLOBAL_RECOVER.equals(entry.getKey()));
    }
    long now = System.currentTimeMillis();
    String key = bucket + ":" + (deviceRoute ? "ip:" + clientIp(request) : identity(request));
    long retryAfter = consume(key, limit, now);
    // Só o recover anônimo precisa de teto global; forget autenticado fica no limite por IP.
    if (retryAfter == 0 && path.equals("/api/devices/recover")) {
      retryAfter = consume(GLOBAL_RECOVER, recoverGlobal, now);
    }
    if (retryAfter > 0) {
      response.setStatus(429);
      response.setHeader("Retry-After", String.valueOf(retryAfter));
      response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
      response.getWriter().write("{\"title\":\"rate_limited\",\"status\":429}");
      return;
    }
    chain.doFilter(request, response);
  }

  /** Consome uma janela; devolve 0 quando passou ou os segundos para tentar de novo. */
  private long consume(String key, int maxHits, long now) {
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
    return limited[0] ? retryAfter[0] : 0;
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

  /**
   * O proxy appende o IP do cliente no fim do X-Forwarded-For. Ler o último hop impede
   * que um valor forjado à esquerda escolha o bucket. Sem header, vale o socket.
   */
  private static String clientIp(HttpServletRequest request) {
    String header = request.getHeader("X-Forwarded-For");
    if (header != null) {
      String[] hops = header.split(",");
      // O proxy appende o IP do cliente no fim; valores à esquerda são do cliente/forjados.
      for (int i = hops.length - 1; i >= 0; i--) {
        String hop = hops[i].trim();
        if (!hop.isEmpty()
            && hop.length() <= 45
            && hop.matches("[0-9a-fA-F:.]+")
            && isPublic(hop)) {
          return hop;
        }
      }
    }
    return request.getRemoteAddr();
  }

  /** Hops privados/reservados não escolhem bucket: o teto global cobre o resto. */
  private static boolean isPublic(String host) {
    String value = host.toLowerCase();
    if (value.startsWith("::ffff:")) {
      return isPublic(value.substring("::ffff:".length()));
    }
    if (value.indexOf(':') >= 0) {
      return !(value.equals("::")
          || value.equals("::1")
          || value.startsWith("fc")
          || value.startsWith("fd")
          || value.startsWith("fe8")
          || value.startsWith("fe9")
          || value.startsWith("fea")
          || value.startsWith("feb"));
    }
    String[] parts = host.split("\\.");
    if (parts.length != 4) {
      return false;
    }
    int[] octets = new int[4];
    for (int i = 0; i < 4; i++) {
      try {
        octets[i] = Integer.parseInt(parts[i]);
      } catch (NumberFormatException e) {
        return false;
      }
      if (octets[i] < 0 || octets[i] > 255) {
        return false;
      }
    }
    int a = octets[0];
    int b = octets[1];
    return a != 0
        && a != 10
        && a != 127
        && !(a == 169 && b == 254)
        && !(a == 172 && b >= 16 && b <= 31)
        && !(a == 192 && b == 168)
        && !(a == 100 && b >= 64 && b <= 127)
        && !(a == 192 && b == 0)
        && !(a == 198 && (b == 18 || b == 19))
        && a < 224;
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
