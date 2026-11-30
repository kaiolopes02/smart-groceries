import { Injectable, signal } from '@angular/core';

export interface ConfirmOptions {
  title: string;
  body?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

interface PendingConfirm extends ConfirmOptions {
  resolve: (confirmed: boolean) => void;
}

/** Diálogo de confirmação próprio, com foco preso e texto do app. */
@Injectable({ providedIn: 'root' })
export class ConfirmService {
  private readonly state = signal<PendingConfirm | null>(null);
  readonly current = this.state.asReadonly();

  ask(options: ConfirmOptions): Promise<boolean> {
    // Duplo clique não pode deixar a primeira pergunta pendurada.
    this.state()?.resolve(false);
    return new Promise((resolve) => {
      this.state.set({ ...options, resolve });
    });
  }

  settle(confirmed: boolean): void {
    const pending = this.state();
    this.state.set(null);
    pending?.resolve(confirmed);
  }
}
