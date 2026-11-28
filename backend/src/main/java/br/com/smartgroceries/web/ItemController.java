package br.com.smartgroceries.web;

import br.com.smartgroceries.item.ItemDtos;
import br.com.smartgroceries.item.ItemService;
import br.com.smartgroceries.security.AuthFilter;
import jakarta.validation.Valid;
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
@RequestMapping("/api/items")
public class ItemController {

  private final ItemService service;

  public ItemController(ItemService service) {
    this.service = service;
  }

  @GetMapping
  public Map<String, Object> list() {
    return service.list(AuthFilter.current().uid());
  }

  @PostMapping
  public Object create(@Valid @RequestBody ItemDtos.Input input) {
    return service.create(AuthFilter.currentForWrite().uid(), input);
  }

  @PatchMapping("/{id}")
  public Object update(@PathVariable String id, @Valid @RequestBody ItemDtos.Input input) {
    return service.update(AuthFilter.currentForWrite().uid(), id, input);
  }

  @DeleteMapping("/{id}")
  public void delete(@PathVariable String id) {
    service.delete(AuthFilter.currentForWrite().uid(), id);
  }

  @PostMapping("/bulk")
  public Map<String, Object> bulk(@Valid @RequestBody ItemDtos.Bulk body) {
    return service.bulk(AuthFilter.currentForWrite().uid(), body.action());
  }
}
