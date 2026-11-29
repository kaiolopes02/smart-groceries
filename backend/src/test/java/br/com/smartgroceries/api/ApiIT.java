package br.com.smartgroceries.api;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.google.cloud.firestore.Firestore;
import java.util.UUID;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

/**
 * Base dos testes de integração. Exige o emulador do Firestore:
 * FIRESTORE_EMULATOR_HOST=127.0.0.1:8081
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@EnabledIfEnvironmentVariable(named = "FIRESTORE_EMULATOR_HOST", matches = ".+")
abstract class ApiIT {

  @Autowired protected MockMvc mvc;
  @Autowired protected ObjectMapper json;
  @Autowired protected Firestore firestore;

  protected String newUid() {
    return "u-" + UUID.randomUUID();
  }

  protected String bearer(String uid) {
    return "Bearer " + uid;
  }

  protected JsonNode body(MvcResult result) throws Exception {
    String content = result.getResponse().getContentAsString();
    return content.isBlank() ? json.nullNode() : json.readTree(content);
  }

  protected String createHousehold(String uid, String name) throws Exception {
    MvcResult result =
        mvc.perform(
                org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(
                        "/api/households")
                    .header("Authorization", bearer(uid))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"name\":\"" + name + "\"}"))
            .andReturn();
    return body(result).get("id").asText();
  }

  protected JsonNode createItem(String uid, String name, long priceCents) throws Exception {
    MvcResult result =
        mvc.perform(
                org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/items")
                    .header("Authorization", bearer(uid))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        "{\"name\":\""
                            + name
                            + "\",\"category\":\"ALIMENTOS\",\"quantity\":1,\"unit\":\"UN\",\"priceCents\":"
                            + priceCents
                            + "}"))
            .andReturn();
    return body(result);
  }
}
