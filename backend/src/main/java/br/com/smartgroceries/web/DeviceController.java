package br.com.smartgroceries.web;

import br.com.smartgroceries.security.AuthFilter;
import br.com.smartgroceries.security.DeviceService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.Map;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/devices")
public class DeviceController {

  public record DeviceRequest(@NotBlank @Size(min = 32, max = 128) String deviceKey) {}

  private final DeviceService devices;

  public DeviceController(DeviceService devices) {
    this.devices = devices;
  }

  @PostMapping
  public Map<String, Object> register(@Valid @RequestBody DeviceRequest body) {
    devices.register(AuthFilter.currentForWrite().uid(), body.deviceKey());
    return Map.of("ok", true);
  }

  @DeleteMapping
  public Map<String, Object> revoke() {
    devices.revoke(AuthFilter.currentForWrite().uid());
    return Map.of("ok", true);
  }

  /** Público: a posse da chave basta para apagar o próprio vínculo. */
  @PostMapping("/forget")
  public Map<String, Object> forget(@Valid @RequestBody DeviceRequest body) {
    devices.forget(body.deviceKey());
    return Map.of("ok", true);
  }

  /** Público de propósito: a chave do aparelho é a prova de posse. */
  @PostMapping("/recover")
  public Map<String, Object> recover(@Valid @RequestBody DeviceRequest body) {
    return Map.of("token", devices.recover(body.deviceKey()));
  }
}
