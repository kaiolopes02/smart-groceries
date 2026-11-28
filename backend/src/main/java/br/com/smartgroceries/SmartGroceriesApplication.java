package br.com.smartgroceries;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@EnableScheduling
public class SmartGroceriesApplication {

  public static void main(String[] args) {
    SpringApplication.run(SmartGroceriesApplication.class, args);
  }
}
