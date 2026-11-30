import { Component, ElementRef, effect, inject, viewChild } from '@angular/core';
import { ConfirmService } from '../core/confirm.service';

/** <dialog> nativo: foco preso, Escape cancela, foco volta ao gatilho. */
@Component({
  selector: 'app-confirm-dialog',
  template: `
    <dialog #dialog class="confirm" aria-labelledby="confirm-title" (cancel)="cancel($event)">
      @if (pending(); as p) {
        <h2 id="confirm-title">{{ p.title }}</h2>
        @if (p.body) {
          <p class="muted">{{ p.body }}</p>
        }
        <div class="row end">
          <button type="button" class="button" (click)="answer(false)">
            {{ p.cancelLabel ?? 'Cancelar' }}
          </button>
          <button
            type="button"
            class="button"
            [class.primary]="!p.danger"
            [class.danger]="p.danger"
            (click)="answer(true)"
          >
            {{ p.confirmLabel ?? 'Confirmar' }}
          </button>
        </div>
      }
    </dialog>
  `,
})
export class ConfirmDialogComponent {
  private readonly confirms = inject(ConfirmService);
  private readonly dialog = viewChild<ElementRef<HTMLDialogElement>>('dialog');

  protected readonly pending = this.confirms.current;

  constructor() {
    effect(() => {
      const dialog = this.dialog()?.nativeElement;
      if (!dialog) {
        return;
      }
      if (this.pending() && !dialog.open) {
        if (typeof dialog.showModal === 'function') {
          dialog.showModal();
        } else {
          dialog.setAttribute('open', '');
        }
      } else if (!this.pending() && dialog.open) {
        if (typeof dialog.close === 'function') {
          dialog.close();
        } else {
          dialog.removeAttribute('open');
        }
      }
    });
  }

  protected cancel(event: Event): void {
    event.preventDefault();
    this.answer(false);
  }

  protected answer(confirmed: boolean): void {
    this.confirms.settle(confirmed);
  }
}
