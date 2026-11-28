import { Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiError, ApiService } from '../core/api.service';
import { brl, quantityInput, quantityLabel } from '../core/format';
import {
  CATEGORIES,
  CATEGORY_LABEL,
  Category,
  Item,
  ItemInput,
  Summary,
  UNITS,
  Unit,
} from '../core/models';
import { OfflineService } from '../core/offline.service';
import { RealtimeService } from '../core/realtime.service';
import { SessionService } from '../core/session.service';

interface ListResponse {
  items: Item[];
  summary: Summary;
}

@Component({
  selector: 'app-list',
  imports: [FormsModule],
  templateUrl: './list.page.html',
  styles: [
    `
      .totals {
        display: flex;
        gap: 1.5rem;
        flex-wrap: wrap;
        align-items: baseline;
      }
      .total-value {
        font-size: 1.6rem;
        font-weight: 700;
      }
      .item-actions {
        display: flex;
        gap: 0.25rem;
        margin-left: auto;
      }
      .edit-row {
        display: grid;
        grid-template-columns: 1fr 100px 90px 120px auto;
        gap: 0.5rem;
        align-items: end;
        padding: 0.5rem 0;
      }
      @media (max-width: 720px) {
        .edit-row {
          grid-template-columns: 1fr 1fr;
        }
      }
      .add-form {
        display: grid;
        grid-template-columns: 2fr 1fr 90px 90px 120px auto;
        gap: 0.5rem;
        align-items: end;
      }
      @media (max-width: 860px) {
        .add-form {
          grid-template-columns: 1fr 1fr;
        }
      }
      .search {
        max-width: 320px;
      }
    `,
  ],
})
export class ListPage {
  private readonly api = inject(ApiService);
  private readonly offline = inject(OfflineService);
  private readonly realtime = inject(RealtimeService);
  private readonly session = inject(SessionService);

  protected readonly items = signal<Item[]>([]);
  protected readonly summary = signal<Summary | null>(null);
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly search = signal('');
  protected readonly categoryFilter = signal<Category | 'TODAS'>('TODAS');
  protected readonly editing = signal<Item | null>(null);

  protected readonly Math = Math;
  protected readonly categories = CATEGORIES;
  protected readonly units = UNITS;
  protected readonly label = CATEGORY_LABEL;
  protected readonly brl = brl;
  protected readonly quantityLabel = quantityLabel;
  protected readonly quantityInput = quantityInput;

  protected draft: ItemInput = this.emptyDraft();
  protected editDraft: ItemInput = this.emptyDraft();

  protected readonly visible = computed(() => {
    const term = this.search().trim().toLowerCase();
    const category = this.categoryFilter();
    return this.items().filter(
      (item) =>
        (category === 'TODAS' || item.category === category) &&
        (term === '' || item.name.toLowerCase().includes(term)),
    );
  });

  protected readonly quantityEntries = computed(() => {
    const summary = this.summary();
    if (!summary) {
      return [] as { unit: string; label: string }[];
    }
    return Object.entries(summary.quantityMilliByUnit).map(([unit, milli]) => ({
      unit,
      label: quantityLabel(milli, unit as Unit),
    }));
  });

  protected readonly progress = computed(() => {
    const summary = this.summary();
    if (!summary || summary.total === 0) {
      return 0;
    }
    return Math.round((summary.bought / summary.total) * 100);
  });

  protected readonly householdName = computed(
    () => this.session.profile()?.household?.name ?? 'Minha família',
  );

  constructor() {
    effect(() => {
      // Cada evento do servidor (ou sondagem) recarrega a lista.
      this.realtime.tick();
      void this.load(false);
    });
  }

  protected emptyDraft(): ItemInput {
    return {
      name: '',
      category: 'ALIMENTOS',
      quantity: 1,
      unit: 'UN',
      priceCents: 0,
      recurring: false,
      clientRequestId: crypto.randomUUID(),
    };
  }

  protected async load(showSpinner = true): Promise<void> {
    if (showSpinner) {
      this.loading.set(true);
    }
    try {
      const data = await this.api.get<ListResponse>('/api/items');
      this.items.set(data.items);
      this.summary.set(data.summary);
      await this.offline.saveSnapshot(data);
      this.error.set('');
    } catch (error) {
      if (error instanceof ApiError && error.isOffline) {
        const cached = await this.offline.loadSnapshot<ListResponse>();
        if (cached) {
          this.items.set(cached.items);
          this.summary.set(cached.summary);
          this.notice.set('Sem conexão. Mostrando a última lista salva.');
        }
      } else {
        this.error.set(error instanceof ApiError ? error.message : 'Falha ao carregar a lista.');
      }
    } finally {
      this.loading.set(false);
    }
  }

  protected async add(): Promise<void> {
    const name = this.draft.name.trim();
    if (!name) {
      this.error.set('Informe o nome do item.');
      return;
    }
    await this.run(async () => {
      await this.api.post('/api/items', { ...this.draft, name });
      this.draft = this.emptyDraft();
    });
  }

  protected startEdit(item: Item): void {
    this.editing.set(item);
    this.editDraft = {
      name: item.name,
      category: item.category,
      quantity: item.quantityMilli / 1000,
      unit: item.unit,
      priceCents: item.priceCents,
      bought: item.bought,
      includedInTotal: item.includedInTotal,
      recurring: item.recurring,
      version: item.version,
    };
  }

  protected cancelEdit(): void {
    this.editing.set(null);
  }

  protected async saveEdit(): Promise<void> {
    const item = this.editing();
    if (!item) {
      return;
    }
    await this.run(async () => {
      await this.api.patch(`/api/items/${item.id}`, { ...this.editDraft, name: this.editDraft.name.trim() });
      this.editing.set(null);
    });
  }

  protected async toggleBought(item: Item): Promise<void> {
    await this.patchItem(item, { bought: !item.bought });
  }

  protected async toggleIncluded(item: Item): Promise<void> {
    await this.patchItem(item, { includedInTotal: !item.includedInTotal });
  }

  private async patchItem(item: Item, changes: Partial<ItemInput>): Promise<void> {
    await this.run(async () => {
      await this.api.patch(`/api/items/${item.id}`, {
        name: item.name,
        category: item.category,
        quantity: item.quantityMilli / 1000,
        unit: item.unit,
        priceCents: item.priceCents,
        bought: item.bought,
        includedInTotal: item.includedInTotal,
        recurring: item.recurring,
        version: item.version,
        ...changes,
      });
    });
  }

  protected async remove(item: Item): Promise<void> {
    if (!confirm(`Remover "${item.name}" da lista?`)) {
      return;
    }
    await this.run(async () => {
      await this.api.delete(`/api/items/${item.id}`);
    });
  }

  protected async bulk(action: string): Promise<void> {
    await this.run(async () => {
      const data = await this.api.post<ListResponse>('/api/items/bulk', { action });
      this.items.set(data.items);
      this.summary.set(data.summary);
    });
  }

  protected async finish(): Promise<void> {
    const summary = this.summary();
    if (!summary || summary.total === 0) {
      return;
    }
    if (!confirm(`Finalizar a compra de ${brl(summary.includedCents)} e limpar a lista?`)) {
      return;
    }
    await this.run(async () => {
      await this.api.post('/api/purchases/finish');
      this.notice.set('Compra registrada no histórico.');
    });
  }

  private async run(action: () => Promise<void>): Promise<void> {
    if (this.busy()) {
      return;
    }
    this.busy.set(true);
    this.error.set('');
    this.notice.set('');
    try {
      await action();
      await this.load(false);
    } catch (error) {
      this.error.set(
        error instanceof ApiError ? error.message : 'Não foi possível concluir. Tente de novo.',
      );
    } finally {
      this.busy.set(false);
    }
  }
}
