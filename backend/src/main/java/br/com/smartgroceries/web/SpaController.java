package br.com.smartgroceries.web;

import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

/**
 * Serve o Angular pela mesma origem do backend.
 * Rotas do cliente e arquivos estáticos são explícitos: nada com extensão é engolido.
 * shortcut: ao criar rota nova no Angular, adicione aqui para o deep link funcionar.
 */
@Controller
public class SpaController {

  private static final Resource INDEX = new ClassPathResource("static/index.html");
  private static final MediaType MANIFEST = MediaType.valueOf("application/manifest+json");

  @GetMapping({
    "/",
    "/lista",
    "/favoritos",
    "/historico",
    "/familia",
    "/configuracoes",
    "/privacidade",
    "/termos",
    "/convite/{token}"
  })
  public ResponseEntity<Resource> index() {
    return ResponseEntity.ok().contentType(MediaType.TEXT_HTML).body(INDEX);
  }

  /** O Spring serve .webmanifest como octet-stream; o navegador exige o tipo JSON. */
  @GetMapping("/manifest.webmanifest")
  public ResponseEntity<Resource> manifest() {
    return ResponseEntity.ok()
        .contentType(MANIFEST)
        .body(new ClassPathResource("static/manifest.webmanifest"));
  }
}
