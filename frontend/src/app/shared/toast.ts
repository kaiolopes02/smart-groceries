import { Component, inject } from '@angular/core';
import { NoticeAction, NoticeService } from '../core/notice.service';

/**
 * Duas regiões vivas permanentes: role=status para avisos e role=alert para erros.
 * O texto troca dentro da região já existente, senão o leitor de tela pode não anunciar.
 */
@Component({
  selector: 'app-toast',
  template: `
    <div class="toast" role="status" aria-live="polite">
      @if (notice(); as n) {
        @if (n.tone === 'info') {
          <span class="toast-text">{{ n.text }}</span>
          @if (n.action; as action) {
            <button type="button" class="toast-action" (click)="run(action)">
              {{ action.label }}
            </button>
          }
          <button type="button" class="toast-close" (click)="notices.dismiss()">
            <span aria-hidden="true">×</span>
            <span class="sr-only">Fechar aviso</span>
          </button>
        }
      }
    </div>

    <div class="toast error" role="alert">
      @if (notice(); as n) {
        @if (n.tone === 'error') {
          <span class="toast-text">{{ n.text }}</span>
          <button type="button" class="toast-close" (click)="notices.dismiss()">
            <span aria-hidden="true">×</span>
            <span class="sr-only">Fechar aviso</span>
          </button>
        }
      }
    </div>
  `,
})
export class ToastComponent {
  protected readonly notices = inject(NoticeService);
  protected readonly notice = this.notices.current;

  protected run(action: NoticeAction): void {
    this.notices.dismiss();
    action.run();
  }
}
