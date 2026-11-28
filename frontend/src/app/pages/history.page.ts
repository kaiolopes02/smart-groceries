import { Component, inject, signal } from '@angular/core';
import { ApiError, ApiService } from '../core/api.service';
import { brl, dateLabel, quantityLabel } from '../core/format';
import { CATEGORY_LABEL, Purchase } from '../core/models';

@Component({
  selector: 'app-history',
  imports: [],
  template: `
    <h1>Histórico</h1>
    <p class="muted">
      As compras finalizadas ficam aqui por 12 meses e depois são removidas automaticamente.
    </p>

    @if (error()) {
      <p class="alert" role="alert">{{ error() }}</p>
    }

    @if (loading()) {
      <p class="muted" role="status">Carregando…</p>
    } @else if (purchases().length === 0) {
      <p class="muted">Nenhuma compra registrada ainda.</p>
    } @else {
      @for (purchase of purchases(); track purchase.id) {
        <section class="card">
          <div class="row">
            <div class="grow">
              <h2 style="margin-bottom: 0.25rem">{{ brl(purchase.totalCents) }}</h2>
              <p class="small muted" style="margin: 0">
                {{ dateLabel(purchase.createdAt) }} · {{ purchase.itemCount }} itens ·
                {{ purchase.boughtCount }} comprados
              </p>
            </div>
            <button type="button" (click)="toggle(purchase.id)">
              {{ expanded() === purchase.id ? 'Ocultar' : 'Detalhes' }}
            </button>
            <button class="danger" type="button" (click)="remove(purchase)" [disabled]="busy()">
              Excluir
            </button>
          </div>

          @if (expanded() === purchase.id) {
            <ul style="margin: 0.75rem 0 0; padding-left: 1.1rem">
              @for (item of purchase.items; track item.name) {
                <li>
                  {{ item.name }} — {{ quantityLabel(item.quantityMilli, item.unit) }} ·
                  {{ brl(item.subtotalCents) }}
                  @if (!item.includedInTotal) {
                    <span class="badge">fora do total</span>
                  }
                  @if (!item.bought) {
                    <span class="badge">não comprado</span>
                  }
                </li>
              }
            </ul>
          }
        </section>
      }
    }
  `,
})
export class HistoryPage {
  private readonly api = inject(ApiService);

  protected readonly purchases = signal<Purchase[]>([]);
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly expanded = signal<string | null>(null);
  protected readonly brl = brl;
  protected readonly dateLabel = dateLabel;
  protected readonly quantityLabel = quantityLabel;
  protected readonly label = CATEGORY_LABEL;

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    try {
      this.purchases.set(await this.api.get<Purchase[]>('/api/purchases'));
    } catch (error) {
      this.error.set(error instanceof ApiError ? error.message : 'Falha ao carregar o histórico.');
    } finally {
      this.loading.set(false);
    }
  }

  protected toggle(id: string): void {
    this.expanded.update((current) => (current === id ? null : id));
  }

  protected async remove(purchase: Purchase): Promise<void> {
    if (!confirm('Excluir esta compra do histórico? A ação não pode ser desfeita.')) {
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      await this.api.delete(`/api/purchases/${purchase.id}`);
      await this.load();
    } catch (error) {
      this.error.set(error instanceof ApiError ? error.message : 'Não foi possível excluir.');
    } finally {
      this.busy.set(false);
    }
  }
}
