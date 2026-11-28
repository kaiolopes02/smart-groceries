package br.com.smartgroceries.config;

import com.google.auth.oauth2.GoogleCredentials;
import com.google.cloud.firestore.Firestore;
import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.cloud.FirestoreClient;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class FirebaseConfig {

  @Bean
  public FirebaseApp firebaseApp(
      @Value("${app.firebase.project-id}") String projectId,
      @Value("${app.firebase.credentials-file:}") String credentialsFile,
      @Value("${app.firebase.credentials-json:}") String credentialsJson) throws IOException {
    FirebaseOptions.Builder builder = FirebaseOptions.builder().setProjectId(projectId);
    builder.setCredentials(credentials(credentialsFile, credentialsJson));
    return FirebaseApp.initializeApp(builder.build());
  }

  // Emuladores locais aceitam credenciais fictícias; produção usa JSON em variável ou arquivo.
  private GoogleCredentials credentials(String credentialsFile, String credentialsJson)
      throws IOException {
    if (!credentialsJson.isBlank()) {
      return GoogleCredentials.fromStream(
          new java.io.ByteArrayInputStream(
              credentialsJson.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
    }
    if (!credentialsFile.isBlank()) {
      try (InputStream in = new FileInputStream(credentialsFile)) {
        return GoogleCredentials.fromStream(in);
      }
    }
    if (System.getenv("FIRESTORE_EMULATOR_HOST") != null) {
      return GoogleCredentials.create(
          new com.google.auth.oauth2.AccessToken(
              "emulator", java.util.Date.from(java.time.Instant.now().plusSeconds(3600))));
    }
    return GoogleCredentials.getApplicationDefault();
  }

  @Bean
  public Firestore firestore(FirebaseApp app) {
    return FirestoreClient.getFirestore(app);
  }

  @Bean
  public FirebaseAuth firebaseAuth(FirebaseApp app) {
    return FirebaseAuth.getInstance(app);
  }
}
