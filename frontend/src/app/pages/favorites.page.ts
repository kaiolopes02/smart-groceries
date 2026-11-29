import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiError, ApiService } from '../core/api.service';
import { brl, quantityLabel } from '../core/format';
import { CATEGORIES, CATEGORY_LABEL, Category, Favorite, UNITS, Unit } from '../core/models';
import { IconComponent } from '../shared/icon';

interface FavoriteInput {
  name: string;
  category: Category;
  quantity: number;
  unit: Unit;
  priceCents: number;
}

@Component({
  selector: 'app-favorites',
  imports: [FormsModule, IconComponent],
  template: `
    <h1>Favoritos</h1>
    <p class="muted">
      Itens que você compra sempre. Editar um favorito atualiza os itens ligados a ele.
    </p>

    @if (error()) {
      <p class="alert" role="alert">{{ error() }}</p>
    }
    @if (notice()) {
      <p class="alert info" role="status">{{ notice() }}</p>
    }

    <section class="section">
      <h2>Novo favorito</h2>
      <form (ngSubmit)="create()" novalidate>
        <div class="quick-add">
          <label class="sr-only" for="fav-name">Nome do favorito</label>
          <input
            id="fav-name"
            name="name"
            required
            maxlength="120"
            placeholder="Café, leite, sabão…"
            [(ngModel)]="draft.name"
          />
          <button class="primary" type="submit" [disabled]="busy()">Adicionar</button>
        </div>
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
              <label for="fav-quantity">Quantidade</label>
              <input
                id="fav-quantity"
                name="quantity"
                type="number"
                min="0.001"
                step="0.001"
                [(ngModel)]="draft.quantity"
              />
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
              <label for="fav-price">Preço (R$)</label>
              <input
                id="fav-price"
                name="price"
                type="number"
                min="0"
                step="0.01"
                [ngModel]="draft.priceCents / 100"
                (ngModelChange)="draft.priceCents = Math.round($event * 100)"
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
        <p class="muted">Nenhum favorito ainda.</p>
      } @else {
        @for (favorite of favorites(); track favorite.id) {
          @if (editing() === favorite.id) {
            <form class="grid-3" (ngSubmit)="save(favorite)" novalidate>
              <div>
                <label for="e-name">Nome</label>
                <input id="e-name" name="eName" required [(ngModel)]="editDraft.name" />
              </div>
              <div>
                <label for="e-quantity">Quantidade</label>
                <input
                  id="e-quantity"
                  name="eQuantity"
                  type="number"
                  min="0.001"
                  step="0.001"
                  [(ngModel)]="editDraft.quantity"
                />
              </div>
              <div>
                <label for="e-price">Preço (R$)</label>
                <input
                  id="e-price"
                  name="ePrice"
                  type="number"
                  min="0"
                  step="0.01"
                  [ngModel]="editDraft.priceCents / 100"
                  (ngModelChange)="editDraft.priceCents = Math.round($event * 100)"
                />
              </div>
              <div class="row">
                <button class="primary" type="submit" [disabled]="busy()">Salvar</button>
                <button type="button" (click)="editing.set(null)">Cancelar</button>
              </div>
            </form>
          } @else {
            <div class="item">
              <div class="grow">
                <div class="name">{{ favorite.name }}</div>
                <div class="meta">
                  {{ label[favorite.category] }} ·
                  {{ quantityLabel(favorite.quantityMilli, favorite.unit) }} ·
                  {{ brl(favorite.priceCents) }}
                </div>
              </div>
              <div class="row">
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

  protected readonly favorites = signal<Favorite[]>([]);
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly editing = signal<string | null>(null);
  protected readonly categories = CATEGORIES;
  protected readonly units = UNITS;
  protected readonly label = CATEGORY_LABEL;
  protected readonly brl = brl;
  protected readonly quantityLabel = quantityLabel;
  protected readonly Math = Math;

  protected draft: FavoriteInput = this.empty();
  protected editDraft: FavoriteInput = this.empty();

  constructor() {
    void this.load();
  }

  private empty(): FavoriteInput {
    return { name: '', category: 'ALIMENTOS', quantity: 1, unit: 'UN', priceCents: 0 };
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    try {
      this.favorites.set(await this.api.get<Favorite[]>('/api/favorites'));
    } catch (error) {
      this.error.set(this.message(error));
    } finally {
      this.loading.set(false);
    }
  }

  protected async create(): Promise<void> {
    if (!this.draft.name.trim()) {
      this.error.set('Informe o nome do favorito.');
      return;
    }
    await this.run(async () => {
      await this.api.post('/api/favorites', { ...this.draft, name: this.draft.name.trim() });
      this.draft = this.empty();
    });
  }

  protected startEdit(favorite: Favorite): void {
    this.editing.set(favorite.id);
    this.editDraft = {
      name: favorite.name,
      category: favorite.category,
      quantity: favorite.quantityMilli / 1000,
      unit: favorite.unit,
      priceCents: favorite.priceCents,
    };
  }

  protected async save(favorite: Favorite): Promise<void> {
    await this.run(async () => {
      await this.api.patch(`/api/favorites/${favorite.id}`, {
        ...this.editDraft,
        name: this.editDraft.name.trim(),
      });
      this.editing.set(null);
    });
  }

  protected async addToList(favorite: Favorite): Promise<void> {
    await this.run(async () => {
      await this.api.post(`/api/favorites/${favorite.id}/add-to-list`);
      this.notice.set(`"${favorite.name}" foi adicionado à lista.`);
    }, false);
  }

  protected async remove(favorite: Favorite): Promise<void> {
    if (!confirm(`Remover o favorito "${favorite.name}"?`)) {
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
    this.error.set('');
    this.notice.set('');
    try {
      await action();
      if (reload) {
        await this.load();
      }
    } catch (error) {
      this.error.set(this.message(error));
    } finally {
      this.busy.set(false);
    }
  }

  private message(error: unknown): string {
    return error instanceof ApiError ? error.message : 'Não foi possível concluir.';
  }
}
