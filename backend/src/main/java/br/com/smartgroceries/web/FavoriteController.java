package br.com.smartgroceries.web;

import br.com.smartgroceries.favorite.FavoriteService;
import br.com.smartgroceries.security.AuthFilter;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/favorites")
public class FavoriteController {

  private final FavoriteService service;

  public FavoriteController(FavoriteService service) {
    this.service = service;
  }

  @GetMapping
  public List<Map<String, Object>> list() {
    return service.list(AuthFilter.current().uid());
  }

  @PostMapping
  public Map<String, Object> create(@Valid @RequestBody FavoriteService.Input input) {
    return service.create(AuthFilter.currentForWrite().uid(), input);
  }

  @PatchMapping("/{id}")
  public Map<String, Object> update(
      @PathVariable String id, @Valid @RequestBody FavoriteService.Input input) {
    return service.update(AuthFilter.currentForWrite().uid(), id, input);
  }

  @DeleteMapping("/{id}")
  public void delete(@PathVariable String id) {
    service.delete(AuthFilter.currentForWrite().uid(), id);
  }

  @PostMapping("/{id}/add-to-list")
  public Object addToList(@PathVariable String id) {
    return service.addToList(AuthFilter.currentForWrite().uid(), id);
  }
}
