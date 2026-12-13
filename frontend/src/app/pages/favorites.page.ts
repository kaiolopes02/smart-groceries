import { Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiError, ApiService } from '../core/api.service';
import { ConfirmService } from '../core/confirm.service';
import {
  brl,
  centsFromReais,
  parseDecimal,
  quantityField,
  quantityLabel,
  reaisText,
} from '../core/format';
import { CATEGORIES, CATEGORY_LABEL, Category, Favorite, UNITS, Unit } from '../core/models';
import { NoticeService } from '../core/notice.service';
import { IconComponent } from '../shared/icon';

interface FavoriteInput {
  name: string;
  category: Category;
  quantity: string;
  unit: Unit;
  price: string;
}

@Component({
  selector: 'app-favorites',
  imports: [FormsModule, IconComponent],
  template: `
    <h1>Favoritos</h1>
    <p class="muted">
      Itens que você compra sempre. Editar um favorito atualiza os itens ligados a ele.
    </p>

    <section class="section">
      <h2>Novo favorito</h2>
      <form (ngSubmit)="create()" novalidate>
        <div class="quick-add">
          <label class="sr-only" for="fav-name">Nome do favorito</label>
          <input
            id="fav-name"
            #favName
            name="name"
            required
            maxlength="120"
            autocapitalize="sentences"
            enterkeyhint="done"
            placeholder="Café, leite, sabão…"
            [attr.aria-invalid]="nameError() ? 'true' : null"
            [attr.aria-describedby]="nameError() ? 'fav-name-error' : null"
            (input)="nameError.set('')"
            [(ngModel)]="draft.name"
          />
          <button class="primary" type="submit" [disabled]="busy()">Adicionar</button>
        </div>
        @if (nameError()) {
          <p class="field-error" id="fav-name-error" role="alert">{{ nameError() }}</p>
        }
        <details class="more">
          <summary>Mais opções</summary>
          <div class="grid-2">
            <div>
              <label for="fav-category">Categoria</label>
              <select id="fav-category" name="category" [(ngModel)]="draft.category">
                @for (category of categories; track category) {
                  <option [ngValue]="category">{{ label[category] }}</option>
                }
              </select>
            </div>
            <div>
              <label for="fav-quantity">{{
                draft.unit === 'KG' ? 'Peso (kg)' : 'Quantidade'
              }}</label>
              <input
                id="fav-quantity"
                name="quantity"
                type="text"
                inputmode="decimal"
                autocomplete="off"
                [(ngModel)]="draft.quantity"
              />
              @if (draft.unit === 'KG') {
                <p class="small muted flush">Ex.: 0,724 kg = 724 g</p>
              }
            </div>
            <div>
              <label for="fav-unit">Unidade</label>
              <select id="fav-unit" name="unit" [(ngModel)]="draft.unit">
                @for (unit of units; track unit) {
                  <option [ngValue]="unit">{{ unit === 'KG' ? 'kg' : 'un' }}</option>
                }
              </select>
            </div>
            <div>
              <label for="fav-price">{{
                draft.unit === 'KG' ? 'Preço por kg (R$)' : 'Preço (R$)'
              }}</label>
              <input
                id="fav-price"
                name="price"
                type="text"
                inputmode="decimal"
                autocomplete="off"
                [(ngModel)]="draft.price"
              />
            </div>
          </div>
        </details>
      </form>
    </section>

    <section class="section">
      @if (loading()) {
        <p class="muted" role="status">Carregando…</p>
      } @else if (favorites().length === 0) {
        <div class="empty"><p>Nenhum favorito ainda.</p></div>
      } @else {
        @for (favorite of favorites(); track favorite.id) {
          @if (editing() === favorite.id) {
            <form class="grid-3" (ngSubmit)="save(favorite)" novalidate>
              <div>
                <label for="e-name">Nome</label>
                <input id="e-name" name="eName" required [(ngModel)]="editDraft.name" />
              </div>
              <div>
                <label for="e-quantity">{{
                  editDraft.unit === 'KG' ? 'Peso (kg)' : 'Quantidade'
                }}</label>
                <input
                  id="e-quantity"
                  name="eQuantity"
                  type="text"
                  inputmode="decimal"
                  autocomplete="off"
                  [(ngModel)]="editDraft.quantity"
                />
                @if (editDraft.unit === 'KG') {
                  <p class="small muted flush">Ex.: 0,724 kg = 724 g</p>
                }
              </div>
              <div>
                <label for="e-price">{{
                  editDraft.unit === 'KG' ? 'Preço por kg (R$)' : 'Preço (R$)'
                }}</label>
                <input
                  id="e-price"
                  name="ePrice"
                  type="text"
                  inputmode="decimal"
                  autocomplete="off"
                  [(ngModel)]="editDraft.price"
                />
              </div>
              <div class="row">
                <button class="primary" type="submit" [disabled]="busy()">Salvar</button>
                <button type="button" (click)="editing.set(null)">Cancelar</button>
              </div>
            </form>
          } @else {
            <div class="item favorite-item">
              <div class="grow">
                <div class="name">{{ favorite.name }}</div>
                <div class="meta">
                  {{ label[favorite.category] }} ·
                  {{ quantityLabel(favorite.quantityMilli, favorite.unit) }} ·
                  {{ brl(favorite.priceCents) }}
                </div>
              </div>
              <div class="row item-cta">
                <button type="button" (click)="addToList(favorite)" [disabled]="busy()">
                  Adicionar à lista
                </button>
                <button
                  class="ghost icon"
                  type="button"
                  (click)="startEdit(favorite)"
                  [attr.aria-label]="'Editar favorito: ' + favorite.name"
                >
                  <app-icon name="pencil" [size]="18" />
                </button>
                <button
                  class="ghost icon"
                  type="button"
                  (click)="remove(favorite)"
                  [attr.aria-label]="'Remover favorito: ' + favorite.name"
                >
                  <app-icon name="trash" [size]="18" />
                </button>
              </div>
            </div>
          }
        }
      }
    </section>
  `,
})
export class FavoritesPage {
  private readonly api = inject(ApiService);
  private readonly notices = inject(NoticeService);
  private readonly confirms = inject(ConfirmService);
  private readonly favNameInput = viewChild<ElementRef<HTMLInputElement>>('favName');

  protected readonly favorites = signal<Favorite[]>([]);
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly editing = signal<string | null>(null);
  protected readonly nameError = signal('');
  protected readonly categories = CATEGORIES;
  protected readonly units = UNITS;
  protected readonly label = CATEGORY_LABEL;
  protected readonly brl = brl;
  protected readonly quantityLabel = quantityLabel;

  protected draft: FavoriteInput = this.empty();
  protected editDraft: FavoriteInput = this.empty();

  constructor() {
    void this.load();
  }

  private empty(): FavoriteInput {
    return { name: '', category: 'ALIMENTOS', quantity: '1', unit: 'UN', price: '' };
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

  protected async load(): Promise<void> {
    this.loading.set(true);
    try {
      this.favorites.set(await this.api.get<Favorite[]>('/api/favorites'));
    } catch (error) {
      this.notices.error(this.message(error));
    } finally {
      this.loading.set(false);
    }
  }

  protected async create(): Promise<void> {
    if (!this.draft.name.trim()) {
      this.nameError.set('Informe o nome do favorito.');
      this.favNameInput()?.nativeElement.focus();
      return;
    }
    this.nameError.set('');
    const quantity = this.quantityFromText(this.draft.quantity);
    if (quantity === null) {
      this.notices.error('Quantidade inválida. Use números, como 0,724.');
      return;
    }
    const priceCents = this.priceFromText(this.draft.price);
    if (priceCents === null) {
      this.notices.error('Preço inválido. Use números, como 5,99.');
      return;
    }
    await this.run(async () => {
      await this.api.post('/api/favorites', {
        name: this.draft.name.trim(),
        category: this.draft.category,
        quantity,
        unit: this.draft.unit,
        priceCents,
      });
      this.draft = this.empty();
    });
  }

  protected startEdit(favorite: Favorite): void {
    this.editing.set(favorite.id);
    this.editDraft = {
      name: favorite.name,
      category: favorite.category,
      quantity: quantityField(favorite.quantityMilli),
      unit: favorite.unit,
      price: reaisText(favorite.priceCents),
    };
  }

  protected async save(favorite: Favorite): Promise<void> {
    if (!this.editDraft.name.trim()) {
      this.notices.error('Informe o nome do favorito.');
      return;
    }
    const quantity = this.quantityFromText(this.editDraft.quantity);
    if (quantity === null) {
      this.notices.error('Quantidade inválida. Use números, como 0,724.');
      return;
    }
    const priceCents = this.priceFromText(this.editDraft.price);
    if (priceCents === null) {
      this.notices.error('Preço inválido. Use números, como 5,99.');
      return;
    }
    await this.run(async () => {
      await this.api.patch(`/api/favorites/${favorite.id}`, {
        name: this.editDraft.name.trim(),
        category: this.editDraft.category,
        quantity,
        unit: this.editDraft.unit,
        priceCents,
      });
      this.editing.set(null);
    });
  }

  protected async addToList(favorite: Favorite): Promise<void> {
    if (this.busy()) {
      return;
    }
    this.busy.set(true);
    try {
      await this.api.post(`/api/favorites/${favorite.id}/add-to-list`);
      this.notices.info(`"${favorite.name}" foi adicionado à lista.`);
    } catch (error) {
      this.notices.error(
        error instanceof ApiError && error.code === 'duplicate_name'
          ? `"${favorite.name}" já está na lista.`
          : this.message(error),
      );
    } finally {
      this.busy.set(false);
    }
  }

  protected async remove(favorite: Favorite): Promise<void> {
    const confirmed = await this.confirms.ask({
      title: 'Remover favorito?',
      body: favorite.name,
      confirmLabel: 'Remover',
      danger: true,
    });
    if (!confirmed) {
      return;
    }
    await this.run(async () => {
      await this.api.delete(`/api/favorites/${favorite.id}`);
    });
  }

  private async run(action: () => Promise<void>, reload = true): Promise<void> {
    if (this.busy()) {
      return;
    }
    this.busy.set(true);
    try {
      await action();
      if (reload) {
        await this.load();
      }
    } catch (error) {
      this.notices.error(this.message(error));
    } finally {
      this.busy.set(false);
    }
  }

  private message(error: unknown): string {
    return error instanceof ApiError ? error.message : 'Não foi possível concluir.';
  }
}
