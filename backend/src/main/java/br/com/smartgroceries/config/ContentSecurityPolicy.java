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
            + "object-src 'none'; base-uri 'self'; frame-ancestors 'none'";
  }

  @Override
  public void writeHeaders(HttpServletRequest request, HttpServletResponse response) {
    String uri = request.getRequestURI();
    response.setHeader("Content-Security-Policy", uri.startsWith("/api/") ? API : document);
  }
}
