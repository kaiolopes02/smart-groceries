import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-not-found',
  imports: [RouterLink],
  template: `
    <section class="section stack">
      <h1>Página não encontrada</h1>
      <p class="muted">O endereço não existe ou você não tem acesso a ele.</p>
      <a class="button primary" routerLink="/lista">Ir para a lista</a>
    </section>
  `,
})
export class NotFoundPage {}
