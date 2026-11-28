package br.com.smartgroceries.web;

import org.springframework.http.HttpStatus;

public class ApiException extends RuntimeException {

  private final HttpStatus status;
  private final String code;

  public ApiException(HttpStatus status, String code, String message) {
    super(message);
    this.status = status;
    this.code = code;
  }

  public HttpStatus status() {
    return status;
  }

  public String code() {
    return code;
  }

  public static ApiException unauthorized() {
    return new ApiException(HttpStatus.UNAUTHORIZED, "unauthorized", "Autenticação necessária.");
  }

  public static ApiException forbidden(String code, String message) {
    return new ApiException(HttpStatus.FORBIDDEN, code, message);
  }

  public static ApiException notFound(String message) {
    return new ApiException(HttpStatus.NOT_FOUND, "not_found", message);
  }

  public static ApiException badRequest(String code, String message) {
    return new ApiException(HttpStatus.BAD_REQUEST, code, message);
  }

  public static ApiException conflict(String code, String message) {
    return new ApiException(HttpStatus.CONFLICT, code, message);
  }

  public static ApiException tooManyRequests(long retryAfterSeconds) {
    ApiException e =
        new ApiException(
            HttpStatus.TOO_MANY_REQUESTS, "rate_limited", "Muitas requisições. Tente mais tarde.");
    e.retryAfter = retryAfterSeconds;
    return e;
  }

  private Long retryAfter;

  public Long retryAfter() {
    return retryAfter;
  }
}
