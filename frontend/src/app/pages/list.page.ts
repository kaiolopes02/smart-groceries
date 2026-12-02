import {
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiError, ApiService } from '../core/api.service';
import { ConfirmService } from '../core/confirm.service';
import { brl, centsFromReais, quantityLabel, reaisInput } from '../core/format';
import { readLocal, writeLocal } from '../core/storage';
import {
  CATEGORIES,
  CATEGORY_LABEL,
  Category,
  Favorite,
  Household,
  Item,
  ItemInput,
  Member,
  Summary,
  UNITS,
  Unit,
} from '../core/models';
import { ListSort, sortItems } from '../core/list-sort';
import { NoticeService } from '../core/notice.service';
import { OfflineService } from '../core/offline.service';
import { RealtimeService } from '../core/realtime.service';
import { SessionService } from '../core/session.service';
import { SyncService } from '../core/sync.service';
import { subtotalCents, summaryOf } from '../core/totals';
import { IconComponent } from '../shared/icon';

const SORT_KEY = 'sg.listSort';

interface ListResponse {
  items: Item[];
  summary: Summary;
}

@Component({
  selector: 'app-list',
  imports: [FormsModule, IconComponent],
  templateUrl: './list.page.html',
})
export class ListPage {
  private readonly api = inject(ApiService);
  private readonly offline = inject(OfflineService);
  private readonly realtime = inject(RealtimeService);
  private readonly session = inject(SessionService);
  private readonly sync = inject(SyncService);
  private readonly notices = inject(NoticeService);
  private readonly confirms = inject(ConfirmService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly items = signal<Item[]>([]);
  protected readonly summary = signal<Summary | null>(null);
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly search = signal('');
  protected readonly categoryFilter = signal<Category | 'TODAS'>('TODAS');
  protected readonly filtersOpen = signal(false);
  protected readonly nameError = signal('');
  protected readonly editNameError = signal('');
  protected readonly activeFilters = computed(
    () => (this.search().trim() ? 1 : 0) + (this.categoryFilter() !== 'TODAS' ? 1 : 0),
  );
  protected readonly editing = signal<Item | null>(null);
  protected readonly order = signal<ListSort>(
    readLocal(SORT_KEY) === 'ALFABETICO' ? 'ALFABETICO' : 'RECENTE',
  );
  protected readonly pendingIds = this.sync.pendingItems;
  protected readonly pendingCount = this.sync.pendingCount;
  protected readonly pendingLabel = computed(() => {
    const count = this.pendingCount();
    return count === 1
      ? '1 alteração aguardando conexão.'
      : `${count} alterações aguardando conexão.`;
  });

  protected readonly categories = CATEGORIES;
  protected readonly units = UNITS;
  protected readonly label = CATEGORY_LABEL;
  protected readonly brl = brl;
  protected readonly quantityLabel = quantityLabel;
  protected readonly reaisInput = reaisInput;
  protected readonly subtotal = subtotalCents;

  protected draft: ItemInput = this.emptyDraft();
  protected editDraft: ItemInput = this.emptyDraft();
  protected draftTouched = false;

  private readonly favorites = signal<Favorite[]>([]);
  private readonly members = signal<Member[]>([]);
  private lastFocus: HTMLElement | null = null;
  private loadTimer: ReturnType<typeof setTimeout> | null = null;
  private lastRevision = 0;

  private readonly newNameInput = viewChild<ElementRef<HTMLInputElement>>('newName');
  private readonly editNameInput = viewChild<ElementRef<HTMLInputElement>>('editName');

  protected readonly suggestionOptions = computed(() => {
    const names = [
      ...this.favorites().map((favorite) => favorite.name),
      ...this.items()
        .filter((item) => item.recurring)
        .map((item) => item.name),
    ];
    return [...new Set(names)].slice(0, 30);
  });

  /** Nome de quem alterou, quando não é você. */
  protected readonly memberNames = computed(
    () => new Map(this.members().map((member) => [member.uid, member.displayName?.trim() || ''])),
  );

  protected readonly householdName = computed(
    () => this.session.profile()?.household?.name ?? 'Minha família',
  );

  protected readonly visible = computed(() => {
    const term = this.search().trim().toLowerCase();
    const category = this.categoryFilter();
    return sortItems(
      this.items().filter(
        (item) =>
          (category === 'TODAS' || item.category === category) &&
          (term === '' || item.name.toLowerCase().includes(term)),
      ),
      this.order(),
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

  constructor() {
    this.lastRevision = this.sync.revision();
    effect(() => {
      // Cada evento do servidor (ou sondagem) recarrega a lista, com debounce.
      this.realtime.tick();
      this.scheduleLoad();
    });
    effect(() => {
      // Fila offline enviada: os dados do servidor voltam a mandar.
      const revision = this.sync.revision();
      if (revision !== this.lastRevision) {
        this.lastRevision = revision;
        void this.load(false);
      }
    });
    effect(() => {
      if (this.editing()) {
        queueMicrotask(() => this.editNameInput()?.nativeElement.focus());
      }
    });
    this.destroyRef.onDestroy(() => {
      if (this.loadTimer) {
        clearTimeout(this.loadTimer);
      }
    });
    void this.loadContext();
  }

  protected setOrder(order: ListSort): void {
    this.order.set(order);
    writeLocal(SORT_KEY, order);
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

  protected priceChange(target: 'draft' | 'edit', value: string | number | null): void {
    const cents = centsFromReais(value);
    if (target === 'draft') {
      this.draft.priceCents = cents;
      this.draftTouched = true;
    } else {
      this.editDraft.priceCents = cents;
    }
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
    } catch (error) {
      if (error instanceof ApiError && error.isOffline) {
        const cached = await this.offline.loadSnapshot<ListResponse>();
        if (cached) {
          this.items.set(cached.items);
          this.summary.set(cached.summary);
          this.notices.info('Sem conexão. Mostrando a última lista salva.');
        } else {
          this.notices.error('Sem conexão e sem lista salva neste navegador.');
        }
      } else {
        this.notices.error(
          error instanceof ApiError ? error.message : 'Falha ao carregar a lista.',
        );
      }
    } finally {
      this.loading.set(false);
    }
  }

  protected async add(): Promise<void> {
    const name = this.draft.name.trim();
    if (!name) {
      this.nameError.set('Informe o nome do item.');
      this.newNameInput()?.nativeElement.focus();
      return;
    }
    this.nameError.set('');
    const input = this.withSuggestion({ ...this.draft, name });
    await this.run(
      async () => {
        await this.api.post('/api/items', input);
        this.draft = this.emptyDraft();
        this.draftTouched = false;
      },
      async () => {
        const local: Item = {
          id: `local-${crypto.randomUUID()}`,
          name,
          category: input.category,
          quantityMilli: Math.round(input.quantity * 1000),
          unit: input.unit,
          priceCents: input.priceCents,
          bought: false,
          includedInTotal: true,
          recurring: false,
          favoriteId: null,
          version: 1,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          updatedBy: this.session.profile()?.uid ?? '',
        };
        this.setLocalItems([...this.items(), local]);
        this.draft = this.emptyDraft();
        this.draftTouched = false;
        await this.sync.enqueue({
          method: 'POST',
          path: '/api/items',
          body: input,
          itemId: local.id,
        });
        this.notices.info('Sem conexão. O item entra na lista e vai para o servidor depois.');
      },
    );
  }

  /** Só preenche com o favorito quando o usuário não mexeu nas opções. */
  private withSuggestion(input: ItemInput): ItemInput {
    if (this.draftTouched) {
      return input;
    }
    const favorite = this.favorites().find(
      (candidate) => candidate.name.toLowerCase() === input.name.trim().toLowerCase(),
    );
    if (!favorite) {
      return input;
    }
    return {
      ...input,
      name: favorite.name,
      category: favorite.category,
      quantity: favorite.quantityMilli / 1000,
      unit: favorite.unit,
      priceCents: favorite.priceCents,
    };
  }

  protected markTouched(): void {
    this.draftTouched = true;
  }

  protected startEdit(item: Item): void {
    this.lastFocus = document.activeElement as HTMLElement | null;
    this.editNameError.set('');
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
    const name = this.editing()?.name;
    this.editing.set(null);
    this.restoreFocus(name);
  }

  protected async saveEdit(): Promise<void> {
    const item = this.editing();
    if (!item) {
      return;
    }
    const name = this.editDraft.name.trim();
    if (!name) {
      this.editNameError.set('Informe o nome do item.');
      this.editNameInput()?.nativeElement.focus();
      return;
    }
    const body = { ...this.editDraft, name };
    await this.run(
      async () => {
        await this.api.patch(`/api/items/${item.id}`, body);
        this.editing.set(null);
        this.restoreFocus(item.name);
      },
      async () => {
        const updated: Item = {
          ...item,
          name,
          category: body.category,
          quantityMilli: Math.round(body.quantity * 1000),
          unit: body.unit,
          priceCents: body.priceCents,
          includedInTotal: body.includedInTotal ?? item.includedInTotal,
        };
        this.setLocalItems(
          this.items().map((candidate) => (candidate.id === item.id ? updated : candidate)),
        );
        this.editing.set(null);
        this.restoreFocus(item.name);
        if (item.id.startsWith('local-')) {
          // A criação ainda está na fila: corrige o corpo sem perder o clientRequestId.
          await this.sync.updateItemWrite(item.id, body as Record<string, unknown>);
        } else {
          await this.sync.enqueue({
            method: 'PATCH',
            path: `/api/items/${item.id}`,
            body,
            itemId: item.id,
          });
        }
        this.notices.info('Sem conexão. A edição vai para o servidor depois.');
      },
    );
  }

  protected async toggleBought(item: Item): Promise<void> {
    const body = this.itemBody(item, { bought: !item.bought });
    await this.run(
      async () => {
        await this.api.patch(`/api/items/${item.id}`, body);
      },
      async () => {
        this.setLocalItems(
          this.items().map((candidate) =>
            candidate.id === item.id ? { ...candidate, bought: !item.bought } : candidate,
          ),
        );
        // Item ainda local: corrige a criação pendente para não perder a marcação.
        if (item.id.startsWith('local-')) {
          await this.sync.updateItemWrite(item.id, { bought: !item.bought });
        } else {
          await this.sync.enqueue({
            method: 'PATCH',
            path: `/api/items/${item.id}`,
            body,
            itemId: item.id,
          });
        }
        this.notices.info('Sem conexão. A marcação vai para o servidor depois.');
      },
    );
  }

  protected async remove(item: Item): Promise<void> {
    const confirmed = await this.confirms.ask({
      title: 'Remover item?',
      body: item.name,
      confirmLabel: 'Remover',
      danger: true,
    });
    if (!confirmed) {
      return;
    }
    await this.run(
      async () => {
        await this.api.delete(`/api/items/${item.id}`);
      },
      async () => {
        this.setLocalItems(this.items().filter((candidate) => candidate.id !== item.id));
        if (item.id.startsWith('local-')) {
          // Remove também a criação pendente, senão o item voltaria ao sincronizar.
          await this.sync.cancelItem(item.id);
        } else {
          await this.sync.enqueue({
            method: 'DELETE',
            path: `/api/items/${item.id}`,
            itemId: item.id,
          });
        }
        this.notices.info('Sem conexão. A remoção vai para o servidor depois.');
      },
    );
  }

  protected async bulk(action: string, silent = false): Promise<void> {
    if (!this.sync.online()) {
      this.notices.error('Ações em massa precisam de conexão.');
      return;
    }
    const succeeded = await this.run(async () => {
      const data = await this.api.post<ListResponse>('/api/items/bulk', { action });
      this.items.set(data.items);
      this.summary.set(data.summary);
    });
    if (!succeeded || silent) {
      return;
    }
    const inverse: Record<string, string> = {
      MARK_ALL_BOUGHT: 'CLEAR_ALL_BOUGHT',
      CLEAR_ALL_BOUGHT: 'MARK_ALL_BOUGHT',
      INCLUDE_ALL: 'EXCLUDE_ALL',
      EXCLUDE_ALL: 'INCLUDE_ALL',
    };
    const back = inverse[action];
    if (back) {
      this.notices.info('Lista atualizada.', {
        label: 'Desfazer',
        run: () => void this.bulk(back, true),
      });
    }
  }

  protected async finish(): Promise<void> {
    const summary = this.summary();
    if (!summary || summary.total === 0) {
      return;
    }
    if (!this.sync.online()) {
      this.notices.error('Finalizar a compra precisa de conexão.');
      return;
    }
    const confirmed = await this.confirms.ask({
      title: 'Finalizar compra?',
      body: `A lista será limpa e a compra de ${brl(summary.includedCents)} vai para o histórico.`,
      confirmLabel: 'Finalizar compra',
    });
    if (!confirmed) {
      return;
    }
    await this.run(async () => {
      await this.api.post('/api/purchases/finish');
      this.notices.info('Compra registrada no histórico.');
    });
  }

  protected updatedByLabel(item: Item): string {
    const uid = item.updatedBy;
    if (!uid || uid === this.session.profile()?.uid) {
      return '';
    }
    return this.memberNames().get(uid) || 'outro membro';
  }

  private itemBody(item: Item, changes: Partial<ItemInput> = {}): Record<string, unknown> {
    return {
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
    };
  }

  private setLocalItems(items: Item[]): void {
    this.items.set(items);
    const summary = summaryOf(items);
    this.summary.set(summary);
    void this.offline.saveSnapshot({ items, summary });
  }

  private restoreFocus(name?: string): void {
    const fallback = this.lastFocus;
    this.lastFocus = null;
    // Depois do render: a linha de edição já saiu e o botão voltou ao DOM.
    setTimeout(() => {
      if (name) {
        const trigger = [
          ...document.querySelectorAll<HTMLElement>('button[aria-label^="Editar item:"]'),
        ].find((button) => button.getAttribute('aria-label') === `Editar item: ${name}`);
        if (trigger) {
          trigger.focus();
          return;
        }
      }
      fallback?.focus();
    }, 0);
  }

  private scheduleLoad(): void {
    if (this.loadTimer) {
      clearTimeout(this.loadTimer);
    }
    this.loadTimer = setTimeout(() => void this.load(false), 300);
  }

  private async loadContext(): Promise<void> {
    const [favorites, household] = await Promise.all([
      this.api.get<Favorite[]>('/api/favorites').catch(() => [] as Favorite[]),
      this.api.get<Household>('/api/households/current').catch(() => null),
    ]);
    this.favorites.set(favorites);
    this.members.set(household?.members ?? []);
  }

  private async run(action: () => Promise<void>, offline?: () => Promise<void>): Promise<boolean> {
    if (this.busy()) {
      return false;
    }
    this.busy.set(true);
    try {
      await action();
      await this.load(false);
      return true;
    } catch (error) {
      if (error instanceof ApiError && error.isOffline && offline) {
        await offline();
      } else {
        this.notices.error(
          error instanceof ApiError ? error.message : 'Não foi possível concluir. Tente de novo.',
        );
      }
      return false;
    } finally {
      this.busy.set(false);
    }
  }
}
