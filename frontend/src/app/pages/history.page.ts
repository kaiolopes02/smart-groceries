import { Component, inject, signal } from '@angular/core';
import { ApiError, ApiService } from '../core/api.service';
import { ConfirmService } from '../core/confirm.service';
import { brl, dateLabel, quantityLabel } from '../core/format';
import { CATEGORY_LABEL, Purchase } from '../core/models';
import { NoticeService } from '../core/notice.service';

@Component({
  selector: 'app-history',
  imports: [],
  template: `
    <h1>Histórico</h1>
    <p class="muted">
      As compras finalizadas ficam aqui por 12 meses e depois são removidas automaticamente. A lista
      mostra as 50 mais recentes.
    </p>

    @if (loading()) {
      <p class="muted" role="status">Carregando…</p>
    } @else if (purchases().length === 0) {
      <div class="empty"><p>Nenhuma compra registrada ainda.</p></div>
    } @else {
      @for (purchase of purchases(); track purchase.id) {
        <section class="section">
          <div class="row">
            <div class="grow">
              <h2 class="flush">{{ brl(purchase.totalCents) }}</h2>
              <p class="small muted flush">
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
            <ul class="detail-list">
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
  private readonly notices = inject(NoticeService);
  private readonly confirms = inject(ConfirmService);

  protected readonly purchases = signal<Purchase[]>([]);
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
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
      this.notices.error(
        error instanceof ApiError ? error.message : 'Falha ao carregar o histórico.',
      );
    } finally {
      this.loading.set(false);
    }
  }

  protected toggle(id: string): void {
    this.expanded.update((current) => (current === id ? null : id));
  }

  protected async remove(purchase: Purchase): Promise<void> {
    const confirmed = await this.confirms.ask({
      title: 'Excluir compra?',
      body: 'A ação não pode ser desfeita.',
      confirmLabel: 'Excluir',
      danger: true,
    });
    if (!confirmed) {
      return;
    }
    this.busy.set(true);
    try {
      await this.api.delete(`/api/purchases/${purchase.id}`);
      await this.load();
    } catch (error) {
      this.notices.error(error instanceof ApiError ? error.message : 'Não foi possível excluir.');
    } finally {
      this.busy.set(false);
    }
  }
}
