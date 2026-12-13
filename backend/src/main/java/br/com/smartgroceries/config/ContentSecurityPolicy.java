package br.com.smartgroceries.config;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.web.header.HeaderWriter;

/**
 * CSP separada por tipo de resposta: a API devolve só JSON, o documento precisa
 * carregar script, CSS, fonte e falar com o Firebase.
 */
public class ContentSecurityPolicy implements HeaderWriter {

  private static final String API =
      "default-src 'none'; frame-ancestors 'none'; base-uri 'none'";

  private final String document;

  /** @param extraConnect origem adicional liberada em connect-src (ex.: emulador em dev). */
  public ContentSecurityPolicy(String extraConnect) {
    String extra = extraConnect == null || extraConnect.isBlank() ? "" : " " + extraConnect.trim();
    this.document =
        "default-src 'self'; "
            + "script-src 'self'; "
            + "style-src 'self' 'unsafe-inline'; "
            + "font-src 'self'; "
            + "img-src 'self' data:; "
            + "connect-src 'self' https://identitytoolkit.googleapis.com "
            + "https://securetoken.googleapis.com https://www.googleapis.com "
            + "https://smart-groceries-9883e.firebaseapp.com"
            + extra
            + "; "
            + "frame-src https://smart-groceries-9883e.firebaseapp.com; "
            + "worker-src 'self'; manifest-src 'self'; "
            + "object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'; "
            // Angular cria os próprios chunks; Trusted Types bloqueia sinks DOM com string.
            + "trusted-types angular angular#bundler ngsw; require-trusted-types-for 'script'";
  }

  @Override
  public void writeHeaders(HttpServletRequest request, HttpServletResponse response) {
    String uri = request.getRequestURI();
    if (uri.startsWith("/api/")) {
      response.setHeader("Content-Security-Policy", API);
      return;
    }
    // Só em HTTPS: em HTTP local o upgrade quebraria o app servido pelo backend.
    String policy = document + (isHttps(request) ? "; upgrade-insecure-requests" : "");
    response.setHeader("Content-Security-Policy", policy);
  }

  private static boolean isHttps(HttpServletRequest request) {
    if (request.isSecure()) {
      return true;
    }
    String proto = request.getHeader("X-Forwarded-Proto");
    return proto != null && "https".equalsIgnoreCase(proto.split(",")[0].trim());
  }
}
