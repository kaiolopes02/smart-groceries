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
import { AuthService } from '../core/auth.service';
import { ConfirmService } from '../core/confirm.service';
import {
  brl,
  centsFromReais,
  parseDecimal,
  quantityField,
  quantityLabel,
  reaisText,
} from '../core/format';
import { readLocal, writeLocal } from '../core/storage';
import { duplicateNameError } from '../core/item-name';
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

/** Formulário: quantidade e preço ficam em texto para aceitar vírgula. */
interface ItemForm {
  name: string;
  category: Category;
  quantity: string;
  unit: Unit;
  price: string;
  recurring: boolean;
  bought?: boolean;
  includedInTotal?: boolean;
  version?: number;
  clientRequestId?: string;
}

@Component({
  selector: 'app-list',
  imports: [FormsModule, IconComponent],
  templateUrl: './list.page.html',
})
export class ListPage {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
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
  protected readonly optionsOpen = signal(false);
  protected readonly nameError = signal('');
  protected readonly editNameError = signal('');
  protected readonly quantityError = signal('');
  protected readonly priceError = signal('');
  protected readonly editQuantityError = signal('');
  protected readonly editPriceError = signal('');
  protected readonly activeFilters = computed(
    () => (this.search().trim() ? 1 : 0) + (this.categoryFilter() !== 'TODAS' ? 1 : 0),
  );
  protected readonly editing = signal<Item | null>(null);
  protected readonly order = signal<ListSort>(
    readLocal(SORT_KEY) === 'ALFABETICO' ? 'ALFABETICO' : 'RECENTE',
  );
  protected readonly pendingIds = this.sync.pendingItems;
  protected readonly pendingCount = this.sync.pendingCount;
  protected readonly failedIds = this.sync.failedItems;
  protected readonly failures = this.sync.failures;
  protected readonly pendingLabel = computed(() => {
    const count = this.pendingCount();
    if (this.sync.online()) {
      return count === 1 ? 'Enviando 1 alteração…' : `Enviando ${count} alterações…`;
    }
    return count === 1
      ? '1 alteração aguardando conexão.'
      : `${count} alterações aguardando conexão.`;
  });

  protected readonly categories = CATEGORIES;
  protected readonly units = UNITS;
  protected readonly label = CATEGORY_LABEL;
  protected readonly brl = brl;
  protected readonly quantityLabel = quantityLabel;
  protected readonly subtotal = subtotalCents;

  protected draft: ItemForm = this.emptyDraft();
  protected editDraft: ItemForm = this.emptyDraft();
  protected draftTouched = false;

  private readonly favorites = signal<Favorite[]>([]);
  private readonly members = signal<Member[]>([]);
  private lastFocus: HTMLElement | null = null;
  private loadTimer: ReturnType<typeof setTimeout> | null = null;
  private lastRevision = 0;
  private loadPromise: Promise<void> | null = null;
  private loadSeq = 0;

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
        // Só recarrega quando nada local está pendente; senão o servidor apagaria a otimista.
        if (this.pendingCount() === 0) {
          void this.load(false, true);
        }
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

  protected setOptionsOpen(event: Event): void {
    this.optionsOpen.set((event.target as HTMLDetailsElement).open);
  }

  protected emptyDraft(): ItemForm {
    return {
      name: '',
      category: 'ALIMENTOS',
      quantity: '',
      unit: 'UN',
      price: '',
      recurring: false,
      clientRequestId: crypto.randomUUID(),
    };
  }

  /** Limpa os campos de escrita e mantém a unidade e a categoria escolhidas. */
  private resetDraft(): void {
    const { category, unit } = this.draft;
    this.draft = { ...this.emptyDraft(), category, unit };
    this.draftTouched = false;
    this.quantityError.set('');
    this.priceError.set('');
    setTimeout(() => this.newNameInput()?.nativeElement.focus(), 0);
  }

  private quantityFromText(text: string): number | null {
    const parsed = parseDecimal(text);
    if (parsed === null) {
      return 1;
    }
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }

  private priceFromText(text: string): number | null {
    const parsed = parseDecimal(text);
    if (parsed === null) {
      return 0;
    }
    return Number.isFinite(parsed) && parsed >= 0 ? centsFromReais(parsed) : null;
  }

  /** Prévia da conta do item, escondida enquanto o preço estiver vazio. */
  protected draftPreview(): string {
    const priceCents = this.priceFromText(this.draft.price);
    const quantity = this.quantityFromText(this.draft.quantity);
    if (priceCents === null || priceCents <= 0 || quantity === null) {
      return '';
    }
    const quantityMilli = Math.round(quantity * 1000);
    const unitLabel = this.draft.unit === 'KG' ? 'kg' : 'un';
    const quantityText =
      this.draft.unit === 'KG'
        ? `${quantityField(quantityMilli)} kg`
        : quantityLabel(quantityMilli, 'UN');
    return `${quantityText} × ${brl(priceCents)}/${unitLabel} = ${brl(
      subtotalCents(priceCents, quantityMilli),
    )}`;
  }

  /** Explica o peso em kg e em gramas enquanto o usuário digita. */
  protected weightHint(): string {
    if (this.draft.unit !== 'KG') {
      return '';
    }
    const quantity = parseDecimal(this.draft.quantity);
    if (quantity === null || !Number.isFinite(quantity) || quantity <= 0) {
      return 'Ex.: 0,724 kg = 724 g';
    }
    const grams = Math.round(quantity * 1000);
    return `${quantityField(grams)} kg = ${grams} g`;
  }

  protected async load(showSpinner = true, force = false): Promise<void> {
    // Com fila pendente a tela local manda; o servidor ainda não tem a última palavra.
    if (!force && this.sync.pendingCount() > 0) {
      if (this.items().length === 0) {
        await this.showCached();
      }
      this.loading.set(false);
      return;
    }
    if (this.loadPromise && !force) {
      return this.loadPromise;
    }
    const seq = ++this.loadSeq;
    const promise = this.doLoad(showSpinner, seq);
    this.loadPromise = promise;
    try {
      await promise;
    } finally {
      if (this.loadSeq === seq) {
        this.loadPromise = null;
      }
    }
  }

  private sessionUid(): string | null {
    return this.auth.user()?.uid ?? this.session.profile()?.uid ?? null;
  }

  private async showCached(): Promise<void> {
    const uid = this.sessionUid();
    const cached = await this.offline.loadSnapshot<ListResponse>(uid).catch(() => null);
    if (cached) {
      this.items.set(cached.items);
      this.summary.set(cached.summary);
    }
  }

  private async doLoad(showSpinner: boolean, seq: number): Promise<void> {
    if (showSpinner) {
      this.loading.set(true);
    }
    const uid = this.sessionUid();
    try {
      const data = await this.api.get<ListResponse>('/api/items');
      if (seq !== this.loadSeq) {
        return;
      }
      this.items.set(data.items);
      this.summary.set(data.summary);
      // Retrato é otimização: falha de IndexedDB não pode derrubar a lista carregada.
      void this.offline.saveSnapshot(uid, data).catch(() => undefined);
    } catch (error) {
      if (seq !== this.loadSeq) {
        return;
      }
      if (error instanceof ApiError && error.isOffline) {
        const cached = await this.offline.loadSnapshot<ListResponse>(uid);
        if (cached) {
          if (seq !== this.loadSeq) {
            return;
          }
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
      if (seq === this.loadSeq) {
        this.loading.set(false);
      }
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
    this.quantityError.set('');
    this.priceError.set('');
    const quantity = this.quantityFromText(this.draft.quantity);
    if (quantity === null) {
      this.quantityError.set('Use números, como 0,724.');
      return;
    }
    const priceCents = this.priceFromText(this.draft.price);
    if (priceCents === null) {
      this.priceError.set('Use números, como 5,99.');
      return;
    }
    const input = this.withSuggestion({
      name,
      category: this.draft.category,
      quantity,
      unit: this.draft.unit,
      priceCents,
      recurring: this.draft.recurring,
      clientRequestId: this.draft.clientRequestId ?? crypto.randomUUID(),
    });
    // Bloqueia antes de enfileirar: duplicado nunca chega ao servidor nem vira item fantasma.
    const duplicate = duplicateNameError(this.items(), input.name);
    if (duplicate) {
      this.nameError.set(duplicate);
      this.newNameInput()?.nativeElement.focus();
      return;
    }
    const local: Item = {
      id: `local-${crypto.randomUUID()}`,
      name,
      category: input.category,
      quantityMilli: Math.round(input.quantity * 1000),
      unit: input.unit,
      priceCents: input.priceCents,
      bought: false,
      includedInTotal: true,
      recurring: input.recurring ?? false,
      favoriteId: null,
      version: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      updatedBy: this.session.profile()?.uid ?? '',
    };
    // UI primeiro: a fila garante o envio, mesmo com o servidor dormindo.
    this.setLocalItems([...this.items(), local]);
    this.resetDraft();
    await this.sync.enqueue({
      method: 'POST',
      path: '/api/items',
      body: input,
      itemId: local.id,
    });
    if (!this.sync.online()) {
      this.notices.info('Salvo no aparelho. Vai para o servidor quando a conexão voltar.');
    }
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
    this.editQuantityError.set('');
    this.editPriceError.set('');
    this.editing.set(item);
    this.editDraft = {
      name: item.name,
      category: item.category,
      quantity: quantityField(item.quantityMilli),
      unit: item.unit,
      price: reaisText(item.priceCents),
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
    this.editQuantityError.set('');
    this.editPriceError.set('');
    const quantity = this.quantityFromText(this.editDraft.quantity);
    if (quantity === null) {
      this.editQuantityError.set('Use números, como 0,724.');
      return;
    }
    const priceCents = this.priceFromText(this.editDraft.price);
    if (priceCents === null) {
      this.editPriceError.set('Use números, como 5,99.');
      return;
    }
    const duplicate = duplicateNameError(this.items(), name, item.id);
    if (duplicate) {
      this.editNameError.set(duplicate);
      this.editNameInput()?.nativeElement.focus();
      return;
    }
    const body: ItemInput = {
      name,
      category: this.editDraft.category,
      quantity,
      unit: this.editDraft.unit,
      priceCents,
      bought: this.editDraft.bought,
      includedInTotal: this.editDraft.includedInTotal,
      recurring: this.editDraft.recurring,
      version: this.editDraft.version,
    };
    const changes: Record<string, unknown> = {
      name,
      category: body.category,
      quantity,
      unit: body.unit,
      priceCents,
      bought: body.bought,
      includedInTotal: body.includedInTotal,
      recurring: body.recurring,
    };
    const updated: Item = {
      ...item,
      name,
      category: body.category,
      quantityMilli: Math.round(quantity * 1000),
      unit: body.unit,
      priceCents,
      bought: body.bought ?? item.bought,
      includedInTotal: body.includedInTotal ?? item.includedInTotal,
      recurring: body.recurring ?? item.recurring,
    };
    this.setLocalItems(
      this.items().map((candidate) => (candidate.id === item.id ? updated : candidate)),
    );
    this.editing.set(null);
    this.restoreFocus(item.name);
    if (item.id.startsWith('local-')) {
      // A criação ainda está na fila: corrige o corpo sem perder o clientRequestId.
      await this.sync.updateItemWrite(item.id, changes);
    } else {
      await this.sync.enqueue({
        method: 'PATCH',
        path: `/api/items/${item.id}`,
        itemId: item.id,
        body: { ...this.itemBody(item), ...changes },
        changes,
        baseVersion: item.version,
      });
    }
  }

  protected async toggleBought(item: Item): Promise<void> {
    const bought = !item.bought;
    this.setLocalItems(
      this.items().map((candidate) =>
        candidate.id === item.id ? { ...candidate, bought } : candidate,
      ),
    );
    if (item.id.startsWith('local-')) {
      await this.sync.updateItemWrite(item.id, { bought });
    } else {
      await this.sync.enqueue({
        method: 'PATCH',
        path: `/api/items/${item.id}`,
        itemId: item.id,
        body: { ...this.itemBody(item), bought },
        changes: { bought },
        baseVersion: item.version,
      });
    }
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
    void this.offline.saveSnapshot(this.sessionUid(), { items, summary }).catch(() => undefined);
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
