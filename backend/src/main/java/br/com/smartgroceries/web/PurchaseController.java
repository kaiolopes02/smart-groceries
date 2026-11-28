package br.com.smartgroceries.web;

import br.com.smartgroceries.purchase.PurchaseService;
import br.com.smartgroceries.security.AuthFilter;
import java.util.List;
import java.util.Map;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/purchases")
public class PurchaseController {

  private final PurchaseService service;

  public PurchaseController(PurchaseService service) {
    this.service = service;
  }

  @GetMapping
  public List<Map<String, Object>> list() {
    return service.list(AuthFilter.current().uid());
  }

  @PostMapping("/finish")
  public Map<String, Object> finish() {
    return service.finish(AuthFilter.currentForWrite().uid());
  }

  @DeleteMapping("/{id}")
  public void delete(@PathVariable String id) {
    service.delete(AuthFilter.currentForWrite().uid(), id);
  }
}
