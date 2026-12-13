package br.com.smartgroceries.domain;

import com.google.api.core.ApiFuture;
import com.google.cloud.firestore.CollectionReference;
import com.google.cloud.firestore.DocumentReference;
import com.google.cloud.firestore.DocumentSnapshot;
import com.google.cloud.firestore.Firestore;
import com.google.cloud.firestore.Query;
import com.google.cloud.firestore.QuerySnapshot;
import com.google.cloud.firestore.Transaction;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import org.springframework.stereotype.Component;

/** Acesso único ao Firestore. O cliente nunca fala com o banco. */
@Component
public class Store {

  private final Firestore db;

  public Store(Firestore db) {
    this.db = db;
  }

  public Firestore db() {
    return db;
  }

  public DocumentReference user(String uid) {
    return db.collection("users").document(uid);
  }

  public DocumentReference household(String hid) {
    return db.collection("households").document(hid);
  }

  public DocumentReference member(String hid, String uid) {
    return household(hid).collection("members").document(uid);
  }

  public CollectionReference items(String hid) {
    return household(hid).collection("items");
  }

  public DocumentReference item(String hid, String id) {
    return items(hid).document(id);
  }

  public DocumentReference nameIndex(String hid, String nameKey) {
    // Firestore trata "/" como separador de caminho: só ele é codificado, e a chave é
    // minúscula, então "%2F" nunca colide com um "%2f" literal no nome.
    String id = nameKey.replace("/", "%2F");
    // Ids reservados pelo Firestore, que a chave minúscula ainda pode produzir.
    if (id.equals(".") || id.equals("..") || (id.startsWith("__") && id.endsWith("__"))) {
      id = "~" + id;
    }
    return household(hid).collection("names").document(id);
  }

  public CollectionReference favorites(String hid) {
    return household(hid).collection("favorites");
  }

  public CollectionReference purchases(String hid) {
    return household(hid).collection("purchases");
  }

  public DocumentReference invite(String tokenHash) {
    return db.collection("invites").document(tokenHash);
  }

  public DocumentReference device(String keyHash) {
    return db.collection("devices").document(keyHash);
  }

  public CollectionReference devices() {
    return db.collection("devices");
  }

  public DocumentReference deletion(String uid) {
    return db.collection("deletions").document(uid);
  }

  public CollectionReference consents(String uid) {
    return db.collection("consents").document(uid).collection("records");
  }

  public CollectionReference audits() {
    return db.collection("auditLogs");
  }

  public static DocumentSnapshot await(ApiFuture<DocumentSnapshot> future) {
    try {
      return future.get(15, TimeUnit.SECONDS);
    } catch (Exception e) {
      throw new IllegalStateException("firestore_read_failed", e);
    }
  }

  public static <T> T awaitValue(ApiFuture<T> future) {
    return awaitValue(future, 15);
  }

  public static <T> T awaitValue(ApiFuture<T> future, long timeoutSeconds) {
    try {
      return future.get(timeoutSeconds, TimeUnit.SECONDS);
    } catch (java.util.concurrent.ExecutionException e) {
      // Preserva ApiException lançada dentro de transações.
      RuntimeException api = unwrap(e);
      if (api != null) {
        throw api;
      }
      throw new IllegalStateException("firestore_write_failed", e);
    } catch (Exception e) {
      throw new IllegalStateException("firestore_write_failed", e);
    }
  }

  private static RuntimeException unwrap(Throwable throwable) {
    Throwable current = throwable;
    while (current != null) {
      if (current instanceof br.com.smartgroceries.web.ApiException api) {
        return api;
      }
      current = current.getCause();
    }
    return null;
  }

  public static DocumentSnapshot txGet(Transaction tx, DocumentReference ref) {
    try {
      return tx.get(ref).get(15, TimeUnit.SECONDS);
    } catch (Exception e) {
      throw new IllegalStateException("firestore_transaction_read_failed", e);
    }
  }

  public static QuerySnapshot txQuery(Transaction tx, Query query) {
    try {
      return tx.get(query).get(15, TimeUnit.SECONDS);
    } catch (Exception e) {
      throw new IllegalStateException("firestore_transaction_query_failed", e);
    }
  }

  public static String str(DocumentSnapshot doc, String field) {
    Object value = doc.get(field);
    return value == null ? null : String.valueOf(value);
  }

  public static long lng(DocumentSnapshot doc, String field, long fallback) {
    Object value = doc.get(field);
    return value instanceof Number number ? number.longValue() : fallback;
  }

  public static boolean bool(DocumentSnapshot doc, String field, boolean fallback) {
    Object value = doc.get(field);
    return value instanceof Boolean b ? b : fallback;
  }

  public static Instant instant(DocumentSnapshot doc, String field) {
    Object value = doc.get(field);
    if (value instanceof com.google.cloud.Timestamp timestamp) {
      return timestamp.toDate().toInstant();
    }
    return null;
  }

  public static Map<String, Object> map(Object... pairs) {
    Map<String, Object> map = new HashMap<>();
    for (int i = 0; i < pairs.length; i += 2) {
      map.put((String) pairs[i], pairs[i + 1]);
    }
    return map;
  }

  public static com.google.cloud.Timestamp ts(Instant instant) {
    return com.google.cloud.Timestamp.ofTimeSecondsAndNanos(
        instant.getEpochSecond(), instant.getNano());
  }
}
