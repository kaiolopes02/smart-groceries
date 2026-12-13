package br.com.smartgroceries.web;

import br.com.smartgroceries.security.AuthFilter;
import br.com.smartgroceries.security.DeviceService;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Duration;
import java.util.Map;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/devices")
public class DeviceController {

  /** HttpOnly: a chave não fica legível para JavaScript, só para o servidor. */
  private static final String COOKIE = "sg_device";
  private static final String COOKIE_PATH = "/api/devices";
  private static final Duration COOKIE_MAX_AGE = Duration.ofDays(400);

  public record DeviceRequest(@NotBlank @Size(min = 32, max = 128) String deviceKey) {}

  private final DeviceService devices;

  public DeviceController(DeviceService devices) {
    this.devices = devices;
  }

  @PostMapping
  public Map<String, Object> register(
      @Valid @RequestBody DeviceRequest body,
      HttpServletRequest request,
      HttpServletResponse response) {
    devices.register(AuthFilter.currentForWrite().uid(), body.deviceKey());
    setCookie(request, response, body.deviceKey());
    return Map.of("ok", true);
  }

  @DeleteMapping
  public Map<String, Object> revoke(HttpServletRequest request, HttpServletResponse response) {
    devices.revoke(AuthFilter.currentForWrite().uid());
    clearCookie(request, response);
    return Map.of("ok", true);
  }

  /** Público: a posse da chave ou do cookie basta para apagar o próprio vínculo. */
  @PostMapping("/forget")
  public Map<String, Object> forget(
      @Valid @RequestBody(required = false) DeviceRequest body,
      HttpServletRequest request,
      HttpServletResponse response) {
    devices.forget(key(body, request));
    clearCookie(request, response);
    return Map.of("ok", true);
  }

  /** Público de propósito: a chave do aparelho é a prova de posse. */
  @PostMapping("/recover")
  public Map<String, Object> recover(
      @Valid @RequestBody(required = false) DeviceRequest body,
      HttpServletRequest request,
      HttpServletResponse response) {
    String key = key(body, request);
    String token = devices.recover(key);
    setCookie(request, response, key);
    return Map.of("token", token);
  }

  /** Corpo primeiro (clientes antigos); sem corpo, o cookie HttpOnly responde. */
  private static String key(DeviceRequest body, HttpServletRequest request) {
    String key = body != null ? body.deviceKey() : null;
    if (key == null || key.isBlank()) {
      key = cookie(request);
    }
    if (key == null || key.isBlank()) {
      throw ApiException.badRequest("invalid_device_key", "Chave de aparelho inválida.");
    }
    return key;
  }

  private static String cookie(HttpServletRequest request) {
    Cookie[] cookies = request.getCookies();
    if (cookies == null) {
      return null;
    }
    for (Cookie candidate : cookies) {
      if (COOKIE.equals(candidate.getName())) {
        return candidate.getValue();
      }
    }
    return null;
  }

  private static void setCookie(
      HttpServletRequest request, HttpServletResponse response, String key) {
    response.addHeader(HttpHeaders.SET_COOKIE, buildCookie(request, key, COOKIE_MAX_AGE).toString());
  }

  private static void clearCookie(HttpServletRequest request, HttpServletResponse response) {
    response.addHeader(
        HttpHeaders.SET_COOKIE,
        buildCookie(request, "", Duration.ZERO).toString());
  }

  private static ResponseCookie buildCookie(
      HttpServletRequest request, String key, Duration maxAge) {
    return ResponseCookie.from(COOKIE, key)
        .httpOnly(true)
        .secure(isHttps(request))
        .sameSite("Lax")
        .path(COOKIE_PATH)
        .maxAge(maxAge)
        .build();
  }

  /** O proxy termina o TLS; `isSecure` sozinho fica falso atrás dele. */
  private static boolean isHttps(HttpServletRequest request) {
    if (request.isSecure()) {
      return true;
    }
    String proto = request.getHeader("X-Forwarded-Proto");
    return proto != null && "https".equalsIgnoreCase(proto.split(",")[0].trim());
  }
}
