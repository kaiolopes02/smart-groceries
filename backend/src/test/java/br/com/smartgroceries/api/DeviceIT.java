package br.com.smartgroceries.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.UserRecord;
import jakarta.servlet.http.Cookie;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

class DeviceIT extends ApiIT {

  @Autowired private FirebaseAuth firebaseAuth;

  @Test
  void registerSetsHttpOnlyCookieAndTheCookieRecoversTheBinding() throws Exception {
    String uid = createUser();
    String key = newKey();
    MvcResult registered = register(uid, key);
    String setCookie = registered.getResponse().getHeader("Set-Cookie");

    assertThat(setCookie)
        .contains("sg_device=" + key)
        .contains("HttpOnly")
        .contains("Path=/api/devices")
        .contains("SameSite=Lax");

    String token =
        body(
                mvc.perform(post("/api/devices/recover").cookie(new Cookie("sg_device", key)))
                    .andExpect(status().isOk())
                    .andReturn())
            .get("token")
            .asText();
    assertThat(token).isNotBlank();
  }

  @Test
  void forgetAcceptsTheCookieAloneAndRemovesTheBinding() throws Exception {
    String uid = createUser();
    String key = newKey();
    register(uid, key);

    MvcResult forgotten =
        mvc.perform(post("/api/devices/forget").cookie(new Cookie("sg_device", key)))
            .andExpect(status().isOk())
            .andReturn();
    assertThat(forgotten.getResponse().getHeader("Set-Cookie")).contains("Max-Age=0");

    mvc.perform(post("/api/devices/recover").cookie(new Cookie("sg_device", key)))
        .andExpect(status().isNotFound());
  }

  @Test
  void secureCookieFollowsTheProxyTlsHeader() throws Exception {
    String uid = createUser();
    String key = newKey();

    String setCookie =
        mvc.perform(
                post("/api/devices")
                    .header("Authorization", bearer(uid))
                    .header("X-Forwarded-Proto", "https")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"deviceKey\":\"" + key + "\"}"))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getHeader("Set-Cookie");

    assertThat(setCookie).contains("Secure");
  }

  @Test
  void recoverWithoutBodyOrCookieIsBadRequest() throws Exception {
    mvc.perform(post("/api/devices/recover")).andExpect(status().isBadRequest());
  }

  private MvcResult register(String uid, String key) throws Exception {
    return mvc.perform(
            post("/api/devices")
                .header("Authorization", bearer(uid))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"deviceKey\":\"" + key + "\"}"))
        .andExpect(status().isOk())
        .andReturn();
  }

  private String createUser() throws Exception {
    String uid = newUid();
    firebaseAuth.createUser(new UserRecord.CreateRequest().setUid(uid));
    return uid;
  }

  /** 43 caracteres base64url, sem colidir com o vínculo de outro teste. */
  private static String newKey() {
    return UUID.randomUUID().toString().replace("-", "") + "abcdefghijk";
  }
}
